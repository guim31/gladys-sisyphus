// -----------------------------------------------------------------------------
// The table -> one Gladys device and its states (pure).
//
// The device id is the id the table gives itself (`pi_<serial of the
// Raspberry Pi>`): it survives a new IP address and a renamed table.
//
//   power       switch/binary   1 = awake, 0 = asleep (sleep_sisbot / wake_sisbot)
//   play        switch/binary   1 = the ball moves (playing, homing), 0 = paused or finished
//   brightness  light/brightness 0..100 % (the LED ring)
//   speed       switch/dimmer   0..100 % of the speed range of the table
//   playlist    text/select     the playlists of the table, by id
//   track       text/text       the name of the current track (read only)
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as C,
  DEVICE_FEATURE_TYPES as T,
} from '@gladysassistant/integration-sdk';
import { NAMES, NONE, t } from './i18n.js';

export const DEVICE_TYPE = 'table';

/** Feature keys: frozen once published. */
export const FEATURES = Object.freeze({
  POWER: 'power',
  PLAY: 'play',
  BRIGHTNESS: 'brightness',
  SPEED: 'speed',
  PLAYLIST: 'playlist',
  TRACK: 'track',
});

/** The value of the playlist select when a single track plays. */
export const NO_PLAYLIST = 'none';

/** A table id made safe for an external id (`:` separates the parts). */
export const platformIdOf = (tableId) => String(tableId).replace(/[^A-Za-z0-9_.-]/g, '_');

export const idsOf = (gladys, tableId) => gladys.externalIds(DEVICE_TYPE, platformIdOf(tableId));

/** The feature key of a feature external id of this table, or undefined. */
export function featureKeyOf(gladys, tableId, featureExternalId) {
  if (!tableId) {
    return undefined;
  }
  const prefix = `${idsOf(gladys, tableId).device}:`;
  const id = String(featureExternalId ?? '');
  return id.startsWith(prefix) ? id.slice(prefix.length) : undefined;
}

/** The options of the playlist select: the id as value (names may repeat). */
export function playlistOptions(table, language) {
  const seen = new Map();
  const playlists = table.playlists();
  for (const playlist of playlists) {
    seen.set(playlist.name.trim(), (seen.get(playlist.name.trim()) ?? 0) + 1);
  }
  const options = playlists.map((playlist, index) => {
    const name = playlist.name.trim();
    return {
      value: String(playlist.id),
      label: seen.get(name) > 1 ? `${name} (${index + 1})` : name,
    };
  });
  options.push({ value: NO_PLAYLIST, label: t(NONE.playlist, language) });
  return options;
}

export function deviceName(table) {
  return table.name ?? 'Sisyphus';
}

export function buildDevice(gladys, table, config) {
  const ids = idsOf(gladys, table.sisbotId);
  const names = NAMES[config.language] ?? NAMES.en;
  const feature = (key, spec) => ({
    name: names[key],
    external_id: ids.feature(key),
    read_only: false,
    has_feedback: true,
    keep_history: false,
    ...spec,
  });
  return {
    name: deviceName(table),
    external_id: ids.device,
    should_poll: false,
    params: [{ name: 'IP_ADDRESS', value: config.host }],
    features: [
      feature(FEATURES.POWER, {
        category: C.SWITCH,
        type: T.SWITCH.BINARY,
        min: 0,
        max: 1,
        keep_history: true,
      }),
      feature(FEATURES.PLAY, {
        category: C.SWITCH,
        type: T.SWITCH.BINARY,
        min: 0,
        max: 1,
        keep_history: true,
      }),
      feature(FEATURES.BRIGHTNESS, {
        category: C.LIGHT,
        type: T.LIGHT.BRIGHTNESS,
        min: 0,
        max: 100,
      }),
      feature(FEATURES.SPEED, { category: C.SWITCH, type: T.SWITCH.DIMMER, min: 0, max: 100 }),
      feature(FEATURES.PLAYLIST, {
        category: C.TEXT,
        type: T.TEXT.SELECT,
        min: 0,
        max: 0,
        supported_options: playlistOptions(table, config.language),
      }),
      feature(FEATURES.TRACK, {
        category: C.TEXT,
        type: T.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
      }),
    ],
  };
}

export function buildDevices(gladys, table, config) {
  return table?.sisbotId ? [buildDevice(gladys, table, config)] : [];
}

/** The states of the table, only the known ones. */
export function tableStates(gladys, table, config) {
  const snap = table?.snapshot();
  if (!snap) {
    return [];
  }
  const id = (key) => idsOf(gladys, table.sisbotId).feature(key);
  const states = [];
  if (snap.sleeping !== undefined) {
    states.push({ device_feature_external_id: id(FEATURES.POWER), state: snap.sleeping ? 0 : 1 });
  }
  if (snap.moving !== undefined) {
    states.push({ device_feature_external_id: id(FEATURES.PLAY), state: snap.moving ? 1 : 0 });
  }
  if (snap.brightness !== undefined) {
    states.push({
      device_feature_external_id: id(FEATURES.BRIGHTNESS),
      state: Math.round(snap.brightness * 100),
    });
  }
  if (snap.speed !== undefined) {
    states.push({
      device_feature_external_id: id(FEATURES.SPEED),
      state: Math.round(snap.speed * 100),
    });
  }
  if (snap.playlistId === null || snap.playlist) {
    states.push({
      device_feature_external_id: id(FEATURES.PLAYLIST),
      text: snap.playlistId === null ? NO_PLAYLIST : snap.playlistId,
    });
  }
  if (snap.trackId === null || snap.track) {
    states.push({
      device_feature_external_id: id(FEATURES.TRACK),
      text: snap.trackId === null ? t(NONE.track, config.language) : snap.track,
    });
  }
  return states;
}
