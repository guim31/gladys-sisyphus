// -----------------------------------------------------------------------------
// Configuration: defaults (mirrors of the manifest `config_schema`) and
// normalization, so the rest of the code never deals with a missing or
// mistyped value.
// -----------------------------------------------------------------------------

export const LANGUAGES = Object.freeze(['en', 'fr', 'de', 'es']);

/** Bounds of the fallback interval, seconds (integers: the form has no step). */
export const FALLBACK_BOUNDS = Object.freeze({ min: 10, max: 3600 });

export const DEFAULT_CONFIG = Object.freeze({
  host: '',
  port: 3002,
  fallback_interval: 60,
  language: 'fr',
});

const HOST = /^[A-Za-z0-9.\-:[\]]{1,253}$/;

/**
 * `http://192.0.2.10:3002/` -> `{ host: '192.0.2.10', port: 3002 }`: what
 * users paste from a browser. The port is kept only when one was typed.
 */
export function parseHost(value) {
  let host = String(value ?? '').trim();
  host = host.replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
  let port;
  // `[IPv6]` or `[IPv6]:port`.
  const bracketed = host.match(/^\[([0-9A-Fa-f:.]+)\](?::(\d+))?$/);
  if (bracketed) {
    host = bracketed[1];
    port = bracketed[2] === undefined ? undefined : Number(bracketed[2]);
  }
  // `host:port` (one colon only: an IPv6 address has several).
  else if ((host.match(/:/g) ?? []).length === 1) {
    port = Number(host.slice(host.indexOf(':') + 1));
    host = host.slice(0, host.indexOf(':'));
  }
  return {
    host: HOST.test(host) ? host : '',
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : undefined,
  };
}

const integer = (value, fallback, min, max) => {
  const number = Number(typeof value === 'string' ? value.trim().replace(',', '.') : value);
  if (value === '' || value === null || value === undefined || !Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(number)));
};

/** @param {Record<string, unknown>} raw the config returned by the SDK */
export function normalizeConfig(raw = {}) {
  const source = raw ?? {};
  const parsed = parseHost(source.host);
  return {
    host: parsed.host,
    port: parsed.port ?? integer(source.port, DEFAULT_CONFIG.port, 1, 65535),
    fallback_interval: integer(
      source.fallback_interval,
      DEFAULT_CONFIG.fallback_interval,
      FALLBACK_BOUNDS.min,
      FALLBACK_BOUNDS.max,
    ),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
