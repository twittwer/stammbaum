# Google Drive einrichten

Einmalig, kostenlos, etwa 15 Minuten. Eine Kreditkarte ist nicht nötig. Google benennt Menüpunkte gelegentlich um, die Bezeichnungen können leicht abweichen.

1. **Projekt anlegen.** https://console.cloud.google.com/projectcreate öffnen, Name „Stammbaum“, **Erstellen**. Danach oben prüfen, dass dieses Projekt ausgewählt ist.
2. **Zwei Schnittstellen einschalten.** Beide Seiten öffnen und **Aktivieren** klicken:
   - https://console.cloud.google.com/apis/library/drive.googleapis.com (Google Drive API)
   - https://console.cloud.google.com/apis/library/picker.googleapis.com (Google Picker API)
3. **Anmeldefenster beschreiben.** https://console.cloud.google.com/auth/overview öffnen, **Jetzt starten**. App-Name „Stammbaum“, eigene E-Mail als Support-Adresse, Zielgruppe **Extern**, eigene E-Mail als Kontakt, zustimmen, **Erstellen**.
4. **Seiten der App eintragen.** https://console.cloud.google.com/auth/branding öffnen und speichern:
   - Startseite der Anwendung: `https://stammbaum.wittwer.tech/`
   - Datenschutzerklärung: `https://stammbaum.wittwer.tech/datenschutz.html`
   - Nutzungsbedingungen: zunächst leer lassen, sonst `https://stammbaum.wittwer.tech/datenschutz.html#nutzung`
   - Autorisierte Domains: `wittwer.tech`
5. **Veröffentlichen.** https://console.cloud.google.com/auth/audience öffnen, **App veröffentlichen**, bestätigen. Sonst können sich nur eingetragene Testpersonen anmelden, und ihre Erlaubnis läuft nach sieben Tagen ab.
6. **Client-ID anlegen.** https://console.cloud.google.com/auth/clients öffnen, **Client erstellen**, Typ **Webanwendung**. Unter **Autorisierte JavaScript-Quellen** `https://stammbaum.wittwer.tech` eintragen (ohne Schrägstrich am Ende). Weiterleitungs-URIs bleiben leer. **Erstellen** und die **Client-ID** kopieren (endet auf `.apps.googleusercontent.com`). Den Clientschlüssel braucht die Seite nicht, er bleibt geheim.
7. **API-Schlüssel anlegen.** https://console.cloud.google.com/apis/credentials öffnen, **Anmeldedaten erstellen**, **API-Schlüssel**. Einschränken:
   - Anwendungseinschränkung **Websites**: `https://stammbaum.wittwer.tech/*` und `https://docs.google.com/*`
   - API-Einschränkung **Schlüssel einschränken**: nur **Google Picker API**
8. **Bei GitHub hinterlegen.** https://github.com/twittwer/stammbaum/settings/variables/actions öffnen:
   - Reiter **Variables**, **New repository variable**: Name `GOOGLE_CLIENT`, Wert: Client-ID
   - Reiter **Secrets**, **New repository secret**: Name `GOOGLE_KEY`, Wert: API-Schlüssel
9. **Veröffentlichung umstellen.** https://github.com/twittwer/stammbaum/settings/pages öffnen, bei **Source** **GitHub Actions** wählen. Die eigene Domain bleibt eingetragen.
10. **Starten.** https://github.com/twittwer/stammbaum/actions/workflows/pages.yml öffnen, **Run workflow**. Danach läuft es bei jeder Änderung an `main` von selbst.

Die Werte stehen so nicht im Repository. In der ausgelieferten Seite (`config.js`) sind sie trotzdem für jeden lesbar, das ist bei Webseiten ohne Server unvermeidbar. Der eigentliche Schutz sind die Einschränkungen in Schritt 6 und 7.

## Zugriff

Die Seite fragt nur nach `drive.file`: Sie sieht ausschließlich Dateien, die mit ihr angelegt oder ausgewählt wurden. Deshalb wählt jede Person die gemeinsame Datei beim ersten Mal selbst aus. Einen freigegebenen Ordner auszuwählen reicht nicht, das gibt keinen Zugriff auf die Dateien darin.
