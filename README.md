# Telematik v2.0.0 · Universal Offline Edition

100 % lokale, datenschutzfreundliche **Offline-Telematik-App** (ohne Cloud, ohne Account, ohne OBD-Adapter) für dein **Samsung Galaxy S24 Ultra** – vorkonfiguriert u. a. für den **Škoda Fabia IV (2023, 50-Liter-Tank)** und viele weitere Modelle.

---

## Highlights & Funktionen (v2.0.0)

1. **Reines AMOLED-Schwarz (`#000000`) & Leuchtender G-Nebel-Punkt**
   - Im Fahrmodus verschwinden alle Ringe, Rahmen, Badges und Menüs: Nur ein großer, weich leuchtender Farbverlaufs-Nebel mit deiner echten GPS-Geschwindigkeit schwebt auf purem AMOLED-Schwarz.
   - Reagiert flüssig auf echte G-Kräfte und wechselt stufenlos die Farbe (*Arktisblau beim Ausrollen → Smaragd/Cyan → Gold/Orange → Rot*).
   - Tippen blendet kurz **Nullen**, **HUD** (Spiegelmodus) und **Beenden** ein.
   - **Bildschirm-an-Option** in den Einstellungen (steuert nativ `FLAG_KEEP_SCREEN_ON` & Web Wake Lock).
2. **Interaktives 3D-Fahrzeugmodell (Three.js, 100 % offline)**
   - 360° mit dem Finger drehbar, mit 5 Karosserieformen (*Kompakt, Kombi, Limousine, SUV, Coupé*), Lackfarben-Auswahl (inkl. eigenem Farbpicker) und 3 Felgen-Finishes (*Silber, Anthrazit, Schwarz*).
3. **Universelle Fahrzeugtabelle & sauberer Leer-Start**
   - Startet komplett **ohne Beispieldaten** mit einem 2-Schritt-Einrichtungsassistenten.
   - Enthält offline **22 Fahrzeugprofile** (Škoda, VW, SEAT, Audi, BMW, Mercedes, Opel, Ford, Hyundai, Toyota) und lässt sich auf Wunsch **einmalig online aktualisieren** (zwischengespeichert im lokalen Speicher).
4. **Ehrliche Fahrten-Bewertung**
   - Keine Fake-Scores bei kurzen Tests: Fahrten werden erst ab **≥ 30 s, ≥ 150 m und ≥ 5 Bewegungspunkten** gespeichert und fair bewertet; ohne ausreichend Daten erscheint `—`.
5. **Ruhiges Anthrazit-Design & Kernfunktionen**
   - **Tank**: Dynamische Tankgröße (z. B. 50 L), Restreichweite, Reservewarnung, Direktabgleich & Tankbuch.
   - **Fahrten**: Fahrtenübersicht, Offline-Routenkarte, 4-Säulen-Score, CSV-Export & Heatmap.
   - **Auto**: 3D-Konfigurator, Parkplatz-Merker (GPS, Ebene, Timer, Foto, Kompass), Wartung/HU, Reifen-Manager, Crash-Watch + Rettungskarte und Offline-JSON-Backup.

---

## Installation auf dem Samsung Galaxy S24 Ultra

Unter **[Releases](../../releases)** findest du zu jeder Version die direkt installierbare Android-App:

1. Öffne auf deinem Galaxy S24 Ultra die **[GitHub Releases-Seite](../../releases)**.
2. Lade **`telematik-vX.Y.Z.apk`** herunter und tippe die Datei zum Installieren an.
   *(Alle Releases werden mit demselben Release-Key signiert, sodass Updates direkt über bestehende Versionen installiert werden können.)*
3. Erlaube beim ersten Start den **Standortzugriff (Genauer Standort)**. Alle Daten bleiben 100 % lokal auf deinem Gerät.

---

## Automatischer Start bei Android Auto per USB-Kabel

Über **Samsung Modi & Routinen** startet Telematik automatisch beim Einstecken des USB-Kabels:

1. Aktiviere in Telematik unter **Auto → Einstellungen** die Option *„Sofort beim App-Start fahren“* (und optional *„Auto-Start ab 12 km/h“*).
2. Öffne **Einstellungen → Modi & Routinen → Routinen → `+`**.
3. **Wenn:** `App geöffnet → Android Auto`
4. **Dann:** `Apps → App öffnen → Telematik`

---

## Lokale Entwicklung & Releases

```bash
npm install
npm run lint
npm run build
npm run build:singlefile
npm run cap:sync
cd android && ./gradlew assembleRelease
```

Jeder Push eines Versions-Tags (`v*`) startet automatisch den GitHub-Actions-Workflow und veröffentlicht die signierte `.apk`, die Einzeldatei-`.html` und das PWA-`.zip` unter GitHub Releases.
