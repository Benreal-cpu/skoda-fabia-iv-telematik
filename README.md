# Škoda Fabia IV Telematik · 50L Offline Edition

100 % lokale, datenschutzfreundliche **Offline-Telematik-App** (ohne Cloud, ohne Account, ohne OBD-Adapter) – maßgeschneidert für den **Škoda Fabia IV (Typ PJ, Baujahr 2023, 50-Liter-Tank)** und das **Samsung Galaxy S24 Ultra**.

---

## Highlights & Funktionen

1. **Reines AMOLED-Schwarz (`#000000`) & Leuchtender G-Kraft-Punkt**
   - Sobald eine Fahrt startet (manuell, per Samsung Routine oder automatisch ab 12 km/h), schaltet die App in den ablenkungsfreien **Vollbild-Fahrmodus auf purem AMOLED-Schwarz**.
   - In der Mitte schwebt ein großer, **leuchtender Farbverlaufs-Punkt** mit deiner echten GPS-Geschwindigkeit (`km/h`) in der Mitte, der sich physikalisch mit den G-Kräften (Bremsen, Gas, Kurven) bewegt und seine Farbe stufenlos ändert (*Smaragd/Cyan → Gold/Orange → Rot*).
   - Inklusive `0,00 g`-Halterungs-Kalibrierung, optionalem Windschutzscheiben-HUD-Spiegelmodus und `FLAG_KEEP_SCREEN_ON`.
2. **Aufgeräumter 50-Liter-Tank-Manager**
   - Klare 50L-Tankanzeige inkl. 7L-Reserve, Restreichweite, Volltank-Kostenrechner, Schieberegler zum Direktabgleich und übersichtlichem Tankbuch.
3. **Telematik-Score & Fahrtenbuch (Master-Detail)**
   - Kompakter Score-Ring und schlichte Fahrtenliste – erst beim Antippen öffnen sich Offline-Routenkarte, 5-Säulen-Bewertung, Kategorie & Notiz. Inkl. nativem Android-CSV-Teilen und Gesamt-Heatmap.
4. **Škoda Fabia IV · Parkplatz, Service & System**
   - Klar getrennt in 3 Bereiche (**Mein Fabia**, **Service & Reifen**, **System & SOS**): Parkplatz-Merker mit Fußweg-Kompass & Foto, HU-/Öl-/Reifen-Manager, Crash-Watch + Rettungskarte und Offline-JSON-Backup.

---

## Installation auf dem Samsung Galaxy S24 Ultra

Unter **[Releases](../../releases)** findest du zu **jeder Version** (`v1.0.0`, `v1.1.0`, …) drei fertige Downloads:

### Weg 1 (Empfohlen): Als echte Android-App (`.apk`) aus GitHub Releases
1. Öffne auf deinem Galaxy S24 Ultra die **[GitHub Releases-Seite](../../releases)** dieses Projekts.
2. Lade bei der gewünschten Version die Datei **`telematik-vX.Y.Z.apk`** herunter.
3. Tippe die heruntergeladene `.apk`-Datei an (falls Android einmalig fragt: *„Installation aus dieser Quelle zulassen“* bestätigen → *Installieren*). *Hinweis: Falls auf dem S24 Ultra unter „Einstellungen → Sicherheit und Datenschutz → Automatische Sperre“ (Samsung Auto Blocker) aktiv ist, diese für APK-Installationen außerhalb des Play Stores kurz ausschalten.*
4. Öffne **Telematik** und erlaube beim ersten Start den **Standortzugriff (Genauer Standort)** – fertig! Alle Daten bleiben 100 % offline auf deinem S24 Ultra.

### Weg 2 (Alternativ): Als Offline-PWA über Chrome
- Falls GitHub Pages im Repository aktiviert ist, öffne die Pages-URL in **Chrome** auf dem S24 Ultra → Menü **⋮** → **„App installieren“ / „Zum Startbildschirm hinzufügen“**. Nach dem ersten Öffnen läuft die PWA durch den Service Worker ebenfalls komplett offline.

---

## Automatischer Start bei Android Auto per USB-Kabel (ohne Bluetooth!)

Da dein Škoda Fabia IV Android Auto per USB-Kabel nutzt, übernimmt **Samsung Modi & Routinen** auf dem S24 Ultra den vollautomatischen Start:

1. Öffne in unserer App den Reiter **S24 & SOS** (ab 12 km/h GPS startet die Aufzeichnung bereits von selbst – optional kannst du auch *„Beim App-Start sofort aufzeichnen“* aktivieren).
2. Öffne auf dem Galaxy S24 Ultra **Einstellungen → Modi & Routinen → Routinen → `+`**.
3. **Wenn:** `App geöffnet → Android Auto` *(optional zusätzlich: `Ladestatus → Kabelgebundenes Laden`)*.
4. **Dann:**
   - **Bei installierter `.apk`:** `Apps → App öffnen → Telematik`
   - **Bei installierter PWA:** `Internet → Website öffnen → <App-URL>?autostart=1`

Sobald du das USB-Kabel im Fabia einsteckst und das Handy entsperrt in der Halterung steckt, startet die Fahrtaufzeichnung inkl. Display-Wake-Lock von selbst – und speichert nach dem Einparken automatisch Fahrt, Score und Parkposition.

---

## Lokale Entwicklung & Eigene Releases bauen

```bash
# Abhängigkeiten installieren
npm install

# Entwicklungsserver starten
npm run dev

# Produktions-PWA & Einzeldatei-HTML bauen
npm run build
npm run build:singlefile

# Android-Projekt synchronisieren & APK bauen (erfordert JDK 21 + Android SDK)
npm run cap:sync
cd android && ./gradlew assembleRelease
```

### Neue Version auf GitHub Releases veröffentlichen
Jeder Push eines Versions-Tags (`v*`) baut per GitHub Actions vollautomatisch die `.apk`, die `.html`-Einzeldatei und das PWA-`.zip` und hängt alle drei Dateien an das entsprechende GitHub Release an:

```bash
npm version patch   # erhöht z. B. 1.0.0 -> 1.0.1 und erstellt Git-Tag v1.0.1
git push --follow-tags
```
