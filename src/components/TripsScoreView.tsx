import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Box,
  ChevronRight,
  Download,
  FileText,
  Map,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  TRASH_RETENTION_DAYS,
  exportTripsCsv,
  formatDeNumber,
  shareOrDownloadFile,
} from '../utils/telemetry';
import {
  buildLogbookPdfBytes,
  buildMonthlySummary,
  compareTrips,
  exportTripsGpx,
} from '../utils/exports';
import { detectTripCurves, detectTripStops } from '../utils/intelligence';
import type { RoutePoint, TrashedTrip, TripCategory, TripRecord } from '../types';
import { TripPointCloud3D } from './TripPointCloud3D';

interface TripsScoreViewProps {
  vehicleName: string;
  trips: TripRecord[];
  trashedTrips: TrashedTrip[];
  onUpdateTripCategory: (tripId: string, category: TripCategory) => void;
  onUpdateTripNote: (tripId: string, notes: string) => void;
  onDeleteTrip: (tripId: string) => void;
  onRestoreTrashedTrip: (tripId: string) => void;
  onDeleteTrashedPermanently: (tripId: string) => void;
  onEmptyTrash: () => void;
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
          stroke={validRoutes.length > 1 ? 'rgba(52, 211, 153, 0.38)' : '#10b981'}
          strokeWidth={validRoutes.length > 1 ? '3.5' : '4'}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={validRoutes.length > 1 ? { mixBlendMode: 'screen' } : undefined}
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

const ComparisonSpeedChart: React.FC<{ seriesA: number[]; seriesB: number[] }> = ({
  seriesA,
  seriesB,
}) => {
  const maxSpd = Math.max(40, ...seriesA, ...seriesB);
  const W = 440;
  const H = 135;
  const pad = 16;
  const toPts = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = pad + (i / Math.max(1, arr.length - 1)) * (W - pad * 2);
        const y = H - pad - (v / maxSpd) * (H - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{
        width: '100%',
        height: 'auto',
        background: 'var(--bg)',
        borderRadius: '14px',
        border: '1px solid var(--border)',
      }}
    >
      <line x1={pad} y1={H / 2} x2={W - pad} y2={H / 2} stroke="rgba(255,255,255,0.06)" />
      <polyline
        fill="none"
        stroke="#34d399"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={toPts(seriesA)}
      />
      <polyline
        fill="none"
        stroke="#38bdf8"
        strokeWidth="3"
        strokeDasharray="6 4"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={toPts(seriesB)}
      />
      <text x={pad} y={14} fill="#34d399" fontSize="10" fontWeight="600">
        Fahrt A (durchgezogen)
      </text>
      <text x={pad + 150} y={14} fill="#38bdf8" fontSize="10" fontWeight="600">
        Fahrt B (gestrichelt)
      </text>
    </svg>
  );
};

export const TripsScoreView: React.FC<TripsScoreViewProps> = ({
  vehicleName,
  trips,
  trashedTrips,
  onUpdateTripCategory,
  onUpdateTripNote,
  onDeleteTrip,
  onRestoreTrashedTrip,
  onDeleteTrashedPermanently,
  onEmptyTrash,
}) => {
  const [filterCat, setFilterCat] = useState<'Alle' | TripCategory>('Alle');
  const [selectedMonth, setSelectedMonth] = useState<string>('Alle');
  const [detailTripId, setDetailTripId] = useState<string | null>(null);
  const [detailViewMode, setDetailViewMode] = useState<'3d' | '2d'>('3d');
  const [heatmapOpen, setHeatmapOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareAId, setCompareAId] = useState<string>('');
  const [compareBId, setCompareBId] = useState<string>('');
  const [renderNowMs] = useState(() => Date.now());

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    trips.forEach((t) => set.add(t.dateIso.slice(0, 7)));
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [trips]);

  const filteredTrips = useMemo(() => {
    return trips.filter((t) => {
      if (filterCat !== 'Alle' && t.category !== filterCat) return false;
      if (selectedMonth !== 'Alle' && t.dateIso.slice(0, 7) !== selectedMonth) return false;
      return true;
    });
  }, [trips, filterCat, selectedMonth]);

  const monthlySummaries = useMemo(
    () => buildMonthlySummary(trips, selectedMonth === 'Alle' ? undefined : selectedMonth),
    [trips, selectedMonth]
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

  const comparison = useMemo(() => {
    if (trips.length < 2) return null;
    const tA = trips.find((t) => t.id === compareAId) ?? trips[0];
    const tB = trips.find((t) => t.id === compareBId && t.id !== tA.id) ?? trips.find((t) => t.id !== tA.id) ?? trips[1];
    return compareTrips(tA, tB);
  }, [trips, compareAId, compareBId]);

  const handleExportCsv = () => {
    const csv = exportTripsCsv(filteredTrips);
    const filename = `telematik-fahrten-${new Date().toISOString().slice(0, 10)}.csv`;
    void shareOrDownloadFile(filename, csv, 'text/csv;charset=utf-8');
  };

  const handleExportGpx = (list: TripRecord[], labelSuffix = 'alle') => {
    const gpx = exportTripsGpx(list);
    const filename = `telematik-${labelSuffix}-${new Date().toISOString().slice(0, 10)}.gpx`;
    void shareOrDownloadFile(filename, gpx, 'application/gpx+xml;charset=utf-8');
  };

  const handleExportPdf = () => {
    const monthLabel =
      selectedMonth === 'Alle'
        ? 'Gesamt'
        : new Date(`${selectedMonth}-01`).toLocaleDateString('de-DE', {
            month: 'long',
            year: 'numeric',
          });
    const pdfBytes = buildLogbookPdfBytes(vehicleName || 'Fahrzeug', filteredTrips, monthLabel);
    const filename = `telematik-fahrtenbuch-${selectedMonth.toLowerCase()}.pdf`;
    void shareOrDownloadFile(filename, pdfBytes, 'application/pdf');
  };

  const formatTripLabel = (t: TripRecord) =>
    `${new Date(t.dateIso).toLocaleDateString('de-DE', {
      day: '2-digit',
      month: '2-digit',
    })} ${new Date(t.dateIso).toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    })} · ${formatDeNumber(t.distanceKm, 1)} km`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="card form-stack">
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {trips.length >= 2 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const commute = trips.filter((t) => t.category === 'Arbeitsweg');
                  const pool = commute.length >= 2 ? commute : trips;
                  setCompareAId(pool[0].id);
                  setCompareBId(pool[1].id);
                  setCompareOpen(true);
                }}
              >
                <ArrowLeftRight size={13} />
                Vergleich
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setTrashOpen(true)}
            >
              <Trash2 size={13} />
              Papierkorb{trashedTrips.length > 0 ? ` (${trashedTrips.length})` : ''}
            </button>
          </div>
        </div>

        {/* Export Row (CSV / GPX / PDF + Heatmap) */}
        {trips.length > 0 && (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
              <Download size={13} />
              CSV
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => handleExportGpx(filteredTrips, selectedMonth.toLowerCase())}
            >
              <Download size={13} />
              GPX
            </button>
            <button type="button" className="btn btn-sm" onClick={handleExportPdf}>
              <FileText size={13} />
              PDF
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setHeatmapOpen(true)}>
              <Map size={13} />
              Netz
            </button>
          </div>
        )}
      </section>

      {/* Monthly Overview by Category */}
      {monthlySummaries.length > 0 && (
        <section className="card form-stack">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="card-title">Monatsübersicht</h2>
              <p className="card-sub">Nach Kategorie aufgeteilt (Basis für PDF/CSV)</p>
            </div>
            {availableMonths.length > 1 && (
              <select
                className="input"
                style={{ width: 'auto', minHeight: '34px', padding: '0 10px', fontSize: '0.78rem' }}
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
              >
                <option value="Alle">Alle Monate</option>
                {availableMonths.map((mk) => (
                  <option key={mk} value={mk}>
                    {new Date(`${mk}-01`).toLocaleDateString('de-DE', {
                      month: 'short',
                      year: 'numeric',
                    })}
                  </option>
                ))}
              </select>
            )}
          </div>
          {monthlySummaries.slice(0, 1).map((ms) => (
            <div key={ms.monthKey} className="list-stack">
              {ms.byCategory.map((c) => (
                <div key={c.category} className="list-row" style={{ padding: '10px 12px' }}>
                  <div>
                    <div style={{ fontWeight: 640, fontSize: '0.86rem' }}>{c.category}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-2)' }}>
                      {c.trips} {c.trips === 1 ? 'Fahrt' : 'Fahrten'} · {c.durationMin} Min
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }} className="tabular">
                    <div style={{ fontWeight: 680, fontSize: '0.88rem' }}>
                      {formatDeNumber(c.km, 1)} km
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-2)' }}>
                      {formatDeNumber(c.fuelCostEur, 2)} €
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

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
                  <div
                    style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginTop: '2px' }}
                    className="tabular"
                  >
                    {Math.round(trip.durationMin)} Min · Ø {Math.round(trip.avgSpeedKmh)} km/h
                  </div>
                  <div
                    style={{ fontSize: '0.72rem', color: 'var(--text-3)', marginTop: '2px' }}
                  >
                    {trip.category}
                    {trip.tireSeason ? ` · ${trip.tireSeason}reifen` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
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
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ minHeight: '30px', padding: '0 8px', color: 'var(--text-3)' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteTrip(trip.id);
                    }}
                    aria-label="In Papierkorb"
                  >
                    <Trash2 size={13} />
                  </button>
                  <ChevronRight size={15} color="var(--text-3)" />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Trip Detail Modal */}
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
                  {detailTrip.tireSeason ? ` · ${detailTrip.tireSeason}reifen` : ''}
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

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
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
              <button
                type="button"
                className="pill-btn"
                onClick={() => handleExportGpx([detailTrip], 'fahrt')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <Download size={13} />
                GPX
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
              In 30-Tage-Papierkorb verschieben
            </button>
          </div>
        </div>
      )}

      {/* 30-Day Trash Bin Modal */}
      {trashOpen && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setTrashOpen(false)}
        >
          <div className="modal-sheet form-stack" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h3 className="card-title">Papierkorb (30 Tage)</h3>
                <p className="card-sub">
                  Gelöschte Fahrten werden nach {TRASH_RETENTION_DAYS} Tagen automatisch entfernt.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setTrashOpen(false)}
                aria-label="Schließen"
              >
                <X size={16} />
              </button>
            </div>

            {trashedTrips.length === 0 ? (
              <div className="empty-state" style={{ padding: '20px 10px' }}>
                <h3>Papierkorb ist leer</h3>
              </div>
            ) : (
              <>
                <div className="list-stack">
                  {trashedTrips.map((item) => {
                    const ageDays = Math.floor(
                      (renderNowMs - new Date(item.deletedAtIso).getTime()) / (24 * 60 * 60 * 1000)
                    );
                    const daysLeft = Math.max(0, TRASH_RETENTION_DAYS - ageDays);
                    return (
                      <div key={item.trip.id} className="list-row">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 640, fontSize: '0.88rem' }}>
                            {formatTripLabel(item.trip)}
                          </div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-2)' }}>
                            {item.trip.category} · noch {daysLeft} Tage
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onRestoreTrashedTrip(item.trip.id)}
                            aria-label="Wiederherstellen"
                          >
                            <RotateCcw size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ color: '#fca5a5' }}
                            onClick={() => onDeleteTrashedPermanently(item.trip.id)}
                            aria-label="Endgültig löschen"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: '#fca5a5' }}
                  onClick={onEmptyTrash}
                >
                  Papierkorb jetzt leeren
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Trip Comparison Modal (Arbeitsweg vs Arbeitsweg) */}
      {compareOpen && comparison && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setCompareOpen(false)}
        >
          <div className="modal-sheet form-stack" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h3 className="card-title">Fahrten-Vergleich</h3>
                <p className="card-sub">Direkter Vergleich von Dauer, Ampel-Stopps &amp; Tempo</p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setCompareOpen(false)}
                aria-label="Schließen"
              >
                <X size={16} />
              </button>
            </div>

            <div className="form-2col">
              <div className="field">
                <label htmlFor="cmp-a">Fahrt A</label>
                <select
                  id="cmp-a"
                  className="input"
                  style={{ fontSize: '0.78rem', padding: '0 8px' }}
                  value={comparison.tripA.id}
                  onChange={(e) => setCompareAId(e.target.value)}
                >
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {new Date(t.dateIso).toLocaleDateString('de-DE', {
                        day: '2-digit',
                        month: '2-digit',
                      })}{' '}
                      · {formatDeNumber(t.distanceKm, 1)} km
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="cmp-b">Fahrt B</label>
                <select
                  id="cmp-b"
                  className="input"
                  style={{ fontSize: '0.78rem', padding: '0 8px' }}
                  value={comparison.tripB.id}
                  onChange={(e) => setCompareBId(e.target.value)}
                >
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {new Date(t.dateIso).toLocaleDateString('de-DE', {
                        day: '2-digit',
                        month: '2-digit',
                      })}{' '}
                      · {formatDeNumber(t.distanceKm, 1)} km
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <ComparisonSpeedChart seriesA={comparison.seriesA} seriesB={comparison.seriesB} />

            <div className="stat-pair">
              <div className="stat-box">
                <span className="label">Zeitdifferenz</span>
                <div
                  className="stat-box-val"
                  style={{
                    color:
                      comparison.durationDiffMin < 0
                        ? 'var(--accent-bright)'
                        : comparison.durationDiffMin > 0
                          ? 'var(--amber)'
                          : 'var(--text)',
                  }}
                >
                  {comparison.durationDiffMin > 0 ? '+' : ''}
                  {formatDeNumber(comparison.durationDiffMin, 1)} Min
                </div>
                <div className="stat-box-sub">
                  A: {formatDeNumber(comparison.tripA.durationMin, 1)} m · B:{' '}
                  {formatDeNumber(comparison.tripB.durationMin, 1)} m
                </div>
              </div>
              <div className="stat-box">
                <span className="label">Ampel- / Standzeit</span>
                <div className="stat-box-val">
                  {comparison.stopsA} vs {comparison.stopsB}
                </div>
                <div className="stat-box-sub">
                  {comparison.waitSecA}s vs {comparison.waitSecB}s Wartezeit
                </div>
              </div>
            </div>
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
              <h3 className="card-title">Eigenes Streckennetz</h3>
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
