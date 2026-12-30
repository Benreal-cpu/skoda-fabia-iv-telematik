export type TabId = 'cockpit' | 'fuel' | 'trips' | 'vehicle';

export type TripCategory = 'Privat' | 'Arbeitsweg' | 'Dienstlich' | 'Urlaub';

export type FuelGrade = 'Super E10' | 'Super E5' | 'Super Plus 98' | 'Diesel' | 'Elektro';

export type CarBodyTemplate = 'hatchback' | 'combi' | 'sedan' | 'suv' | 'coupe';

export type WheelFinish = 'silver' | 'anthracite' | 'black';

export type EventType =
  | 'harsh_brake'
  | 'rapid_accel'
  | 'sharp_corner'
  | 'manual_marker';

export interface RoutePoint {
  lat: number;
  lng: number;
  alt: number;
  speedKmh: number;
  gLong: number;
  gLat: number;
  timestampOffsetSec: number;
}

export interface TelemetryEvent {
  id: string;
  type: EventType;
  label: string;
  gForce: number;
  speedKmh: number;
  lat: number;
  lng: number;
  timeOffsetSec: number;
}

export interface ScoreBreakdown {
  overall: number | null; // null when insufficient driving data
  acceleration: number | null;
  braking: number | null;
  cornering: number | null;
  smoothness: number | null;
  sampleCount: number;
  isValidForScore: boolean;
  reason?: string;
}

export interface TripRecord {
  id: string;
  dateIso: string;
  startLabel: string;
  endLabel: string;
  category: TripCategory;
  distanceKm: number;
  durationMin: number;
  idleMin: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  elevationGainM: number;
  estimatedLPer100Km: number;
  fuelUsedLiters: number;
  fuelCostEur: number;
  fullCostEur: number;
  maxBrakeG: number;
  maxAccelG: number;
  maxCornerG: number;
  warmupCompleted: boolean;
  score: ScoreBreakdown;
  notes: string;
  points: RoutePoint[];
  events: TelemetryEvent[];
}

export interface FuelEntry {
  id: string;
  dateIso: string;
  odometerKm: number;
  liters: number;
  pricePerLiterEur: number;
  totalCostEur: number;
  grade: FuelGrade;
  isFullTank: boolean;
  boardComputerLPer100Km?: number;
  stationName: string;
  notes: string;
}

export interface MaintenanceItem {
  id: string;
  title: string;
  category: 'HU/TÜV' | 'Motoröl' | 'Inspektion' | 'Bremsen' | 'Filter/Zündkerzen';
  specNote: string;
  dueOdometerKm: number;
  dueDateIso: string;
  lastDoneOdometerKm: number;
  lastDoneDateIso: string;
  intervalKm: number;
  intervalMonths: number;
}

export interface WheelSpec {
  treadMm: number;
  pressureBar: number;
}

export interface TireSet {
  id: string;
  season: 'Sommer' | 'Winter' | 'Ganzjahr';
  brandModel: string;
  dimension: string;
  isMounted: boolean;
  mountedSinceOdometerKm: number;
  accumulatedKm: number;
  targetFrontBarNormal: number;
  targetRearBarNormal: number;
  targetFrontBarLoaded: number;
  targetRearBarLoaded: number;
  wheels: {
    vl: WheelSpec;
    vr: WheelSpec;
    hl: WheelSpec;
    hr: WheelSpec;
  };
}

export interface ParkingSpot {
  savedAtIso: string;
  lat: number;
  lng: number;
  addressHint: string;
  levelOrSpotNote: string;
  ticketExpiresAtIso: string | null;
  photoDataUrl: string | null;
}

export interface VehiclePreset {
  id: string;
  make: string;
  model: string;
  generation: string;
  years: string;
  engine: string;
  fuelType: FuelGrade;
  tankCapacityLiters: number;
  reserveLiters: number;
  baselineConsumptionL100: number;
  oilSpec: string;
  tireDimension: string;
  targetFrontBarNormal: number;
  targetRearBarNormal: number;
  targetFrontBarLoaded: number;
  targetRearBarLoaded: number;
  oilIntervalKm: number;
  oilIntervalMonths: number;
  bodyTemplate: CarBodyTemplate;
  defaultColorHex: string;
}

export interface VehicleCatalog {
  version: string;
  updatedAt: string;
  vehicles: VehiclePreset[];
}

export interface VehicleProfile {
  presetId: string | null;
  make: string;
  modelName: string;
  generationCode: string;
  buildYear: number;
  engineVariant: string;
  fuelType: FuelGrade;
  tankCapacityLiters: number;
  reserveLiters: number;
  odometerKm: number;
  licensePlate: string;
  vin: string;
  hsnTsn: string;
  bodyTemplate: CarBodyTemplate;
  paintColorHex: string;
  wheelFinish: WheelFinish;
  colorCode: string;
  oilSpec: string;
  insurancePolicy: string;
  roadsidePhone: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  nonFuelCostPerKmEur: number;
  defaultFuelPriceEur: number;
  baselineConsumptionL100: number;
  autoStopSeconds: number;
  crashThresholdG: number;
  keepScreenOnDuringDrive: boolean;
  autoStartOnAppLaunch: boolean;
  autoRecordAbove12Kmh: boolean;
  manualTankLiters: number | null;
  manualTankSyncOdometerKm: number | null;
}

export interface AppDatabase {
  version: number;
  hasCompletedSetup: boolean;
  vehicle: VehicleProfile;
  trips: TripRecord[];
  fuelEntries: FuelEntry[];
  maintenance: MaintenanceItem[];
  tires: TireSet[];
  parking: ParkingSpot | null;
}
