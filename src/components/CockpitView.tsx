import React, { useEffect, useState } from 'react';
import {
  Play,
  Square,
  FlipHorizontal2,
  MapPin,
  Flag,
  Fuel,
  Flame,
  AlertTriangle,
  Crosshair,
  Timer,
  SlidersHorizontal,
  Radio,
  RotateCcw,
} from 'lucide-react';
import type { FuelAnalytics } from '../utils/telemetry';
import { formatCompassDirection, formatDeNumber } from '../utils/telemetry';
import type { SprintRecords, TripCategory, VehicleProfile } from '../types';

export type SensorSourceMode = 'gps' | 'simulation';
export type SimProfile = 'cruise' | 'autobahn' | 'brake' | 'corner' | 'sprint' | 'stopped';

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
  gLong: number;
  gLat: number;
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
  category: TripCategory;
  markerCount: number;
  speedLimitKmh: number | null;
  currentSprints: SprintRecords;
}

interface CockpitViewProps {
  live: LiveTelemetryState;
  vehicle: VehicleProfile;
  fuelAnalytics: FuelAnalytics;
  bestSprints: SprintRecords;
  onStartTrip: (mode?: SensorSourceMode) => void;
  onStopTrip: () => void;
  onSwitchSourceMode: (mode: SensorSourceMode) => void;
  onSetCategory: (cat: TripCategory) => void;
  onSetSpeedLimit: (limit: number | null) => void;
  onCalibrateMount: () => void;
  onResetSprints: () => void;
  onTriggerSimManeuver: (profile: SimProfile) => void;
  onAddManualMarker: (label: string) => void;
  onQuickSaveParking: () => void;
  onGoToFuel: () => void;
  onCancelAutoStop: () => void;
  onTriggerCrashTest: () => void;
}

const STVO_LIMITS: Array<number | null> = [30, 50, 70, 80, 100, 120, 130, null];

export const CockpitView: React.FC<CockpitViewProps> = ({
  live,
  vehicle,
  fuelAnalytics,
  bestSprints,
  onStartTrip,
  onStopTrip,
  onSwitchSourceMode,
  onSetCategory,
  onSetSpeedLimit,
  onCalibrateMount,
  onResetSprints,
  onTriggerSimManeuver,
  onAddManualMarker,
  onQuickSaveParking,
  onGoToFuel,
  onCancelAutoStop,
  onTriggerCrashTest,
}) => {
  const [hudOpen, setHudOpen] = useState(false);
  const [hudMirrored, setHudMirrored] = useState(true);
  const [limitPickerOpen, setLimitPickerOpen] = useState(false);
  const [toolsExpanded, setToolsExpanded] = useState(false);

  // Lock body scroll when full-screen HUD is open
  useEffect(() => {
    if (!hudOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [hudOpen]);

  const fabiaClusterSpeed =
    live.speedKmh < 2.5 ? 0 : Math.round(live.speedKmh * 1.035 + 1.3);

  const liveRemainingLiters = Math.max(
    0,
    fuelAnalytics.estimatedRemainingLiters - live.tripFuelLiters
  );
  const liveRemainingKm = Math.round(
    (liveRemainingLiters / Math.max(3.6, fuelAnalytics.realConsumptionL100)) * 100
  );
  const tankPct = Math.min(
    100,
    Math.max(0, (liveRemainingLiters / vehicle.tankCapacityLiters) * 100)
  );

  const tolerance = vehicle.speedLimitToleranceKmh ?? 5;
  const isOverSpeedLimit =
    live.speedLimitKmh !== null && live.speedKmh > live.speedLimitKmh + tolerance;
  const overLimitDelta =
    live.speedLimitKmh !== null ? Math.round(live.speedKmh - live.speedLimitKmh) : 0;

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) {
      return `${hrs}:${String(mins % 60).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  // Symmetrical Virtual Cockpit Chrono-Speedometer Geometry (0..200 km/h)
  const maxGaugeSpeed = 200;
  const speedRatio = Math.min(1, Math.max(0, live.speedKmh / maxGaugeSpeed));
  const cx = 125;
  const cy = 118;
  const arcRadius = 85;
  const startDeg = 147.6;
  const sweepDeg = 244.8;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const totalArcLen = arcCircumference * (sweepDeg / 360);
  const activeArcLen = totalArcLen * speedRatio;

  const activeAngleRad = ((startDeg + speedRatio * sweepDeg) * Math.PI) / 180;
  const tipX = cx + arcRadius * Math.cos(activeAngleRad);
  const tipY = cy + arcRadius * Math.sin(activeAngleRad);

  const limitAngleRad =
    live.speedLimitKmh !== null
      ? ((startDeg + Math.min(1, live.speedLimitKmh / maxGaugeSpeed) * sweepDeg) * Math.PI) / 180
      : null;

  const isCoastingCutOff = live.speedKmh > 18 && live.gLong < -0.08;
  const driveStateLabel = isOverSpeedLimit
    ? `+${overLimitDelta} KM/H TEMPOLIMIT`
    : live.speedKmh < 2
      ? live.isRecording
        ? 'AUFZEICHNUNG · STOPP'
        : 'FREIFAHRT · BEREIT'
      : isCoastingCutOff
        ? 'ECO · 0,0 L SCHUB'
        : live.speedKmh > 132
          ? 'AUTOBAHN DYNAMIK'
          : 'TSI EFFIZIENZ';

  // 2D G-Force radar dot position (max scale 0.7g = 44px radius in compact 116px dial)
  const maxGScale = 0.7;
  const gRadiusPx = 44;
  const dotX = Math.max(-gRadiusPx, Math.min(gRadiusPx, (live.gLat / maxGScale) * gRadiusPx));
  const dotY = Math.max(-gRadiusPx, Math.min(gRadiusPx, (-live.gLong / maxGScale) * gRadiusPx));
  const totalG = Math.hypot(live.gLong, live.gLat);

  return (
    <>
      {/* Full-Screen Pitch-Black Windshield HUD Overlay */}
      {hudOpen && (
        <div
          id="windshield-hud-overlay"
          className="hud-overlay"
          onClick={() => setHudOpen(false)}
          role="button"
          tabIndex={0}
          aria-label="HUD schließen"
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              id="btn-hud-toggle-mirror"
              type="button"
              className="btn btn-sm"
              style={{ background: '#0b1510', color: '#20f593', borderColor: '#1f4d36' }}
              onClick={() => setHudMirrored((m) => !m)}
            >
              <FlipHorizontal2 size={15} />
              {hudMirrored ? 'Gespiegelt (Scheibe)' : 'Normalansicht'}
            </button>
            <button
              id="btn-hud-close"
              type="button"
              className="btn btn-sm"
              style={{ background: '#161616', color: '#e2ece7' }}
              onClick={() => setHudOpen(false)}
            >
              Schließen
            </button>
          </div>

          <div
            className={hudMirrored ? 'hud-mirrored' : ''}
            style={{
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            {live.speedLimitKmh !== null && (
              <div
                className={`speed-sign ${isOverSpeedLimit ? 'speed-sign-alert' : ''}`}
                style={{ width: '58px', height: '58px', fontSize: '1.25rem' }}
              >
                {live.speedLimitKmh}
              </div>
            )}
            <div
              className="hud-speed"
              style={{ color: isOverSpeedLimit ? '#ff4d4f' : '#20f593' }}
            >
              {Math.round(live.speedKmh)}
            </div>
            <div
              style={{
                fontSize: '1.15rem',
                fontWeight: 750,
                letterSpacing: '0.14em',
                color: isOverSpeedLimit ? '#fca5a5' : '#8af7c4',
              }}
            >
              {isOverSpeedLimit ? `TEMPOLIMIT +${overLimitDelta} KM/H` : 'KM/H · GPS'}
            </div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: '20px',
                fontSize: '1.15rem',
                fontWeight: 700,
                color: '#e5fff2',
                marginTop: '6px',
              }}
              className="tabular"
            >
              <span>{formatDeNumber(live.instantL100, 1)} L/100</span>
              <span>{formatDeNumber(totalG, 2)} g</span>
              <span>Rest {liveRemainingKm} km</span>
            </div>
          </div>

          <div style={{ textAlign: 'center', fontSize: '0.76rem', color: '#5c7c6d' }}>
            S24 Ultra aufs Armaturenbrett legen · Tippen zum Beenden
          </div>
        </div>
      )}

      {/* Auto-Start Routine Active Notice */}
      {live.autoStartedByRoutine && live.isRecording && (
        <div
          className="panel"
          style={{
            padding: '10px 14px',
            borderColor: 'rgba(20, 201, 123, 0.4)',
            display: 'flex',
            alignItems: 'center',
            gap: '9px',
          }}
        >
          <Radio size={16} color="var(--emerald-bright)" />
          <span style={{ fontSize: '0.8rem', fontWeight: 630 }}>
            Auto-Start aktiv – Fahrt & Parkplatz werden automatisch erfasst.
          </span>
        </div>
      )}

      {/* Auto-Stop Standstill Countdown Banner */}
      {live.autoStopCountdownSec !== null && live.isRecording && (
        <div
          className="panel"
          style={{
            padding: '11px 14px',
            borderColor: 'rgba(245, 158, 11, 0.5)',
            background: 'rgba(120, 53, 15, 0.35)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertTriangle size={16} color="var(--amber)" />
            <span style={{ fontSize: '0.81rem', fontWeight: 650, color: 'var(--amber)' }}>
              Park-Stillstand: Speichern in <strong className="tabular">{live.autoStopCountdownSec} s</strong>
            </span>
          </div>
          <button
            id="btn-cancel-autostop"
            type="button"
            className="btn btn-sm btn-amber"
            onClick={onCancelAutoStop}
          >
            Weiterfahren
          </button>
        </div>
      )}

      {/* Main Responsive Cockpit Grid (1 Col Portrait, 2 Col Landscape/Tablet) */}
      <div className="cockpit-grid">
        {/* LEFT / PRIMARY: Speedometer Binnacle + Core Readouts */}
        <section className="panel-oled" aria-label="GPS Tacho und Primärinstrumente">
          {/* Top Instrument Header: StVO Speed Limit Sign + Compass/GPS Pill */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
              marginBottom: '2px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                id="btn-speed-limit-sign"
                type="button"
                className={`speed-sign ${
                  live.speedLimitKmh === null ? 'speed-sign-unlimited' : ''
                } ${isOverSpeedLimit ? 'speed-sign-alert' : ''}`}
                onClick={() => setLimitPickerOpen((o) => !o)}
                title="StVO-Tempolimit-Warner wählen"
              >
                {live.speedLimitKmh ?? '∞'}
              </button>
              <div style={{ minWidth: 0 }}>
                <span className="eyebrow">Tempolimit</span>
                <span
                  style={{
                    fontSize: '0.73rem',
                    fontWeight: 650,
                    color: isOverSpeedLimit ? 'var(--crimson)' : 'var(--text-secondary)',
                  }}
                >
                  {live.speedLimitKmh ? `Max ${live.speedLimitKmh} km/h` : ' Richtgeschw.'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
              <span
                className={`chip ${
                  live.sourceMode === 'simulation'
                    ? 'chip-amber'
                    : live.gpsAccuracyM !== null
                      ? 'chip-emerald'
                      : ''
                }`}
              >
                {live.sourceMode === 'simulation'
                  ? 'SIMULATOR'
                  : live.gpsAccuracyM !== null
                    ? `GPS ±${Math.round(live.gpsAccuracyM)} m`
                    : 'GPS Suche…'}
              </span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }} className="tabular">
                {formatCompassDirection(live.headingDeg)} · {Math.round(live.altitudeM)} m
              </span>
            </div>
          </div>

          {/* Inline StVO Speed-Limit Quick Selector */}
          {limitPickerOpen && (
            <div
              className="segmented-scroll"
              style={{
                margin: '8px 0 4px',
                padding: '7px 8px',
                background: 'rgba(5, 8, 12, 0.85)',
                borderRadius: '12px',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {STVO_LIMITS.map((lim) => (
                <button
                  key={lim ?? 'free'}
                  type="button"
                  className={`seg-btn ${live.speedLimitKmh === lim ? 'active' : ''}`}
                  onClick={() => {
                    onSetSpeedLimit(lim);
                    setLimitPickerOpen(false);
                  }}
                >
                  {lim ? `${lim} km/h` : 'Frei (∞)'}
                </button>
              ))}
            </div>
          )}

          {/* Precision Škoda Chrono-Speedometer */}
          <div className="speedo-stage">
            <svg
              viewBox="0 0 250 188"
              style={{ width: '100%', maxWidth: '258px', display: 'block' }}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="skodaSpeedGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0ec271" />
                  <stop offset="60%" stopColor="#2cf29c" />
                  <stop
                    offset="100%"
                    stopColor={
                      isOverSpeedLimit ? '#ef4444' : live.speedKmh > 132 ? '#f59e0b' : '#7bfad0'
                    }
                  />
                </linearGradient>
                <radialGradient id="dialInnerGlow" cx="50%" cy="52%" r="50%">
                  <stop
                    offset="0%"
                    stopColor={
                      isOverSpeedLimit
                        ? 'rgba(239, 68, 68, 0.16)'
                        : 'rgba(20, 201, 123, 0.12)'
                    }
                  />
                  <stop offset="100%" stopColor="rgba(5, 8, 12, 0)" />
                </radialGradient>
              </defs>

              <circle cx={cx} cy={cy} r="70" fill="url(#dialInnerGlow)" />

              {/* Scale Ticks 0..200 km/h */}
              {Array.from({ length: 21 }, (_, idx) => {
                const spd = idx * 10;
                const isMajor = spd % 20 === 0;
                const isLabel = spd % 40 === 0;
                const deg = startDeg + (spd / maxGaugeSpeed) * sweepDeg;
                const rad = (deg * Math.PI) / 180;
                const rInner = isMajor ? 95.5 : 98.5;
                const rOuter = 103;
                const x1 = cx + rInner * Math.cos(rad);
                const y1 = cy + rInner * Math.sin(rad);
                const x2 = cx + rOuter * Math.cos(rad);
                const y2 = cy + rOuter * Math.sin(rad);
                const lx = cx + 114.5 * Math.cos(rad);
                const ly = cy + 114.5 * Math.sin(rad) + 3.2;
                const passed = live.speedKmh >= spd && live.speedKmh > 0.5;

                return (
                  <g key={spd}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={
                        passed
                          ? isOverSpeedLimit && live.speedLimitKmh && spd > live.speedLimitKmh
                            ? 'var(--crimson)'
                            : 'var(--emerald-bright)'
                          : isMajor
                            ? 'rgba(200, 216, 232, 0.4)'
                            : 'rgba(200, 216, 232, 0.16)'
                      }
                      strokeWidth={isMajor ? '2' : '1.2'}
                      strokeLinecap="round"
                    />
                    {isLabel && (
                      <text
                        x={lx}
                        y={ly}
                        textAnchor="middle"
                        fill={passed ? 'var(--text-primary)' : 'var(--text-muted)'}
                        fontSize="9.5"
                        fontWeight="680"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {spd}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Background Track Arc */}
              <circle
                cx={cx}
                cy={cy}
                r={arcRadius}
                fill="none"
                stroke="#141e2b"
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray={`${totalArcLen} ${arcCircumference}`}
                transform={`rotate(${startDeg} ${cx} ${cy})`}
              />

              {/* Active Speed Arc */}
              <circle
                cx={cx}
                cy={cy}
                r={arcRadius}
                fill="none"
                stroke="url(#skodaSpeedGrad)"
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray={`${activeArcLen} ${arcCircumference}`}
                transform={`rotate(${startDeg} ${cx} ${cy})`}
                style={{ transition: 'stroke-dasharray 180ms linear' }}
              />

              {/* Red Speed-Limit Marker Notch on Dial */}
              {limitAngleRad !== null && (
                <line
                  x1={cx + (arcRadius - 8) * Math.cos(limitAngleRad)}
                  y1={cy + (arcRadius - 8) * Math.sin(limitAngleRad)}
                  x2={cx + (arcRadius + 8) * Math.cos(limitAngleRad)}
                  y2={cy + (arcRadius + 8) * Math.sin(limitAngleRad)}
                  stroke="#ef4444"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              )}

              {/* Indicator Tip Dot */}
              <circle
                cx={tipX}
                cy={tipY}
                r="5.8"
                fill="#f0fdf4"
                stroke={isOverSpeedLimit ? 'var(--crimson)' : 'var(--emerald)'}
                strokeWidth="2.4"
              />

              {/* Digital Speed Readout */}
              <text
                x={cx}
                y={cy + 2}
                textAnchor="middle"
                fill={isOverSpeedLimit ? '#fca5a5' : 'var(--text-primary)'}
                fontSize="56"
                fontWeight="820"
                letterSpacing="-2.2"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {Math.round(live.speedKmh)}
              </text>
              <text
                x={cx}
                y={cy + 21}
                textAnchor="middle"
                fill={isOverSpeedLimit ? 'var(--crimson)' : 'var(--emerald-bright)'}
                fontSize="10.5"
                fontWeight="760"
                letterSpacing="1.6"
              >
                KM/H · GPS
              </text>

              {/* Drive State Pill */}
              <rect
                x={cx - 62}
                y={cy + 31}
                width="124"
                height="18"
                rx="9"
                fill={isOverSpeedLimit ? 'rgba(127, 29, 29, 0.7)' : 'rgba(13, 20, 29, 0.92)'}
                stroke={
                  isOverSpeedLimit ? 'rgba(239, 68, 68, 0.5)' : 'rgba(196, 214, 232, 0.15)'
                }
              />
              <text
                x={cx}
                y={cy + 43.2}
                textAnchor="middle"
                fill={
                  isOverSpeedLimit
                    ? '#fecaca'
                    : isCoastingCutOff
                      ? 'var(--emerald-bright)'
                      : 'var(--text-secondary)'
                }
                fontSize="8.4"
                fontWeight="750"
                letterSpacing="0.65"
              >
                {driveStateLabel}
              </text>

              <text
                x={cx}
                y={cy + 63}
                textAnchor="middle"
                fill="var(--text-muted)"
                fontSize="10"
                fontWeight="540"
              >
                Fabia-Tacho ca. {fabiaClusterSpeed} km/h · Steigung{' '}
                {live.gradePercent > 0 ? '+' : ''}
                {formatDeNumber(live.gradePercent, 1)}%
              </text>
            </svg>
          </div>

          {/* 4 Compact Primary Driving Readouts */}
          <div className="metrics-row" style={{ marginTop: '4px' }}>
            <div className="metric-box">
              <span className="eyebrow">Verbrauch</span>
              <div className="metric-value">
                {isCoastingCutOff ? '0,0' : formatDeNumber(live.instantL100, 1)}
                <span className="metric-unit">{live.speedKmh < 2 ? 'Stopp' : 'L/100'}</span>
              </div>
              <span className="metric-sub">
                {isCoastingCutOff
                  ? 'Schubabschaltung'
                  : `Ø ${formatDeNumber(live.avgL100, 1)} L/100 km`}
              </span>
            </div>

            <div className="metric-box">
              <span className="eyebrow">Etappe & Zeit</span>
              <div className="metric-value">
                {formatDeNumber(live.distanceKm, 2)}
                <span className="metric-unit">km</span>
              </div>
              <span className="metric-sub">
                {formatDuration(live.elapsedSec)} · Stand {Math.floor(live.idleSec / 60)}m
              </span>
            </div>

            <div className="metric-box">
              <span className="eyebrow">50L-Tank & Rest</span>
              <div className="metric-value">
                {liveRemainingKm}
                <span className="metric-unit">km</span>
              </div>
              <span className="metric-sub">
                {formatDeNumber(liveRemainingLiters, 1)} L ({Math.round(tankPct)} %)
              </span>
            </div>

            <div className="metric-box">
              <span className="eyebrow">Fahrtkosten</span>
              <div className="metric-value">
                {formatDeNumber(live.tripFuelCostEur, 2)}
                <span className="metric-unit">€</span>
              </div>
              <span className="metric-sub">
                Vollkosten {formatDeNumber(live.tripFullCostEur, 2)} €
              </span>
            </div>
          </div>

          {/* Slim 50L Fuel Bar */}
          <div className="bar-track" style={{ marginTop: '10px' }} title="Roter Strich = 7,0 L Reserve">
            <div
              className={`bar-fill ${
                liveRemainingLiters <= vehicle.reserveLiters ? 'bar-fill-amber' : ''
              }`}
              style={{ width: `${tankPct}%` }}
            />
            <div className="reserve-marker" />
          </div>
        </section>

        {/* RIGHT / SECONDARY: G-Sensor Calibration, Sprint Timer & Controls */}
        <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Compact Overflow-Safe G-Force + Calibration Row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <h2 className="panel-title">3D G-Sensor & Warmfahr-Schutz</h2>
              <p className="panel-desc">
                {live.isMountCalibrated
                  ? 'Halterungswinkel kalibriert'
                  : 'Automatische Gravitations-Ausrichtung'}
              </p>
            </div>
            <button
              id="btn-calibrate-g"
              type="button"
              className="btn btn-sm"
              onClick={onCalibrateMount}
              title="Aktuelle Handy-Position in der Halterung als 0,00 g Nullpunkt speichern"
            >
              <Crosshair size={14} color="var(--emerald-bright)" />
              0,00 g Nullen
            </button>
          </div>

          {/* Responsive G-Force Radar + Peaks/Warmup (Fits 340px+ cleanly!) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '112px minmax(0, 1fr)',
              gap: '10px',
              alignItems: 'center',
            }}
          >
            <svg
              viewBox="-58 -58 116 116"
              style={{
                width: '112px',
                height: '112px',
                background: '#05080c',
                borderRadius: '50%',
                border: '1px solid var(--border-strong)',
                display: 'block',
              }}
              aria-label="2D G-Kraft-Anzeige"
            >
              <line x1="-54" y1="0" x2="54" y2="0" stroke="rgba(196,214,232,0.12)" strokeWidth="1" />
              <line x1="0" y1="-54" x2="0" y2="54" stroke="rgba(196,214,232,0.12)" strokeWidth="1" />
              <circle
                cx="0"
                cy="0"
                r={(0.25 / maxGScale) * gRadiusPx}
                fill="none"
                stroke="rgba(20, 201, 123, 0.35)"
                strokeDasharray="3 3"
                strokeWidth="1.2"
              />
              <circle
                cx="0"
                cy="0"
                r={(0.5 / maxGScale) * gRadiusPx}
                fill="none"
                stroke="rgba(245, 158, 11, 0.38)"
                strokeWidth="1.2"
              />
              <circle
                cx={dotX}
                cy={dotY}
                r="11"
                fill={
                  totalG > 0.42
                    ? 'rgba(239, 68, 68, 0.22)'
                    : totalG > 0.26
                      ? 'rgba(245, 158, 11, 0.22)'
                      : 'rgba(20, 201, 123, 0.2)'
                }
                style={{ transition: 'cx 110ms linear, cy 110ms linear' }}
              />
              <circle
                cx={dotX}
                cy={dotY}
                r="5.5"
                fill={
                  totalG > 0.42
                    ? 'var(--crimson)'
                    : totalG > 0.26
                      ? 'var(--amber)'
                      : 'var(--emerald-bright)'
                }
                stroke="#ffffff"
                strokeWidth="1.3"
                style={{ transition: 'cx 110ms linear, cy 110ms linear' }}
              />
            </svg>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', minWidth: 0 }}>
              <div className="metric-box" style={{ padding: '8px 10px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <span className="eyebrow">Live & Peaks</span>
                  <span
                    style={{ fontSize: '0.78rem', fontWeight: 760, color: 'var(--sky)' }}
                    className="tabular"
                  >
                    {formatDeNumber(totalG, 2)} g
                  </span>
                </div>
                <div
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '6px',
                  }}
                  className="tabular"
                >
                  <span>Brems {formatDeNumber(live.peakBrakeG, 2)}g</span>
                  <span>Kurve {formatDeNumber(live.peakCornerG, 2)}g</span>
                </div>
              </div>

              <div className="metric-box" style={{ padding: '8px 10px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.73rem',
                    marginBottom: '3px',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontWeight: 660,
                      minWidth: 0,
                    }}
                  >
                    <Flame
                      size={13}
                      color={live.warmupProgressPct >= 100 ? 'var(--emerald)' : 'var(--amber)'}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {live.warmupProgressPct >= 100 ? 'TSI Betriebswarm' : 'Warmfahr-Phase'}
                    </span>
                  </span>
                  <span className="tabular">{Math.round(live.warmupProgressPct)}%</span>
                </div>
                <div className="bar-track" style={{ height: '6px' }}>
                  <div
                    className={`bar-fill ${live.warmupProgressPct < 100 ? 'bar-fill-amber' : ''}`}
                    style={{ width: `${live.warmupProgressPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* TSI Sprint & Elasticity Performance Strip (0-100 / 60-100 / 80-120) */}
          <div
            className="metric-box"
            style={{
              padding: '9px 11px',
              background: 'rgba(8, 13, 19, 0.9)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '5px',
              }}
            >
              <span
                className="eyebrow"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <Timer size={12} color="var(--emerald-bright)" />
                TSI Elastizität & Sprint (GPS-Automatik)
              </span>
              <button
                id="btn-reset-sprints"
                type="button"
                onClick={onResetSprints}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  fontSize: '0.7rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                  padding: '0 2px',
                }}
              >
                <RotateCcw size={11} /> Reset
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '6px',
                textAlign: 'center',
              }}
              className="tabular"
            >
              {[
                {
                  label: '0–100',
                  cur: live.currentSprints.zeroTo100Sec,
                  best: bestSprints.zeroTo100Sec,
                },
                {
                  label: '60–100',
                  cur: live.currentSprints.sixtyTo100Sec,
                  best: bestSprints.sixtyTo100Sec,
                },
                {
                  label: '80–120',
                  cur: live.currentSprints.eightyTo120Sec,
                  best: bestSprints.eightyTo120Sec,
                },
              ].map((sp) => (
                <div
                  key={sp.label}
                  style={{
                    background: 'var(--bg-surface-1)',
                    borderRadius: '8px',
                    padding: '5px 4px',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                    {sp.label}
                  </div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 770, color: 'var(--text-primary)' }}>
                    {sp.cur !== null ? `${formatDeNumber(sp.cur, 1)}s` : '—'}
                  </div>
                  {sp.best !== null && (
                    <div style={{ fontSize: '0.62rem', color: 'var(--emerald-bright)' }}>
                      Best {formatDeNumber(sp.best, 1)}s
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Primary Driver Action Grid */}
          <div className="cockpit-actions">
            {!live.isRecording ? (
              <button
                id="btn-start-trip"
                type="button"
                className="btn btn-primary btn-hero"
                onClick={() => onStartTrip()}
              >
                <Play size={19} />
                Fahrt aufzeichnen
              </button>
            ) : (
              <button
                id="btn-stop-trip"
                type="button"
                className="btn btn-danger btn-hero"
                onClick={onStopTrip}
              >
                <Square size={18} />
                Fahrt beenden & speichern
              </button>
            )}

            <button
              id="btn-open-hud"
              type="button"
              className="btn"
              onClick={() => setHudOpen(true)}
            >
              <FlipHorizontal2 size={16} />
              HUD-Spiegel
            </button>

            <button
              id="btn-save-parking-quick"
              type="button"
              className="btn"
              onClick={onQuickSaveParking}
            >
              <MapPin size={16} />
              Parken merken
            </button>

            <button
              id="btn-mark-event"
              type="button"
              className="btn"
              onClick={() => onAddManualMarker('Fahrer-Markierung')}
            >
              <Flag size={16} />
              Markieren {live.markerCount > 0 ? `(${live.markerCount})` : ''}
            </button>

            <button
              id="btn-goto-fuel-quick"
              type="button"
              className="btn"
              onClick={onGoToFuel}
            >
              <Fuel size={16} />
              50L Tanken
            </button>
          </div>

          {/* Compact Single-Row Trip Category & Collapsible Mode/Simulator Drawer */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              paddingTop: '4px',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <div className="segmented-scroll" role="group" aria-label="Fahrtkategorie">
              {(['Arbeitsweg', 'Privat', 'Dienstlich', 'Urlaub'] as TripCategory[]).map((cat) => (
                <button
                  key={cat}
                  id={`btn-cockpit-cat-${cat.toLowerCase()}`}
                  type="button"
                  className={`seg-btn ${live.category === cat ? 'active' : ''}`}
                  onClick={() => onSetCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <button
              id="btn-toggle-sim-drawer"
              type="button"
              className={`seg-btn ${
                live.sourceMode === 'simulation' || toolsExpanded ? 'active' : ''
              }`}
              onClick={() => setToolsExpanded((v) => !v)}
              title="Sensorquelle & Simulator-Testmenü"
            >
              <SlidersHorizontal size={13} style={{ verticalAlign: '-2px', marginRight: '4px' }} />
              {live.sourceMode === 'gps' ? 'GPS' : 'Sim'}
            </button>
          </div>

          {toolsExpanded && (
            <div
              style={{
                background: '#070b10',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div className="segmented">
                <button
                  id="btn-mode-gps"
                  type="button"
                  className={`seg-btn ${live.sourceMode === 'gps' ? 'active' : ''}`}
                  onClick={() => onSwitchSourceMode('gps')}
                >
                  Echtes S24 Ultra GPS & 3D-Sensoren
                </button>
                <button
                  id="btn-mode-sim"
                  type="button"
                  className={`seg-btn ${live.sourceMode === 'simulation' ? 'active' : ''}`}
                  onClick={() => onSwitchSourceMode('simulation')}
                >
                  Demo-Simulator (Trockentest)
                </button>
              </div>

              {live.sourceMode === 'simulation' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button
                    id="btn-sim-cruise"
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      if (!live.isRecording) onStartTrip('simulation');
                      onTriggerSimManeuver('cruise');
                    }}
                  >
                    Landstraße 84
                  </button>
                  <button
                    id="btn-sim-sprint"
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      if (!live.isRecording) onStartTrip('simulation');
                      onTriggerSimManeuver('sprint');
                    }}
                  >
                    0–120 Sprint testen
                  </button>
                  <button
                    id="btn-sim-autobahn"
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      if (!live.isRecording) onStartTrip('simulation');
                      onTriggerSimManeuver('autobahn');
                    }}
                  >
                    Autobahn 142
                  </button>
                  <button
                    id="btn-sim-brake"
                    type="button"
                    className="btn btn-sm btn-amber"
                    onClick={() => {
                      if (!live.isRecording) onStartTrip('simulation');
                      onTriggerSimManeuver('brake');
                    }}
                  >
                    Bremsen -0,52g
                  </button>
                  <button
                    id="btn-sim-stop"
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      if (!live.isRecording) onStartTrip('simulation');
                      onTriggerSimManeuver('stopped');
                    }}
                  >
                    Auto-Stopp (10s)
                  </button>
                  <button
                    id="btn-sim-crash"
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={onTriggerCrashTest}
                  >
                    Crash-Test
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
};
