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
    return parsed;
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

export interface FuelAnalytics {
  realConsumptionL100: number;
  avgPricePerLiter: number;
  avgBoardComputerDiff: number | null;
  kmSinceLastFullTank: number;
  estimatedRemainingLiters: number;
  estimatedRemainingRangeKm: number;
  fullTankPotentialKm: number;
  isReserveWarning: boolean;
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
            costPer100Km: Number(((realL100 * entry.pricePerLiterEur)).toFixed(2)),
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

  // Remaining liters in 50L tank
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

  const litersConsumedSinceFull = (kmSinceLastFullTank * realConsumptionL100) / 100;
  const estimatedRemainingLiters = Number(
    Math.max(
      0,
      Math.min(
        vehicle.tankCapacityLiters,
        vehicle.tankCapacityLiters - litersConsumedSinceFull + partialLitersAddedSinceFull
      )
    ).toFixed(1)
  );

  const estimatedRemainingRangeKm = Math.round(
    (estimatedRemainingLiters / Math.max(3.5, realConsumptionL100)) * 100
  );
  const fullTankPotentialKm = Math.round(
    (vehicle.tankCapacityLiters / Math.max(3.5, realConsumptionL100)) * 100
  );

  return {
    realConsumptionL100,
    avgPricePerLiter,
    avgBoardComputerDiff,
    kmSinceLastFullTank: Number(kmSinceLastFullTank.toFixed(1)),
    estimatedRemainingLiters,
    estimatedRemainingRangeKm,
    fullTankPotentialKm,
    isReserveWarning: estimatedRemainingLiters <= vehicle.reserveLiters,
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

  // Speed variance smoothness
  let varianceSum = 0;
  for (let i = 1; i < points.length; i++) {
    varianceSum += Math.abs(points[i].speedKmh - points[i - 1].speedKmh);
  }
  const avgDelta = points.length > 1 ? varianceSum / points.length : 0;
  const smoothness = Math.max(52, Math.min(99, Math.round(98 - avgDelta * 1.15)));

  let ecoAndPauses = 95;
  if (distanceKm < 5) ecoAndPauses -= 16; // Kaltstart-Kurzstrecke
  if (speedingEvents > 0) ecoAndPauses -= Math.min(18, speedingEvents * 6);
  if (durationMin > 130) ecoAndPauses -= 8; // Pause empfohlen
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
  if (speedKmh < 2) return 0; // Start-Stopp / Stillstand
  if (gLong < -0.08 && speedKmh > 18) return 0.0; // Schubabschaltung im Fabia TSI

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

export function formatDeNumber(val: number, decimals = 1): string {
  return val.toLocaleString('de-DE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
