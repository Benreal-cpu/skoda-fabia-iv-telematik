import React, { useState } from 'react';
import { Fuel, Plus, Trash2, TrendingDown, Award, AlertCircle } from 'lucide-react';
import type { FuelEntry, FuelGrade, TripRecord, VehicleProfile } from '../types';
import type { FuelAnalytics } from '../utils/telemetry';
import { formatDeNumber } from '../utils/telemetry';

interface FuelManagerViewProps {
  vehicle: VehicleProfile;
  fuelEntries: FuelEntry[];
  trips: TripRecord[];
  analytics: FuelAnalytics;
  onAddFuelEntry: (entry: Omit<FuelEntry, 'id'>) => void;
  onDeleteFuelEntry: (id: string) => void;
  onSyncTankLiters: (liters: number | null) => void;
}

export const FuelManagerView: React.FC<FuelManagerViewProps> = ({
  vehicle,
  fuelEntries,
  trips,
  analytics,
  onAddFuelEntry,
  onDeleteFuelEntry,
  onSyncTankLiters,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [odometerKm, setOdometerKm] = useState(String(Math.round(vehicle.odometerKm)));
  const [liters, setLiters] = useState(
    String(
      Math.max(
        5,
        Number((vehicle.tankCapacityLiters - analytics.estimatedRemainingLiters).toFixed(1))
      )
    )
  );
  const [pricePerLiter, setPricePerLiter] = useState(String(vehicle.defaultFuelPriceEur));
  const [grade, setGrade] = useState<FuelGrade>('Super E10');
  const [isFullTank, setIsFullTank] = useState(true);
  const [bcValue, setBcValue] = useState('5.1');
  const [stationName, setStationName] = useState('');
  const [notes, setNotes] = useState('');

  const tankPct = Math.min(
    100,
    Math.max(0, (analytics.estimatedRemainingLiters / vehicle.tankCapacityLiters) * 100)
  );
  const bonus10LitersKm = Math.round(
    (10 / Math.max(3.5, analytics.realConsumptionL100)) * 100
  );

  // Eco-Coach metrics from trips
  const shortTrips = trips.filter((t) => t.distanceKm < 5).length;
  const shortTripPct = trips.length > 0 ? Math.round((shortTrips / trips.length) * 100) : 0;
  const fastAutobahnTrips = trips.filter((t) => t.maxSpeedKmh > 130).length;
  const estimatedYearlyKm = 15000;
  const potentialSaveL100 = Number(
    (
      (shortTripPct > 20 ? 0.25 : 0.1) +
      (fastAutobahnTrips > 0 ? 0.22 : 0.08)
    ).toFixed(2)
  );
  const potentialYearlyEur = Math.round(
    (estimatedYearlyKm / 100) * potentialSaveL100 * analytics.avgPricePerLiter
  );

  const parsedLiters = parseFloat(liters.replace(',', '.')) || 0;
  const parsedPrice = parseFloat(pricePerLiter.replace(',', '.')) || 0;
  const computedTotalEur = Number((parsedLiters * parsedPrice).toFixed(2));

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
      stationName: stationName.trim() || 'Tankstelle (Offline erfasst)',
      notes: notes.trim(),
    });
    setShowForm(false);
    setStationName('');
    setNotes('');
  };

  const sortedEntriesDesc = [...fuelEntries].sort((a, b) => b.odometerKm - a.odometerKm);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* 50-Liter Hero Gauge Card */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Fabia IV Sonderausstattung · 50-Liter-Tank</span>
            <h2 className="panel-title" style={{ fontSize: '1.15rem', marginTop: '2px' }}>
              Virtuelle 50L-Tankfüllung & Restreichweite
            </h2>
          </div>
          <button
            id="btn-toggle-fuel-form"
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              setOdometerKm(String(Math.round(vehicle.odometerKm)));
              setShowForm((s) => !s);
            }}
          >
            <Plus size={16} />
            {showForm ? 'Schließen' : 'Tankung eintragen'}
          </button>
        </div>

        {/* Visual 50L Tank Bar with 10L Graduations & 7L Reserve Zone */}
        <div
          style={{
            background: 'var(--bg-oled)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            padding: '16px',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: '10px',
              marginBottom: '10px',
            }}
          >
            <div>
              <span
                style={{
                  fontSize: '2.15rem',
                  fontWeight: 780,
                  letterSpacing: '-0.03em',
                }}
                className="tabular"
              >
                {formatDeNumber(analytics.estimatedRemainingLiters, 1)} L
              </span>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginLeft: '6px' }}>
                von {vehicle.tankCapacityLiters},0 L verfügbar
              </span>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span
                style={{
                  fontSize: '1.35rem',
                  fontWeight: 740,
                  color: analytics.isReserveWarning ? 'var(--amber)' : 'var(--emerald-bright)',
                }}
                className="tabular"
              >
                ~{analytics.estimatedRemainingRangeKm} km
              </span>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                geschätzte Restreichweite
              </div>
            </div>
          </div>

          <div className="bar-track bar-track-lg">
            <div
              className={`bar-fill ${analytics.isReserveWarning ? 'bar-fill-amber' : ''}`}
              style={{ width: `${tankPct}%` }}
            />
            <div className="reserve-marker" title="7,0 Liter Reserve" />
          </div>

          {/* 5x 10-Liter Chamber Visualization highlighting the +10L Fabia IV 50L Tank Option */}
          <div className="tank-chambers" aria-label="50-Liter-Kammeranzeige in 10-Liter-Blöcken">
            {[
              { cap: 10, label: '0–10 L' },
              { cap: 20, label: '10–20 L' },
              { cap: 30, label: '20–30 L' },
              { cap: 40, label: '40L Serie' },
              { cap: 50, label: '+10L Bonus', isBonus: true },
            ].map((ch, idx) => {
              const chamberStart = idx * 10;
              const fillPct = Math.max(
                0,
                Math.min(100, ((analytics.estimatedRemainingLiters - chamberStart) / 10) * 100)
              );
              return (
                <div
                  key={ch.cap}
                  className={`tank-chamber ${ch.isBonus ? 'tank-chamber-bonus' : ''}`}
                >
                  <div
                    className={`tank-chamber-fill ${analytics.isReserveWarning ? 'amber' : ''}`}
                    style={{ width: `${fillPct}%` }}
                  />
                  <span className="tank-chamber-label">{ch.label}</span>
                </div>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.71rem',
              color: 'var(--text-muted)',
              marginTop: '7px',
            }}
            className="tabular"
          >
            <span style={{ color: 'var(--crimson)' }}>Reserve ab 7,0 L</span>
            <span>40 L Serien-Limit</span>
            <span style={{ color: 'var(--emerald-bright)', fontWeight: 700 }}>
              50,0 L Langstrecken-Tank
            </span>
          </div>

          {/* Direct 50L Dashboard Needle Sync + Fill-Up Cost Estimator */}
          <div
            style={{
              marginTop: '12px',
              paddingTop: '11px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '7px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.76rem',
              }}
            >
              <span style={{ fontWeight: 660, color: 'var(--text-secondary)' }}>
                Tanknadel-Direktabgleich (0–50 L):
              </span>
              <span className="tabular" style={{ color: 'var(--emerald-bright)', fontWeight: 700 }}>
                Volltanken jetzt: ~{formatDeNumber(analytics.litersToFillUp, 1)} L (ca.{' '}
                {formatDeNumber(analytics.estimatedFillUpCostEur, 2)} €)
              </span>
            </div>

            <input
              id="slider-tank-sync"
              type="range"
              min="0"
              max={vehicle.tankCapacityLiters}
              step="0.5"
              className="range-slider"
              aria-label="Aktuellen 50L Tankinhalt direkt abgleichen"
              value={analytics.estimatedRemainingLiters}
              onChange={(e) => onSyncTankLiters(parseFloat(e.target.value))}
            />

            <div className="segmented-scroll">
              {[
                { label: 'Res. (7 L)', val: 7 },
                { label: '1/4 (12,5 L)', val: 12.5 },
                { label: '1/2 (25 L)', val: 25 },
                { label: '3/4 (37,5 L)', val: 37.5 },
                { label: 'Voll (50 L)', val: 50 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={`seg-btn ${
                    Math.abs(analytics.estimatedRemainingLiters - preset.val) < 0.6 ? 'active' : ''
                  }`}
                  onClick={() => onSyncTankLiters(preset.val)}
                >
                  {preset.label}
                </button>
              ))}
              {analytics.isManualSyncActive && (
                <button
                  type="button"
                  className="seg-btn"
                  onClick={() => onSyncTankLiters(null)}
                >
                  Auto-Berechnung
                </button>
              )}
            </div>
          </div>

          {analytics.isReserveWarning && (
            <div
              style={{
                marginTop: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: 'var(--amber)',
                fontSize: '0.82rem',
                fontWeight: 620,
              }}
            >
              <AlertCircle size={16} />
              Reservebereich (&le; {vehicle.reserveLiters} L) erreicht – bitte demnächst tanken.
            </div>
          )}
        </div>

        <div className="metrics-row-4" style={{ marginTop: '12px' }}>
          <div className="metric-box">
            <span className="eyebrow">Realverbrauch Ø</span>
            <div className="metric-value">
              {formatDeNumber(analytics.realConsumptionL100, 2)}
              <span className="metric-unit">L/100</span>
            </div>
            <span className="metric-sub">
              {analytics.avgBoardComputerDiff !== null
                ? `BC-Abweichung: ${analytics.avgBoardComputerDiff > 0 ? '+' : ''}${formatDeNumber(
                    analytics.avgBoardComputerDiff,
                    2
                  )} L`
                : 'Aus Volltankungen'}
            </span>
          </div>

          <div className="metric-box">
            <span className="eyebrow">50L-Gesamtreichweite</span>
            <div className="metric-value">
              {analytics.fullTankPotentialKm}
              <span className="metric-unit">km</span>
            </div>
            <span className="metric-sub">
              +{bonus10LitersKm} km Bonus ggü. 40L-Tank
            </span>
          </div>

          <div className="metric-box">
            <span className="eyebrow">Seit Volltankung</span>
            <div className="metric-value">
              {formatDeNumber(analytics.kmSinceLastFullTank, 0)}
              <span className="metric-unit">km</span>
            </div>
            <span className="metric-sub">
              Ziel 1.000-km-Club:{' '}
              {Math.min(100, Math.round((analytics.fullTankPotentialKm / 1000) * 100))} %
            </span>
          </div>

          <div className="metric-box">
            <span className="eyebrow">Kosten pro 100 km</span>
            <div className="metric-value">
              {formatDeNumber(analytics.realConsumptionL100 * analytics.avgPricePerLiter, 2)}
              <span className="metric-unit">€ Sprit</span>
            </div>
            <span className="metric-sub">
              Vollkosten{' '}
              {formatDeNumber(
                analytics.realConsumptionL100 * analytics.avgPricePerLiter +
                  vehicle.nonFuelCostPerKmEur * 100,
                2
              )}{' '}
              €/100 km
            </span>
          </div>
        </div>
      </section>

      {/* Collapsible Refueling Form */}
      {showForm && (
        <section className="panel" aria-label="Neue Tankung speichern">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Tankbeleg erfassen (Offline)</h3>
              <p className="panel-desc">
                Unterstützt Volltank- und Teiltank-Berechnung inkl. Fabia-Bordcomputer-Abgleich
              </p>
            </div>
            <span className="chip chip-emerald">
              Gesamt: {formatDeNumber(computedTotalEur, 2)} €
            </span>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="fuel-odo">Aktueller km-Stand</label>
                <input
                  id="fuel-odo"
                  className="input tabular"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="fuel-liters">Getankte Liter (max ~52 L)</label>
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

              <div className="field">
                <label htmlFor="fuel-price">Preis pro Liter (€)</label>
                <input
                  id="fuel-price"
                  className="input tabular"
                  type="number"
                  min="0.5"
                  max="4.0"
                  step="0.001"
                  required
                  value={pricePerLiter}
                  onChange={(e) => setPricePerLiter(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="fuel-grade">Kraftstoffsorte</label>
                <select
                  id="fuel-grade"
                  className="input"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value as FuelGrade)}
                >
                  <option value="Super E10">Super E10 (Freigabe Fabia IV)</option>
                  <option value="Super E5">Super E5 (95 ROZ)</option>
                  <option value="Super Plus 98">Super Plus (98 ROZ)</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="fuel-bc">Bordcomputer-Anzeige (L/100 km, opt.)</label>
                <input
                  id="fuel-bc"
                  className="input tabular"
                  type="number"
                  min="2.5"
                  max="15"
                  step="0.1"
                  placeholder="z. B. 5.0"
                  value={bcValue}
                  onChange={(e) => setBcValue(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="fuel-station">Tankstelle / Ort</label>
                <input
                  id="fuel-station"
                  className="input"
                  type="text"
                  placeholder="z. B. ARAL / JET..."
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div className="segmented">
                <button
                  id="btn-full-tank-yes"
                  type="button"
                  className={`seg-btn ${isFullTank ? 'active' : ''}`}
                  onClick={() => setIsFullTank(true)}
                >
                  Volltank (50L voll)
                </button>
                <button
                  id="btn-full-tank-no"
                  type="button"
                  className={`seg-btn ${!isFullTank ? 'active' : ''}`}
                  onClick={() => setIsFullTank(false)}
                >
                  Teiltankung (Zwischentanken)
                </button>
              </div>

              <input
                id="fuel-notes"
                className="input"
                style={{ flex: '1 1 220px' }}
                type="text"
                placeholder="Optionale Notiz (z. B. Winterreifen, Autobahn)..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />

              <button id="btn-submit-fuel" type="submit" className="btn btn-primary">
                <Fuel size={17} />
                Tankung speichern
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Two-Column Analytics: Consumption Chart & Eco-Coach */}
      <div className="two-col-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Realverbrauch vs. Bordcomputer</h3>
              <p className="panel-desc">Auswertung deiner Volltank-Intervalle</p>
            </div>
            <Award size={18} color="var(--emerald)" />
          </div>

          {analytics.intervals.length === 0 ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Trage mindestens zwei Volltankungen ein, um die exakte Realverbrauchs-Kurve und die
              Abweichung zum Škoda-Bordcomputer zu berechnen.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {analytics.intervals.map((item) => {
                const widthPct = Math.min(100, Math.round((item.realL100 / 8.0) * 100));
                return (
                  <div key={item.entryId}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.8rem',
                        marginBottom: '4px',
                      }}
                      className="tabular"
                    >
                      <span>
                        {new Date(item.dateIso).toLocaleDateString('de-DE')} ·{' '}
                        <strong>{item.drivenKm} km</strong> mit {formatDeNumber(item.liters, 1)} L
                      </span>
                      <span style={{ fontWeight: 700, color: 'var(--emerald-bright)' }}>
                        {formatDeNumber(item.realL100, 2)} L/100 km
                      </span>
                    </div>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${widthPct}%` }} />
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.73rem',
                        color: 'var(--text-muted)',
                        marginTop: '3px',
                      }}
                      className="tabular"
                    >
                      <span>{formatDeNumber(item.costPer100Km, 2)} € / 100 km</span>
                      <span>
                        {item.bcDiff !== null
                          ? `Fabia-BC Abweichung: ${item.bcDiff > 0 ? '+' : ''}${formatDeNumber(
                              item.bcDiff,
                              2
                            )} L`
                          : 'Kein BC-Wert hinterlegt'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Fabia Spritspar-Coach</h3>
              <p className="panel-desc">Automatische Mustererkennung aus deinen Fahrten</p>
            </div>
            <TrendingDown size={18} color="var(--emerald)" />
          </div>

          <div className="list-stack">
            <div className="list-row">
              <div>
                <div style={{ fontWeight: 650, fontSize: '0.86rem' }}>
                  Kaltstart-Kurzstrecken (&lt; 5 km)
                </div>
                <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                  TSI-Motor läuft in den ersten 4 km ca. 24 % fetter
                </div>
              </div>
              <span className={`chip ${shortTripPct > 25 ? 'chip-amber' : 'chip-emerald'}`}>
                {shortTripPct} % Anteil
              </span>
            </div>

            <div className="list-row">
              <div>
                <div style={{ fontWeight: 650, fontSize: '0.86rem' }}>
                  Autobahn-Etappen &gt; 130 km/h
                </div>
                <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                  Richtgeschwindigkeit 115–120 km/h spart beim Fabia IV ~0,9 L/100 km
                </div>
              </div>
              <span className="chip">{fastAutobahnTrips} Fahrten</span>
            </div>

            <div className="list-row">
              <div>
                <div style={{ fontWeight: 650, fontSize: '0.86rem' }}>
                  Geschätztes Jahres-Sparpotenzial (bei 15.000 km)
                </div>
                <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                  Durch Schubabschaltung & Tempomat (-{formatDeNumber(potentialSaveL100, 2)} L/100 km)
                </div>
              </div>
              <span className="chip chip-emerald">ca. {potentialYearlyEur} € / Jahr</span>
            </div>
          </div>
        </section>
      </div>

      {/* Refueling Logbook Table */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">50L-Tankbuch ({sortedEntriesDesc.length} Einträge)</h3>
            <p className="panel-desc">Lokal auf deinem Gerät gespeichert</p>
          </div>
        </div>

        {sortedEntriesDesc.length === 0 ? (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Noch keine Tankbelege vorhanden. Tippe oben auf „Tankung eintragen“.
          </p>
        ) : (
          <div className="list-stack">
            {sortedEntriesDesc.map((entry) => (
              <div key={entry.id} className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '8px',
                      fontWeight: 660,
                      fontSize: '0.88rem',
                    }}
                    className="tabular"
                  >
                    <span>{new Date(entry.dateIso).toLocaleDateString('de-DE')}</span>
                    <span>·</span>
                    <span>{entry.odometerKm.toLocaleString('de-DE')} km</span>
                    <span className={`chip ${entry.isFullTank ? 'chip-emerald' : ''}`}>
                      {entry.isFullTank ? 'Volltank' : 'Teiltank'}
                    </span>
                    <span className="chip">{entry.grade}</span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                    {entry.stationName}
                    {entry.notes ? ` — ${entry.notes}` : ''}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
                  <div style={{ textAlign: 'right' }} className="tabular">
                    <div style={{ fontWeight: 730, fontSize: '0.94rem' }}>
                      {formatDeNumber(entry.liters, 2)} L · {formatDeNumber(entry.totalCostEur, 2)} €
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {formatDeNumber(entry.pricePerLiterEur, 3)} €/L
                      {entry.boardComputerLPer100Km
                        ? ` · BC ${formatDeNumber(entry.boardComputerLPer100Km, 1)} L`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="Eintrag löschen"
                    aria-label="Tankung löschen"
                    onClick={() => onDeleteFuelEntry(entry.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
