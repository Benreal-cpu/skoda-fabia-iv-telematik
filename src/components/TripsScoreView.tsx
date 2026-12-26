import React, { useMemo, useState } from 'react';
import {
  Download,
  Map,
  Trophy,
  Trash2,
  Briefcase,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type { FuelAnalytics } from '../utils/telemetry';
import { exportTripsCsv, formatDeNumber } from '../utils/telemetry';
import type { TripCategory, TripRecord } from '../types';

interface TripsScoreViewProps {
  trips: TripRecord[];
  fuelAnalytics: FuelAnalytics;
  onUpdateTripCategory: (tripId: string, category: TripCategory) => void;
  onUpdateTripNote: (tripId: string, notes: string) => void;
  onDeleteTrip: (tripId: string) => void;
}

type ColorCodingMode = 'speed' | 'gforce' | 'eco';

export const TripsScoreView: React.FC<TripsScoreViewProps> = ({
  trips,
  fuelAnalytics,
  onUpdateTripCategory,
  onUpdateTripNote,
  onDeleteTrip,
}) => {
  const [selectedTripId, setSelectedTripId] = useState<string>(trips[0]?.id ?? '');
  const [filterCat, setFilterCat] = useState<'Alle' | TripCategory>('Alle');
  const [mapViewMode, setMapViewMode] = useState<'single' | 'heatmap'>('single');
  const [colorMode, setColorMode] = useState<ColorCodingMode>('speed');

  const selectedTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) ?? trips[0] ?? null,
    [trips, selectedTripId]
  );

  const filteredTrips = useMemo(
    () => (filterCat === 'Alle' ? trips : trips.filter((t) => t.category === filterCat)),
    [trips, filterCat]
  );

  // Aggregate Telematics Score across all trips
  const avgScore = useMemo(() => {
    if (trips.length === 0) {
      return {
        overall: 100,
        acceleration: 100,
        braking: 100,
        cornering: 100,
        smoothness: 100,
        ecoAndPauses: 100,
      };
    }
    const sum = trips.reduce(
      (acc, t) => ({
        overall: acc.overall + t.score.overall,
        acceleration: acc.acceleration + t.score.acceleration,
        braking: acc.braking + t.score.braking,
        cornering: acc.cornering + t.score.cornering,
        smoothness: acc.smoothness + t.score.smoothness,
        ecoAndPauses: acc.ecoAndPauses + t.score.ecoAndPauses,
      }),
      { overall: 0, acceleration: 0, braking: 0, cornering: 0, smoothness: 0, ecoAndPauses: 0 }
    );
    const n = trips.length;
    return {
      overall: Math.round(sum.overall / n),
      acceleration: Math.round(sum.acceleration / n),
      braking: Math.round(sum.braking / n),
      cornering: Math.round(sum.cornering / n),
      smoothness: Math.round(sum.smoothness / n),
      ecoAndPauses: Math.round(sum.ecoAndPauses / n),
    };
  }, [trips]);

  // Commute comparison
  const commuteTrips = useMemo(
    () => trips.filter((t) => t.category === 'Arbeitsweg'),
    [trips]
  );

  // Gamification Badges
  const badges = useMemo(() => {
    const hasUnder5L = trips.some((t) => t.distanceKm >= 10 && t.estimatedLPer100Km < 5.0);
    const hasHighScoreStreak = trips.filter((t) => t.score.overall >= 90).length >= 3;
    const has900KmTank = fuelAnalytics.fullTankPotentialKm >= 900;
    const maxElev = trips.reduce((m, t) => Math.max(m, t.elevationGainM), 0);
    return [
      {
        id: 'b-tank',
        title: '50L-Langstrecken-Ass',
        desc: `Reichweiten-Potenzial ${fuelAnalytics.fullTankPotentialKm} km (Ziel: 900+ km)`,
        unlocked: has900KmTank,
      },
      {
        id: 'b-eco',
        title: 'Unter-5-Liter-Pilot',
        desc: 'Etappe ab 10 km unter 5,0 L/100 km absolviert',
        unlocked: hasUnder5L,
      },
      {
        id: 'b-smooth',
        title: 'Samtpfote (Score 90+)',
        desc: 'Mindestens 3 Fahrten mit Telematik-Score ≥ 90',
        unlocked: hasHighScoreStreak,
      },
      {
        id: 'b-climb',
        title: 'Pass-Bezwinger',
        desc: `Höchster Anstieg einer Fahrt: ${maxElev} Höhenmeter`,
        unlocked: maxElev >= 300,
      },
    ];
  }, [trips, fuelAnalytics.fullTankPotentialKm]);

  const handleDownloadCsv = () => {
    const csv = exportTripsCsv(filteredTrips);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fabia-iv-fahrtenbuch-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Offline Vector Route Projection Helper
  const projectedMap = useMemo(() => {
    const sourceRoutes =
      mapViewMode === 'heatmap'
        ? trips.map((t) => t.points).filter((pts) => pts.length > 1)
        : selectedTrip && selectedTrip.points.length > 1
          ? [selectedTrip.points]
          : [];

    const allPts = sourceRoutes.flat();
    if (allPts.length < 2) return null;

    const minLat = Math.min(...allPts.map((p) => p.lat));
    const maxLat = Math.max(...allPts.map((p) => p.lat));
    const minLng = Math.min(...allPts.map((p) => p.lng));
    const maxLng = Math.max(...allPts.map((p) => p.lng));

    const latSpan = Math.max(0.004, maxLat - minLat);
    const lngSpan = Math.max(0.004, maxLng - minLng);

    const W = 520;
    const H = 230;
    const pad = 26;

    const project = (lat: number, lng: number) => {
      const x = pad + ((lng - minLng) / lngSpan) * (W - pad * 2);
      const y = H - pad - ((lat - minLat) / latSpan) * (H - pad * 2);
      return { x, y };
    };

    return { sourceRoutes, project, W, H };
  }, [trips, selectedTrip, mapViewMode]);

  const getSegmentColor = (speed: number, gLong: number, gLat: number) => {
    if (colorMode === 'speed') {
      if (speed > 130) return 'var(--crimson)';
      if (speed > 95) return 'var(--amber)';
      return 'var(--emerald)';
    }
    if (colorMode === 'gforce') {
      const g = Math.hypot(gLong, gLat);
      if (g > 0.38) return 'var(--crimson)';
      if (g > 0.22) return 'var(--amber)';
      return 'var(--emerald)';
    }
    // eco
    if (speed > 125 || gLong > 0.25) return 'var(--amber)';
    if (gLong < -0.38) return 'var(--crimson)';
    return 'var(--emerald-bright)';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Overall 5-Pillar Telematics Score */}
      <section className="panel">
        <div
          className="panel-header"
          style={{ alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}
        >
          <div>
            <span className="eyebrow">100 % Privat auf deinem Gerät · Keine Versicherung</span>
            <h2 className="panel-title" style={{ fontSize: '1.16rem', marginTop: '3px' }}>
              Dein Fabia-Telematik-Score ({trips.length} Fahrten)
            </h2>
            <p className="panel-desc">
              Fahrstil-Einstufung:{' '}
              <strong
                style={{
                  color:
                    avgScore.overall >= 88
                      ? 'var(--emerald-bright)'
                      : avgScore.overall >= 75
                        ? 'var(--amber)'
                        : 'var(--crimson)',
                }}
              >
                {avgScore.overall >= 90
                  ? 'Exzellent · TSI-Schonend'
                  : avgScore.overall >= 80
                    ? 'Souverän & Effizient'
                    : 'Dynamisch · Sparpotenzial'}
              </strong>
            </p>
          </div>

          {/* Radial SVG Score Ring */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <svg width="78" height="78" viewBox="0 0 78 78" aria-label={`Score ${avgScore.overall} von 100`}>
              <circle
                cx="39"
                cy="39"
                r="32"
                fill="hsla(212, 36%, 4%, 0.9)"
                stroke="hsl(212, 22%, 14%)"
                strokeWidth="6.5"
              />
              <circle
                cx="39"
                cy="39"
                r="32"
                fill="none"
                stroke={
                  avgScore.overall >= 88
                    ? 'var(--emerald-bright)'
                    : avgScore.overall >= 75
                      ? 'var(--amber)'
                      : 'var(--crimson)'
                }
                strokeWidth="6.5"
                strokeLinecap="round"
                strokeDasharray={`${(avgScore.overall / 100) * 201.06} 201.06`}
                transform="rotate(-90 39 39)"
              />
              <text
                x="39"
                y="41"
                textAnchor="middle"
                fill="var(--text-primary)"
                fontSize="20"
                fontWeight="820"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {avgScore.overall}
              </text>
              <text
                x="39"
                y="54"
                textAnchor="middle"
                fill="var(--text-muted)"
                fontSize="8.5"
                fontWeight="700"
              >
                / 100
              </text>
            </svg>
          </div>
        </div>

        <div className="metrics-row-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
          {[
            { label: 'Voraussch. Bremsen', val: avgScore.braking },
            { label: 'Sanfte Beschl.', val: avgScore.acceleration },
            { label: 'Kurvendynamik', val: avgScore.cornering },
            { label: 'Gleichmäßigkeit', val: avgScore.smoothness },
            { label: 'Eco & Warmfahren', val: avgScore.ecoAndPauses },
          ].map((pillar) => (
            <div key={pillar.label} className="metric-box">
              <span className="eyebrow">{pillar.label}</span>
              <div className="metric-value">
                {pillar.val}
                <span className="metric-unit">Pkt</span>
              </div>
              <div className="bar-track" style={{ height: '6px', marginTop: '4px' }}>
                <div
                  className={`bar-fill ${pillar.val < 80 ? 'bar-fill-amber' : ''}`}
                  style={{ width: `${pillar.val}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Offline Vector Route Map, Heatmap & Speed/Elevation Chart */}
      <section className="panel">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            marginBottom: '12px',
          }}
        >
          <div>
            <h3 className="panel-title">
              {mapViewMode === 'heatmap'
                ? 'Offline-Reise-Heatmap (Alle Strecken)'
                : selectedTrip
                  ? `Routen-Telemetrie: ${selectedTrip.startLabel} → ${selectedTrip.endLabel}`
                  : 'Routen-Telemetrie'}
            </h3>
            <p className="panel-desc">
              Vektor-Rendering funktioniert 100 % offline ohne externe Kartendienste
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            <button
              id="btn-map-single"
              type="button"
              className={`seg-btn ${mapViewMode === 'single' ? 'active' : ''}`}
              onClick={() => setMapViewMode('single')}
            >
              Einzelfahrt
            </button>
            <button
              id="btn-map-heatmap"
              type="button"
              className={`seg-btn ${mapViewMode === 'heatmap' ? 'active' : ''}`}
              onClick={() => setMapViewMode('heatmap')}
            >
              Gesamt-Heatmap
            </button>
          </div>
        </div>

        {mapViewMode === 'single' && (
          <div className="segmented" style={{ marginBottom: '10px' }}>
            <button
              type="button"
              className={`seg-btn ${colorMode === 'speed' ? 'active' : ''}`}
              onClick={() => setColorMode('speed')}
            >
              Farbe: Geschwindigkeit
            </button>
            <button
              type="button"
              className={`seg-btn ${colorMode === 'gforce' ? 'active' : ''}`}
              onClick={() => setColorMode('gforce')}
            >
              Farbe: G-Kraft / Bremsen
            </button>
            <button
              type="button"
              className={`seg-btn ${colorMode === 'eco' ? 'active' : ''}`}
              onClick={() => setColorMode('eco')}
            >
              Farbe: Eco-Effizienz
            </button>
          </div>
        )}

        <div
          style={{
            background: 'var(--bg-oled)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-md)',
            padding: '10px',
          }}
        >
          {!projectedMap ? (
            <div
              style={{
                height: '180px',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--text-secondary)',
                fontSize: '0.85rem',
              }}
            >
              Starte eine Fahrt im Cockpit, um GPS-Spur und G-Kraft-Punkte aufzuzeichnen.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${projectedMap.W} ${projectedMap.H}`}
              style={{ width: '100%', height: 'auto', maxHeight: '250px', display: 'block' }}
              aria-label="Offline GPS Routenkarte"
            >
              {mapViewMode === 'heatmap'
                ? projectedMap.sourceRoutes.map((pts, idx) => {
                    const poly = pts
                      .map((p) => {
                        const { x, y } = projectedMap.project(p.lat, p.lng);
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                    return (
                      <polyline
                        key={idx}
                        fill="none"
                        stroke="hsla(154, 86%, 50%, 0.55)"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={poly}
                      />
                    );
                  })
                : selectedTrip &&
                  selectedTrip.points.map((pt, i) => {
                    if (i === 0) return null;
                    const prev = selectedTrip.points[i - 1];
                    const a = projectedMap.project(prev.lat, prev.lng);
                    const b = projectedMap.project(pt.lat, pt.lng);
                    return (
                      <line
                        key={i}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={getSegmentColor(pt.speedKmh, pt.gLong, pt.gLat)}
                        strokeWidth="4.2"
                        strokeLinecap="round"
                      />
                    );
                  })}

              {/* Start / Finish & Event Pins for Single Trip */}
              {mapViewMode === 'single' && selectedTrip && selectedTrip.points.length > 1 && (
                <>
                  {(() => {
                    const start = projectedMap.project(
                      selectedTrip.points[0].lat,
                      selectedTrip.points[0].lng
                    );
                    const end = projectedMap.project(
                      selectedTrip.points[selectedTrip.points.length - 1].lat,
                      selectedTrip.points[selectedTrip.points.length - 1].lng
                    );
                    return (
                      <>
                        <circle cx={start.x} cy={start.y} r="6" fill="var(--sky)" />
                        <text x={start.x + 9} y={start.y + 4} fill="var(--sky)" fontSize="11" fontWeight="700">
                          Start
                        </text>
                        <circle cx={end.x} cy={end.y} r="6" fill="var(--emerald-bright)" />
                        <text
                          x={end.x + 9}
                          y={end.y + 4}
                          fill="var(--emerald-bright)"
                          fontSize="11"
                          fontWeight="700"
                        >
                          Ziel
                        </text>
                      </>
                    );
                  })()}

                  {selectedTrip.events.map((ev) => {
                    const pos = projectedMap.project(ev.lat, ev.lng);
                    return (
                      <g key={ev.id}>
                        <circle cx={pos.x} cy={pos.y} r="7" fill="var(--crimson)" />
                        <text
                          x={pos.x}
                          y={pos.y - 11}
                          textAnchor="middle"
                          fill="var(--amber)"
                          fontSize="10.5"
                          fontWeight="700"
                        >
                          {ev.label}
                        </text>
                      </g>
                    );
                  })}
                </>
              )}
            </svg>
          )}
        </div>

        {/* Speed & Elevation Profile of Selected Trip */}
        {mapViewMode === 'single' && selectedTrip && selectedTrip.points.length > 2 && (
          <div style={{ marginTop: '12px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.76rem',
                color: 'var(--text-secondary)',
                marginBottom: '6px',
              }}
              className="tabular"
            >
              <span>Geschwindigkeits- & Höhenprofil (Grün = km/h · Blau = Höhe m ü. NN)</span>
              <span>
                Spitze {selectedTrip.maxSpeedKmh} km/h · +{selectedTrip.elevationGainM} hm
              </span>
            </div>
            <svg
              viewBox="0 0 520 96"
              style={{
                width: '100%',
                height: '88px',
                background: 'var(--bg-surface-1)',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {(() => {
                const pts = selectedTrip.points;
                const maxV = Math.max(120, ...pts.map((p) => p.speedKmh));
                const minA = Math.min(...pts.map((p) => p.alt));
                const maxA = Math.max(minA + 30, ...pts.map((p) => p.alt));

                const speedPoly = pts
                  .map((p, idx) => {
                    const x = 10 + (idx / (pts.length - 1)) * 500;
                    const y = 86 - (p.speedKmh / maxV) * 72;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');

                const altPoly = pts
                  .map((p, idx) => {
                    const x = 10 + (idx / (pts.length - 1)) * 500;
                    const y = 86 - ((p.alt - minA) / (maxA - minA)) * 66;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');

                return (
                  <>
                    <polyline
                      fill="none"
                      stroke="hsla(198, 86%, 56%, 0.45)"
                      strokeWidth="2"
                      strokeDasharray="4 3"
                      points={altPoly}
                    />
                    <polyline
                      fill="none"
                      stroke="var(--emerald)"
                      strokeWidth="2.5"
                      points={speedPoly}
                    />
                  </>
                );
              })()}
            </svg>
          </div>
        )}
      </section>

      {/* Commute Comparison & Badges */}
      <div className="two-col-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Pendel-Analyse (Arbeitsweg)</h3>
              <p className="panel-desc">Automatischer Vergleich deiner Pendelfahrten</p>
            </div>
            <Briefcase size={18} color="var(--sky)" />
          </div>

          {commuteTrips.length === 0 ? (
            <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
              Markiere Fahrten als „Arbeitsweg“, um Fahrzeit, Standzeit und Verbrauch zu vergleichen.
            </p>
          ) : (
            <div className="metrics-row">
              <div className="metric-box">
                <span className="eyebrow">Ø Pendeldauer</span>
                <div className="metric-value">
                  {formatDeNumber(
                    commuteTrips.reduce((s, t) => s + t.durationMin, 0) / commuteTrips.length,
                    1
                  )}
                  <span className="metric-unit">Min</span>
                </div>
                <span className="metric-sub">
                  Ø Ampel/Stau:{' '}
                  {formatDeNumber(
                    commuteTrips.reduce((s, t) => s + t.idleMin, 0) / commuteTrips.length,
                    1
                  )}{' '}
                  Min
                </span>
              </div>
              <div className="metric-box">
                <span className="eyebrow">Ø Pendelverbrauch</span>
                <div className="metric-value">
                  {formatDeNumber(
                    commuteTrips.reduce((s, t) => s + t.estimatedLPer100Km, 0) /
                      commuteTrips.length,
                    2
                  )}
                  <span className="metric-unit">L/100</span>
                </div>
                <span className="metric-sub">
                  Ø Kosten:{' '}
                  {formatDeNumber(
                    commuteTrips.reduce((s, t) => s + t.fuelCostEur, 0) / commuteTrips.length,
                    2
                  )}{' '}
                  € / Weg
                </span>
              </div>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Fabia-Challenges & Abzeichen</h3>
              <p className="panel-desc">Langzeit-Meilensteine mit deinem 50L-Fabia</p>
            </div>
            <Trophy size={18} color="var(--amber)" />
          </div>

          <div className="list-stack">
            {badges.map((b) => (
              <div key={b.id} className="list-row" style={{ padding: '9px 0' }}>
                <div>
                  <div style={{ fontWeight: 650, fontSize: '0.85rem' }}>{b.title}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{b.desc}</div>
                </div>
                <span className={`chip ${b.unlocked ? 'chip-emerald' : ''}`}>
                  {b.unlocked ? (
                    <>
                      <CheckCircle2 size={13} /> Aktiv
                    </>
                  ) : (
                    'Offen'
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Digital Logbook (Fahrtenbuch) + CSV Export */}
      <section className="panel">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '14px',
          }}
        >
          <div>
            <h3 className="panel-title">Digitales Fahrtenbuch ({filteredTrips.length})</h3>
            <p className="panel-desc">
              Antippen, um Route oben auf der Karte zu inspizieren · CSV-Export für Excel/Steuer
            </p>
          </div>
          <button
            id="btn-export-csv"
            type="button"
            className="btn btn-sm"
            onClick={handleDownloadCsv}
          >
            <Download size={15} />
            CSV exportieren
          </button>
        </div>

        <div className="segmented" style={{ marginBottom: '12px' }}>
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

        {filteredTrips.length === 0 ? (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Keine Fahrten in dieser Kategorie gespeichert.
          </p>
        ) : (
          <div className="list-stack">
            {filteredTrips.map((trip) => {
              const isSelected = selectedTrip?.id === trip.id;
              return (
                <div
                  key={trip.id}
                  className="list-row"
                  style={{
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    gap: '8px',
                    padding: '13px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: isSelected ? 'hsla(154, 82%, 44%, 0.06)' : 'transparent',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <div
                      onClick={() => {
                        setSelectedTripId(trip.id);
                        setMapViewMode('single');
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      <div style={{ fontWeight: 680, fontSize: '0.92rem' }}>
                        {trip.startLabel} → {trip.endLabel}
                      </div>
                      <div
                        style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}
                        className="tabular"
                      >
                        {new Date(trip.dateIso).toLocaleString('de-DE', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}{' '}
                        · <strong>{formatDeNumber(trip.distanceKm, 1)} km</strong> ·{' '}
                        {Math.round(trip.durationMin)} Min · Ø{' '}
                        {formatDeNumber(trip.estimatedLPer100Km, 1)} L/100 km
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        className={`chip ${
                          trip.score.overall >= 88
                            ? 'chip-emerald'
                            : trip.score.overall >= 75
                              ? 'chip-amber'
                              : 'chip-crimson'
                        }`}
                      >
                        Score {trip.score.overall}
                      </span>
                      <span className="chip tabular">
                        {formatDeNumber(trip.fuelCostEur, 2)} € Sprit ({formatDeNumber(trip.fullCostEur, 2)} € Voll)
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setSelectedTripId(trip.id);
                          setMapViewMode('single');
                        }}
                        title="Auf Karte zeigen"
                      >
                        <Map size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onDeleteTrip(trip.id)}
                        title="Fahrt löschen"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <select
                      aria-label="Kategorie ändern"
                      className="input"
                      style={{ minHeight: '34px', padding: '4px 10px', fontSize: '0.78rem' }}
                      value={trip.category}
                      onChange={(e) =>
                        onUpdateTripCategory(trip.id, e.target.value as TripCategory)
                      }
                    >
                      <option value="Arbeitsweg">Arbeitsweg</option>
                      <option value="Privat">Privat</option>
                      <option value="Dienstlich">Dienstlich</option>
                      <option value="Urlaub">Urlaub</option>
                    </select>

                    <input
                      aria-label="Fahrtnotiz"
                      className="input"
                      style={{
                        minHeight: '34px',
                        padding: '4px 10px',
                        fontSize: '0.78rem',
                        flex: '1 1 200px',
                      }}
                      type="text"
                      placeholder="Notiz für Fahrtenbuch..."
                      value={trip.notes}
                      onChange={(e) => onUpdateTripNote(trip.id, e.target.value)}
                    />

                    {trip.events.length > 0 && (
                      <span className="chip chip-amber">
                        <AlertTriangle size={12} /> {trip.events.length} Ereignis
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
