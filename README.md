# Škoda Fabia IV Telematik · 50L Offline Edition

100 % lokale, datenschutzfreundliche **Offline-Telematik-App** (ohne Cloud, ohne Account, ohne OBD-Adapter) – maßgeschneidert für den **Škoda Fabia IV (Typ PJ, Baujahr 2023, 50-Liter-Tank)** und das **Samsung Galaxy S24 Ultra**.

---

## Highlights & Funktionen

1. **AMOLED Live-Cockpit, StVO-Tempolimit-Warner & Windschutzscheiben-HUD**
   - Echtes Tiefschwarz (`#05080c`) mit nativer Galaxy-S24-Ultra-Systemleisten-Skalierung (`setTextZoom(100)`, `SystemBars`, `FLAG_KEEP_SCREEN_ON`).
   - Immer aktives **Live-GPS** (Freifahrt-Tacho + **automatischer Aufzeichnungsstart ab 12 km/h**) inkl. Kompassrichtung, GPS-Genauigkeit, Seehöhe, Steigung (%) und TSI-Schubabschaltung.
   - **StVO-Tempolimit-Warner** (30–130 km/h + rote Tachomarkierung & optionaler Hinweiston) sowie horizontal spiegelbarer **HUD-Modus** für die Frontscheibe.
   - **3D-kalibrierbarer G-Kraft-Ball** (`0,00 g Nullen` für jeden Halterungswinkel), **TSI-Sprint- & Elastizitäts-Stoppuhr** (`0–100`, `60–100`, `80–120 km/h`) und **Warmfahr-Schutz**.
2. **50-Liter-Tank-Manager & Spritspar-Coach**
   - Virtuelle 5-Kammer-50L-Tankanzeige inkl. **Tanknadel-Direktabgleich per Schieberegler** (0–50 L + geschätzte Volltankkosten), 7L-Reservezone und Vergleich zum 40L-Serientank.
   - Volltank- & Teiltank-Berechnung, Abweichung zum Škoda-Bordcomputer sowie Echtzeit-Sprit- & Vollkosten pro Fahrt.
3. **Telematik-Score (0–100) & Digitales Fahrtenbuch**
   - 5-Säulen-Bewertung mit radialem Score-Ring – 100 % privat auf dem Gerät.
   - **Offline-Vektor-Routenkarte & Gesamt-Heatmap** + Höhen-/Geschwindigkeitsprofil und nativer **Android-Share-Export** (CSV & JSON-Backup).
4. **Fabia IV Wartung, 4-Rad-Reifen-Manager & Parkplatz-Fußweg-Kompass**
   - Countdown nach km & Datum (3-Jahres-Erst-HU/TÜV + Bremsflüssigkeit, VW 508 00 `0W-20` Ölservice, Inspektion, Zündkerzen).
   - Reifen-Laufleistungszähler je Radsatz, Profiltiefe & Luftdruck pro Rad (VL/VR/HL/HR) inkl. Teillast-/Volllast-Sollwerten.
   - Automatischer GPS-Parkplatz-Merker mit **Live-Luftlinien-Distanz, Kompasspeilung & 1-Tap-Fußweg-Navigation**, S24-Ultra-Kamerafoto & Parkschein-Timer.
5. **Crash-Watch, Offline-Rettungskarte & Mein-Fabia-Schnellsetup**
   - 10-Sekunden-Einrichtungsassistent für Motorisierung, Tachostand & aktuellen 50L-Tankstand sowie Aufprall-Erkennung inkl. **Škoda Fabia IV (PJ) Rettungskarte**.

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
