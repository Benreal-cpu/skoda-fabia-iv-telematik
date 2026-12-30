import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Gauge,
  Fuel,
  Route,
  MapPin,
  Car,
  PhoneCall,
  XCircle,
  CheckCircle2,
  X,
} from 'lucide-react';
import type {
  AppDatabase,
  FuelEntry,
  ParkingSpot,
  PlaceOverride,
  RoutePoint,
  TabId,
  TelemetryEvent,
  TripCategory,
  TripRecord,
  VehicleCatalog,
  VehiclePreset,
  VehicleProfile,
} from './types';
import {
  MIN_TRIP_SAVE_KM,
  MIN_TRIP_SAVE_SECONDS,
  calculateTripScore,
  computeBearingDeg,
  computeFuelAnalytics,
  consumeNativeStartDriveIntent,
  estimateInstantConsumptionL100,
  formatDeNumber,
  haversineKm,
  loadDatabase,
  saveDatabase,
  setNativeKeepScreenOn,
  speakNativeOrWeb,
  syncMorningReminder,
  syncNativeWidget,
} from './utils/telemetry';
import {
  buildBasisFromGravity,
  createDefaultBasis,
  projectToVehicleG,
  refineForwardAxis,
} from './utils/mountCalibration';
import type { MountBasis } from './utils/mountCalibration';
import { analyzeLearnedMap, detectTripCurves, detectTripStops } from './utils/intelligence';
import {
  buildMaintenanceFromVehicle,
  buildTiresFromPreset,
  createEmptyDatabase,
  loadVehicleCatalog,
} from './data/initialData';
import { CockpitView } from './components/CockpitView';
import type {
  AssistAlert,
  BestDepartureHint,
  LiveTelemetryState,
  SensorSourceMode,
  SimProfile,
} from './components/CockpitView';
import { FuelManagerView } from './components/FuelManagerView';
import { TripsScoreView } from './components/TripsScoreView';
import { IntelligenceMapView } from './components/IntelligenceMapView';
import { TripPointCloud3D } from './components/TripPointCloud3D';
import { RescueCardSvg, VehicleServiceView } from './components/VehicleServiceView';
import { OnboardingView } from './components/OnboardingView';

export function App() {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [catalog, setCatalog] = useState<VehicleCatalog>(() => loadVehicleCatalog());
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('tab') === 'fuel' ? 'fuel' : 'cockpit';
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [postTripSummary, setPostTripSummary] = useState<TripRecord | null>(null);

  // Crash-Watch modal state
  const [crashModalOpen, setCrashModalOpen] = useState(false);
  const [crashCountdown, setCrashCountdown] = useState(15);
  const [crashCoords, setCrashCoords] = useState<{ lat: number; lng: number; alt: number }>({
    lat: 0,
    lng: 0,
    alt: 0,
  });
  const [userGpsCoords, setUserGpsCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Live Telemetry State (Always defaults to real GPS)
  const [live, setLive] = useState<LiveTelemetryState>(() => ({
    isRecording: false,
    waitingForDeparture: false,
    sourceMode:
      typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'gps' : 'simulation',
    autoStartedByRoutine: false,
    gpsAccuracyM: null,
    headingDeg: null,
    gpsStatusText: 'GPS wird gesucht…',
    speedKmh: 0,
    altitudeM: 0,
    gradePercent: 0,
    gLong: 0,
    gLat: 0,
    isMountCalibrated: false,
    mountTiltDeg: 0,
    mountCalibrationSamples: 0,
    activeAssistAlert: null,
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
  }));

  // Mutable refs for trajectory, 3D mount calibration, pre-roll buffer & assist cooldowns
  const pointsRef = useRef<RoutePoint[]>([]);
  const preRollBufferRef = useRef<RoutePoint[]>([]);
  const eventsRef = useRef<TelemetryEvent[]>([]);
  const currentCoordsRef = useRef<{ lat: number; lng: number; alt: number }>({
    lat: 0,
    lng: 0,
    alt: 0,
  });
  const departureAnchorRef = useRef<{ lat: number; lng: number } | null>(null);
  const departureConfirmedRef = useRef<boolean>(false);
  const simProfileRef = useRef<SimProfile>('cruise');
  const standstillSecRef = useRef<number>(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const geoWatchIdRef = useRef<number | null>(null);
  const liveSnapshotRef = useRef<LiveTelemetryState>(live);
  const recordingGuardRef = useRef<boolean>(false);
  const keepScreenOnRef = useRef<boolean>(db.vehicle.keepScreenOnDuringDrive);
  const assistPrefsRef = useRef({
    enabled: db.vehicle.assistEnabled,
    showText: db.vehicle.assistShowText,
    speakVoice: db.vehicle.assistSpeakVoice,
  });
  const lastSpokenAtRef = useRef<Map<string, number>>(new Map());
  const prevGpsMotionRef = useRef<{ speedKmh: number; headingDeg: number | null; timeMs: number }>({
    speedKmh: 0,
    headingDeg: null,
    timeMs: 0,
  });

  // 3D Accelerometer orthonormal mount basis + smooth low-pass filter
  const rawGravityAccRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 9.81 });
  const gravityEstimateRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const mountBasisRef = useRef<MountBasis>(createDefaultBasis());
  const smoothedGRef = useRef<{ gLat: number; gLong: number }>({ gLat: 0, gLong: 0 });
  const isStraightAccelRef = useRef<boolean>(false);

  useEffect(() => {
    liveSnapshotRef.current = live;
  }, [live]);

  useEffect(() => {
    keepScreenOnRef.current = db.vehicle.keepScreenOnDuringDrive;
  }, [db.vehicle.keepScreenOnDuringDrive]);

  useEffect(() => {
    assistPrefsRef.current = {
      enabled: db.vehicle.assistEnabled,
      showText: db.vehicle.assistShowText,
      speakVoice: db.vehicle.assistSpeakVoice,
    };
  }, [db.vehicle.assistEnabled, db.vehicle.assistShowText, db.vehicle.assistSpeakVoice]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  const fuelAnalytics = useMemo(
    () => computeFuelAnalytics(db.fuelEntries, db.trips, db.vehicle),
    [db.fuelEntries, db.trips, db.vehicle]
  );

  // Honest average score across valid scored trips only (null when none)
  const avgScore = useMemo(() => {
    const scored = db.trips.filter(
      (t) => t.score.isValidForScore && typeof t.score.overall === 'number'
    );
    if (scored.length === 0) return null;
    return Math.round(
      scored.reduce((s, t) => s + (t.score.overall ?? 0), 0) / scored.length
    );
  }, [db.trips]);

  // On-device learning engine: discovers places, traffic lights, curves & green-wave times
  const learnedMap = useMemo(
    () => analyzeLearnedMap(db.trips, db.placeOverrides),
    [db.trips, db.placeOverrides]
  );

  const commuteCorridor = useMemo(
    () =>
      learnedMap.corridors.find((c) => c.isCommute && c.bestSlot) ??
      learnedMap.corridors.find((c) => c.bestSlot) ??
      null,
    [learnedMap.corridors]
  );

  const bestDepartureHint: BestDepartureHint | null = useMemo(() => {
    if (!commuteCorridor || !commuteCorridor.bestSlot) return null;
    const savedMin =
      commuteCorridor.worstSlot &&
      commuteCorridor.worstSlot.avgDurationMin > commuteCorridor.bestSlot.avgDurationMin
        ? commuteCorridor.worstSlot.avgDurationMin - commuteCorridor.bestSlot.avgDurationMin
        : 0;
    return {
      label: commuteCorridor.label,
      timeText: commuteCorridor.bestSlot.label,
      savedMinText: savedMin >= 0.8 ? `Ø −${formatDeNumber(savedMin, 0)} Min` : null,
    };
  }, [commuteCorridor]);

  // Honest commute fuel range warning (checks remaining km vs learned commute round-trip * 2)
  const commuteRangeWarning = useMemo(() => {
    if (!commuteCorridor || fuelAnalytics.estimatedRemainingRangeKm === null) return null;
    const roundTripKm = commuteCorridor.avgDistanceKm * 2;
    if (roundTripKm < 3) return null;
    if (fuelAnalytics.estimatedRemainingRangeKm < roundTripKm * 1.05) {
      return `Restreichweite (~${fuelAnalytics.estimatedRemainingRangeKm} km) reicht voraussichtlich nicht für Hin- & Rückweg (${formatDeNumber(roundTripKm, 1)} km).`;
    }
    return null;
  }, [commuteCorridor, fuelAnalytics.estimatedRemainingRangeKm]);

  // Sync native Android Homescreen Widget + Quick Settings context
  useEffect(() => {
    const rangeText =
      fuelAnalytics.estimatedRemainingRangeKm !== null
        ? `${fuelAnalytics.estimatedRemainingRangeKm} km`
        : '— km';
    const tankText =
      fuelAnalytics.estimatedRemainingLiters !== null
        ? `${formatDeNumber(fuelAnalytics.estimatedRemainingLiters, 1)} L`
        : `${db.vehicle.tankCapacityLiters} L`;
    const subText = bestDepartureHint
      ? `Beste Abfahrt ${bestDepartureHint.timeText} Uhr`
      : `${db.vehicle.make} ${db.vehicle.modelName}`.trim();
    syncNativeWidget(rangeText, tankText, subText);
  }, [
    bestDepartureHint,
    db.vehicle.make,
    db.vehicle.modelName,
    db.vehicle.tankCapacityLiters,
    fuelAnalytics.estimatedRemainingLiters,
    fuelAnalytics.estimatedRemainingRangeKm,
  ]);

  // Sync optional local Android morning departure notification
  useEffect(() => {
    if (!db.vehicle.morningNotificationEnabled || !commuteCorridor?.bestSlot) {
      syncMorningReminder(false, 7, 0, 'Telematik', '');
      return;
    }
    const [hh, mm] = commuteCorridor.bestSlot.label.split(':').map(Number);
    const totalMin = Math.max(0, (hh || 7) * 60 + (mm || 0) - 15);
    const notifyH = Math.floor(totalMin / 60);
    const notifyM = totalMin % 60;
    syncMorningReminder(
      true,
      notifyH,
      notifyM,
      `Beste Abfahrt: ${commuteCorridor.bestSlot.label} Uhr`,
      `${commuteCorridor.label} · ${commuteCorridor.bestSlot.greenWavePct} % Grün laut deinen Fahrten.`
    );
  }, [commuteCorridor, db.vehicle.morningNotificationEnabled]);

  // Screen Wake Lock + Native Android FLAG_KEEP_SCREEN_ON
  const acquireWakeLock = useCallback(async () => {
    if (!keepScreenOnRef.current) return;
    setNativeKeepScreenOn(true);
    try {
      if ('wakeLock' in navigator && navigator.wakeLock) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      }
    } catch {
      // ignore if unsupported or blocked
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    setNativeKeepScreenOn(false);
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      // ignore
    }
  }, []);

  // React immediately if user toggles keepScreenOnDuringDrive while driving
  useEffect(() => {
    if (live.isRecording && db.vehicle.keepScreenOnDuringDrive) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }
  }, [acquireWakeLock, db.vehicle.keepScreenOnDuringDrive, live.isRecording, releaseWakeLock]);

  useEffect(() => {
    const onVis = () => {
      if (
        document.visibilityState === 'visible' &&
        recordingGuardRef.current &&
        keepScreenOnRef.current
      ) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [acquireWakeLock]);

  const startTrip = useCallback(
    (explicitMode?: SensorSourceMode, fromAutostart = false) => {
      if (recordingGuardRef.current) return;
      const targetMode = explicitMode ?? liveSnapshotRef.current.sourceMode;
      recordingGuardRef.current = true;

      if (targetMode === 'simulation' && currentCoordsRef.current.lat === 0) {
        currentCoordsRef.current = { lat: 50.1109, lng: 8.6821, alt: 112 };
      }

      const startSpeed = liveSnapshotRef.current.speedKmh;
      const alreadyMoving = targetMode === 'simulation' || startSpeed >= 7;
      departureConfirmedRef.current = alreadyMoving;
      departureAnchorRef.current =
        currentCoordsRef.current.lat !== 0 || currentCoordsRef.current.lng !== 0
          ? { lat: currentCoordsRef.current.lat, lng: currentCoordsRef.current.lng }
          : null;

      preRollBufferRef.current = [];
      pointsRef.current = [
        {
          lat: currentCoordsRef.current.lat,
          lng: currentCoordsRef.current.lng,
          alt: currentCoordsRef.current.alt,
          speedKmh: Math.round(startSpeed),
          gLong: 0,
          gLat: 0,
          timestampOffsetSec: 0,
        },
      ];
      eventsRef.current = [];
      standstillSecRef.current = 0;
      lastSpokenAtRef.current.clear();
      simProfileRef.current = 'cruise';
      void acquireWakeLock();

      setActiveTab('cockpit');
      setLive((prev) => ({
        ...prev,
        isRecording: true,
        waitingForDeparture: !alreadyMoving,
        sourceMode: targetMode,
        autoStartedByRoutine: fromAutostart,
        activeAssistAlert: null,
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
      }));
    },
    [acquireWakeLock, db.vehicle.baselineConsumptionL100]
  );

  const stopAndSaveTrip = useCallback(() => {
    const snap = liveSnapshotRef.current;
    if (!recordingGuardRef.current && !snap.isRecording) return;
    recordingGuardRef.current = false;

    void releaseWakeLock();

    const pts = [...pointsRef.current];
    const evs = [...eventsRef.current];
    const rawDistKm = Number(snap.distanceKm.toFixed(2));
    const movingSamples = pts.filter((p) => p.speedKmh >= 5).length;

    const resetLive = () => {
      departureConfirmedRef.current = false;
      departureAnchorRef.current = null;
      preRollBufferRef.current = [];
      setLive((prev) => ({
        ...prev,
        isRecording: false,
        waitingForDeparture: false,
        activeAssistAlert: null,
        sourceMode:
          typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'gps' : 'simulation',
        autoStartedByRoutine: false,
        speedKmh: prev.sourceMode === 'simulation' ? 0 : prev.speedKmh,
        gLong: 0,
        gLat: 0,
        instantL100: 0,
        autoStopCountdownSec: null,
      }));
    };

    // If ended while still waiting for actual departure, don't pollute logs
    if (snap.waitingForDeparture) {
      resetLive();
      showToast('Keine Abfahrt erkannt – nichts gespeichert');
      return;
    }

    // STRICT HONEST CHECK: never save short/stationary tests with fake 0.2 km / Score 92!
    if (
      snap.elapsedSec < MIN_TRIP_SAVE_SECONDS ||
      rawDistKm < MIN_TRIP_SAVE_KM ||
      movingSamples < 5
    ) {
      resetLive();
      showToast('Fahrt zu kurz zum Speichern (mind. 30 s & 150 m)');
      return;
    }

    const durMin = Number((snap.elapsedSec / 60).toFixed(1));
    const maxSpd = Math.round(Math.max(snap.speedKmh, ...pts.map((p) => p.speedKmh)));
    const avgSpd = Number(
      Math.min(240, rawDistKm / Math.max(0.008, snap.elapsedSec / 3600)).toFixed(1)
    );

    let elevGain = 0;
    for (let i = 1; i < pts.length; i++) {
      const diff = pts[i].alt - pts[i - 1].alt;
      if (diff > 0) elevGain += diff;
    }

    const avgL100 = Number(snap.avgL100.toFixed(2));
    const fuelUsed = Number(((rawDistKm * avgL100) / 100).toFixed(2));
    const fuelCost = Number((fuelUsed * fuelAnalytics.avgPricePerLiter).toFixed(2));
    const fullCost = Number(
      (fuelCost + rawDistKm * db.vehicle.nonFuelCostPerKmEur).toFixed(2)
    );
    const score = calculateTripScore(pts, evs, rawDistKm, snap.elapsedSec);

    // Check learned places to auto-label commute trips ("Zuhause → Arbeit")
    let autoCategory: TripCategory = 'Privat';
    let startLbl = snap.sourceMode === 'simulation' ? 'Test-Fahrt' : 'Startpunkt';
    let endLbl = snap.sourceMode === 'simulation' ? 'Ziel (Test)' : 'Parkposition';
    if (pts.length >= 2 && learnedMap.places.length > 0) {
      const findNearest = (lat: number, lng: number) =>
        learnedMap.places.find((p) => haversineKm(p.lat, p.lng, lat, lng) * 1000 <= 220) ?? null;
      const startP = findNearest(pts[0].lat, pts[0].lng);
      const endP = findNearest(pts[pts.length - 1].lat, pts[pts.length - 1].lng);
      if (startP) startLbl = startP.label;
      if (endP) endLbl = endP.label;
      if (
        (startP?.kind === 'home' && endP?.kind === 'work') ||
        (startP?.kind === 'work' && endP?.kind === 'home')
      ) {
        autoCategory = 'Arbeitsweg';
      }
    }

    const mountedTire = db.tires.find((t) => t.isMounted) ?? null;

    const newTrip: TripRecord = {
      id: `trip-${Date.now()}`,
      dateIso: new Date().toISOString(),
      startLabel: startLbl,
      endLabel: endLbl,
      category: autoCategory,
      distanceKm: rawDistKm,
      durationMin: durMin,
      idleMin: Number((snap.idleSec / 60).toFixed(1)),
      avgSpeedKmh: avgSpd,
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
      notes: '',
      points: pts,
      events: evs,
      tireSetId: mountedTire?.id ?? null,
      tireSeason: mountedTire?.season,
    };

    const endCoords = { ...currentCoordsRef.current };
    const hasValidCoords = endCoords.lat !== 0 || endCoords.lng !== 0;

    setDb((oldDb) => ({
      ...oldDb,
      vehicle: {
        ...oldDb.vehicle,
        odometerKm: Number((oldDb.vehicle.odometerKm + rawDistKm).toFixed(1)),
      },
      tires: oldDb.tires.map((t) =>
        t.isMounted
          ? { ...t, accumulatedKm: Number((t.accumulatedKm + rawDistKm).toFixed(1)) }
          : t
      ),
      parking:
        oldDb.vehicle.autoParkOnTripEnd && hasValidCoords
          ? {
              savedAtIso: new Date().toISOString(),
              lat: endCoords.lat,
              lng: endCoords.lng,
              addressHint:
                snap.sourceMode === 'simulation'
                  ? 'Parkposition (Test-Ende)'
                  : 'Automatisch beim Fahrtende',
              levelOrSpotNote: '',
              ticketExpiresAtIso: null,
              photoDataUrl: null,
            }
          : oldDb.parking,
      trips: [newTrip, ...oldDb.trips],
    }));

    resetLive();
    setPostTripSummary(newTrip);
    showToast(
      score.overall !== null
        ? `Fahrt gespeichert · ${formatDeNumber(rawDistKm, 1)} km · Score ${score.overall}`
        : `Fahrt gespeichert · ${formatDeNumber(rawDistKm, 1)} km`
    );
  }, [
    db.tires,
    db.vehicle.nonFuelCostPerKmEur,
    fuelAnalytics.avgPricePerLiter,
    learnedMap.places,
    releaseWakeLock,
    showToast,
  ]);

  // URL ?autostart=1, APK StartDriveActivity / Widget / Tile / Routine intent, or app-launch toggle
  useEffect(() => {
    if (!db.hasCompletedSetup) return undefined;
    const params = new URLSearchParams(window.location.search);
    const nativeIntent = consumeNativeStartDriveIntent();
    if (nativeIntent || params.get('autostart') === '1' || db.vehicle.autoStartOnAppLaunch) {
      const hasGeo = 'geolocation' in navigator;
      const id = window.setTimeout(() => {
        startTrip(hasGeo ? 'gps' : 'simulation', true);
      }, 0);
      return () => window.clearTimeout(id);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for live native intents while the app is already running in background
  useEffect(() => {
    const onNativeStart = () => {
      if (!db.hasCompletedSetup) return;
      startTrip('gps' in navigator || 'geolocation' in navigator ? 'gps' : 'simulation', true);
    };
    const onOpenFuel = () => setActiveTab('fuel');
    window.addEventListener('telematikStartDrive', onNativeStart);
    window.addEventListener('telematikOpenFuel', onOpenFuel);
    return () => {
      window.removeEventListener('telematikStartDrive', onNativeStart);
      window.removeEventListener('telematikOpenFuel', onOpenFuel);
    };
  }, [db.hasCompletedSetup, startTrip]);

  // ALWAYS-ON LIVE GPS + 3D G-SENSOR WHEN IN GPS MODE
  useEffect(() => {
    if (!db.hasCompletedSetup || live.sourceMode !== 'gps') return undefined;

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

          let deltaKm = 0;
          let grade = liveSnapshotRef.current.gradePercent;
          let computedHeading =
            rawHeading !== null && !Number.isNaN(rawHeading) && rawHeading >= 0
              ? rawHeading
              : liveSnapshotRef.current.headingDeg;

          if (lastLat !== null && lastLng !== null && accM <= 95) {
            const rawStepKm = haversineKm(lastLat, lastLng, lat, lng);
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
            speedKmh = dtHours > 0 ? Math.min(240, deltaKm / dtHours) : 0;
          }

          if (deltaKm > 0 || lastLat === null) {
            lastLat = lat;
            lastLng = lng;
            lastAlt = alt;
            lastFixMs = nowMs;
          }
          currentCoordsRef.current = { lat, lng, alt };

          // Detect straight-line acceleration for automatic 3D mount calibration
          const prevM = prevGpsMotionRef.current;
          const dtSec = prevM.timeMs > 0 ? Math.max(0.2, (nowMs - prevM.timeMs) / 1000) : 1;
          const accelKmhPerSec = (speedKmh - prevM.speedKmh) / dtSec;
          const headingDiff =
            computedHeading !== null && prevM.headingDeg !== null
              ? Math.abs((((computedHeading - prevM.headingDeg) % 360) + 540) % 360 - 180)
              : 0;
          isStraightAccelRef.current =
            speedKmh >= 6 && accelKmhPerSec >= 1.8 && headingDiff <= 10 && accM <= 35;
          prevGpsMotionRef.current = { speedKmh, headingDeg: computedHeading, timeMs: nowMs };

          // Auto-Start luminous nebula orb driving mode at >= 12 km/h
          if (
            !recordingGuardRef.current &&
            db.vehicle.autoRecordAbove12Kmh &&
            speedKmh >= 12 &&
            accM <= 45
          ) {
            startTrip('gps', true);
          }

          setLive((prev) => ({
            ...prev,
            gpsAccuracyM: accM,
            headingDeg: computedHeading,
            gpsStatusText: `GPS ±${Math.round(accM)} m`,
            speedKmh,
            altitudeM: alt,
            gradePercent: grade,
            distanceKm:
              prev.isRecording && !prev.waitingForDeparture
                ? prev.distanceKm + deltaKm
                : prev.distanceKm,
          }));
        },
        (err) => {
          setLive((prev) => ({
            ...prev,
            gpsAccuracyM: null,
            gpsStatusText:
              err.code === 1 ? 'Standort erlauben' : 'Warte auf GPS…',
          }));
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
      );
    }

    // 3D Mount-Aware G-Force Sensor for Smooth Real-Time Nebula Orb Physics
    const handleMotion = (ev: DeviceMotionEvent) => {
      const inc = ev.accelerationIncludingGravity;
      const lin = ev.acceleration;

      let rawLin: { x: number; y: number; z: number } | null = null;
      if (inc && inc.x !== null && inc.y !== null && inc.z !== null) {
        rawGravityAccRef.current = { x: inc.x, y: inc.y, z: inc.z };
        if (gravityEstimateRef.current === null) {
          gravityEstimateRef.current = { x: inc.x, y: inc.y, z: inc.z };
          mountBasisRef.current = buildBasisFromGravity(gravityEstimateRef.current);
        } else {
          // Very slow gravity tracker (only when nearly stationary or cruising steadily)
          const alpha = isStraightAccelRef.current ? 0.001 : 0.006;
          gravityEstimateRef.current = {
            x: gravityEstimateRef.current.x * (1 - alpha) + inc.x * alpha,
            y: gravityEstimateRef.current.y * (1 - alpha) + inc.y * alpha,
            z: gravityEstimateRef.current.z * (1 - alpha) + inc.z * alpha,
          };
          if (!mountBasisRef.current.isForwardCalibrated) {
            mountBasisRef.current = buildBasisFromGravity(gravityEstimateRef.current);
          }
        }
        rawLin = {
          x: inc.x - gravityEstimateRef.current.x,
          y: inc.y - gravityEstimateRef.current.y,
          z: inc.z - gravityEstimateRef.current.z,
        };
      } else if (lin && lin.x !== null && lin.y !== null) {
        rawLin = { x: lin.x, y: lin.y, z: lin.z ?? 0 };
      } else {
        return;
      }

      // Automatically lock onto the vehicle's true forward axis on first straight accelerations
      if (isStraightAccelRef.current && rawLin) {
        mountBasisRef.current = refineForwardAxis(
          mountBasisRef.current,
          rawLin,
          true,
          true
        );
      }

      const projected = projectToVehicleG(rawLin, mountBasisRef.current);
      const gx = projected.gLat;
      const gy = projected.gLong;

      // Smooth organic low-pass filter so the glowing orb glides fluidly
      const smLat = smoothedGRef.current.gLat * 0.72 + gx * 0.28;
      const smLong = smoothedGRef.current.gLong * 0.72 + gy * 0.28;
      smoothedGRef.current = { gLat: smLat, gLong: smLong };

      const cleanLat =
        Math.abs(smLat) < 0.02 ? 0 : Number(Math.max(-1.2, Math.min(1.2, smLat)).toFixed(2));
      const cleanLong =
        Math.abs(smLong) < 0.02 ? 0 : Number(Math.max(-1.2, Math.min(1.2, smLong)).toFixed(2));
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
        isMountCalibrated: mountBasisRef.current.isForwardCalibrated,
        mountTiltDeg: mountBasisRef.current.tiltAngleDeg,
        mountCalibrationSamples: mountBasisRef.current.calibratedSamples,
        peakBrakeG:
          prev.isRecording && !prev.waitingForDeparture && cleanLong < 0
            ? Math.max(prev.peakBrakeG, Math.abs(cleanLong))
            : prev.peakBrakeG,
        peakAccelG:
          prev.isRecording && !prev.waitingForDeparture && cleanLong > 0
            ? Math.max(prev.peakAccelG, cleanLong)
            : prev.peakAccelG,
        peakCornerG:
          prev.isRecording && !prev.waitingForDeparture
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
    db.hasCompletedSetup,
    db.vehicle.autoRecordAbove12Kmh,
    db.vehicle.crashThresholdG,
    live.sourceMode,
    startTrip,
  ]);

  // 1-Second Telemetry Loop (Timers, Demo Physics, Fuel & Auto-Stop)
  useEffect(() => {
    if (!live.isRecording) return undefined;

    const timer = window.setInterval(() => {
      setLive((prev) => {
        if (!prev.isRecording) return prev;

        // =================================================================
        // PRE-ROLL DEPARTURE DETECTION (trims initial idle wait automatically)
        // =================================================================
        if (prev.waitingForDeparture && prev.sourceMode === 'gps') {
          const coords = currentCoordsRef.current;
          if (!departureAnchorRef.current && (coords.lat !== 0 || coords.lng !== 0)) {
            departureAnchorRef.current = { lat: coords.lat, lng: coords.lng };
          }
          const dispM =
            departureAnchorRef.current && (coords.lat !== 0 || coords.lng !== 0)
              ? haversineKm(
                  departureAnchorRef.current.lat,
                  departureAnchorRef.current.lng,
                  coords.lat,
                  coords.lng
                ) * 1000
              : 0;

          preRollBufferRef.current.push({
            lat: Number(coords.lat.toFixed(5)),
            lng: Number(coords.lng.toFixed(5)),
            alt: Math.round(prev.altitudeM),
            speedKmh: Math.round(prev.speedKmh),
            gLong: prev.gLong,
            gLat: prev.gLat,
            timestampOffsetSec: 0,
          });
          if (preRollBufferRef.current.length > 3) {
            preRollBufferRef.current.shift();
          }

          if (prev.speedKmh >= 7 || dispM >= 35) {
            // Actual departure confirmed -> drop earlier idle wait & seed clean 2s lead-in!
            departureConfirmedRef.current = true;
            pointsRef.current = preRollBufferRef.current.map((p, idx) => ({
              ...p,
              timestampOffsetSec: idx,
            }));
            preRollBufferRef.current = [];
            return {
              ...prev,
              waitingForDeparture: false,
              elapsedSec: 0,
              idleSec: 0,
              distanceKm: dispM >= 35 ? Number((dispM / 1000).toFixed(3)) : 0,
              autoStopCountdownSec: null,
            };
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

        if (prev.sourceMode === 'simulation') {
          const profile = simProfileRef.current;
          let targetSpeed = 78 + Math.sin(nextElapsed * 0.25) * 6;
          if (profile === 'autobahn') targetSpeed = 136;
          else if (profile === 'brake') targetSpeed = Math.max(12, prev.speedKmh - 34);
          else if (profile === 'corner') targetSpeed = 62;
          else if (profile === 'stopped') targetSpeed = 0;

          const deltaSpeed =
            profile === 'brake'
              ? -24
              : profile === 'autobahn'
                ? Math.min(18, (targetSpeed - prev.speedKmh) * 0.45)
                : profile === 'stopped'
                  ? -Math.min(prev.speedKmh, 16)
                  : (targetSpeed - prev.speedKmh) * 0.3;

          speedKmh = Math.max(0, prev.speedKmh + deltaSpeed);
          if (profile === 'brake' && speedKmh <= 18) {
            simProfileRef.current = 'cruise';
          }

          gLong = Number(Math.max(-0.54, Math.min(0.42, deltaSpeed / 36)).toFixed(2));
          gLat =
            profile === 'corner'
              ? Number((0.42 * Math.sin(nextElapsed * 1.15)).toFixed(2))
              : Number((0.06 * Math.sin(nextElapsed * 0.4)).toFixed(2));

          grade = Number((Math.sin(nextElapsed * 0.08) * 2.5).toFixed(1));
          const stepKm = speedKmh / 3600;
          distKm = prev.distanceKm + stepKm;
          alt = prev.altitudeM + (stepKm * 1000 * grade) / 100;

          const headingRad = nextElapsed * 0.035;
          const nextLat = currentCoordsRef.current.lat + Math.cos(headingRad) * stepKm * 0.0088;
          const nextLng = currentCoordsRef.current.lng + Math.sin(headingRad) * stepKm * 0.013;
          currentCoordsRef.current = { lat: nextLat, lng: nextLng, alt };
        }

        if (pointsRef.current.length < 3600) {
          pointsRef.current.push({
            lat: Number(currentCoordsRef.current.lat.toFixed(5)),
            lng: Number(currentCoordsRef.current.lng.toFixed(5)),
            alt: Math.round(alt),
            speedKmh: Math.round(speedKmh),
            gLong,
            gLat,
            timestampOffsetSec: nextElapsed,
            headingDeg: prev.headingDeg !== null ? Math.round(prev.headingDeg) : undefined,
            accuracyM: prev.gpsAccuracyM !== null ? Math.round(prev.gpsAccuracyM) : undefined,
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

        // =================================================================
        // LIVE LEARNED TRAFFIC-LIGHT & CURVE ASSISTANT (Text / Voice split)
        // =================================================================
        let activeAssistAlert: AssistAlert | null = null;
        const ap = assistPrefsRef.current;
        if (
          ap.enabled &&
          prev.sourceMode === 'gps' &&
          speedKmh >= 18 &&
          prev.headingDeg !== null &&
          (currentCoordsRef.current.lat !== 0 || currentCoordsRef.current.lng !== 0)
        ) {
          const cLat = currentCoordsRef.current.lat;
          const cLng = currentCoordsRef.current.lng;
          const hdg = prev.headingDeg;
          const isAhead = (lat: number, lng: number) => {
            const brg = computeBearingDeg(cLat, cLng, lat, lng);
            const diff = Math.abs((((brg - hdg) % 360) + 540) % 360 - 180);
            return diff <= 52;
          };

          let bestDist = Infinity;
          for (const tl of learnedMap.trafficLights) {
            const dM = haversineKm(cLat, cLng, tl.lat, tl.lng) * 1000;
            if (dM >= 60 && dM <= 260 && dM < bestDist && isAhead(tl.lat, tl.lng)) {
              bestDist = dM;
              const roundedM = Math.round(dM / 10) * 10;
              activeAssistAlert = {
                id: tl.id,
                kind: 'light',
                text: `Ampel · ${roundedM} m`,
                speechText: `Ampel in ${roundedM} Metern`,
                distanceM: roundedM,
              };
            }
          }
          if (!activeAssistAlert) {
            for (const cv of learnedMap.curves) {
              if (cv.severity === 'leicht') continue;
              const dM = haversineKm(cLat, cLng, cv.lat, cv.lng) * 1000;
              if (dM >= 45 && dM <= 180 && dM < bestDist && isAhead(cv.lat, cv.lng)) {
                bestDist = dM;
                const roundedM = Math.round(dM / 10) * 10;
                activeAssistAlert = {
                  id: cv.id,
                  kind: 'curve',
                  text: `${cv.direction === 'Links' ? 'Linkskurve' : 'Rechtskurve'} · ${roundedM} m`,
                  speechText: `${cv.severity === 'scharf' ? 'Scharfe ' : ''}${cv.direction === 'Links' ? 'Linkskurve' : 'Rechtskurve'} in ${roundedM} Metern`,
                  distanceM: roundedM,
                };
              }
            }
          }

          if (activeAssistAlert && ap.speakVoice) {
            const nowMs = Date.now();
            const lastMs = lastSpokenAtRef.current.get(activeAssistAlert.id) ?? 0;
            if (nowMs - lastMs >= 40000) {
              lastSpokenAtRef.current.set(activeAssistAlert.id, nowMs);
              speakNativeOrWeb(activeAssistAlert.speechText);
            }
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

        const isStopped = speedKmh < 2;
        const nextIdle = isStopped ? prev.idleSec + 1 : prev.idleSec;
        const autoStopLimit =
          prev.sourceMode === 'simulation' ? 30 : db.vehicle.autoStopSeconds;

        let autoStopCountdownSec: number | null = null;
        if (isStopped && distKm >= MIN_TRIP_SAVE_KM) {
          standstillSecRef.current += 1;
          if (standstillSecRef.current >= 5) {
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
          altitudeM: alt,
          gradePercent: grade,
          distanceKm: distKm,
          gLong,
          gLat,
          activeAssistAlert,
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
    fuelAnalytics.avgPricePerLiter,
    learnedMap.curves,
    learnedMap.trafficLights,
    live.isRecording,
  ]);

  useEffect(() => {
    if (!live.isRecording || live.autoStopCountdownSec !== 0) return undefined;
    const id = window.setTimeout(() => stopAndSaveTrip(), 0);
    return () => window.clearTimeout(id);
  }, [live.autoStopCountdownSec, live.isRecording, stopAndSaveTrip]);

  useEffect(() => {
    if (!crashModalOpen || crashCountdown <= 0) return undefined;
    const id = window.setTimeout(() => setCrashCountdown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [crashCountdown, crashModalOpen]);

  const handleCompleteOnboarding = (
    preset: VehiclePreset | null,
    vehiclePatch: Partial<VehicleProfile>,
    initialTankLiters: number | null
  ) => {
    const odo = vehiclePatch.odometerKm ?? 0;
    const year = vehiclePatch.buildYear ?? 2023;
    const oilSpec = vehiclePatch.oilSpec ?? preset?.oilSpec ?? '';

    setDb((old) => ({
      ...old,
      hasCompletedSetup: true,
      vehicle: {
        ...old.vehicle,
        ...vehiclePatch,
        manualTankLiters: initialTankLiters,
        manualTankSyncOdometerKm: initialTankLiters !== null ? odo : null,
      },
      maintenance: buildMaintenanceFromVehicle(
        odo,
        year,
        oilSpec,
        preset?.oilIntervalKm ?? 30000,
        preset?.oilIntervalMonths ?? 24
      ),
      tires: buildTiresFromPreset(preset ?? {}, odo),
    }));
    setActiveTab('cockpit');
    showToast(`${vehiclePatch.make ?? ''} ${vehiclePatch.modelName ?? ''} eingerichtet`.trim());
  };

  const handleApplyPreset = (preset: VehiclePreset) => {
    setDb((old) => ({
      ...old,
      vehicle: {
        ...old.vehicle,
        presetId: preset.id,
        make: preset.make,
        modelName: preset.model,
        generationCode: preset.generation,
        engineVariant: preset.engine,
        fuelType: preset.fuelType,
        tankCapacityLiters: preset.tankCapacityLiters,
        reserveLiters: preset.reserveLiters,
        baselineConsumptionL100: preset.baselineConsumptionL100,
        oilSpec: preset.oilSpec,
        bodyTemplate: preset.bodyTemplate,
        paintColorHex: preset.defaultColorHex,
        paintGradientHex: preset.gradientColorHex ?? old.vehicle.paintGradientHex,
        dimensionsMm: preset.dimensionsMm,
        photoUrl: preset.photoUrl ?? null,
        dataSourceLabel: preset.source ?? 'lokal',
      },
      tires: buildTiresFromPreset(preset, old.vehicle.odometerKm),
    }));
    showToast(`${preset.make} ${preset.model} übernommen`);
  };

  const handleSavePlaceOverride = (override: PlaceOverride) => {
    setDb((old) => {
      const filtered = (old.placeOverrides ?? []).filter(
        (o) => haversineKm(o.lat, o.lng, override.lat, override.lng) * 1000 > 220
      );
      return {
        ...old,
        placeOverrides: [...filtered, override],
      };
    });
    showToast(`Ort „${override.label}“ gespeichert`);
  };

  const handleCalibrateMount = () => {
    gravityEstimateRef.current = { ...rawGravityAccRef.current };
    mountBasisRef.current = buildBasisFromGravity(gravityEstimateRef.current);
    smoothedGRef.current = { gLat: 0, gLong: 0 };
    setLive((prev) => ({
      ...prev,
      gLat: 0,
      gLong: 0,
      isMountCalibrated: true,
      mountTiltDeg: mountBasisRef.current.tiltAngleDeg,
      mountCalibrationSamples: mountBasisRef.current.calibratedSamples,
    }));
    showToast(`0,00 g kalibriert (${mountBasisRef.current.tiltAngleDeg}° Neigung)`);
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
      showToast('Parkplatz gespeichert');
    };

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => saveSpot(pos.coords.latitude, pos.coords.longitude, 'Aktueller GPS-Standort'),
        () => {
          if (coords.lat !== 0 || coords.lng !== 0) {
            saveSpot(coords.lat, coords.lng, 'Letzte bekannte Position');
          } else {
            showToast('Kein GPS-Signal verfügbar');
          }
        },
        { enableHighAccuracy: true, timeout: 4500 }
      );
    } else if (coords.lat !== 0 || coords.lng !== 0) {
      saveSpot(coords.lat, coords.lng, 'Letzte bekannte Position');
    } else {
      showToast('Kein GPS-Signal verfügbar');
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
        manualTankLiters: entry.isFullTank ? null : old.vehicle.manualTankLiters,
        manualTankSyncOdometerKm: entry.isFullTank ? null : old.vehicle.manualTankSyncOdometerKm,
      },
      fuelEntries: [...old.fuelEntries, newEntry],
    }));
    showToast(`Tankung gespeichert (${formatDeNumber(entry.liters, 1)} L)`);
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
    showToast('Eintrag gelöscht');
  };

  const handleUpdateVehicle = (patch: Partial<VehicleProfile>) => {
    setDb((old) => ({ ...old, vehicle: { ...old.vehicle, ...patch } }));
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
    showToast('Service aktualisiert');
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
    showToast('Reifensatz gewechselt');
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
          : { ...t, wheels: { ...t.wheels, [wheelKey]: { treadMm, pressureBar } } }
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
            addressHint: 'Parkplatz',
            levelOrSpotNote: '',
            ticketExpiresAtIso: null,
            photoDataUrl: null,
            ...patch,
          },
    }));
  };

  // Show clean 2-step setup wizard until the user configures their real vehicle
  if (!db.hasCompletedSetup) {
    return (
      <>
        {toastMsg && (
          <div className="toast" role="status" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={15} color="var(--accent-bright)" />
            <span>{toastMsg}</span>
          </div>
        )}
        <OnboardingView initialCatalog={catalog} onComplete={handleCompleteOnboarding} />
      </>
    );
  }

  const tankCapLabel = Math.round(db.vehicle.tankCapacityLiters);
  const tabTitles: Record<TabId, string> = {
    cockpit: 'Telematik',
    fuel: `${tankCapLabel}L Tank`,
    trips: 'Fahrten',
    map: 'Lern-Karte',
    vehicle: db.vehicle.modelName || 'Mein Auto',
  };

  return (
    <div className="app-shell">
      {toastMsg && (
        <div
          className="toast"
          role="status"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <CheckCircle2 size={15} color="var(--accent-bright)" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Post-Trip 3D Point Cloud Summary Modal */}
      {postTripSummary && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setPostTripSummary(null)}
        >
          <div className="modal-sheet form-stack" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <span className="label" style={{ color: 'var(--accent-bright)' }}>
                  FAHRT GESPEICHERT · {postTripSummary.category.toUpperCase()}
                </span>
                <h2 className="card-title" style={{ fontSize: '1.18rem', marginTop: '2px' }}>
                  {formatDeNumber(postTripSummary.distanceKm, 2)} km ·{' '}
                  {Math.round(postTripSummary.durationMin)} Min
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setPostTripSummary(null)}
                aria-label="Schließen"
              >
                <X size={16} />
              </button>
            </div>

            <TripPointCloud3D
              points={postTripSummary.points}
              events={postTripSummary.events}
              height={265}
            />

            <div className="home-stats-row">
              <div className="stat-box" style={{ textAlign: 'center', padding: '10px 6px' }}>
                <div className="stat-card-val">
                  {postTripSummary.score.overall !== null ? postTripSummary.score.overall : '—'}
                </div>
                <div className="stat-card-lbl">Score</div>
              </div>
              <div className="stat-box" style={{ textAlign: 'center', padding: '10px 6px' }}>
                <div className="stat-card-val">{detectTripStops(postTripSummary).length}</div>
                <div className="stat-card-lbl">Ampel-/Stopps</div>
              </div>
              <div className="stat-box" style={{ textAlign: 'center', padding: '10px 6px' }}>
                <div className="stat-card-val">{detectTripCurves(postTripSummary).length}</div>
                <div className="stat-card-lbl">Kurven</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                onClick={() => {
                  setPostTripSummary(null);
                  setActiveTab('map');
                }}
              >
                Lern-Karte öffnen
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => setPostTripSummary(null)}
              >
                Fertig
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Crash-Watch Emergency Modal */}
      {crashModalOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-sheet emergency-sheet form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <span className="label" style={{ color: '#fca5a5' }}>
                  CRASH-WATCH (&ge; {formatDeNumber(db.vehicle.crashThresholdG, 1)} g)
                </span>
                <h2 className="card-title" style={{ fontSize: '1.2rem', marginTop: '2px' }}>
                  {crashCountdown > 0 ? `Notfall in ${crashCountdown} s` : 'Notfalldaten aktiv'}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setCrashModalOpen(false)}
              >
                <XCircle size={15} />
                Fehlalarm
              </button>
            </div>

            <div className="stat-box">
              <span className="label">GPS-Standort</span>
              <div className="mono" style={{ fontWeight: 700, marginTop: '3px' }}>
                {crashCoords.lat !== 0 || crashCoords.lng !== 0
                  ? `${crashCoords.lat.toFixed(5)}, ${crashCoords.lng.toFixed(5)}`
                  : 'Kein GPS-Fix'}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <a
                href="tel:112"
                className="btn btn-danger"
                style={{ flex: 1, textDecoration: 'none' }}
              >
                <PhoneCall size={16} />
                112 Notruf
              </a>
              {db.vehicle.emergencyContactPhone && (
                <a
                  href={`tel:${db.vehicle.emergencyContactPhone}`}
                  className="btn"
                  style={{ flex: 1, textDecoration: 'none' }}
                >
                  <PhoneCall size={16} />
                  {db.vehicle.emergencyContactName || 'Kontakt'}
                </a>
              )}
            </div>

            <RescueCardSvg vehicle={db.vehicle} />
          </div>
        </div>
      )}

      {/* Minimal Header (Hidden automatically during pure AMOLED fullscreen driving) */}
      {!live.isRecording && (
        <header className="top-bar">
          <div style={{ minWidth: 0 }}>
            <h1 className="top-bar-title">{tabTitles[activeTab]}</h1>
            <p className="top-bar-sub">
              {db.vehicle.make} {db.vehicle.modelName} ·{' '}
              {Math.round(db.vehicle.odometerKm).toLocaleString('de-DE')} km
            </p>
          </div>
          <span className="chip chip-ok">Offline</span>
        </header>
      )}

      {/* Main Content */}
      <main className="main-content">
        {activeTab === 'cockpit' && (
          <CockpitView
            live={live}
            vehicle={db.vehicle}
            fuelAnalytics={fuelAnalytics}
            avgScore={avgScore}
            bestDepartureHint={bestDepartureHint}
            commuteRangeWarning={commuteRangeWarning}
            onOpenMapTab={() => setActiveTab('map')}
            onStartTrip={(m) => startTrip(m, false)}
            onStopTrip={stopAndSaveTrip}
            onCalibrateMount={handleCalibrateMount}
            onTriggerSimManeuver={(profile) => {
              simProfileRef.current = profile;
              if (profile === 'stopped') standstillSecRef.current = 5;
            }}
          />
        )}

        {activeTab === 'fuel' && (
          <FuelManagerView
            vehicle={db.vehicle}
            fuelEntries={db.fuelEntries}
            analytics={fuelAnalytics}
            commuteRangeWarning={commuteRangeWarning}
            onAddFuelEntry={handleAddFuelEntry}
            onDeleteFuelEntry={handleDeleteFuelEntry}
            onSyncTankLiters={handleSyncTankLiters}
          />
        )}

        {activeTab === 'trips' && (
          <TripsScoreView
            vehicleName={`${db.vehicle.make} ${db.vehicle.modelName}`.trim()}
            trips={db.trips}
            trashedTrips={db.trashedTrips}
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
              setDb((old) => {
                const found = old.trips.find((t) => t.id === id);
                if (!found) return old;
                return {
                  ...old,
                  trips: old.trips.filter((t) => t.id !== id),
                  trashedTrips: [
                    { trip: found, deletedAtIso: new Date().toISOString() },
                    ...old.trashedTrips,
                  ],
                };
              });
              showToast('In Papierkorb verschoben (30 Tage)');
            }}
            onRestoreTrashedTrip={(id) => {
              setDb((old) => {
                const entry = old.trashedTrips.find((x) => x.trip.id === id);
                if (!entry) return old;
                return {
                  ...old,
                  trashedTrips: old.trashedTrips.filter((x) => x.trip.id !== id),
                  trips: [entry.trip, ...old.trips].sort((a, b) =>
                    b.dateIso.localeCompare(a.dateIso)
                  ),
                };
              });
              showToast('Fahrt wiederhergestellt');
            }}
            onDeleteTrashedPermanently={(id) => {
              setDb((old) => ({
                ...old,
                trashedTrips: old.trashedTrips.filter((x) => x.trip.id !== id),
              }));
              showToast('Endgültig gelöscht');
            }}
            onEmptyTrash={() => {
              setDb((old) => ({ ...old, trashedTrips: [] }));
              showToast('Papierkorb geleert');
            }}
          />
        )}

        {activeTab === 'map' && (
          <IntelligenceMapView
            snapshot={learnedMap}
            trips={db.trips}
            onSavePlaceOverride={handleSavePlaceOverride}
          />
        )}

        {activeTab === 'vehicle' && (
          <VehicleServiceView
            db={db}
            catalog={catalog}
            onCatalogUpdate={setCatalog}
            vehicle={db.vehicle}
            maintenance={db.maintenance}
            tires={db.tires}
            trips={db.trips}
            parking={db.parking}
            currentCoords={userGpsCoords}
            mountTiltDeg={live.mountTiltDeg}
            isMountForwardCalibrated={live.isMountCalibrated}
            onCalibrateMount={handleCalibrateMount}
            onUpdateVehicle={handleUpdateVehicle}
            onApplyPreset={handleApplyPreset}
            onMarkMaintenanceDone={handleMarkMaintenanceDone}
            onSwapTireSet={handleSwapTireSet}
            onUpdateWheel={handleUpdateWheel}
            onUpdateParking={handleUpdateParking}
            onSaveCurrentGpsParking={handleSaveCurrentParking}
            onTriggerCrashSimulation={() => {
              setCrashCoords({ ...currentCoordsRef.current });
              setCrashCountdown(15);
              setCrashModalOpen(true);
            }}
            onImportDatabase={(imported) => {
              setDb({
                ...imported,
                trashedTrips: imported.trashedTrips ?? [],
                hasCompletedSetup: true,
              });
              showToast('Backup geladen');
            }}
            onResetAllData={() => {
              void releaseWakeLock();
              setDb(createEmptyDatabase());
              setActiveTab('cockpit');
              showToast('App zurückgesetzt');
            }}
          />
        )}
      </main>

      {/* Clean 5-Tab Bottom Navigation (Hidden during pure AMOLED driving mode) */}
      {!live.isRecording && (
        <nav className="bottom-nav" aria-label="Navigation">
          <div className="bottom-nav-inner">
            <button
              id="nav-cockpit"
              type="button"
              className={`nav-tab ${activeTab === 'cockpit' ? 'active' : ''}`}
              onClick={() => setActiveTab('cockpit')}
            >
              <Gauge size={19} />
              <span>Fahren</span>
            </button>
            <button
              id="nav-fuel"
              type="button"
              className={`nav-tab ${activeTab === 'fuel' ? 'active' : ''}`}
              onClick={() => setActiveTab('fuel')}
            >
              <Fuel size={19} />
              <span>Tank</span>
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
              id="nav-map"
              type="button"
              className={`nav-tab ${activeTab === 'map' ? 'active' : ''}`}
              onClick={() => setActiveTab('map')}
            >
              <MapPin size={19} />
              <span>Karte</span>
            </button>
            <button
              id="nav-vehicle"
              type="button"
              className={`nav-tab ${activeTab === 'vehicle' ? 'active' : ''}`}
              onClick={() => setActiveTab('vehicle')}
            >
              <Car size={19} />
              <span>Auto</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}

export default App;
