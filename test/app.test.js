// -----------------------------------------------------------------------------
// The integration end to end: the SDK's fake Gladys on one side, a fake
// sisbot server (HTTP + socket.io 2) on the loopback interface on the other,
// the real HTTP and Socket.IO code in between.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../src/app.js';
import { startFakeSisbot } from './helpers/fakeSisbot.js';
import { FAST, createWorld, recordingLogger, sleep, until } from './helpers/world.js';

const DEFAULT_PLAYLIST = 'F42695C4-AE32-4956-8C7D-0FF6A7E9D492';
const EVENING = '452e628f-fe10-4858-9ed0-fc4b47b6d2e9';

test('the table, its features and its states', async () => {
  const world = await createWorld();
  try {
    const device = world.device();
    assert.equal(device.name, 'Living room table');
    assert.ok(device.external_id.endsWith(':table:pi_00000000c0ffee01'));
    assert.equal(device.should_poll, false);
    assert.deepEqual(
      device.features.map((f) => `${f.category}/${f.type}`),
      [
        'switch/binary',
        'switch/binary',
        'light/brightness',
        'switch/dimmer',
        'text/select',
        'text/text',
      ],
    );
    assert.deepEqual(world.feature('playlist').supported_options, [
      { value: DEFAULT_PLAYLIST, label: 'Default Playlist' },
      { value: EVENING, label: 'Evening' },
      { value: 'none', label: 'None (single track)' },
    ]);
    await until(() => world.state('track') !== undefined, 'the states');
    assert.equal(world.state('power'), 1);
    assert.equal(world.state('play'), 1);
    assert.equal(world.state('brightness'), 80);
    assert.equal(world.state('speed'), 35);
    assert.equal(world.state('playlist'), DEFAULT_PLAYLIST);
    assert.equal(world.state('track'), 'Tensig 1');
    assert.ok(world.gladys.fake.transports.some((t) => t.transport === 'local'));
    assert.equal(world.gladys.fake.connectionStatus.connected, true);
    // Live updates over socket.io.
    await until(() => world.fake.sockets.size === 1, 'the socket');
  } finally {
    await world.close();
  }
});

test('commands from Gladys reach the table, and its pushes come back', async () => {
  const world = await createWorld();
  try {
    await until(() => world.fake.sockets.size === 1, 'the socket');
    const device = world.device();
    const set = (key, value) => world.gladys.fake.setValue(device, world.feature(key), value);

    assert.equal((await set('play', 0)).success, true);
    await until(() => world.state('play') === 0, 'paused');
    assert.equal(world.fake.sisbot.state, 'paused');

    assert.equal((await set('brightness', 40)).success, true);
    assert.deepEqual(world.fake.calls.at(-1), {
      endpoint: 'set_brightness',
      data: { value: 0.4 },
    });
    await until(() => world.state('brightness') === 40, 'brightness');

    assert.equal((await set('speed', 70)).success, true);
    assert.deepEqual(world.fake.calls.at(-1), { endpoint: 'set_speed', data: { value: 0.7 } });
    await until(() => world.state('speed') === 70, 'speed');

    assert.equal((await set('power', 0)).success, true);
    await until(() => world.state('power') === 0, 'asleep');
    assert.equal(world.fake.sisbot.is_sleeping, 'true');
    assert.equal((await set('power', 1)).success, true);
    await until(() => world.state('power') === 1, 'awake');

    // A playlist from its select: the whole playlist object is sent.
    await sleep(350);
    assert.equal((await set('playlist', EVENING)).success, true);
    const call = world.fake.calls.find((c) => c.endpoint === 'set_playlist');
    assert.equal(call.data.id, EVENING);
    assert.equal(call.data.tracks.length, 3);
    await until(() => world.state('playlist') === EVENING, 'the new playlist');
    await until(() => world.state('track') === 'Erase', 'its first track');

    // "None" is a state, not a command.
    const none = await set('playlist', 'none');
    assert.equal(none.success, false);
    // The track is read only.
    assert.equal((await set('track', 'x')).success, false);
  } finally {
    await world.close();
  }
});

test('the triggers: a new track, the end of the playback', async () => {
  const world = await createWorld();
  try {
    await until(() => world.fake.sockets.size === 1, 'the socket');
    await until(() => world.state('track') === 'Tensig 1', 'the first track');
    assert.deepEqual(world.gladys.fake.sceneEvents, []);
    world.fake.finishTrack();
    await until(() => world.gladys.fake.sceneEvents.length === 1, 'track_changed');
    assert.deepEqual(world.gladys.fake.sceneEvents[0], {
      key: 'track_changed',
      data: { device: world.device().external_id, track: 'Sine', playlist: 'Default Playlist' },
    });
    await until(() => world.state('track') === 'Sine', 'the new track');
    world.fake.finishPlayback();
    await until(() => world.gladys.fake.sceneEvents.length === 2, 'playback_finished');
    assert.deepEqual(world.gladys.fake.sceneEvents[1], {
      key: 'playback_finished',
      data: { device: world.device().external_id, playlist: 'Default Playlist' },
    });
    await until(() => world.state('play') === 0, 'stopped');
    // A pause is not an end.
    await world.gladys.fake.setValue(world.device(), world.feature('play'), 1);
    await world.gladys.fake.setValue(world.device(), world.feature('play'), 0);
    await sleep(100);
    assert.equal(world.gladys.fake.sceneEvents.length, 2);
  } finally {
    await world.close();
  }
});

test('between two tracks, the transient waiting is neither an end nor a pause', async () => {
  const world = await createWorld();
  try {
    await until(() => world.fake.sockets.size === 1, 'the socket');
    await until(() => world.state('track') === 'Tensig 1', 'the first track');
    const plays = () =>
      world.gladys.fake.states
        .filter((s) => s.device_feature_external_id === world.feature('play').external_id)
        .map((s) => s.state);
    const before = plays().length;
    world.fake.finishTrack();
    await until(() => world.state('track') === 'Sine', 'the new track');
    await sleep(300);
    assert.deepEqual(
      world.gladys.fake.sceneEvents.map((e) => e.key),
      ['track_changed'],
    );
    assert.ok(!plays().slice(before).includes(0), 'no 1/0/1 flap of the play feature');
  } finally {
    await world.close();
  }
});

test('the end of a single track fires playback_finished; play starts it again', async () => {
  const world = await createWorld();
  try {
    await until(() => world.fake.sockets.size === 1, 'the socket');
    const device = world.device().external_id;
    assert.equal(
      (await world.gladys.fake.sceneAction('play_track', { device, track: 'Sine' })).success,
      true,
    );
    await until(() => world.state('playlist') === 'none', 'a single track');
    world.fake.finishSingleTrack();
    await until(
      () => world.gladys.fake.sceneEvents.some((e) => e.key === 'playback_finished'),
      'playback_finished',
    );
    await until(() => world.state('play') === 0, 'stopped');
    assert.ok(!world.logger.lines.info.some((l) => l.includes('finished')));
  } finally {
    await world.close();
  }
});

test('play on a table that finished its playlist starts the playlist again', async () => {
  const world = await createWorld();
  try {
    await until(() => world.fake.sockets.size === 1, 'the socket');
    await until(() => world.state('track') === 'Tensig 1', 'the first track');
    world.fake.finishPlayback();
    await until(() => world.state('play') === 0, 'stopped');
    const ack = await world.gladys.fake.setValue(world.device(), world.feature('play'), 1);
    assert.equal(ack.success, true);
    assert.equal(world.fake.calls.at(-1).endpoint, 'set_playlist');
    await until(() => world.state('play') === 1, 'moving again');
  } finally {
    await world.close();
  }
});

test('a Gladys reconnection sends the connection status again', async () => {
  const world = await createWorld();
  try {
    await until(() => world.gladys.fake.connectionStatus.connected === true, 'connected');
    world.gladys.fake.connectionStatus.connected = undefined;
    world.gladys.emit('connected');
    await until(() => world.gladys.fake.connectionStatus.connected === true, 'sent again');
  } finally {
    await world.close();
  }
});

test('without socket.io the states come from the HTTP fallback', async () => {
  const world = await createWorld({ socket: false, config: { fallback_interval: 10 } });
  try {
    await until(() => world.state('track') === 'Tensig 1', 'the states');
    assert.equal(world.app.table.socketOpen, false);
    assert.equal(world.gladys.fake.connectionStatus.connected, true);
    const ack = await world.gladys.fake.setValue(world.device(), world.feature('play'), 0);
    assert.equal(ack.success, true);
    // The answer of the command is merged at once.
    await until(() => world.state('play') === 0, 'paused');
  } finally {
    await world.close();
  }
});

test('outage: unreachable, then back, with one log line each', async () => {
  const fake = await startFakeSisbot();
  const port = fake.port;
  const world = await createWorld({ fake, config: { fallback_interval: 10 } });
  try {
    await until(() => world.state('track') !== undefined, 'the states');
    await fake.close();
    await until(
      () => world.gladys.fake.connectionStatus.connected === false,
      'the disconnected status',
    );
    assert.equal(world.gladys.fake.transports.at(-1).transport, 'unreachable');
    assert.ok(world.gladys.fake.connectionStatus.message.fr.includes('127.0.0.1'));
    await sleep(300);
    const lost = world.logger.lines.info.filter((l) => l.includes('lost')).length;
    assert.equal(lost, 1);
    assert.equal(world.logger.lines.warn.length, 0);

    const back = await startFakeSisbot({ port });
    world.fake = back;
    try {
      await until(
        () => world.gladys.fake.connectionStatus.connected === true,
        'the connection back',
        6_000,
      );
      await until(() => back.sockets.size === 1, 'the socket back', 6_000);
      assert.equal(world.gladys.fake.transports.at(-1).transport, 'local');
      assert.ok(world.logger.lines.info.some((l) => l.includes('Connection restored')));
    } finally {
      world.app.stop();
      await back.close();
    }
  } finally {
    world.app.stop();
    await world.gladys.disconnect();
  }
});

test('a table that never answers: one warning, a red status, no device', async () => {
  const logger = recordingLogger();
  // A closed port on the loopback interface.
  const fake = await startFakeSisbot();
  const port = fake.port;
  await fake.close();
  const gladys = createFakeGladys({
    config: { host: '127.0.0.1', port, fallback_interval: 10, language: 'fr' },
  });
  const app = createApp(gladys, { logger, timings: FAST.app, tableTimings: FAST.table });
  try {
    await gladys.connect();
    await until(() => gladys.fake.connectionStatus?.connected === false, 'the red status');
    await sleep(300);
    assert.equal(logger.lines.warn.length, 1);
    assert.equal(gladys.fake.discoveredDevices.length, 0);
    const ack = await gladys.fake.action('check_connection');
    assert.equal(ack.success, false);
    assert.match(ack.error.fr, /Pas de réponse/);
  } finally {
    app.stop();
    await gladys.disconnect();
  }
});

test('no address: a status asking for one, and a red test', async () => {
  const gladys = createFakeGladys({ config: { host: '' } });
  const app = createApp(gladys, { logger: recordingLogger() });
  try {
    await gladys.connect();
    await until(() => gladys.fake.connectionStatus?.connected === false, 'the status');
    assert.match(gladys.fake.connectionStatus.message.fr, /adresse IP/);
    const ack = await gladys.fake.action('check_connection');
    assert.equal(ack.success, false);
  } finally {
    app.stop();
    await gladys.disconnect();
  }
});

test('the connection test lists the library', async () => {
  const world = await createWorld({ config: { language: 'fr' } });
  try {
    const ack = await world.gladys.fake.action('check_connection');
    assert.equal(ack.success, true);
    assert.equal(
      ack.data.message.fr,
      'Connecté à Living room table (127.0.0.1) : 2 playlist(s), 6 piste(s).',
    );
  } finally {
    await world.close();
  }
});

test('a normal cycle writes nothing at the info level', async () => {
  const world = await createWorld();
  try {
    await until(() => world.fake.sockets.size === 1, 'the socket');
    const before = world.logger.lines.info.length;
    world.fake.push({ id: world.fake.sisbot.id, brightness: 0.5 });
    world.fake.sisbot.brightness = 0.5;
    await until(() => world.state('brightness') === 50, 'the pushed brightness');
    world.fake.finishTrack();
    await until(() => world.gladys.fake.sceneEvents.length === 1, 'the trigger');
    assert.equal(world.logger.lines.info.length, before);
    assert.equal(world.logger.lines.warn.length, 0);
  } finally {
    await world.close();
  }
});

test('the states are published again when the device is created', async () => {
  const world = await createWorld({ create: false });
  try {
    await sleep(100);
    assert.equal(world.gladys.fake.states.length, 0);
    await world.gladys.fake.deviceCreated(world.device());
    await until(() => world.state('track') === 'Tensig 1', 'the states');
    assert.ok(world.gladys.fake.widgetRefreshes.includes('sand_table'));
  } finally {
    await world.close();
  }
});
