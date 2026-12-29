<h1><picture><source srcset="logo/schriftzug-dunkel.svg" media="(prefers-color-scheme: dark)"><img src="logo/schriftzug.svg" alt="Stammbaum" height="72"></picture></h1>

Stammbäume im Browser zeichnen. Personen anlegen, Eltern, Partner, Kinder und Geschwister verbinden, und der Baum ordnet sich selbst.

- Mehrere Partner, Scheidungen, Halbgeschwister, Adoptiv- und Pflegekinder
- Suche, Zoom, Ansicht nach Vorfahren, Nachkommen oder beidem (Fokussieren), Rückgängig
- Zwei Personen anklicken und ihre Verwandtschaftsbezeichnung sehen, auch verschwägert
- Mehrere Stammbäume im selben Browser, Wechsel über den Titel
- Zwei Stammbäume zusammenführen, mit Vorschlägen für gleiche Personen, oder bei einer Person auftrennen
- Dieselbe Person in mehreren Stammbäumen verknüpfen: Sprung per Klick, Angaben werden abgeglichen, auf Wunsch samt Partnern und Kindern oder allen Nachkommen
- Eine geteilte und bearbeitete Datei wieder in den eigenen Stammbaum übernehmen, auch wenn beide Seiten weitergearbeitet haben
- Gemeinsam bearbeiten über eine Datei in Google Drive oder Nextcloud, auch mehrere verknüpfte Stammbäume (optional, Einrichtung: [GOOGLE.md](GOOGLE.md), [NEXTCLOUD.md](NEXTCLOUD.md))
- Darstellung von oben nach unten oder von links nach rechts
- Teilen per Link: der ganze Stammbaum steckt in der Adresse
- Export als PNG, SVG, JSON-Sicherung und GEDCOM, mehrere Stammbäume samt Verknüpfungen in einer JSON-Datei
- Import von JSON-Sicherungen und GEDCOM, auch per Drag and Drop auf die Seite

## Darstellung

- Avatarfarbe: eine Farbe je Familienname, der Geburtsname zählt vor dem Nachnamen. Grau heißt: beide fehlen.
- Linie zwischen zwei Personen: durchgezogen für Partnerschaft, mit Ringen für Ehe, rot durchgestrichene Ringe für geschieden, roter Strich ohne Ringe für getrennt, gestrichelt für keine Partnerschaft (etwa nur ein gemeinsames Kind).
- Gepunktete Linie zu einem Kind: Adoptiv- oder Pflegekind.

## Daten

Alle Eingaben liegen im lokalen Speicher des Browsers und zusätzlich komprimiert in der Adresszeile hinter dem `#`. Diesen Teil sendet der Browser nicht an den Server. Er steht aber im Browserverlauf, und **wer den Link bekommt, kann alle Angaben lesen**. Ein geöffneter Link wird als neuer Stammbaum angelegt, vorhandene bleiben unverändert. Wer die Browserdaten löscht, löscht auch die Stammbäume: regelmäßig über „Export“ eine Sicherung speichern. Mit ihr zieht der Stammbaum auch auf ein anderes Gerät um. Verknüpfungen zwischen Stammbäumen gibt es nur in diesem Browser, sie stecken weder im Link noch in der Sicherung eines einzelnen Stammbaums. „Mehrere Stammbäume (JSON)“ im Export nimmt sie mit.

## Gemeinsam arbeiten

„Sicherung (JSON)“ verschicken, die andere Person öffnet und bearbeitet sie hier im Browser und schickt ihre Sicherung zurück. Beim Öffnen wird sie erkannt und angeboten, die Änderungen zu übernehmen. Nur was beide Seiten geändert haben oder was gelöscht wurde, muss entschieden werden. Dafür enthält die Datei Prüfsummen des zuletzt gemeinsamen Stands. Links und GEDCOM enthalten sie nicht, dort läuft der Abgleich über Namen und Daten.

### Über Google Drive

Mehrere Stammbäume samt Verknüpfungen liegen in einer JSON-Datei in Drive. Wer mitarbeiten darf, regelt die Freigabe dort. Jeder Browser behält eine vollständige Kopie und gleicht sie nach Änderungen und etwa alle 20 Sekunden ab, solange die Seite offen und angemeldet ist. Haben zwei Personen dieselbe Angabe unterschiedlich geändert, fragt die Seite nach. Skripte von Google werden erst geladen, wenn jemand „Google Drive“ öffnet oder verbunden ist. Die Anmeldung gilt etwa eine Stunde und nur im jeweiligen Tab.

### Über Nextcloud

Dieselbe Datei kann in einer Nextcloud liegen, geteilt über einen öffentlichen Freigabelink, am besten mit Passwort. Wer mitmacht, braucht dort kein Konto. Der Link für andere enthält die Adresse der Freigabe, nicht das Passwort; es bleibt im Browser der jeweiligen Person. Gespeichert wird nur, wenn inzwischen niemand anderes gespeichert hat, sonst wird zuerst zusammengeführt. Die Nextcloud muss Zugriffe dieser Seite einmal erlauben: [NEXTCLOUD.md](NEXTCLOUD.md).

## Entwicklung

Keine Abhängigkeiten, zum Entwickeln kein Build-Schritt: `index.html` im Browser öffnen.

Vor jedem Commit `sh version.sh` ausführen: Es hängt an die Skripte in `index.html` eine Prüfsumme, damit Browser nach einer Änderung keine alten Dateien verwenden. `node --test` prüft das.

- `layout.js`: berechnet die Anordnung (reine Funktion, ohne DOM)
- `app.js`: Daten, Zeichnung, Bedienung, Import und Export
- `kinship.js`: Verwandtschaftsbezeichnungen (Test: `node --test`)
- `merge.js`: Zusammenführen und Abtrennen (reine Funktionen)
- `links.js`: Verknüpfte Personen (reine Funktionen)
- `family.js`: Partner und Kinder verknüpfter Personen in beiden Stammbäumen gleich halten (reine Funktionen)
- `sync.js`: Bearbeitete Datei übernehmen (Drei-Wege-Abgleich mit dem zuletzt gemeinsamen Stand, reine Funktionen)
- `nextcloud.js`: Zugriff auf Freigabelinks einer Nextcloud (WebDAV)
- `drive.js`: Abgleich mit einer gemeinsamen Datei und Anbindung von Google Drive (oben reine Logik, unten Anmeldung und Schnittstelle), `config.js`: Zugangsdaten der Seite
- `age.js`: Alter aus Geburts- und Sterbedatum
- `link.js`: Stammbaum in der Adresse kodieren und lesen
- `datenschutz.html`: Datenschutzerklärung (auch für das Anmeldefenster von Google)
- `logo/`: Logo „Astfamilie“ als SVG, daraus erzeugte PNGs für Tab, Startbildschirm und Linkvorschau
- `.github/build.sh`: stellt die Seite zum Veröffentlichen zusammen, ohne Tests und Dokumentation
- `fonts/`: Alegreya Sans, SIL Open Font License

Nach jeder Änderung an `main` prüft und veröffentlicht `.github/workflows/pages.yml` die Seite auf GitHub Pages und trägt dabei den Google-Zugang ein. Schlägt ein Schritt fehl, bleibt die bisherige Fassung online. Die Adresse https://stammbaum.wittwer.tech ist in den Einstellungen des Repositorys unter „Pages“ eingetragen; https://twittwer.github.io/stammbaum/ leitet dorthin um. Browser speichern Stammbäume je Adresse: vor einem weiteren Umzug exportieren.

Das Symbol im Feld „Geburtsname“ ist `clipboard-copy` von [Lucide](https://lucide.dev) (ISC-Lizenz, siehe `LICENSE-lucide.txt`).
