// -----------------------------------------------------------------------------
// One Sisyphus table: its models (the table state, the playlists, the
// tracks, as the sisbot server holds them), kept up to date by the
// Socket.IO pushes, with an HTTP polling fallback while the socket is down.
//
// The models are merged by id, key by key, like the server's own Backbone
// collection and the `sisyphus-control` library: a push carries only the
// keys that changed (`{ id, state }`), without `type`.
//
// Events:
//   `online` (boolean)   the table answers / stopped answering
//   `update`             a model changed
//   `library`            the list of playlists or tracks changed
//   `identity`           the table id (and name) became known
// -----------------------------------------------------------------------------

import { EventEmitter } from 'node:events';
import { SisbotError, post } from './http.js';
import { SisbotSocket } from './socket.js';

export const realTimers = Object.freeze({
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (timer) => clearTimeout(timer),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (timer) => clearInterval(timer),
  now: () => Date.now(),
});

export const TABLE_TIMINGS = Object.freeze({
  /** HTTP request timeout. */
  requestMs: 8_000,
  /** Socket reconnection delays (doubled up to the max). */
  socketRetryMs: 5_000,
  socketRetryMaxMs: 120_000,
  /** Full reload of the library (playlists, tracks) even with a live socket. */
  libraryMs: 30 * 60_000,
  /** Socket handshake timeout. */
  socketOpenMs: 10_000,
});

/** States in which the ball is moving (or about to). */
export const MOVING_STATES = Object.freeze(['playing', 'homing', 'streaming']);

const isTrue = (value) => value === true || value === 'true';
const noTrack = (id) => id === undefined || id === null || id === 'false' || id === false;

export class Table extends EventEmitter {
  /**
   * @param {object} options
   * @param {string} options.host
   * @param {number} options.port
   * @param {number} options.fallbackMs polling interval while the socket is down
   */
  constructor({ host, port, fallbackMs, timers = realTimers, timings, fetch, WebSocket }) {
    super();
    this.host = host;
    this.port = port;
    this.fallbackMs = fallbackMs;
    this.timers = timers;
    this.timings = { ...TABLE_TIMINGS, ...timings };
    this.fetch = fetch;
    this.WebSocket = WebSocket;
    /** id -> model */
    this.models = new Map();
    this.sisbotId = undefined;
    this.online = false;
    this.libraryLoaded = false;
    this.libraryKey = '';
    this.socket = undefined;
    this.socketRetryMs = this.timings.socketRetryMs;
    this.socketTimer = undefined;
    this.pollTimer = undefined;
    this.libraryTimer = undefined;
    this.polling = false;
    this.stopped = true;
  }

  // --- Lifecycle -------------------------------------------------------------

  start() {
    this.stopped = false;
    this.pollTimer = this.timers.setInterval(() => this.poll(), this.fallbackMs);
    this.libraryTimer = this.timers.setInterval(
      () => this.loadLibrary().catch(() => {}),
      this.timings.libraryMs,
    );
    this.poll();
    this.openSocket();
  }

  stop() {
    this.stopped = true;
    this.timers.clearInterval(this.pollTimer);
    this.timers.clearInterval(this.libraryTimer);
    this.timers.clearTimeout(this.socketTimer);
    this.pollTimer = undefined;
    this.libraryTimer = undefined;
    this.socketTimer = undefined;
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.close();
      this.socket = undefined;
    }
  }

  get socketOpen() {
    return Boolean(this.socket?.open);
  }

  openSocket() {
    if (this.stopped) {
      return;
    }
    const socket = new SisbotSocket({
      host: this.host,
      port: this.port,
      WebSocket: this.WebSocket,
      timers: this.timers,
      openTimeoutMs: this.timings.socketOpenMs,
    });
    this.socket = socket;
    socket.on('open', () => {
      this.socketRetryMs = this.timings.socketRetryMs;
      this.emit('socket', true);
      this.setOnline(true);
      // The server pushes its state at once; the library may have changed
      // while the socket was down.
      this.loadLibrary().catch(() => {});
    });
    socket.on('set', (payload) => {
      this.merge(payload);
    });
    socket.on('close', (reason) => {
      this.emit('socket', false, reason);
      this.timers.clearTimeout(this.socketTimer);
      this.socketTimer = this.timers.setTimeout(() => this.openSocket(), this.socketRetryMs);
      this.socketRetryMs = Math.min(this.socketRetryMs * 2, this.timings.socketRetryMaxMs);
      // Is the table gone, or only the socket?
      this.poll();
    });
    socket.connect();
  }

  /** Fallback: reads the state over HTTP when the socket is down. */
  async poll() {
    if (this.stopped || this.polling || (this.socketOpen && this.libraryLoaded)) {
      return;
    }
    this.polling = true;
    try {
      if (this.libraryLoaded) {
        this.merge(await this.request('state'));
      } else {
        await this.loadLibrary();
      }
      this.setOnline(true);
    } catch (err) {
      this.emit('failure', err);
      if (!this.socketOpen) {
        this.setOnline(false);
      }
    } finally {
      this.polling = false;
    }
  }

  /** `connect`: the whole collection (table, playlists, tracks). */
  async loadLibrary() {
    const resp = await this.request('connect');
    this.merge(resp);
    this.libraryLoaded = true;
    this.checkLibrary();
  }

  setOnline(online) {
    if (this.online !== online) {
      this.online = online;
      this.emit('online', online);
    }
  }

  // --- Models ----------------------------------------------------------------

  async request(endpoint, data) {
    return post({
      host: this.host,
      port: this.port,
      endpoint,
      data,
      timeoutMs: this.timings.requestMs,
      fetch: this.fetch,
    });
  }

  /** Merges one model or an array of models (`{ id, ... }`). */
  merge(payload) {
    const items = Array.isArray(payload) ? payload : [payload];
    let changed = false;
    for (const item of items) {
      if (!item || typeof item !== 'object' || item.id === undefined || item.id === null) {
        continue;
      }
      const id = String(item.id);
      const model = this.models.get(id);
      if (!model) {
        this.models.set(id, { ...item });
        changed = true;
      } else {
        for (const [key, value] of Object.entries(item)) {
          if (JSON.stringify(model[key]) !== JSON.stringify(value)) {
            model[key] = value;
            changed = true;
          }
        }
      }
      if (item.type === 'sisbot' && this.sisbotId !== id) {
        this.sisbotId = id;
        this.emit('identity', id);
      }
    }
    if (changed) {
      this.checkLibrary();
      this.emit('update');
    }
  }

  /** Emits `library` when the playlists or tracks (ids and names) changed. */
  checkLibrary() {
    const key = JSON.stringify([
      this.playlists().map((p) => [p.id, p.name]),
      this.tracks().map((t) => [t.id, t.name]),
    ]);
    if (key !== this.libraryKey) {
      this.libraryKey = key;
      this.emit('library');
    }
  }

  get state() {
    return this.sisbotId ? this.models.get(this.sisbotId) : undefined;
  }

  get name() {
    const name = this.state?.name;
    return typeof name === 'string' && name.trim() !== '' ? name.trim() : undefined;
  }

  ofType(type) {
    return [...this.models.values()].filter((model) => model.type === type);
  }

  /** The playlists, in the order of the table (`playlist_ids`), named ones only. */
  playlists() {
    return this.ordered('playlist', this.state?.playlist_ids);
  }

  /** The tracks of the library, in the order of the table (`track_ids`). */
  tracks() {
    return this.ordered('track', this.state?.track_ids);
  }

  ordered(type, ids) {
    const all = this.ofType(type).filter(
      (model) => typeof model.name === 'string' && model.name.trim() !== '',
    );
    if (!Array.isArray(ids)) {
      return all;
    }
    const rank = new Map(ids.map((id, index) => [String(id), index]));
    return all
      .filter((model) => rank.has(String(model.id)) || rank.size === 0)
      .sort((a, b) => rank.get(String(a.id)) - rank.get(String(b.id)));
  }

  /** The derived state Gladys shows. Undefined values are unknown. */
  snapshot() {
    const state = this.state;
    if (!state) {
      return undefined;
    }
    const playlistId = state.active_playlist_id;
    const playlist = noTrack(playlistId) ? undefined : this.models.get(String(playlistId));
    const active = state.active_track;
    const trackId = active && typeof active === 'object' ? active.id : undefined;
    let track;
    if (!noTrack(trackId)) {
      track = this.models.get(String(trackId))?.name ?? active.name;
    }
    const number = (value) => {
      const n = Number(value);
      return value === undefined || value === null || value === '' || !Number.isFinite(n)
        ? undefined
        : Math.min(1, Math.max(0, n));
    };
    return {
      status: typeof state.state === 'string' ? state.state : undefined,
      moving: typeof state.state === 'string' ? MOVING_STATES.includes(state.state) : undefined,
      sleeping: state.is_sleeping === undefined ? undefined : isTrue(state.is_sleeping),
      brightness: number(state.brightness),
      speed: number(state.speed),
      playlistId: noTrack(playlistId) ? null : String(playlistId),
      playlist: playlist?.name ?? null,
      trackId: noTrack(trackId) ? null : String(trackId),
      track: typeof track === 'string' && track.trim() !== '' ? track.trim() : null,
      shuffle: state.is_shuffle === undefined ? undefined : isTrue(state.is_shuffle),
    };
  }

  // --- Commands ----------------------------------------------------------------

  /** Sends a command and merges the answer (the socket repeats it). */
  async command(endpoint, data) {
    const resp = await this.request(endpoint, data);
    this.setOnline(true);
    this.merge(resp);
    return resp;
  }

  play() {
    return this.command('play');
  }

  pause() {
    return this.command('pause');
  }

  /** @param {number} value 0..1 */
  setBrightness(value) {
    return this.command('set_brightness', { value: clamp01(value) });
  }

  /** @param {number} value 0..1 */
  setSpeed(value) {
    return this.command('set_speed', { value: clamp01(value) });
  }

  sleep() {
    return this.command('sleep_sisbot');
  }

  wake() {
    return this.command('wake_sisbot');
  }

  /**
   * Plays a playlist from its model, as `sisyphus-control` does (the server
   * wants the whole playlist object), then `play` if the table was paused
   * (the server starts a waiting table by itself).
   * @param {string} id
   * @param {{ shuffle?: boolean }} [options]
   */
  async playPlaylist(id, { shuffle } = {}) {
    const model = this.models.get(String(id));
    if (!model || model.type !== 'playlist') {
      throw new SisbotError('unknown_playlist');
    }
    const data = { ...model };
    if (shuffle !== undefined) {
      data.is_shuffle = shuffle ? 'true' : 'false';
    }
    const paused = this.state?.state === 'paused';
    await this.command('set_playlist', data);
    await this.resume(paused);
  }

  /** Plays one track of the library on its own. */
  async playTrack(id) {
    const model = this.models.get(String(id));
    if (!model || model.type !== 'track') {
      throw new SisbotError('unknown_track');
    }
    const paused = this.state?.state === 'paused';
    await this.command('set_track', { ...model });
    await this.resume(paused);
  }

  /** A paused table loads the new selection but may stay paused: `play`. */
  async resume(wasPaused) {
    if (wasPaused || this.state?.state === 'paused') {
      try {
        await this.command('play');
      } catch {
        // The table may refuse a play right after a pause: the selection
        // stands, the user presses play again.
      }
    }
  }
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw new SisbotError('invalid');
  }
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
}
