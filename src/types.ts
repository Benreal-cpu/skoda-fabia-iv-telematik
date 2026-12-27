export type TabId = 'cockpit' | 'fuel' | 'trips' | 'vehicle' | 'safety';

export type TripCategory = 'Privat' | 'Arbeitsweg' | 'Dienstlich' | 'Urlaub';

export type FuelGrade = 'Super E10' | 'Super E5' | 'Super Plus 98';

export type EventType =
  | 'harsh_brake'
  | 'rapid_accel'
  | 'sharp_corner'
  | 'speeding'
  | 'manual_marker';

export interface RoutePoint {
  lat: number;
  lng: number;
  alt: number; // meters above sea level
  speedKmh: number;
  gLong: number; // + accel, - brake
  gLat: number; // lateral cornering g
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
  overall: number;
  acceleration: number;
  braking: number;
  cornering: number;
  smoothness: number;
  ecoAndPauses: number;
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

export interface SprintRecords {
  zeroTo100Sec: number | null;
  sixtyTo100Sec: number | null;
  eightyTo120Sec: number | null;
}

export interface VehicleProfile {
  modelName: string;
  generationCode: string;
  buildYear: number;
  engineVariant:
    | '1.0 MPI (59 kW / 80 PS)'
    | '1.0 TSI (70 kW / 95 PS)'
    | '1.0 TSI (81 kW / 110 PS)'
    | '1.0 TSI DSG (81 kW / 110 PS)'
    | '1.5 TSI DSG (110 kW / 150 PS)';
  tankCapacityLiters: number; // 50L option
  reserveLiters: number; // ~7L on Fabia IV 50L tank
  odometerKm: number;
  licensePlate: string;
  vin: string;
  hsnTsn: string;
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
  autoStartOnAppLaunch?: boolean;
  autoRecordAbove12Kmh?: boolean;
  manualTankLiters?: number | null;
  manualTankSyncOdometerKm?: number | null;
  speedLimitToleranceKmh?: number;
  speedLimitAudioEnabled?: boolean;
  hasCompletedOnboarding?: boolean;
}

export interface AppDatabase {
  version: number;
  isDemoData: boolean;
  vehicle: VehicleProfile;
  trips: TripRecord[];
  fuelEntries: FuelEntry[];
  maintenance: MaintenanceItem[];
  tires: TireSet[];
  parking: ParkingSpot | null;
  bestSprints?: SprintRecords;
}
