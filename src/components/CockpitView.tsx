import React, { useMemo, useState } from 'react';
import {
  Play,
  Square,
  Crosshair,
  FlipHorizontal2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import type { FuelAnalytics } from '../utils/telemetry';
import { formatDeNumber } from '../utils/telemetry';
import type { VehicleProfile } from '../types';

export type SensorSourceMode = 'gps' | 'simulation';
export type SimProfile = 'cruise' | 'autobahn' | 'brake' | 'corner' | 'stopped';

export interface LiveTelemetryState {
  isRecording: boolean;
  sourceMode: SensorSourceMode;
  autoStartedByRoutine: boolean;
  wakeLockActive: boolean;
  gpsAccuracyM: number | null;
  headingDeg: number | null;
  gpsStatusText: string;
  speedKmh: number;
  altitudeM: number;
  gradePercent: number;
  gLong: number; // + accel, - brake
  gLat: number; // lateral cornering
  isMountCalibrated: boolean;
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
  markerCount: number;
}

interface CockpitViewProps {
  live: LiveTelemetryState;
  vehicle: VehicleProfile;
  fuelAnalytics: FuelAnalytics;
  avgScore: number;
  onStartTrip: (mode?: SensorSourceMode) => void;
  onStopTrip: () => void;
  onCalibrateMount: () => void;
  onTriggerSimManeuver: (profile: SimProfile) => void;
  onCancelAutoStop: () => void;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function computeOrbPalette(gLong: number, gLat: number, isRecording: boolean) {
  if (!isRecording) {
    // Calm breathing emerald-cyan gradient in idle
    return {
      coreBg:
        'radial-gradient(circle at 36% 30%, #6efcd0 0%, #14d884 44%, #0891b2 86%, #053b4c 100%)',
      auraBg:
        'radial-gradient(circle, rgba(20, 216, 132, 0.72) 0%, rgba(8, 145, 178, 0.28) 65%, transparent 100%)',
      shadow:
        '0 0 65px rgba(20, 216, 132, 0.42), 0 0 120px rgba(8, 145, 178, 0.24), inset 0 2px 18px rgba(255, 255, 255, 0.28)',
    };
  }

  const totalG = Math.hypot(gLong, gLat);

  // Subtle coasting / regenerative-feel cool cyan-blue when gently lifting off throttle
  if (gLong < -0.06 && totalG < 0.24) {
    return {
      coreBg:
        'radial-gradient(circle at 36% 30%, #93e8ff 0%, #22d3ee 42%, #0284c7 84%, #082f49 100%)',
      auraBg:
        'radial-gradient(circle, rgba(34, 211, 238, 0.8) 0%, rgba(2, 132, 199, 0.34) 68%, transparent 100%)',
      shadow:
        '0 0 75px rgba(34, 211, 238, 0.5), 0 0 135px rgba(2, 132, 199, 0.28), inset 0 2px 20px rgba(255, 255, 255, 0.32)',
    };
  }

  // Smooth continuous HSL interpolation driven directly by G-force intensity:
  // 0.00g -> Emerald/Cyan (hue 154 -> 182)
  // 0.24g -> Golden Amber/Orange (hue 45 -> 20)
  // 0.45g+ -> Fiery Coral/Crimson (hue 4 -> 346)
  let h1: number;
  let h2: number;
  let sat: number;
  let lightTop: number;

  if (totalG <= 0.24) {
    const t = totalG / 0.24;
    h1 = lerp(156, 46, t);
    h2 = lerp(184, 22, t);
    sat = lerp(90, 96, t);
    lightTop = lerp(62, 60, t);
  } else {
    const t = Math.min(1, (totalG - 0.24) / 0.24);
    h1 = lerp(46, 4, t);
    h2 = lerp(22, -12, t); // wraps cleanly to 348 crimson
    sat = 96;
    lightTop = lerp(60, 56, t);
  }

  const h2Norm = ((h2 % 360) + 360) % 360;
  const cTop = `hsl(${h1.toFixed(0)}, ${sat}%, ${(lightTop + 14).toFixed(0)}%)`;
  const cMid = `hsl(${h1.toFixed(0)}, ${sat}%, ${lightTop.toFixed(0)}%)`;
  const cEdge = `hsl(${h2Norm.toFixed(0)}, ${sat}%, 44%)`;
  const cDeep = `hsl(${h2Norm.toFixed(0)}, 85%, 22%)`;

  const glowIntensity = 0.48 + Math.min(0.38, totalG * 0.85);
  const spreadPx = Math.round(70 + Math.min(60, totalG * 130));

  return {
    coreBg: `radial-gradient(circle at 35% 28%, ${cTop} 0%, ${cMid} 42%, ${cEdge} 82%, ${cDeep} 100%)`,
    auraBg: `radial-gradient(circle, hsla(${h1.toFixed(0)}, ${sat}%, 55%, ${glowIntensity.toFixed(
      2
    )}) 0%, hsla(${h2Norm.toFixed(0)}, ${sat}%, 45%, 0.26) 65%, transparent 100%)`,
    shadow: `0 0 ${spreadPx}px hsla(${h1.toFixed(0)}, ${sat}%, 52%, ${glowIntensity.toFixed(
      2
    )}), 0 0 ${Math.round(spreadPx * 1.65)}px hsla(${h2Norm.toFixed(
      0
    )}, ${sat}%, 45%, 0.3), inset 0 2px 22px rgba(255, 255, 255, 0.32)`,
  };
}

export const CockpitView: React.FC<CockpitViewProps> = ({
  live,
  vehicle,
  fuelAnalytics,
  avgScore,
  onStartTrip,
  onStopTrip,
  onCalibrateMount,
  onTriggerSimManeuver,
  onCancelAutoStop,
}) => {
  const [hudMirrored, setHudMirrored] = useState(false);

  const totalG = Math.hypot(live.gLong, live.gLat);

  // Physical displacement of the luminous orb inside the AMOLED arena
  // Braking (gLong < 0) pulls orb forward (up, -Y); Accelerating (gLong > 0) pushes back (down, +Y)
  // Cornering (gLat) shifts orb smoothly left/right with centrifugal force
  const maxOffsetPx = 66;
  const maxGVisual = 0.5;
  const shiftX = Math.max(-maxOffsetPx, Math.min(maxOffsetPx, (live.gLat / maxGVisual) * maxOffsetPx));
  const shiftY = Math.max(-maxOffsetPx, Math.min(maxOffsetPx, (live.gLong / maxGVisual) * maxOffsetPx));

  // Subtle organic squash/stretch in the direction of acceleration
  const scaleX = 1 + Math.min(0.08, Math.abs(live.gLat) * 0.14) - Math.min(0.04, Math.abs(live.gLong) * 0.06);
  const scaleY = 1 + Math.min(0.08, Math.abs(live.gLong) * 0.14) - Math.min(0.04, Math.abs(live.gLat) * 0.06);

  const palette = useMemo(
    () => computeOrbPalette(live.gLong, live.gLat, live.isRecording),
    [live.gLong, live.gLat, live.isRecording]
  );

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) {
      return `${hrs}:${String(mins % 60).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  // =========================================================================
  // ACTIVE DRIVING MODE: 100% PURE AMOLED BLACK + LUMINOUS G-FORCE ORB ONLY
  // =========================================================================
  if (live.isRecording) {
    return (
      <div id="active-drive-screen" className="drive-fullscreen">
        {/* Ultra-minimal translucent top strip */}
        <div className="drive-top-strip">
          <div className="drive-meta-pill">
            <span>{formatDeNumber(live.distanceKm, 1)} km</span>
            <span style={{ opacity: 0.35 }}>·</span>
            <span>{formatDuration(live.elapsedSec)}</span>
            {live.sourceMode === 'simulation' && (
              <>
                <span style={{ opacity: 0.35 }}>·</span>
                <span style={{ color: 'var(--amber)' }}>Demo</span>
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              id="btn-calibrate-g"
              type="button"
              className={`drive-icon-btn ${live.isMountCalibrated ? 'active' : ''}`}
              onClick={onCalibrateMount}
              title="Halterung auf 0,00 g nullen"
              aria-label="G-Sensor auf 0,00 g nullen"
            >
              <Crosshair size={17} />
            </button>
            <button
              id="btn-open-hud"
              type="button"
              className={`drive-icon-btn ${hudMirrored ? 'active' : ''}`}
              onClick={() => setHudMirrored((m) => !m)}
              title="HUD-Spiegelmodus für Windschutzscheibe"
              aria-label="HUD-Spiegelmodus umschalten"
            >
              <FlipHorizontal2 size={17} />
            </button>
          </div>
        </div>

        {/* Auto-Stop Standstill Pill (only appears when parked) */}
        {live.autoStopCountdownSec !== null && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '7px 14px',
              borderRadius: '999px',
              background: 'rgba(245, 158, 11, 0.16)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              color: 'var(--amber)',
              fontSize: '0.78rem',
              fontWeight: 680,
              zIndex: 4,
            }}
          >
            <AlertTriangle size={14} />
            <span className="tabular">Speichert in {live.autoStopCountdownSec}s</span>
            <button
              id="btn-cancel-autostop"
              type="button"
              onClick={onCancelAutoStop}
              style={{
                border: 'none',
                background: 'rgba(245, 158, 11, 0.25)',
                color: '#fef3c7',
                borderRadius: '999px',
                padding: '3px 9px',
                fontSize: '0.74rem',
                fontWeight: 700,
              }}
            >
              Weiter
            </button>
          </div>
        )}

        {/* CENTERPIECE: THE LUMINOUS G-FORCE ORB ON PURE AMOLED BLACK */}
        <div className={`orb-stage ${hudMirrored ? 'orb-stage-mirrored' : ''}`}>
          <div className="orb-outer-ring" />
          <div className="orb-zero-ring" />

          {/* Ambient Colored Halo Aura */}
          <div
            className="orb-aura"
            style={{
              background: palette.auraBg,
              transform: `translate3d(${(shiftX * 1.18).toFixed(1)}px, ${(shiftY * 1.18).toFixed(1)}px, 0)`,
            }}
          />

          {/* Main Glowing Gradient Orb with Live Speed Inside */}
          <div
            id="luminous-g-orb"
            className="orb-core"
            style={{
              background: palette.coreBg,
              boxShadow: palette.shadow,
              transform: `translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px, 0) scale(${scaleX.toFixed(
                3
              )}, ${scaleY.toFixed(3)})`,
            }}
          >
            <span className="orb-speed">{Math.round(live.speedKmh)}</span>
            <span className="orb-unit">km/h</span>
            <span className="orb-g-badge">{formatDeNumber(totalG, 2)} g</span>
          </div>
        </div>

        {/* Minimal Bottom Controls */}
        <div className="drive-bottom-controls">
          {/* Demo-Only Quick Maneuver Chips so user can test G-orb on the sofa */}
          {live.sourceMode === 'simulation' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px' }}>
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
                  id={`btn-sim-${m.id}`}
                  type="button"
                  className="seg-btn"
                  style={{ background: 'rgba(255,255,255,0.06)' }}
                  onClick={() => onTriggerSimManeuver(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          <button
            id="btn-stop-trip"
            type="button"
            className="btn-stop-drive"
            onClick={onStopTrip}
          >
            <Square size={15} fill="currentColor" />
            Fahrt beenden
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // IDLE / HOME VIEW: CALM, ULTRA-CLEAN START SCREEN
  // =========================================================================
  return (
    <div className="drive-idle-wrap">
      {/* Calm GPS Readiness Status */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span className={`chip ${live.gpsAccuracyM !== null ? 'chip-emerald' : ''}`}>
          {live.gpsAccuracyM !== null
            ? `GPS bereit (±${Math.round(live.gpsAccuracyM)} m)`
            : live.gpsStatusText}
        </span>
      </div>

      {/* Breathing Preview Orb */}
      <div className="orb-stage orb-stage-idle">
        <div className="orb-zero-ring" />
        <div className="orb-aura" style={{ background: palette.auraBg, opacity: 0.42 }} />
        <div
          className="orb-core orb-core-idle"
          style={{
            background: palette.coreBg,
            boxShadow: palette.shadow,
            cursor: 'pointer',
          }}
          onClick={() => onStartTrip('gps')}
          role="button"
          tabIndex={0}
          aria-label="Fahrt starten"
        >
          <span className="orb-speed">{Math.round(live.speedKmh)}</span>
          <span className="orb-unit">km/h</span>
        </div>
      </div>

      {/* Primary Action + Minimal 3-Stat Overview */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '14px', alignItems: 'center' }}>
        <button
          id="btn-start-trip"
          type="button"
          className="btn btn-primary"
          style={{ width: '100%', minHeight: '54px', fontSize: '1rem', borderRadius: '18px' }}
          onClick={() => onStartTrip('gps')}
        >
          <Play size={19} fill="currentColor" />
          Fahrt starten
        </button>

        <div className="idle-summary-row">
          <div className="idle-stat">
            <div className="idle-stat-val" style={{ color: 'var(--emerald-bright)' }}>
              {fuelAnalytics.estimatedRemainingRangeKm} km
            </div>
            <div className="idle-stat-lbl">Restreichweite</div>
          </div>

          <div className="idle-stat">
            <div className="idle-stat-val">
              {formatDeNumber(fuelAnalytics.estimatedRemainingLiters, 1)} L
            </div>
            <div className="idle-stat-lbl">von {vehicle.tankCapacityLiters} L Tank</div>
          </div>

          <div className="idle-stat">
            <div className="idle-stat-val">{avgScore} / 100</div>
            <div className="idle-stat-lbl">Ø Fahr-Score</div>
          </div>
        </div>

        <button
          id="btn-start-demo-orb"
          type="button"
          className="btn btn-ghost"
          onClick={() => onStartTrip('simulation')}
        >
          <Sparkles size={14} color="var(--emerald-bright)" />
          G-Punkt als Demo testen
        </button>
      </div>
    </div>
  );
};
