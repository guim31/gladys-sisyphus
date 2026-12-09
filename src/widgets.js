// -----------------------------------------------------------------------------
// The dashboard widget `sand_table`: the table at a glance (state, playlist,
// current track, live brightness tile) and two buttons (play / pause, sleep /
// wake). Every block can be hidden from the settings. Texts pre-localized
// from the `language` of the request.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { FEATURES, deviceName, idsOf } from './devices.js';
import { failureOf } from './errors.js';
import { TOAST, WIDGET_TEXT, localized, t } from './i18n.js';
import { SisbotError } from './sisyphus/http.js';

export const WIDGET_KEY = 'sand_table';

/** Blocks a user can hide (`hidden` setting). */
export const HIDEABLE = Object.freeze(['details', 'brightness', 'play_button', 'sleep_button']);

const hiddenOf = (settings) =>
  new Set(Array.isArray(settings?.hidden) ? settings.hidden.map(String) : []);

const clip = (text, max = 40) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** The name the user gave the device in Gladys, or the table's own. */
function nameOf(app, externalId) {
  const device = (app.ctx.gladys.devices ?? []).find((entry) => entry.external_id === externalId);
  return device?.name ?? (app.table ? deviceName(app.table) : 'Sisyphus');
}

function stateRow(table, snap, w) {
  if (!table.online) {
    return { value: w('unreachable'), color: WIDGET_COLORS.DANGER };
  }
  if (snap.sleeping) {
    return { value: w('sleeping'), color: WIDGET_COLORS.NEUTRAL };
  }
  switch (snap.status) {
    case 'playing':
    case 'streaming':
      return { value: w('playing'), color: WIDGET_COLORS.SUCCESS };
    case 'homing':
      return { value: w('homing'), color: WIDGET_COLORS.SUCCESS };
    case 'paused':
      return { value: w('paused'), color: WIDGET_COLORS.WARNING };
    case 'waiting':
      return { value: w('waiting'), color: WIDGET_COLORS.NEUTRAL };
    default:
      return { value: w('unknown'), color: WIDGET_COLORS.NEUTRAL };
  }
}

export function widgetContent(app, { settings = {}, language = 'en' } = {}) {
  const lang = ['en', 'fr', 'de', 'es'].includes(language) ? language : 'en';
  const w = (key, ...args) => t(WIDGET_TEXT[key], lang, ...args);
  const table = app.table;
  const snap = table?.snapshot();
  if (!table || !snap || !settings.device || settings.device !== app.deviceId()) {
    return {
      ttl_seconds: 300,
      components: [{ type: 'text', variant: 'caption', text: localized(WIDGET_TEXT.unreachable) }],
    };
  }
  const ids = idsOf(app.ctx.gladys, table.sisbotId);
  const hidden = hiddenOf(settings);
  const components = [
    { type: 'text', variant: 'heading', text: clip(nameOf(app, settings.device)) },
  ];

  if (!hidden.has('details')) {
    components.push({
      type: 'status',
      items: [
        { label: w('state'), icon: 'activity', ...stateRow(table, snap, w) },
        { label: w('playlist'), icon: 'list', value: clip(snap.playlist ?? w('unknown')) },
        { label: w('track'), icon: 'disc', value: clip(snap.track ?? w('unknown')) },
      ],
    });
  }
  if (!hidden.has('brightness')) {
    components.push({
      type: 'value',
      label: w('brightness'),
      device_feature: ids.feature(FEATURES.BRIGHTNESS),
      icon: 'sun',
    });
  }
  // Asleep, the table only wakes up: no play button.
  if (!hidden.has('play_button') && table.online && !snap.sleeping) {
    const moving = snap.moving === true;
    components.push({
      type: 'button',
      label: moving ? w('pause') : w('play'),
      icon: moving ? 'pause' : 'play',
      style: 'secondary',
      action: { key: moving ? 'pause' : 'play' },
    });
  }
  if (!hidden.has('sleep_button') && table.online) {
    components.push({
      type: 'button',
      label: snap.sleeping ? w('wake') : w('sleep'),
      icon: snap.sleeping ? 'sunrise' : 'moon',
      style: 'secondary',
      action: { key: snap.sleeping ? 'wake' : 'sleep' },
    });
  }
  return { ttl_seconds: 60, components };
}

export async function widgetAction(app, actionKey, params, { settings = {} } = {}) {
  const table = app.requireDevice(settings.device);
  try {
    switch (actionKey) {
      case 'play':
        await table.play();
        app.confirmLater(FEATURES.PLAY);
        return localized(TOAST.play);
      case 'pause':
        await table.pause();
        app.confirmLater(FEATURES.PLAY);
        return localized(TOAST.pause);
      case 'sleep':
        await table.sleep();
        app.confirmLater(FEATURES.POWER);
        return localized(TOAST.sleep);
      case 'wake':
        await table.wake();
        app.confirmLater(FEATURES.POWER);
        return localized(TOAST.wake);
      default:
        throw new SisbotError('invalid');
    }
  } catch (err) {
    throw failureOf(err);
  }
}

export const WIDGETS = Object.freeze({
  [WIDGET_KEY]: {
    get: async (app, request) => widgetContent(app, request),
    action: async (app, actionKey, params, context) =>
      widgetAction(app, actionKey, params, context),
  },
});
