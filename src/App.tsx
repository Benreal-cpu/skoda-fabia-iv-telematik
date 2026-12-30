import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Gauge,
  Fuel,
  Route,
  Car,
  PhoneCall,
  XCircle,
  CheckCircle2,
} from 'lucide-react';
import type {
  AppDatabase,
  FuelEntry,
  ParkingSpot,
  RoutePoint,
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
import { RescueCardSvg, VehicleServiceView } from './components/VehicleServiceView';

export function App() {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('tab') === 'fuel' ? 'fuel' : 'cockpit';
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Crash-Watch modal state
  const [crashModalOpen, setCrashModalOpen] = useState(false);
  const [crashCountdown, setCrashCountdown] = useState(15);
  const [crashCoords, setCrashCoords] = useState({ lat: 50.1109, lng: 8.6821, alt: 114 });
  const [userGpsCoords, setUserGpsCoords] = useState<{ lat: number; lng: number } | null>({
    lat: 50.1109,
    lng: 8.6821,
  });

  // Live Telemetry State (Always defaults to real GPS on S24 Ultra)
  const [live, setLive] = useState<LiveTelemetryState>(() => ({
    isRecording: false,
    sourceMode: typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'gps' : 'simulation',
    autoStartedByRoutine: false,
    wakeLockActive: false,
    gpsAccuracyM: null,
    headingDeg: null,
    gpsStatusText: 'GPS wird gesucht…',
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
    markerCount: 0,
  }));

  // Mutable refs for trajectory, 3D mount calibration & timers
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

  // 3D Accelerometer gravity baseline + smooth low-pass filter for organic G-Orb motion
  const rawGravityAccRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 9.81 });
  const mountZeroRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const smoothedGRef = useRef<{ gLat: number; gLong: number }>({ gLat: 0, gLong: 0 });

  useEffect(() => {
    liveSnapshotRef.current = live;
  }, [live]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  const fuelAnalytics = useMemo(
    () => computeFuelAnalytics(db.fuelEntries, db.trips, db.vehicle),
    [db.fuelEntries, db.trips, db.vehicle]
  );

  const avgScore = useMemo(() => {
    if (db.trips.length === 0) return 100;
    return Math.round(db.trips.reduce((s, t) => s + t.score.overall, 0) / db.trips.length);
  }, [db.trips]);

  // Screen Wake Lock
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
      simProfileRef.current = 'cruise';
      void acquireWakeLock();
      playCockpitTone('start');

      setActiveTab('cockpit');
      setLive((prev) => ({
        ...prev,
        isRecording: true,
        sourceMode: targetMode,
        autoStartedByRoutine: fromAutostart,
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
    },
    [acquireWakeLock, db.vehicle.baselineConsumptionL100]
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
    const maxSpd = Math.round(Math.max(snap.speedKmh, ...pts.map((p) => p.speedKmh), 15));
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
      startLabel: snap.sourceMode === 'simulation' ? 'Demo-Fahrt' : 'Startpunkt',
      endLabel: snap.sourceMode === 'simulation' ? 'Ziel (Demo)' : 'Parkposition',
      category: 'Privat',
      distanceKm: distKm,
      durationMin: durMin,
      idleMin: Number((snap.idleSec / 60).toFixed(1)),
      avgSpeedKmh: Math.min(200, avgSpd),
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
            ? 'Parkposition (Demo-Ende)'
            : 'Letzte GPS-Parkposition',
        levelOrSpotNote: oldDb.parking?.levelOrSpotNote ?? '',
        ticketExpiresAtIso: null,
        photoDataUrl: oldDb.parking?.photoDataUrl ?? null,
      },
      trips: [newTrip, ...oldDb.trips],
    }));

    setLive((prev) => ({
      ...prev,
      isRecording: false,
      sourceMode: typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'gps' : 'simulation',
      autoStartedByRoutine: false,
      speedKmh: prev.sourceMode === 'simulation' ? 0 : prev.speedKmh,
      gLong: 0,
      gLat: 0,
      instantL100: 0,
      autoStopCountdownSec: null,
    }));

    showToast(
      `Fahrt gespeichert · ${formatDeNumber(distKm, 1)} km · Score ${score.overall}`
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

  // ALWAYS-ON LIVE GPS + 3D G-SENSOR WHEN IN GPS MODE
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
            speedKmh = dtHours > 0 ? Math.min(205, deltaKm / dtHours) : 0;
          }

          if (deltaKm > 0 || lastLat === null) {
            lastLat = lat;
            lastLng = lng;
            lastAlt = alt;
            lastFixMs = nowMs;
          }
          currentCoordsRef.current = { lat, lng, alt };

          // Auto-Start luminous orb driving mode at >= 12 km/h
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
            gpsStatusText: `GPS ±${Math.round(accM)} m`,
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
              err.code === 1 ? 'Standort bitte erlauben' : 'Warte auf GPS-Signal…',
          }));
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
      );
    }

    // 3D Mount-Aware G-Force Sensor for Smooth Real-Time Orb Physics
    const handleMotion = (ev: DeviceMotionEvent) => {
      const inc = ev.accelerationIncludingGravity;
      const lin = ev.acceleration;

      let gx = 0;
      let gy = 0;

      if (inc && inc.x !== null && inc.y !== null && inc.z !== null) {
        rawGravityAccRef.current = { x: inc.x, y: inc.y, z: inc.z };

        if (mountZeroRef.current === null) {
          mountZeroRef.current = { x: inc.x, y: inc.y, z: inc.z };
        } else {
          mountZeroRef.current = {
            x: mountZeroRef.current.x * 0.992 + inc.x * 0.008,
            y: mountZeroRef.current.y * 0.992 + inc.y * 0.008,
            z: mountZeroRef.current.z * 0.992 + inc.z * 0.008,
          };
        }

        const dx = (inc.x - mountZeroRef.current.x) / 9.81;
        const dy = (inc.y - mountZeroRef.current.y) / 9.81;
        const dz = (inc.z - mountZeroRef.current.z) / 9.81;
        const zDominant = Math.abs(mountZeroRef.current.y) > Math.abs(mountZeroRef.current.z);
        gx = dx;
        gy = zDominant ? dz : (dy + dz) * 0.72;
      } else if (lin && lin.x !== null && lin.y !== null) {
        gx = lin.x / 9.81;
        gy = (lin.y + (lin.z ?? 0) * 0.7) / 9.81;
      } else {
        return;
      }

      // Smooth organic low-pass filter so the glowing orb glides fluidly
      const smLat = smoothedGRef.current.gLat * 0.72 + gx * 0.28;
      const smLong = smoothedGRef.current.gLong * 0.72 + gy * 0.28;
      smoothedGRef.current = { gLat: smLat, gLong: smLong };

      const cleanLat = Math.abs(smLat) < 0.02 ? 0 : Number(Math.max(-1.2, Math.min(1.2, smLat)).toFixed(2));
      const cleanLong = Math.abs(smLong) < 0.02 ? 0 : Number(Math.max(-1.2, Math.min(1.2, smLong)).toFixed(2));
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
    live.sourceMode,
    startTrip,
  ]);

  // 1-Second Telemetry Loop (Timers, Demo Physics, Fuel & Auto-Stop)
  useEffect(() => {
    if (!live.isRecording) return undefined;

    const timer = window.setInterval(() => {
      setLive((prev) => {
        if (!prev.isRecording) return prev;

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
    fuelAnalytics.avgPricePerLiter,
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
    showToast('0,00 g kalibriert');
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
        () => saveSpot(coords.lat, coords.lng, 'Letzte bekannte Position'),
        { enableHighAccuracy: true, timeout: 4000 }
      );
    } else {
      saveSpot(coords.lat, coords.lng, 'Letzte bekannte Position');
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

  const tabTitles: Record<TabId, string> = {
    cockpit: 'Telematik',
    fuel: '50L Tank',
    trips: 'Fahrten',
    vehicle: 'Fabia IV',
  };

  return (
    <div className="app-shell">
      {toastMsg && (
        <div className="toast-banner" role="status">
          <CheckCircle2 size={15} color="var(--emerald-bright)" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Crash-Watch Emergency Modal */}
      {crashModalOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-sheet emergency-sheet form-stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <span className="eyebrow" style={{ color: '#fda4af' }}>
                  CRASH-WATCH (&ge; {db.vehicle.crashThresholdG} g)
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

            <div className="stat-tile">
              <span className="eyebrow">GPS-Standort</span>
              <div className="mono" style={{ fontWeight: 740, marginTop: '2px' }}>
                {crashCoords.lat.toFixed(5)}, {crashCoords.lng.toFixed(5)}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <a href="tel:112" className="btn btn-danger" style={{ flex: 1, textDecoration: 'none' }}>
                <PhoneCall size={16} />
                112 Notruf
              </a>
              <a
                href={`tel:${db.vehicle.emergencyContactPhone}`}
                className="btn"
                style={{ flex: 1, textDecoration: 'none' }}
              >
                <PhoneCall size={16} />
                Notfallkontakt
              </a>
            </div>

            <RescueCardSvg />
          </div>
        </div>
      )}

      {/* Minimal Header (Hidden automatically during pure AMOLED fullscreen driving) */}
      {!live.isRecording && (
        <header className="top-bar">
          <div>
            <h1 className="top-bar-title">{tabTitles[activeTab]}</h1>
            <p className="top-bar-sub">
              Škoda Fabia IV · {Math.round(db.vehicle.odometerKm).toLocaleString('de-DE')} km
            </p>
          </div>
          <span className="chip chip-emerald">Offline</span>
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
            onStartTrip={(m) => startTrip(m, false)}
            onStopTrip={stopAndSaveTrip}
            onCalibrateMount={handleCalibrateMount}
            onTriggerSimManeuver={(profile) => {
              simProfileRef.current = profile;
              if (profile === 'stopped') standstillSecRef.current = 2;
            }}
            onCancelAutoStop={() => {
              standstillSecRef.current = 0;
              simProfileRef.current = 'cruise';
              setLive((prev) => ({ ...prev, autoStopCountdownSec: null }));
            }}
          />
        )}

        {activeTab === 'fuel' && (
          <FuelManagerView
            vehicle={db.vehicle}
            fuelEntries={db.fuelEntries}
            analytics={fuelAnalytics}
            onAddFuelEntry={handleAddFuelEntry}
            onDeleteFuelEntry={handleDeleteFuelEntry}
            onSyncTankLiters={handleSyncTankLiters}
          />
        )}

        {activeTab === 'trips' && (
          <TripsScoreView
            trips={db.trips}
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
              setDb((old) => ({ ...old, trips: old.trips.filter((t) => t.id !== id) }));
              showToast('Fahrt gelöscht');
            }}
          />
        )}

        {activeTab === 'vehicle' && (
          <VehicleServiceView
            db={db}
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
            onTriggerCrashSimulation={() => {
              setCrashCoords({ ...currentCoordsRef.current });
              setCrashCountdown(15);
              setCrashModalOpen(true);
            }}
            onImportDatabase={(imported) => {
              setDb(imported);
              showToast('Backup geladen');
            }}
            onResetCleanDatabase={() => {
              setDb(createCleanDatabase(db.vehicle));
              showToast('Beispieldaten geleert');
            }}
            onRestoreDemoDatabase={() => {
              setDb(createDemoDatabase());
              showToast('Beispieldaten geladen');
            }}
          />
        )}
      </main>

      {/* Clean 4-Tab Bottom Navigation (Hidden during pure AMOLED driving mode) */}
      {!live.isRecording && (
        <nav className="bottom-nav" aria-label="Navigation">
          <div className="bottom-nav-inner">
            <button
              id="nav-cockpit"
              type="button"
              className={`nav-tab ${activeTab === 'cockpit' ? 'active' : ''}`}
              onClick={() => setActiveTab('cockpit')}
            >
              <Gauge size={20} />
              <span>Fahren</span>
            </button>
            <button
              id="nav-fuel"
              type="button"
              className={`nav-tab ${activeTab === 'fuel' ? 'active' : ''}`}
              onClick={() => setActiveTab('fuel')}
            >
              <Fuel size={20} />
              <span>50L Tank</span>
            </button>
            <button
              id="nav-trips"
              type="button"
              className={`nav-tab ${activeTab === 'trips' ? 'active' : ''}`}
              onClick={() => setActiveTab('trips')}
            >
              <Route size={20} />
              <span>Fahrten</span>
            </button>
            <button
              id="nav-vehicle"
              type="button"
              className={`nav-tab ${activeTab === 'vehicle' ? 'active' : ''}`}
              onClick={() => setActiveTab('vehicle')}
            >
              <Car size={20} />
              <span>Fabia</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}

export default App;
