import type {
  AppDatabase,
  MaintenanceItem,
  TireSet,
  VehicleCatalog,
  VehiclePreset,
  VehicleProfile,
} from '../types';
import bundledCatalog from '../../public/vehicles-db.json';

const CATALOG_CACHE_KEY = 'telematik_vehicle_catalog_cache_v1';

export const ONLINE_CATALOG_URL =
  'https://raw.githubusercontent.com/Benreal-cpu/skoda-fabia-iv-telematik/main/public/vehicles-db.json';

export const BODY_TEMPLATES = [
  { id: 'hatchback', label: 'Kompakt (z. B. Fabia IV)' },
  { id: 'combi', label: 'Kombi (z. B. Octavia)' },
  { id: 'sedan', label: 'Limousine' },
  { id: 'suv', label: 'SUV / Crossover' },
  { id: 'coupe', label: 'Coupé / Sport' },
] as const;

export const PAINT_PRESETS = [
  { name: 'Graphite-Grau', hex: '#4b5563', grad: '#0ea5e9' },
  { name: 'Black-Magic', hex: '#14171d', grad: '#10b981' },
  { name: 'Moon-Weiß', hex: '#e5e7eb', grad: '#60a5fa' },
  { name: 'Race-Blau', hex: '#1d4ed8', grad: '#06b6d4' },
  { name: 'Velvet-Rot', hex: '#b91c1c', grad: '#f59e0b' },
  { name: 'Racing-Grün', hex: '#15803d', grad: '#06b6d4' },
  { name: 'Silber', hex: '#94a3b8', grad: '#38bdf8' },
  { name: 'Phoenix-Orange', hex: '#ea580c', grad: '#ec4899' },
] as const;

export const GRADIENT_PRESETS = [
  { name: 'Aurora', primary: '#0f766e', secondary: '#38bdf8' },
  { name: 'Obsidian', primary: '#1e293b', secondary: '#10b981' },
  { name: 'Sunset', primary: '#be123c', secondary: '#f59e0b' },
  { name: 'Electric', primary: '#1d4ed8', secondary: '#a855f7' },
  { name: 'Titanium', primary: '#64748b', secondary: '#e2e8f0' },
] as const;

export function loadVehicleCatalog(): VehicleCatalog {
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as VehicleCatalog;
      if (parsed && Array.isArray(parsed.vehicles) && parsed.vehicles.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore cache error
  }
  return bundledCatalog as VehicleCatalog;
}

export async function refreshVehicleCatalogOnline(): Promise<{
  ok: boolean;
  catalog: VehicleCatalog;
  message: string;
}> {
  try {
    const res = await fetch(`${ONLINE_CATALOG_URL}?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = (await res.json()) as VehicleCatalog;
    if (!parsed || !Array.isArray(parsed.vehicles) || parsed.vehicles.length === 0) {
      throw new Error('Ungültiges Tabellenformat');
    }
    localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(parsed));
    return {
      ok: true,
      catalog: parsed,
      message: `${parsed.vehicles.length} Fahrzeugmodelle aktualisiert (Stand ${parsed.updatedAt}).`,
    };
  } catch {
    return {
      ok: false,
      catalog: loadVehicleCatalog(),
      message: 'Offline oder nicht erreichbar – lokaler Katalog wird weiter genutzt.',
    };
  }
}

export function buildMaintenanceFromVehicle(
  odometerKm: number,
  buildYear: number,
  oilSpec: string,
  oilIntervalKm = 30000,
  oilIntervalMonths = 24
): MaintenanceItem[] {
  const now = new Date();
  const addMonths = (m: number) => {
    const d = new Date(now);
    d.setMonth(d.getMonth() + m);
    return d.toISOString().slice(0, 10);
  };
  const nextHuYear = Math.max(now.getFullYear(), buildYear + 3);
  const huDueDate = `${nextHuYear}-06-30`;

  return [
    {
      id: 'maint-hu',
      title: 'HU / TÜV & Bremsflüssigkeit',
      category: 'HU/TÜV',
      specNote: `Baujahr ${buildYear} · regelmäßig prüfen`,
      dueOdometerKm: odometerKm + 30000,
      dueDateIso: huDueDate,
      lastDoneOdometerKm: odometerKm,
      lastDoneDateIso: now.toISOString().slice(0, 10),
      intervalKm: 30000,
      intervalMonths: 24,
    },
    {
      id: 'maint-oil',
      title: 'Motoröl-Service',
      category: 'Motoröl',
      specNote: oilSpec,
      dueOdometerKm: odometerKm + oilIntervalKm,
      dueDateIso: addMonths(oilIntervalMonths),
      lastDoneOdometerKm: odometerKm,
      lastDoneDateIso: now.toISOString().slice(0, 10),
      intervalKm: oilIntervalKm,
      intervalMonths: oilIntervalMonths,
    },
    {
      id: 'maint-insp',
      title: 'Inspektion & Innenraumfilter',
      category: 'Inspektion',
      specNote: 'Filter, Bremsen & Flüssigkeiten',
      dueOdometerKm: odometerKm + 30000,
      dueDateIso: addMonths(24),
      lastDoneOdometerKm: odometerKm,
      lastDoneDateIso: now.toISOString().slice(0, 10),
      intervalKm: 30000,
      intervalMonths: 24,
    },
  ];
}

export function buildTiresFromPreset(
  preset: Partial<VehiclePreset>,
  odometerKm: number
): TireSet[] {
  const dim = preset.tireDimension || '195/55 R16';
  const fNorm = preset.targetFrontBarNormal ?? 2.3;
  const rNorm = preset.targetRearBarNormal ?? 2.1;
  const fLoad = preset.targetFrontBarLoaded ?? 2.5;
  const rLoad = preset.targetRearBarLoaded ?? 2.8;

  return [
    {
      id: 'tire-winter',
      season: 'Winter',
      brandModel: 'Winterreifen',
      dimension: dim,
      isMounted: true,
      mountedSinceOdometerKm: odometerKm,
      accumulatedKm: 0,
      targetFrontBarNormal: fNorm,
      targetRearBarNormal: rNorm,
      targetFrontBarLoaded: fLoad,
      targetRearBarLoaded: rLoad,
      wheels: {
        vl: { treadMm: 7.0, pressureBar: fNorm },
        vr: { treadMm: 7.0, pressureBar: fNorm },
        hl: { treadMm: 7.0, pressureBar: rNorm },
        hr: { treadMm: 7.0, pressureBar: rNorm },
      },
    },
    {
      id: 'tire-summer',
      season: 'Sommer',
      brandModel: 'Sommerreifen',
      dimension: dim,
      isMounted: false,
      mountedSinceOdometerKm: odometerKm,
      accumulatedKm: 0,
      targetFrontBarNormal: fNorm,
      targetRearBarNormal: rNorm,
      targetFrontBarLoaded: fLoad,
      targetRearBarLoaded: rLoad,
      wheels: {
        vl: { treadMm: 7.0, pressureBar: fNorm },
        vr: { treadMm: 7.0, pressureBar: fNorm },
        hl: { treadMm: 7.0, pressureBar: rNorm },
        hr: { treadMm: 7.0, pressureBar: rNorm },
      },
    },
  ];
}

export function createEmptyDatabase(): AppDatabase {
  const defaultPreset = (bundledCatalog as VehicleCatalog).vehicles[0];
  const vehicle: VehicleProfile = {
    presetId: defaultPreset.id,
    make: defaultPreset.make,
    modelName: defaultPreset.model,
    generationCode: defaultPreset.generation,
    buildYear: 2023,
    engineVariant: defaultPreset.engine,
    fuelType: defaultPreset.fuelType,
    tankCapacityLiters: defaultPreset.tankCapacityLiters,
    reserveLiters: defaultPreset.reserveLiters,
    odometerKm: 0,
    licensePlate: '',
    vin: '',
    hsnTsn: '',
    bodyTemplate: defaultPreset.bodyTemplate,
    paintColorHex: defaultPreset.defaultColorHex,
    paintGradientHex: '#0ea5e9',
    wheelFinish: 'anthracite',
    dataSourceLabel: 'lokal',
    colorCode: '',
    oilSpec: defaultPreset.oilSpec,
    insurancePolicy: '',
    roadsidePhone: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    nonFuelCostPerKmEur: 0.16,
    defaultFuelPriceEur: 1.72,
    baselineConsumptionL100: defaultPreset.baselineConsumptionL100,
    autoStopSeconds: 180,
    crashThresholdG: 3.5,
    keepScreenOnDuringDrive: true,
    autoStartOnAppLaunch: false,
    autoRecordAbove12Kmh: true,
    autoParkOnTripEnd: true,
    assistEnabled: true,
    assistShowText: true,
    assistSpeakVoice: false,
    morningNotificationEnabled: false,
    manualTankLiters: null,
    manualTankSyncOdometerKm: null,
  };

  return {
    version: 4,
    hasCompletedSetup: false,
    vehicle,
    trips: [],
    trashedTrips: [],
    fuelEntries: [],
    maintenance: buildMaintenanceFromVehicle(
      0,
      2023,
      defaultPreset.oilSpec,
      defaultPreset.oilIntervalKm,
      defaultPreset.oilIntervalMonths
    ),
    tires: buildTiresFromPreset(defaultPreset, 0),
    parking: null,
    placeOverrides: [],
  };
}
