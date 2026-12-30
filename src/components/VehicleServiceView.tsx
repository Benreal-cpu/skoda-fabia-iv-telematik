import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Download,
  MapPin,
  Navigation,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import fabiaHeroImg from '../assets/fabia-hero.jpg?inline';
import type {
  AppDatabase,
  MaintenanceItem,
  ParkingSpot,
  TireSet,
  VehicleProfile,
} from '../types';
import {
  computeBearingDeg,
  formatCompassDirection,
  formatDeNumber,
  haversineKm,
  shareOrDownloadFile,
} from '../utils/telemetry';

export const RescueCardSvg: React.FC = () => (
  <svg
    viewBox="0 0 460 205"
    style={{
      width: '100%',
      height: 'auto',
      background: '#05080c',
      borderRadius: '14px',
      border: '1px solid var(--border-subtle)',
    }}
    aria-label="Škoda Fabia IV (PJ) Rettungskarte"
  >
    <rect x="50" y="38" width="340" height="130" rx="36" fill="#101820" stroke="#5d7386" strokeWidth="2.4" />
    <rect x="130" y="50" width="195" height="106" rx="18" fill="#090e13" stroke="#2d3e4d" strokeWidth="1.6" />
    <rect x="148" y="40" width="90" height="8" rx="3" fill="#2ea8ff" />
    <rect x="148" y="158" width="90" height="8" rx="3" fill="#2ea8ff" />
    <rect x="216" y="42" width="12" height="122" rx="3" fill="#2ea8ff" opacity="0.45" />
    <rect x="74" y="58" width="28" height="22" rx="4" fill="#f59e0b" />
    <text x="88" y="73" textAnchor="middle" fill="#000" fontSize="9.5" fontWeight="800">12V</text>
    <rect x="284" y="106" width="56" height="40" rx="7" fill="rgba(244, 63, 94, 0.85)" stroke="#fda4af" strokeWidth="1.4" />
    <text x="312" y="130" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="800">50L TANK</text>
    <text x="62" y="24" fill="#f59e0b" fontSize="10.5" fontWeight="700">■ 12V-Batterie</text>
    <text x="195" y="24" fill="#2ea8ff" fontSize="10.5" fontWeight="700">■ Hochfeste Säule</text>
    <text x="330" y="24" fill="#f43f5e" fontSize="10.5" fontWeight="700">■ 50L Tank</text>
    <text x="220" y="191" textAnchor="middle" fill="#8ca0b0" fontSize="10">
      Škoda Fabia IV (Typ PJ · 2023) · 5-Türer · Verbrenner (kein HV-Akku)
    </text>
  </svg>
);

interface VehicleServiceViewProps {
  db: AppDatabase;
  vehicle: VehicleProfile;
  maintenance: MaintenanceItem[];
  tires: TireSet[];
  parking: ParkingSpot | null;
  currentCoords: { lat: number; lng: number } | null;
  onUpdateVehicle: (patch: Partial<VehicleProfile>) => void;
  onMarkMaintenanceDone: (id: string) => void;
  onSwapTireSet: (idToMount: string) => void;
  onUpdateWheel: (
    tireId: string,
    wheelKey: 'vl' | 'vr' | 'hl' | 'hr',
    treadMm: number,
    pressureBar: number
  ) => void;
  onUpdateParking: (patch: Partial<ParkingSpot>) => void;
  onSaveCurrentGpsParking: () => void;
  onTriggerCrashSimulation: () => void;
  onImportDatabase: (imported: AppDatabase) => void;
  onResetCleanDatabase: () => void;
  onRestoreDemoDatabase: () => void;
}

type FabiaSubTab = 'overview' | 'service' | 'system';

export const VehicleServiceView: React.FC<VehicleServiceViewProps> = ({
  db,
  vehicle,
  maintenance,
  tires,
  parking,
  currentCoords,
  onUpdateVehicle,
  onMarkMaintenanceDone,
  onSwapTireSet,
  onUpdateWheel,
  onUpdateParking,
  onSaveCurrentGpsParking,
  onTriggerCrashSimulation,
  onImportDatabase,
  onResetCleanDatabase,
  onRestoreDemoDatabase,
}) => {
  const [subTab, setSubTab] = useState<FabiaSubTab>('overview');
  const [loadedMode, setLoadedMode] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const mountedTire = tires.find((t) => t.isMounted) ?? tires[0];

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateParking({ photoDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const addParkingTimerMinutes = (minutes: number) => {
    const target = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    onUpdateParking({ ticketExpiresAtIso: target });
    setNowMs(Date.now());
  };

  const remainingTicketMin = parking?.ticketExpiresAtIso
    ? Math.round((new Date(parking.ticketExpiresAtIso).getTime() - nowMs) / 60000)
    : null;

  const handleExportJsonBackup = () => {
    const json = JSON.stringify(db, null, 2);
    const filename = `telematik-backup-${new Date().toISOString().slice(0, 10)}.json`;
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
      {/* Clean 3-Section Switcher so nothing ever feels crowded */}
      <div className="segment-bar" role="tablist">
        <button
          id="subtab-overview"
          type="button"
          className={`segment-item ${subTab === 'overview' ? 'active' : ''}`}
          onClick={() => setSubTab('overview')}
        >
          Mein Fabia
        </button>
        <button
          id="subtab-service"
          type="button"
          className={`segment-item ${subTab === 'service' ? 'active' : ''}`}
          onClick={() => setSubTab('service')}
        >
          Service & Reifen
        </button>
        <button
          id="subtab-system"
          type="button"
          className={`segment-item ${subTab === 'system' ? 'active' : ''}`}
          onClick={() => setSubTab('system')}
        >
          System & SOS
        </button>
      </div>

      {/* SECTION 1: OVERVIEW (HERO + PARKING FINDER) */}
      {subTab === 'overview' && (
        <>
          <section className="vehicle-hero">
            <img src={fabiaHeroImg} alt="Škoda Fabia IV (2023)" />
            <div className="vehicle-hero-body">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 740, fontSize: '1.02rem' }}>{vehicle.modelName}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {vehicle.buildYear} · {vehicle.engineVariant}
                </div>
              </div>
              <span className="chip chip-emerald tabular">
                {Math.round(vehicle.odometerKm).toLocaleString('de-DE')} km
              </span>
            </div>
          </section>

          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Parkplatz-Merker</h2>
                <p className="card-sub">Speichert automatisch bei Fahrtende</p>
              </div>
              <button
                id="btn-refresh-parking"
                type="button"
                className="btn btn-sm btn-primary"
                onClick={onSaveCurrentGpsParking}
              >
                <MapPin size={14} />
                Merken
              </button>
            </div>

            {!parking ? (
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: 0 }}>
                Noch kein Parkplatz gespeichert.
              </p>
            ) : (
              <>
                <div className="stat-tile">
                  <span className="eyebrow">
                    Geparkt am{' '}
                    {new Date(parking.savedAtIso).toLocaleString('de-DE', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                  <div style={{ fontWeight: 680, fontSize: '0.92rem', marginTop: '3px' }}>
                    {parking.addressHint}
                  </div>
                  <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--emerald-bright)', marginTop: '2px' }}>
                    {parking.lat.toFixed(5)}, {parking.lng.toFixed(5)}
                  </div>

                  {currentCoords && (
                    <div
                      style={{
                        marginTop: '10px',
                        paddingTop: '10px',
                        borderTop: '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      {(() => {
                        const dKm = haversineKm(
                          currentCoords.lat,
                          currentCoords.lng,
                          parking.lat,
                          parking.lng
                        );
                        const brg = computeBearingDeg(
                          currentCoords.lat,
                          currentCoords.lng,
                          parking.lat,
                          parking.lng
                        );
                        return (
                          <span style={{ fontSize: '0.8rem', fontWeight: 650, color: 'var(--sky)' }}>
                            {dKm < 1 ? `${Math.round(dKm * 1000)} m` : `${formatDeNumber(dKm, 2)} km`} (
                            {formatCompassDirection(brg)})
                          </span>
                        );
                      })()}
                      <a
                        href={`geo:${parking.lat},${parking.lng}?q=${parking.lat},${parking.lng}(Mein%20Skoda%20Fabia)`}
                        className="btn btn-sm"
                        style={{ textDecoration: 'none' }}
                      >
                        <Navigation size={13} />
                        Zum Auto
                      </a>
                    </div>
                  )}
                </div>

                <input
                  className="input"
                  type="text"
                  placeholder="Parkhaus-Ebene / Säule (z. B. P2 · Platz 47)"
                  value={parking.levelOrSpotNote}
                  onChange={(e) => onUpdateParking({ levelOrSpotNote: e.target.value })}
                />

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '7px' }}>
                  <Clock size={15} color="var(--amber)" />
                  {[30, 60, 120].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="seg-btn"
                      onClick={() => addParkingTimerMinutes(m)}
                    >
                      +{m}m
                    </button>
                  ))}
                  {remainingTicketMin !== null && (
                    <span className={`chip ${remainingTicketMin <= 10 ? 'chip-crimson' : 'chip-amber'}`}>
                      {remainingTicketMin > 0 ? `Noch ${remainingTicketMin} Min` : 'Abgelaufen!'}
                    </span>
                  )}
                </div>

                {parking.photoDataUrl && (
                  <img
                    src={parking.photoDataUrl}
                    alt="Parkplatz"
                    style={{ width: '100%', maxHeight: '160px', objectFit: 'cover', borderRadius: '12px' }}
                  />
                )}

                <label htmlFor="parking-photo-input" className="btn btn-sm" style={{ cursor: 'pointer' }}>
                  <Camera size={15} />
                  Stellplatz-Foto aufnehmen
                  <input
                    id="parking-photo-input"
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={handlePhotoUpload}
                  />
                </label>
              </>
            )}
          </section>
        </>
      )}

      {/* SECTION 2: MAINTENANCE & TIRES */}
      {subTab === 'service' && (
        <>
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Wartung & HU/TÜV</h2>
                <p className="card-sub">Fälligkeit nach km & Datum</p>
              </div>
            </div>

            <div className="list-stack">
              {maintenance.map((item) => {
                const remKm = Math.round(item.dueOdometerKm - vehicle.odometerKm);
                const remDays = Math.round(
                  (new Date(item.dueDateIso).getTime() - nowMs) / (1000 * 60 * 60 * 24)
                );
                const urgent = remKm <= 2000 || remDays <= 45;
                return (
                  <div key={item.id} className="list-row">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 670, fontSize: '0.88rem' }}>{item.title}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }} className="tabular">
                        <span style={{ color: urgent ? 'var(--amber)' : 'var(--emerald-bright)' }}>
                          {remKm > 0 ? `in ${remKm.toLocaleString('de-DE')} km` : 'km fällig'} ·{' '}
                          {remDays > 0 ? `${remDays} Tage` : 'fällig'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onMarkMaintenanceDone(item.id)}
                    >
                      <Check size={14} />
                      Erledigt
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Reifen-Manager</h2>
                <p className="card-sub">
                  {mountedTire.brandModel} · {Math.round(mountedTire.accumulatedKm).toLocaleString('de-DE')} km
                </p>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                {tires.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`seg-btn ${t.isMounted ? 'active' : ''}`}
                    onClick={() => {
                      if (!t.isMounted) onSwapTireSet(t.id);
                    }}
                  >
                    <RefreshCw size={11} style={{ marginRight: '4px' }} />
                    {t.season}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="stat-tile"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}
            >
              <div style={{ fontSize: '0.82rem' }} className="tabular">
                Soll: <strong>VA {formatDeNumber(loadedMode ? mountedTire.targetFrontBarLoaded : mountedTire.targetFrontBarNormal, 1)} bar</strong> ·{' '}
                <strong>HA {formatDeNumber(loadedMode ? mountedTire.targetRearBarLoaded : mountedTire.targetRearBarNormal, 1)} bar</strong>
              </div>
              <button
                type="button"
                className="seg-btn active"
                onClick={() => setLoadedMode((m) => !m)}
              >
                {loadedMode ? 'Beladen' : 'Normal'}
              </button>
            </div>

            <div className="form-2col">
              {(
                [
                  { key: 'vl', label: 'Vorne Links' },
                  { key: 'vr', label: 'Vorne Rechts' },
                  { key: 'hl', label: 'Hinten Links' },
                  { key: 'hr', label: 'Hinten Rechts' },
                ] as const
              ).map(({ key, label }) => {
                const w = mountedTire.wheels[key];
                return (
                  <div key={key} className="stat-tile">
                    <span className="eyebrow">{label}</span>
                    <div className="form-2col" style={{ gap: '6px', marginTop: '6px' }}>
                      <label style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        mm
                        <input
                          className="input tabular"
                          style={{ minHeight: '34px', padding: '4px 8px' }}
                          type="number"
                          step="0.1"
                          value={w.treadMm}
                          onChange={(e) =>
                            onUpdateWheel(
                              mountedTire.id,
                              key,
                              parseFloat(e.target.value) || w.treadMm,
                              w.pressureBar
                            )
                          }
                        />
                      </label>
                      <label style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        bar
                        <input
                          className="input tabular"
                          style={{ minHeight: '34px', padding: '4px 8px' }}
                          type="number"
                          step="0.1"
                          value={w.pressureBar}
                          onChange={(e) =>
                            onUpdateWheel(
                              mountedTire.id,
                              key,
                              w.treadMm,
                              parseFloat(e.target.value) || w.pressureBar
                            )
                          }
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* SECTION 3: SYSTEM, SAMSUNG ROUTINES, VEHICLE SPECS, CRASH-WATCH & BACKUP */}
      {subTab === 'system' && (
        <>
          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Automatik & Android Auto (Kabel)</h2>
                <p className="card-sub">Samsung Modi & Routinen ohne Bluetooth</p>
              </div>
              <span className="chip mono">v{__APP_VERSION__}</span>
            </div>

            <div className="list-stack">
              <div className="list-row">
                <div>
                  <div style={{ fontWeight: 660, fontSize: '0.86rem' }}>Auto-Start ab 12 km/h</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    Startet den G-Punkt automatisch beim Losfahren
                  </div>
                </div>
                <button
                  type="button"
                  className={`seg-btn ${vehicle.autoRecordAbove12Kmh !== false ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateVehicle({
                      autoRecordAbove12Kmh: vehicle.autoRecordAbove12Kmh === false,
                    })
                  }
                >
                  {vehicle.autoRecordAbove12Kmh !== false ? 'An' : 'Aus'}
                </button>
              </div>

              <div className="list-row">
                <div>
                  <div style={{ fontWeight: 660, fontSize: '0.86rem' }}>Sofort beim App-Start fahren</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    Ideal für Samsung Routine: Wenn Android Auto → Öffne Telematik
                  </div>
                </div>
                <button
                  type="button"
                  className={`seg-btn ${vehicle.autoStartOnAppLaunch ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateVehicle({ autoStartOnAppLaunch: !vehicle.autoStartOnAppLaunch })
                  }
                >
                  {vehicle.autoStartOnAppLaunch ? 'An' : 'Aus'}
                </button>
              </div>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="cfg-autostop">Auto-Stopp Stillstand (Sek.)</label>
                <input
                  id="cfg-autostop"
                  className="input tabular"
                  type="number"
                  min="15"
                  max="900"
                  step="15"
                  value={vehicle.autoStopSeconds}
                  onChange={(e) =>
                    onUpdateVehicle({
                      autoStopSeconds: Math.max(15, parseInt(e.target.value, 10) || 180),
                    })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="veh-odo">Tachostand (km)</label>
                <input
                  id="veh-odo"
                  className="input tabular"
                  type="number"
                  value={Math.round(vehicle.odometerKm)}
                  onChange={(e) =>
                    onUpdateVehicle({
                      odometerKm: parseFloat(e.target.value) || vehicle.odometerKm,
                    })
                  }
                />
              </div>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="veh-engine">Motorisierung</label>
                <select
                  id="veh-engine"
                  className="input"
                  value={vehicle.engineVariant}
                  onChange={(e) =>
                    onUpdateVehicle({
                      engineVariant: e.target.value as VehicleProfile['engineVariant'],
                    })
                  }
                >
                  <option value="1.0 MPI (59 kW / 80 PS)">1.0 MPI (80 PS)</option>
                  <option value="1.0 TSI (70 kW / 95 PS)">1.0 TSI (95 PS)</option>
                  <option value="1.0 TSI (81 kW / 110 PS)">1.0 TSI (110 PS)</option>
                  <option value="1.0 TSI DSG (81 kW / 110 PS)">1.0 TSI DSG (110 PS)</option>
                  <option value="1.5 TSI DSG (110 kW / 150 PS)">1.5 TSI DSG (150 PS)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="veh-plate">Kennzeichen</label>
                <input
                  id="veh-plate"
                  className="input"
                  type="text"
                  value={vehicle.licensePlate}
                  onChange={(e) => onUpdateVehicle({ licensePlate: e.target.value })}
                />
              </div>
            </div>
          </section>

          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Crash-Watch & Rettungskarte</h2>
                <p className="card-sub">Offline verfügbar · Auslöser ab {vehicle.crashThresholdG} g</p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={onTriggerCrashSimulation}
              >
                <ShieldAlert size={14} />
                SOS Test
              </button>
            </div>

            <RescueCardSvg />

            <div className="form-2col">
              <div className="field">
                <label htmlFor="cfg-emerg">Notfallkontakt</label>
                <input
                  id="cfg-emerg"
                  className="input"
                  type="tel"
                  value={vehicle.emergencyContactPhone}
                  onChange={(e) => onUpdateVehicle({ emergencyContactPhone: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="cfg-roadside">Pannenhilfe</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    id="cfg-roadside"
                    className="input"
                    type="tel"
                    value={vehicle.roadsidePhone}
                    onChange={(e) => onUpdateVehicle({ roadsidePhone: e.target.value })}
                  />
                  <a href={`tel:${vehicle.roadsidePhone}`} className="btn btn-sm" style={{ textDecoration: 'none' }}>
                    <PhoneCall size={14} />
                  </a>
                </div>
              </div>
            </div>
          </section>

          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Offline-Backup & Daten</h2>
                <p className="card-sub">100 % lokal auf deinem S24 Ultra</p>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <button type="button" className="btn btn-sm" onClick={handleExportJsonBackup}>
                <Download size={14} />
                Backup teilen
              </button>
              <label htmlFor="backup-import" className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} />
                Wiederherstellen
                <input
                  id="backup-import"
                  type="file"
                  accept="application/json"
                  style={{ display: 'none' }}
                  onChange={handleImportJsonFile}
                />
              </label>
              {db.isDemoData ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: 'var(--amber)' }}
                  onClick={onResetCleanDatabase}
                >
                  <RotateCcw size={14} />
                  Beispieldaten leeren
                </button>
              ) : (
                <button type="button" className="btn btn-sm" onClick={onRestoreDemoDatabase}>
                  <RotateCcw size={14} />
                  Beispieldaten laden
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
