import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Gauge,
  Fuel,
  Route,
  Car,
  ShieldCheck,
  PhoneCall,
  XCircle,
  WifiOff,
  CheckCircle2,
  Sliders,
} from 'lucide-react';
import type {
  AppDatabase,
  FuelEntry,
  ParkingSpot,
  RoutePoint,
  SprintRecords,
  TabId,
  TelemetryEvent,
  TripCategory,
  TripRecord,
  VehicleProfile,
} from './types';
import {
  calculateTripScore,
  computeBearingDeg,
  computeFuelAnalytics,
  estimateInstantConsumptionL100,
  formatDeNumber,
  haversineKm,
  loadDatabase,
  playCockpitTone,
  saveDatabase,
} from './utils/telemetry';
import { createCleanDatabase, createDemoDatabase } from './data/initialData';
import { CockpitView } from './components/CockpitView';
import type {
  LiveTelemetryState,
  SensorSourceMode,
  SimProfile,
} from './components/CockpitView';
import { FuelManagerView } from './components/FuelManagerView';
import { TripsScoreView } from './components/TripsScoreView';
import { VehicleServiceView } from './components/VehicleServiceView';
import { RescueCardSvg, SafetyS24View } from './components/SafetyS24View';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

const EMPTY_SPRINTS: SprintRecords = {
  zeroTo100Sec: null,
  sixtyTo100Sec: null,
  eightyTo120Sec: null,
};

export function App() {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('tab') === 'fuel' ? 'fuel' : 'cockpit';
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Quick-Setup modal state ("Mein Fabia IV einrichten")
  const [quickSetupOpen, setQuickSetupOpen] = useState(false);
  const [setupOdo, setSetupOdo] = useState(() => String(Math.round(db.vehicle.odometerKm)));
  const [setupEngine, setSetupEngine] = useState<VehicleProfile['engineVariant']>(
    db.vehicle.engineVariant
  );
  const [setupTankL, setSetupTankL] = useState<number>(35);
  const [setupClearDemo, setSetupClearDemo] = useState<boolean>(true);

  // Crash-Watch modal state
  const [crashModalOpen, setCrashModalOpen] = useState(false);
  const [crashCountdown, setCrashCountdown] = useState(15);
  const [crashCoords, setCrashCoords] = useState({ lat: 50.1109, lng: 8.6821, alt: 114 });
  const [userGpsCoords, setUserGpsCoords] = useState<{ lat: number; lng: number } | null>({
    lat: 50.1109,
    lng: 8.6821,
  });

  // Live Cockpit Telemetry state (defaults to real S24 Ultra GPS when available!)
  const [live, setLive] = useState<LiveTelemetryState>(() => ({
    isRecording: false,
    sourceMode: typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'gps' : 'simulation',
    autoStartedByRoutine: false,
    wakeLockActive: false,
    gpsAccuracyM: null,
    headingDeg: null,
    gpsStatusText: 'S24 Ultra Live-GPS bereit',
    speedKmh: 0,
    altitudeM: 114,
    gradePercent: 0,
    gLong: 0,
    gLat: 0,
    isMountCalibrated: false,
    peakBrakeG: 0,
    peakAccelG: 0,
    peakCornerG: 0,
    elapsedSec: 0,
    idleSec: 0,
    distanceKm: 0,
    instantL100: 0,
    avgL100: db.vehicle.baselineConsumptionL100,
    tripFuelLiters: 0,
    tripFuelCostEur: 0,
    tripFullCostEur: 0,
    warmupProgressPct: 0,
    autoStopCountdownSec: null,
    category: 'Arbeitsweg',
    markerCount: 0,
    speedLimitKmh: 100,
    currentSprints: { ...EMPTY_SPRINTS },
  }));

  // Mutable refs for active trip trajectory, 3D mount calibration & sprint timers
  const pointsRef = useRef<RoutePoint[]>([]);
  const eventsRef = useRef<TelemetryEvent[]>([]);
  const currentCoordsRef = useRef<{ lat: number; lng: number; alt: number }>({
    lat: 50.1109,
    lng: 8.6821,
    alt: 114,
  });
  const simProfileRef = useRef<SimProfile>('cruise');
  const standstillSecRef = useRef<number>(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const geoWatchIdRef = useRef<number | null>(null);
  const liveSnapshotRef = useRef<LiveTelemetryState>(live);
  const recordingGuardRef = useRef<boolean>(false);

  // 3D Accelerometer mount gravity baseline & raw reading
  const rawGravityAccRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 9.81 });
  const mountZeroRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const smoothedGRef = useRef<{ gLat: number; gLong: number }>({ gLat: 0, gLong: 0 });

  // Sprint / Elasticity timestamps (ms)
  const sprintMarksRef = useRef<{
    zeroStartMs: number | null;
    sixtyStartMs: number | null;
    eightyStartMs: number | null;
    lastSpeedKmh: number;
  }>({
    zeroStartMs: null,
    sixtyStartMs: null,
    eightyStartMs: null,
    lastSpeedKmh: 0,
  });

  const lastLimitChimeMsRef = useRef<number>(0);

  useEffect(() => {
    liveSnapshotRef.current = live;
  }, [live]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Persist DB offline
  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  const fuelAnalytics = useMemo(
    () => computeFuelAnalytics(db.fuelEntries, db.trips, db.vehicle),
    [db.fuelEntries, db.trips, db.vehicle]
  );

  // PWA install prompt listener
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Screen Wake Lock helper (re-acquired on visibilitychange too!)
  const acquireWakeLock = useCallback(async () => {
    try {
      if ('wakeLock' in navigator && navigator.wakeLock) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        setLive((prev) => ({ ...prev, wakeLockActive: true }));
      }
    } catch {
      setLive((prev) => ({ ...prev, wakeLockActive: false }));
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      // ignore
    }
    setLive((prev) => ({ ...prev, wakeLockActive: false }));
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && recordingGuardRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [acquireWakeLock]);

  // Helper to evaluate 0-100 / 60-100 / 80-120 sprint crossings on any speed update
  const evaluateSprintTimers = useCallback(
    (newSpeedKmh: number, nowMs: number) => {
      const marks = sprintMarksRef.current;
      const prevSpeed = marks.lastSpeedKmh;
      marks.lastSpeedKmh = newSpeedKmh;

      if (newSpeedKmh <= 2.2) {
        marks.zeroStartMs = nowMs;
        marks.sixtyStartMs = null;
        marks.eightyStartMs = null;
        return;
      }

      if (prevSpeed < 60 && newSpeedKmh >= 60) {
        marks.sixtyStartMs = nowMs;
      }
      if (prevSpeed < 80 && newSpeedKmh >= 80) {
        marks.eightyStartMs = nowMs;
      }
      if (newSpeedKmh < 55) {
        marks.sixtyStartMs = null;
      }
      if (newSpeedKmh < 75) {
        marks.eightyStartMs = null;
      }

      let updatedZero100: number | null = null;
      let updatedSixty100: number | null = null;
      let updatedEighty120: number | null = null;

      if (prevSpeed < 100 && newSpeedKmh >= 100) {
        if (marks.zeroStartMs !== null) {
          const dt = (nowMs - marks.zeroStartMs) / 1000;
          if (dt >= 3.5 && dt <= 35) {
            updatedZero100 = Number(dt.toFixed(1));
          }
          marks.zeroStartMs = null;
        }
        if (marks.sixtyStartMs !== null) {
          const dt = (nowMs - marks.sixtyStartMs) / 1000;
          if (dt >= 1.5 && dt <= 25) {
            updatedSixty100 = Number(dt.toFixed(1));
          }
          marks.sixtyStartMs = null;
        }
      }

      if (prevSpeed < 120 && newSpeedKmh >= 120 && marks.eightyStartMs !== null) {
        const dt = (nowMs - marks.eightyStartMs) / 1000;
        if (dt >= 1.8 && dt <= 30) {
          updatedEighty120 = Number(dt.toFixed(1));
        }
        marks.eightyStartMs = null;
      }

      if (
        updatedZero100 !== null ||
        updatedSixty100 !== null ||
        updatedEighty120 !== null
      ) {
        playCockpitTone('milestone');
        setLive((prev) => ({
          ...prev,
          currentSprints: {
            zeroTo100Sec: updatedZero100 ?? prev.currentSprints.zeroTo100Sec,
            sixtyTo100Sec: updatedSixty100 ?? prev.currentSprints.sixtyTo100Sec,
            eightyTo120Sec: updatedEighty120 ?? prev.currentSprints.eightyTo120Sec,
          },
        }));

        setDb((old) => {
          const best = old.bestSprints ?? EMPTY_SPRINTS;
          return {
            ...old,
            bestSprints: {
              zeroTo100Sec:
                updatedZero100 !== null
                  ? best.zeroTo100Sec === null
                    ? updatedZero100
                    : Math.min(best.zeroTo100Sec, updatedZero100)
                  : best.zeroTo100Sec,
              sixtyTo100Sec:
                updatedSixty100 !== null
                  ? best.sixtyTo100Sec === null
                    ? updatedSixty100
                    : Math.min(best.sixtyTo100Sec, updatedSixty100)
                  : best.sixtyTo100Sec,
              eightyTo120Sec:
                updatedEighty120 !== null
                  ? best.eightyTo120Sec === null
                    ? updatedEighty120
                    : Math.min(best.eightyTo120Sec, updatedEighty120)
                  : best.eightyTo120Sec,
            },
          };
        });
      }
    },
    []
  );

  const startTrip = useCallback(
    (explicitMode?: SensorSourceMode, fromAutostart = false) => {
      if (recordingGuardRef.current) return;
      const targetMode = explicitMode ?? liveSnapshotRef.current.sourceMode;
      recordingGuardRef.current = true;
      pointsRef.current = [
        {
          lat: currentCoordsRef.current.lat,
          lng: currentCoordsRef.current.lng,
          alt: currentCoordsRef.current.alt,
          speedKmh: Math.round(liveSnapshotRef.current.speedKmh),
          gLong: 0,
          gLat: 0,
          timestampOffsetSec: 0,
        },
      ];
      eventsRef.current = [];
      standstillSecRef.current = 0;
      if (targetMode === 'simulation' && simProfileRef.current === 'stopped') {
        simProfileRef.current = 'cruise';
      }
      void acquireWakeLock();
      playCockpitTone('start');

      setLive((prev) => ({
        ...prev,
        isRecording: true,
        sourceMode: targetMode,
        autoStartedByRoutine: fromAutostart,
        gpsStatusText:
          targetMode === 'gps'
            ? 'Live-GPS & 3D-G-Sensor zeichnen auf'
            : 'Simulator-Aufzeichnung aktiv',
        peakBrakeG: 0,
        peakAccelG: 0,
        peakCornerG: 0,
        elapsedSec: 0,
        idleSec: 0,
        distanceKm: 0,
        avgL100: db.vehicle.baselineConsumptionL100,
        tripFuelLiters: 0,
        tripFuelCostEur: 0,
        tripFullCostEur: 0,
        warmupProgressPct: Math.max(prev.warmupProgressPct, 8),
        autoStopCountdownSec: null,
        markerCount: 0,
      }));

      showToast(
        fromAutostart
          ? 'Auto-Start aktiv: Fahrtaufzeichnung läuft!'
          : 'Fahrtaufzeichnung gestartet'
      );
    },
    [acquireWakeLock, db.vehicle.baselineConsumptionL100, showToast]
  );

  const stopAndSaveTrip = useCallback(() => {
    const snap = liveSnapshotRef.current;
    if (!recordingGuardRef.current && !snap.isRecording) return;
    recordingGuardRef.current = false;

    void releaseWakeLock();
    playCockpitTone('stop');

    const distKm = Math.max(0.2, Number(snap.distanceKm.toFixed(2)));
    const durMin = Math.max(1, Number((snap.elapsedSec / 60).toFixed(1)));
    const pts = [...pointsRef.current];
    const evs = [...eventsRef.current];
    const maxSpd = Math.round(
      Math.max(snap.speedKmh, ...pts.map((p) => p.speedKmh), 20)
    );
    const avgSpd = Number((distKm / Math.max(0.02, snap.elapsedSec / 3600)).toFixed(1));

    let elevGain = 0;
    for (let i = 1; i < pts.length; i++) {
      const diff = pts[i].alt - pts[i - 1].alt;
      if (diff > 0) elevGain += diff;
    }

    const avgL100 = Number(snap.avgL100.toFixed(2));
    const fuelUsed = Number(((distKm * avgL100) / 100).toFixed(2));
    const fuelCost = Number((fuelUsed * fuelAnalytics.avgPricePerLiter).toFixed(2));
    const fullCost = Number(
      (fuelCost + distKm * db.vehicle.nonFuelCostPerKmEur).toFixed(2)
    );
    const score = calculateTripScore(pts, evs, distKm, durMin);

    const newTrip: TripRecord = {
      id: `trip-${Date.now()}`,
      dateIso: new Date().toISOString(),
      startLabel:
        snap.sourceMode === 'simulation'
          ? 'Start · Simulator-Etappe'
          : 'GPS-Startpunkt (Offline)',
      endLabel:
        snap.sourceMode === 'simulation'
          ? 'Ziel · Parkposition'
          : `GPS-Ziel (${currentCoordsRef.current.lat.toFixed(4)}, ${currentCoordsRef.current.lng.toFixed(4)})`,
      category: snap.category,
      distanceKm: distKm,
      durationMin: durMin,
      idleMin: Number((snap.idleSec / 60).toFixed(1)),
      avgSpeedKmh: Math.min(195, avgSpd),
      maxSpeedKmh: maxSpd,
      elevationGainM: Math.round(elevGain),
      estimatedLPer100Km: avgL100,
      fuelUsedLiters: fuelUsed,
      fuelCostEur: fuelCost,
      fullCostEur: fullCost,
      maxBrakeG: snap.peakBrakeG,
      maxAccelG: snap.peakAccelG,
      maxCornerG: snap.peakCornerG,
      warmupCompleted: snap.warmupProgressPct >= 100,
      score,
      notes: snap.autoStartedByRoutine
        ? 'Automatisch aufgezeichnet (Auto-Start)'
        : '',
      points: pts,
      events: evs,
    };

    const endCoords = { ...currentCoordsRef.current };

    setDb((oldDb) => ({
      ...oldDb,
      vehicle: {
        ...oldDb.vehicle,
        odometerKm: Number((oldDb.vehicle.odometerKm + distKm).toFixed(1)),
      },
      tires: oldDb.tires.map((t) =>
        t.isMounted
          ? { ...t, accumulatedKm: Number((t.accumulatedKm + distKm).toFixed(1)) }
          : t
      ),
      parking: {
        savedAtIso: new Date().toISOString(),
        lat: endCoords.lat,
        lng: endCoords.lng,
        addressHint:
          snap.sourceMode === 'simulation'
            ? 'Automatisch gespeicherte Parkposition'
            : 'S24 Ultra GPS-Parkposition (Fahrtende)',
        levelOrSpotNote: oldDb.parking?.levelOrSpotNote ?? '',
        ticketExpiresAtIso: null,
        photoDataUrl: oldDb.parking?.photoDataUrl ?? null,
      },
      trips: [newTrip, ...oldDb.trips],
    }));

    setLive((prev) => ({
      ...prev,
      isRecording: false,
      autoStartedByRoutine: false,
      speedKmh: prev.sourceMode === 'simulation' ? 0 : prev.speedKmh,
      gLong: 0,
      gLat: 0,
      instantL100: 0,
      autoStopCountdownSec: null,
      gpsStatusText: 'Fahrt gespeichert · Freifahrt bereit',
    }));

    showToast(
      `Gespeichert (${formatDeNumber(distKm, 1)} km · Score ${score.overall}/100) + Parkplatz gemerkt`
    );
  }, [
    db.vehicle.nonFuelCostPerKmEur,
    fuelAnalytics.avgPricePerLiter,
    releaseWakeLock,
    showToast,
  ]);

  // URL ?autostart=1 or APK launch auto-start
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || db.vehicle.autoStartOnAppLaunch) {
      const hasGeo = 'geolocation' in navigator;
      const id = window.setTimeout(() => {
        startTrip(hasGeo ? 'gps' : 'simulation', true);
      }, 0);
      return () => window.clearTimeout(id);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ALWAYS-ON LIVE GPS + 3D DEVICEMOTION IN 'gps' MODE (Freifahrt + Recording + Auto-Start >= 12 km/h)
  useEffect(() => {
    if (live.sourceMode !== 'gps') return undefined;

    let lastLat: number | null = null;
    let lastLng: number | null = null;
    let lastAlt: number | null = null;
    let lastFixMs: number | null = null;

    if ('geolocation' in navigator) {
      geoWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const nowMs = Date.now();
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accM = pos.coords.accuracy;
          const alt = pos.coords.altitude ?? currentCoordsRef.current.alt;
          const rawSpeedMs = pos.coords.speed;
          const rawHeading = pos.coords.heading;

          setUserGpsCoords({ lat, lng });

          // Ignore extreme cellular-jump outliers (> 120m accuracy when recording)
          let deltaKm = 0;
          let grade = liveSnapshotRef.current.gradePercent;
          let computedHeading =
            rawHeading !== null && !Number.isNaN(rawHeading) && rawHeading >= 0
              ? rawHeading
              : liveSnapshotRef.current.headingDeg;

          if (lastLat !== null && lastLng !== null && accM <= 95) {
            const rawStepKm = haversineKm(lastLat, lastLng, lat, lng);
            // Ignore stationary GPS jitter smaller than max(4m, accuracy * 0.35)
            const jitterFloorKm = Math.max(0.004, (accM * 0.35) / 1000);
            if (rawStepKm >= jitterFloorKm && rawStepKm < 1.5) {
              deltaKm = rawStepKm;
              if (computedHeading === null || (rawSpeedMs ?? 0) > 1.2) {
                computedHeading = computeBearingDeg(lastLat, lastLng, lat, lng);
              }
              if (deltaKm > 0.012 && lastAlt !== null) {
                const rawGrade = ((alt - lastAlt) / (deltaKm * 1000)) * 100;
                grade = Number(
                  Math.max(-18, Math.min(18, grade * 0.6 + rawGrade * 0.4)).toFixed(1)
                );
              }
            }
          }

          let speedKmh = 0;
          if (rawSpeedMs !== null && !Number.isNaN(rawSpeedMs) && rawSpeedMs >= 0) {
            speedKmh = rawSpeedMs < 0.55 ? 0 : rawSpeedMs * 3.6;
          } else if (deltaKm > 0 && lastFixMs !== null && nowMs > lastFixMs) {
            const dtHours = (nowMs - lastFixMs) / 3600000;
            speedKmh = dtHours > 0 ? Math.min(205, deltaKm / dtHours) : 0;
          }

          if (deltaKm > 0 || lastLat === null) {
            lastLat = lat;
            lastLng = lng;
            lastAlt = alt;
            lastFixMs = nowMs;
          }
          currentCoordsRef.current = { lat, lng, alt };

          evaluateSprintTimers(speedKmh, nowMs);

          // Auto-Start trip recording when driving >= 12 km/h with decent GPS fix
          if (
            !recordingGuardRef.current &&
            db.vehicle.autoRecordAbove12Kmh !== false &&
            speedKmh >= 12 &&
            accM <= 45
          ) {
            startTrip('gps', true);
          }

          setLive((prev) => ({
            ...prev,
            gpsAccuracyM: accM,
            headingDeg: computedHeading,
            gpsStatusText: `GPS aktiv (±${Math.round(accM)} m)`,
            speedKmh,
            altitudeM: alt,
            gradePercent: grade,
            distanceKm: prev.isRecording ? prev.distanceKm + deltaKm : prev.distanceKm,
          }));
        },
        (err) => {
          setLive((prev) => ({
            ...prev,
            gpsAccuracyM: null,
            gpsStatusText:
              err.code === 1
                ? 'Standortberechtigung bitte in Android freigeben'
                : 'Warte auf freies GPS-Signal…',
          }));
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
      );
    }

    // 3D Mount-Aware Accelerometer Handler (works upright in vent mount OR flat!)
    const handleMotion = (ev: DeviceMotionEvent) => {
      const inc = ev.accelerationIncludingGravity;
      const lin = ev.acceleration;

      let gx = 0;
      let gy = 0;

      if (inc && inc.x !== null && inc.y !== null && inc.z !== null) {
        rawGravityAccRef.current = { x: inc.x, y: inc.y, z: inc.z };

        if (mountZeroRef.current === null) {
          // Initialize mount baseline automatically & adapt very slowly to road camber
          mountZeroRef.current = { x: inc.x, y: inc.y, z: inc.z };
        } else {
          // Slow drift compensation only while driving straight/steady
          mountZeroRef.current = {
            x: mountZeroRef.current.x * 0.992 + inc.x * 0.008,
            y: mountZeroRef.current.y * 0.992 + inc.y * 0.008,
            z: mountZeroRef.current.z * 0.992 + inc.z * 0.008,
          };
        }

        const dx = (inc.x - mountZeroRef.current.x) / 9.81;
        const dy = (inc.y - mountZeroRef.current.y) / 9.81;
        const dz = (inc.z - mountZeroRef.current.z) / 9.81;

        // Lateral cornering is phone X; longitudinal combines Y & Z according to phone pitch in mount
        const zDominant = Math.abs(mountZeroRef.current.y) > Math.abs(mountZeroRef.current.z);
        gx = dx;
        gy = zDominant ? dz : (dy + dz) * 0.72;
      } else if (lin && lin.x !== null && lin.y !== null) {
        gx = lin.x / 9.81;
        gy = (lin.y + (lin.z ?? 0) * 0.7) / 9.81;
      } else {
        return;
      }

      // Exponential smoothing + small deadzone (< 0.025g) so resting in car mount reads a rock-solid 0.00 g
      const smLat = smoothedGRef.current.gLat * 0.68 + gx * 0.32;
      const smLong = smoothedGRef.current.gLong * 0.68 + gy * 0.32;
      smoothedGRef.current = { gLat: smLat, gLong: smLong };

      const cleanLat = Math.abs(smLat) < 0.025 ? 0 : Number(Math.max(-1.2, Math.min(1.2, smLat)).toFixed(2));
      const cleanLong = Math.abs(smLong) < 0.025 ? 0 : Number(Math.max(-1.2, Math.min(1.2, smLong)).toFixed(2));
      const totalG = Math.hypot(cleanLat, cleanLong);

      if (totalG >= db.vehicle.crashThresholdG) {
        setCrashCoords({ ...currentCoordsRef.current });
        setCrashCountdown(15);
        setCrashModalOpen(true);
      }

      setLive((prev) => ({
        ...prev,
        gLat: cleanLat,
        gLong: cleanLong,
        peakBrakeG:
          prev.isRecording && cleanLong < 0
            ? Math.max(prev.peakBrakeG, Math.abs(cleanLong))
            : prev.peakBrakeG,
        peakAccelG:
          prev.isRecording && cleanLong > 0
            ? Math.max(prev.peakAccelG, cleanLong)
            : prev.peakAccelG,
        peakCornerG: prev.isRecording
          ? Math.max(prev.peakCornerG, Math.abs(cleanLat))
          : prev.peakCornerG,
      }));
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => {
      if (geoWatchIdRef.current !== null) {
        navigator.geolocation?.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
      window.removeEventListener('devicemotion', handleMotion);
    };
  }, [
    db.vehicle.autoRecordAbove12Kmh,
    db.vehicle.crashThresholdG,
    evaluateSprintTimers,
    live.sourceMode,
    startTrip,
  ]);

  // 1-Second Telemetry Loop (Timers, Simulator Physics, Fuel Integration, Speed-Limit Chime, Auto-Stop)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setLive((prev) => {
        // StVO speed limit chime check (even during Freifahrt!)
        const tol = db.vehicle.speedLimitToleranceKmh ?? 5;
        if (
          db.vehicle.speedLimitAudioEnabled !== false &&
          prev.speedLimitKmh !== null &&
          prev.speedKmh > prev.speedLimitKmh + tol
        ) {
          const now = Date.now();
          if (now - lastLimitChimeMsRef.current > 12000) {
            lastLimitChimeMsRef.current = now;
            playCockpitTone('warn');
          }
        }

        if (!prev.isRecording) {
          // Update live instant consumption in Freifahrt GPS mode
          if (prev.sourceMode === 'gps') {
            const freeInstant = estimateInstantConsumptionL100(
              prev.speedKmh,
              prev.gLong,
              prev.gradePercent,
              true,
              db.vehicle.baselineConsumptionL100
            );
            if (freeInstant !== prev.instantL100) {
              return { ...prev, instantL100: freeInstant };
            }
          }
          return prev;
        }

        const nextElapsed = prev.elapsedSec + 1;
        let speedKmh = prev.speedKmh;
        let gLong = prev.gLong;
        let gLat = prev.gLat;
        let alt = prev.altitudeM;
        let grade = prev.gradePercent;
        let distKm = prev.distanceKm;
        let headingDeg = prev.headingDeg;

        if (prev.sourceMode === 'simulation') {
          const profile = simProfileRef.current;
          let targetSpeed = 84 + Math.sin(nextElapsed * 0.22) * 7;
          if (profile === 'autobahn') targetSpeed = 142 + Math.sin(nextElapsed * 0.18) * 5;
          else if (profile === 'sprint') targetSpeed = 128;
          else if (profile === 'brake') targetSpeed = Math.max(18, prev.speedKmh - 26);
          else if (profile === 'corner') targetSpeed = 62;
          else if (profile === 'stopped') targetSpeed = 0;

          const deltaSpeed =
            profile === 'brake'
              ? -18.5
              : profile === 'sprint'
                ? prev.speedKmh < 100
                  ? 11.4
                  : 7.2
                : profile === 'stopped'
                  ? -Math.min(prev.speedKmh, 16)
                  : (targetSpeed - prev.speedKmh) * 0.34;

          speedKmh = Math.max(0, prev.speedKmh + deltaSpeed);
          evaluateSprintTimers(speedKmh, Date.now());

          if (profile === 'sprint' && speedKmh >= 123) {
            simProfileRef.current = 'autobahn';
          }
          if (profile === 'brake' && speedKmh <= 24) {
            simProfileRef.current = 'cruise';
          }

          gLong = Number(Math.max(-0.58, Math.min(0.44, deltaSpeed / 35.3)).toFixed(2));
          gLat =
            profile === 'corner'
              ? Number((0.44 * Math.sin(nextElapsed * 0.9)).toFixed(2))
              : Number((0.09 * Math.sin(nextElapsed * 0.35)).toFixed(2));

          grade = Number((Math.sin(nextElapsed * 0.08) * 3.0).toFixed(1));
          const stepKm = speedKmh / 3600;
          distKm = prev.distanceKm + stepKm;
          alt = prev.altitudeM + (stepKm * 1000 * grade) / 100;

          const headingRad = nextElapsed * 0.035;
          headingDeg = Math.round(((headingRad * 180) / Math.PI) % 360);
          const nextLat = currentCoordsRef.current.lat + Math.cos(headingRad) * stepKm * 0.0088;
          const nextLng = currentCoordsRef.current.lng + Math.sin(headingRad) * stepKm * 0.013;
          currentCoordsRef.current = { lat: nextLat, lng: nextLng, alt };
        }

        if (nextElapsed % 2 === 0) {
          pointsRef.current.push({
            lat: Number(currentCoordsRef.current.lat.toFixed(5)),
            lng: Number(currentCoordsRef.current.lng.toFixed(5)),
            alt: Math.round(alt),
            speedKmh: Math.round(speedKmh),
            gLong,
            gLat,
            timestampOffsetSec: nextElapsed,
          });
        }

        if (gLong <= -0.42) {
          const lastEv = eventsRef.current[eventsRef.current.length - 1];
          if (!lastEv || nextElapsed - lastEv.timeOffsetSec > 5) {
            eventsRef.current.push({
              id: `ev-${Date.now()}`,
              type: 'harsh_brake',
              label: `Starkes Bremsen (${formatDeNumber(gLong, 2)} g)`,
              gForce: Math.abs(gLong),
              speedKmh: Math.round(speedKmh),
              lat: currentCoordsRef.current.lat,
              lng: currentCoordsRef.current.lng,
              timeOffsetSec: nextElapsed,
            });
          }
        } else if (Math.abs(gLat) >= 0.4) {
          const lastEv = eventsRef.current[eventsRef.current.length - 1];
          if (!lastEv || nextElapsed - lastEv.timeOffsetSec > 5) {
            eventsRef.current.push({
              id: `ev-${Date.now()}`,
              type: 'sharp_corner',
              label: `Dynamische Kurve (${formatDeNumber(Math.abs(gLat), 2)} g)`,
              gForce: Math.abs(gLat),
              speedKmh: Math.round(speedKmh),
              lat: currentCoordsRef.current.lat,
              lng: currentCoordsRef.current.lng,
              timeOffsetSec: nextElapsed,
            });
          }
        }

        const warmupPct = Math.min(
          100,
          Math.max(prev.warmupProgressPct, (distKm / 5.5) * 70 + (nextElapsed / 420) * 30)
        );
        const instantL100 = estimateInstantConsumptionL100(
          speedKmh,
          gLong,
          grade,
          warmupPct >= 100,
          db.vehicle.baselineConsumptionL100
        );

        const stepKm = Math.max(0, distKm - prev.distanceKm);
        const stepFuelLiters = speedKmh < 2 ? 0.00014 : (stepKm * instantL100) / 100;
        const tripFuelLiters = prev.tripFuelLiters + stepFuelLiters;
        const avgL100 =
          distKm > 0.08
            ? Math.min(14.5, Math.max(3.6, (tripFuelLiters / distKm) * 100))
            : db.vehicle.baselineConsumptionL100;

        const tripFuelCostEur = tripFuelLiters * fuelAnalytics.avgPricePerLiter;
        const tripFullCostEur = tripFuelCostEur + distKm * db.vehicle.nonFuelCostPerKmEur;

        // Standstill Auto-Stop detection
        const isStopped = speedKmh < 2;
        const nextIdle = isStopped ? prev.idleSec + 1 : prev.idleSec;
        const autoStopLimit =
          prev.sourceMode === 'simulation' ? 10 : db.vehicle.autoStopSeconds;

        let autoStopCountdownSec: number | null = null;
        if (isStopped && (distKm > 0.03 || nextElapsed >= 8)) {
          standstillSecRef.current += 1;
          if (standstillSecRef.current >= 2) {
            autoStopCountdownSec = Math.max(0, autoStopLimit - standstillSecRef.current);
          }
        } else {
          standstillSecRef.current = 0;
        }

        return {
          ...prev,
          elapsedSec: nextElapsed,
          idleSec: nextIdle,
          speedKmh,
          headingDeg,
          altitudeM: alt,
          gradePercent: grade,
          distanceKm: distKm,
          gLong,
          gLat,
          peakBrakeG: gLong < 0 ? Math.max(prev.peakBrakeG, Math.abs(gLong)) : prev.peakBrakeG,
          peakAccelG: gLong > 0 ? Math.max(prev.peakAccelG, gLong) : prev.peakAccelG,
          peakCornerG: Math.max(prev.peakCornerG, Math.abs(gLat)),
          warmupProgressPct: warmupPct,
          instantL100,
          avgL100,
          tripFuelLiters,
          tripFuelCostEur,
          tripFullCostEur,
          autoStopCountdownSec,
        };
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    db.vehicle.autoStopSeconds,
    db.vehicle.baselineConsumptionL100,
    db.vehicle.nonFuelCostPerKmEur,
    db.vehicle.speedLimitAudioEnabled,
    db.vehicle.speedLimitToleranceKmh,
    evaluateSprintTimers,
    fuelAnalytics.avgPricePerLiter,
  ]);

  // Trigger auto-stop save when countdown reaches 0
  useEffect(() => {
    if (!live.isRecording || live.autoStopCountdownSec !== 0) return undefined;
    const id = window.setTimeout(() => {
      stopAndSaveTrip();
    }, 0);
    return () => window.clearTimeout(id);
  }, [live.autoStopCountdownSec, live.isRecording, stopAndSaveTrip]);

  // Crash-Watch countdown timer
  useEffect(() => {
    if (!crashModalOpen || crashCountdown <= 0) return undefined;
    const id = window.setTimeout(() => setCrashCountdown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [crashCountdown, crashModalOpen]);

  // 1-Tap 3D Mount Zero Calibration
  const handleCalibrateMount = () => {
    mountZeroRef.current = { ...rawGravityAccRef.current };
    smoothedGRef.current = { gLat: 0, gLong: 0 };
    setLive((prev) => ({
      ...prev,
      gLat: 0,
      gLong: 0,
      isMountCalibrated: true,
    }));
    playCockpitTone('start');
    showToast('Halterungswinkel als 0,00 g Nullpunkt kalibriert!');
  };

  const handleResetSprints = () => {
    sprintMarksRef.current = {
      zeroStartMs: live.speedKmh <= 2.2 ? Date.now() : null,
      sixtyStartMs: null,
      eightyStartMs: null,
      lastSpeedKmh: live.speedKmh,
    };
    setLive((prev) => ({
      ...prev,
      currentSprints: { ...EMPTY_SPRINTS },
    }));
    showToast('Sprint-Stoppuhr zurückgesetzt');
  };

  const handleAddManualMarker = (label: string) => {
    eventsRef.current.push({
      id: `ev-${Date.now()}`,
      type: 'manual_marker',
      label,
      gForce: Math.hypot(live.gLong, live.gLat),
      speedKmh: Math.round(live.speedKmh),
      lat: currentCoordsRef.current.lat,
      lng: currentCoordsRef.current.lng,
      timeOffsetSec: live.elapsedSec,
    });
    setLive((prev) => ({ ...prev, markerCount: prev.markerCount + 1 }));
    showToast('GPS-Markierung auf aktueller Route gesetzt');
  };

  const handleSaveCurrentParking = () => {
    const coords = currentCoordsRef.current;
    const saveSpot = (lat: number, lng: number, hint: string) => {
      setUserGpsCoords({ lat, lng });
      setDb((old) => ({
        ...old,
        parking: {
          savedAtIso: new Date().toISOString(),
          lat,
          lng,
          addressHint: hint,
          levelOrSpotNote: old.parking?.levelOrSpotNote ?? '',
          ticketExpiresAtIso: old.parking?.ticketExpiresAtIso ?? null,
          photoDataUrl: old.parking?.photoDataUrl ?? null,
        },
      }));
      showToast('Parkposition offline gespeichert!');
    };

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          saveSpot(
            pos.coords.latitude,
            pos.coords.longitude,
            'Aktueller S24 Ultra GPS-Standort'
          ),
        () => saveSpot(coords.lat, coords.lng, 'Letzte bekannte Fahrzeugposition'),
        { enableHighAccuracy: true, timeout: 4000 }
      );
    } else {
      saveSpot(coords.lat, coords.lng, 'Letzte bekannte Fahrzeugposition');
    }
  };

  const handleAddFuelEntry = (entry: Omit<FuelEntry, 'id'>) => {
    const newEntry: FuelEntry = { ...entry, id: `fuel-${Date.now()}` };
    setDb((old) => ({
      ...old,
      vehicle: {
        ...old.vehicle,
        odometerKm: Math.max(old.vehicle.odometerKm, entry.odometerKm),
        defaultFuelPriceEur: entry.pricePerLiterEur,
        // Reset manual tank override when logging a real full tank!
        manualTankLiters: entry.isFullTank ? null : old.vehicle.manualTankLiters,
        manualTankSyncOdometerKm: entry.isFullTank ? null : old.vehicle.manualTankSyncOdometerKm,
      },
      fuelEntries: [...old.fuelEntries, newEntry],
    }));
    showToast(`50L-Tankbuch aktualisiert (${formatDeNumber(entry.liters, 1)} L)`);
  };

  const handleSyncTankLiters = (liters: number | null) => {
    setDb((old) => ({
      ...old,
      vehicle: {
        ...old.vehicle,
        manualTankLiters: liters,
        manualTankSyncOdometerKm: liters !== null ? old.vehicle.odometerKm : null,
      },
    }));
  };

  const handleDeleteFuelEntry = (id: string) => {
    setDb((old) => ({
      ...old,
      fuelEntries: old.fuelEntries.filter((f) => f.id !== id),
    }));
    showToast('Tankeintrag entfernt');
  };

  const handleUpdateVehicle = (patch: Partial<VehicleProfile>) => {
    setDb((old) => ({
      ...old,
      vehicle: { ...old.vehicle, ...patch },
    }));
  };

  const handleSaveQuickSetup = (e: React.FormEvent) => {
    e.preventDefault();
    const odo = Math.max(0, Math.round(parseFloat(setupOdo) || db.vehicle.odometerKm));
    const baseConsumptionMap: Record<VehicleProfile['engineVariant'], number> = {
      '1.0 MPI (59 kW / 80 PS)': 5.2,
      '1.0 TSI (70 kW / 95 PS)': 5.1,
      '1.0 TSI (81 kW / 110 PS)': 5.3,
      '1.0 TSI DSG (81 kW / 110 PS)': 5.5,
      '1.5 TSI DSG (110 kW / 150 PS)': 5.9,
    };

    setDb((old) => {
      const base = setupClearDemo ? createCleanDatabase(old.vehicle) : old;
      return {
        ...base,
        isDemoData: !setupClearDemo && old.isDemoData,
        vehicle: {
          ...base.vehicle,
          odometerKm: odo,
          engineVariant: setupEngine,
          baselineConsumptionL100: baseConsumptionMap[setupEngine] ?? 5.3,
          manualTankLiters: setupTankL,
          manualTankSyncOdometerKm: odo,
          hasCompletedOnboarding: true,
        },
      };
    });
    setQuickSetupOpen(false);
    playCockpitTone('start');
    showToast('Dein Škoda Fabia IV (50L) ist eingerichtet!');
  };

  const handleMarkMaintenanceDone = (id: string) => {
    setDb((old) => ({
      ...old,
      maintenance: old.maintenance.map((m) => {
        if (m.id !== id) return m;
        const now = new Date();
        const nextDate = new Date(now);
        nextDate.setMonth(nextDate.getMonth() + m.intervalMonths);
        return {
          ...m,
          lastDoneOdometerKm: Math.round(old.vehicle.odometerKm),
          lastDoneDateIso: now.toISOString().slice(0, 10),
          dueOdometerKm: Math.round(old.vehicle.odometerKm) + m.intervalKm,
          dueDateIso: nextDate.toISOString().slice(0, 10),
        };
      }),
    }));
    showToast('Service-Eintrag als erledigt aktualisiert');
  };

  const handleSwapTireSet = (idToMount: string) => {
    setDb((old) => ({
      ...old,
      tires: old.tires.map((t) => ({
        ...t,
        isMounted: t.id === idToMount,
        mountedSinceOdometerKm:
          t.id === idToMount ? Math.round(old.vehicle.odometerKm) : t.mountedSinceOdometerKm,
      })),
    }));
    showToast('Montierter Reifensatz gewechselt');
  };

  const handleUpdateWheel = (
    tireId: string,
    wheelKey: 'vl' | 'vr' | 'hl' | 'hr',
    treadMm: number,
    pressureBar: number
  ) => {
    setDb((old) => ({
      ...old,
      tires: old.tires.map((t) =>
        t.id !== tireId
          ? t
          : {
              ...t,
              wheels: {
                ...t.wheels,
                [wheelKey]: { treadMm, pressureBar },
              },
            }
      ),
    }));
  };

  const handleUpdateParking = (patch: Partial<ParkingSpot>) => {
    setDb((old) => ({
      ...old,
      parking: old.parking
        ? { ...old.parking, ...patch }
        : {
            savedAtIso: new Date().toISOString(),
            lat: currentCoordsRef.current.lat,
            lng: currentCoordsRef.current.lng,
            addressHint: 'Manuell angelegter Parkplatz',
            levelOrSpotNote: '',
            ticketExpiresAtIso: null,
            photoDataUrl: null,
            ...patch,
          },
    }));
  };

  return (
    <div className="app-shell">
      {/* Toast Feedback */}
      {toastMsg && (
        <div className="toast-banner" role="status">
          <CheckCircle2 size={15} color="var(--emerald-bright)" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Mein Fabia IV Quick-Setup Modal */}
      {quickSetupOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <form className="modal-dialog" onSubmit={handleSaveQuickSetup}>
            <div className="panel-header" style={{ marginBottom: '10px' }}>
              <div>
                <span className="eyebrow">10-Sekunden Fahrzeug-Abgleich</span>
                <h2 className="panel-title" style={{ fontSize: '1.14rem', marginTop: '2px' }}>
                  Deinen Škoda Fabia IV (2023 · 50L) einrichten
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setQuickSetupOpen(false)}
              >
                Schließen
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="field">
                <label htmlFor="setup-engine">Motorisierung deines 2023er Fabia IV</label>
                <select
                  id="setup-engine"
                  className="input"
                  value={setupEngine}
                  onChange={(e) =>
                    setSetupEngine(e.target.value as VehicleProfile['engineVariant'])
                  }
                >
                  <option value="1.0 MPI (59 kW / 80 PS)">1.0 MPI (59 kW / 80 PS)</option>
                  <option value="1.0 TSI (70 kW / 95 PS)">1.0 TSI (70 kW / 95 PS)</option>
                  <option value="1.0 TSI (81 kW / 110 PS)">1.0 TSI (81 kW / 110 PS)</option>
                  <option value="1.0 TSI DSG (81 kW / 110 PS)">1.0 TSI DSG (81 kW / 110 PS)</option>
                  <option value="1.5 TSI DSG (110 kW / 150 PS)">1.5 TSI DSG (110 kW / 150 PS)</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="setup-odo">Aktueller Kilometerstand (km)</label>
                <input
                  id="setup-odo"
                  type="number"
                  min="0"
                  step="1"
                  className="input tabular"
                  value={setupOdo}
                  onChange={(e) => setSetupOdo(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="setup-tank">
                  Aktueller 50L-Tankinhalt laut Tankanzeige:{' '}
                  <strong className="tabular" style={{ color: 'var(--emerald-bright)' }}>
                    {formatDeNumber(setupTankL, 1)} L
                  </strong>
                </label>
                <input
                  id="setup-tank"
                  type="range"
                  min="2"
                  max="50"
                  step="0.5"
                  className="range-slider"
                  value={setupTankL}
                  onChange={(e) => setSetupTankL(parseFloat(e.target.value))}
                />
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '0.82rem',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={setupClearDemo}
                  onChange={(e) => setSetupClearDemo(e.target.checked)}
                />
                Beispiel-Fahrten löschen und mit leerem Fahrtenbuch starten
              </label>

              <button id="btn-save-quick-setup" type="submit" className="btn btn-primary">
                Fabia speichern & starten
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Screen Crash-Watch Emergency Modal */}
      {crashModalOpen && (
        <div className="emergency-overlay" role="dialog" aria-modal="true">
          <div className="emergency-dialog">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                marginBottom: '12px',
              }}
            >
              <div>
                <span className="eyebrow" style={{ color: '#fda4af' }}>
                  CRASH-WATCH AUFPRALL-ERKENNUNG (&ge; {db.vehicle.crashThresholdG} g)
                </span>
                <h2 style={{ margin: '2px 0 0', fontSize: '1.25rem', fontWeight: 800 }}>
                  {crashCountdown > 0
                    ? `Notfall-Bereitschaft in ${crashCountdown} s`
                    : 'Notfall- & Rettungsdaten aktiv'}
                </h2>
              </div>
              <button
                id="btn-cancel-crash"
                type="button"
                className="btn btn-sm"
                onClick={() => setCrashModalOpen(false)}
              >
                <XCircle size={15} />
                Fehlalarm
              </button>
            </div>

            <div className="metrics-row" style={{ marginBottom: '12px' }}>
              <div className="metric-box">
                <span className="eyebrow">GPS-Unfallort (Offline)</span>
                <div className="mono" style={{ fontSize: '0.92rem', fontWeight: 750 }}>
                  {crashCoords.lat.toFixed(5)}, {crashCoords.lng.toFixed(5)}
                </div>
                <span className="metric-sub">
                  Höhe: {Math.round(crashCoords.alt)} m ü. NN
                </span>
              </div>

              <div className="metric-box">
                <span className="eyebrow">Fahrzeug</span>
                <div style={{ fontSize: '0.9rem', fontWeight: 720 }}>
                  {db.vehicle.modelName} ({db.vehicle.buildYear})
                </div>
                <span className="metric-sub">
                  {db.vehicle.licensePlate || 'Kein Kennz.'} · 50L Benzintank
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
              <a
                href="tel:112"
                className="btn btn-danger"
                style={{ flex: 1, textDecoration: 'none' }}
              >
                <PhoneCall size={17} />
                112 Notruf
              </a>
              <a
                href={`tel:${db.vehicle.emergencyContactPhone}`}
                className="btn"
                style={{ flex: 1, textDecoration: 'none' }}
              >
                <PhoneCall size={16} />
                ICE-Kontakt
              </a>
            </div>

            <RescueCardSvg />
          </div>
        </div>
      )}

      {/* Top Sticky AMOLED Header */}
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-emblem" aria-hidden="true">
            <Gauge size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 className="brand-title">Fabia IV · 50L Telematik</h1>
            <p className="brand-subtitle">
              {Math.round(db.vehicle.odometerKm).toLocaleString('de-DE')} km · ~
              {fuelAnalytics.estimatedRemainingRangeKm} km Rest
            </p>
          </div>
        </div>

        <div className="status-cluster">
          {live.isRecording && (
            <span className="chip chip-crimson">REC {Math.round(live.speedKmh)}</span>
          )}
          <span className="chip chip-emerald" title="100 % lokal ohne Cloud gespeichert">
            <WifiOff size={12} />
            Offline
          </span>
        </div>
      </header>

      {/* Active View */}
      <main className="main-content">
        {/* Compact Non-Blocking First-Run Setup Banner when Demo Data is loaded */}
        {db.isDemoData && !db.vehicle.hasCompletedOnboarding && (
          <div
            className="panel"
            style={{
              padding: '10px 13px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              borderColor: 'rgba(61, 242, 163, 0.3)',
            }}
          >
            <div style={{ fontSize: '0.8rem', minWidth: 0 }}>
              <strong>Beispiel-Daten aktiv</strong> – passe km-Stand & 50L-Tank an deinen Fabia an:
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                id="btn-banner-setup"
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setSetupOdo(String(Math.round(db.vehicle.odometerKm)));
                  setSetupTankL(fuelAnalytics.estimatedRemainingLiters);
                  setQuickSetupOpen(true);
                }}
              >
                <Sliders size={14} />
                Mein Fabia einrichten
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => handleUpdateVehicle({ hasCompletedOnboarding: true })}
              >
                Ausblenden
              </button>
            </div>
          </div>
        )}

        {activeTab === 'cockpit' && (
          <CockpitView
            live={live}
            vehicle={db.vehicle}
            fuelAnalytics={fuelAnalytics}
            bestSprints={db.bestSprints ?? EMPTY_SPRINTS}
            onStartTrip={(m) => startTrip(m, false)}
            onStopTrip={stopAndSaveTrip}
            onSwitchSourceMode={(mode) => {
              setLive((prev) => ({
                ...prev,
                sourceMode: mode,
                speedKmh: mode === 'gps' ? 0 : prev.speedKmh,
                gpsStatusText:
                  mode === 'gps'
                    ? 'S24 Ultra Live-GPS bereit'
                    : 'Demo-Simulator bereit',
              }));
            }}
            onSetCategory={(category) => setLive((prev) => ({ ...prev, category }))}
            onSetSpeedLimit={(speedLimitKmh) =>
              setLive((prev) => ({ ...prev, speedLimitKmh }))
            }
            onCalibrateMount={handleCalibrateMount}
            onResetSprints={handleResetSprints}
            onTriggerSimManeuver={(profile) => {
              simProfileRef.current = profile;
              if (profile === 'sprint') {
                sprintMarksRef.current = {
                  zeroStartMs: Date.now(),
                  sixtyStartMs: null,
                  eightyStartMs: null,
                  lastSpeedKmh: 0,
                };
                setLive((prev) => ({ ...prev, speedKmh: 0 }));
              }
              if (profile === 'stopped') {
                standstillSecRef.current = 2;
              }
            }}
            onAddManualMarker={handleAddManualMarker}
            onQuickSaveParking={handleSaveCurrentParking}
            onGoToFuel={() => setActiveTab('fuel')}
            onCancelAutoStop={() => {
              standstillSecRef.current = 0;
              simProfileRef.current = 'cruise';
              setLive((prev) => ({ ...prev, autoStopCountdownSec: null }));
            }}
            onTriggerCrashTest={() => {
              setCrashCoords({ ...currentCoordsRef.current });
              setCrashCountdown(15);
              setCrashModalOpen(true);
            }}
          />
        )}

        {activeTab === 'fuel' && (
          <FuelManagerView
            vehicle={db.vehicle}
            fuelEntries={db.fuelEntries}
            trips={db.trips}
            analytics={fuelAnalytics}
            onAddFuelEntry={handleAddFuelEntry}
            onDeleteFuelEntry={handleDeleteFuelEntry}
            onSyncTankLiters={handleSyncTankLiters}
          />
        )}

        {activeTab === 'trips' && (
          <TripsScoreView
            trips={db.trips}
            fuelAnalytics={fuelAnalytics}
            onUpdateTripCategory={(id, category: TripCategory) =>
              setDb((old) => ({
                ...old,
                trips: old.trips.map((t) => (t.id === id ? { ...t, category } : t)),
              }))
            }
            onUpdateTripNote={(id, notes) =>
              setDb((old) => ({
                ...old,
                trips: old.trips.map((t) => (t.id === id ? { ...t, notes } : t)),
              }))
            }
            onDeleteTrip={(id) => {
              setDb((old) => ({
                ...old,
                trips: old.trips.filter((t) => t.id !== id),
              }));
              showToast('Fahrt aus Fahrtenbuch gelöscht');
            }}
          />
        )}

        {activeTab === 'vehicle' && (
          <VehicleServiceView
            vehicle={db.vehicle}
            maintenance={db.maintenance}
            tires={db.tires}
            parking={db.parking}
            currentCoords={userGpsCoords}
            onUpdateVehicle={handleUpdateVehicle}
            onMarkMaintenanceDone={handleMarkMaintenanceDone}
            onSwapTireSet={handleSwapTireSet}
            onUpdateWheel={handleUpdateWheel}
            onUpdateParking={handleUpdateParking}
            onSaveCurrentGpsParking={handleSaveCurrentParking}
          />
        )}

        {activeTab === 'safety' && (
          <SafetyS24View
            db={db}
            canInstallPwa={installPrompt !== null}
            onInstallPwa={() => {
              if (installPrompt) {
                void installPrompt.prompt();
              }
            }}
            onUpdateVehicle={handleUpdateVehicle}
            onTriggerCrashSimulation={() => {
              setCrashCoords({ ...currentCoordsRef.current });
              setCrashCountdown(15);
              setCrashModalOpen(true);
            }}
            onTestAutostartRoutine={() => {
              setActiveTab('cockpit');
              startTrip('simulation', true);
            }}
            onOpenQuickSetup={() => {
              setSetupOdo(String(Math.round(db.vehicle.odometerKm)));
              setSetupTankL(fuelAnalytics.estimatedRemainingLiters);
              setQuickSetupOpen(true);
            }}
            onImportDatabase={(imported) => {
              setDb(imported);
              showToast('Offline-Backup erfolgreich geladen!');
            }}
            onResetCleanDatabase={() => {
              setDb(createCleanDatabase(db.vehicle));
              showToast('Demo-Fahrten gelöscht – bereit für deinen Fabia!');
            }}
            onRestoreDemoDatabase={() => {
              setDb(createDemoDatabase());
              showToast('Beispiel-Datensatz wiederhergestellt');
            }}
          />
        )}
      </main>

      {/* Floating Frosted S24 Ultra Bottom Dock */}
      <nav className="bottom-nav" aria-label="Hauptnavigation">
        <div className="bottom-nav-inner">
          <button
            id="nav-cockpit"
            type="button"
            className={`nav-tab ${activeTab === 'cockpit' ? 'active' : ''}`}
            onClick={() => setActiveTab('cockpit')}
          >
            <Gauge size={19} />
            <span>Cockpit</span>
          </button>
          <button
            id="nav-fuel"
            type="button"
            className={`nav-tab ${activeTab === 'fuel' ? 'active' : ''}`}
            onClick={() => setActiveTab('fuel')}
          >
            <Fuel size={19} />
            <span>50L Tank</span>
          </button>
          <button
            id="nav-trips"
            type="button"
            className={`nav-tab ${activeTab === 'trips' ? 'active' : ''}`}
            onClick={() => setActiveTab('trips')}
          >
            <Route size={19} />
            <span>Fahrten</span>
          </button>
          <button
            id="nav-vehicle"
            type="button"
            className={`nav-tab ${activeTab === 'vehicle' ? 'active' : ''}`}
            onClick={() => setActiveTab('vehicle')}
          >
            <Car size={19} />
            <span>Fabia</span>
          </button>
          <button
            id="nav-safety"
            type="button"
            className={`nav-tab ${activeTab === 'safety' ? 'active' : ''}`}
            onClick={() => setActiveTab('safety')}
          >
            <ShieldCheck size={19} />
            <span>S24 & SOS</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

export default App;
