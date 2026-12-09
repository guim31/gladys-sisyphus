// -----------------------------------------------------------------------------
// Conformity with the Gladys core, on the device discovered from the fake
// table (and from a table with an empty library), in every feature-name
// language.
//
// The table (test/fixtures/gladys-feature-table.json) is extracted from the
// core code: a category/type couple missing there shows as "undefined" or
// without icon in Gladys, a poll frequency outside its list is a 400 on
// discovery, a feature without min/max is a 422 on "Add to Gladys".
// Do not loosen this test to make it pass: fix the integration.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startFakeSisbot } from './helpers/fakeSisbot.js';
import { createWorld } from './helpers/world.js';

const table = JSON.parse(
  await readFile(new URL('./fixtures/gladys-feature-table.json', import.meta.url), 'utf8'),
);

const scenarios = [
  { language: 'en' },
  { language: 'fr' },
  { language: 'de' },
  { language: 'es', empty: true },
];

for (const scenario of scenarios) {
  test(`every discovered device follows the Gladys rules (${scenario.language}${scenario.empty ? ', empty library' : ''})`, async () => {
    const fake = await startFakeSisbot();
    if (scenario.empty) {
      for (const [id, model] of fake.models) {
        if (model.type !== 'sisbot') {
          fake.models.delete(id);
        }
      }
      Object.assign(fake.sisbot, {
        playlist_ids: [],
        track_ids: [],
        active_playlist_id: 'false',
        active_track: { id: 'false' },
        state: 'waiting',
      });
    }
    const world = await createWorld({
      fake,
      config: { language: scenario.language },
      create: false,
    });
    try {
      const devices = world.gladys.fake.discoveredDevices;
      assert.equal(devices.length, 1);

      for (const device of devices) {
        const where = device.name;

        if (device.poll_frequency === undefined) {
          assert.notEqual(device.should_poll, true, `${where}: should_poll without poll_frequency`);
        } else {
          assert.equal(device.should_poll, true, `${where}: poll_frequency without should_poll`);
          assert.ok(
            table.poll_frequencies_ms.includes(device.poll_frequency),
            `${where}: poll_frequency ${device.poll_frequency} is not one of ${table.poll_frequencies_ms}`,
          );
        }

        assert.ok(device.features.length > 0, `${where}: no feature`);
        const externalIds = new Set();
        const names = new Set();
        for (const feature of device.features) {
          const at = `${where} / ${feature.name}`;
          const pair = table.pairs[`${feature.category}/${feature.type}`];
          assert.ok(
            pair,
            `${at}: ${feature.category}/${feature.type} is not a couple Gladys knows`,
          );
          assert.ok(
            pair.label_en && pair.label_fr && pair.icon,
            `${at}: couple without label or icon`,
          );

          assert.equal(typeof feature.min, 'number', `${at}: min must be a number`);
          assert.equal(typeof feature.max, 'number', `${at}: max must be a number`);
          assert.ok(
            Number.isFinite(feature.min) && Number.isFinite(feature.max),
            `${at}: finite min/max`,
          );
          assert.ok(feature.min <= feature.max, `${at}: min > max`);
          assert.equal(typeof feature.read_only, 'boolean', `${at}: read_only must be a boolean`);
          assert.equal(
            typeof feature.has_feedback,
            'boolean',
            `${at}: has_feedback must be a boolean`,
          );
          if (feature.unit !== undefined) {
            assert.ok(table.units.includes(feature.unit), `${at}: unknown unit ${feature.unit}`);
          }
          if (feature.type === 'select') {
            const values = (feature.supported_options ?? []).map((option) => option.value);
            assert.ok(values.length > 0, `${at}: a select without options`);
            assert.equal(new Set(values).size, values.length, `${at}: duplicate option values`);
          }

          assert.ok(!externalIds.has(feature.external_id), `${at}: duplicate external_id`);
          externalIds.add(feature.external_id);
          assert.ok(!names.has(feature.name), `${at}: duplicate feature name on the device`);
          names.add(feature.name);
        }
      }
    } finally {
      await world.close();
    }
  });
}
