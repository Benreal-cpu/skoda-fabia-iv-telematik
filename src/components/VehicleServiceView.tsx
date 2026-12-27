import React, { useEffect, useState } from 'react';
import {
  Wrench,
  Check,
  Disc,
  MapPin,
  Camera,
  Clock,
  FileText,
  RefreshCw,
  Navigation,
} from 'lucide-react';
import fabiaHeroImg from '../assets/fabia-hero.jpg?inline';
import type {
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
} from '../utils/telemetry';

interface VehicleServiceViewProps {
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
}

export const VehicleServiceView: React.FC<VehicleServiceViewProps> = ({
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
}) => {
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

  const remainingTicketMin =
    parking?.ticketExpiresAtIso
      ? Math.round((new Date(parking.ticketExpiresAtIso).getTime() - nowMs) / 60000)
      : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Škoda Fabia IV Studio Hero & Quick Vehicle Specs */}
      <section className="vehicle-hero">
        <img
          src={fabiaHeroImg}
          alt="Škoda Fabia IV (2023) Studio-Ansicht"
        />
        <div className="vehicle-hero-caption">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <div>
              <span className="eyebrow">{vehicle.generationCode} · Baujahr {vehicle.buildYear}</span>
              <h2 className="panel-title" style={{ fontSize: '1.22rem', marginTop: '2px' }}>
                {vehicle.modelName} · {vehicle.engineVariant}
              </h2>
            </div>
            <span className="chip chip-emerald tabular" style={{ fontSize: '0.84rem' }}>
              {Math.round(vehicle.odometerKm).toLocaleString('de-DE')} km
            </span>
          </div>
        </div>
      </section>

      {/* Parking Spot Finder & Parkschein Countdown */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Parkplatz-Merker & Parkuhr</h3>
            <p className="panel-desc">
              Wird bei Fahrtende automatisch aktualisiert · Offline mit Stellplatz-Foto
            </p>
          </div>
          <button
            id="btn-refresh-parking"
            type="button"
            className="btn btn-sm btn-primary"
            onClick={onSaveCurrentGpsParking}
          >
            <MapPin size={15} />
            Position jetzt speichern
          </button>
        </div>

        {!parking ? (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Noch kein Parkplatz gespeichert. Tippe auf „Position jetzt speichern“.
          </p>
        ) : (
          <div className="two-col-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="metric-box">
                <span className="eyebrow">
                  Abgestellt am{' '}
                  {new Date(parking.savedAtIso).toLocaleString('de-DE', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </span>
                <div style={{ fontWeight: 680, fontSize: '0.92rem', marginTop: '2px' }}>
                  {parking.addressHint}
                </div>
                <div className="mono" style={{ fontSize: '0.77rem', color: 'var(--emerald-bright)' }}>
                  GPS: {parking.lat.toFixed(5)}, {parking.lng.toFixed(5)}
                </div>

                {currentCoords && (
                  <div
                    style={{
                      marginTop: '6px',
                      paddingTop: '6px',
                      borderTop: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    {(() => {
                      const distKm = haversineKm(
                        currentCoords.lat,
                        currentCoords.lng,
                        parking.lat,
                        parking.lng
                      );
                      const bearing = computeBearingDeg(
                        currentCoords.lat,
                        currentCoords.lng,
                        parking.lat,
                        parking.lng
                      );
                      const distText =
                        distKm < 1
                          ? `${Math.round(distKm * 1000)} m Luftlinie`
                          : `${formatDeNumber(distKm, 2)} km entfernt`;
                      return (
                        <span style={{ fontSize: '0.78rem', fontWeight: 670, color: 'var(--sky)' }}>
                          Fußweg: {distText} ({formatCompassDirection(bearing)})
                        </span>
                      );
                    })()}
                    <a
                      id="btn-navigate-parked-car"
                      href={`geo:${parking.lat},${parking.lng}?q=${parking.lat},${parking.lng}(Mein%20Skoda%20Fabia)`}
                      className="btn btn-sm"
                      style={{ textDecoration: 'none' }}
                    >
                      <Navigation size={13} />
                      Zu Fuß zum Auto
                    </a>
                  </div>
                )}
              </div>

              <div className="field">
                <label htmlFor="parking-note">Parkhaus-Ebene / Säule / Notiz</label>
                <input
                  id="parking-note"
                  className="input"
                  type="text"
                  placeholder="z. B. P2 Ebene 3, Platz 47..."
                  value={parking.levelOrSpotNote}
                  onChange={(e) => onUpdateParking({ levelOrSpotNote: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <Clock size={16} color="var(--amber)" />
                <span style={{ fontSize: '0.8rem', fontWeight: 620 }}>Parkschein:</span>
                {[30, 60, 120].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => addParkingTimerMinutes(m)}
                  >
                    +{m} Min
                  </button>
                ))}
                {remainingTicketMin !== null && (
                  <span
                    className={`chip ${remainingTicketMin <= 10 ? 'chip-crimson' : 'chip-amber'}`}
                  >
                    {remainingTicketMin > 0
                      ? `Noch ${remainingTicketMin} Min gültig`
                      : 'Parkzeit abgelaufen!'}
                  </span>
                )}
              </div>
            </div>

            <div
              style={{
                background: 'var(--bg-oled)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              {parking.photoDataUrl ? (
                <img
                  src={parking.photoDataUrl}
                  alt="Parkplatz-Foto"
                  style={{
                    width: '100%',
                    maxHeight: '150px',
                    objectFit: 'cover',
                    borderRadius: '8px',
                  }}
                />
              ) : (
                <div
                  style={{
                    height: '110px',
                    display: 'grid',
                    placeItems: 'center',
                    color: 'var(--text-muted)',
                    fontSize: '0.8rem',
                    textAlign: 'center',
                  }}
                >
                  Kein Stellplatz-Foto hinterlegt (z. B. Säulennummer im Parkhaus)
                </div>
              )}

              <label
                htmlFor="parking-photo-input"
                className="btn btn-sm"
                style={{ cursor: 'pointer', width: '100%' }}
              >
                <Camera size={15} />
                S24-Ultra-Kamera / Foto anhängen
                <input
                  id="parking-photo-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: 'none' }}
                  onChange={handlePhotoUpload}
                />
              </label>
            </div>
          </div>
        )}
      </section>

      {/* Maintenance & HU/TÜV Countdown */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Fabia IV Wartungs- & HU-Planer (Baujahr 2023)</h3>
            <p className="panel-desc">
              Überwacht Restkilometer und Fälligkeitsdatum gleichzeitig
            </p>
          </div>
          <Wrench size={18} color="var(--emerald)" />
        </div>

        <div className="list-stack">
          {maintenance.map((item) => {
            const remKm = Math.round(item.dueOdometerKm - vehicle.odometerKm);
            const remDays = Math.round(
              (new Date(item.dueDateIso).getTime() - nowMs) / (1000 * 60 * 60 * 24)
            );
            const urgent = remKm <= 2000 || remDays <= 45;

            return (
              <div
                key={item.id}
                className="list-row"
                style={{ flexWrap: 'wrap', alignItems: 'center' }}
              >
                <div style={{ flex: '1 1 260px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 680, fontSize: '0.9rem' }}>{item.title}</span>
                    <span className={`chip ${urgent ? 'chip-amber' : 'chip-emerald'}`}>
                      {remKm > 0 ? `in ${remKm.toLocaleString('de-DE')} km` : 'km fällig!'} ·{' '}
                      {remDays > 0 ? `${remDays} Tage` : 'Datum fällig!'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                    {item.specNote} · Ziel: {item.dueOdometerKm.toLocaleString('de-DE')} km oder{' '}
                    {new Date(item.dueDateIso).toLocaleDateString('de-DE')}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onMarkMaintenanceDone(item.id)}
                >
                  <Check size={14} />
                  Heute erledigt
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive 4-Wheel Tire Manager */}
      <section className="panel">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            marginBottom: '14px',
          }}
        >
          <div>
            <h3 className="panel-title">Reifen-Manager (Profiltiefe, Laufleistung & Soll-Druck)</h3>
            <p className="panel-desc">
              Zählt gefahrene Kilometer automatisch auf dem aktuell montierten Reifensatz
            </p>
          </div>

          <div className="segmented">
            {tires.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`seg-btn ${t.isMounted ? 'active' : ''}`}
                onClick={() => {
                  if (!t.isMounted) onSwapTireSet(t.id);
                }}
              >
                <RefreshCw size={12} style={{ marginRight: '5px' }} />
                {t.season} {t.isMounted ? '(Montiert)' : 'montieren'}
              </button>
            ))}
          </div>
        </div>

        {mountedTire && (
          <div className="two-col-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="metric-box">
                <span className="eyebrow">Aktuell montierter Radsatz ({mountedTire.season})</span>
                <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>
                  {mountedTire.brandModel}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Dimension: {mountedTire.dimension} · Laufleistung:{' '}
                  <strong className="tabular">
                    {Math.round(mountedTire.accumulatedKm).toLocaleString('de-DE')} km
                  </strong>
                </div>
              </div>

              <div className="metric-box">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '6px',
                  }}
                >
                  <span className="eyebrow">Fabia IV Luftdruck-Sollwerte</span>
                  <button
                    type="button"
                    className="seg-btn active"
                    onClick={() => setLoadedMode((m) => !m)}
                  >
                    {loadedMode ? 'Voll beladen (Urlaub)' : 'Teillast (1–2 Pers.)'}
                  </button>
                </div>
                <div style={{ fontSize: '0.85rem' }} className="tabular">
                  Vorderachse:{' '}
                  <strong>
                    {formatDeNumber(
                      loadedMode
                        ? mountedTire.targetFrontBarLoaded
                        : mountedTire.targetFrontBarNormal,
                      1
                    )}{' '}
                    bar
                  </strong>{' '}
                  · Hinterachse:{' '}
                  <strong>
                    {formatDeNumber(
                      loadedMode
                        ? mountedTire.targetRearBarLoaded
                        : mountedTire.targetRearBarNormal,
                      1
                    )}{' '}
                    bar
                  </strong>
                </div>
              </div>
            </div>

            {/* 4-Wheel Grid (VL / VR / HL / HR) */}
            <div className="metrics-row">
              {(
                [
                  { key: 'vl', label: 'Vorne Links (VL)' },
                  { key: 'vr', label: 'Vorne Rechts (VR)' },
                  { key: 'hl', label: 'Hinten Links (HL)' },
                  { key: 'hr', label: 'Hinten Rechts (HR)' },
                ] as const
              ).map(({ key, label }) => {
                const w = mountedTire.wheels[key];
                const minWarn = mountedTire.season === 'Winter' ? 4.0 : 3.0;
                return (
                  <div key={key} className="metric-box">
                    <span
                      className="eyebrow"
                      style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
                    >
                      <Disc
                        size={13}
                        color={w.treadMm <= minWarn ? 'var(--amber)' : 'var(--emerald)'}
                      />
                      {label}
                    </span>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                      <label style={{ fontSize: '0.72rem', flex: 1 }}>
                        Profil (mm)
                        <input
                          className="input tabular"
                          style={{ minHeight: '34px', padding: '4px 8px', width: '100%' }}
                          type="number"
                          step="0.1"
                          min="1.0"
                          max="10.0"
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
                      <label style={{ fontSize: '0.72rem', flex: 1 }}>
                        Druck (bar)
                        <input
                          className="input tabular"
                          style={{ minHeight: '34px', padding: '4px 8px', width: '100%' }}
                          type="number"
                          step="0.1"
                          min="1.0"
                          max="4.0"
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
          </div>
        )}
      </section>

      {/* Digital Glovebox (Handschuhfach-Mappe) */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Digitale Handschuhfach-Mappe (Offline)</h3>
            <p className="panel-desc">
              Alle Stammdaten deines 2023er Škoda Fabia IV jederzeit griffbereit
            </p>
          </div>
          <FileText size={18} color="var(--sky)" />
        </div>

        <div className="form-grid">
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
              <option value="1.0 MPI (59 kW / 80 PS)">1.0 MPI (59 kW / 80 PS)</option>
              <option value="1.0 TSI (70 kW / 95 PS)">1.0 TSI (70 kW / 95 PS)</option>
              <option value="1.0 TSI (81 kW / 110 PS)">1.0 TSI (81 kW / 110 PS)</option>
              <option value="1.0 TSI DSG (81 kW / 110 PS)">1.0 TSI DSG (81 kW / 110 PS)</option>
              <option value="1.5 TSI DSG (110 kW / 150 PS)">1.5 TSI DSG (110 kW / 150 PS)</option>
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
                onUpdateVehicle({ odometerKm: parseFloat(e.target.value) || vehicle.odometerKm })
              }
            />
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

          <div className="field">
            <label htmlFor="veh-vin">FIN / VIN</label>
            <input
              id="veh-vin"
              className="input mono"
              type="text"
              value={vehicle.vin}
              onChange={(e) => onUpdateVehicle({ vin: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="veh-hsntsn">HSN / TSN</label>
            <input
              id="veh-hsntsn"
              className="input mono"
              type="text"
              value={vehicle.hsnTsn}
              onChange={(e) => onUpdateVehicle({ hsnTsn: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="veh-oil">Motoröl-Spezifikation</label>
            <input
              id="veh-oil"
              className="input"
              type="text"
              value={vehicle.oilSpec}
              onChange={(e) => onUpdateVehicle({ oilSpec: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="veh-color">Lackcode</label>
            <input
              id="veh-color"
              className="input"
              type="text"
              value={vehicle.colorCode}
              onChange={(e) => onUpdateVehicle({ colorCode: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="veh-ins">Versicherung & Schein-Nr.</label>
            <input
              id="veh-ins"
              className="input"
              type="text"
              value={vehicle.insurancePolicy}
              onChange={(e) => onUpdateVehicle({ insurancePolicy: e.target.value })}
            />
          </div>
        </div>
      </section>
    </div>
  );
};
