// -----------------------------------------------------------------------------
// The dashboard widget: content valid for the core (budget, references to
// real features), localized, every block hideable, buttons in green / red.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createWorld, sleep, until } from './helpers/world.js';

const get = async (world, settings, language = 'fr') => {
  const ack = await world.gladys.fake.widgetGet('sand_table', { settings, language });
  return { ...ack, data: ack.data?.content };
};

function checkContent(world, content) {
  validateWidgetContent(content);
  const ids = new Set(world.device().features.map((f) => f.external_id));
  for (const component of content.components) {
    if (component.device_feature) {
      assert.ok(ids.has(component.device_feature), `unknown feature ${component.device_feature}`);
    }
  }
  assert.ok(content.components.length <= 8);
  assert.ok(content.components.filter((c) => c.type === 'text').length <= 2);
}

test('the widget shows the table, in the language of the request', async () => {
  const world = await createWorld();
  try {
    const device = world.device().external_id;
    const ack = await get(world, { device });
    assert.equal(ack.success, true);
    const content = ack.data;
    checkContent(world, content);
    assert.equal(content.components[0].text, 'Living room table');
    const status = content.components.find((c) => c.type === 'status');
    assert.deepEqual(
      status.items.map((item) => item.value),
      ['En lecture', 'Default Playlist', 'Tensig 1'],
    );
    const buttons = content.components.filter((c) => c.type === 'button');
    assert.deepEqual(
      buttons.map((b) => b.action.key),
      ['pause', 'sleep'],
    );

    // The name given in Gladys wins.
    world.gladys.devices.find((d) => d.external_id === device).name = 'Sable';
    assert.equal((await get(world, { device })).data.components[0].text, 'Sable');

    const hidden = await get(world, {
      device,
      hidden: ['details', 'brightness', 'play_button', 'sleep_button'],
    });
    assert.equal(hidden.data.components.length, 1);
  } finally {
    await world.close();
  }
});

test('widget buttons: pause, play, sleep, wake', async () => {
  const world = await createWorld();
  try {
    const settings = { device: world.device().external_id };
    const action = (key) => world.gladys.fake.widgetAction('sand_table', key, {}, { settings });
    const pause = await action('pause');
    assert.equal(pause.success, true);
    assert.equal(world.fake.sisbot.state, 'paused');
    await sleep(350);
    assert.equal((await action('play')).success, true);
    assert.equal(world.fake.sisbot.state, 'playing');
    assert.equal((await action('sleep')).success, true);
    await until(() => world.app.table.snapshot().sleeping === true, 'asleep');
    const asleep = await get(world, settings);
    assert.deepEqual(
      asleep.data.components.filter((c) => c.type === 'button').map((b) => b.action.key),
      ['wake'],
    );
    assert.equal((await action('wake')).success, true);
    assert.equal(world.fake.sisbot.is_sleeping, 'false');
    const bad = await action('dance');
    assert.equal(bad.success, false);
    assert.equal(bad.error.fr, 'Valeur invalide.');
  } finally {
    await world.close();
  }
});

test('an unreachable table: red buttons, a red state, no buttons', async () => {
  const world = await createWorld();
  try {
    const settings = { device: world.device().external_id };
    world.fake.down();
    const ack = await world.gladys.fake.widgetAction('sand_table', 'pause', {}, { settings });
    assert.equal(ack.success, false);
    assert.equal(ack.error.en, 'The table does not answer.');
    world.fake.dropSockets();
    await until(() => world.app.table.online === false, 'offline');
    const content = (await get(world, settings, 'en')).data;
    checkContent(world, content);
    const status = content.components.find((c) => c.type === 'status');
    assert.equal(status.items[0].value, 'Unreachable');
    assert.equal(content.components.filter((c) => c.type === 'button').length, 0);
    world.fake.up();
  } finally {
    await world.close();
  }
});

test('a widget for no device of this integration', async () => {
  const world = await createWorld();
  try {
    const ack = await get(world, { device: 'ext:other:x' }, 'de');
    assert.equal(ack.success, true);
    validateWidgetContent(ack.data);
    assert.equal(ack.data.components.length, 1);
  } finally {
    await world.close();
  }
});
