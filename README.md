# Telematik v3.1.0 · Showroom 3D & Intelligent Offline Edition

100 % lokale, datenschutzfreundliche **Offline-Telematik-App** (ohne Cloud, ohne Account, ohne OBD-Adapter) für dein **Samsung Galaxy S24 Ultra** – vorkonfiguriert für den **Škoda Fabia IV (2023, 50-Liter-Tank)** und universell für jedes Auto.

---

## Highlights & Funktionen (v3.1.0)

1. **Hochwertige 3D-Fahrzeugmodelle (Offline PBR GLB, ~20.000 Dreiecke je Modell)**
   - Fünf eigenständige, detaillierte 3D-Karosserien direkt offline in der App integriert: **Kleinwagen (Hatchback)**, **Kombi (Shooting Brake)**, **Limousine**, **SUV** und **Coupé** (CC0-Lizenz, 2K-PBR-Normal-/Roughness-Maps).
   - Live-Shader für **echten Zweifarb-Metallic-Verlauf** (`Aurora`, `Obsidian`, `Sunset`, `Electric`, `Titanium` + 2 eigene Farbpicker), **lackmaskierten Klarlack** (Reifen, Scheiben und Kühlergrill bleiben realistisch getrennt) und umschaltbare **Felgen-Finishes** (`Silber`, `Anthrazit`, `Schwarz`).
   - Übernimmt bei Online-Import automatisch echte **Fahrzeugmaße (`mm`)** und bietet eine 360°-Studio-Drehbühne mit weichem Bodenverlauf.
2. **Live-Fahrzeugdaten aus dem Internet & FIN/VIN-Decoder**
   - Suche direkt in der Einrichtung oder unter **Auto → Fahrzeug wählen** live auf **Wikipedia (DE)** nach echten Maßen (`Länge × Breite × Höhe × Radstand`), Motoren, Kraftstoff und Verbrauchshinweisen.
   - Zusätzlich: **17-stelliger FIN/VIN-Abruf** über die öffentliche **NHTSA-Datenbank** sowie der eingebaute Offline-Katalog (22 Modelle, einmalig aktualisierbar).
3. **3D-Telemetrie-Punktwolke nach jeder Fahrt**
   - Am Ende jeder gültigen Fahrt (und jederzeit im Tab **Fahrten**) erstellt Telematik automatisch eine **interaktive, drehbare 3D-Punktwolke** aus deinen echten GPS-, Höhen- und G-Daten – umschaltbar zwischen **`Tempo`**, **`G-Kraft`** und **`Höhe`**, inklusive Bodenprojektion und Leucht-Markern für Start, Ziel, Stopps & Bremsmanöver.
4. **Selbstlernende Karte & Grüne-Welle-Optimierer (`Karte`)**
   - Lernt 100 % lokal auf deinem Smartphone über alle Fahrten hinweg:
     - **Orte & Arbeitsweg:** Erkennt `Zuhause`, `Arbeit` und regelmäßige Pendelstrecken automatisch (jederzeit umbenennbar).
     - **Ampeln & Stopp-Knoten:** Erkennt Haltepunkte sowie **Grün-Durchfahrten** ohne Halt und speichert die Rot-/Grün-Wahrscheinlichkeit nach **30-Minuten-Zeitfenster** (interaktiver Uhrzeit-Slider von `05:00`–`22:00`!).
     - **Kurven & Bremszonen:** Aus GPS-Richtungswechseln (`Δbearing`) und realer Quer-/Längs-G-Kraft.
     - **Beste Abfahrtszeit:** Berechnet ehrlich aus deinen echten Messungen, um welche Uhrzeit du auf deinem Arbeitsweg am häufigsten Grün hast und Minuten sparst – mit transparenter Konfidenz (`Aufbau / Niedrig / Mittel / Hoch`).
5. **Reines AMOLED-Schwarz (`#000000`) & Leuchtender G-Nebel-Punkt**
   - Im Fahrmodus verschwinden alle Ringe, Menüs und Rahmen: nur der weiche, auf G-Kräfte reagierende Farbverlaufs-Nebel mit der großen Geschwindigkeit. Tippen blendet kurz **Nullen**, **HUD** und **Beenden** ein.
6. **Kernfunktionen**
   - **Tank** (dynamische Tankgröße, Restreichweite, Reservewarnung, Tankbuch), **Wartung & HU**, **Reifen-Manager**, **Parkplatz-Merker**, **Crash-Watch & dynamische Rettungskarte**, **Offline-JSON-Backup** und **Display-an-Schalter**.

---

## Installation auf dem Samsung Galaxy S24 Ultra

Unter **[Releases](../../releases)** findest du zu jeder Version die direkt installierbare Android-App:

1. Öffne auf deinem Galaxy S24 Ultra die **[GitHub Releases-Seite](../../releases)**.
2. Lade **`telematik-vX.Y.Z.apk`** herunter und installiere sie direkt über die bestehende Version *(gleiche dauerhafte Release-Signatur!)*.
3. Erlaube beim ersten Start den **Standortzugriff (Genauer Standort)**. Alle Fahrdaten bleiben 100 % lokal auf deinem Gerät.

---

## Automatischer Start bei Android Auto per USB-Kabel

Über **Samsung Modi & Routinen**:
- **Wenn:** `App geöffnet → Android Auto`
- **Dann:** `Apps → App öffnen → Telematik`
- Optional in **Telematik → Auto → Einstellungen**: *„Sofort beim App-Start fahren“* aktivieren.
