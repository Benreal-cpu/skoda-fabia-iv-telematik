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
  computeFuelAnalytics,
  estimateInstantConsumptionL100,
  formatDeNumber,
  haversineKm,
  loadDatabase,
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

export function App() {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('tab') === 'fuel' ? 'fuel' : 'cockpit';
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Crash-Watch modal state
  const [crashModalOpen, setCrashModalOpen] = useState(false);
  const [crashCountdown, setCrashCountdown] = useState(15);
  const [crashCoords, setCrashCoords] = useState({ lat: 50.1109, lng: 8.6821, alt: 114 });

  // Live Cockpit Telemetry state
  const [live, setLive] = useState<LiveTelemetryState>({
    isRecording: false,
    sourceMode: 'simulation',
    autoStartedByRoutine: false,
    wakeLockActive: false,
    gpsStatusText: 'Bereit · S24 Ultra Offline-Telematik',
    speedKmh: 0,
    altitudeM: 114,
    gradePercent: 0,
    gLong: 0,
    gLat: 0,
    peakBrakeG: 0,
    peakAccelG: 0,
    peakCornerG: 0,
    elapsedSec: 0,
    idleSec: 0,
    distanceKm: 0,
    instantL100: 0,
    avgL100: 5.2,
    tripFuelLiters: 0,
    tripFuelCostEur: 0,
    tripFullCostEur: 0,
    warmupProgressPct: 0,
    autoStopCountdownSec: null,
    category: 'Arbeitsweg',
    markerCount: 0,
  });

  // Mutable refs for active trip trajectory & sensors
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

  useEffect(() => {
    liveSnapshotRef.current = live;
  }, [live]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  // Persist DB changes automatically offline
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

  // Screen Wake Lock helper for Galaxy S24 Ultra car holder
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

  const startTrip = useCallback(
    (explicitMode?: SensorSourceMode, fromAutostart = false) => {
      const targetMode = explicitMode ?? liveSnapshotRef.current.sourceMode;
      recordingGuardRef.current = true;
      pointsRef.current = [
        {
          lat: currentCoordsRef.current.lat,
          lng: currentCoordsRef.current.lng,
          alt: currentCoordsRef.current.alt,
          speedKmh: 0,
          gLong: 0,
          gLat: 0,
          timestampOffsetSec: 0,
        },
      ];
      eventsRef.current = [];
      standstillSecRef.current = 0;
      simProfileRef.current = 'cruise';
      void acquireWakeLock();

      setLive((prev) => ({
        ...prev,
        isRecording: true,
        sourceMode: targetMode,
        autoStartedByRoutine: fromAutostart,
        gpsStatusText:
          targetMode === 'gps'
            ? 'S24 Ultra GPS & G-Sensor aktiv'
            : 'Simulator-Aufzeichnung läuft',
        speedKmh: 0,
        gLong: 0,
        gLat: 0,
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
        warmupProgressPct: 8,
        autoStopCountdownSec: null,
        markerCount: 0,
      }));

      showToast(
        fromAutostart
          ? 'Android-Auto-Start erkannt: Fahrtaufzeichnung gestartet!'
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
    if (geoWatchIdRef.current !== null) {
      navigator.geolocation?.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }

    const distKm = Math.max(0.2, Number(snap.distanceKm.toFixed(2)));
    const durMin = Math.max(1, Number((snap.elapsedSec / 60).toFixed(1)));
    const pts = [...pointsRef.current];
    const evs = [...eventsRef.current];
    const maxSpd = Math.round(
      Math.max(snap.speedKmh, ...pts.map((p) => p.speedKmh), 25)
    );
    const avgSpd = Number(((distKm / Math.max(0.02, snap.elapsedSec / 3600))).toFixed(1));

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
          ? 'Startpunkt · Simulator-Route'
          : 'GPS-Startpunkt (Offline)',
      endLabel:
        snap.sourceMode === 'simulation'
          ? 'Ziel · Parkposition'
          : `GPS-Ziel (${currentCoordsRef.current.lat.toFixed(4)}, ${currentCoordsRef.current.lng.toFixed(4)})`,
      category: snap.category,
      distanceKm: distKm,
      durationMin: durMin,
      idleMin: Number((snap.idleSec / 60).toFixed(1)),
      avgSpeedKmh: Math.min(180, avgSpd),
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
        ? 'Automatisch per Android-Auto-Routine aufgezeichnet'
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
            ? 'Automatisch gespeicherte Parkposition (Fahrtende)'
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
      speedKmh: 0,
      gLong: 0,
      gLat: 0,
      instantL100: 0,
      autoStopCountdownSec: null,
      gpsStatusText: 'Fahrt gespeichert · Bereit',
    }));

    showToast(
      `Fahrt gespeichert (${formatDeNumber(distKm, 1)} km · Score ${score.overall}/100) + Parkplatz gemerkt!`
    );
  }, [
    db.vehicle.nonFuelCostPerKmEur,
    fuelAnalytics.avgPricePerLiter,
    releaseWakeLock,
    showToast,
  ]);

  // Check URL query parameter (?autostart=1) or APK Auto-Start setting for Samsung Modes & Routines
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

  // Real GPS + DeviceMotion Sensors when recording in 'gps' mode
  useEffect(() => {
    if (!live.isRecording || live.sourceMode !== 'gps') return;

    let lastLat: number | null = null;
    let lastLng: number | null = null;
    let lastAlt: number | null = null;

    if ('geolocation' in navigator) {
      geoWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const alt = pos.coords.altitude ?? currentCoordsRef.current.alt;
          const rawSpeedMs = pos.coords.speed;

          let deltaKm = 0;
          let grade = 0;
          if (lastLat !== null && lastLng !== null) {
            deltaKm = haversineKm(lastLat, lastLng, lat, lng);
            if (deltaKm > 0.008 && lastAlt !== null) {
              grade = ((alt - lastAlt) / (deltaKm * 1000)) * 100;
              grade = Math.max(-18, Math.min(18, grade));
            }
          }
          lastLat = lat;
          lastLng = lng;
          lastAlt = alt;
          currentCoordsRef.current = { lat, lng, alt };

          const speedKmh =
            rawSpeedMs !== null && rawSpeedMs >= 0
              ? rawSpeedMs * 3.6
              : Math.min(180, deltaKm * 3600);

          setLive((prev) => ({
            ...prev,
            gpsStatusText: `GPS Fix (±${Math.round(pos.coords.accuracy)} m)`,
            speedKmh,
            altitudeM: alt,
            gradePercent: grade,
            distanceKm: prev.distanceKm + (deltaKm < 1.5 ? deltaKm : 0),
          }));
        },
        () => {
          setLive((prev) => ({
            ...prev,
            gpsStatusText: 'GPS-Berechtigung fehlt oder kein Signal – wechsle bei Bedarf zum Simulator',
          }));
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 8000 }
      );
    }

    const handleMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.acceleration;
      if (!acc || acc.x === null || acc.y === null) return;
      const gLat = Number((acc.x / 9.81).toFixed(2));
      const gLong = Number((acc.y / 9.81).toFixed(2));
      const totalG = Math.hypot(gLat, gLong, (acc.z ?? 0) / 9.81);

      if (totalG >= db.vehicle.crashThresholdG) {
        setCrashCoords({ ...currentCoordsRef.current });
        setCrashCountdown(15);
        setCrashModalOpen(true);
      }

      setLive((prev) => ({
        ...prev,
        gLat: Math.max(-1.2, Math.min(1.2, gLat)),
        gLong: Math.max(-1.2, Math.min(1.2, gLong)),
        peakBrakeG: gLong < 0 ? Math.max(prev.peakBrakeG, Math.abs(gLong)) : prev.peakBrakeG,
        peakAccelG: gLong > 0 ? Math.max(prev.peakAccelG, gLong) : prev.peakAccelG,
        peakCornerG: Math.max(prev.peakCornerG, Math.abs(gLat)),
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
  }, [db.vehicle.crashThresholdG, live.isRecording, live.sourceMode]);

  // 1-Second Telemetry Loop (Timers, Simulator Physics, Fuel Integration, Auto-Stop)
  useEffect(() => {
    if (!live.isRecording) return;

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
          let targetSpeed = 84 + Math.sin(nextElapsed * 0.22) * 7;
          if (profile === 'autobahn') targetSpeed = 142 + Math.sin(nextElapsed * 0.18) * 5;
          else if (profile === 'brake') targetSpeed = Math.max(18, prev.speedKmh - 26);
          else if (profile === 'corner') targetSpeed = 62;
          else if (profile === 'stopped') targetSpeed = 0;

          const deltaSpeed =
            profile === 'brake'
              ? -18.5
              : profile === 'stopped'
                ? -Math.min(prev.speedKmh, 16)
                : (targetSpeed - prev.speedKmh) * 0.34;

          speedKmh = Math.max(0, prev.speedKmh + deltaSpeed);
          gLong = Number(Math.max(-0.58, Math.min(0.42, deltaSpeed / 35.3)).toFixed(2));
          if (profile === 'brake' && speedKmh <= 24) {
            simProfileRef.current = 'cruise';
          }

          gLat =
            profile === 'corner'
              ? Number((0.44 * Math.sin(nextElapsed * 0.9)).toFixed(2))
              : Number((0.11 * Math.sin(nextElapsed * 0.35)).toFixed(2));

          grade = Number((Math.sin(nextElapsed * 0.08) * 3.2).toFixed(1));
          const stepKm = speedKmh / 3600;
          distKm = prev.distanceKm + stepKm;
          alt = prev.altitudeM + (stepKm * 1000 * grade) / 100;

          // Advance simulated GPS coordinates smoothly
          const heading = nextElapsed * 0.035;
          const nextLat = currentCoordsRef.current.lat + Math.cos(heading) * stepKm * 0.0088;
          const nextLng = currentCoordsRef.current.lng + Math.sin(heading) * stepKm * 0.013;
          currentCoordsRef.current = { lat: nextLat, lng: nextLng, alt };
        }

        // Record route point every 2 seconds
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

        // Detect dynamic G-force events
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
        const stepFuelLiters =
          speedKmh < 2 ? 0.00014 : (stepKm * instantL100) / 100;
        const tripFuelLiters = prev.tripFuelLiters + stepFuelLiters;
        const avgL100 =
          distKm > 0.08
            ? Math.min(14.5, Math.max(3.6, (tripFuelLiters / distKm) * 100))
            : db.vehicle.baselineConsumptionL100;

        const tripFuelCostEur = tripFuelLiters * fuelAnalytics.avgPricePerLiter;
        const tripFullCostEur =
          tripFuelCostEur + distKm * db.vehicle.nonFuelCostPerKmEur;

        // Standstill Auto-Stop detection
        const isStopped = speedKmh < 2;
        const nextIdle = isStopped ? prev.idleSec + 1 : prev.idleSec;
        const autoStopLimit =
          prev.sourceMode === 'simulation' ? 10 : db.vehicle.autoStopSeconds;

        let autoStopCountdownSec: number | null = null;
        if (isStopped && (distKm > 0.03 || nextElapsed >= 8)) {
          standstillSecRef.current += 1;
          if (standstillSecRef.current >= 2) {
            autoStopCountdownSec = Math.max(
              0,
              autoStopLimit - standstillSecRef.current
            );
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
    if (!crashModalOpen || crashCountdown <= 0) return;
    const id = window.setTimeout(() => setCrashCountdown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [crashCountdown, crashModalOpen]);

  // Handlers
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
        { timeout: 3500 }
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
      },
      fuelEntries: [...old.fuelEntries, newEntry],
    }));
    showToast(`50L-Tankbuch aktualisiert (${formatDeNumber(entry.liters, 1)} L)`);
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
          <CheckCircle2 size={16} color="var(--emerald-bright)" />
          <span>{toastMsg}</span>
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
                gap: '12px',
                marginBottom: '12px',
              }}
            >
              <div>
                <span className="eyebrow" style={{ color: '#fda4af' }}>
                  CRASH-WATCH AUFPRALL-ERKENNUNG (&ge; {db.vehicle.crashThresholdG} g)
                </span>
                <h2 style={{ margin: '2px 0 0', fontSize: '1.35rem', fontWeight: 800 }}>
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
                <XCircle size={16} />
                Fehlalarm beenden
              </button>
            </div>

            <div className="metrics-row" style={{ marginBottom: '14px' }}>
              <div className="metric-box">
                <span className="eyebrow">GPS-Unfallort (Offline)</span>
                <div className="mono" style={{ fontSize: '1rem', fontWeight: 750 }}>
                  {crashCoords.lat.toFixed(5)},{' '}
                  {crashCoords.lng.toFixed(5)}
                </div>
                <span className="metric-sub">
                  Höhe: {Math.round(crashCoords.alt)} m ü. NN
                </span>
              </div>

              <div className="metric-box">
                <span className="eyebrow">Fahrzeug-Identifikation</span>
                <div style={{ fontSize: '0.92rem', fontWeight: 720 }}>
                  {db.vehicle.modelName} ({db.vehicle.buildYear})
                </div>
                <span className="metric-sub">
                  {db.vehicle.licensePlate || 'Kein Kennz.'} · 50L Benzintank
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <a
                href="tel:112"
                className="btn btn-danger"
                style={{ flex: 1, textDecoration: 'none' }}
              >
                <PhoneCall size={18} />
                112 Euronotruf wählen
              </a>
              <a
                href={`tel:${db.vehicle.emergencyContactPhone}`}
                className="btn"
                style={{ flex: 1, textDecoration: 'none' }}
              >
                <PhoneCall size={17} />
                ICE-Kontakt anrufen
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
            <Gauge size={20} />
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
            <WifiOff size={13} />
            Offline
          </span>
        </div>
      </header>

      {/* Active View */}
      <main className="main-content">
        {activeTab === 'cockpit' && (
          <CockpitView
            live={live}
            vehicle={db.vehicle}
            fuelAnalytics={fuelAnalytics}
            onStartTrip={(m) => startTrip(m, false)}
            onStopTrip={stopAndSaveTrip}
            onSwitchSourceMode={(mode) => {
              setLive((prev) => ({
                ...prev,
                sourceMode: mode,
                gpsStatusText:
                  mode === 'gps'
                    ? 'S24 Ultra GPS & G-Sensor bereit'
                    : 'Fahrt-Simulator bereit',
              }));
            }}
            onSetCategory={(category) => setLive((prev) => ({ ...prev, category }))}
            onTriggerSimManeuver={(profile) => {
              simProfileRef.current = profile;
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

      {/* Thumb-Friendly S24 Ultra Bottom Navigation */}
      <nav className="bottom-nav" aria-label="Hauptnavigation">
        <div className="bottom-nav-inner">
          <button
            id="nav-cockpit"
            type="button"
            className={`nav-tab ${activeTab === 'cockpit' ? 'active' : ''}`}
            onClick={() => setActiveTab('cockpit')}
          >
            <Gauge size={20} />
            <span>Cockpit</span>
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
          <button
            id="nav-safety"
            type="button"
            className={`nav-tab ${activeTab === 'safety' ? 'active' : ''}`}
            onClick={() => setActiveTab('safety')}
          >
            <ShieldCheck size={20} />
            <span>S24 & Notfall</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

export default App;
