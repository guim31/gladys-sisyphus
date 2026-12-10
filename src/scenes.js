// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`) and the scene triggers the code
// fires (manifest `scene_triggers`, fired in src/app.js).
//
// - `play_playlist`: a playlist by its NAME (what a user can type in a
//   scene), with shuffle on or off if asked: the shuffle is not a feature.
// - `play_track`: one track of the library on its own; the tracks are not
//   in any feature (a library holds hundreds of them).
// - trigger `track_changed`: a new track starts (name and playlist given to
//   the scene, e.g. to announce it).
// - trigger `playback_finished`: the table stopped by itself at the end of
//   its playlist or track, which the "Playing" feature cannot tell apart
//   from a pause.
// -----------------------------------------------------------------------------

import { failureOf } from './errors.js';
import { ActionFailure, ERRORS, localized } from './i18n.js';

export const SCENE_TRIGGER_KEYS = Object.freeze(['track_changed', 'playback_finished']);

const norm = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase();

/** A playlist by id, or by name (case ignored). */
export function findPlaylist(table, value) {
  const playlists = table.playlists();
  const wanted = norm(value);
  return (
    playlists.find((playlist) => String(playlist.id) === String(value)) ??
    playlists.find((playlist) => norm(playlist.name) === wanted)
  );
}

/** A track of the library by name (case ignored), or by id. */
export function findTrack(table, value) {
  const tracks = table.tracks();
  const wanted = norm(value);
  return (
    tracks.find((track) => norm(track.name) === wanted) ??
    tracks.find((track) => String(track.id) === String(value))
  );
}

const SHUFFLE = Object.freeze({ on: true, off: false });

async function playPlaylist(app, fields) {
  const table = app.requireDevice(fields.device);
  const wanted = String(fields.playlist ?? '').trim();
  if (!wanted) {
    throw new ActionFailure(localized(ERRORS.no_playlist));
  }
  const playlist = findPlaylist(table, wanted);
  if (!playlist) {
    const names =
      table
        .playlists()
        .map((entry) => entry.name.trim())
        .join(', ')
        .slice(0, 120) || '—';
    throw new ActionFailure(localized(ERRORS.unknown_playlist, wanted, names));
  }
  const shuffle = SHUFFLE[fields.shuffle];
  try {
    await table.playPlaylist(playlist.id, { shuffle });
  } catch (err) {
    throw failureOf(err);
  }
  app.confirmLater('playlist');
  app.ctx.log.info(`Scene: play the playlist ${playlist.name}`);
  return { playlist: playlist.name.trim() };
}

async function playTrack(app, fields) {
  const table = app.requireDevice(fields.device);
  const wanted = String(fields.track ?? '').trim();
  const track = wanted ? findTrack(table, wanted) : undefined;
  if (!track) {
    throw new ActionFailure(localized(ERRORS.unknown_track, wanted || '—'));
  }
  try {
    await table.playTrack(track.id);
  } catch (err) {
    throw failureOf(err);
  }
  app.confirmLater('track');
  app.ctx.log.info(`Scene: play the track ${track.name}`);
  return { track: track.name.trim() };
}

export const SCENE_ACTIONS = Object.freeze({
  play_playlist: playPlaylist,
  play_track: playTrack,
});
