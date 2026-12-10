// -----------------------------------------------------------------------------
// The integration: the SDK handlers around one Table. `createApp` takes the
// Gladys client (the real one, or the SDK's fake Gladys in the tests), and
// optionally the timers and the timings.
// -----------------------------------------------------------------------------

import { logger as sdkLogger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './config.js';
import {
  FEATURES,
  NO_PLAYLIST,
  buildDevices,
  featureKeyOf,
  idsOf,
  tableStates,
} from './devices.js';
import { ActionFailure, CHECK, ERRORS, STATUS, localized, t } from './i18n.js';
import { failureOf } from './errors.js';
import { SisbotError } from './sisyphus/http.js';
import { Table, realTimers } from './sisyphus/table.js';
import { SCENE_ACTIONS, SCENE_TRIGGER_KEYS, findPlaylist } from './scenes.js';
import { WIDGETS, WIDGET_KEY } from './widgets.js';

export const APP_TIMINGS = Object.freeze({
  /** Re-publish a feature a command touched, once the table answered. */
  republishMs: 2_500,
  /** Library read: publish the device once, not once per push. */
  publishDevicesMs: 1_000,
  /** Pushes coalesced before a state publication. */
  statesDebounceMs: 250,
  /** Full state publication (the heartbeat goes through it). */
  statesMs: 10 * 60_000,
  /** Unchanged values re-sent once this old (Gladys flags 48 h without value). */
  heartbeatMs: 6 * 3_600_000,
  /** Pushes coalesced before a widget nudge; the core keeps 1 nudge per 10 s. */
  widgetDebounceMs: 500,
  widgetMinIntervalMs: 10_000,
});

export function createApp(gladys, options = {}) {
  const log = options.logger ?? sdkLogger;
  const timers = options.timers ?? realTimers;
  const timings = { ...APP_TIMINGS, ...options.timings };
  const ctx = {
    gladys,
    log,
    timers,
    config: normalizeConfig(),
    table: undefined,
    everOnline: false,
    failureLogged: false,
    previous: undefined,
    devicesTimer: undefined,
    statesTimer: undefined,
    heartbeatTimer: undefined,
    pending: new Set(),
    widgetTimer: undefined,
    widgetLastAt: undefined,
  };

  const later = (fn, ms) => {
    const timer = timers.setTimeout(() => {
      ctx.pending.delete(timer);
      fn();
    }, ms);
    ctx.pending.add(timer);
    return timer;
  };

  const deviceId = () =>
    ctx.table?.sisbotId ? idsOf(gladys, ctx.table.sisbotId).device : undefined;
  const isCreated = () =>
    deviceId() !== undefined &&
    (gladys.devices ?? []).some((device) => device.external_id === deviceId());

  // --- Publications ----------------------------------------------------------

  async function publishDevices() {
    await gladys.publishDiscoveredDevices(buildDevices(gladys, ctx.table, ctx.config));
  }

  function schedulePublishDevices() {
    timers.clearTimeout(ctx.devicesTimer);
    ctx.devicesTimer = timers.setTimeout(() => {
      ctx.devicesTimer = undefined;
      publishDevices().catch((err) => log.warn(`Device publication failed: ${err.message}`));
    }, timings.publishDevicesMs);
  }

  /** Publishes the changed states, once the user added the table. */
  async function publishStates() {
    // While the table is unreachable nothing is re-sent: Gladys then shows
    // that the values are old.
    if (!ctx.table?.online || !isCreated()) {
      return;
    }
    const states = tableStates(gladys, ctx.table, ctx.config);
    if (states.length > 0) {
      await gladys.publishChangedStates(states, { heartbeat: timings.heartbeatMs });
    }
  }

  const publishLater = () =>
    publishStates().catch((err) => log.warn(`State publication failed: ${err.message}`));

  function schedulePublishStates() {
    if (ctx.statesTimer) {
      return;
    }
    ctx.statesTimer = later(() => {
      ctx.statesTimer = undefined;
      publishLater();
    }, timings.statesDebounceMs);
  }

  async function publishTransports() {
    if (!isCreated()) {
      return;
    }
    await gladys.publishTransports([
      { external_id: deviceId(), transport: ctx.table.online ? 'local' : 'unreachable' },
    ]);
  }

  /**
   * Widget nudge, debounced, and never closer than the core's window (it
   * keeps the first nudge of each 10 s and drops the others): a trailing one
   * goes out once the window is over.
   */
  function refreshWidget() {
    if (ctx.widgetTimer) {
      return;
    }
    const wait = Math.max(
      timings.widgetDebounceMs,
      ctx.widgetLastAt === undefined
        ? 0
        : ctx.widgetLastAt + timings.widgetMinIntervalMs - timers.now(),
    );
    ctx.widgetTimer = later(() => {
      ctx.widgetTimer = undefined;
      ctx.widgetLastAt = timers.now();
      gladys.requestWidgetRefresh(WIDGET_KEY);
    }, wait);
  }

  // --- Scene triggers ----------------------------------------------------------

  function fire(key, data) {
    gladys
      .publishSceneEvent(key, data)
      .catch((err) => log.warn(`Scene event ${key} failed: ${err.message}`));
  }

  /** Fires the triggers on the transitions seen live (not at the first read). */
  function checkTransitions() {
    const snap = ctx.table?.snapshot();
    if (!snap) {
      return;
    }
    const before = ctx.previous;
    ctx.previous = snap;
    if (!before || !deviceId()) {
      return;
    }
    if (snap.trackId && snap.trackId !== before.trackId && snap.track) {
      log.debug(`Track changed: ${snap.track}`);
      fire('track_changed', {
        device: deviceId(),
        track: snap.track,
        playlist: snap.playlist ?? '',
      });
    }
    // `moving` stays true while a stop settles (Table `settleMs`): the
    // `waiting` pushed between two tracks never gets here.
    if (before.moving === true && snap.moving === false && snap.ended) {
      log.debug('The table finished playing');
      fire('playback_finished', { device: deviceId(), playlist: snap.playlist ?? '' });
    }
  }

  // --- Table lifecycle -----------------------------------------------------------

  function stopTable() {
    timers.clearTimeout(ctx.devicesTimer);
    timers.clearInterval(ctx.heartbeatTimer);
    for (const timer of ctx.pending) {
      timers.clearTimeout(timer);
    }
    ctx.pending.clear();
    ctx.devicesTimer = undefined;
    ctx.heartbeatTimer = undefined;
    ctx.statesTimer = undefined;
    ctx.widgetTimer = undefined;
    ctx.previous = undefined;
    if (ctx.table) {
      ctx.table.removeAllListeners();
      ctx.table.stop();
      ctx.table = undefined;
    }
  }

  function startTable() {
    stopTable();
    ctx.everOnline = false;
    ctx.failureLogged = false;
    if (!ctx.config.host) {
      log.info('No table address configured yet');
      return;
    }
    const table = new Table({
      host: ctx.config.host,
      port: ctx.config.port,
      fallbackMs: ctx.config.fallback_interval * 1000,
      timers,
      timings: options.tableTimings,
      fetch: options.fetch,
      WebSocket: options.WebSocket,
    });
    ctx.table = table;
    table.on('identity', (id) => {
      log.info(`Table identified: ${table.name ?? 'Sisyphus'} (${id})`);
      schedulePublishDevices();
    });
    table.on('library', () => {
      schedulePublishDevices();
      refreshWidget();
    });
    table.on('update', () => {
      checkTransitions();
      schedulePublishStates();
      refreshWidget();
    });
    table.on('online', (online) => onOnline(online));
    table.on('failure', (err) => onFailure(err));
    table.on('socket', (open, reason) => {
      log.debug(open ? 'Live updates connected' : `Live updates lost (${reason})`);
    });
    ctx.heartbeatTimer = timers.setInterval(publishLater, timings.statesMs);
    table.start();
  }

  function onOnline(online) {
    const where = `${ctx.config.host}:${ctx.config.port}`;
    if (online) {
      log.info(`${ctx.everOnline ? 'Connection restored' : 'Connected'} to the table (${where})`);
      ctx.everOnline = true;
      ctx.failureLogged = false;
      gladys.setConnectionStatus(true).catch(() => {});
      publishLater();
    } else {
      log.info(`Connection to the table lost (${where})`);
      ctx.failureLogged = true;
      gladys
        .setConnectionStatus(false, localized(STATUS.unreachable, ctx.config.host, ctx.config.port))
        .catch(() => {});
    }
    publishTransports().catch(() => {});
    refreshWidget();
  }

  function onFailure(err) {
    if (ctx.failureLogged || ctx.table?.online) {
      log.debug(`Table request failed: ${err.code ?? ''} ${err.message}`);
      return;
    }
    // One line at the first failure, not one per attempt.
    ctx.failureLogged = true;
    log.warn(`Cannot reach the table at ${ctx.config.host}:${ctx.config.port} (${err.message})`);
    gladys
      .setConnectionStatus(false, localized(STATUS.unreachable, ctx.config.host, ctx.config.port))
      .catch(() => {});
  }

  async function applyConfig(raw) {
    const previous = ctx.config;
    ctx.config = normalizeConfig(raw);
    const same = ['host', 'port', 'fallback_interval'].every(
      (key) => previous[key] === ctx.config[key],
    );
    // A Gladys reconnection (or a new language) keeps the table link.
    if (!(same && ctx.table)) {
      startTable();
    } else if (ctx.table.online) {
      // The core keeps the connection status in memory only: a restarted
      // Gladys needs it again.
      await gladys.setConnectionStatus(true).catch(() => {});
    } else if (ctx.failureLogged) {
      await gladys
        .setConnectionStatus(false, localized(STATUS.unreachable, ctx.config.host, ctx.config.port))
        .catch(() => {});
    }
    if (!ctx.table) {
      await gladys.setConnectionStatus(false, localized(STATUS.noHost));
    }
    await publishDevices();
  }

  // --- Commands ----------------------------------------------------------------

  /** The table, known and identified, or a red message. */
  function requireTable() {
    if (!ctx.table) {
      throw new ActionFailure(localized(ERRORS.no_host));
    }
    if (!ctx.table.sisbotId) {
      throw new ActionFailure(localized(ERRORS.not_ready));
    }
    return ctx.table;
  }

  /** The table of a device chosen in a scene or a widget. */
  function requireDevice(deviceExternalId) {
    const table = requireTable();
    if (!deviceExternalId || deviceExternalId !== deviceId()) {
      throw new ActionFailure(localized(ERRORS.unknown_device));
    }
    return table;
  }

  /** After a command: republish the feature once the table answered, even unchanged. */
  function confirmLater(key) {
    later(() => {
      if (ctx.table?.sisbotId) {
        gladys.forgetPublishedStates(idsOf(gladys, ctx.table.sisbotId).feature(key));
      }
      publishLater();
    }, timings.republishMs);
  }

  async function setValue(device, feature, value) {
    const lang = ctx.config.language;
    if (!ctx.table) {
      throw new Error(t(ERRORS.no_host, lang));
    }
    const table = ctx.table;
    const key = featureKeyOf(gladys, table.sisbotId, feature.external_id);
    if (!key) {
      throw new Error(`Unknown feature ${feature.external_id}`);
    }
    try {
      switch (key) {
        case FEATURES.POWER:
          await (Number(value) === 1 ? table.wake() : table.sleep());
          break;
        case FEATURES.PLAY:
          await (Number(value) === 1 ? table.play() : table.pause());
          break;
        case FEATURES.BRIGHTNESS:
          await table.setBrightness(Number(value) / 100);
          break;
        case FEATURES.SPEED:
          await table.setSpeed(Number(value) / 100);
          break;
        case FEATURES.PLAYLIST: {
          if (String(value) === NO_PLAYLIST) {
            throw new SisbotError('no_playlist');
          }
          const playlist = findPlaylist(table, value);
          if (!playlist) {
            throw new SisbotError('invalid');
          }
          await table.playPlaylist(playlist.id);
          break;
        }
        default:
          throw new SisbotError('invalid');
      }
    } catch (err) {
      confirmLater(key);
      if (err instanceof SisbotError) {
        throw new Error(t(ERRORS[err.code] ?? ERRORS.unreachable, lang, err.message), {
          cause: err,
        });
      }
      throw err;
    }
    log.info(`Command: ${key} = ${value}`);
    confirmLater(key);
  }

  async function checkConnection() {
    if (!ctx.table) {
      throw new ActionFailure(localized(ERRORS.no_host));
    }
    const table = ctx.table;
    try {
      await table.loadLibrary();
      table.setOnline(true);
    } catch (err) {
      if (err instanceof SisbotError && err.code === 'protocol') {
        throw failureOf(err);
      }
      throw new ActionFailure(localized(STATUS.unreachable, ctx.config.host, ctx.config.port));
    }
    if (!table.sisbotId) {
      throw new ActionFailure(localized(ERRORS.protocol));
    }
    return localized(
      CHECK.ok,
      table.name ?? 'Sisyphus',
      ctx.config.host,
      table.playlists().length,
      table.tracks().length,
    );
  }

  // --- Registration ----------------------------------------------------------

  const api = {
    ctx,
    get table() {
      return ctx.table;
    },
    get config() {
      return ctx.config;
    },
    deviceId,
    requireTable,
    requireDevice,
    confirmLater,
    publishStates,
    refreshWidget,
    stop: () => stopTable(),
  };

  gladys.onScanRequest(() => publishDevices());
  gladys.onSetValue((device, feature, value) => setValue(device, feature, value));
  gladys.onDeviceCreated(async (device) => {
    gladys.forgetPublishedStates(device.external_id);
    if (device.external_id === deviceId()) {
      await publishStates();
      await publishTransports();
    }
    refreshWidget();
  });
  gladys.onDeviceUpdated(async () => refreshWidget());
  gladys.onDeviceDeleted(async () => refreshWidget());
  gladys.onConfigUpdated((config) => applyConfig(config));
  gladys.onAction('check_connection', () =>
    checkConnection().catch((err) => Promise.reject(failureOf(err))),
  );

  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(api, fields));
  }
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) => widget.get(api, request));
    gladys.onWidgetAction(key, (actionKey, params, context) =>
      widget.action(api, actionKey, params, context),
    );
  }

  gladys.on('connected', async () => {
    try {
      await applyConfig(await gladys.getConfig());
      await publishTransports();
    } catch (err) {
      log.error(`Initialization failed: ${err.message}`);
    }
  });

  return api;
}

export { SCENE_TRIGGER_KEYS };
