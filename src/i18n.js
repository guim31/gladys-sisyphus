// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface (German says "du", Spanish "usted"). An entry is a string or a
// function of its arguments, per language.
// -----------------------------------------------------------------------------

import { LANGUAGES } from './config.js';

/** Gladys shows what a handler throws in red, what it resolves in green. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/** One language of an entry. */
export function t(entry, language, ...args) {
  const value = entry[language] ?? entry.en;
  return typeof value === 'function' ? value(...args) : value;
}

/** The four languages of an entry: `{ en, fr, de, es }`. */
export const localized = (entry, ...args) =>
  Object.fromEntries(LANGUAGES.map((language) => [language, t(entry, language, ...args)]));

/** Feature names (frozen at creation in Gladys: the `language` of the config). */
export const NAMES = Object.freeze({
  en: {
    power: 'Awake',
    play: 'Playing',
    brightness: 'Brightness',
    speed: 'Speed',
    playlist: 'Playlist',
    track: 'Current track',
  },
  fr: {
    power: 'Éveil',
    play: 'Lecture',
    brightness: 'Luminosité',
    speed: 'Vitesse',
    playlist: 'Playlist',
    track: 'Piste en cours',
  },
  de: {
    power: 'Wach',
    play: 'Wiedergabe',
    brightness: 'Helligkeit',
    speed: 'Geschwindigkeit',
    playlist: 'Playlist',
    track: 'Aktueller Track',
  },
  es: {
    power: 'Despierta',
    play: 'Reproducción',
    brightness: 'Brillo',
    speed: 'Velocidad',
    playlist: 'Lista',
    track: 'Pista actual',
  },
});

/** Texts of the select and text features when nothing is selected. */
export const NONE = Object.freeze({
  playlist: {
    en: 'None (single track)',
    fr: 'Aucune (piste seule)',
    de: 'Keine (einzelner Track)',
    es: 'Ninguna (pista sola)',
  },
  track: { en: 'None', fr: 'Aucune', de: 'Keiner', es: 'Ninguna' },
});

/** Status of the integration (Configuration screen). */
export const STATUS = Object.freeze({
  noHost: {
    en: 'Enter the IP address of the table in the configuration.',
    fr: "Indiquez l'adresse IP de la table dans la configuration.",
    de: 'Gib die IP-Adresse des Tischs in der Konfiguration ein.',
    es: 'Indique la dirección IP de la mesa en la configuración.',
  },
  unreachable: {
    en: (host, port) =>
      `No answer from the Sisyphus table at ${host}:${port}. Is it on and on the same network?`,
    fr: (host, port) =>
      `Pas de réponse de la table Sisyphus à ${host}:${port}. Est-elle allumée et sur le même réseau ?`,
    de: (host, port) =>
      `Keine Antwort vom Sisyphus-Tisch unter ${host}:${port}. Ist er eingeschaltet und im selben Netzwerk?`,
    es: (host, port) =>
      `Sin respuesta de la mesa Sisyphus en ${host}:${port}. ¿Está encendida y en la misma red?`,
  },
});

/** Errors of the commands, actions and scene actions. */
export const ERRORS = Object.freeze({
  no_host: STATUS.noHost,
  unreachable: {
    en: 'The table does not answer.',
    fr: 'La table ne répond pas.',
    de: 'Der Tisch antwortet nicht.',
    es: 'La mesa no responde.',
  },
  timeout: {
    en: 'The table did not answer in time.',
    fr: "La table n'a pas répondu à temps.",
    de: 'Der Tisch hat nicht rechtzeitig geantwortet.',
    es: 'La mesa no respondió a tiempo.',
  },
  protocol: {
    en: 'Unexpected answer: is it the address of a Sisyphus table?',
    fr: "Réponse inattendue : est-ce bien l'adresse d'une table Sisyphus ?",
    de: 'Unerwartete Antwort: Ist das die Adresse eines Sisyphus-Tischs?',
    es: 'Respuesta inesperada: ¿es la dirección de una mesa Sisyphus?',
  },
  refused: {
    en: (reason) => `The table refused the command: ${reason}.`,
    fr: (reason) => `La table a refusé la commande : ${reason}.`,
    de: (reason) => `Der Tisch hat den Befehl abgelehnt: ${reason}.`,
    es: (reason) => `La mesa rechazó la orden: ${reason}.`,
  },
  not_ready: {
    en: 'The table is not connected yet.',
    fr: "La table n'est pas encore connectée.",
    de: 'Der Tisch ist noch nicht verbunden.',
    es: 'La mesa aún no está conectada.',
  },
  unknown_device: {
    en: 'Choose the Sisyphus table of this integration.',
    fr: 'Choisissez la table Sisyphus de cette intégration.',
    de: 'Wähle den Sisyphus-Tisch dieser Integration.',
    es: 'Elija la mesa Sisyphus de esta integración.',
  },
  unknown_playlist: {
    en: (name, names) => `No playlist "${name}" on the table. Playlists: ${names}.`,
    fr: (name, names) => `Pas de playlist « ${name} » sur la table. Playlists : ${names}.`,
    de: (name, names) => `Keine Playlist „${name}“ auf dem Tisch. Playlists: ${names}.`,
    es: (name, names) => `No hay ninguna lista «${name}» en la mesa. Listas: ${names}.`,
  },
  unknown_track: {
    en: (name) => `No track "${name}" in the library of the table.`,
    fr: (name) => `Pas de piste « ${name} » dans la bibliothèque de la table.`,
    de: (name) => `Kein Track „${name}“ in der Bibliothek des Tischs.`,
    es: (name) => `No hay ninguna pista «${name}» en la biblioteca de la mesa.`,
  },
  no_playlist: {
    en: 'Choose a playlist.',
    fr: 'Choisissez une playlist.',
    de: 'Wähle eine Playlist.',
    es: 'Elija una lista.',
  },
  library_changed: {
    en: 'The library of the table just changed: try again.',
    fr: 'La bibliothèque de la table vient de changer : réessayez.',
    de: 'Die Bibliothek des Tischs hat sich gerade geändert: versuch es noch einmal.',
    es: 'La biblioteca de la mesa acaba de cambiar: inténtelo de nuevo.',
  },
  invalid: {
    en: 'Invalid value.',
    fr: 'Valeur invalide.',
    de: 'Ungültiger Wert.',
    es: 'Valor no válido.',
  },
});

/** Messages of the "Test the connection" action. */
export const CHECK = Object.freeze({
  ok: {
    en: (name, host, playlists, tracks) =>
      `Connected to ${name} (${host}): ${playlists} playlist(s), ${tracks} track(s).`,
    fr: (name, host, playlists, tracks) =>
      `Connecté à ${name} (${host}) : ${playlists} playlist(s), ${tracks} piste(s).`,
    de: (name, host, playlists, tracks) =>
      `Verbunden mit ${name} (${host}): ${playlists} Playlist(s), ${tracks} Track(s).`,
    es: (name, host, playlists, tracks) =>
      `Conectado a ${name} (${host}): ${playlists} lista(s), ${tracks} pista(s).`,
  },
});

/** Texts of the dashboard widget (short: tiles, rows and buttons). */
export const WIDGET_TEXT = Object.freeze({
  state: { en: 'State', fr: 'État', de: 'Zustand', es: 'Estado' },
  playing: { en: 'Playing', fr: 'En lecture', de: 'Läuft', es: 'Reproduciendo' },
  homing: {
    en: 'Homing',
    fr: 'Retour au centre',
    de: 'Fährt zur Mitte',
    es: 'Volviendo al centro',
  },
  paused: { en: 'Paused', fr: 'En pause', de: 'Pausiert', es: 'En pausa' },
  waiting: { en: 'Finished', fr: 'Terminé', de: 'Beendet', es: 'Terminado' },
  sleeping: { en: 'Asleep', fr: 'En veille', de: 'Schläft', es: 'En reposo' },
  unreachable: { en: 'Unreachable', fr: 'Injoignable', de: 'Nicht erreichbar', es: 'Inaccesible' },
  playlist: { en: 'Playlist', fr: 'Playlist', de: 'Playlist', es: 'Lista' },
  track: { en: 'Track', fr: 'Piste', de: 'Track', es: 'Pista' },
  brightness: { en: 'Brightness', fr: 'Luminosité', de: 'Helligkeit', es: 'Brillo' },
  play: { en: 'Play', fr: 'Lecture', de: 'Abspielen', es: 'Reproducir' },
  pause: { en: 'Pause', fr: 'Pause', de: 'Pause', es: 'Pausa' },
  sleep: { en: 'Sleep', fr: 'Mettre en veille', de: 'Schlafen', es: 'Poner en reposo' },
  wake: { en: 'Wake up', fr: 'Réveiller', de: 'Aufwecken', es: 'Despertar' },
  unknown: { en: '—', fr: '—', de: '—', es: '—' },
});

/** Toasts of the widget buttons. */
export const TOAST = Object.freeze({
  play: { en: 'Playing', fr: 'Lecture', de: 'Wiedergabe', es: 'Reproduciendo' },
  pause: { en: 'Paused', fr: 'En pause', de: 'Pausiert', es: 'En pausa' },
  sleep: {
    en: 'The table goes to sleep',
    fr: 'La table se met en veille',
    de: 'Der Tisch schläft ein',
    es: 'La mesa entra en reposo',
  },
  wake: {
    en: 'The table wakes up',
    fr: 'La table se réveille',
    de: 'Der Tisch wacht auf',
    es: 'La mesa se despierta',
  },
});
