// -----------------------------------------------------------------------------
// Scene actions against the fake table: success in green, every failure in
// red with a message in the four languages.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, sleep, until } from './helpers/world.js';

const EVENING = '452e628f-fe10-4858-9ed0-fc4b47b6d2e9';

test('play_playlist: by name, case ignored, with shuffle', async () => {
  const world = await createWorld();
  try {
    const device = world.device().external_id;
    const ack = await world.gladys.fake.sceneAction('play_playlist', {
      device,
      playlist: 'evening',
      shuffle: 'off',
    });
    assert.equal(ack.success, true);
    assert.deepEqual(ack.data.outputs, { playlist: 'Evening' });
    const call = world.fake.calls.find((c) => c.endpoint === 'set_playlist');
    assert.equal(call.data.id, EVENING);
    assert.equal(call.data.is_shuffle, 'false');
    await until(() => world.state('playlist') === EVENING, 'the playlist state');
  } finally {
    await world.close();
  }
});

test('play_playlist: unknown name, missing name, wrong device', async () => {
  const world = await createWorld();
  try {
    const device = world.device().external_id;
    const unknown = await world.gladys.fake.sceneAction('play_playlist', {
      device,
      playlist: 'Morning',
    });
    assert.equal(unknown.success, false);
    assert.equal(
      unknown.error.fr,
      'Pas de playlist « Morning » sur la table. Playlists : Default Playlist, Evening.',
    );
    const missing = await world.gladys.fake.sceneAction('play_playlist', { device });
    assert.equal(missing.success, false);
    assert.equal(missing.error.de, 'Wähle eine Playlist.');
    const other = await world.gladys.fake.sceneAction('play_playlist', {
      device: 'ext:other:table:x',
      playlist: 'Evening',
    });
    assert.equal(other.success, false);
    assert.match(other.error.es, /Elija la mesa Sisyphus/);
    assert.equal(world.fake.calls.filter((c) => c.endpoint === 'set_playlist').length, 0);
  } finally {
    await world.close();
  }
});

test('play_track: a track of the library, alone; a paused table starts it by itself', async () => {
  const world = await createWorld();
  try {
    await world.gladys.fake.setValue(world.device(), world.feature('play'), 0);
    await sleep(350);
    const device = world.device().external_id;
    const ack = await world.gladys.fake.sceneAction('play_track', { device, track: 'SINE' });
    assert.equal(ack.success, true);
    assert.deepEqual(ack.data.outputs, { track: 'Sine' });
    const endpoints = world.fake.calls.map((c) => c.endpoint);
    // The server starts the new selection: no needless `play`.
    assert.equal(endpoints.at(-1), 'set_track');
    await until(() => world.state('track') === 'Sine', 'the track state');
    await until(() => world.state('playlist') === 'none', 'no playlist');
    world.fake.sisbot.state = 'playing';
    // The server refuses the single track it is drawing: still a success.
    const again = await world.gladys.fake.sceneAction('play_track', { device, track: 'Sine' });
    assert.equal(again.success, true);

    const unknown = await world.gladys.fake.sceneAction('play_track', { device, track: 'Nope' });
    assert.equal(unknown.success, false);
    assert.equal(unknown.error.en, 'No track "Nope" in the library of the table.');
  } finally {
    await world.close();
  }
});

test('a table that stopped answering: red message', async () => {
  const world = await createWorld();
  try {
    world.fake.down();
    const ack = await world.gladys.fake.sceneAction('play_track', {
      device: world.device().external_id,
      track: 'Sine',
    });
    assert.equal(ack.success, false);
    assert.equal(ack.error.fr, 'La table ne répond pas.');
    world.fake.up();
  } finally {
    await world.close();
  }
});
