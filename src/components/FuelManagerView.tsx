import React, { useMemo, useState } from 'react';
import { Fuel, Plus, SlidersHorizontal, Trash2, X, AlertCircle, AlertTriangle } from 'lucide-react';
import type { FuelEntry, FuelGrade, VehicleProfile } from '../types';
import type { FuelAnalytics } from '../utils/telemetry';
import { formatDeNumber } from '../utils/telemetry';
import { computeFuelPriceTiming } from '../utils/exports';

interface FuelManagerViewProps {
  vehicle: VehicleProfile;
  fuelEntries: FuelEntry[];
  analytics: FuelAnalytics;
  commuteRangeWarning: string | null;
  onAddFuelEntry: (entry: Omit<FuelEntry, 'id'>) => void;
  onDeleteFuelEntry: (id: string) => void;
  onSyncTankLiters: (liters: number | null) => void;
}

export const FuelManagerView: React.FC<FuelManagerViewProps> = ({
  vehicle,
  fuelEntries,
  analytics,
  commuteRangeWarning,
  onAddFuelEntry,
  onDeleteFuelEntry,
  onSyncTankLiters,
}) => {
  const priceTiming = useMemo(() => computeFuelPriceTiming(fuelEntries), [fuelEntries]);
  const [modalOpen, setModalOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);

  const [odometerKm, setOdometerKm] = useState(String(Math.round(vehicle.odometerKm)));
  const [liters, setLiters] = useState('');
  const [pricePerLiter, setPricePerLiter] = useState(String(vehicle.defaultFuelPriceEur));
  const [grade, setGrade] = useState<FuelGrade>(vehicle.fuelType);
  const [isFullTank, setIsFullTank] = useState(true);
  const [bcValue, setBcValue] = useState('');
  const [stationName, setStationName] = useState('');

  const remaining = analytics.estimatedRemainingLiters;
  const tankPct =
    remaining !== null
      ? Math.min(100, Math.max(0, (remaining / vehicle.tankCapacityLiters) * 100))
      : 0;

  const parsedLiters = parseFloat(liters.replace(',', '.')) || 0;
  const parsedPrice = parseFloat(pricePerLiter.replace(',', '.')) || 0;
  const computedTotalEur = Number((parsedLiters * parsedPrice).toFixed(2));

  const openAddModal = () => {
    setOdometerKm(vehicle.odometerKm > 0 ? String(Math.round(vehicle.odometerKm)) : '');
    setLiters(
      analytics.litersToFillUp !== null && analytics.litersToFillUp > 1
        ? String(analytics.litersToFillUp)
        : ''
    );
    setPricePerLiter(String(analytics.avgPricePerLiter));
    setGrade(vehicle.fuelType);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const odo = parseFloat(odometerKm.replace(',', '.'));
    if (Number.isNaN(odo) || parsedLiters <= 0 || parsedPrice <= 0) return;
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: '12px',
            marginBottom: '14px',
          }}
        >
          <div>
            <span className="label">{vehicle.tankCapacityLiters}-Liter-Tank</span>
            <div
              style={{
                fontSize: '2.15rem',
                fontWeight: 740,
                letterSpacing: '-0.03em',
                lineHeight: 1.12,
                marginTop: '4px',
              }}
              className="tabular"
            >
              {remaining !== null ? formatDeNumber(remaining, 1) : '—'}{' '}
              <span style={{ fontSize: '0.96rem', fontWeight: 520, color: 'var(--text-2)' }}>
                / {vehicle.tankCapacityLiters} L
              </span>
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div
              style={{
                fontSize: '1.3rem',
                fontWeight: 700,
                color: analytics.isReserveWarning ? 'var(--amber)' : 'var(--accent-bright)',
              }}
              className="tabular"
            >
              {analytics.estimatedRemainingRangeKm !== null
                ? `~${analytics.estimatedRemainingRangeKm} km`
                : '—'}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-3)' }}>Restreichweite</div>
          </div>
        </div>

        <div className="bar-track">
          <div
            className={`bar-fill ${analytics.isReserveWarning ? 'bar-fill-amber' : ''}`}
            style={{ width: `${tankPct}%` }}
          />
          <div
            className="reserve-mark"
            style={{ left: `${(vehicle.reserveLiters / vehicle.tankCapacityLiters) * 100}%` }}
          />
        </div>

        {remaining === null && (
          <p style={{ fontSize: '0.8rem', color: 'var(--text-2)', margin: '10px 0 0' }}>
            Trage deine erste Volltankung ein oder stelle deinen aktuellen Stand über „Stand“ ein.
          </p>
        )}

        {analytics.isReserveWarning && (
          <div
            style={{
              marginTop: '12px',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              color: 'var(--amber)',
              fontSize: '0.82rem',
              fontWeight: 600,
            }}
          >
            <AlertCircle size={15} />
            Reservebereich (&le; {vehicle.reserveLiters} L) erreicht.
          </div>
        )}

        {commuteRangeWarning && (
          <div
            style={{
              marginTop: '10px',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              padding: '9px 12px',
              borderRadius: '12px',
              background: 'var(--amber-soft)',
              border: '1px solid rgba(245, 158, 11, 0.34)',
              color: '#fde68a',
              fontSize: '0.8rem',
              fontWeight: 560,
            }}
          >
            <AlertTriangle size={15} color="var(--amber)" />
            <span>{commuteRangeWarning}</span>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px', marginTop: '18px' }}>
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
          >
            <SlidersHorizontal size={16} />
            Stand
          </button>
        </div>

        {syncOpen && (
          <div
            style={{
              marginTop: '16px',
              paddingTop: '14px',
              borderTop: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
              <span style={{ color: 'var(--text-2)' }}>Tankstand direkt einstellen</span>
              <strong className="tabular">
                {remaining !== null ? `${formatDeNumber(remaining, 1)} L` : 'Nicht gesetzt'}
              </strong>
            </div>

            <input
              type="range"
              min="0"
              max={vehicle.tankCapacityLiters}
              step="0.5"
              className="range-slider"
              value={remaining ?? Math.round(vehicle.tankCapacityLiters / 2)}
              onChange={(e) => onSyncTankLiters(parseFloat(e.target.value))}
            />

            <div className="pill-scroll">
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const l = Number((vehicle.tankCapacityLiters * frac).toFixed(1));
                return (
                  <button
                    key={frac}
                    type="button"
                    className="pill-btn"
                    onClick={() => onSyncTankLiters(l)}
                  >
                    {frac === 1 ? `Voll (${l} L)` : `${frac * 100} %`}
                  </button>
                );
              })}
              {analytics.isManualSyncActive && (
                <button
                  type="button"
                  className="pill-btn"
                  onClick={() => onSyncTankLiters(null)}
                >
                  Zurücksetzen
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="stat-pair">
        <div className="stat-box">
          <span className="label">Verbrauch Ø</span>
          <div className="stat-box-val">
            {formatDeNumber(analytics.realConsumptionL100, 1)}{' '}
            <span style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--text-2)' }}>
              L/100
            </span>
          </div>
          <div className="stat-box-sub">
            {analytics.intervals.length > 0
              ? `Aus ${analytics.intervals.length} Volltankungen`
              : 'Richtwert (noch keine 2 Volltankungen)'}
          </div>
        </div>

        <div className="stat-box">
          <span className="label">Kosten pro 100 km</span>
          <div className="stat-box-val">
            {formatDeNumber(analytics.realConsumptionL100 * analytics.avgPricePerLiter, 2)}{' '}
            <span style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--text-2)' }}>€</span>
          </div>
          <div className="stat-box-sub">
            Ø {formatDeNumber(analytics.avgPricePerLiter, 3)} € / L
          </div>
        </div>
      </div>

      {fuelEntries.length >= 2 && (
        <section className="card form-stack">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">Deine Tankpreis-Muster</h2>
              <p className="card-sub">Echte Auswertung deiner Belege nach Tag &amp; Uhrzeit</p>
            </div>
          </div>
          <div className="stat-pair">
            <div className="stat-box">
              <span className="label">Günstigster Wochentag</span>
              <div className="stat-box-val">
                {priceTiming.cheapestWeekday ? priceTiming.cheapestWeekday.label : '—'}
              </div>
              <div className="stat-box-sub">
                {priceTiming.cheapestWeekday
                  ? `Ø ${formatDeNumber(priceTiming.cheapestWeekday.avgPrice, 3)} €/L`
                  : 'Zu wenig Daten'}
              </div>
            </div>
            <div className="stat-box">
              <span className="label">Günstigstes Zeitfenster</span>
              <div className="stat-box-val">
                {priceTiming.cheapestWindow ? `${priceTiming.cheapestWindow.label} h` : '—'}
              </div>
              <div className="stat-box-sub">
                {priceTiming.cheapestWindow
                  ? `Ø ${formatDeNumber(priceTiming.cheapestWindow.avgPrice, 3)} €/L`
                  : 'Zu wenig Daten'}
              </div>
            </div>
          </div>
          {priceTiming.byWeekday.length > 0 && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {priceTiming.byWeekday.map((d) => (
                <span key={d.label} className="chip tabular">
                  {d.label}: {formatDeNumber(d.avgPrice, 2)} € ({d.count}×)
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Tankbuch</h2>
            <p className="card-sub">{sortedEntries.length} Einträge</p>
          </div>
        </div>

        {sortedEntries.length === 0 ? (
          <div className="empty-state" style={{ padding: '22px 10px' }}>
            <h3>Noch keine Tankungen</h3>
            <p>Sobald du zweimal vollgetankt hast, berechnet die App deinen echten Verbrauch.</p>
          </div>
        ) : (
          <div className="list-stack">
            {sortedEntries.map((entry) => (
              <div key={entry.id} className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.92rem' }} className="tabular">
                    {formatDeNumber(entry.liters, 1)} L · {formatDeNumber(entry.totalCostEur, 2)} €
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-2)', marginTop: '2px' }} className="tabular">
                    {new Date(entry.dateIso).toLocaleDateString('de-DE')} ·{' '}
                    {entry.odometerKm.toLocaleString('de-DE')} km · {entry.grade}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className={`chip ${entry.isFullTank ? 'chip-ok' : ''}`}>
                    {entry.isFullTank ? 'Voll' : 'Teil'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onDeleteFuelEntry(entry.id)}
                    aria-label="Löschen"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {modalOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" onClick={() => setModalOpen(false)}>
          <form
            className="modal-sheet form-stack"
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-header" style={{ marginBottom: '2px' }}>
              <div>
                <h3 className="card-title">Tankung eintragen</h3>
                <p className="card-sub tabular">Summe: {formatDeNumber(computedTotalEur, 2)} €</p>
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
                <label htmlFor="fuel-odo">km-Stand</label>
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
                  max={vehicle.tankCapacityLiters + 12}
                  step="0.01"
                  required
                  value={liters}
                  onChange={(e) => setLiters(e.target.value)}
                />
              </div>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="fuel-price">Preis / L (€)</label>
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
                <label htmlFor="fuel-grade">Kraftstoff</label>
                <select
                  id="fuel-grade"
                  className="input"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value as FuelGrade)}
                >
                  <option value="Super E10">Super E10</option>
                  <option value="Super E5">Super E5</option>
                  <option value="Super Plus 98">Super Plus 98</option>
                  <option value="Diesel">Diesel</option>
                </select>
              </div>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="fuel-station">Tankstelle (opt.)</label>
                <input
                  id="fuel-station"
                  className="input"
                  type="text"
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
                  value={bcValue}
                  onChange={(e) => setBcValue(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className={`pill-btn ${isFullTank ? 'active' : ''}`}
                style={{ flex: 1, padding: '10px' }}
                onClick={() => setIsFullTank(true)}
              >
                Volltank
              </button>
              <button
                type="button"
                className={`pill-btn ${!isFullTank ? 'active' : ''}`}
                style={{ flex: 1, padding: '10px' }}
                onClick={() => setIsFullTank(false)}
              >
                Teiltankung
              </button>
            </div>

            <button type="submit" className="btn btn-primary">
              <Fuel size={17} />
              Speichern
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
