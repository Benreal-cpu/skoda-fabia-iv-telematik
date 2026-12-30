import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clock, Crosshair, FlipHorizontal2, Navigation, Play, Sparkles, Square } from 'lucide-react';
import type { FuelAnalytics } from '../utils/telemetry';
import { formatDeNumber } from '../utils/telemetry';
import type { VehicleProfile } from '../types';
import { CarModel3D } from './CarModel3D';

export type SensorSourceMode = 'gps' | 'simulation';
export type SimProfile = 'cruise' | 'autobahn' | 'brake' | 'corner' | 'stopped';

export interface AssistAlert {
  id: string;
  kind: 'light' | 'curve';
  text: string;
  speechText: string;
  distanceM: number;
}

export interface LiveTelemetryState {
  isRecording: boolean;
  waitingForDeparture: boolean;
  sourceMode: SensorSourceMode;
  autoStartedByRoutine: boolean;
  gpsAccuracyM: number | null;
  headingDeg: number | null;
  gpsStatusText: string;
  speedKmh: number;
  altitudeM: number;
  gradePercent: number;
  gLong: number;
  gLat: number;
  isMountCalibrated: boolean;
  mountTiltDeg: number;
  mountCalibrationSamples: number;
  activeAssistAlert: AssistAlert | null;
  peakBrakeG: number;
  peakAccelG: number;
  peakCornerG: number;
  elapsedSec: number;
  idleSec: number;
  distanceKm: number;
  instantL100: number;
  avgL100: number;
  tripFuelLiters: number;
  tripFuelCostEur: number;
  tripFullCostEur: number;
  warmupProgressPct: number;
  autoStopCountdownSec: number | null;
}

export interface BestDepartureHint {
  label: string;
  timeText: string;
  savedMinText: string | null;
}

interface CockpitViewProps {
  live: LiveTelemetryState;
  vehicle: VehicleProfile;
  fuelAnalytics: FuelAnalytics;
  avgScore: number | null;
  bestDepartureHint: BestDepartureHint | null;
  commuteRangeWarning: string | null;
  onOpenMapTab: () => void;
  onStartTrip: (mode?: SensorSourceMode) => void;
  onStopTrip: () => void;
  onCalibrateMount: () => void;
  onTriggerSimManeuver: (profile: SimProfile) => void;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function computeNebulaColors(gLong: number, gLat: number) {
  const totalG = Math.hypot(gLong, gLat);

  // Soft coasting / braking light lift -> cool arctic blue
  if (gLong < -0.05 && totalG < 0.24) {
    return {
      wide: 'radial-gradient(circle, rgba(56, 189, 248, 0.78) 0%, rgba(14, 116, 144, 0.42) 52%, transparent 78%)',
      core: 'radial-gradient(circle, rgba(125, 211, 252, 0.96) 0%, rgba(14, 165, 233, 0.78) 46%, rgba(3, 105, 161, 0) 78%)',
      heart: 'radial-gradient(circle, rgba(224, 242, 254, 0.55) 0%, rgba(56, 189, 248, 0.22) 55%, transparent 80%)',
    };
  }

  // Smooth continuous shift driven by real G-force:
  // Calm 0.00g -> Soft Emerald/Mint/Cyan
  // Medium 0.22g -> Warm Gold/Amber/Orange
  // High 0.42g+ -> Intense Coral/Crimson
  let hCore: number;
  let hEdge: number;
  if (totalG <= 0.22) {
    const t = totalG / 0.22;
    hCore = lerp(158, 48, t);
    hEdge = lerp(192, 24, t);
  } else {
    const t = Math.min(1, (totalG - 0.22) / 0.22);
    hCore = lerp(48, 6, t);
    hEdge = lerp(24, 344, t);
  }

  return {
    wide: `radial-gradient(circle, hsla(${hCore.toFixed(0)}, 92%, 52%, ${(
      0.56 + Math.min(0.32, totalG * 0.7)
    ).toFixed(2)}) 0%, hsla(${hEdge.toFixed(0)}, 90%, 44%, 0.34) 50%, transparent 78%)`,
    core: `radial-gradient(circle, hsla(${hCore.toFixed(0)}, 96%, 62%, 0.95) 0%, hsla(${hEdge.toFixed(
      0
    )}, 92%, 50%, 0.72) 48%, hsla(${hEdge.toFixed(0)}, 90%, 42%, 0) 78%)`,
    heart: `radial-gradient(circle, hsla(${hCore.toFixed(0)}, 100%, 84%, 0.55) 0%, hsla(${hCore.toFixed(
      0
    )}, 94%, 56%, 0.18) 58%, transparent 82%)`,
  };
}

export const CockpitView: React.FC<CockpitViewProps> = ({
  live,
  vehicle,
  fuelAnalytics,
  avgScore,
  bestDepartureHint,
  commuteRangeWarning,
  onOpenMapTab,
  onStartTrip,
  onStopTrip,
  onCalibrateMount,
  onTriggerSimManeuver,
}) => {
  const [hudMirrored, setHudMirrored] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  const revealControlsBriefly = () => {
    setControlsVisible(true);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3600);
  };

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const nebula = useMemo(
    () => computeNebulaColors(live.gLong, live.gLat),
    [live.gLong, live.gLat]
  );

  // Strong, fluid physical G-force shift across the AMOLED screen
  const maxShiftX = Math.min(115, (typeof window !== 'undefined' ? window.innerWidth : 400) * 0.28);
  const maxShiftY = Math.min(135, (typeof window !== 'undefined' ? window.innerHeight : 850) * 0.18);
  const shiftX = Math.max(-maxShiftX, Math.min(maxShiftX, (live.gLat / 0.42) * maxShiftX));
  const shiftY = Math.max(-maxShiftY, Math.min(maxShiftY, (live.gLong / 0.42) * maxShiftY));

  const totalG = Math.hypot(live.gLong, live.gLat);
  const breathScale = 1 + Math.min(0.18, totalG * 0.42);
  const activeAlert = vehicle.assistEnabled ? live.activeAssistAlert : null;

  // =========================================================================
  // PURE #000000 AMOLED FULLSCREEN DRIVING MODE (NEBULA G-ORB + SPEED ONLY)
  // =========================================================================
  if (live.isRecording) {
    return (
      <div
        id="active-drive-screen"
        className="drive-amoled-screen"
        onClick={revealControlsBriefly}
        role="button"
        tabIndex={0}
        aria-label="Tippen für Fahrt-Steuerung"
      >
        {/* Optional Demo Maneuver Strip ONLY in demo test mode */}
        {live.sourceMode === 'simulation' && (
          <div className="drive-demo-strip" onClick={(e) => e.stopPropagation()}>
            {(
              [
                { id: 'cruise', label: 'Gleiten' },
                { id: 'corner', label: 'Kurve' },
                { id: 'autobahn', label: 'Gas' },
                { id: 'brake', label: 'Bremsen' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                className="drive-pill-btn"
                style={{ minHeight: '34px', padding: '0 12px', fontSize: '0.76rem' }}
                onClick={() => onTriggerSimManeuver(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}

        {/* Independent short assistant text pill (can be disabled separately from speech!) */}
        {activeAlert && vehicle.assistShowText && (
          <div
            className={`drive-assist-pill ${activeAlert.kind === 'curve' ? 'curve' : ''}`}
            role="status"
          >
            <Navigation size={14} />
            <span>{activeAlert.text}</span>
          </div>
        )}

        {/* The Huge Soft Nebula G-Force Sphere on Pure AMOLED Black */}
        <div className={`nebula-anchor ${hudMirrored ? 'mirrored' : ''}`}>
          <div
            className="nebula-glow-wide"
            style={{
              background: nebula.wide,
              transform: `translate3d(${(shiftX * 1.15).toFixed(1)}px, ${(shiftY * 1.15).toFixed(
                1
              )}px, 0) scale(${(breathScale * 1.04).toFixed(3)})`,
            }}
          />
          <div
            className={`nebula-assist-rim ${
              activeAlert
                ? activeAlert.kind === 'curve'
                  ? 'active-curve'
                  : 'active-light'
                : ''
            }`}
            style={{
              transform: `translate3d(${(shiftX * 0.85).toFixed(1)}px, ${(shiftY * 0.85).toFixed(
                1
              )}px, 0) scale(${breathScale.toFixed(3)})`,
            }}
          />
          <div
            className="nebula-glow-core"
            style={{
              background: nebula.core,
              transform: `translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(
                1
              )}px, 0) scale(${breathScale.toFixed(3)})`,
            }}
          />
          <div
            className="nebula-heart"
            style={{
              background: nebula.heart,
              transform: `translate3d(${(shiftX * 0.85).toFixed(1)}px, ${(shiftY * 0.85).toFixed(
                1
              )}px, 0)`,
            }}
          />

          {/* Pure, Giant Speed Number Floating Directly Inside the Nebula */}
          <div
            className="nebula-speed-wrap"
            style={{
              transform: `translate3d(${(shiftX * 0.35).toFixed(1)}px, ${(shiftY * 0.35).toFixed(
                1
              )}px, 0)`,
            }}
          >
            <span className="nebula-speed">{Math.round(live.speedKmh)}</span>
          </div>
        </div>

        {/* Quiet hint during pre-roll standstill before actual departure starts recording */}
        {live.waitingForDeparture && (
          <div className="drive-preroll-hint">Warte auf Abfahrt · Standzeit wird entfernt</div>
        )}

        {/* Auto-Hiding Minimal Controls Revealed Only On Tap */}
        <div
          className={`drive-reveal-bar ${
            controlsVisible || live.sourceMode === 'simulation' ? '' : 'hidden'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            id="btn-calibrate-g"
            type="button"
            className="drive-pill-btn"
            onClick={onCalibrateMount}
            aria-label="Auf 0g nullen"
          >
            <Crosshair size={16} />
            Nullen
          </button>
          <button
            id="btn-open-hud"
            type="button"
            className="drive-pill-btn"
            onClick={() => setHudMirrored((m) => !m)}
            aria-label="Spiegeln"
          >
            <FlipHorizontal2 size={16} />
            HUD
          </button>
          <button
            id="btn-stop-trip"
            type="button"
            className="drive-pill-btn stop"
            onClick={onStopTrip}
          >
            <Square size={14} fill="currentColor" />
            Beenden
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CALM, SPACIOUS DARK ANTHRACITE HOME VIEW WITH INTERACTIVE 3D CAR
  // =========================================================================
  return (
    <div className="home-stack">
      <div className="card" style={{ padding: '14px' }}>
        <CarModel3D
          template={vehicle.bodyTemplate}
          paintColorHex={vehicle.paintColorHex}
          paintGradientHex={vehicle.paintGradientHex}
          wheelFinish={vehicle.wheelFinish}
          dimensionsMm={vehicle.dimensionsMm}
          height={246}
          showStudioControls
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 6px 2px',
            gap: '8px',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '1rem' }}>
              {vehicle.make} {vehicle.modelName}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
              {vehicle.engineVariant}
            </div>
          </div>
          <span className={`chip ${live.gpsAccuracyM !== null ? 'chip-ok' : ''}`}>
            {live.gpsAccuracyM !== null
              ? `GPS ±${Math.round(live.gpsAccuracyM)} m`
              : live.gpsStatusText}
          </span>
        </div>
      </div>

      {bestDepartureHint && (
        <button type="button" className="best-departure-row" onClick={onOpenMapTab}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <Clock size={15} color="var(--accent-bright)" />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Beste Abfahrt: <strong>{bestDepartureHint.timeText} Uhr</strong>
              {bestDepartureHint.savedMinText ? ` (${bestDepartureHint.savedMinText})` : ''}
            </span>
          </span>
          <span
            style={{
              fontSize: '0.74rem',
              color: 'var(--accent-bright)',
              fontWeight: 650,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Karte →
          </span>
        </button>
      )}

      {commuteRangeWarning && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: '14px',
            background: 'var(--amber-soft)',
            border: '1px solid rgba(245, 158, 11, 0.34)',
            color: '#fde68a',
            fontSize: '0.8rem',
            fontWeight: 580,
          }}
        >
          <AlertTriangle size={15} color="var(--amber)" />
          <span>{commuteRangeWarning}</span>
        </div>
      )}

      <button
        id="btn-start-trip"
        type="button"
        className="btn btn-primary"
        style={{ width: '100%', minHeight: '56px', fontSize: '1rem', borderRadius: '18px' }}
        onClick={() => onStartTrip('gps')}
      >
        <Play size={19} fill="currentColor" />
        Fahrt starten
      </button>

      <div className="home-stats-row">
        <div className="stat-card">
          <div className="stat-card-val">
            {fuelAnalytics.estimatedRemainingRangeKm !== null
              ? `${fuelAnalytics.estimatedRemainingRangeKm} km`
              : '—'}
          </div>
          <div className="stat-card-lbl">Restreichweite</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-val">
            {fuelAnalytics.estimatedRemainingLiters !== null
              ? `${formatDeNumber(fuelAnalytics.estimatedRemainingLiters, 1)} L`
              : `— / ${vehicle.tankCapacityLiters} L`}
          </div>
          <div className="stat-card-lbl">Tankstand</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-val">
            {avgScore !== null ? `${avgScore}` : '—'}
          </div>
          <div className="stat-card-lbl">Ø Score</div>
        </div>
      </div>

      <button
        id="btn-start-demo-orb"
        type="button"
        className="btn btn-ghost"
        style={{ alignSelf: 'center' }}
        onClick={() => onStartTrip('simulation')}
      >
        <Sparkles size={14} color="var(--accent-bright)" />
        G-Nebel-Punkt kurz testen
      </button>
    </div>
  );
};
