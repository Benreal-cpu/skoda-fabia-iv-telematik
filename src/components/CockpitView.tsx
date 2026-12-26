import React, { useState } from 'react';
import {
  Play,
  Square,
  FlipHorizontal2,
  MapPin,
  Flag,
  Fuel,
  Flame,
  AlertTriangle,
  Gauge,
  Compass,
  Radio,
} from 'lucide-react';
import type { FuelAnalytics } from '../utils/telemetry';
import { formatDeNumber } from '../utils/telemetry';
import type { TripCategory, VehicleProfile } from '../types';

export type SensorSourceMode = 'gps' | 'simulation';
export type SimProfile = 'cruise' | 'autobahn' | 'brake' | 'corner' | 'stopped';

export interface LiveTelemetryState {
  isRecording: boolean;
  sourceMode: SensorSourceMode;
  autoStartedByRoutine: boolean;
  wakeLockActive: boolean;
  gpsStatusText: string;
  speedKmh: number;
  altitudeM: number;
  gradePercent: number;
  gLong: number;
  gLat: number;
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
}

interface CockpitViewProps {
  live: LiveTelemetryState;
  vehicle: VehicleProfile;
  fuelAnalytics: FuelAnalytics;
  onStartTrip: (mode?: SensorSourceMode) => void;
  onStopTrip: () => void;
  onSwitchSourceMode: (mode: SensorSourceMode) => void;
  onSetCategory: (cat: TripCategory) => void;
  onTriggerSimManeuver: (profile: SimProfile) => void;
  onAddManualMarker: (label: string) => void;
  onQuickSaveParking: () => void;
  onGoToFuel: () => void;
  onCancelAutoStop: () => void;
  onTriggerCrashTest: () => void;
}

export const CockpitView: React.FC<CockpitViewProps> = ({
  live,
  vehicle,
  fuelAnalytics,
  onStartTrip,
  onStopTrip,
  onSwitchSourceMode,
  onSetCategory,
  onTriggerSimManeuver,
  onAddManualMarker,
  onQuickSaveParking,
  onGoToFuel,
  onCancelAutoStop,
  onTriggerCrashTest,
}) => {
  const [hudOpen, setHudOpen] = useState(false);
  const [hudMirrored, setHudMirrored] = useState(true);

  // Fabia IV analog/digital cluster typically shows ~4% + 1 km/h above true GPS speed
  const fabiaClusterSpeed =
    live.speedKmh < 3 ? 0 : Math.round(live.speedKmh * 1.035 + 1.4);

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

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) {
      return `${hrs}:${String(mins % 60).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  // Speedometer SVG Arc math (240 deg sweep from -210 deg to +30 deg)
  const maxGaugeSpeed = 200;
  const speedRatio = Math.min(1, Math.max(0, live.speedKmh / maxGaugeSpeed));
  const arcRadius = 92;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const sweepFraction = 0.68; // ~245 degrees
  const totalArcLen = arcCircumference * sweepFraction;
  const activeArcLen = totalArcLen * speedRatio;
  const speedColor =
    live.speedKmh > 140
      ? 'var(--crimson)'
      : live.speedKmh > 120
        ? 'var(--amber)'
        : 'var(--emerald)';

  // G-Force radar dot position (max scale 0.7g = 56px radius)
  const maxGScale = 0.7;
  const dotX = Math.max(-56, Math.min(56, (live.gLat / maxGScale) * 56));
  const dotY = Math.max(-56, Math.min(56, (-live.gLong / maxGScale) * 56));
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
              gap: '12px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              id="btn-hud-toggle-mirror"
              type="button"
              className="btn btn-sm"
              style={{ background: '#0c1410', color: '#19f08c', borderColor: '#1f4d36' }}
              onClick={() => setHudMirrored((m) => !m)}
            >
              <FlipHorizontal2 size={16} />
              {hudMirrored ? 'Gespiegelt (Frontscheibe)' : 'Normalansicht'}
            </button>
            <button
              id="btn-hud-close"
              type="button"
              className="btn btn-sm"
              style={{ background: '#141414', color: '#d5e2dc' }}
              onClick={() => setHudOpen(false)}
            >
              HUD beenden
            </button>
          </div>

          <div
            className={hudMirrored ? 'hud-mirrored' : ''}
            style={{
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
            }}
          >
            <div className="hud-speed">{Math.round(live.speedKmh)}</div>
            <div
              style={{
                fontSize: '1.35rem',
                fontWeight: 700,
                letterSpacing: '0.12em',
                color: '#8af7c4',
              }}
            >
              KM/H · GPS
            </div>
            <div
              style={{
                display: 'flex',
                gap: '28px',
                fontSize: '1.3rem',
                fontWeight: 700,
                color: '#e5fff2',
                marginTop: '12px',
              }}
              className="tabular"
            >
              <span>{formatDeNumber(live.instantL100, 1)} L/100</span>
              <span>{formatDeNumber(totalG, 2)} g</span>
              <span>Rest {liveRemainingKm} km</span>
            </div>
          </div>

          <div
            style={{
              textAlign: 'center',
              fontSize: '0.8rem',
              color: '#5a7a6b',
            }}
          >
            S24 Ultra aufs Armaturenbrett legen · Tippen zum Schließen
          </div>
        </div>
      )}

      {/* Auto-Start Routine Banner */}
      {live.autoStartedByRoutine && live.isRecording && (
        <div
          className="panel"
          style={{
            padding: '12px 16px',
            borderColor: 'hsla(154, 82%, 44%, 0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Radio size={18} color="var(--emerald)" />
            <span style={{ fontSize: '0.84rem', fontWeight: 620 }}>
              Android-Auto-Kabelstart (<code>?autostart=1</code>) aktiv – Aufzeichnung & Wake-Lock laufen.
            </span>
          </div>
        </div>
      )}

      {/* Auto-Stop Standstill Countdown Banner */}
      {live.autoStopCountdownSec !== null && live.isRecording && (
        <div
          className="panel"
          style={{
            padding: '13px 16px',
            borderColor: 'hsla(37, 92%, 55%, 0.5)',
            background: 'hsla(37, 92%, 12%, 0.45)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <AlertTriangle size={18} color="var(--amber)" />
            <span style={{ fontSize: '0.85rem', fontWeight: 640, color: 'var(--amber)' }}>
              Stillstand erkannt: Fahrtende & Parkplatz-Speicherung in{' '}
              <strong className="tabular">{live.autoStopCountdownSec} s</strong>
            </span>
          </div>
          <button
            id="btn-cancel-autostop"
            type="button"
            className="btn btn-sm btn-amber"
            onClick={onCancelAutoStop}
          >
            Weiterfahren (Ampel/Stau)
          </button>
        </div>
      )}

      {/* Mode & Category Control Strip */}
      <section className="panel" style={{ padding: '14px 16px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div className="segmented" role="group" aria-label="Sensorquelle">
            <button
              id="btn-mode-gps"
              type="button"
              className={`seg-btn ${live.sourceMode === 'gps' ? 'active' : ''}`}
              onClick={() => onSwitchSourceMode('gps')}
            >
              S24 Ultra GPS & Sensoren
            </button>
            <button
              id="btn-mode-sim"
              type="button"
              className={`seg-btn ${live.sourceMode === 'simulation' ? 'active' : ''}`}
              onClick={() => onSwitchSourceMode('simulation')}
            >
              Fahrt-Simulator (Live-Test)
            </button>
          </div>

          <div className="segmented" role="group" aria-label="Fahrtkategorie">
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
        </div>
      </section>

      {/* Main AMOLED Cockpit Grid */}
      <div className="cockpit-grid">
        {/* Left: GPS Speedometer & Primary Driving Readouts */}
        <section className="panel-oled" aria-label="GPS Tacho und Primärinstrumente">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '4px',
            }}
          >
            <span className="eyebrow">{live.gpsStatusText}</span>
            <span
              className={`chip ${live.wakeLockActive ? 'chip-emerald' : ''}`}
              title="Hält das S24 Ultra Display in der Halterung wach"
            >
              {live.wakeLockActive ? 'Wake Lock aktiv' : 'Standby'}
            </span>
          </div>

          <div className="speedo-stage">
            <svg
              viewBox="0 0 230 175"
              style={{ width: '100%', maxWidth: '285px', overflow: 'visible' }}
              aria-hidden="true"
            >
              {/* Background Track Arc */}
              <circle
                cx="115"
                cy="112"
                r={arcRadius}
                fill="none"
                stroke="hsl(210, 20%, 13%)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${totalArcLen} ${arcCircumference}`}
                transform="rotate(148 115 112)"
              />
              {/* Active Speed Arc */}
              <circle
                cx="115"
                cy="112"
                r={arcRadius}
                fill="none"
                stroke={speedColor}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${activeArcLen} ${arcCircumference}`}
                transform="rotate(148 115 112)"
                style={{ transition: 'stroke-dasharray 200ms linear, stroke 200ms ease' }}
              />
              <text
                x="115"
                y="112"
                textAnchor="middle"
                fill="var(--text-primary)"
                fontSize="58"
                fontWeight="800"
                letterSpacing="-2"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {Math.round(live.speedKmh)}
              </text>
              <text
                x="115"
                y="136"
                textAnchor="middle"
                fill="var(--text-secondary)"
                fontSize="12.5"
                fontWeight="650"
                letterSpacing="1.4"
              >
                KM/H GPS
              </text>
              <text
                x="115"
                y="157"
                textAnchor="middle"
                fill="var(--text-muted)"
                fontSize="11"
                fontWeight="500"
              >
                Fabia-Tacho ca. {fabiaClusterSpeed} km/h
              </text>
            </svg>
          </div>

          <div className="metrics-row" style={{ marginTop: '8px' }}>
            <div className="metric-box">
              <span className="eyebrow">Momentanverbrauch</span>
              <div className="metric-value">
                {live.speedKmh > 18 && live.gLong < -0.08
                  ? '0,0'
                  : formatDeNumber(live.instantL100, 1)}
                <span className="metric-unit">
                  {live.speedKmh < 2 ? 'L/h Stopp' : 'L/100 km'}
                </span>
              </div>
              <span className="metric-sub">
                {live.speedKmh > 18 && live.gLong < -0.08
                  ? 'TSI Schubabschaltung aktiv'
                  : `Fahrt-Ø ${formatDeNumber(live.avgL100, 1)} L/100 km`}
              </span>
            </div>

            <div className="metric-box">
              <span className="eyebrow">Höhe & Steigung</span>
              <div className="metric-value">
                {Math.round(live.altitudeM)}
                <span className="metric-unit">m ü. NN</span>
              </div>
              <span className="metric-sub">
                Steigung: {live.gradePercent > 0 ? '+' : ''}
                {formatDeNumber(live.gradePercent, 1)} %
              </span>
            </div>

            <div className="metric-box">
              <span className="eyebrow">Etappe & Dauer</span>
              <div className="metric-value">
                {formatDeNumber(live.distanceKm, 2)}
                <span className="metric-unit">km</span>
              </div>
              <span className="metric-sub">
                Zeit {formatDuration(live.elapsedSec)} · Stand {Math.floor(live.idleSec / 60)}m
              </span>
            </div>

            <div className="metric-box">
              <span className="eyebrow">Live-Fahrtkosten</span>
              <div className="metric-value">
                {formatDeNumber(live.tripFuelCostEur, 2)}
                <span className="metric-unit">€ Sprit</span>
              </div>
              <span className="metric-sub">
                Vollkosten {formatDeNumber(live.tripFullCostEur, 2)} €
              </span>
            </div>
          </div>

          {/* 50L Live Fuel Bar */}
          <div style={{ marginTop: '14px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.78rem',
                marginBottom: '6px',
              }}
              className="tabular"
            >
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                50L-Tank live: <strong>{formatDeNumber(liveRemainingLiters, 1)} L</strong> (
                {Math.round(tankPct)} %)
              </span>
              <span
                style={{
                  color:
                    liveRemainingLiters <= vehicle.reserveLiters
                      ? 'var(--amber)'
                      : 'var(--emerald-bright)',
                  fontWeight: 700,
                }}
              >
                Rest ~{liveRemainingKm} km
              </span>
            </div>
            <div className="bar-track" title="Roter Strich = 7,0 L Reserve">
              <div
                className={`bar-fill ${
                  liveRemainingLiters <= vehicle.reserveLiters ? 'bar-fill-amber' : ''
                }`}
                style={{ width: `${tankPct}%` }}
              />
              <div className="reserve-marker" />
            </div>
          </div>
        </section>

        {/* Right: 2D G-Force Ball, Warm-Up Timer & Controls */}
        <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <h2 className="panel-title">G-Kraft-Dynamik & Warmfahr-Schutz</h2>
              <p className="panel-desc">S24-Ultra-Beschleunigungssensorik in Echtzeit</p>
            </div>
            <span className="chip chip-sky">{formatDeNumber(totalG, 2)} g</span>
          </div>

          {/* 2D G-Force Radar */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '148px 1fr',
              gap: '14px',
              alignItems: 'center',
            }}
          >
            <svg
              viewBox="-72 -72 144 144"
              style={{
                width: '148px',
                height: '148px',
                background: 'var(--bg-oled)',
                borderRadius: '50%',
                border: '1px solid var(--border-strong)',
              }}
              aria-label="2D G-Kraft-Anzeige"
            >
              {/* Crosshairs */}
              <line x1="-68" y1="0" x2="68" y2="0" stroke="hsla(208,20%,75%,0.12)" strokeWidth="1" />
              <line x1="0" y1="-68" x2="0" y2="68" stroke="hsla(208,20%,75%,0.12)" strokeWidth="1" />
              {/* 0.25g Eco Ring */}
              <circle
                cx="0"
                cy="0"
                r={(0.25 / maxGScale) * 56}
                fill="none"
                stroke="hsla(154, 82%, 44%, 0.35)"
                strokeDasharray="3 3"
                strokeWidth="1.2"
              />
              {/* 0.50g Harsh Ring */}
              <circle
                cx="0"
                cy="0"
                r={(0.5 / maxGScale) * 56}
                fill="none"
                stroke="hsla(37, 92%, 55%, 0.38)"
                strokeWidth="1.2"
              />
              <text x="0" y="-58" textAnchor="middle" fill="var(--text-muted)" fontSize="8">
                BREMSEN
              </text>
              <text x="0" y="64" textAnchor="middle" fill="var(--text-muted)" fontSize="8">
                BESCHL.
              </text>
              {/* Live G-Ball */}
              <circle
                cx={dotX}
                cy={dotY}
                r="7.5"
                fill={totalG > 0.42 ? 'var(--crimson)' : totalG > 0.26 ? 'var(--amber)' : 'var(--emerald)'}
                style={{ transition: 'cx 120ms linear, cy 120ms linear' }}
              />
            </svg>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div className="metric-box" style={{ padding: '9px 12px' }}>
                <span className="eyebrow">Spitzenwerte (Fahrt)</span>
                <div style={{ fontSize: '0.82rem', display: 'grid', gap: '3px' }} className="tabular">
                  <span>Bremsen: <strong>{formatDeNumber(live.peakBrakeG, 2)} g</strong></span>
                  <span>Beschl.: <strong>{formatDeNumber(live.peakAccelG, 2)} g</strong></span>
                  <span>Kurve: <strong>{formatDeNumber(live.peakCornerG, 2)} g</strong></span>
                </div>
              </div>

              {/* TSI Cold-Start Warmup Indicator */}
              <div className="metric-box" style={{ padding: '9px 12px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.75rem',
                    marginBottom: '4px',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 650 }}>
                    <Flame
                      size={14}
                      color={live.warmupProgressPct >= 100 ? 'var(--emerald)' : 'var(--amber)'}
                    />
                    {live.warmupProgressPct >= 100 ? 'Motor betriebswarm' : 'TSI Warmfahr-Phase'}
                  </span>
                  <span className="tabular">{Math.round(live.warmupProgressPct)} %</span>
                </div>
                <div className="bar-track" style={{ height: '7px' }}>
                  <div
                    className={`bar-fill ${live.warmupProgressPct < 100 ? 'bar-fill-amber' : ''}`}
                    style={{ width: `${live.warmupProgressPct}%` }}
                  />
                </div>
                <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {live.warmupProgressPct >= 100
                    ? 'Öl auf Zieltemperatur (~90 °C)'
                    : 'Bis 100 % sanft unter 3.000 U/min bleiben'}
                </span>
              </div>
            </div>
          </div>

          {/* Primary Cockpit Action Buttons */}
          <div className="action-strip" style={{ marginTop: 'auto' }}>
            {!live.isRecording ? (
              <button
                id="btn-start-trip"
                type="button"
                className="btn btn-primary"
                onClick={() => onStartTrip()}
              >
                <Play size={18} />
                Fahrt starten
              </button>
            ) : (
              <button
                id="btn-stop-trip"
                type="button"
                className="btn btn-danger"
                onClick={onStopTrip}
              >
                <Square size={18} />
                Fahrt speichern
              </button>
            )}

            <button
              id="btn-open-hud"
              type="button"
              className="btn"
              onClick={() => setHudOpen(true)}
            >
              <FlipHorizontal2 size={17} />
              HUD-Spiegel
            </button>

            <button
              id="btn-mark-event"
              type="button"
              className="btn"
              onClick={() => onAddManualMarker('Fahrer-Markierung (Gefahr / Notiz)')}
            >
              <Flag size={17} />
              Markieren {live.markerCount > 0 ? `(${live.markerCount})` : ''}
            </button>

            <button
              id="btn-save-parking-quick"
              type="button"
              className="btn"
              onClick={onQuickSaveParking}
            >
              <MapPin size={17} />
              Parkplatz merken
            </button>

            <button
              id="btn-goto-fuel-quick"
              type="button"
              className="btn"
              onClick={onGoToFuel}
            >
              <Fuel size={17} />
              50L Tanken
            </button>
          </div>
        </section>
      </div>

      {/* Interactive Driving Simulator Test Bench (when in Simulation mode) */}
      {live.sourceMode === 'simulation' && (
        <section className="panel" style={{ padding: '14px 16px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              marginBottom: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Gauge size={17} color="var(--emerald)" />
              <span style={{ fontSize: '0.85rem', fontWeight: 680 }}>
                Live-Manöver im Simulator auslösen
              </span>
            </div>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              Ideal zum sofortigen Testen von Score, G-Ball, Auto-Stopp & Crash-Watch
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              id="btn-sim-cruise"
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (!live.isRecording) onStartTrip('simulation');
                onTriggerSimManeuver('cruise');
              }}
            >
              <Compass size={14} />
              Landstraße Eco (84 km/h)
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
              Autobahn (142 km/h)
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
              Starkes Bremsen (-0,52 g)
            </button>
            <button
              id="btn-sim-corner"
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (!live.isRecording) onStartTrip('simulation');
                onTriggerSimManeuver('corner');
              }}
            >
              Serpentine (0,45 g Quer)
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
              Einparken / Auto-Stopp (10s Test)
            </button>
            <button
              id="btn-sim-crash"
              type="button"
              className="btn btn-sm btn-danger"
              onClick={onTriggerCrashTest}
            >
              Crash-Watch Notfall testen
            </button>
          </div>
        </section>
      )}
    </>
  );
};
