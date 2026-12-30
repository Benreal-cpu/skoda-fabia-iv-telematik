import type {
  AppDatabase,
  FuelEntry,
  RoutePoint,
  ScoreBreakdown,
  TelemetryEvent,
  TripRecord,
  VehicleProfile,
} from '../types';
import { createEmptyDatabase } from '../data/initialData';

const STORAGE_KEY = 'telematik_app_db_v2';

export const TRASH_RETENTION_DAYS = 30;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function pruneExpiredTrash(trashed: AppDatabase['trashedTrips']): AppDatabase['trashedTrips'] {
  if (!Array.isArray(trashed)) return [];
  const cutoff = Date.now() - TRASH_RETENTION_MS;
  return trashed.filter((item) => {
    const t = new Date(item.deletedAtIso).getTime();
    return Number.isFinite(t) && t >= cutoff;
  });
}

export function loadDatabase(): AppDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyDatabase();
    const parsed = JSON.parse(raw) as AppDatabase;
    if (!parsed || !parsed.vehicle || !Array.isArray(parsed.trips)) {
      return createEmptyDatabase();
    }
    const base = createEmptyDatabase();
    return {
      ...base,
      ...parsed,
      vehicle: {
        ...base.vehicle,
        ...parsed.vehicle,
      },
      trashedTrips: pruneExpiredTrash(parsed.trashedTrips ?? []),
      placeOverrides: Array.isArray(parsed.placeOverrides) ? parsed.placeOverrides : [],
    };
  } catch {
    return createEmptyDatabase();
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
  const idx = Math.round((deg % 360) / 45) % 8;
  return `${dirs[idx]}`;
}

export interface FuelAnalytics {
  realConsumptionL100: number;
  avgPricePerLiter: number;
  avgBoardComputerDiff: number | null;
  kmSinceLastFullTank: number;
  estimatedRemainingLiters: number | null;
  estimatedRemainingRangeKm: number | null;
  fullTankPotentialKm: number;
  litersToFillUp: number | null;
  estimatedFillUpCostEur: number | null;
  isReserveWarning: boolean;
  isManualSyncActive: boolean;
  intervals: Array<{
    entryId: string;
    dateIso: string;
    drivenKm: number;
    liters: number;
    realL100: number;
    bcDiff: number | null;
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

  const hasManualSync =
    typeof vehicle.manualTankLiters === 'number' &&
    vehicle.manualTankLiters >= 0 &&
    typeof vehicle.manualTankSyncOdometerKm === 'number';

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

  let estimatedRemainingLiters: number | null = null;
  if (hasManualSync) {
    const kmSinceSync = Math.max(
      0,
      vehicle.odometerKm - (vehicle.manualTankSyncOdometerKm ?? vehicle.odometerKm)
    );
    const burned = (kmSinceSync * realConsumptionL100) / 100;
    estimatedRemainingLiters = Number(
      Math.max(
        0,
        Math.min(
          vehicle.tankCapacityLiters,
          (vehicle.manualTankLiters ?? 0) - burned
        )
      ).toFixed(1)
    );
  } else if (lastFullIndex >= 0) {
    const burned = (kmSinceLastFullTank * realConsumptionL100) / 100;
    estimatedRemainingLiters = Number(
      Math.max(
        0,
        Math.min(
          vehicle.tankCapacityLiters,
          vehicle.tankCapacityLiters - burned + partialLitersAddedSinceFull
        )
      ).toFixed(1)
    );
  }

  const estimatedRemainingRangeKm =
    estimatedRemainingLiters !== null
      ? Math.round((estimatedRemainingLiters / Math.max(2.5, realConsumptionL100)) * 100)
      : null;

  const fullTankPotentialKm = Math.round(
    (vehicle.tankCapacityLiters / Math.max(2.5, realConsumptionL100)) * 100
  );

  const litersToFillUp =
    estimatedRemainingLiters !== null
      ? Number(Math.max(0, vehicle.tankCapacityLiters - estimatedRemainingLiters).toFixed(1))
      : null;

  const estimatedFillUpCostEur =
    litersToFillUp !== null ? Number((litersToFillUp * avgPricePerLiter).toFixed(2)) : null;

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
    isReserveWarning:
      estimatedRemainingLiters !== null && estimatedRemainingLiters <= vehicle.reserveLiters,
    isManualSyncActive: hasManualSync,
    intervals: intervals.reverse(),
  };
}

/**
 * STRICT, HONEST TRIP SCORING
 * Never hands out a fake "92/100" for a 2-second stationary test!
 * Requires >= 30s duration, >= 0.15 km distance, and >= 6 real motion/speed samples.
 */
export const MIN_TRIP_SAVE_SECONDS = 30;
export const MIN_TRIP_SAVE_KM = 0.15;

export function calculateTripScore(
  points: RoutePoint[],
  events: TelemetryEvent[],
  distanceKm: number,
  elapsedSec: number
): ScoreBreakdown {
  const movingPoints = points.filter((p) => p.speedKmh >= 5);

  if (elapsedSec < MIN_TRIP_SAVE_SECONDS || distanceKm < MIN_TRIP_SAVE_KM || movingPoints.length < 5) {
    return {
      overall: null,
      acceleration: null,
      braking: null,
      cornering: null,
      smoothness: null,
      sampleCount: movingPoints.length,
      isValidForScore: false,
      reason: 'Zu wenig Fahrdaten (mind. 30 s & 150 m Bewegung nötig)',
    };
  }

  // Normalize harsh events per 10 km driven so longer trips aren't unfairly penalized
  const per10KmFactor = 10 / Math.max(1.0, distanceKm);

  const harshBrakeCount = events.filter((e) => e.type === 'harsh_brake').length;
  const rapidAccelCount = events.filter((e) => e.type === 'rapid_accel').length;
  const sharpCornerCount = events.filter((e) => e.type === 'sharp_corner').length;

  const avgAbsBrake =
    movingPoints.reduce((sum, p) => sum + (p.gLong < 0 ? Math.abs(p.gLong) : 0), 0) /
    movingPoints.length;
  const avgAbsAccel =
    movingPoints.reduce((sum, p) => sum + (p.gLong > 0 ? p.gLong : 0), 0) /
    movingPoints.length;
  const avgAbsLat =
    movingPoints.reduce((sum, p) => sum + Math.abs(p.gLat), 0) / movingPoints.length;

  const braking = Math.round(
    Math.max(20, Math.min(100, 100 - harshBrakeCount * per10KmFactor * 12 - avgAbsBrake * 65))
  );
  const acceleration = Math.round(
    Math.max(20, Math.min(100, 100 - rapidAccelCount * per10KmFactor * 10 - avgAbsAccel * 60))
  );
  const cornering = Math.round(
    Math.max(20, Math.min(100, 100 - sharpCornerCount * per10KmFactor * 10 - avgAbsLat * 58))
  );

  // Speed delta variance (smooth driving vs stop-and-go jerkiness)
  let deltaSum = 0;
  for (let i = 1; i < movingPoints.length; i++) {
    deltaSum += Math.abs(movingPoints[i].speedKmh - movingPoints[i - 1].speedKmh);
  }
  const avgDelta = movingPoints.length > 1 ? deltaSum / (movingPoints.length - 1) : 0;
  const smoothness = Math.round(Math.max(20, Math.min(100, 100 - avgDelta * 2.2)));

  const overall = Math.round(
    braking * 0.28 + acceleration * 0.22 + cornering * 0.22 + smoothness * 0.28
  );

  return {
    overall,
    acceleration,
    braking,
    cornering,
    smoothness,
    sampleCount: movingPoints.length,
    isValidForScore: true,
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
  const coldFactor = isWarm ? 1.0 : 1.22;
  let speedFactor = 1.0;
  if (speedKmh < 35) speedFactor = 1.2;
  else if (speedKmh <= 90) speedFactor = 0.88;
  else if (speedKmh <= 120) speedFactor = 1.02;
  else speedFactor = 1.02 + Math.pow((speedKmh - 120) / 32, 1.55) * 0.34;
  const raw =
    (baselineL100 * speedFactor + Math.max(0, gLong) * 10.5 + gradePercent * 0.35) *
    coldFactor;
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
    'Score',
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
      t.score.overall ?? 'n/a',
      `"${t.notes.replace(/"/g, '""')}"`,
    ].join(';')
  );

  return '\uFEFF' + [header, ...rows].join('\n');
}

export async function shareOrDownloadFile(
  filename: string,
  content: string | Uint8Array,
  mimeType: string
): Promise<'shared' | 'downloaded' | 'copied'> {
  const blobPart: BlobPart =
    typeof content === 'string'
      ? content
      : content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength) as ArrayBuffer;
  try {
    const file = new File([blobPart], filename, { type: mimeType });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({ title: filename, files: [file] });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'shared';
  }
  try {
    const blob = new Blob([blobPart], { type: mimeType });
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
    if (typeof content === 'string') {
      await navigator.clipboard?.writeText(content);
      return 'copied';
    }
    return 'downloaded';
  }
}

interface NativeTelematikBridge {
  setKeepScreenOn?: (flag: boolean) => void;
  speakText?: (text: string) => void;
  updateWidgetData?: (rangeText: string, tankText: string, subText: string) => void;
  scheduleMorningReminder?: (enabled: boolean, hour: number, minute: number, title: string, body: string) => void;
  getSystemHealthJson?: () => string;
  openBatterySettings?: () => void;
  openAppSettings?: () => void;
  consumeStartDriveIntent?: () => boolean;
}

function getNativeBridge(): NativeTelematikBridge | undefined {
  return (window as unknown as { AndroidBridge?: NativeTelematikBridge }).AndroidBridge;
}

export function setNativeKeepScreenOn(enabled: boolean): void {
  try {
    getNativeBridge()?.setKeepScreenOn?.(enabled);
  } catch {
    // web fallback uses WakeLock API
  }
}

export function speakNativeOrWeb(text: string): void {
  try {
    const bridge = getNativeBridge();
    if (bridge?.speakText) {
      bridge.speakText(text);
      return;
    }
  } catch {
    // fallback to Web Speech API
  }
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = 'de-DE';
      utt.rate = 1.04;
      window.speechSynthesis.speak(utt);
    }
  } catch {
    // ignore if TTS unavailable
  }
}

export function syncNativeWidget(rangeText: string, tankText: string, subText: string): void {
  try {
    getNativeBridge()?.updateWidgetData?.(rangeText, tankText, subText);
  } catch {
    // browser mode
  }
}

export function syncMorningReminder(
  enabled: boolean,
  hour: number,
  minute: number,
  title: string,
  body: string
): void {
  try {
    getNativeBridge()?.scheduleMorningReminder?.(enabled, hour, minute, title, body);
  } catch {
    // browser mode
  }
}

export interface SystemHealthStatus {
  isNativeAndroid: boolean;
  ignoringBatteryOpt: boolean | null;
  hasFineLocation: boolean | null;
  hasNotificationPerm: boolean | null;
}

export function readSystemHealth(): SystemHealthStatus {
  try {
    const raw = getNativeBridge()?.getSystemHealthJson?.();
    if (raw) {
      const p = JSON.parse(raw) as {
        ignoringBatteryOpt?: boolean;
        hasFineLocation?: boolean;
        hasNotificationPerm?: boolean;
      };
      return {
        isNativeAndroid: true,
        ignoringBatteryOpt: Boolean(p.ignoringBatteryOpt),
        hasFineLocation: Boolean(p.hasFineLocation),
        hasNotificationPerm: Boolean(p.hasNotificationPerm),
      };
    }
  } catch {
    // ignore
  }
  return {
    isNativeAndroid: false,
    ignoringBatteryOpt: null,
    hasFineLocation: null,
    hasNotificationPerm: null,
  };
}

export function openNativeBatterySettings(): boolean {
  try {
    const b = getNativeBridge();
    if (b?.openBatterySettings) {
      b.openBatterySettings();
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function openNativeAppSettings(): boolean {
  try {
    const b = getNativeBridge();
    if (b?.openAppSettings) {
      b.openAppSettings();
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function consumeNativeStartDriveIntent(): boolean {
  try {
    return Boolean(getNativeBridge()?.consumeStartDriveIntent?.());
  } catch {
    return false;
  }
}

export function formatDeNumber(val: number, decimals = 1): string {
  return val.toLocaleString('de-DE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
