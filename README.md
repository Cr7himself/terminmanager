# Terminmanager

Die GitHub-Pages-Webseite ist mit dem bereits eingerichteten Supabase-Projekt verbunden.

## Was du hier bekommst
- Startseite mit nächstem Termin und Countdown
- Termine erstellen, bearbeiten, duplizieren, erledigen und löschen
- Suche sowie kommende und vergangene Termine
- Speicherung über die Supabase Edge Function `terminmanager`
- PIN-Konto mit sechsstelliger PIN und persönlichem Kontoschlüssel
- Dark-/Light-Mode und JSON-Export
- PWA-Grundlage (Manifest und Service Worker)

## Wichtig: Bereits eingerichtetes Supabase-Projekt
Die Supabase-Datenbank und die Edge Function sind für dieses Projekt bereits eingerichtet. Die Datei `config.js` enthält nur die öffentliche Publishable/Anon-Zugangsinformation, die im Browser verwendet werden darf.

**Niemals** einen `service_role`- oder Secret-Key in `config.js`, GitHub oder andere Frontend-Dateien eintragen.

Du musst für diese Frontend-Aktualisierung keine neue Datenbank erstellen und keine Migration erneut ausführen. Die App ruft die bestehende Edge Function unter `/functions/v1/terminmanager` auf.

## Auf GitHub Pages aktualisieren
1. Entpacke die ZIP-Datei.
2. Öffne den Ordner `terminmanager-main`.
3. Lade den Inhalt dieses Ordners in das Hauptverzeichnis deines GitHub-Repositorys `terminmanager` hoch und überschreibe die alten Dateien.
4. Achte darauf, dass `index.html`, `app.js`, `config.js`, `sw.js` und `manifest.webmanifest` direkt im Hauptverzeichnis des Repositorys liegen.
5. Warte, bis GitHub Pages fertig veröffentlicht hat.
6. Öffne deine Webseite und lade sie einmal mit `Strg + F5` neu.

## Neues Konto
Beim ersten Öffnen kannst du ein Konto erstellen. Die App verwendet eine **sechsstellige PIN**. Nach der Erstellung wird ein persönlicher Kontoschlüssel einmalig angezeigt. Bewahre ihn sicher auf: Für die Anmeldung auf einem anderen Gerät brauchst du Kontoschlüssel und PIN. Teile beides mit niemandem.

Wenn du „angemeldet bleiben“ aktivierst, werden Sitzung und Kontoschlüssel auf diesem Gerät gespeichert. Auf einem gemeinsam genutzten Gerät solltest du das nicht aktivieren.

## Push-Erinnerungen
Die Terminverwaltung und Speicherung funktionieren über die bereits eingerichtete Edge Function. Web-Push ist in dieser Frontend-Konfiguration noch nicht aktiviert: Dafür müssen VAPID-Schlüssel erstellt und als Supabase Secrets hinterlegt werden. Trage niemals den privaten VAPID-Schlüssel in `config.js` ein. Der öffentliche VAPID-Schlüssel gehört in `VAPID_PUBLIC_KEY`.

## Vorhandene alte Termine
Termine, die vor der Umstellung im alten `appointments`-System gespeichert wurden, werden nicht automatisch einem neuen PIN-Konto zugeordnet. Sie bleiben in der alten Tabelle erhalten. Die neue App zeigt Termine an, die im neuen PIN-Konto gespeichert werden.
