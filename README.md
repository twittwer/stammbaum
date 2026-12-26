# Stammbaum

Stammbäume im Browser zeichnen. Personen anlegen, Eltern, Partner, Kinder und Geschwister verbinden, und der Baum ordnet sich selbst.

- Mehrere Partner, Scheidungen, Halbgeschwister, Adoptiv- und Pflegekinder
- Suche, Zoom, Ansicht nach Vorfahren oder Nachkommen, Rückgängig
- Zwei Personen anklicken und ihre Verwandtschaftsbezeichnung sehen, auch verschwägert
- Export als PNG, SVG, JSON-Sicherung und GEDCOM
- Import von JSON-Sicherungen und GEDCOM

## Daten

Alle Eingaben bleiben im lokalen Speicher des Browsers und werden nirgendwohin übertragen. Wer die Browserdaten löscht, löscht auch den Stammbaum: regelmäßig über „Datei“ eine Sicherung speichern. Mit ihr zieht der Stammbaum auch auf ein anderes Gerät um.

## Entwicklung

Kein Build-Schritt, keine Abhängigkeiten: `index.html` im Browser öffnen.

- `layout.js`: berechnet die Anordnung (reine Funktion, ohne DOM)
- `app.js`: Daten, Zeichnung, Bedienung, Import und Export
- `kinship.js`: Verwandtschaftsbezeichnungen (Test: `node --test`)
- `fonts/`: Alegreya Sans, SIL Open Font License

GitHub Pages liefert den Branch `main` direkt aus dem Hauptverzeichnis aus.
