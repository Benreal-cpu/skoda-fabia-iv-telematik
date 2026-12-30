import React, { useMemo, useState } from 'react';
import { ChevronRight, Download, Map, Trash2, X } from 'lucide-react';
import {
  exportTripsCsv,
  formatDeNumber,
  shareOrDownloadFile,
} from '../utils/telemetry';
import type { RoutePoint, TripCategory, TripRecord } from '../types';

interface TripsScoreViewProps {
  trips: TripRecord[];
  onUpdateTripCategory: (tripId: string, category: TripCategory) => void;
  onUpdateTripNote: (tripId: string, notes: string) => void;
  onDeleteTrip: (tripId: string) => void;
}

const OfflineRouteSvg: React.FC<{ routes: RoutePoint[][]; showPins?: boolean }> = ({
  routes,
  showPins = true,
}) => {
  const validRoutes = routes.filter((pts) => pts.length > 1);
  const allPts = validRoutes.flat();
  if (allPts.length < 2) {
    return (
      <div
        style={{
          height: '150px',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--text-muted)',
          fontSize: '0.82rem',
          background: '#05070a',
          borderRadius: '14px',
        }}
      >
        Keine GPS-Route aufgezeichnet.
      </div>
    );
  }

  const minLat = Math.min(...allPts.map((p) => p.lat));
  const maxLat = Math.max(...allPts.map((p) => p.lat));
  const minLng = Math.min(...allPts.map((p) => p.lng));
  const maxLng = Math.max(...allPts.map((p) => p.lng));
  const latSpan = Math.max(0.004, maxLat - minLat);
  const lngSpan = Math.max(0.004, maxLng - minLng);

  const W = 480;
  const H = 200;
  const pad = 22;

  const project = (lat: number, lng: number) => ({
    x: pad + ((lng - minLng) / lngSpan) * (W - pad * 2),
    y: H - pad - ((lat - minLat) / latSpan) * (H - pad * 2),
  });

  const firstRoute = validRoutes[0];
  const start = project(firstRoute[0].lat, firstRoute[0].lng);
  const end = project(
    firstRoute[firstRoute.length - 1].lat,
    firstRoute[firstRoute.length - 1].lng
  );

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{
        width: '100%',
        height: 'auto',
        maxHeight: '210px',
        display: 'block',
        background: '#05070a',
        borderRadius: '14px',
        border: '1px solid var(--border-subtle)',
      }}
      aria-label="Offline Routenkarte"
    >
      {validRoutes.map((pts, idx) => {
        const poly = pts
          .map((p) => {
            const pt = project(p.lat, p.lng);
            return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <polyline
            key={idx}
            fill="none"
            stroke={validRoutes.length > 1 ? 'rgba(20, 216, 132, 0.55)' : '#14d884'}
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={poly}
          />
        );
      })}
      {showPins && validRoutes.length === 1 && (
        <>
          <circle cx={start.x} cy={start.y} r="6" fill="#38bdf8" />
          <circle cx={end.x} cy={end.y} r="6" fill="#3ef2a4" />
        </>
      )}
    </svg>
  );
};

export const TripsScoreView: React.FC<TripsScoreViewProps> = ({
  trips,
  onUpdateTripCategory,
  onUpdateTripNote,
  onDeleteTrip,
}) => {
  const [filterCat, setFilterCat] = useState<'Alle' | TripCategory>('Alle');
  const [detailTripId, setDetailTripId] = useState<string | null>(null);
  const [heatmapOpen, setHeatmapOpen] = useState(false);

  const filteredTrips = useMemo(
    () => (filterCat === 'Alle' ? trips : trips.filter((t) => t.category === filterCat)),
    [trips, filterCat]
  );

  const detailTrip = useMemo(
    () => trips.find((t) => t.id === detailTripId) ?? null,
    [trips, detailTripId]
  );

  const totalKm = useMemo(
    () => trips.reduce((sum, t) => sum + t.distanceKm, 0),
    [trips]
  );

  const avgScore = useMemo(() => {
    if (trips.length === 0) return 100;
    return Math.round(trips.reduce((s, t) => s + t.score.overall, 0) / trips.length);
  }, [trips]);

  const handleExportCsv = () => {
    const csv = exportTripsCsv(filteredTrips);
    const filename = `telematik-fahrtenbuch-${new Date().toISOString().slice(0, 10)}.csv`;
    void shareOrDownloadFile(filename, csv, 'text/csv;charset=utf-8');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Compact Score & Actions Summary Card */}
      <section className="card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <svg width="68" height="68" viewBox="0 0 68 68" aria-label={`Score ${avgScore}`}>
              <circle cx="34" cy="34" r="28" fill="none" stroke="#1b2230" strokeWidth="6" />
              <circle
                cx="34"
                cy="34"
                r="28"
                fill="none"
                stroke={
                  avgScore >= 85
                    ? 'var(--emerald-bright)'
                    : avgScore >= 72
                      ? 'var(--amber)'
                      : 'var(--crimson)'
                }
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={`${(avgScore / 100) * 175.93} 175.93`}
                transform="rotate(-90 34 34)"
              />
              <text
                x="34"
                y="39"
                textAnchor="middle"
                fill="#f7f9fc"
                fontSize="19"
                fontWeight="800"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {avgScore}
              </text>
            </svg>

            <div>
              <span className="eyebrow">Fahr-Score Ø</span>
              <div style={{ fontSize: '1.15rem', fontWeight: 750, marginTop: '2px' }} className="tabular">
                {formatDeNumber(totalKm, 1)} km
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {trips.length} aufgezeichnete Fahrten
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <button
              id="btn-export-csv"
              type="button"
              className="btn btn-sm"
              onClick={handleExportCsv}
            >
              <Download size={14} />
              CSV
            </button>
            <button
              id="btn-open-heatmap"
              type="button"
              className="btn btn-sm"
              onClick={() => setHeatmapOpen(true)}
            >
              <Map size={14} />
              Karte
            </button>
          </div>
        </div>
      </section>

      {/* Clean Filter Strip */}
      <div className="segmented-scroll">
        {(['Alle', 'Arbeitsweg', 'Privat', 'Dienstlich', 'Urlaub'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            className={`seg-btn ${filterCat === cat ? 'active' : ''}`}
            onClick={() => setFilterCat(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Tidy Trip List (Tap any trip to open full details & route map) */}
      <section className="card">
        {filteredTrips.length === 0 ? (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>
            Keine Fahrten in dieser Kategorie vorhanden.
          </p>
        ) : (
          <div className="list-stack">
            {filteredTrips.map((trip) => (
              <div
                key={trip.id}
                className="list-row list-row-clickable"
                onClick={() => setDetailTripId(trip.id)}
                role="button"
                tabIndex={0}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 680,
                      fontSize: '0.92rem',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {trip.startLabel} → {trip.endLabel}
                  </div>
                  <div
                    style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '2px' }}
                    className="tabular"
                  >
                    {new Date(trip.dateIso).toLocaleDateString('de-DE')} ·{' '}
                    <strong>{formatDeNumber(trip.distanceKm, 1)} km</strong> ·{' '}
                    {Math.round(trip.durationMin)} Min · {formatDeNumber(trip.estimatedLPer100Km, 1)} L/100
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  <span
                    className={`chip ${
                      trip.score.overall >= 85
                        ? 'chip-emerald'
                        : trip.score.overall >= 72
                          ? 'chip-amber'
                          : 'chip-crimson'
                    }`}
                  >
                    {trip.score.overall}
                  </span>
                  <ChevronRight size={16} color="var(--text-muted)" />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Single Trip Detail Bottom Sheet */}
      {detailTrip && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailTripId(null)}
        >
          <div className="modal-sheet form-stack" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: '2px' }}>
              <div style={{ minWidth: 0 }}>
                <span className="eyebrow">
                  {new Date(detailTrip.dateIso).toLocaleString('de-DE', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
                <h3 className="card-title" style={{ marginTop: '2px' }}>
                  {detailTrip.startLabel} → {detailTrip.endLabel}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDetailTripId(null)}
                aria-label="Schließen"
              >
                <X size={16} />
              </button>
            </div>

            <OfflineRouteSvg routes={[detailTrip.points]} />

            <div className="stat-pair">
              <div className="stat-tile">
                <span className="eyebrow">Strecke & Tempo</span>
                <div className="stat-tile-val">{formatDeNumber(detailTrip.distanceKm, 1)} km</div>
                <div className="stat-tile-sub">
                  Ø {Math.round(detailTrip.avgSpeedKmh)} · Max {detailTrip.maxSpeedKmh} km/h
                </div>
              </div>
              <div className="stat-tile">
                <span className="eyebrow">Verbrauch & Kosten</span>
                <div className="stat-tile-val">
                  {formatDeNumber(detailTrip.estimatedLPer100Km, 1)} L/100
                </div>
                <div className="stat-tile-sub">
                  {formatDeNumber(detailTrip.fuelCostEur, 2)} € Sprit · Score {detailTrip.score.overall}
                </div>
              </div>
            </div>

            {/* Clean 5-Pillar Score Bars */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
              {[
                { label: 'Bremsen', val: detailTrip.score.braking },
                { label: 'Beschleunigung', val: detailTrip.score.acceleration },
                { label: 'Kurven', val: detailTrip.score.cornering },
                { label: 'Gleichmäßigkeit', val: detailTrip.score.smoothness },
                { label: 'Eco & Warmfahren', val: detailTrip.score.ecoAndPauses },
              ].map((p) => (
                <div key={p.label} style={{ display: 'grid', gridTemplateColumns: '115px 1fr 34px', alignItems: 'center', gap: '8px', fontSize: '0.78rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>{p.label}</span>
                  <div className="bar-track" style={{ height: '7px' }}>
                    <div
                      className={`bar-fill ${p.val < 80 ? 'bar-fill-amber' : ''}`}
                      style={{ width: `${p.val}%` }}
                    />
                  </div>
                  <strong className="tabular" style={{ textAlign: 'right' }}>{p.val}</strong>
                </div>
              ))}
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="detail-cat">Kategorie</label>
                <select
                  id="detail-cat"
                  className="input"
                  value={detailTrip.category}
                  onChange={(e) =>
                    onUpdateTripCategory(detailTrip.id, e.target.value as TripCategory)
                  }
                >
                  <option value="Arbeitsweg">Arbeitsweg</option>
                  <option value="Privat">Privat</option>
                  <option value="Dienstlich">Dienstlich</option>
                  <option value="Urlaub">Urlaub</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="detail-note">Notiz</label>
                <input
                  id="detail-note"
                  className="input"
                  type="text"
                  placeholder="Optional..."
                  value={detailTrip.notes}
                  onChange={(e) => onUpdateTripNote(detailTrip.id, e.target.value)}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              style={{ color: '#fda4af', borderColor: 'rgba(244, 63, 94, 0.3)' }}
              onClick={() => {
                onDeleteTrip(detailTrip.id);
                setDetailTripId(null);
              }}
            >
              <Trash2 size={14} />
              Fahrt löschen
            </button>
          </div>
        </div>
      )}

      {/* Heatmap Modal Sheet */}
      {heatmapOpen && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setHeatmapOpen(false)}
        >
          <div className="modal-sheet form-stack" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: '2px' }}>
              <div>
                <h3 className="card-title">Alle Routen (Offline-Heatmap)</h3>
                <p className="card-sub">{trips.length} gespeicherte Strecken</p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setHeatmapOpen(false)}
                aria-label="Schließen"
              >
                <X size={16} />
              </button>
            </div>
            <OfflineRouteSvg routes={trips.map((t) => t.points)} showPins={false} />
          </div>
        </div>
      )}
    </div>
  );
};
