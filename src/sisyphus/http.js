// -----------------------------------------------------------------------------
// The HTTP API of the table's Node server (sisbot), as the official app and
// the `sisyphus-control` library call it:
//
//   POST http://<table>:3002/sisbot/<endpoint>
//   Content-Type: application/x-www-form-urlencoded
//   data=<JSON of { data: <arguments> }>
//
// The answer is `{ err, resp }`: `err` a string (or null), `resp` one model
// or an array of models (`{ id, ... }`), merged by the caller.
// -----------------------------------------------------------------------------

/** An error of the table: `code` is `unreachable`, `timeout`, `protocol` or `refused`. */
export class SisbotError extends Error {
  constructor(code, message, options) {
    super(message ?? code, options);
    this.name = 'SisbotError';
    this.code = code;
  }
}

/**
 * @param {object} options
 * @param {string} options.host
 * @param {number} options.port
 * @param {string} options.endpoint e.g. `state`, `play`, `set_brightness`
 * @param {object} [options.data] the arguments of the endpoint
 * @param {number} [options.timeoutMs]
 * @param {typeof fetch} [options.fetch]
 */
export async function post({ host, port, endpoint, data = {}, timeoutMs = 8_000, fetch: f }) {
  const doFetch = f ?? globalThis.fetch;
  const url = `http://${host.includes(':') ? `[${host}]` : host}:${port}/sisbot/${endpoint}`;
  let response;
  try {
    response = await doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ data: JSON.stringify({ data }) }).toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new SisbotError(
      timeout ? 'timeout' : 'unreachable',
      timeout ? `no answer within ${timeoutMs} ms` : (err?.cause?.code ?? err?.message),
      { cause: err },
    );
  }
  let body;
  try {
    body = await response.json();
  } catch (err) {
    throw new SisbotError('protocol', `HTTP ${response.status}, not JSON`, { cause: err });
  }
  if (!response.ok || !body || typeof body !== 'object') {
    throw new SisbotError('protocol', `HTTP ${response.status}`);
  }
  if (body.err) {
    // The table refused the command ("No Connection", "No playlist",
    // "Still waiting for Pause to complete"...): its words, for the logs.
    throw new SisbotError('refused', String(body.err).slice(0, 200));
  }
  return body.resp;
}
