// -----------------------------------------------------------------------------
// A minimal Socket.IO client for the table, without dependency.
//
// The sisbot server runs socket.io 2.x (Engine.IO protocol 3) on its HTTP
// port and pushes every change as an event `set` (one model or an array of
// models), including a full state right after the connection. This client
// speaks just that, over the WebSocket transport (Node >= 22 has a global
// WebSocket):
//
//   ws://<table>:3002/socket.io/?EIO=3&transport=websocket
//   <- 0{"sid":"...","pingInterval":1000,"pingTimeout":7000}   open
//   <- 40                                                        namespace /
//   -> 2   <- 3                                                  ping / pong
//   <- 42["set",[{...},{...}]]                                    event
//
// In protocol 3 the CLIENT pings; the server closes a client that stays
// silent for pingInterval + pingTimeout. The client gives up the same way.
// -----------------------------------------------------------------------------

import { EventEmitter } from 'node:events';

/**
 * Parses one Engine.IO 3 text packet. Returns `{ type, ... }` or undefined.
 * Exported for the tests.
 */
export function parsePacket(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return undefined;
  }
  switch (text[0]) {
    case '0': {
      try {
        return { type: 'open', ...JSON.parse(text.slice(1)) };
      } catch {
        return undefined;
      }
    }
    case '1':
      return { type: 'close' };
    case '3':
      return { type: 'pong' };
    case '4':
      return parseMessage(text.slice(1));
    default:
      return { type: 'other' };
  }
}

function parseMessage(text) {
  const kind = text[0];
  let rest = text.slice(1);
  // Optional namespace (`/name,`), then optional ack id (digits).
  if (rest.startsWith('/')) {
    const comma = rest.indexOf(',');
    rest = comma === -1 ? '' : rest.slice(comma + 1);
  }
  rest = rest.replace(/^\d+/, '');
  if (kind === '0') {
    return { type: 'connect' };
  }
  if (kind === '1') {
    return { type: 'disconnect' };
  }
  if (kind === '2') {
    try {
      const [name, ...args] = JSON.parse(rest);
      return { type: 'event', name, args };
    } catch {
      return undefined;
    }
  }
  return { type: 'other' };
}

export class SisbotSocket extends EventEmitter {
  /**
   * @param {object} options
   * @param {string} options.host
   * @param {number} options.port
   * @param {typeof WebSocket} [options.WebSocket]
   * @param {object} options.timers `{ setTimeout, clearTimeout, setInterval, clearInterval }`
   * @param {number} [options.openTimeoutMs] the handshake must complete within this delay
   */
  constructor({ host, port, WebSocket: Ws, timers, openTimeoutMs = 10_000 }) {
    super();
    this.host = host;
    this.port = port;
    this.Ws = Ws ?? globalThis.WebSocket;
    this.timers = timers;
    this.openTimeoutMs = openTimeoutMs;
    this.ws = undefined;
    this.open = false;
    this.pingTimer = undefined;
    this.deadTimer = undefined;
    this.deadAfterMs = undefined;
  }

  get url() {
    const host = this.host.includes(':') ? `[${this.host}]` : this.host;
    return `ws://${host}:${this.port}/socket.io/?EIO=3&transport=websocket`;
  }

  /** Opens the socket; `open`, `set` and `close(reason)` events follow. */
  connect() {
    this.close();
    let ws;
    try {
      ws = new this.Ws(this.url);
    } catch (err) {
      this.timers.setTimeout(() => this.emit('close', err.message), 0);
      return;
    }
    this.ws = ws;
    this.armDead(this.openTimeoutMs);
    ws.onmessage = (event) => {
      if (this.ws !== ws) {
        return;
      }
      this.onPacket(typeof event.data === 'string' ? event.data : '');
    };
    ws.onclose = () => {
      if (this.ws === ws) {
        this.drop('closed by the table');
      }
    };
    ws.onerror = (event) => {
      if (this.ws === ws) {
        this.drop(event?.message || event?.error?.message || 'socket error');
      }
    };
  }

  onPacket(text) {
    const packet = parsePacket(text);
    if (!packet) {
      return;
    }
    // Any packet proves the link alive.
    if (this.deadAfterMs !== undefined) {
      this.armDead(this.deadAfterMs);
    }
    switch (packet.type) {
      case 'open': {
        const interval = Number(packet.pingInterval) > 0 ? Number(packet.pingInterval) : 25_000;
        const timeout = Number(packet.pingTimeout) > 0 ? Number(packet.pingTimeout) : 60_000;
        this.deadAfterMs = interval + timeout;
        this.armDead(this.deadAfterMs);
        this.timers.clearInterval(this.pingTimer);
        this.pingTimer = this.timers.setInterval(() => this.send('2'), interval);
        break;
      }
      case 'connect':
        if (!this.open) {
          this.open = true;
          this.emit('open');
        }
        break;
      case 'event':
        if (packet.name === 'set') {
          this.emit('set', packet.args[0]);
        }
        break;
      case 'close':
      case 'disconnect':
        this.drop('closed by the table');
        break;
      default:
        break;
    }
  }

  send(text) {
    try {
      this.ws?.send(text);
    } catch {
      // The close event follows.
    }
  }

  armDead(ms) {
    this.timers.clearTimeout(this.deadTimer);
    this.deadTimer = this.timers.setTimeout(() => this.drop('no answer from the table'), ms);
  }

  /** Ends the link and tells the owner (once). */
  drop(reason) {
    if (!this.ws) {
      return;
    }
    this.close();
    this.emit('close', reason);
  }

  /** Ends the link without event. */
  close() {
    this.timers.clearInterval(this.pingTimer);
    this.timers.clearTimeout(this.deadTimer);
    this.pingTimer = undefined;
    this.deadTimer = undefined;
    this.deadAfterMs = undefined;
    this.open = false;
    const ws = this.ws;
    this.ws = undefined;
    if (ws) {
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      try {
        ws.close();
      } catch {
        // Already closed.
      }
    }
  }
}
