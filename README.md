# Škoda Fabia IV Telematik · 50L Offline Edition

100 % lokale, datenschutzfreundliche **Offline-Telematik-App** (ohne Cloud, ohne Account, ohne OBD-Adapter) – maßgeschneidert für den **Škoda Fabia IV (Typ PJ, Baujahr 2023, 50-Liter-Tank)** und das **Samsung Galaxy S24 Ultra**.

---

## Highlights & Funktionen

1. **AMOLED Live-Cockpit & Windschutzscheiben-HUD**
   - Echtes Tiefschwarz (`#040608`) für das S24 Ultra AMOLED-Display inkl. `Screen Wake Lock` & `FLAG_KEEP_SCREEN_ON`.
   - Echte GPS-Geschwindigkeit inkl. Fabia-Tacho-Abgleich, Seehöhe, Steigung (%) und TSI-Schubabschaltungs-Erkennung.
   - Horizontal spiegelbarer **HUD-Modus** für die Frontscheibe bei Nachtfahrten.
   - **2D G-Kraft-Ball** (Beschleunigung, Bremsen, Kurvenkräfte in $g$) & **TSI-Kaltstart-/Warmfahr-Schutz**.
2. **50-Liter-Tank-Manager & Spritspar-Coach**
   - Virtuelle 50L-Tankanzeige inkl. 7-Liter-Reservezone, Restreichweite und Vergleich zum 40L-Serientank.
   - Volltank- & Teiltank-Berechnung, Abweichung zum Škoda-Bordcomputer sowie Echtzeit-Sprit- & Vollkosten pro Fahrt.
3. **Telematik-Score (0–100) & Digitales Fahrtenbuch**
   - 5-Säulen-Bewertung (Bremsen, Beschleunigung, Kurven, Gleichmäßigkeit, Eco/Warmfahren) – 100 % privat auf dem Handy.
   - **Offline-Vektor-Routenkarte & Gesamt-Heatmap** (farbcodiert nach Tempo, G-Kraft oder Eco) + Höhen-/Geschwindigkeitsprofil.
   - Kategorien (*Arbeitsweg*, *Privat*, *Dienstlich*, *Urlaub*), Pendel-Vergleich, Abzeichen & **CSV-Export** für Excel/Steuer.
4. **Fabia IV Wartung, 4-Rad-Reifen-Manager & Parkplatz-Merker**
   - Countdown nach km & Datum (u. a. 3-Jahres-Erst-HU/TÜV + Bremsflüssigkeit, VW 508 00 `0W-20` Ölservice, Inspektion, Zündkerzen).
   - Reifen-Laufleistungszähler je montiertem Radsatz, Profiltiefe & Luftdruck pro Rad (VL/VR/HL/HR) inkl. Teillast-/Volllast-Sollwerten.
   - Automatischer GPS-Parkplatz-Merker bei Fahrtende inkl. S24-Ultra-Kamerafoto (z. B. Parkhaus-Säule) & Parkschein-Timer.
5. **Crash-Watch & Offline-Rettungskarte**
   - Aufprall-Erkennung mit Countdown, GPS-Koordinaten, 112-Direktwahl und eingebetteter **Škoda Fabia IV (PJ) Rettungskarte**.

---

## Installation auf dem Samsung Galaxy S24 Ultra

Unter **[Releases](../../releases)** findest du zu **jeder Version** (`v1.0.0`, `v1.1.0`, …) drei fertige Downloads:

### Weg 1 (Empfohlen): Als echte Android-App (`.apk`) aus GitHub Releases
1. Öffne auf deinem Galaxy S24 Ultra die **[GitHub Releases-Seite](../../releases)** dieses Projekts.
2. Lade bei der gewünschten Version die Datei **`fabia-iv-telematik-vX.Y.Z.apk`** herunter.
3. Tippe die heruntergeladene `.apk`-Datei an (falls Android einmalig fragt: *„Installation aus dieser Quelle zulassen“* bestätigen → *Installieren*).
4. Öffne **Fabia 50L** und erlaube beim ersten Start den **Standortzugriff (Genauer Standort)** – fertig! Alle Daten bleiben 100 % offline auf deinem S24 Ultra.

### Weg 2 (Alternativ): Als Offline-PWA über Chrome
- Falls GitHub Pages im Repository aktiviert ist, öffne die Pages-URL in **Chrome** auf dem S24 Ultra → Menü **⋮** → **„App installieren“ / „Zum Startbildschirm hinzufügen“**. Nach dem ersten Öffnen läuft die PWA durch den Service Worker ebenfalls komplett offline.

---

## Automatischer Start bei Android Auto per USB-Kabel (ohne Bluetooth!)

Da dein Škoda Fabia IV Android Auto per USB-Kabel nutzt, übernimmt **Samsung Modi & Routinen** auf dem S24 Ultra den vollautomatischen Start:

1. Öffne in unserer App den Reiter **S24 & Notfall** und schalte **„Beim Öffnen der App Fahrt sofort automatisch starten“** auf **Aktiv**.
2. Öffne auf dem Galaxy S24 Ultra **Einstellungen → Modi & Routinen → Routinen → `+`**.
3. **Wenn:** `App geöffnet → Android Auto` *(optional zusätzlich: `Ladestatus → Kabelgebundenes Laden`)*.
4. **Dann:**
   - **Bei installierter `.apk`:** `Apps → App öffnen → Fabia 50L`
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
