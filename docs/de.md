# Sisyphus

Steuere einen kinetischen Sandtisch von Sisyphus aus Gladys, in deinem lokalen Netzwerk: aufwecken
oder schlafen legen, abspielen und pausieren, eine Playlist wählen, den gerade gezeichneten Track
verfolgen, die Helligkeit der Beleuchtung und die Geschwindigkeit der Kugel einstellen. Die
Integration spricht mit dem Tisch wie die Sisyphus-App: über die HTTP-API des Tisch-Servers (Port 3002) für die Befehle und über seine Live-Verbindung (Socket.IO) für die Änderungen, sodass eine in
der App ausgelöste Pause sofort in Gladys erscheint.

> **Ohne die Hardware entwickelt: Rückmeldungen willkommen.** Die Integration folgt dem Code des
> Tisch-Servers und der von Home Assistant genutzten Bibliothek `sisyphus-control` und wurde gegen
> einen simulierten Tisch getestet. Wenn sich bei dir etwas anders verhält, sag es im Gladys-Forum
> oder in einem GitHub-Issue.

## Was du bekommst

Ein Gerät pro Tisch, benannt wie in der Sisyphus-App, mit:

| Funktion            | Was sie tut                                                                |
| ------------------- | -------------------------------------------------------------------------- |
| **Wach**            | an = wach, aus = schläft (Licht aus, Kugel pausiert), wie in der App       |
| **Wiedergabe**      | an = die Kugel zeichnet (oder fährt zur Mitte), aus = pausiert oder fertig |
| **Helligkeit**      | die Beleuchtung des Tischs, 0 bis 100 %                                    |
| **Geschwindigkeit** | die Geschwindigkeit der Kugel, 0 bis 100 % des Bereichs des Tischs         |
| **Playlist**        | die laufende Playlist, auswählbar aus den Playlists des Tischs             |
| **Aktueller Track** | der Name des gerade gezeichneten Tracks (nur lesbar)                       |

Die Liste der Playlists wird vom Tisch gelesen: Eine in der App hinzugefügte Playlist erscheint in
der Auswahl. „Keine (einzelner Track)“ bedeutet, dass der Tisch einen Track außerhalb jeder
Playlist zeichnet.

## Konfiguration

1. Finde die **IP-Adresse** des Tischs (Tisch-Einstellungen in der Sisyphus-App oder dein Router)
   und lege sie im Router fest.
2. Öffne in Gladys die Integration und gib die **IP-Adresse** ein. Der **Port** bleibt auf 3002.
3. Das **Reserve-Intervall** (standardmäßig 60 s) gibt an, wie oft Gladys den Zustand liest,
   solange die Live-Verbindung getrennt ist; mit Live-Verbindung kommen Änderungen sofort an.
4. Die **Sprache** legt die Namen der Funktionen (beim Hinzufügen des Geräts) und die an Szenen
   gesendeten Texte fest.
5. Öffne den Tab **Entdecken** und füge den Tisch hinzu.

## Aktionen

**Verbindung testen** liest den Tisch und antwortet mit seinem Namen und der Anzahl der Playlists
und Tracks, oder sagt, warum es fehlgeschlagen ist.

## Szenen

Auslöser:

- **Sisyphus: neuer Track**: Der Tisch beginnt, einen anderen Track zu zeichnen. Die Szene erhält
  den Track und die Playlist (zum Beispiel, um ihn anzusagen). Du kannst nach einem Track-Namen
  filtern.
- **Sisyphus: Zeichnung beendet**: Der Tisch hat am Ende seiner Playlist oder seines Tracks von
  selbst gestoppt. Eine Pause löst ihn nicht aus.

Aktionen:

- **Sisyphus: Playlist abspielen**: nach Namen (Groß-/Kleinschreibung egal), der Reihe nach oder
  zufällig.
- **Sisyphus: Track zeichnen**: ein einzelner Track der Bibliothek, nach Namen.

Die Funktionen lassen sich auch wie gewohnt nutzen: den Tisch morgens aufwecken, nachts pausieren,
sein Licht mit dem des Raums dimmen.

## Dashboard

Das Widget **Sisyphus-Tisch** zeigt Zustand, Playlist, Track und Helligkeit, mit einer Taste für
Wiedergabe/Pause und einer für Schlafen/Aufwecken. Jeder Block lässt sich in den
Widget-Einstellungen ausblenden.

## Grenzen

- Ein Tisch pro Integration.
- Tracks stehen in keiner Funktion zur Auswahl (eine Bibliothek umfasst Hunderte): Nutze die
  Szenen-Aktion, um einen nach Namen zu zeichnen.
- Kein nächster oder vorheriger Track: Der Tisch-Server bietet ihn nur unter Bedingungen an, die
  die App steuert.
- LED-Muster und -Farben, der Schlafplan sowie Zufalls- und Wiederholungseinstellungen bleiben in
  der Sisyphus-App (die Szenen-Aktion kann die Zufallswiedergabe beim Start einer Playlist setzen).
- Nur lokales Netzwerk: Gladys und der Tisch müssen sich erreichen (keine Cloud).

## Fehlerbehebung

- **„Keine Antwort vom Sisyphus-Tisch“**: Prüfe die IP-Adresse, ob der Tisch eingeschaltet und im
  selben Netzwerk wie Gladys ist und ob die Sisyphus-App ihn erreicht.
- **„Unerwartete Antwort“**: Die Adresse ist nicht die eines Sisyphus-Tischs.
- **Die Werte kommen verspätet**: Die Live-Verbindung ist getrennt und Gladys liest den Zustand im
  Reserve-Intervall; sie verbindet sich von selbst neu.
- Für Details setze die Protokollstufe auf debug (`LOG_LEVEL=debug`) und sieh dir die Protokolle
  der Integration an.
