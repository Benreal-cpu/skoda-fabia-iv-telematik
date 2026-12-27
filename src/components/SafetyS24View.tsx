import React, { useState } from 'react';
import {
  ShieldAlert,
  Smartphone,
  Copy,
  Check,
  Download,
  Upload,
  RotateCcw,
  Play,
  PhoneCall,
} from 'lucide-react';
import type { AppDatabase, VehicleProfile } from '../types';
import { shareOrDownloadFile } from '../utils/telemetry';

interface SafetyS24ViewProps {
  db: AppDatabase;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onUpdateVehicle: (patch: Partial<VehicleProfile>) => void;
  onTriggerCrashSimulation: () => void;
  onTestAutostartRoutine: () => void;
  onOpenQuickSetup: () => void;
  onImportDatabase: (imported: AppDatabase) => void;
  onResetCleanDatabase: () => void;
  onRestoreDemoDatabase: () => void;
}

export const RescueCardSvg: React.FC = () => (
  <svg
    viewBox="0 0 460 210"
    style={{
      width: '100%',
      height: 'auto',
      background: '#060a0d',
      borderRadius: '12px',
      border: '1px solid var(--border-strong)',
    }}
    aria-label="Škoda Fabia IV (PJ) Rettungskarte Top-Down Schema"
  >
    {/* Car Body Outline (Top-Down 5-Door Hatchback) */}
    <rect
      x="50"
      y="38"
      width="340"
      height="134"
      rx="38"
      fill="#101820"
      stroke="#5d7386"
      strokeWidth="2.5"
    />
    {/* Cabin Glass */}
    <rect
      x="130"
      y="50"
      width="195"
      height="110"
      rx="18"
      fill="#090e13"
      stroke="#2d3e4d"
      strokeWidth="1.8"
    />
    {/* Ultra-High-Strength Hot-Formed Steel A/B Pillars (Cyan/Blue rescue highlight) */}
    <rect x="148" y="40" width="90" height="8" rx="3" fill="#2ea8ff" />
    <rect x="148" y="162" width="90" height="8" rx="3" fill="#2ea8ff" />
    <rect x="216" y="42" width="12" height="126" rx="3" fill="#2ea8ff" opacity="0.45" />

    {/* 12V Battery (Engine Bay Front Left) */}
    <rect x="74" y="58" width="28" height="22" rx="4" fill="#f59e0b" />
    <text x="88" y="73" textAnchor="middle" fill="#000" fontSize="9.5" fontWeight="800">
      12V
    </text>

    {/* Front Airbags & Side Curtain Generators */}
    <circle cx="146" cy="76" r="11" fill="hsla(198,86%,56%,0.3)" stroke="#38bdf8" strokeWidth="1.6" />
    <circle cx="146" cy="134" r="11" fill="hsla(198,86%,56%,0.3)" stroke="#38bdf8" strokeWidth="1.6" />

    {/* 50-Liter Fuel Tank (Rear Right under bench) */}
    <rect
      x="284"
      y="108"
      width="56"
      height="42"
      rx="7"
      fill="hsla(354, 84%, 58%, 0.85)"
      stroke="#fda4af"
      strokeWidth="1.5"
    />
    <text x="312" y="132" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="800">
      50L TANK
    </text>

    {/* Legend */}
    <text x="62" y="24" fill="#f59e0b" fontSize="10.5" fontWeight="700">
      ■ 12V-Batterie (vo. li.)
    </text>
    <text x="195" y="24" fill="#2ea8ff" fontSize="10.5" fontWeight="700">
      ■ Hochfeste A/B-Säule
    </text>
    <text x="330" y="24" fill="#f43f5e" fontSize="10.5" fontWeight="700">
      ■ 50L Benzintank
    </text>
    <text x="220" y="196" textAnchor="middle" fill="#8ca0b0" fontSize="10">
      Škoda Fabia IV (Typ PJ, ab 2021/2023) · 5-Türer Steilheck · Verbrenner (kein HV-Akku)
    </text>
  </svg>
);

export const SafetyS24View: React.FC<SafetyS24ViewProps> = ({
  db,
  canInstallPwa,
  onInstallPwa,
  onUpdateVehicle,
  onTriggerCrashSimulation,
  onTestAutostartRoutine,
  onOpenQuickSetup,
  onImportDatabase,
  onResetCleanDatabase,
  onRestoreDemoDatabase,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const autostartUrl = `${window.location.origin}${window.location.pathname}?autostart=1`;

  const handleCopyAutostart = async () => {
    try {
      await navigator.clipboard.writeText(autostartUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      setCopiedUrl(false);
    }
  };

  const handleExportJsonBackup = () => {
    const json = JSON.stringify(db, null, 2);
    const filename = `fabia-iv-50l-offline-backup-${new Date().toISOString().slice(0, 10)}.json`;
    void shareOrDownloadFile(filename, json, 'application/json');
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppDatabase;
        if (parsed && parsed.vehicle && Array.isArray(parsed.trips)) {
          onImportDatabase(parsed);
        }
      } catch {
        alert('Ungültige Backup-Datei.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Samsung Galaxy S24 Ultra Wired Android Auto Setup Guide */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Ohne Bluetooth · Speziell für USB-Kabel Android Auto</span>
            <h2 className="panel-title" style={{ fontSize: '1.14rem', marginTop: '2px' }}>
              Galaxy S24 Ultra Automatik-Start (Modi & Routinen)
            </h2>
          </div>
          <Smartphone size={20} color="var(--emerald)" />
        </div>

        <div className="list-stack" style={{ marginBottom: '14px' }}>
          <div className="list-row">
            <div>
              <div style={{ fontWeight: 670, fontSize: '0.88rem' }}>
                1. Öffne auf dem S24 Ultra „Einstellungen → Modi & Routinen“
              </div>
              <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
                Tippe unten auf den Reiter <strong>Routinen</strong> und oben auf <strong>+</strong>.
              </div>
            </div>
            <span className="chip chip-emerald">Schritt 1</span>
          </div>

          <div className="list-row">
            <div>
              <div style={{ fontWeight: 670, fontSize: '0.88rem' }}>
                2. Auslöser („Wenn“): Android Auto per USB-Kabel startet
              </div>
              <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
                Wähle <strong>App geöffnet → Android Auto</strong> (oder kombiniert mit{' '}
                <strong>Ladestatus → Kabelgebundenes Laden</strong>). Kein Bluetooth nötig!
              </div>
            </div>
            <span className="chip chip-emerald">Schritt 2</span>
          </div>

          <div className="list-row">
            <div>
              <div style={{ fontWeight: 670, fontSize: '0.88rem' }}>
                3. Aktion („Dann“): Android-APK direkt öffnen oder PWA-Link starten
              </div>
              <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
                <strong>Als Android-APK:</strong> Wähle <strong>Apps → App öffnen → Telematik</strong>{' '}
                (ab 12 km/h startet die Aufzeichnung automatisch – oder aktiviere unten den
                Sofort-Start).<br />
                <strong>Als Web-App (PWA):</strong> Wähle <strong>Website öffnen</strong> mit{' '}
                <code>?autostart=1</code>. Nach{' '}
                <strong>{db.vehicle.autoStopSeconds} Sek.</strong> Park-Stillstand stoppt & speichert
                die App automatisch.
              </div>
            </div>
            <span className="chip chip-emerald">Schritt 3</span>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            marginBottom: '12px',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-1)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <div style={{ fontWeight: 660, fontSize: '0.85rem' }}>
                Auto-Aufzeichnung ab 12 km/h GPS-Geschwindigkeit
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Startet die Fahrt automatisch beim Losfahren – ohne Antippen!
              </div>
            </div>
            <button
              id="btn-toggle-auto12kmh"
              type="button"
              className={`seg-btn ${db.vehicle.autoRecordAbove12Kmh !== false ? 'active' : ''}`}
              onClick={() =>
                onUpdateVehicle({
                  autoRecordAbove12Kmh: db.vehicle.autoRecordAbove12Kmh === false,
                })
              }
            >
              {db.vehicle.autoRecordAbove12Kmh !== false ? 'Aktiv (ab 12 km/h)' : 'Aus'}
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-1)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <div style={{ fontWeight: 660, fontSize: '0.85rem' }}>
                Beim App-Start sofort aufzeichnen (Samsung Routine)
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Startet sofort beim Öffnen der APK durch Android Auto
              </div>
            </div>
            <button
              id="btn-toggle-apk-autostart"
              type="button"
              className={`seg-btn ${db.vehicle.autoStartOnAppLaunch ? 'active' : ''}`}
              onClick={() =>
                onUpdateVehicle({
                  autoStartOnAppLaunch: !db.vehicle.autoStartOnAppLaunch,
                })
              }
            >
              {db.vehicle.autoStartOnAppLaunch ? 'Aktiv (Sofort EIN)' : 'Aus'}
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-1)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <div style={{ fontWeight: 660, fontSize: '0.85rem' }}>
                Dezenter Warnton bei Tempolimit-Überschreitung
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Kurzes akustisches Signal ab eingestellter Toleranz (+
                {db.vehicle.speedLimitToleranceKmh ?? 5} km/h)
              </div>
            </div>
            <button
              id="btn-toggle-speed-audio"
              type="button"
              className={`seg-btn ${db.vehicle.speedLimitAudioEnabled !== false ? 'active' : ''}`}
              onClick={() =>
                onUpdateVehicle({
                  speedLimitAudioEnabled: db.vehicle.speedLimitAudioEnabled === false,
                })
              }
            >
              {db.vehicle.speedLimitAudioEnabled !== false ? 'Ton EIN' : 'Stumm'}
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            alignItems: 'center',
          }}
        >
          <input
            aria-label="Auto-Start URL"
            readOnly
            className="input mono"
            style={{ flex: '1 1 220px', fontSize: '0.78rem' }}
            value={autostartUrl}
          />
          <button
            id="btn-copy-autostart"
            type="button"
            className="btn btn-sm"
            onClick={handleCopyAutostart}
          >
            {copiedUrl ? <Check size={15} /> : <Copy size={15} />}
            {copiedUrl ? 'Kopiert!' : 'Link kopieren'}
          </button>
          <button
            id="btn-test-autostart"
            type="button"
            className="btn btn-sm btn-primary"
            onClick={onTestAutostartRoutine}
          >
            <Play size={15} />
            Auto-Start testen
          </button>
          <button
            id="btn-open-quick-setup"
            type="button"
            className="btn btn-sm"
            onClick={onOpenQuickSetup}
          >
            Mein-Fabia-Assistent
          </button>
          {canInstallPwa && (
            <button
              id="btn-install-pwa"
              type="button"
              className="btn btn-sm btn-primary"
              onClick={onInstallPwa}
            >
              Als App installieren
            </button>
          )}
        </div>

        <div className="form-grid" style={{ marginTop: '14px' }}>
          <div className="field">
            <label htmlFor="cfg-autostop">Auto-Stopp nach Stillstand (Sek.)</label>
            <input
              id="cfg-autostop"
              className="input tabular"
              type="number"
              min="15"
              max="900"
              step="15"
              value={db.vehicle.autoStopSeconds}
              onChange={(e) =>
                onUpdateVehicle({
                  autoStopSeconds: Math.max(15, parseInt(e.target.value, 10) || 180),
                })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="cfg-limit-tol">Tempolimit-Toleranz (km/h)</label>
            <input
              id="cfg-limit-tol"
              className="input tabular"
              type="number"
              min="0"
              max="25"
              step="1"
              value={db.vehicle.speedLimitToleranceKmh ?? 5}
              onChange={(e) =>
                onUpdateVehicle({
                  speedLimitToleranceKmh: Math.max(0, parseInt(e.target.value, 10) || 0),
                })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="cfg-nonfuel">Vollkosten-Zuschlag (€/km)</label>
            <input
              id="cfg-nonfuel"
              className="input tabular"
              type="number"
              min="0.05"
              max="0.80"
              step="0.01"
              value={db.vehicle.nonFuelCostPerKmEur}
              onChange={(e) =>
                onUpdateVehicle({
                  nonFuelCostPerKmEur: parseFloat(e.target.value) || 0.16,
                })
              }
            />
          </div>
        </div>
      </section>

      {/* Crash-Watch & Offline Škoda Fabia IV Rescue Card */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Sicherheit & Notfall-Assistent</span>
            <h3 className="panel-title">Crash-Watch & Škoda Fabia IV Rettungskarte</h3>
          </div>
          <button
            id="btn-trigger-crash-demo"
            type="button"
            className="btn btn-sm btn-danger"
            onClick={onTriggerCrashSimulation}
          >
            <ShieldAlert size={15} />
            Notfall-Screen testen
          </button>
        </div>

        <RescueCardSvg />

        <div className="form-grid" style={{ marginTop: '14px' }}>
          <div className="field">
            <label htmlFor="cfg-crash-g">Crash-Watch Auslöseschwelle (g-Kraft)</label>
            <input
              id="cfg-crash-g"
              className="input tabular"
              type="number"
              min="2.5"
              max="8.0"
              step="0.5"
              value={db.vehicle.crashThresholdG}
              onChange={(e) =>
                onUpdateVehicle({ crashThresholdG: parseFloat(e.target.value) || 3.5 })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="cfg-emerg-phone">ICE-Notfallkontakt Telefon</label>
            <input
              id="cfg-emerg-phone"
              className="input"
              type="tel"
              value={db.vehicle.emergencyContactPhone}
              onChange={(e) => onUpdateVehicle({ emergencyContactPhone: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="cfg-roadside">Mobilitätsgarantie / Pannenhilfe</label>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                id="cfg-roadside"
                className="input"
                style={{ flex: 1 }}
                type="tel"
                value={db.vehicle.roadsidePhone}
                onChange={(e) => onUpdateVehicle({ roadsidePhone: e.target.value })}
              />
              <a
                href={`tel:${db.vehicle.roadsidePhone}`}
                className="btn btn-sm"
                style={{ textDecoration: 'none' }}
                title="Pannenhilfe anrufen"
              >
                <PhoneCall size={15} />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 100% Offline Backup & Data Control */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">100 % Offline-Datenhaltung & Lokales Backup</h3>
            <p className="panel-desc">
              Kein Cloud-Zwang, kein Login – alle Daten liegen lokal im Speicher deines Geräts
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            <span className="chip mono">v{__APP_VERSION__}</span>
            <span className="chip chip-emerald">Offline-Modus aktiv</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <button
            id="btn-backup-export"
            type="button"
            className="btn btn-sm"
            onClick={handleExportJsonBackup}
          >
            <Download size={15} />
            Offline-Backup speichern (.json)
          </button>

          <label
            htmlFor="backup-import-input"
            className="btn btn-sm"
            style={{ cursor: 'pointer' }}
          >
            <Upload size={15} />
            Backup wiederherstellen (.json)
            <input
              id="backup-import-input"
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              onChange={handleImportJsonFile}
            />
          </label>

          {db.isDemoData ? (
            <button
              id="btn-reset-clean"
              type="button"
              className="btn btn-sm btn-amber"
              onClick={onResetCleanDatabase}
            >
              <RotateCcw size={15} />
              Demo-Fahrten leeren (Mit eigenem Fabia starten)
            </button>
          ) : (
            <button
              id="btn-restore-demo"
              type="button"
              className="btn btn-sm"
              onClick={onRestoreDemoDatabase}
            >
              <RotateCcw size={15} />
              Beispiel-Datensatz laden
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
