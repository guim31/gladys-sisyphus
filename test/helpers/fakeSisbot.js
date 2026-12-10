// -----------------------------------------------------------------------------
// A fake Sisyphus table on the loopback interface, faithful to the sisbot
// server (server.js and sisbot.js of the Sisyphus Industries code):
//
// - HTTP `POST /sisbot/<endpoint>`, form body `data=<JSON of { data }>`,
//   answer `{ err, resp }`; every endpoint but `state` and `connect` also
//   pushes its `resp` to the sockets (`socket_update`);
// - socket.io 2.x (the version of the server, Engine.IO 3) on the same port,
//   with its ping settings (1 s / 7 s), pushing `set` with the state at once
//   on connection.
//
// Test handles: `fake.models`, `fake.calls`, `fake.push()`, `fake.finishTrack()`,
// `fake.finishPlayback()`, `fake.down()`/`fake.up()` (HTTP refused) and
// `fake.dropSockets()`.
// -----------------------------------------------------------------------------

import http from 'node:http';
import { readFileSync } from 'node:fs';
import io from 'socket.io';

const COLLECTION = JSON.parse(
  readFileSync(new URL('../fixtures/sisbot/collection.json', import.meta.url), 'utf8'),
);

const pick = (object, keys) =>
  Object.fromEntries(keys.filter((key) => key in object).map((key) => [key, object[key]]));

export async function startFakeSisbot({ port = 0, host = '127.0.0.1', socket = true } = {}) {
  const models = new Map(structuredClone(COLLECTION).map((model) => [model.id, model]));
  const sisbot = [...models.values()].find((model) => model.type === 'sisbot');
  const calls = [];
  let refusing = false;
  let pauseAt;

  const stateResp = () => {
    const state = structuredClone(sisbot);
    delete state.playlist_ids;
    delete state.track_ids;
    const out = [state];
    if (sisbot.active_playlist_id !== 'false') {
      const playlist = structuredClone(models.get(sisbot.active_playlist_id));
      delete playlist.tracks;
      out.push(playlist);
    }
    return out;
  };

  const services = {
    connect: () => [
      ...[...models.values()].filter((m) => m !== sisbot).map((m) => structuredClone(m)),
      structuredClone(sisbot),
    ],
    exists: () =>
      pick(sisbot, ['id', 'state', 'type', 'pi_id', 'name', 'hostname', 'local_ip', 'cson']),
    state: () => stateResp(),
    play: () => {
      if (pauseAt !== undefined && Date.now() - pauseAt < 300) {
        // The real server refuses a play within 3 s of a pause.
        return { err: 'Still waiting for Pause to complete', resp: pick(sisbot, ['id', 'state']) };
      }
      // Like the server: `play` resumes the plotter, which does nothing on
      // a table that finished its playlist (`waiting`).
      if (sisbot.state === 'paused') {
        sisbot.state = 'playing';
        sisbot.is_waiting_between_tracks = 'false';
      }
      return pick(sisbot, ['id', 'is_waiting_between_tracks', 'state', 'active_track']);
    },
    pause: () => {
      sisbot.state = 'paused';
      pauseAt = Date.now();
      return pick(sisbot, ['id', 'state']);
    },
    set_brightness: (data) => {
      sisbot.brightness = Math.min(1, Math.max(0, Number(data.value)));
      return structuredClone(sisbot);
    },
    set_speed: (data) => {
      sisbot.speed = Math.min(1, Math.max(0, Number(data.value)));
      return structuredClone(sisbot);
    },
    sleep_sisbot: () => {
      if (sisbot.is_sleeping === 'false') {
        sisbot._brightness = sisbot.brightness;
        sisbot.brightness = 0;
        sisbot.state = 'paused';
        sisbot.is_sleeping = 'true';
      }
      return pick(sisbot, ['id', 'state', 'is_sleeping', 'brightness']);
    },
    wake_sisbot: () => {
      if (sisbot.is_sleeping !== 'false') {
        sisbot.brightness = sisbot._brightness ?? 0.8;
        sisbot.is_sleeping = 'false';
      }
      return pick(sisbot, ['id', 'state', 'is_sleeping']);
    },
    set_playlist: (data) => {
      if (!data || !data.id) {
        return { err: 'No playlist', resp: null };
      }
      const playlist = { ...(models.get(data.id) ?? {}), ...data };
      models.set(data.id, playlist);
      const index = Number.isInteger(playlist.active_track_index) ? playlist.active_track_index : 0;
      const track = playlist.tracks[playlist.sorted_tracks?.[index] ?? index] ?? playlist.tracks[0];
      Object.assign(sisbot, {
        is_homed: 'false',
        active_playlist_id: data.id,
        active_track: track,
        is_shuffle: playlist.is_shuffle,
        is_loop: playlist.is_loop,
        is_waiting_between_tracks: 'false',
      });
      if (sisbot.state === 'waiting' || sisbot.state === 'paused') {
        sisbot.state = 'homing';
      }
      push([
        pick(playlist, ['id', 'is_shuffle', 'is_loop', 'active_track_index', 'active_track_id']),
        pick(sisbot, ['id', 'state', 'active_playlist_id', 'active_track', 'is_shuffle']),
      ]);
      return { resp: structuredClone(playlist), silent: true };
    },
    set_track: (data) => {
      if (!data || !data.id) {
        return { err: 'No track', resp: null };
      }
      if (
        sisbot.active_playlist_id === 'false' &&
        sisbot.active_track?.id === data.id &&
        sisbot.state === 'playing'
      ) {
        return { err: 'already playing', resp: null };
      }
      const track = { ...(models.get(data.id) ?? {}), ...data };
      models.set(data.id, track);
      Object.assign(sisbot, {
        active_playlist_id: 'false',
        active_track: track,
        is_shuffle: 'false',
      });
      if (sisbot.state === 'waiting' || sisbot.state === 'paused') {
        sisbot.state = 'homing';
      }
      return [structuredClone(sisbot), structuredClone(track)];
    },
  };

  const server = http.createServer((req, res) => {
    const match = /^\/sisbot\/([a-z_]+)$/.exec(req.url ?? '');
    if (req.method !== 'POST' || !match) {
      res.writeHead(404).end('Not found');
      return;
    }
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      if (refusing) {
        req.socket.destroy();
        return;
      }
      const endpoint = match[1];
      let data;
      try {
        const raw = new URLSearchParams(body).get('data');
        data = JSON.parse(raw ?? '{}').data;
      } catch {
        data = undefined;
      }
      calls.push({ endpoint, data });
      const service = services[endpoint];
      if (!service) {
        // The real server throws, logs, and never answers: the request
        // times out on the client side. Here: a 500, faster for the tests.
        res.writeHead(500).end();
        return;
      }
      let out = service(data ?? {});
      if (!(out && typeof out === 'object' && ('err' in out || 'silent' in out))) {
        out = { err: null, resp: out };
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ err: out.err ?? null, resp: out.resp ?? null }));
      if (!out.err && !out.silent && endpoint !== 'state' && endpoint !== 'connect') {
        push(out.resp);
      }
    });
  });

  const sockets = new Set();
  const ioServer = socket ? io(server, { pingTimeout: 7000, pingInterval: 1000 }) : undefined;
  ioServer?.on('connection', (client) => {
    sockets.add(client);
    client.emit('set', stateResp());
    client.on('disconnect', () => sockets.delete(client));
  });

  function push(payload) {
    for (const client of sockets) {
      client.emit('set', payload);
    }
  }

  await new Promise((resolve) => server.listen(port, host, resolve));

  return {
    get port() {
      return server.address().port;
    },
    models,
    sisbot,
    calls,
    sockets,
    push,
    /** The playlist moves on to its next track. */
    finishTrack() {
      const playlist = models.get(sisbot.active_playlist_id);
      const next = (playlist.active_track_index + 1) % playlist.tracks.length;
      playlist.active_track_index = next;
      playlist.active_track_id = playlist.tracks[next].id;
      sisbot.active_track = playlist.tracks[next];
      // Like the server: `waiting` is pushed while the next track starts.
      sisbot.state = 'waiting';
      push(pick(sisbot, ['id', 'state']));
      sisbot.state = 'playing';
      push(pick(playlist, ['id', 'active_track_index', 'active_track_id']));
      push(pick(sisbot, ['id', 'state', 'active_track']));
    },
    /** The end of a single track: the server pauses, waiting between tracks. */
    finishSingleTrack() {
      sisbot.state = 'paused';
      sisbot.is_waiting_between_tracks = 'true';
      push(pick(sisbot, ['id', 'state', 'is_waiting_between_tracks']));
    },
    /** The end of a playlist without loop: the table waits. */
    finishPlayback() {
      sisbot.state = 'waiting';
      push(pick(sisbot, ['id', 'state']));
    },
    down() {
      refusing = true;
    },
    up() {
      refusing = false;
    },
    dropSockets() {
      for (const client of sockets) {
        client.disconnect(true);
      }
    },
    async close() {
      ioServer?.close();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
