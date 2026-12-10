// -----------------------------------------------------------------------------
// The pieces without the network: the Engine.IO 3 packets, the HTTP body,
// the model merge and the derived state, the configuration.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeConfig, parseHost } from '../src/config.js';
import { SisbotError, post } from '../src/sisyphus/http.js';
import { parsePacket } from '../src/sisyphus/socket.js';
import { Table } from '../src/sisyphus/table.js';

const COLLECTION = JSON.parse(
  await readFile(new URL('./fixtures/sisbot/collection.json', import.meta.url), 'utf8'),
);
const TABLE_ID = 'pi_00000000c0ffee01';

test('Engine.IO 3 / Socket.IO 2 packets', () => {
  assert.deepEqual(
    parsePacket('0{"sid":"abc","upgrades":[],"pingInterval":1000,"pingTimeout":7000}'),
    {
      type: 'open',
      sid: 'abc',
      upgrades: [],
      pingInterval: 1000,
      pingTimeout: 7000,
    },
  );
  assert.deepEqual(parsePacket('40'), { type: 'connect' });
  assert.deepEqual(parsePacket('3'), { type: 'pong' });
  assert.deepEqual(parsePacket('41'), { type: 'disconnect' });
  assert.deepEqual(parsePacket('42["set",[{"id":"x","state":"paused"}]]'), {
    type: 'event',
    name: 'set',
    args: [[{ id: 'x', state: 'paused' }]],
  });
  // Namespace and ack id.
  assert.deepEqual(parsePacket('42/,12["set",{"id":"x"}]'), {
    type: 'event',
    name: 'set',
    args: [{ id: 'x' }],
  });
  assert.equal(parsePacket('42[broken'), undefined);
  assert.equal(parsePacket(''), undefined);
});

test('the HTTP body is the form the sisbot server parses', async () => {
  let seen;
  const fetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ err: null, resp: { id: TABLE_ID, brightness: 0.5 } }), {
      headers: { 'content-type': 'application/json' },
    });
  };
  const resp = await post({
    host: '192.0.2.40',
    port: 3002,
    endpoint: 'set_brightness',
    data: { value: 0.5 },
    fetch,
  });
  assert.deepEqual(resp, { id: TABLE_ID, brightness: 0.5 });
  assert.equal(seen.url, 'http://192.0.2.40:3002/sisbot/set_brightness');
  assert.equal(seen.init.method, 'POST');
  const form = new URLSearchParams(seen.init.body);
  assert.deepEqual(JSON.parse(form.get('data')), { data: { value: 0.5 } });
});

test('HTTP errors: refused, not JSON, unreachable', async () => {
  const answer =
    (body, status = 200) =>
    async () =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  const call = (fetch) => post({ host: '192.0.2.40', port: 3002, endpoint: 'play', fetch });
  await assert.rejects(call(answer({ err: 'No Connection', resp: null })), (err) => {
    assert.ok(err instanceof SisbotError);
    assert.equal(err.code, 'refused');
    assert.equal(err.message, 'No Connection');
    return true;
  });
  await assert.rejects(call(answer('<html>router</html>')), { code: 'protocol' });
  await assert.rejects(call(answer({ err: null }, 404)), { code: 'protocol' });
  await assert.rejects(
    call(async () => {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    }),
    { code: 'unreachable', message: 'ECONNREFUSED' },
  );
});

test('the models merge key by key, and the derived state follows', () => {
  // Manual timers: the settling of a stop runs when the test says so.
  const due = [];
  const timers = {
    setTimeout: (fn) => due.push(fn),
    clearTimeout: () => {},
    now: () => 0,
  };
  const table = new Table({ host: '192.0.2.40', port: 3002, fallbackMs: 60_000, timers });
  const events = [];
  table.on('identity', (id) => events.push(`identity ${id}`));
  table.on('library', () => events.push('library'));
  table.merge(structuredClone(COLLECTION));
  assert.deepEqual(events, [`identity ${TABLE_ID}`, 'library']);
  assert.deepEqual(
    table.playlists().map((p) => p.name),
    ['Default Playlist', 'Evening'],
  );
  assert.equal(table.tracks().length, 6);
  assert.deepEqual(table.snapshot(), {
    status: 'playing',
    moving: true,
    ended: false,
    sleeping: false,
    brightness: 0.8,
    speed: 0.35,
    playlistId: 'F42695C4-AE32-4956-8C7D-0FF6A7E9D492',
    playlist: 'Default Playlist',
    trackId: 'C3D8BC17-E2E1-4D6D-A91F-80FBB65620B8',
    track: 'Tensig 1',
    shuffle: false,
  });
  // A push without type, only the changed keys (`state` drops the lists).
  table.merge([{ id: TABLE_ID, state: 'homing', is_sleeping: 'false' }]);
  assert.equal(table.snapshot().moving, true);
  table.merge({
    id: TABLE_ID,
    state: 'waiting',
    active_playlist_id: 'false',
    active_track: { id: 'false' },
  });
  // A stop after a moving state settles first (it may be a track change).
  assert.equal(table.snapshot().moving, true);
  assert.equal(table.snapshot().ended, false);
  due.splice(0).forEach((fn) => fn());
  const snap = table.snapshot();
  assert.equal(snap.moving, false);
  assert.equal(snap.ended, true);
  assert.equal(snap.playlistId, null);
  assert.equal(snap.trackId, null);
  assert.equal(table.playlists().length, 2, 'the library survives partial pushes');
  // Values out of range are clamped, junk is unknown.
  table.merge({ id: TABLE_ID, brightness: 1.4, speed: 'fast' });
  assert.equal(table.snapshot().brightness, 1);
  assert.equal(table.snapshot().speed, undefined);
  // Garbage is ignored.
  table.merge([null, 'x', { name: 'no id' }]);
  assert.equal(events.filter((e) => e === 'library').length, 1);
});

test('a single track out of any playlist: its name from the library', () => {
  const table = new Table({ host: '192.0.2.40', port: 3002, fallbackMs: 60_000 });
  table.merge(structuredClone(COLLECTION));
  table.merge({
    id: TABLE_ID,
    active_playlist_id: 'false',
    active_track: { id: '2B34822B-0A27-4398-AE19-23A3C83F1220' },
  });
  assert.equal(table.snapshot().track, 'Sine');
});

test('the configuration: address pasted from a browser, bounds, defaults', () => {
  assert.deepEqual(parseHost('http://192.0.2.40:3002/'), { host: '192.0.2.40', port: 3002 });
  assert.deepEqual(parseHost(' sisyphus.local '), { host: 'sisyphus.local', port: undefined });
  assert.deepEqual(parseHost('a b'), { host: '', port: undefined });
  assert.deepEqual(parseHost('[2001:db8::10]:3002'), { host: '2001:db8::10', port: 3002 });
  assert.deepEqual(parseHost('http://[2001:db8::10]/'), { host: '2001:db8::10', port: undefined });
  assert.deepEqual(normalizeConfig({ host: '192.0.2.40:80', port: 3002 }).port, 80);
  assert.deepEqual(normalizeConfig({}), {
    host: '',
    port: 3002,
    fallback_interval: 60,
    language: 'fr',
  });
  assert.equal(normalizeConfig({ fallback_interval: '2' }).fallback_interval, 10);
  assert.equal(normalizeConfig({ fallback_interval: 99999 }).fallback_interval, 3600);
  assert.equal(normalizeConfig({ language: 'it' }).language, 'fr');
});
