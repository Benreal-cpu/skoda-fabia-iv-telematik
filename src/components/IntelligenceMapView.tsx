import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Clock,
  Home,
  MapPin,
  Navigation,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  LearnedCurve,
  LearnedMapSnapshot,
  LearnedPlace,
  LearnedTrafficLight,
  PlaceKind,
  PlaceOverride,
  TripRecord,
} from '../types';
import { estimateLightGreenPctAtSlot, formatSlotLabel } from '../utils/intelligence';
import { formatDeNumber } from '../utils/telemetry';

interface IntelligenceMapViewProps {
  snapshot: LearnedMapSnapshot;
  trips: TripRecord[];
  onSavePlaceOverride: (override: PlaceOverride) => void;
}

type LayerFilter = 'all' | 'lights' | 'curves' | 'places';

type SelectedNode =
  | { type: 'light'; item: LearnedTrafficLight }
  | { type: 'curve'; item: LearnedCurve }
  | { type: 'place'; item: LearnedPlace };

export const IntelligenceMapView: React.FC<IntelligenceMapViewProps> = ({
  snapshot,
  trips,
  onSavePlaceOverride,
}) => {
  const [selectedCorridorId, setSelectedCorridorId] = useState<string | null>(null);
  const [layer, setLayer] = useState<LayerFilter>('all');
  const [timeSlot, setTimeSlot] = useState<number>(15); // 07:30 default morning commute scrub
  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [editingKind, setEditingKind] = useState<PlaceKind>('other');

  const activeCorridor = useMemo(() => {
    if (selectedCorridorId) {
      return snapshot.corridors.find((c) => c.id === selectedCorridorId) ?? snapshot.corridors[0] ?? null;
    }
    return snapshot.corridors[0] ?? null;
  }, [selectedCorridorId, snapshot.corridors]);

  // Project all GPS routes & learned features onto one clean SVG viewport
  const mapBounds = useMemo(() => {
    const pts = trips.flatMap((t) => t.points);
    if (pts.length < 2) return null;
    const minLat = Math.min(...pts.map((p) => p.lat));
    const maxLat = Math.max(...pts.map((p) => p.lat));
    const minLng = Math.min(...pts.map((p) => p.lng));
    const maxLng = Math.max(...pts.map((p) => p.lng));
    const padLat = Math.max(0.0025, (maxLat - minLat) * 0.14);
    const padLng = Math.max(0.0035, (maxLng - minLng) * 0.14);
    return {
      minLat: minLat - padLat,
      maxLat: maxLat + padLat,
      minLng: minLng - padLng,
      maxLng: maxLng + padLng,
    };
  }, [trips]);

  const W = 500;
  const H = 310;
  const project = (lat: number, lng: number) => {
    if (!mapBounds) return { x: W / 2, y: H / 2 };
    const x =
      ((lng - mapBounds.minLng) / Math.max(0.0001, mapBounds.maxLng - mapBounds.minLng)) * W;
    const y =
      H -
      ((lat - mapBounds.minLat) / Math.max(0.0001, mapBounds.maxLat - mapBounds.minLat)) * H;
    return { x, y };
  };

  const getLightColor = (greenPct: number) => {
    if (greenPct >= 65) return '#34d399';
    if (greenPct >= 38) return '#f59e0b';
    return '#ef4444';
  };

  const openPlaceEditor = (p: LearnedPlace) => {
    setEditingLabel(p.label);
    setEditingKind(p.kind);
    setSelectedNode({ type: 'place', item: p });
  };

  // Empty state: 100% honest when no rides exist yet
  if (snapshot.analyzedTripCount === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <section className="card hero-gradient-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
            <Sparkles size={20} color="var(--accent-bright)" />
            <h2 className="card-title">Lernende Telematik-Karte</h2>
          </div>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-2)' }}>
            Sobald du fährst, baut dein Handy komplett lokal eine eigene Karte aus deinen echten
            GPS- &amp; G-Daten auf:
          </p>
          <div className="list-stack" style={{ marginTop: '14px' }}>
            <div className="list-row">
              <div>
                <div style={{ fontWeight: 640, fontSize: '0.88rem' }}>Ampeln &amp; Stopp-Knoten</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
                  Merkt sich Rot-/Grün-Phasen &amp; Wartezeiten nach Uhrzeit
                </div>
              </div>
              <span className="chip">0 erkannt</span>
            </div>
            <div className="list-row">
              <div>
                <div style={{ fontWeight: 640, fontSize: '0.88rem' }}>Kurven &amp; Bremszonen</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
                  Aus Richtungswechseln und realer Quer-/Längs-G-Kraft
                </div>
              </div>
              <span className="chip">0 erkannt</span>
            </div>
            <div className="list-row">
              <div>
                <div style={{ fontWeight: 640, fontSize: '0.88rem' }}>Arbeitsweg &amp; Beste Abfahrt</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
                  Berechnet ab 2 ähnlichen Fahrten das beste Grüne-Welle-Zeitfenster
                </div>
              </div>
              <span className="chip chip-ok">Bereit</span>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* ================================================================ */}
      {/* HERO: GRÜNE WELLE & BESTE ABFAHRTSZEIT                           */}
      {/* ================================================================ */}
      <section className="card hero-gradient-card form-stack">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <span className="label" style={{ color: 'var(--accent-bright)' }}>
              GRÜNE-WELLE-OPTIMIERER
            </span>
            <h2 className="card-title" style={{ fontSize: '1.14rem', marginTop: '3px' }}>
              Beste Abfahrtszeit
            </h2>
          </div>
          {activeCorridor && (
            <span
              className={`chip ${
                activeCorridor.confidenceLabel === 'Hoch'
                  ? 'chip-ok'
                  : activeCorridor.confidenceLabel === 'Mittel'
                    ? 'chip-warn'
                    : ''
              }`}
            >
              Konfidenz: {activeCorridor.confidenceLabel}
            </span>
          )}
        </div>

        {snapshot.corridors.length > 1 && (
          <div className="pill-scroll">
            {snapshot.corridors.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`pill-btn ${activeCorridor?.id === c.id ? 'active' : ''}`}
                onClick={() => setSelectedCorridorId(c.id)}
              >
                {c.isCommute ? '★ ' : ''}
                {c.label}
              </button>
            ))}
          </div>
        )}

        {activeCorridor && activeCorridor.bestSlot ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '14px 16px',
                borderRadius: '16px',
                background:
                  'linear-gradient(135deg, rgba(16,185,129,0.2) 0%, rgba(14,165,233,0.12) 100%)',
                border: '1px solid rgba(52,211,153,0.32)',
              }}
            >
              <div>
                <div style={{ fontSize: '0.74rem', color: 'var(--accent-bright)', fontWeight: 640 }}>
                  Empfohlene Abfahrt · {activeCorridor.label}
                </div>
                <div
                  style={{
                    fontSize: '1.75rem',
                    fontWeight: 760,
                    letterSpacing: '-0.03em',
                    marginTop: '2px',
                  }}
                  className="tabular"
                >
                  {activeCorridor.bestSlot.label} Uhr
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginTop: '2px' }}>
                  Ø {formatDeNumber(activeCorridor.bestSlot.avgDurationMin, 1)} Min ·{' '}
                  {formatDeNumber(activeCorridor.bestSlot.avgStops, 1)} Stopps ·{' '}
                  {activeCorridor.bestSlot.greenWavePct} % Grün
                </div>
              </div>
              <TrendingUp size={26} color="var(--accent-bright)" />
            </div>

            {activeCorridor.worstSlot &&
              activeCorridor.worstSlot.slotIndex !== activeCorridor.bestSlot.slotIndex && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-2)' }}>
                  Vergleich zu <strong style={{ color: 'var(--text)' }}>{activeCorridor.worstSlot.label} Uhr</strong>:{' '}
                  <span style={{ color: 'var(--accent-bright)', fontWeight: 650 }}>
                    +{Math.max(0, activeCorridor.bestSlot.greenWavePct - activeCorridor.worstSlot.greenWavePct)} % mehr Grün
                  </span>
                  {activeCorridor.worstSlot.avgDurationMin >
                    activeCorridor.bestSlot.avgDurationMin && (
                    <>
                      {' '}
                      und ca.{' '}
                      <strong>
                        {formatDeNumber(
                          activeCorridor.worstSlot.avgDurationMin -
                            activeCorridor.bestSlot.avgDurationMin,
                          1
                        )}{' '}
                        Min schneller
                      </strong>
                    </>
                  )}
                  .
                </div>
              )}

            {/* Departure Slot Comparison Chart */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span className="label">
                Grüne-Welle-Quote je Abfahrtszeit (n = {activeCorridor.tripCount} Fahrten)
              </span>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: '8px',
                  height: '92px',
                  padding: '10px 8px 4px',
                  borderRadius: '14px',
                  background: 'rgba(0,0,0,0.28)',
                  border: '1px solid var(--border)',
                  overflowX: 'auto',
                }}
              >
                {activeCorridor.departureSlots.map((slot) => {
                  const isBest = slot.slotIndex === activeCorridor.bestSlot?.slotIndex;
                  const isScrubbed = slot.slotIndex === timeSlot;
                  const barH = Math.max(14, Math.round((slot.greenWavePct / 100) * 58));
                  const barBg =
                    slot.greenWavePct >= 65
                      ? 'linear-gradient(180deg, #34d399 0%, #059669 100%)'
                      : slot.greenWavePct >= 40
                        ? 'linear-gradient(180deg, #fbbf24 0%, #d97706 100%)'
                        : 'linear-gradient(180deg, #f87171 0%, #dc2626 100%)';
                  return (
                    <button
                      key={slot.slotIndex}
                      type="button"
                      onClick={() => setTimeSlot(slot.slotIndex)}
                      style={{
                        flex: '1 0 42px',
                        minWidth: '42px',
                        border: 'none',
                        background: 'transparent',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                        gap: '4px',
                        padding: 0,
                      }}
                    >
                      <span
                        className="tabular"
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: isBest ? 740 : 560,
                          color: isBest ? 'var(--accent-bright)' : 'var(--text-2)',
                        }}
                      >
                        {slot.greenWavePct}%
                      </span>
                      <div
                        style={{
                          width: '100%',
                          maxWidth: '28px',
                          height: `${barH}px`,
                          borderRadius: '7px 7px 3px 3px',
                          background: barBg,
                          outline: isScrubbed
                            ? '2px solid #ffffff'
                            : isBest
                              ? '1px solid rgba(52,211,153,0.9)'
                              : 'none',
                        }}
                      />
                      <span
                        className="tabular"
                        style={{
                          fontSize: '0.64rem',
                          color: isScrubbed ? '#fff' : 'var(--text-3)',
                        }}
                      >
                        {slot.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <div
            style={{
              padding: '14px',
              borderRadius: '14px',
              background: 'rgba(0,0,0,0.24)',
              border: '1px solid var(--border)',
              fontSize: '0.84rem',
              color: 'var(--text-2)',
            }}
          >
            <strong style={{ color: 'var(--text)' }}>
              Lernphase ({snapshot.analyzedTripCount} Fahrt{snapshot.analyzedTripCount === 1 ? '' : 'en'})
            </strong>{' '}
            – Sobald du dieselbe Strecke mindestens 2× zu verschiedenen Zeiten fährst, berechnet die
            App deine optimale Abfahrtszeit ohne jede Schätzung.
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* INTERACTIVE LEARNED VECTOR MAP                                   */}
      {/* ================================================================ */}
      <section className="card form-stack">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">Selbstgelernte Karte</h2>
            <p className="card-sub">
              {snapshot.trafficLights.length} Stopps/Ampeln · {snapshot.curves.length} Kurven ·{' '}
              {snapshot.places.length} Orte
            </p>
          </div>
          <span className="chip tabular" style={{ color: '#e0f2fe' }}>
            <Clock size={12} />
            {formatSlotLabel(timeSlot)}
          </span>
        </div>

        <div className="pill-scroll">
          {(
            [
              { id: 'all', label: 'Alle' },
              { id: 'lights', label: `Ampeln (${snapshot.trafficLights.length})` },
              { id: 'curves', label: `Kurven (${snapshot.curves.length})` },
              { id: 'places', label: `Orte (${snapshot.places.length})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              className={`pill-btn ${layer === f.id ? 'active' : ''}`}
              onClick={() => setLayer(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {mapBounds && (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            style={{
              width: '100%',
              height: 'auto',
              display: 'block',
              borderRadius: '18px',
              background:
                'radial-gradient(ellipse at 50% 40%, #182030 0%, #0e1117 70%, #090b0f 100%)',
              border: '1px solid var(--border)',
            }}
          >
            <defs>
              <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.62" />
                <stop offset="50%" stopColor="#10b981" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#34d399" stopOpacity="0.65" />
              </linearGradient>
              <filter id="netGlow" x="-15%" y="-15%" width="130%" height="130%">
                <feGaussianBlur stdDeviation="2.6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Subtle grid lines */}
            {[0.25, 0.5, 0.75].map((f) => (
              <React.Fragment key={f}>
                <line
                  x1={0}
                  y1={H * f}
                  x2={W}
                  y2={H * f}
                  stroke="rgba(255,255,255,0.04)"
                  strokeWidth="1"
                />
                <line
                  x1={W * f}
                  y1={0}
                  x2={W * f}
                  y2={H}
                  stroke="rgba(255,255,255,0.04)"
                  strokeWidth="1"
                />
              </React.Fragment>
            ))}

            {/* Glowing self-built road network heatmap (overlap = brighter!) */}
            <g filter="url(#netGlow)" style={{ mixBlendMode: 'screen' }}>
              {trips.map((t) => {
                if (t.points.length < 2) return null;
                const isHighlighted = activeCorridor?.tripIds.includes(t.id);
                return (
                  <polyline
                    key={`halo-${t.id}`}
                    fill="none"
                    stroke={isHighlighted ? '#34d399' : '#38bdf8'}
                    strokeOpacity={isHighlighted ? 0.24 : 0.14}
                    strokeWidth={isHighlighted ? '7.5' : '4.5'}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={t.points
                      .map((p) => {
                        const pt = project(p.lat, p.lng);
                        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                      })
                      .join(' ')}
                  />
                );
              })}
            </g>
            {trips.map((t) => {
              if (t.points.length < 2) return null;
              const isHighlighted = activeCorridor?.tripIds.includes(t.id);
              return (
                <polyline
                  key={t.id}
                  fill="none"
                  stroke={isHighlighted ? 'url(#routeGrad)' : 'rgba(125,211,252,0.28)'}
                  strokeWidth={isHighlighted ? '2.8' : '1.6'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={t.points
                    .map((p) => {
                      const pt = project(p.lat, p.lng);
                      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                    })
                    .join(' ')}
                />
              );
            })}

            {/* Learned Curves */}
            {(layer === 'all' || layer === 'curves') &&
              snapshot.curves.map((cv) => {
                const pt = project(cv.lat, cv.lng);
                const col =
                  cv.severity === 'scharf'
                    ? '#f43f5e'
                    : cv.severity === 'mittel'
                      ? '#a855f7'
                      : '#38bdf8';
                return (
                  <g
                    key={cv.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedNode({ type: 'curve', item: cv })}
                  >
                    <circle cx={pt.x} cy={pt.y} r="9" fill={col} opacity="0.24" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="4.2"
                      fill="#0e1117"
                      stroke={col}
                      strokeWidth="2.2"
                    />
                  </g>
                );
              })}

            {/* Learned Traffic Lights (dynamically colored by time-of-day slider!) */}
            {(layer === 'all' || layer === 'lights') &&
              snapshot.trafficLights.map((tl) => {
                const pt = project(tl.lat, tl.lng);
                const est = estimateLightGreenPctAtSlot(tl, timeSlot);
                const col = getLightColor(est.greenPct);
                return (
                  <g
                    key={tl.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedNode({ type: 'light', item: tl })}
                  >
                    <circle cx={pt.x} cy={pt.y} r="13" fill={col} opacity="0.2" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="6.2"
                      fill={col}
                      stroke="#0a0d12"
                      strokeWidth="2"
                    />
                  </g>
                );
              })}

            {/* Learned Places (Home / Work / Pins) */}
            {(layer === 'all' || layer === 'places') &&
              snapshot.places.map((pl) => {
                const pt = project(pl.lat, pl.lng);
                const col =
                  pl.kind === 'home' ? '#38bdf8' : pl.kind === 'work' ? '#f59e0b' : '#cbd5e1';
                return (
                  <g
                    key={pl.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => openPlaceEditor(pl)}
                  >
                    <circle cx={pt.x} cy={pt.y} r="11" fill={col} opacity="0.22" />
                    <circle cx={pt.x} cy={pt.y} r="6.5" fill={col} stroke="#fff" strokeWidth="1.6" />
                    <text
                      x={pt.x}
                      y={pt.y - 12}
                      textAnchor="middle"
                      fill="#f3f4f6"
                      fontSize="11"
                      fontWeight="700"
                    >
                      {pl.label}
                    </text>
                  </g>
                );
              })}
          </svg>
        )}

        {/* Time-of-Day Scrubber for Green/Red Traffic Light Probability */}
        {snapshot.trafficLights.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--text-2)' }}>Ampel-Prognose nach Uhrzeit</span>
              <strong className="tabular">{formatSlotLabel(timeSlot)} Uhr</strong>
            </div>
            <input
              type="range"
              min="10"
              max="44"
              step="1"
              className="range-slider"
              value={timeSlot}
              onChange={(e) => setTimeSlot(parseInt(e.target.value, 10))}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.7rem',
                color: 'var(--text-3)',
              }}
            >
              <span>05:00</span>
              <span style={{ color: '#34d399' }}>● Grün</span>
              <span style={{ color: '#f59e0b' }}>● Wechselhaft</span>
              <span style={{ color: '#ef4444' }}>● Oft Rot</span>
              <span>22:00</span>
            </div>
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* DISCOVERED PLACES & CORRIDORS                                    */}
      {/* ================================================================ */}
      {snapshot.places.length > 0 && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Erkannte Orte</h2>
              <p className="card-sub">Tippen zum Umbenennen (z. B. Zuhause / Arbeit)</p>
            </div>
          </div>
          <div className="list-stack">
            {snapshot.places.map((pl) => (
              <div
                key={pl.id}
                className="list-row list-row-tap"
                onClick={() => openPlaceEditor(pl)}
                role="button"
                tabIndex={0}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  {pl.kind === 'home' ? (
                    <Home size={18} color="#38bdf8" />
                  ) : pl.kind === 'work' ? (
                    <Briefcase size={18} color="#f59e0b" />
                  ) : (
                    <MapPin size={18} color="var(--text-2)" />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 660, fontSize: '0.92rem' }}>{pl.label}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
                      {pl.visits} {pl.visits === 1 ? 'Besuch' : 'Besuche'} ·{' '}
                      {pl.kind === 'home'
                        ? 'Automatisch als Zuhause'
                        : pl.kind === 'work'
                          ? 'Automatisch als Arbeit'
                          : 'Erkannter Standort'}
                    </div>
                  </div>
                </div>
                <span className="chip">{pl.visits}×</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Gelernte Datenbasis</h2>
            <p className="card-sub">100 % lokal auf deinem Smartphone berechnet</p>
          </div>
          <Navigation size={18} color="var(--accent-bright)" />
        </div>
        <div className="home-stats-row">
          <div className="stat-box" style={{ textAlign: 'center', padding: '12px 8px' }}>
            <div className="stat-card-val">{snapshot.analyzedTripCount}</div>
            <div className="stat-card-lbl">Fahrten</div>
          </div>
          <div className="stat-box" style={{ textAlign: 'center', padding: '12px 8px' }}>
            <div className="stat-card-val">{snapshot.trafficLights.length}</div>
            <div className="stat-card-lbl">Ampeln/Stopps</div>
          </div>
          <div className="stat-box" style={{ textAlign: 'center', padding: '12px 8px' }}>
            <div className="stat-card-val">{snapshot.curves.length}</div>
            <div className="stat-card-lbl">Kurven</div>
          </div>
        </div>
      </section>

      {/* NODE DETAIL / PLACE EDIT MODAL */}
      {selectedNode && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedNode(null)}
        >
          <div className="modal-sheet form-stack" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <span className="label">
                  {selectedNode.type === 'light'
                    ? selectedNode.item.kind === 'ampel'
                      ? 'ERKANNTE AMPEL'
                      : 'STOPP-KNOTEN'
                    : selectedNode.type === 'curve'
                      ? 'ERKANNTE KURVE'
                      : 'ORT BEARBEITEN'}
                </span>
                <h3 className="card-title" style={{ marginTop: '2px' }}>
                  {selectedNode.type === 'light'
                    ? `Durchfahrten: ${selectedNode.item.totalPasses}×`
                    : selectedNode.type === 'curve'
                      ? `${selectedNode.item.direction}kurve (${selectedNode.item.severity})`
                      : selectedNode.item.label}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSelectedNode(null)}
                aria-label="Schließen"
              >
                <X size={16} />
              </button>
            </div>

            {selectedNode.type === 'light' && (
              <>
                <div className="stat-pair">
                  <div className="stat-box">
                    <span className="label">Grün-Quote gesamt</span>
                    <div
                      className="stat-box-val"
                      style={{ color: getLightColor(selectedNode.item.overallGreenPct) }}
                    >
                      {selectedNode.item.overallGreenPct} %
                    </div>
                    <div className="stat-box-sub">
                      {selectedNode.item.greenCount} Grün · {selectedNode.item.redCount} Rot
                    </div>
                  </div>
                  <div className="stat-box">
                    <span className="label">Ø Wartezeit (bei Rot)</span>
                    <div className="stat-box-val">{selectedNode.item.avgWaitSec} s</div>
                    <div className="stat-box-sub">Max {selectedNode.item.maxWaitSec} s</div>
                  </div>
                </div>
                <div className="stat-box">
                  <span className="label">
                    Prognose um {formatSlotLabel(timeSlot)} Uhr
                  </span>
                  <div style={{ fontWeight: 680, marginTop: '4px' }}>
                    {estimateLightGreenPctAtSlot(selectedNode.item, timeSlot).greenPct} % Grün
                    <span style={{ color: 'var(--text-3)', fontWeight: 500, fontSize: '0.78rem' }}>
                      {' '}
                      (nach {estimateLightGreenPctAtSlot(selectedNode.item, timeSlot).samplesHere}{' '}
                      direkten Messungen)
                    </span>
                  </div>
                </div>
              </>
            )}

            {selectedNode.type === 'curve' && (
              <div className="stat-pair">
                <div className="stat-box">
                  <span className="label">Winkel / Tempo</span>
                  <div className="stat-box-val">{selectedNode.item.avgAngleDeg}°</div>
                  <div className="stat-box-sub">Ø {selectedNode.item.avgSpeedKmh} km/h</div>
                </div>
                <div className="stat-box">
                  <span className="label">Peak Quer-G</span>
                  <div className="stat-box-val">
                    {formatDeNumber(selectedNode.item.peakLatG, 2)} g
                  </div>
                  <div className="stat-box-sub">{selectedNode.item.occurrences}× durchfahren</div>
                </div>
              </div>
            )}

            {selectedNode.type === 'place' && (
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  onSavePlaceOverride({
                    lat: selectedNode.item.lat,
                    lng: selectedNode.item.lng,
                    label: editingLabel.trim() || selectedNode.item.label,
                    kind: editingKind,
                  });
                  setSelectedNode(null);
                }}
              >
                <div className="field">
                  <label htmlFor="place-name-input">Name</label>
                  <input
                    id="place-name-input"
                    className="input"
                    value={editingLabel}
                    onChange={(e) => setEditingLabel(e.target.value)}
                    placeholder="z. B. Zuhause, Arbeit, Fitness"
                  />
                </div>
                <div className="field">
                  <label>Ortstyp</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {(
                      [
                        { id: 'home', label: 'Zuhause' },
                        { id: 'work', label: 'Arbeit' },
                        { id: 'other', label: 'Sonstiges' },
                      ] as const
                    ).map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        className={`pill-btn ${editingKind === k.id ? 'active' : ''}`}
                        style={{ flex: 1 }}
                        onClick={() => setEditingKind(k.id)}
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>
                </div>
                <button type="submit" className="btn btn-primary">
                  Speichern
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
