// -----------------------------------------------------------------------------
// A test world: a fake Sisyphus table on the loopback interface, the SDK's
// fake Gladys, and the integration between them, with short timings.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../../src/app.js';
import { startFakeSisbot } from './fakeSisbot.js';

export const FAST = Object.freeze({
  app: {
    republishMs: 60,
    publishDevicesMs: 20,
    statesDebounceMs: 10,
    statesMs: 60_000,
    widgetDebounceMs: 10,
    widgetMinIntervalMs: 50,
  },
  table: {
    settleMs: 150,
    requestMs: 1_000,
    socketRetryMs: 50,
    socketRetryMaxMs: 200,
    socketOpenMs: 1_000,
  },
});

/** Waits until `check()` is truthy (polling), or fails with `what`. */
export async function until(check, what = 'condition', timeoutMs = 4_000) {
  const start = Date.now();
  for (;;) {
    const value = await check();
    if (value) {
      return value;
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A logger that records what it is given, by level. */
export function recordingLogger() {
  const lines = { debug: [], info: [], warn: [], error: [] };
  const logger = Object.fromEntries(
    Object.keys(lines).map((level) => [level, (...args) => lines[level].push(args.join(' '))]),
  );
  logger.lines = lines;
  return logger;
}

/**
 * @param {object} [options]
 * @param {object} [options.config] configuration overrides
 * @param {boolean} [options.create] the user adds the discovered table
 * @param {boolean} [options.socket] the fake table serves socket.io
 */
export async function createWorld({ config = {}, create = true, socket = true, fake } = {}) {
  const table = fake ?? (await startFakeSisbot({ socket }));
  const logger = recordingLogger();
  const gladys = createFakeGladys({
    config: {
      host: '127.0.0.1',
      port: table.port,
      fallback_interval: 10,
      language: 'en',
      ...config,
    },
  });
  const app = createApp(gladys, { logger, timings: FAST.app, tableTimings: FAST.table });
  await gladys.connect();
  await until(() => gladys.fake.discoveredDevices.length === 1, 'the discovered table');
  if (create) {
    await gladys.fake.deviceCreated(gladys.fake.discoveredDevices[0]);
  }
  const world = {
    fake: table,
    gladys,
    app,
    logger,
    device: () => gladys.fake.discoveredDevices[0],
    feature: (key) => world.device().features.find((f) => f.external_id.endsWith(`:${key}`)),
    state: (key) => gladys.fake.lastState(world.feature(key).external_id),
    async close() {
      app.stop();
      await gladys.disconnect();
      await table.close();
    },
  };
  return world;
}
