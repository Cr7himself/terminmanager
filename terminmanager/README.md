# Terminmanager – vollständiges GitHub-Pages-Projekt

Moderne, responsive Terminverwaltung im vorhandenen Dark-/Light-Design. Frontend: statische HTML/CSS/JS-Dateien; Backend: Supabase Edge Functions + PostgreSQL; echte Web-Push-Erinnerungen über VAPID und `pg_cron`.

## Was enthalten ist
- Startseite mit nächstem Termin, Countdown und Vorschau der nächsten 3 Termine innerhalb von 7 Tagen.
- Alle Termine: Suche, zukünftige und vergangene Termine; erstellen, bearbeiten, löschen, duplizieren, erledigen.
- Kategorien, Ort, Adresse, Beschreibung, individuelle Erinnerungszeiten (Standard: 7 Tage, 1 Tag, am Termin; zusätzlich 15/30/60/120 Minuten, 3/7/14 Tage).
- Serverseitige Speicherung und Kontentrennung; serverseitiger PIN-Hash (PBKDF2 310.000 Iterationen), zufälliger Kontoschlüssel, Sessions und Login-Rate-Limit.
- Push-Abonnements pro Gerät, Test-Push, Geräteverwaltung und Cron-Dispatcher.
- PWA Manifest, Service Worker, Installationsicons, iPhone/Apple-Watch-Hinweise.
- JSON-Export, Dark/Light Mode.

## Wichtige ehrliche Hinweise
1. Die App wird erst nach Einrichtung von Supabase vollständig nutzbar. Vorher zeigt sie eine Setup-Meldung statt Funktionen vorzutäuschen.
2. Eine vierstellige PIN ist schwach. Darum wird zusätzlich ein zufälliger Kontoschlüssel erzeugt. Für ein neues Gerät braucht man Kontoschlüssel + PIN. Der Kontoschlüssel wird bei der Erstellung einmalig angezeigt. Ohne ihn gibt es keine Wiederherstellung.
3. GitHub Pages hostet nur die statischen Frontend-Dateien. Supabase übernimmt Datenbank, Authentifizierung, Edge Functions und Push-Versand.
4. Push hängt von Browser-/Betriebssystem-Unterstützung und Berechtigungen ab. iOS-Web-Push benötigt eine zum Home-Bildschirm hinzugefügte Web-App und unterstützte iOS-Version. Apple Watch wird nicht direkt gekoppelt; sie kann iPhone-Mitteilungen spiegeln.
5. Zeitstempel werden als UTC gespeichert. Die lokale Browser-Zeitzone wird beim Erstellen verwendet; Sommer-/Winterzeit wird durch die Browser-Zeitzonenregeln berücksichtigt.

## 1. Lokal ansehen
Du kannst `index.html` direkt öffnen, aber für Service Worker und Push brauchst du HTTPS oder localhost. Empfohlen: Node.js LTS installieren, Terminal im Projektordner öffnen und `npx serve .` starten. Danach die angezeigte `http://localhost:...` Adresse öffnen.

## 2. Supabase-Projekt erstellen
1. Auf https://supabase.com einloggen und **New project** erstellen. Region möglichst nah wählen und Datenbankpasswort sicher aufbewahren.
2. Im Projekt links **SQL Editor → New query** öffnen. Den Inhalt von `supabase/migrations/202612110001_schema.sql` vollständig einfügen und **Run** klicken.
3. Unter **Project Settings → API** die **Project URL** und den **anon/public key** kopieren.
4. `config.js` im Editor öffnen und `SUPABASE_URL` und `SUPABASE_ANON_KEY` ersetzen. Der anon key ist öffentlich und darf im Frontend stehen, weil alle Tabellenzugriffe über Edge Functions laufen. Den `service_role` Key niemals in `config.js`, GitHub oder Frontend-Dateien eintragen.

## 3. Supabase CLI und Edge Functions deployen
1. Supabase CLI installieren: https://supabase.com/docs/guides/cli
2. Terminal im Projektordner öffnen. `supabase login` ausführen.
3. `supabase link --project-ref DEINE_PROJECT_REF` ausführen (Project Ref steht in der Projekt-URL bzw. Project Settings → General).
4. `supabase secrets set VAPID_PUBLIC_KEY=DEIN_PUBLIC_KEY VAPID_PRIVATE_KEY=DEIN_PRIVATE_KEY VAPID_SUBJECT=mailto:DEINE-EMAIL CRON_SECRET=EIN_LANGER_ZUFAELLIGER_GEHEIMWERT` ausführen.
5. Deployen: `supabase functions deploy terminmanager --no-verify-jwt` und `supabase functions deploy dispatch-reminders --no-verify-jwt`.
6. Den `service_role` Key verwendest du ausschließlich für das Cron-Secret/Vault bzw. serverseitige Supabase-Umgebung, niemals im Browser. Supabase stellt `SUPABASE_URL` und `SUPABASE_SERVICE_ROLE_KEY` den Edge Functions automatisch bereit.

## 4. VAPID-Schlüssel erstellen
Node.js installieren, Terminal öffnen und im Projektordner ausführen: `npx web-push generate-vapid-keys`. Den Public Key in `config.js` bei `VAPID_PUBLIC_KEY` eintragen. Beide Schlüssel als Supabase Secrets setzen (siehe oben). Private Key niemals committen.

## 5. Serverseitige Erinnerungsplanung einschalten
1. In Supabase **Project Settings → Vault** die Secrets `project_url`, `cron_secret` und `service_role_key` speichern. `cron_secret` muss exakt dem `CRON_SECRET` Edge-Function-Secret entsprechen.
2. `supabase/cron-setup.sql` im SQL Editor ausführen. Es plant den Dispatcher minütlich.
3. Unter **Database → Extensions** prüfen, dass `pg_cron` und `pg_net` aktiviert sind.
4. Unter **Edge Functions → Logs** und **Database → Cron Jobs** prüfen, ob der Dispatcher läuft. Jobs, die bei ihrer Erstellung bereits in der Vergangenheit liegen, werden als übersprungen gespeichert; es werden keine veralteten Push-Nachrichten nachgesendet.

## 6. GitHub hochladen
1. Auf https://github.com einloggen und **New repository** wählen. Repository z. B. `terminmanager` nennen, Public oder Private wählen und erstellen.
2. Lade den kompletten Inhalt dieses Ordners hoch (nicht nur `index.html`): `index.html`, `app.js`, `config.js`, `sw.js`, `manifest.webmanifest`, Icons, `.github`, `supabase` und `README.md`.
3. Wichtig: `config.js` enthält nur Supabase URL, anon/public key und VAPID Public Key. Niemals Service Role oder VAPID Private Key hochladen.
4. Alternativ per Git: `git init` → `git add .` → `git commit -m "Terminmanager"` → `git branch -M main` → `git remote add origin https://github.com/DEIN-NAME/terminmanager.git` → `git push -u origin main`.

## 7. GitHub Pages aktivieren
1. Repository → **Settings → Pages** öffnen.
2. Bei **Build and deployment → Source** `GitHub Actions` auswählen.
3. Workflow `.github/workflows/pages.yml` ist enthalten. Nach Push auf `main` baut GitHub Pages automatisch.
4. Unter **Actions** den abgeschlossenen Workflow öffnen. Die veröffentlichte URL erscheint bei **Deploy** bzw. unter **Settings → Pages**.
5. Wenn das Repository nicht `username.github.io` heißt, veröffentlicht GitHub Pages unter `https://DEIN-NAME.github.io/REPOSITORY/`; die relativen Dateipfade funktionieren.

## 8. iPhone und Apple Watch
iPhone: veröffentlichte HTTPS-Seite in Safari öffnen → Teilen → **Zum Home-Bildschirm** → die Web-App öffnen → Einstellungen → Push aktivieren. Mitteilungen erlauben. Danach iPhone-Einstellungen → Mitteilungen → Terminmanager-Web-App prüfen. Apple Watch: Watch-App → Mitteilungen → iPhone-Hinweise spiegeln aktivieren, sofern die App dort angeboten wird. Die Website bietet keine native Watch-App.

## Sicherheit / Betrieb
- Sessions laufen nach 30 Tagen ab. Beim Abmelden wird die lokale Session entfernt.
- Login: 5 Fehlversuche sperren den Schlüssel für 15 Minuten. Der PIN-Hash wird mit PBKDF2-SHA-256 (310.000 Iterationen) und individuellem Salt erzeugt.
- Die Datenbanktabellen haben RLS aktiviert und keine Browserrollen erhalten Tabellenrechte. Nur Edge Functions verwenden den Service Role Key.
- Für ein öffentliches Produkt sollte zusätzlich ein CAPTCHA bei Kontoerstellung, strengere IP-basierte Rate Limits/WAF und ein externer Sicherheitstest ergänzt werden. Ein 4-stelliger PIN ist keine starke alleinige Authentifizierung.
- Nach Änderungen an `config.js` auf GitHub Pages kann ein Browser-Cache-Refresh nötig sein.
