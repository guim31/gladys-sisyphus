# Sisyphus for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) external integration for **Sisyphus kinetic
sand tables** (Sisyphus Industries), over the local network, with the API the Sisyphus app uses:
the HTTP endpoints of the table's Node server (`/sisbot/…`, port 3002) and its Socket.IO live
updates.

> **Developed without the hardware: feedback welcome.** Everything follows the code of the table's
> server and the [`sisyphus-control`](https://github.com/jkeljo/sisyphus-control) library, and was
> tested against a simulated table built on socket.io 2.x like the real server
> (`test/helpers/fakeSisbot.js`), never against a real table.

## What it does

- One Gladys device per table: **awake** (sleep / wake up), **playing** (play / pause),
  **brightness** of the lights, **speed** of the ball, **playlist** (chosen among the playlists of
  the table) and **current track** (read only).
- Live updates: a change made in the Sisyphus app or by the table itself (next track, end of a
  playlist) reaches Gladys at once, with a periodic HTTP read as a fallback while the live
  connection is down.
- Two scene triggers (a new track starts, the drawing finished by itself), two scene actions (play
  a playlist by name, with or without shuffle; draw one track of the library by name) and a
  dashboard widget (state, playlist, track, brightness, play/pause and sleep buttons).
- English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1.0 or later.
- The table on the same local network as Gladys, reachable on TCP port 3002, ideally with a fixed
  IP address.

## Installation

In Gladys: **Integrations → Install from GitHub**, then enter
`https://github.com/guim31/gladys-sisyphus`. Open the integration, enter the IP address of the
table, then add it from the **Discovery** tab. The user documentation is in
[`docs/`](docs/en.md) (also in French, German and Spanish).

## Limits

- One table per integration.
- No next / previous track, no LED patterns or colors, no sleep schedule: they stay in the
  Sisyphus app.
- Tracks are not offered in a feature (a library holds hundreds of them); the scene action draws
  one by name.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
```

See [`CLAUDE.md`](CLAUDE.md) for the architecture and the protocol notes.

## Credits

- Sisyphus Industries, whose table server code (`sisbot`) documents the API and the data model.
- The [`sisyphus-control`](https://github.com/jkeljo/sisyphus-control) Python library by Jonathan
  Keljo (Apache 2.0), used by the
  [Home Assistant Sisyphus integration](https://www.home-assistant.io/integrations/sisyphus)
  (Apache 2.0): its transport (form-encoded POSTs, Socket.IO `set` events) and its model merge
  shaped this integration.

- Cover: the official Sisyphus logo, as published in the
  [Home Assistant brands](https://github.com/home-assistant/brands/tree/master/core_integrations/sisyphus)
  repository.

This project is not affiliated with, endorsed by or sponsored by Sisyphus Industries. Sisyphus and
the Sisyphus logo are trademarks of their owner.

## License

[Apache 2.0](LICENSE)
