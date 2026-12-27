import type {
  AppDatabase,
  FuelEntry,
  RoutePoint,
  ScoreBreakdown,
  TelemetryEvent,
  TripRecord,
  VehicleProfile,
} from '../types';
import { createDemoDatabase } from '../data/initialData';

const STORAGE_KEY = 'skoda_fabia_iv_50l_telematik_v1';

export function loadDatabase(): AppDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDemoDatabase();
    const parsed = JSON.parse(raw) as AppDatabase;
    if (!parsed || !parsed.vehicle || !Array.isArray(parsed.trips)) {
      return createDemoDatabase();
    }
    const demo = createDemoDatabase();
    return {
      ...demo,
      ...parsed,
      vehicle: {
        ...demo.vehicle,
        ...parsed.vehicle,
      },
      bestSprints: parsed.bestSprints ?? {
        zeroTo100Sec: null,
        sixtyTo100Sec: null,
        eightyTo120Sec: null,
      },
    };
  } catch {
    return createDemoDatabase();
  }
}

export function saveDatabase(db: AppDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Lokaler Speicher voll oder blockiert:', err);
  }
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function formatCompassDirection(deg: number | null): string {
  if (deg === null || Number.isNaN(deg)) return '—';
  const dirs = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return `${dirs[idx]} · ${Math.round(deg)}°`;
}

export interface FuelAnalytics {
  realConsumptionL100: number;
  avgPricePerLiter: number;
  avgBoardComputerDiff: number | null;
  kmSinceLastFullTank: number;
  estimatedRemainingLiters: number;
  estimatedRemainingRangeKm: number;
  fullTankPotentialKm: number;
  litersToFillUp: number;
  estimatedFillUpCostEur: number;
  isReserveWarning: boolean;
  isManualSyncActive: boolean;
  intervals: Array<{
    entryId: string;
    dateIso: string;
    drivenKm: number;
    liters: number;
    realL100: number;
    bcDiff: number | null;
    costPer100Km: number;
  }>;
}

export function computeFuelAnalytics(
  fuelEntries: FuelEntry[],
  trips: TripRecord[],
  vehicle: VehicleProfile
): FuelAnalytics {
  const sorted = [...fuelEntries].sort((a, b) => a.odometerKm - b.odometerKm);
  const intervals: FuelAnalytics['intervals'] = [];

  let lastFullIndex = -1;
  for (let i = 0; i < sorted.length; i++) {
    const entry = sorted[i];
    if (entry.isFullTank) {
      if (lastFullIndex >= 0) {
        const drivenKm = entry.odometerKm - sorted[lastFullIndex].odometerKm;
        let accumulatedLiters = 0;
        for (let k = lastFullIndex + 1; k <= i; k++) {
          accumulatedLiters += sorted[k].liters;
        }
        if (drivenKm > 10 && accumulatedLiters > 0) {
          const realL100 = (accumulatedLiters / drivenKm) * 100;
          const bcDiff =
            typeof entry.boardComputerLPer100Km === 'number'
              ? realL100 - entry.boardComputerLPer100Km
              : null;
          intervals.push({
            entryId: entry.id,
            dateIso: entry.dateIso,
            drivenKm,
            liters: accumulatedLiters,
            realL100: Number(realL100.toFixed(2)),
            bcDiff: bcDiff !== null ? Number(bcDiff.toFixed(2)) : null,
            costPer100Km: Number((realL100 * entry.pricePerLiterEur).toFixed(2)),
          });
        }
      }
      lastFullIndex = i;
    }
  }

  const realConsumptionL100 =
    intervals.length > 0
      ? Number(
          (
            intervals.reduce((sum, item) => sum + item.realL100, 0) /
            intervals.length
          ).toFixed(2)
        )
      : trips.length > 0
        ? Number(
            (
              trips.reduce((s, t) => s + t.estimatedLPer100Km, 0) / trips.length
            ).toFixed(2)
          )
        : vehicle.baselineConsumptionL100;

  const avgPricePerLiter =
    sorted.length > 0
      ? Number(
          (
            sorted.reduce((s, e) => s + e.pricePerLiterEur, 0) / sorted.length
          ).toFixed(3)
        )
      : vehicle.defaultFuelPriceEur;

  const bcItems = intervals.filter((i) => i.bcDiff !== null);
  const avgBoardComputerDiff =
    bcItems.length > 0
      ? Number(
          (
            bcItems.reduce((s, i) => s + (i.bcDiff ?? 0), 0) / bcItems.length
          ).toFixed(2)
        )
      : null;

  let kmSinceLastFullTank = 0;
  let partialLitersAddedSinceFull = 0;
  if (lastFullIndex >= 0) {
    kmSinceLastFullTank = Math.max(
      0,
      vehicle.odometerKm - sorted[lastFullIndex].odometerKm
    );
    for (let k = lastFullIndex + 1; k < sorted.length; k++) {
      partialLitersAddedSinceFull += sorted[k].liters;
    }
  } else {
    kmSinceLastFullTank = trips.reduce((s, t) => s + t.distanceKm, 0);
  }

  // Support direct manual 50L needle sync so the tank gauge matches the real Fabia immediately
  const hasManualSync =
    typeof vehicle.manualTankLiters === 'number' &&
    vehicle.manualTankLiters >= 0 &&
    typeof vehicle.manualTankSyncOdometerKm === 'number';

  let estimatedRemainingLiters: number;
  if (hasManualSync) {
    const kmSinceSync = Math.max(
      0,
      vehicle.odometerKm - (vehicle.manualTankSyncOdometerKm ?? vehicle.odometerKm)
    );
    const burnedSinceSync = (kmSinceSync * realConsumptionL100) / 100;
    estimatedRemainingLiters = Number(
      Math.max(
        0,
        Math.min(
          vehicle.tankCapacityLiters,
          (vehicle.manualTankLiters ?? vehicle.tankCapacityLiters) - burnedSinceSync
        )
      ).toFixed(1)
    );
  } else {
    const litersConsumedSinceFull = (kmSinceLastFullTank * realConsumptionL100) / 100;
    estimatedRemainingLiters = Number(
      Math.max(
        0,
        Math.min(
          vehicle.tankCapacityLiters,
          vehicle.tankCapacityLiters - litersConsumedSinceFull + partialLitersAddedSinceFull
        )
      ).toFixed(1)
    );
  }

  const estimatedRemainingRangeKm = Math.round(
    (estimatedRemainingLiters / Math.max(3.5, realConsumptionL100)) * 100
  );
  const fullTankPotentialKm = Math.round(
    (vehicle.tankCapacityLiters / Math.max(3.5, realConsumptionL100)) * 100
  );
  const litersToFillUp = Number(
    Math.max(0, vehicle.tankCapacityLiters - estimatedRemainingLiters).toFixed(1)
  );
  const estimatedFillUpCostEur = Number(
    (litersToFillUp * vehicle.defaultFuelPriceEur).toFixed(2)
  );

  return {
    realConsumptionL100,
    avgPricePerLiter,
    avgBoardComputerDiff,
    kmSinceLastFullTank: Number(kmSinceLastFullTank.toFixed(1)),
    estimatedRemainingLiters,
    estimatedRemainingRangeKm,
    fullTankPotentialKm,
    litersToFillUp,
    estimatedFillUpCostEur,
    isReserveWarning: estimatedRemainingLiters <= vehicle.reserveLiters,
    isManualSyncActive: hasManualSync,
    intervals: intervals.reverse(),
  };
}

export function calculateTripScore(
  points: RoutePoint[],
  events: TelemetryEvent[],
  distanceKm: number,
  durationMin: number
): ScoreBreakdown {
  const harshBrakes = events.filter((e) => e.type === 'harsh_brake').length;
  const rapidAccels = events.filter((e) => e.type === 'rapid_accel').length;
  const sharpCorners = events.filter((e) => e.type === 'sharp_corner').length;
  const speedingEvents = events.filter((e) => e.type === 'speeding').length;

  const braking = Math.max(45, Math.min(100, 98 - harshBrakes * 11));
  const acceleration = Math.max(48, Math.min(100, 97 - rapidAccels * 9));
  const cornering = Math.max(50, Math.min(100, 97 - sharpCorners * 8));

  let varianceSum = 0;
  for (let i = 1; i < points.length; i++) {
    varianceSum += Math.abs(points[i].speedKmh - points[i - 1].speedKmh);
  }
  const avgDelta = points.length > 1 ? varianceSum / points.length : 0;
  const smoothness = Math.max(52, Math.min(99, Math.round(98 - avgDelta * 1.15)));

  let ecoAndPauses = 95;
  if (distanceKm < 5) ecoAndPauses -= 16;
  if (speedingEvents > 0) ecoAndPauses -= Math.min(18, speedingEvents * 6);
  if (durationMin > 130) ecoAndPauses -= 8;
  ecoAndPauses = Math.max(50, Math.min(99, ecoAndPauses));

  const overall = Math.round(
    braking * 0.25 +
      acceleration * 0.2 +
      cornering * 0.18 +
      smoothness * 0.19 +
      ecoAndPauses * 0.18
  );

  return {
    overall,
    acceleration,
    braking,
    cornering,
    smoothness,
    ecoAndPauses,
  };
}

export function estimateInstantConsumptionL100(
  speedKmh: number,
  gLong: number,
  gradePercent: number,
  isWarm: boolean,
  baselineL100: number
): number {
  if (speedKmh < 2) return 0;
  if (gLong < -0.08 && speedKmh > 18) return 0.0;

  const coldFactor = isWarm ? 1.0 : 1.24;
  let speedFactor = 1.0;
  if (speedKmh < 35) speedFactor = 1.22;
  else if (speedKmh <= 90) speedFactor = 0.88;
  else if (speedKmh <= 120) speedFactor = 1.02;
  else speedFactor = 1.02 + Math.pow((speedKmh - 120) / 32, 1.55) * 0.35;

  const accelPenalty = Math.max(0, gLong) * 11.5;
  const gradePenalty = gradePercent * 0.38;

  const raw = (baselineL100 * speedFactor + accelPenalty + gradePenalty) * coldFactor;
  return Number(Math.max(0, Math.min(19.9, raw)).toFixed(1));
}

export function exportTripsCsv(trips: TripRecord[]): string {
  const header = [
    'Datum',
    'Kategorie',
    'Start',
    'Ziel',
    'Distanz_km',
    'Dauer_min',
    'Durchschnitt_kmh',
    'Max_kmh',
    'Verbrauch_L_100km',
    'Sprit_Liter',
    'Spritkosten_EUR',
    'Vollkosten_EUR',
    'Telematik_Score',
    'Notiz',
  ].join(';');

  const rows = trips.map((t) =>
    [
      new Date(t.dateIso).toLocaleString('de-DE'),
      t.category,
      `"${t.startLabel.replace(/"/g, '""')}"`,
      `"${t.endLabel.replace(/"/g, '""')}"`,
      t.distanceKm.toFixed(2).replace('.', ','),
      t.durationMin.toFixed(1).replace('.', ','),
      t.avgSpeedKmh.toFixed(1).replace('.', ','),
      t.maxSpeedKmh.toFixed(0),
      t.estimatedLPer100Km.toFixed(2).replace('.', ','),
      t.fuelUsedLiters.toFixed(2).replace('.', ','),
      t.fuelCostEur.toFixed(2).replace('.', ','),
      t.fullCostEur.toFixed(2).replace('.', ','),
      t.score.overall,
      `"${t.notes.replace(/"/g, '""')}"`,
    ].join(';')
  );

  return '\uFEFF' + [header, ...rows].join('\n');
}

export async function shareOrDownloadFile(
  filename: string,
  content: string,
  mimeType: string
): Promise<'shared' | 'downloaded' | 'copied'> {
  try {
    const file = new File([content], filename, { type: mimeType });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: filename,
        files: [file],
      });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'shared';
    }
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({
        title: filename,
        text: content,
      });
      return 'shared';
    }
  } catch {
    // Fallback to browser blob download or clipboard
  }

  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return 'downloaded';
  } catch {
    await navigator.clipboard?.writeText(content);
    return 'copied';
  }
}

let sharedAudioCtx: AudioContext | null = null;

export function playCockpitTone(kind: 'start' | 'stop' | 'warn' | 'milestone'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }

    const now = sharedAudioCtx.currentTime;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);

    if (kind === 'warn') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.setValueAtTime(880, now + 0.11);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.start(now);
      osc.stop(now + 0.27);
    } else if (kind === 'start' || kind === 'milestone') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.09);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(440, now + 0.1);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    }
  } catch {
    // Audio optional
  }
}

export function formatDeNumber(val: number, decimals = 1): string {
  return val.toLocaleString('de-DE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
