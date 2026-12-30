import React, { useMemo, useState } from 'react';
import { Box, ChevronRight, Download, Map, Trash2, X } from 'lucide-react';
import {
  exportTripsCsv,
  formatDeNumber,
  shareOrDownloadFile,
} from '../utils/telemetry';
import { detectTripCurves, detectTripStops } from '../utils/intelligence';
import type { RoutePoint, TripCategory, TripRecord } from '../types';
import { TripPointCloud3D } from './TripPointCloud3D';

interface TripsScoreViewProps {
  trips: TripRecord[];
  onUpdateTripCategory: (tripId: string, category: TripCategory) => void;
  onUpdateTripNote: (tripId: string, notes: string) => void;
  onDeleteTrip: (tripId: string) => void;
}

const OfflineRouteSvg: React.FC<{ routes: RoutePoint[][] }> = ({ routes }) => {
  const validRoutes = routes.filter((pts) => pts.length > 1);
  const allPts = validRoutes.flat();
  if (allPts.length < 2) {
    return (
      <div
        style={{
          height: '140px',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--text-3)',
          fontSize: '0.82rem',
          background: 'var(--bg)',
          borderRadius: '14px',
        }}
      >
        Keine GPS-Route vorhanden.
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

  const first = validRoutes[0];
  const start = project(first[0].lat, first[0].lng);
  const end = project(first[first.length - 1].lat, first[first.length - 1].lng);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{
        width: '100%',
        height: 'auto',
        maxHeight: '200px',
        display: 'block',
        background: 'var(--bg)',
        borderRadius: '14px',
        border: '1px solid var(--border)',
      }}
    >
      {validRoutes.map((pts, idx) => (
        <polyline
          key={idx}
          fill="none"
          stroke={validRoutes.length > 1 ? 'rgba(16, 185, 129, 0.55)' : '#10b981'}
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pts
            .map((p) => {
              const pt = project(p.lat, p.lng);
              return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
            })
            .join(' ')}
        />
      ))}
      {validRoutes.length === 1 && (
        <>
          <circle cx={start.x} cy={start.y} r="5.5" fill="#38bdf8" />
          <circle cx={end.x} cy={end.y} r="5.5" fill="#34d399" />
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
  const [detailViewMode, setDetailViewMode] = useState<'3d' | '2d'>('3d');
  const [heatmapOpen, setHeatmapOpen] = useState(false);

  const filteredTrips = useMemo(
    () => (filterCat === 'Alle' ? trips : trips.filter((t) => t.category === filterCat)),
    [trips, filterCat]
  );

  const detailTrip = useMemo(
    () => trips.find((t) => t.id === detailTripId) ?? null,
    [trips, detailTripId]
  );

  const detailInsights = useMemo(() => {
    if (!detailTrip) return null;
    return {
      stops: detectTripStops(detailTrip).length,
      curves: detectTripCurves(detailTrip).length,
    };
  }, [detailTrip]);

  const totalKm = useMemo(() => trips.reduce((s, t) => s + t.distanceKm, 0), [trips]);

  const scoredTrips = useMemo(
    () => trips.filter((t) => t.score.isValidForScore && t.score.overall !== null),
    [trips]
  );

  const avgScore = useMemo(() => {
    if (scoredTrips.length === 0) return null;
    return Math.round(
      scoredTrips.reduce((s, t) => s + (t.score.overall ?? 0), 0) / scoredTrips.length
    );
  }, [scoredTrips]);

  const handleExportCsv = () => {
    const csv = exportTripsCsv(filteredTrips);
    const filename = `telematik-fahrten-${new Date().toISOString().slice(0, 10)}.csv`;
    void shareOrDownloadFile(filename, csv, 'text/csv;charset=utf-8');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <svg width="64" height="64" viewBox="0 0 64 64">
              <circle cx="32" cy="32" r="26" fill="none" stroke="#252a34" strokeWidth="5.5" />
              {avgScore !== null && (
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke={
                    avgScore >= 82
                      ? 'var(--accent-bright)'
                      : avgScore >= 65
                        ? 'var(--amber)'
                        : 'var(--danger)'
                  }
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeDasharray={`${(avgScore / 100) * 163.36} 163.36`}
                  transform="rotate(-90 32 32)"
                />
              )}
              <text
                x="32"
                y="37"
                textAnchor="middle"
                fill="#f3f4f6"
                fontSize="18"
                fontWeight="740"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {avgScore !== null ? avgScore : '—'}
              </text>
            </svg>

            <div>
              <span className="label">Ø Fahr-Score</span>
              <div style={{ fontSize: '1.15rem', fontWeight: 720, marginTop: '2px' }} className="tabular">
                {formatDeNumber(totalKm, 1)} km
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                {trips.length === 0
                  ? 'Noch keine Fahrten'
                  : `${trips.length} ${trips.length === 1 ? 'Fahrt' : 'Fahrten'}`}
              </div>
            </div>
          </div>

          {trips.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
                <Download size={14} />
                CSV
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setHeatmapOpen(true)}>
                <Map size={14} />
                Karte
              </button>
            </div>
          )}
        </div>
      </section>

      {trips.length > 0 && (
        <div className="pill-scroll">
          {(['Alle', 'Arbeitsweg', 'Privat', 'Dienstlich', 'Urlaub'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              className={`pill-btn ${filterCat === cat ? 'active' : ''}`}
              onClick={() => setFilterCat(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      <section className="card">
        {filteredTrips.length === 0 ? (
          <div className="empty-state">
            <h3>Noch keine aufgezeichneten Fahrten</h3>
            <p>
              Fahrten werden ab mindestens 30 Sekunden &amp; 150 Metern echter Bewegung gespeichert
              und fair bewertet.
            </p>
          </div>
        ) : (
          <div className="list-stack">
            {filteredTrips.map((trip) => (
              <div
                key={trip.id}
                className="list-row list-row-tap"
                onClick={() => setDetailTripId(trip.id)}
                role="button"
                tabIndex={0}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.92rem' }}>
                    {new Date(trip.dateIso).toLocaleDateString('de-DE', {
                      weekday: 'short',
                      day: '2-digit',
                      month: '2-digit',
                    })}{' '}
                    · {formatDeNumber(trip.distanceKm, 1)} km
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginTop: '2px' }} className="tabular">
                    {Math.round(trip.durationMin)} Min · Ø {Math.round(trip.avgSpeedKmh)} km/h ·{' '}
                    {trip.category}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span
                    className={`chip ${
                      trip.score.overall === null
                        ? ''
                        : trip.score.overall >= 82
                          ? 'chip-ok'
                          : trip.score.overall >= 65
                            ? 'chip-warn'
                            : 'chip-bad'
                    }`}
                  >
                    {trip.score.overall !== null ? trip.score.overall : '—'}
                  </span>
                  <ChevronRight size={16} color="var(--text-3)" />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {detailTrip && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailTripId(null)}
        >
          <div className="modal-sheet form-stack" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: '2px' }}>
              <div>
                <span className="label">
                  {new Date(detailTrip.dateIso).toLocaleString('de-DE', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
                <h3 className="card-title" style={{ marginTop: '2px' }}>
                  {formatDeNumber(detailTrip.distanceKm, 2)} km · {Math.round(detailTrip.durationMin)} Min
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

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                className={`pill-btn ${detailViewMode === '3d' ? 'active' : ''}`}
                onClick={() => setDetailViewMode('3d')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <Box size={13} />
                3D-Punktwolke
              </button>
              <button
                type="button"
                className={`pill-btn ${detailViewMode === '2d' ? 'active' : ''}`}
                onClick={() => setDetailViewMode('2d')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <Map size={13} />
                2D-Route
              </button>
            </div>

            {detailViewMode === '3d' ? (
              <TripPointCloud3D
                points={detailTrip.points}
                events={detailTrip.events}
                height={250}
              />
            ) : (
              <OfflineRouteSvg routes={[detailTrip.points]} />
            )}

            {detailInsights && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <span className="chip">{detailInsights.stops} Ampel-/Stopps</span>
                <span className="chip">{detailInsights.curves} Kurven</span>
                <span className="chip">{detailTrip.points.length} Messpunkte</span>
              </div>
            )}

            <div className="stat-pair">
              <div className="stat-box">
                <span className="label">Tempo</span>
                <div className="stat-box-val">{Math.round(detailTrip.avgSpeedKmh)} km/h</div>
                <div className="stat-box-sub">Max {detailTrip.maxSpeedKmh} km/h</div>
              </div>
              <div className="stat-box">
                <span className="label">Verbrauch (Schätzung)</span>
                <div className="stat-box-val">
                  {formatDeNumber(detailTrip.estimatedLPer100Km, 1)} L/100
                </div>
                <div className="stat-box-sub">ca. {formatDeNumber(detailTrip.fuelCostEur, 2)} €</div>
              </div>
            </div>

            {detailTrip.score.isValidForScore ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[
                  { label: 'Bremsen', val: detailTrip.score.braking ?? 0 },
                  { label: 'Beschleunigung', val: detailTrip.score.acceleration ?? 0 },
                  { label: 'Kurven', val: detailTrip.score.cornering ?? 0 },
                  { label: 'Gleichmäßigkeit', val: detailTrip.score.smoothness ?? 0 },
                ].map((p) => (
                  <div
                    key={p.label}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '115px 1fr 34px',
                      alignItems: 'center',
                      gap: '10px',
                      fontSize: '0.8rem',
                    }}
                  >
                    <span style={{ color: 'var(--text-2)' }}>{p.label}</span>
                    <div className="bar-track" style={{ height: '6px' }}>
                      <div
                        className={`bar-fill ${p.val < 70 ? 'bar-fill-amber' : ''}`}
                        style={{ width: `${p.val}%` }}
                      />
                    </div>
                    <strong className="tabular" style={{ textAlign: 'right' }}>
                      {p.val}
                    </strong>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-2)', margin: 0 }}>
                {detailTrip.score.reason}
              </p>
            )}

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
                  value={detailTrip.notes}
                  onChange={(e) => onUpdateTripNote(detailTrip.id, e.target.value)}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              style={{ color: '#fca5a5' }}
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

      {heatmapOpen && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setHeatmapOpen(false)}
        >
          <div className="modal-sheet form-stack" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: '2px' }}>
              <h3 className="card-title">Alle Routen</h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setHeatmapOpen(false)}
                aria-label="Schließen"
              >
                <X size={16} />
              </button>
            </div>
            <OfflineRouteSvg routes={trips.map((t) => t.points)} />
          </div>
        </div>
      )}
    </div>
  );
};
