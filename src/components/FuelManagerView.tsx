import React, { useState } from 'react';
import { Fuel, Plus, SlidersHorizontal, Trash2, X, AlertCircle } from 'lucide-react';
import type { FuelEntry, FuelGrade, VehicleProfile } from '../types';
import type { FuelAnalytics } from '../utils/telemetry';
import { formatDeNumber } from '../utils/telemetry';

interface FuelManagerViewProps {
  vehicle: VehicleProfile;
  fuelEntries: FuelEntry[];
  analytics: FuelAnalytics;
  onAddFuelEntry: (entry: Omit<FuelEntry, 'id'>) => void;
  onDeleteFuelEntry: (id: string) => void;
  onSyncTankLiters: (liters: number | null) => void;
}

export const FuelManagerView: React.FC<FuelManagerViewProps> = ({
  vehicle,
  fuelEntries,
  analytics,
  onAddFuelEntry,
  onDeleteFuelEntry,
  onSyncTankLiters,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);

  const [odometerKm, setOdometerKm] = useState(String(Math.round(vehicle.odometerKm)));
  const [liters, setLiters] = useState('42.0');
  const [pricePerLiter, setPricePerLiter] = useState(String(vehicle.defaultFuelPriceEur));
  const [grade, setGrade] = useState<FuelGrade>('Super E10');
  const [isFullTank, setIsFullTank] = useState(true);
  const [bcValue, setBcValue] = useState('');
  const [stationName, setStationName] = useState('');

  const tankPct = Math.min(
    100,
    Math.max(0, (analytics.estimatedRemainingLiters / vehicle.tankCapacityLiters) * 100)
  );

  const parsedLiters = parseFloat(liters.replace(',', '.')) || 0;
  const parsedPrice = parseFloat(pricePerLiter.replace(',', '.')) || 0;
  const computedTotalEur = Number((parsedLiters * parsedPrice).toFixed(2));

  const openAddModal = () => {
    setOdometerKm(String(Math.round(vehicle.odometerKm)));
    setLiters(
      String(
        Math.max(
          5,
          Number((vehicle.tankCapacityLiters - analytics.estimatedRemainingLiters).toFixed(1))
        )
      )
    );
    setPricePerLiter(String(vehicle.defaultFuelPriceEur));
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const odo = parseFloat(odometerKm.replace(',', '.'));
    if (!odo || parsedLiters <= 0 || parsedPrice <= 0) return;
    const parsedBc = parseFloat(bcValue.replace(',', '.'));

    onAddFuelEntry({
      dateIso: new Date().toISOString(),
      odometerKm: Math.round(odo),
      liters: Number(parsedLiters.toFixed(2)),
      pricePerLiterEur: Number(parsedPrice.toFixed(3)),
      totalCostEur: computedTotalEur,
      grade,
      isFullTank,
      boardComputerLPer100Km: !Number.isNaN(parsedBc) && parsedBc > 0 ? parsedBc : undefined,
      stationName: stationName.trim() || 'Tankstelle',
      notes: '',
    });
    setModalOpen(false);
    setStationName('');
    setBcValue('');
  };

  const sortedEntries = [...fuelEntries].sort((a, b) => b.odometerKm - a.odometerKm);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Clean 50L Tank Hero Card */}
      <section className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <div>
            <span className="eyebrow">50-Liter-Tank</span>
            <div
              style={{
                fontSize: '2.2rem',
                fontWeight: 800,
                letterSpacing: '-0.03em',
                lineHeight: 1.1,
                marginTop: '3px',
              }}
              className="tabular"
            >
              {formatDeNumber(analytics.estimatedRemainingLiters, 1)}{' '}
              <span style={{ fontSize: '1rem', fontWeight: 560, color: 'var(--text-secondary)' }}>
                / {vehicle.tankCapacityLiters} L
              </span>
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div
              style={{
                fontSize: '1.35rem',
                fontWeight: 760,
                color: analytics.isReserveWarning ? 'var(--amber)' : 'var(--emerald-bright)',
              }}
              className="tabular"
            >
              ~{analytics.estimatedRemainingRangeKm} km
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Restreichweite</div>
          </div>
        </div>

        <div className="bar-track" style={{ height: '14px' }}>
          <div
            className={`bar-fill ${analytics.isReserveWarning ? 'bar-fill-amber' : ''}`}
            style={{ width: `${tankPct}%` }}
          />
          <div className="reserve-marker" title="7,0 L Reserve" />
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.72rem',
            color: 'var(--text-muted)',
            marginTop: '6px',
          }}
          className="tabular"
        >
          <span>Reserve 7 L</span>
          <span>
            Volltanken: ~{formatDeNumber(analytics.litersToFillUp, 1)} L (
            {formatDeNumber(analytics.estimatedFillUpCostEur, 0)} €)
          </span>
          <span>50 L</span>
        </div>

        {analytics.isReserveWarning && (
          <div
            style={{
              marginTop: '12px',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              color: 'var(--amber)',
              fontSize: '0.82rem',
              fontWeight: 640,
            }}
          >
            <AlertCircle size={15} />
            Reserve erreicht – bitte bald tanken.
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px', marginTop: '16px' }}>
          <button
            id="btn-toggle-fuel-form"
            type="button"
            className="btn btn-primary"
            onClick={openAddModal}
          >
            <Plus size={18} />
            Tankung eintragen
          </button>
          <button
            id="btn-toggle-tank-sync"
            type="button"
            className="btn"
            onClick={() => setSyncOpen((v) => !v)}
            title="Tanknadel manuell abgleichen"
          >
            <SlidersHorizontal size={17} />
            Stand
          </button>
        </div>

        {/* Collapsible Direct Tank Needle Calibration */}
        {syncOpen && (
          <div
            style={{
              marginTop: '14px',
              paddingTop: '14px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Aktuellen Stand abgleichen:</span>
              <strong className="tabular" style={{ color: 'var(--emerald-bright)' }}>
                {formatDeNumber(analytics.estimatedRemainingLiters, 1)} L
              </strong>
            </div>

            <input
              id="slider-tank-sync"
              type="range"
              min="0"
              max={vehicle.tankCapacityLiters}
              step="0.5"
              className="range-slider"
              value={analytics.estimatedRemainingLiters}
              onChange={(e) => onSyncTankLiters(parseFloat(e.target.value))}
            />

            <div className="segmented-scroll">
              {[
                { label: 'Res. 7L', val: 7 },
                { label: '1/4', val: 12.5 },
                { label: '1/2', val: 25 },
                { label: '3/4', val: 37.5 },
                { label: 'Voll 50L', val: 50 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`seg-btn ${
                    Math.abs(analytics.estimatedRemainingLiters - p.val) < 0.6 ? 'active' : ''
                  }`}
                  onClick={() => onSyncTankLiters(p.val)}
                >
                  {p.label}
                </button>
              ))}
              {analytics.isManualSyncActive && (
                <button
                  type="button"
                  className="seg-btn"
                  onClick={() => onSyncTankLiters(null)}
                >
                  Auto
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Two Clear Key Stats */}
      <div className="stat-pair">
        <div className="stat-tile">
          <span className="eyebrow">Realverbrauch Ø</span>
          <div className="stat-tile-val">
            {formatDeNumber(analytics.realConsumptionL100, 2)}{' '}
            <span style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
              L/100
            </span>
          </div>
          <div className="stat-tile-sub">
            Max. ~{analytics.fullTankPotentialKm} km pro Tank
          </div>
        </div>

        <div className="stat-tile">
          <span className="eyebrow">Spritkosten</span>
          <div className="stat-tile-val">
            {formatDeNumber(analytics.realConsumptionL100 * analytics.avgPricePerLiter, 2)}{' '}
            <span style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
              €/100 km
            </span>
          </div>
          <div className="stat-tile-sub">
            Ø {formatDeNumber(analytics.avgPricePerLiter, 3)} € / Liter
          </div>
        </div>
      </div>

      {/* Clean Refueling History */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Tankbuch</h2>
            <p className="card-sub">{sortedEntries.length} gespeicherte Einträge</p>
          </div>
        </div>

        {sortedEntries.length === 0 ? (
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: 0 }}>
            Noch keine Tankung eingetragen.
          </p>
        ) : (
          <div className="list-stack">
            {sortedEntries.map((entry) => (
              <div key={entry.id} className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 670, fontSize: '0.9rem' }} className="tabular">
                    {formatDeNumber(entry.liters, 1)} L · {formatDeNumber(entry.totalCostEur, 2)} €
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '2px' }} className="tabular">
                    {new Date(entry.dateIso).toLocaleDateString('de-DE')} ·{' '}
                    {entry.odometerKm.toLocaleString('de-DE')} km · {entry.grade}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  <span className={`chip ${entry.isFullTank ? 'chip-emerald' : ''}`}>
                    {entry.isFullTank ? 'Voll' : 'Teil'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onDeleteFuelEntry(entry.id)}
                    aria-label="Tankung löschen"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Clean Refueling Bottom Sheet Modal */}
      {modalOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" onClick={() => setModalOpen(false)}>
          <form
            className="modal-sheet form-stack"
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-header" style={{ marginBottom: '4px' }}>
              <div>
                <h3 className="card-title">Tankung eintragen</h3>
                <p className="card-sub tabular">Gesamt: {formatDeNumber(computedTotalEur, 2)} €</p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setModalOpen(false)}
                aria-label="Schließen"
              >
                <X size={16} />
              </button>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="fuel-odo">Kilometerstand</label>
                <input
                  id="fuel-odo"
                  className="input tabular"
                  type="number"
                  required
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="fuel-liters">Liter</label>
                <input
                  id="fuel-liters"
                  className="input tabular"
                  type="number"
                  min="1"
                  max="56"
                  step="0.01"
                  required
                  value={liters}
                  onChange={(e) => setLiters(e.target.value)}
                />
              </div>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="fuel-price">Preis / Liter (€)</label>
                <input
                  id="fuel-price"
                  className="input tabular"
                  type="number"
                  step="0.001"
                  required
                  value={pricePerLiter}
                  onChange={(e) => setPricePerLiter(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="fuel-grade">Sorte</label>
                <select
                  id="fuel-grade"
                  className="input"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value as FuelGrade)}
                >
                  <option value="Super E10">Super E10</option>
                  <option value="Super E5">Super E5</option>
                  <option value="Super Plus 98">Super Plus 98</option>
                </select>
              </div>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="fuel-station">Tankstelle (optional)</label>
                <input
                  id="fuel-station"
                  className="input"
                  type="text"
                  placeholder="z. B. ARAL / JET"
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="fuel-bc">Bordcomputer L/100 (opt.)</label>
                <input
                  id="fuel-bc"
                  className="input tabular"
                  type="number"
                  step="0.1"
                  placeholder="z. B. 5.1"
                  value={bcValue}
                  onChange={(e) => setBcValue(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className={`seg-btn ${isFullTank ? 'active' : ''}`}
                style={{ flex: 1, padding: '10px' }}
                onClick={() => setIsFullTank(true)}
              >
                Volltank (50 L)
              </button>
              <button
                type="button"
                className={`seg-btn ${!isFullTank ? 'active' : ''}`}
                style={{ flex: 1, padding: '10px' }}
                onClick={() => setIsFullTank(false)}
              >
                Teiltankung
              </button>
            </div>

            <button id="btn-submit-fuel" type="submit" className="btn btn-primary">
              <Fuel size={17} />
              Speichern
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
