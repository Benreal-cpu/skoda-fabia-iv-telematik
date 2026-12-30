import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Download,
  Globe,
  MapPin,
  Navigation,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppDatabase,
  CarBodyTemplate,
  FuelGrade,
  MaintenanceItem,
  ParkingSpot,
  TireSet,
  TripRecord,
  VehicleCatalog,
  VehiclePreset,
  VehicleProfile,
  WheelFinish,
} from '../types';
import {
  BODY_TEMPLATES,
  GRADIENT_PRESETS,
  PAINT_PRESETS,
  refreshVehicleCatalogOnline,
} from '../data/initialData';
import {
  fetchVehicleDetailsOnline,
  searchVehiclesOnline,
} from '../utils/vehicleApi';
import type { OnlineVehicleHit } from '../utils/vehicleApi';
import {
  computeBearingDeg,
  formatCompassDirection,
  formatDeNumber,
  haversineKm,
  openNativeAppSettings,
  openNativeBatterySettings,
  readSystemHealth,
  shareOrDownloadFile,
  speakNativeOrWeb,
} from '../utils/telemetry';
import { computeTireSeasonStats } from '../utils/exports';
import { CarModel3D } from './CarModel3D';

export const RescueCardSvg: React.FC<{ vehicle?: VehicleProfile }> = ({ vehicle }) => {
  const title = vehicle
    ? `${vehicle.make} ${vehicle.modelName} (${vehicle.buildYear})`
    : 'Fahrzeug-Rettungskarte';
  const tankLabel = vehicle ? `${Math.round(vehicle.tankCapacityLiters)}L TANK` : 'TANK';
  const fuelNote =
    vehicle?.fuelType === 'Elektro'
      ? 'Elektrofahrzeug (HV-Anlage)'
      : `${vehicle?.fuelType ?? 'Kraftstoff'} · Verbrenner`;

  return (
    <svg
      viewBox="0 0 460 205"
      style={{
        width: '100%',
        height: 'auto',
        background: '#0b0d11',
        borderRadius: '14px',
        border: '1px solid var(--border)',
      }}
      aria-label={`${title} Rettungskarte`}
    >
      <rect
        x="50"
        y="38"
        width="340"
        height="130"
        rx="36"
        fill="#141820"
        stroke="#4b5563"
        strokeWidth="2.2"
      />
      <rect
        x="130"
        y="50"
        width="195"
        height="106"
        rx="18"
        fill="#0d1015"
        stroke="#2c3340"
        strokeWidth="1.5"
      />
      <rect x="148" y="40" width="90" height="8" rx="3" fill="#38bdf8" />
      <rect x="148" y="158" width="90" height="8" rx="3" fill="#38bdf8" />
      <rect x="216" y="42" width="12" height="122" rx="3" fill="#38bdf8" opacity="0.4" />
      <rect x="74" y="58" width="28" height="22" rx="4" fill="#f59e0b" />
      <text x="88" y="73" textAnchor="middle" fill="#000" fontSize="9.5" fontWeight="800">
        12V
      </text>
      <rect
        x="280"
        y="106"
        width="64"
        height="40"
        rx="7"
        fill="rgba(239, 68, 68, 0.86)"
        stroke="#fca5a5"
        strokeWidth="1.4"
      />
      <text x="312" y="130" textAnchor="middle" fill="#fff" fontSize="10.5" fontWeight="800">
        {tankLabel}
      </text>
      <text x="58" y="24" fill="#f59e0b" fontSize="10.5" fontWeight="700">
        ■ 12V-Batterie
      </text>
      <text x="192" y="24" fill="#38bdf8" fontSize="10.5" fontWeight="700">
        ■ Hochfeste Säule
      </text>
      <text x="330" y="24" fill="#ef4444" fontSize="10.5" fontWeight="700">
        ■ {tankLabel}
      </text>
      <text x="230" y="191" textAnchor="middle" fill="#9ca3af" fontSize="10">
        {title} · {fuelNote}
      </text>
    </svg>
  );
};

interface VehicleServiceViewProps {
  db: AppDatabase;
  catalog: VehicleCatalog;
  onCatalogUpdate: (catalog: VehicleCatalog) => void;
  vehicle: VehicleProfile;
  maintenance: MaintenanceItem[];
  tires: TireSet[];
  trips: TripRecord[];
  parking: ParkingSpot | null;
  currentCoords: { lat: number; lng: number } | null;
  mountTiltDeg: number;
  isMountForwardCalibrated: boolean;
  onCalibrateMount: () => void;
  onUpdateVehicle: (patch: Partial<VehicleProfile>) => void;
  onApplyPreset: (preset: VehiclePreset) => void;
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
  onResetAllData: () => void;
}

type VehicleSubTab = 'overview' | 'service' | 'settings';

const WHEEL_FINISHES: Array<{ id: WheelFinish; label: string }> = [
  { id: 'silver', label: 'Silber' },
  { id: 'anthracite', label: 'Anthrazit' },
  { id: 'black', label: 'Schwarz' },
];

const FUEL_TYPES: FuelGrade[] = [
  'Super E10',
  'Super E5',
  'Super Plus 98',
  'Diesel',
  'Elektro',
];

export const VehicleServiceView: React.FC<VehicleServiceViewProps> = ({
  db,
  catalog,
  onCatalogUpdate,
  vehicle,
  maintenance,
  tires,
  trips,
  parking,
  currentCoords,
  mountTiltDeg,
  isMountForwardCalibrated,
  onCalibrateMount,
  onUpdateVehicle,
  onApplyPreset,
  onMarkMaintenanceDone,
  onSwapTireSet,
  onUpdateWheel,
  onUpdateParking,
  onSaveCurrentGpsParking,
  onTriggerCrashSimulation,
  onImportDatabase,
  onResetAllData,
}) => {
  const [subTab, setSubTab] = useState<VehicleSubTab>('overview');
  const [loadedMode, setLoadedMode] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const tireSeasonStats = useMemo(() => computeTireSeasonStats(trips), [trips]);
  const [systemHealth, setSystemHealth] = useState(() => readSystemHealth());
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [isRefreshingCatalog, setIsRefreshingCatalog] = useState(false);
  const [catalogMsg, setCatalogMsg] = useState<string | null>(null);
  const [catalogMode, setCatalogMode] = useState<'online' | 'local'>('online');
  const [onlineHits, setOnlineHits] = useState<OnlineVehicleHit[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleOnlineSearch = async () => {
    if (catalogQuery.trim().length < 2) return;
    setIsSearchingOnline(true);
    setCatalogMsg(null);
    try {
      const hits = await searchVehiclesOnline(catalogQuery);
      setOnlineHits(hits);
      if (hits.length === 0) setCatalogMsg('Keine Online-Treffer – probiere Offline-Tabelle.');
    } catch {
      setCatalogMsg('Offline oder nicht erreichbar.');
    }
    setIsSearchingOnline(false);
  };

  const handleLoadOnlineHit = async (hit: OnlineVehicleHit) => {
    setIsSearchingOnline(true);
    setCatalogMsg(`Lade ${hit.pageTitle}…`);
    try {
      const detail = await fetchVehicleDetailsOnline(hit.pageTitle);
      onApplyPreset(detail.preset);
      setCatalogModalOpen(false);
    } catch {
      setCatalogMsg('Modellseite konnte nicht geladen werden.');
    }
    setIsSearchingOnline(false);
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const mountedTire = tires.find((t) => t.isMounted) ?? tires[0];

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    if (!q) return catalog.vehicles;
    return catalog.vehicles.filter((v) =>
      `${v.make} ${v.model} ${v.engine} ${v.generation}`.toLowerCase().includes(q)
    );
  }, [catalog.vehicles, catalogQuery]);

  const handleRefreshCatalog = async () => {
    setIsRefreshingCatalog(true);
    setCatalogMsg(null);
    const res = await refreshVehicleCatalogOnline();
    onCatalogUpdate(res.catalog);
    setCatalogMsg(res.message);
    setIsRefreshingCatalog(false);
  };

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
      {/* Clean 3-Section Switcher */}
      <div className="segment-bar" role="tablist">
        <button
          id="subtab-overview"
          type="button"
          className={`segment-item ${subTab === 'overview' ? 'active' : ''}`}
          onClick={() => setSubTab('overview')}
        >
          Mein Auto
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
          id="subtab-settings"
          type="button"
          className={`segment-item ${subTab === 'settings' ? 'active' : ''}`}
          onClick={() => setSubTab('settings')}
        >
          Einstellungen
        </button>
      </div>

      {/* ================================================================ */}
      {/* TAB 1: MEIN AUTO (3D MODEL, CUSTOMIZER, CATALOG & PARKING)       */}
      {/* ================================================================ */}
      {subTab === 'overview' && (
        <>
          <section className="card form-stack" style={{ padding: '16px' }}>
            <CarModel3D
              template={vehicle.bodyTemplate}
              paintColorHex={vehicle.paintColorHex}
              paintGradientHex={vehicle.paintGradientHex}
              wheelFinish={vehicle.wheelFinish}
              dimensionsMm={vehicle.dimensionsMm}
              height={255}
            />

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 720, fontSize: '1.05rem' }}>
                  {vehicle.make} {vehicle.modelName}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-2)' }}>
                  {vehicle.buildYear} · {vehicle.engineVariant || vehicle.fuelType}
                </div>
                {vehicle.dimensionsMm?.lengthMm && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-3)' }} className="tabular">
                    {vehicle.dimensionsMm.lengthMm} × {vehicle.dimensionsMm.widthMm ?? '—'} ×{' '}
                    {vehicle.dimensionsMm.heightMm ?? '—'} mm
                    {vehicle.dataSourceLabel ? ` · ${vehicle.dataSourceLabel}` : ''}
                  </div>
                )}
              </div>
              <span className="chip chip-ok tabular">
                {Math.round(vehicle.odometerKm).toLocaleString('de-DE')} km
              </span>
            </div>

            <div className="field">
              <label>Karosserie</label>
              <div className="pill-scroll">
                {BODY_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`pill-btn ${vehicle.bodyTemplate === t.id ? 'active' : ''}`}
                    onClick={() =>
                      onUpdateVehicle({ bodyTemplate: t.id as CarBodyTemplate })
                    }
                  >
                    {t.label.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Farbverlauf-Presets</label>
              <div className="pill-scroll">
                {GRADIENT_PRESETS.map((gp) => (
                  <button
                    key={gp.name}
                    type="button"
                    className="pill-btn"
                    style={{
                      background: `linear-gradient(135deg, ${gp.primary} 0%, ${gp.secondary} 100%)`,
                      color: '#fff',
                      borderColor:
                        vehicle.paintColorHex === gp.primary &&
                        vehicle.paintGradientHex === gp.secondary
                          ? '#fff'
                          : 'transparent',
                    }}
                    onClick={() =>
                      onUpdateVehicle({
                        paintColorHex: gp.primary,
                        paintGradientHex: gp.secondary,
                      })
                    }
                  >
                    {gp.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Lack &amp; Verlauf-Akzent</label>
              <div className="swatch-row">
                {PAINT_PRESETS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.name}
                    aria-label={c.name}
                    className={`swatch-dot ${
                      vehicle.paintColorHex.toLowerCase() === c.hex.toLowerCase() ? 'active' : ''
                    }`}
                    style={{ background: `linear-gradient(135deg, ${c.hex} 0%, ${c.grad} 100%)` }}
                    onClick={() =>
                      onUpdateVehicle({ paintColorHex: c.hex, paintGradientHex: c.grad })
                    }
                  />
                ))}
                <input
                  type="color"
                  aria-label="Grundfarbe wählen"
                  value={vehicle.paintColorHex}
                  onChange={(e) => onUpdateVehicle({ paintColorHex: e.target.value })}
                  style={{
                    width: '28px',
                    height: '28px',
                    padding: 0,
                    border: '1px solid var(--border-strong)',
                    borderRadius: '50%',
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                />
                <input
                  type="color"
                  aria-label="Verlaufsfarbe wählen"
                  value={vehicle.paintGradientHex}
                  onChange={(e) => onUpdateVehicle({ paintGradientHex: e.target.value })}
                  style={{
                    width: '28px',
                    height: '28px',
                    padding: 0,
                    border: '1px solid var(--border-strong)',
                    borderRadius: '50%',
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                />
              </div>
            </div>

            <div className="field">
              <label>Felgen</label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {WHEEL_FINISHES.map((wf) => (
                  <button
                    key={wf.id}
                    type="button"
                    className={`pill-btn ${vehicle.wheelFinish === wf.id ? 'active' : ''}`}
                    onClick={() => onUpdateVehicle({ wheelFinish: wf.id })}
                  >
                    {wf.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '4px' }}>
              <button
                id="btn-change-vehicle"
                type="button"
                className="btn btn-sm"
                style={{ flex: 1 }}
                onClick={() => setCatalogModalOpen(true)}
              >
                <Search size={14} />
                Fahrzeug wählen
              </button>
              <button
                id="btn-refresh-catalog"
                type="button"
                className="btn btn-sm"
                disabled={isRefreshingCatalog}
                onClick={() => void handleRefreshCatalog()}
              >
                <RefreshCw size={14} className={isRefreshingCatalog ? 'spin' : undefined} />
                {isRefreshingCatalog ? 'Lädt…' : 'Katalog updaten'}
              </button>
            </div>
            {catalogMsg && (
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-2)' }}>
                {catalogMsg}
              </p>
            )}
          </section>

          {/* Parking Spot Finder */}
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
              <p style={{ fontSize: '0.84rem', color: 'var(--text-2)', margin: 0 }}>
                Noch kein Parkplatz gespeichert.
              </p>
            ) : (
              <>
                <div className="stat-box">
                  <span className="label">
                    Geparkt am{' '}
                    {new Date(parking.savedAtIso).toLocaleString('de-DE', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                  <div style={{ fontWeight: 660, fontSize: '0.92rem', marginTop: '4px' }}>
                    {parking.addressHint}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: '0.76rem', color: 'var(--accent-bright)', marginTop: '2px' }}
                  >
                    {parking.lat.toFixed(5)}, {parking.lng.toFixed(5)}
                  </div>

                  {currentCoords && (
                    <div
                      style={{
                        marginTop: '10px',
                        paddingTop: '10px',
                        borderTop: '1px solid var(--border)',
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
                          <span style={{ fontSize: '0.82rem', fontWeight: 640 }}>
                            {dKm < 1
                              ? `${Math.round(dKm * 1000)} m`
                              : `${formatDeNumber(dKm, 2)} km`}{' '}
                            · {formatCompassDirection(brg)}
                          </span>
                        );
                      })()}
                      <a
                        href={`geo:${parking.lat},${parking.lng}?q=${parking.lat},${parking.lng}(${encodeURIComponent(
                          `${vehicle.make} ${vehicle.modelName}`
                        )})`}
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

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                  <Clock size={15} color="var(--amber)" />
                  {[30, 60, 120].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="pill-btn"
                      onClick={() => addParkingTimerMinutes(m)}
                    >
                      +{m}m
                    </button>
                  ))}
                  {remainingTicketMin !== null && (
                    <span
                      className={`chip ${remainingTicketMin <= 10 ? 'chip-bad' : 'chip-warn'}`}
                    >
                      {remainingTicketMin > 0 ? `Noch ${remainingTicketMin} Min` : 'Abgelaufen!'}
                    </span>
                  )}
                </div>

                {parking.photoDataUrl && (
                  <img
                    src={parking.photoDataUrl}
                    alt="Parkplatz"
                    style={{
                      width: '100%',
                      maxHeight: '170px',
                      objectFit: 'cover',
                      borderRadius: '14px',
                    }}
                  />
                )}

                <label
                  htmlFor="parking-photo-input"
                  className="btn btn-sm"
                  style={{ cursor: 'pointer' }}
                >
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

      {/* ================================================================ */}
      {/* TAB 2: SERVICE & REIFEN                                          */}
      {/* ================================================================ */}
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
                      <div style={{ fontWeight: 660, fontSize: '0.9rem' }}>{item.title}</div>
                      {item.specNote && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-3)' }}>
                          {item.specNote}
                        </div>
                      )}
                      <div
                        className="tabular"
                        style={{
                          fontSize: '0.78rem',
                          marginTop: '3px',
                          color: urgent ? 'var(--amber)' : 'var(--accent-bright)',
                        }}
                      >
                        {remKm > 0 ? `in ${remKm.toLocaleString('de-DE')} km` : 'km fällig'} ·{' '}
                        {remDays > 0 ? `${remDays} Tage` : 'fällig'}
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

          {mountedTire && (
            <section className="card form-stack">
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 className="card-title">Reifen-Manager</h2>
                  <p className="card-sub">
                    {mountedTire.dimension} ·{' '}
                    {Math.round(mountedTire.accumulatedKm).toLocaleString('de-DE')} km
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {tires.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`pill-btn ${t.isMounted ? 'active' : ''}`}
                      onClick={() => {
                        if (!t.isMounted) onSwapTireSet(t.id);
                      }}
                    >
                      {t.season}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className="stat-box"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '0.84rem' }} className="tabular">
                  Soll:{' '}
                  <strong>
                    VA{' '}
                    {formatDeNumber(
                      loadedMode
                        ? mountedTire.targetFrontBarLoaded
                        : mountedTire.targetFrontBarNormal,
                      1
                    )}{' '}
                    bar
                  </strong>{' '}
                  ·{' '}
                  <strong>
                    HA{' '}
                    {formatDeNumber(
                      loadedMode
                        ? mountedTire.targetRearBarLoaded
                        : mountedTire.targetRearBarNormal,
                      1
                    )}{' '}
                    bar
                  </strong>
                </div>
                <button
                  type="button"
                  className={`pill-btn ${loadedMode ? 'active' : ''}`}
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
                    <div key={key} className="stat-box">
                      <span className="label">{label}</span>
                      <div className="form-2col" style={{ gap: '8px', marginTop: '8px' }}>
                        <div className="field" style={{ gap: '3px' }}>
                          <label>mm</label>
                          <input
                            className="input tabular"
                            style={{ minHeight: '38px', padding: '6px 9px' }}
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
                        </div>
                        <div className="field" style={{ gap: '3px' }}>
                          <label>bar</label>
                          <input
                            className="input tabular"
                            style={{ minHeight: '38px', padding: '6px 9px' }}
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
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Sommer- vs. Winterreifen-Vergleich */}
          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Reifen-Vergleich</h2>
                <p className="card-sub">
                  Jede neue Fahrt wird automatisch dem aktiven Reifensatz zugeordnet.
                </p>
              </div>
            </div>
            {tireSeasonStats.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-2)', margin: 0 }}>
                Noch keine zugeordneten Fahrten – starte deine erste Fahrt mit aktivem Sommer- oder
                Winterreifensatz.
              </p>
            ) : (
              <div className="stat-pair">
                {tireSeasonStats.map((st) => (
                  <div key={st.season} className="stat-box">
                    <span className="label">{st.season}reifen</span>
                    <div className="stat-box-val">
                      {st.avgL100 !== null ? `${formatDeNumber(st.avgL100, 1)} L/100` : '—'}
                    </div>
                    <div className="stat-box-sub tabular">
                      {st.tripCount} Fahrten · {formatDeNumber(st.totalKm, 1)} km
                    </div>
                    <div className="stat-box-sub tabular">
                      Ø Score {st.avgScore ?? '—'} · Max {formatDeNumber(st.maxCornerG, 2)} g
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* ================================================================ */}
      {/* TAB 3: EINSTELLUNGEN, FAHRZEUGDATEN, CRASH-WATCH & BACKUP        */}
      {/* ================================================================ */}
      {subTab === 'settings' && (
        <>
          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Fahren & Display</h2>
                <p className="card-sub">Steuerung für Galaxy S24 Ultra</p>
              </div>
              <span className="chip mono">v{__APP_VERSION__}</span>
            </div>

            <div className="list-stack">
              <div className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>
                    Bildschirm beim Fahren an lassen
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                    Display bleibt im AMOLED-G-Modus aktiv
                  </div>
                </div>
                <button
                  id="toggle-keep-screen-on"
                  type="button"
                  role="switch"
                  aria-checked={vehicle.keepScreenOnDuringDrive}
                  className={`switch ${vehicle.keepScreenOnDuringDrive ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateVehicle({
                      keepScreenOnDuringDrive: !vehicle.keepScreenOnDuringDrive,
                    })
                  }
                >
                  <span className="switch-knob" />
                </button>
              </div>

              <div className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>Auto-Start ab 12 km/h</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                    Öffnet den G-Nebel-Punkt automatisch beim Losfahren
                  </div>
                </div>
                <button
                  id="toggle-autostart-speed"
                  type="button"
                  role="switch"
                  aria-checked={vehicle.autoRecordAbove12Kmh}
                  className={`switch ${vehicle.autoRecordAbove12Kmh ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateVehicle({
                      autoRecordAbove12Kmh: !vehicle.autoRecordAbove12Kmh,
                    })
                  }
                >
                  <span className="switch-knob" />
                </button>
              </div>

              <div className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>
                    Sofort beim App-Start fahren
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                    Wartet automatisch auf echte Abfahrt (entfernt Stehen am Anfang)
                  </div>
                </div>
                <button
                  id="toggle-autostart-launch"
                  type="button"
                  role="switch"
                  aria-checked={vehicle.autoStartOnAppLaunch}
                  className={`switch ${vehicle.autoStartOnAppLaunch ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateVehicle({
                      autoStartOnAppLaunch: !vehicle.autoStartOnAppLaunch,
                    })
                  }
                >
                  <span className="switch-knob" />
                </button>
              </div>

              <div className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>
                    Parkplatz automatisch speichern
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                    Merkt sich beim Fahrtende den letzten GPS-Standort
                  </div>
                </div>
                <button
                  id="toggle-auto-park"
                  type="button"
                  role="switch"
                  aria-checked={vehicle.autoParkOnTripEnd}
                  className={`switch ${vehicle.autoParkOnTripEnd ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateVehicle({ autoParkOnTripEnd: !vehicle.autoParkOnTripEnd })
                  }
                >
                  <span className="switch-knob" />
                </button>
              </div>
            </div>
          </section>

          {/* Fahr- & Ampel-Assistentin (Text & Sprache komplett getrennt!) */}
          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Fahr- &amp; Ampel-Assistentin</h2>
                <p className="card-sub">
                  Text &amp; Sprache lassen sich unabhängig voneinander schalten.
                </p>
              </div>
            </div>
            <div className="list-stack">
              <div className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>
                    Assistentin aktiv (Ampeln &amp; Kurven)
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                    Dezenter Rand-Impuls am Nebel-Punkt vor gelernten Stellen
                  </div>
                </div>
                <button
                  id="toggle-assist-enabled"
                  type="button"
                  role="switch"
                  aria-checked={vehicle.assistEnabled}
                  className={`switch ${vehicle.assistEnabled ? 'on' : ''}`}
                  onClick={() => onUpdateVehicle({ assistEnabled: !vehicle.assistEnabled })}
                >
                  <span className="switch-knob" />
                </button>
              </div>

              <div className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>
                    Kurzer Text-Hinweis im Fahrmodus
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                    z. B. „Ampel · 180 m“ (unabhängig von Sprache)
                  </div>
                </div>
                <button
                  id="toggle-assist-text"
                  type="button"
                  role="switch"
                  aria-checked={vehicle.assistShowText}
                  className={`switch ${vehicle.assistShowText ? 'on' : ''}`}
                  onClick={() => onUpdateVehicle({ assistShowText: !vehicle.assistShowText })}
                >
                  <span className="switch-knob" />
                </button>
              </div>

              <div className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>Sprachansage (TTS)</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                    Kurze Ansage auf Deutsch (unabhängig vom Text)
                  </div>
                </div>
                <button
                  id="toggle-assist-voice"
                  type="button"
                  role="switch"
                  aria-checked={vehicle.assistSpeakVoice}
                  className={`switch ${vehicle.assistSpeakVoice ? 'on' : ''}`}
                  onClick={() => onUpdateVehicle({ assistSpeakVoice: !vehicle.assistSpeakVoice })}
                >
                  <span className="switch-knob" />
                </button>
              </div>

              <div className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>
                    Morgen-Meldung „Beste Abfahrt“
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                    Lokale Android-Benachrichtigung 15 Min vor bester Zeit
                  </div>
                </div>
                <button
                  id="toggle-morning-notify"
                  type="button"
                  role="switch"
                  aria-checked={vehicle.morningNotificationEnabled}
                  className={`switch ${vehicle.morningNotificationEnabled ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateVehicle({
                      morningNotificationEnabled: !vehicle.morningNotificationEnabled,
                    })
                  }
                >
                  <span className="switch-knob" />
                </button>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => speakNativeOrWeb('Ampel in 200 Metern.')}
            >
              Sprachansage testen
            </button>
          </section>

          {/* Auto-Kalibrierung, Samsung Modi & Routinen + Akku/GPS-Check */}
          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Halterung, Routinen &amp; Akku</h2>
                <p className="card-sub">Präzise Sensorik &amp; Hintergrund-Check</p>
              </div>
            </div>

            <div className="stat-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <div>
                <span className="label">Automatische Halterungs-Kalibrierung</span>
                <div style={{ fontWeight: 660, fontSize: '0.9rem', marginTop: '2px' }}>
                  {isMountForwardCalibrated
                    ? `Aktiv (${mountTiltDeg}° Neigung)`
                    : `Wartet auf erstes Anfahren (${mountTiltDeg}°)`}
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={onCalibrateMount}>
                Nullen
              </button>
            </div>

            <div
              style={{
                padding: '12px 14px',
                borderRadius: '14px',
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                fontSize: '0.8rem',
                color: 'var(--text-2)',
              }}
            >
              <strong style={{ color: 'var(--text)' }}>Samsung Modi &amp; Routinen:</strong>
              <br />
              Wähle unter <em>App öffnen</em> den neuen Eintrag{' '}
              <strong style={{ color: 'var(--accent-bright)' }}>Telematik · Fahrt starten</strong>{' '}
              (z. B. bei <em>Android Auto</em>). Die App startet direkt im AMOLED-Fahrmodus und
              schneidet unnötiges Stehen am Anfang automatisch ab.
            </div>

            <div className="list-stack">
              <div className="list-row">
                <div>
                  <div style={{ fontWeight: 640, fontSize: '0.88rem' }}>
                    Akku-Optimierung (One UI)
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
                    {systemHealth.isNativeAndroid
                      ? systemHealth.ignoringBatteryOpt
                        ? 'Nicht eingeschränkt – optimal für Hintergrund-GPS'
                        : 'Empfohlen: Auf „Nicht eingeschränkt“ stellen'
                      : 'Im Android-APK wird der Status live geprüft'}
                  </div>
                </div>
                <span
                  className={`chip ${
                    systemHealth.ignoringBatteryOpt === true
                      ? 'chip-ok'
                      : systemHealth.ignoringBatteryOpt === false
                        ? 'chip-warn'
                        : ''
                  }`}
                >
                  {systemHealth.ignoringBatteryOpt === true
                    ? 'OK'
                    : systemHealth.ignoringBatteryOpt === false
                      ? 'Prüfen'
                      : 'Web'}
                </span>
              </div>
              <div className="list-row">
                <div>
                  <div style={{ fontWeight: 640, fontSize: '0.88rem' }}>
                    Standortberechtigung (Genau)
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
                    {systemHealth.isNativeAndroid
                      ? systemHealth.hasFineLocation
                        ? 'Fein-GPS aktiv'
                        : 'Standort fehlt – bitte freigeben'
                      : 'Über Browser-Berechtigung verwaltet'}
                  </div>
                </div>
                <span
                  className={`chip ${
                    systemHealth.hasFineLocation === true
                      ? 'chip-ok'
                      : systemHealth.hasFineLocation === false
                        ? 'chip-bad'
                        : ''
                  }`}
                >
                  {systemHealth.hasFineLocation === true
                    ? 'OK'
                    : systemHealth.hasFineLocation === false
                      ? 'Fehlt'
                      : 'Web'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  openNativeBatterySettings();
                  window.setTimeout(() => setSystemHealth(readSystemHealth()), 600);
                }}
              >
                Akku-Einstellungen
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  openNativeAppSettings();
                  window.setTimeout(() => setSystemHealth(readSystemHealth()), 600);
                }}
              >
                App- &amp; GPS-Rechte
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSystemHealth(readSystemHealth())}
              >
                <RefreshCw size={13} />
                Neu prüfen
              </button>
            </div>
          </section>

          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">Schwellenwerte</h2>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="cfg-autostop">Auto-Stopp Stillstand (Sek.)</label>
                <input
                  id="cfg-autostop"
                  className="input tabular"
                  type="number"
                  min="30"
                  max="900"
                  step="15"
                  value={vehicle.autoStopSeconds}
                  onChange={(e) =>
                    onUpdateVehicle({
                      autoStopSeconds: Math.max(30, parseInt(e.target.value, 10) || 180),
                    })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="cfg-crash-g">Crash-Schwelle (g)</label>
                <input
                  id="cfg-crash-g"
                  className="input tabular"
                  type="number"
                  min="2.0"
                  max="8.0"
                  step="0.5"
                  value={vehicle.crashThresholdG}
                  onChange={(e) =>
                    onUpdateVehicle({
                      crashThresholdG: Math.max(2, parseFloat(e.target.value) || 3.5),
                    })
                  }
                />
              </div>
            </div>
          </section>

          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Fahrzeugdaten</h2>
                <p className="card-sub">Universal anpassbar für jedes Fahrzeug</p>
              </div>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="veh-make">Marke</label>
                <input
                  id="veh-make"
                  className="input"
                  type="text"
                  value={vehicle.make}
                  onChange={(e) => onUpdateVehicle({ make: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="veh-model">Modell</label>
                <input
                  id="veh-model"
                  className="input"
                  type="text"
                  value={vehicle.modelName}
                  onChange={(e) => onUpdateVehicle({ modelName: e.target.value })}
                />
              </div>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="veh-year">Baujahr</label>
                <input
                  id="veh-year"
                  className="input tabular"
                  type="number"
                  value={vehicle.buildYear}
                  onChange={(e) =>
                    onUpdateVehicle({
                      buildYear: parseInt(e.target.value, 10) || vehicle.buildYear,
                    })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="veh-tank">Tankvolumen (L)</label>
                <input
                  id="veh-tank"
                  className="input tabular"
                  type="number"
                  min="15"
                  max="150"
                  value={vehicle.tankCapacityLiters}
                  onChange={(e) => {
                    const cap = Math.max(15, parseFloat(e.target.value) || 50);
                    onUpdateVehicle({
                      tankCapacityLiters: cap,
                      reserveLiters: Math.max(4, Math.round(cap * 0.14)),
                    });
                  }}
                />
              </div>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="veh-fueltype">Kraftstoff</label>
                <select
                  id="veh-fueltype"
                  className="input"
                  value={vehicle.fuelType}
                  onChange={(e) => onUpdateVehicle({ fuelType: e.target.value as FuelGrade })}
                >
                  {FUEL_TYPES.map((ft) => (
                    <option key={ft} value={ft}>
                      {ft}
                    </option>
                  ))}
                </select>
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
                      odometerKm: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="veh-engine">Motorisierung</label>
              <input
                id="veh-engine"
                className="input"
                type="text"
                placeholder="z. B. 1.0 TSI (110 PS)"
                value={vehicle.engineVariant}
                onChange={(e) => onUpdateVehicle({ engineVariant: e.target.value })}
              />
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="veh-plate">Kennzeichen</label>
                <input
                  id="veh-plate"
                  className="input"
                  type="text"
                  placeholder="z. B. B AB 1234"
                  value={vehicle.licensePlate}
                  onChange={(e) => onUpdateVehicle({ licensePlate: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="veh-vin">FIN / VIN</label>
                <input
                  id="veh-vin"
                  className="input mono"
                  type="text"
                  placeholder="Optional"
                  value={vehicle.vin}
                  onChange={(e) => onUpdateVehicle({ vin: e.target.value })}
                />
              </div>
            </div>
          </section>

          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Crash-Watch & Rettungskarte</h2>
                <p className="card-sub">
                  Offline verfügbar · Auslöser ab {formatDeNumber(vehicle.crashThresholdG, 1)} g
                </p>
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

            <RescueCardSvg vehicle={vehicle} />

            <div className="form-2col">
              <div className="field">
                <label htmlFor="cfg-emerg-name">Notfallkontakt Name</label>
                <input
                  id="cfg-emerg-name"
                  className="input"
                  type="text"
                  placeholder="Name"
                  value={vehicle.emergencyContactName}
                  onChange={(e) => onUpdateVehicle({ emergencyContactName: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="cfg-emerg">Notfallkontakt Tel.</label>
                <input
                  id="cfg-emerg"
                  className="input"
                  type="tel"
                  placeholder="Telefonnummer"
                  value={vehicle.emergencyContactPhone}
                  onChange={(e) => onUpdateVehicle({ emergencyContactPhone: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="cfg-roadside">Pannenhilfe</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  id="cfg-roadside"
                  className="input"
                  type="tel"
                  placeholder="z. B. ADAC / Hersteller"
                  value={vehicle.roadsidePhone}
                  onChange={(e) => onUpdateVehicle({ roadsidePhone: e.target.value })}
                />
                {vehicle.roadsidePhone && (
                  <a
                    href={`tel:${vehicle.roadsidePhone}`}
                    className="btn btn-sm"
                    style={{ textDecoration: 'none', minHeight: '44px' }}
                  >
                    <PhoneCall size={15} />
                  </a>
                )}
              </div>
            </div>
          </section>

          <section className="card form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Offline-Backup & Daten</h2>
                <p className="card-sub">100 % lokal auf deinem Smartphone</p>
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
            </div>

            <div
              style={{
                paddingTop: '10px',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              {!confirmReset ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: '#fca5a5' }}
                  onClick={() => setConfirmReset(true)}
                >
                  <RotateCcw size={14} />
                  Alle Daten zurücksetzen / Neues Auto
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', width: '100%' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    style={{ flex: 1 }}
                    onClick={() => {
                      setConfirmReset(false);
                      onResetAllData();
                    }}
                  >
                    Wirklich alles löschen
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setConfirmReset(false)}
                  >
                    Abbrechen
                  </button>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* VEHICLE CATALOG MODAL */}
      {catalogModalOpen && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setCatalogModalOpen(false)}
        >
          <div className="modal-sheet form-stack" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Fahrzeug wechseln</h2>
                <p className="card-sub">
                  {catalog.vehicles.length} Modelle · Stand {catalog.updatedAt}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setCatalogModalOpen(false)}
                aria-label="Schließen"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className={`pill-btn ${catalogMode === 'online' ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setCatalogMode('online')}
              >
                Internet-Suche
              </button>
              <button
                type="button"
                className={`pill-btn ${catalogMode === 'local' ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setCatalogMode('local')}
              >
                Offline ({catalog.vehicles.length})
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                className="input"
                type="search"
                placeholder={
                  catalogMode === 'online'
                    ? 'z. B. Škoda Fabia IV, Audi A3 8Y…'
                    : 'Suchen (z. B. Fabia, Golf, BMW…)'
                }
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && catalogMode === 'online') void handleOnlineSearch();
                }}
              />
              {catalogMode === 'online' ? (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  style={{ minHeight: '44px', flexShrink: 0 }}
                  disabled={isSearchingOnline}
                  onClick={() => void handleOnlineSearch()}
                >
                  <Globe size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ minHeight: '44px', flexShrink: 0 }}
                  disabled={isRefreshingCatalog}
                  onClick={() => void handleRefreshCatalog()}
                >
                  <RefreshCw size={15} className={isRefreshingCatalog ? 'spin' : undefined} />
                </button>
              )}
            </div>

            {catalogMsg && (
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-2)' }}>
                {catalogMsg}
              </p>
            )}

            <div
              className="list-stack"
              style={{ maxHeight: '48vh', overflowY: 'auto', paddingRight: '4px' }}
            >
              {catalogMode === 'online'
                ? onlineHits.map((hit) => (
                    <button
                      key={hit.pageTitle}
                      type="button"
                      className="list-row list-row-tap"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        borderBottom: '1px solid var(--border)',
                        width: '100%',
                        textAlign: 'left',
                      }}
                      onClick={() => void handleLoadOnlineHit(hit)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        {hit.thumbnailUrl && (
                          <img
                            src={hit.thumbnailUrl}
                            alt=""
                            style={{
                              width: '48px',
                              height: '36px',
                              borderRadius: '7px',
                              objectFit: 'cover',
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 660, fontSize: '0.9rem' }}>{hit.pageTitle}</div>
                          <div
                            style={{
                              fontSize: '0.72rem',
                              color: 'var(--text-2)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {hit.snippet}
                          </div>
                        </div>
                      </div>
                      <span className="chip chip-ok">Laden</span>
                    </button>
                  ))
                : filteredCatalog.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="list-row list-row-tap"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        borderBottom: '1px solid var(--border)',
                        width: '100%',
                        textAlign: 'left',
                      }}
                      onClick={() => {
                        onApplyPreset(preset);
                        setCatalogModalOpen(false);
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 660, fontSize: '0.92rem' }}>
                          {preset.make} {preset.model}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
                          {preset.engine} · {preset.tankCapacityLiters} L Tank · {preset.years}
                        </div>
                      </div>
                      <span className="chip">{preset.fuelType}</span>
                    </button>
                  ))}
              {catalogMode === 'local' && filteredCatalog.length === 0 && (
                <div className="empty-state">
                  <p>Kein Modell gefunden – nutze die Internet-Suche oder Einstellungen.</p>
                </div>
              )}
              {catalogMode === 'online' && onlineHits.length === 0 && !isSearchingOnline && (
                <div className="empty-state" style={{ padding: '18px 8px' }}>
                  <p>Gib oben dein Modell ein (z. B. „Opel Corsa F“ oder „Skoda Fabia IV“).</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
