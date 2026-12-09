# Sisbot fixtures

`collection.json` is the answer of `POST /sisbot/connect` (the whole
collection: playlists, tracks, then the table state last, as
`get_collection` orders it). Its shape and keys follow the sisbot server
(`models.sisbot_state.js`, `models.playlist.js`, `models.track.js` and
`default_status.js` of the Sisyphus Industries server code) and the
`sisyphus-control` library. The track names come from the default playlist
shipped with the tables; the table id, name, addresses and MAC are invented
(documentation ranges).
