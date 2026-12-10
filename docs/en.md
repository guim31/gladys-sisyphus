# Sisyphus

Control a Sisyphus kinetic sand table from Gladys, on your local network: wake it up or put it to
sleep, play and pause, choose a playlist, follow the track being drawn, set the brightness of the
lights and the speed of the ball. The integration talks to the table like the Sisyphus app does:
the HTTP API of the table's server (port 3002) for the commands, and its live connection
(Socket.IO) for the changes, so a pause made from the app shows up in Gladys at once.

> **Developed without the hardware: feedback welcome.** The integration follows the code of the
> table's server and the `sisyphus-control` library used by Home Assistant, and was tested against
> a simulated table. If something behaves differently on yours, please say so on the Gladys forum
> or in a GitHub issue.

## What you get

One device per table, named as in the Sisyphus app, with:

| Feature           | What it does                                                         |
| ----------------- | -------------------------------------------------------------------- |
| **Awake**         | on = awake, off = asleep (lights off, ball paused), like the app     |
| **Playing**       | on = the ball draws (or goes back to the center), off = paused/ended |
| **Brightness**    | the lights of the table, 0 to 100 %                                  |
| **Speed**         | the speed of the ball, 0 to 100 % of the table's range               |
| **Playlist**      | the playlist being played, chosen among the playlists of the table   |
| **Current track** | the name of the track being drawn (read only)                        |

The playlist list is read on the table: a playlist added in the app appears in the choices.
"None (single track)" means the table draws one track outside any playlist.

## Configuration

1. Find the **IP address** of the table (table settings in the Sisyphus app, or your router) and
   give it a fixed address in your router.
2. In Gladys, open the integration and enter the **IP address**. The **port** stays at 3002.
3. The **fallback interval** (60 s by default) is how often Gladys reads the state when the live
   connection is down; with the live connection, changes arrive at once.
4. The **language** sets the names of the features (when the device is added) and the texts sent
   to the scenes.
5. Open the **Discover** tab and add the table.

## Actions

**Test the connection** reads the table and answers with its name and the number of playlists and
tracks, or says why it failed.

## Scenes

Triggers:

- **Sisyphus: new track**: the table starts drawing another track. The scene receives the track
  and the playlist (to announce it, for example). You can filter on a track name.
- **Sisyphus: drawing finished**: the table stopped by itself at the end of its playlist or track.
  A pause does not fire it.

Actions:

- **Sisyphus: play a playlist**: by its name (case does not matter), in order or shuffled.
- **Sisyphus: draw a track**: one track of the library, on its own, by its name.

The features can also be used as usual: wake the table up in the morning, pause it at night, dim
it with the lights of the room.

## Dashboard

The **Sisyphus table** widget shows the state, the playlist, the track and the brightness, with a
play/pause button and a sleep/wake button. Each block can be hidden in the widget settings.

## Limits

- One table per integration.
- Tracks are not listed in a feature (a library holds hundreds of them): use the scene action to
  draw one by its name.
- No next/previous track: the table's server only offers it in conditions the app controls.
- The LED patterns and colors, the sleep schedule and the shuffle and loop settings stay in the
  Sisyphus app (the scene action can set the shuffle when it starts a playlist).
- Local network only: Gladys and the table must reach each other (no cloud).

## Troubleshooting

- **"No answer from the Sisyphus table"**: check the IP address, that the table is on and on the
  same network as Gladys, and that the Sisyphus app reaches it.
- **"Unexpected answer"**: the address is not the one of a Sisyphus table.
- **The values arrive late**: the live connection is down and Gladys reads the state at the
  fallback interval; it reconnects by itself.
- For details, set the log level to debug (`LOG_LEVEL=debug`) and look at the logs of the
  integration.
