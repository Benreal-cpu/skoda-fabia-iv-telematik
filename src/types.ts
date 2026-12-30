export type TabId = 'cockpit' | 'fuel' | 'trips' | 'map' | 'vehicle';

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
  headingDeg?: number;
  accuracyM?: number;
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
  tireSetId?: string | null;
  tireSeason?: 'Sommer' | 'Winter' | 'Ganzjahr';
}

export interface TrashedTrip {
  trip: TripRecord;
  deletedAtIso: string;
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

export interface VehicleDimensionsMm {
  lengthMm?: number;
  widthMm?: number;
  heightMm?: number;
  wheelbaseMm?: number;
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
  gradientColorHex?: string;
  dimensionsMm?: VehicleDimensionsMm;
  photoUrl?: string | null;
  source?: 'lokal' | 'wikipedia' | 'nhtsa';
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
  paintGradientHex: string;
  wheelFinish: WheelFinish;
  dimensionsMm?: VehicleDimensionsMm;
  photoUrl?: string | null;
  dataSourceLabel?: string;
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
  autoParkOnTripEnd: boolean;
  assistEnabled: boolean;
  assistShowText: boolean;
  assistSpeakVoice: boolean;
  morningNotificationEnabled: boolean;
  manualTankLiters: number | null;
  manualTankSyncOdometerKm: number | null;
}

export type PlaceKind = 'home' | 'work' | 'other';

export interface PlaceOverride {
  lat: number;
  lng: number;
  label: string;
  kind: PlaceKind;
}

export interface LearnedPlace {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: PlaceKind;
  confidence: number;
  visits: number;
  morningStarts: number;
  morningEnds: number;
  eveningStarts: number;
  eveningEnds: number;
}

export interface TrafficLightSlotStat {
  slotIndex: number; // 0..47 (30-min buckets)
  label: string;
  redCount: number;
  greenCount: number;
  greenPct: number;
  avgWaitSec: number;
}

export interface LearnedTrafficLight {
  id: string;
  lat: number;
  lng: number;
  kind: 'ampel' | 'stopp';
  redCount: number;
  greenCount: number;
  totalPasses: number;
  avgWaitSec: number;
  maxWaitSec: number;
  overallGreenPct: number;
  slotStats: TrafficLightSlotStat[];
  lastSeenIso: string;
}

export interface LearnedCurve {
  id: string;
  lat: number;
  lng: number;
  direction: 'Links' | 'Rechts';
  severity: 'leicht' | 'mittel' | 'scharf';
  avgAngleDeg: number;
  avgSpeedKmh: number;
  peakLatG: number;
  occurrences: number;
}

export interface LearnedBrakeZone {
  id: string;
  lat: number;
  lng: number;
  occurrences: number;
  avgDecelG: number;
  avgSpeedKmh: number;
}

export interface DepartureSlotStat {
  slotIndex: number; // 0..47 (30-min buckets)
  minuteOfDay: number;
  label: string;
  tripCount: number;
  weightedSamples: number;
  avgDurationMin: number;
  avgStops: number;
  greenWavePct: number;
  avgConsumptionL100: number;
  score: number; // 0..100 composite quality
}

export interface LearnedCorridor {
  id: string;
  fromPlaceId: string;
  toPlaceId: string;
  label: string;
  isCommute: boolean;
  tripIds: string[];
  tripCount: number;
  avgDistanceKm: number;
  avgDurationMin: number;
  avgStops: number;
  avgGreenWavePct: number;
  weekdayCount: number;
  representativeRoute: RoutePoint[];
  departureSlots: DepartureSlotStat[];
  bestSlot: DepartureSlotStat | null;
  worstSlot: DepartureSlotStat | null;
  confidenceLabel: 'Niedrig' | 'Mittel' | 'Hoch' | 'Aufbau';
}

export interface LearnedMapSnapshot {
  places: LearnedPlace[];
  trafficLights: LearnedTrafficLight[];
  curves: LearnedCurve[];
  brakeZones: LearnedBrakeZone[];
  corridors: LearnedCorridor[];
  analyzedTripCount: number;
  analyzedPointCount: number;
  totalLearnedFeatures: number;
}

export interface AppDatabase {
  version: number;
  hasCompletedSetup: boolean;
  vehicle: VehicleProfile;
  trips: TripRecord[];
  trashedTrips: TrashedTrip[];
  fuelEntries: FuelEntry[];
  maintenance: MaintenanceItem[];
  tires: TireSet[];
  parking: ParkingSpot | null;
  placeOverrides: PlaceOverride[];
}
