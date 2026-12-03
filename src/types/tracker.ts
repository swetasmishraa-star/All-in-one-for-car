export type ActivityType = 'walk' | 'run' | 'hike' | 'cycle' | 'drive';

export type MeasurementMode = 'gps' | 'stride' | 'simulate';

export type NavTab = 'tracker' | 'route' | 'fuel' | 'history' | 'settings';

export type FuelType = 'petrol' | 'diesel';

export interface TrackPoint {
  lat: number;
  lng: number;
  timestamp: number;
  accuracy?: number;
  speedKmh?: number;
  cumulativeMeters: number;
}

export interface KmSplit {
  kmNumber: number;
  splitDurationSec: number;
  totalDurationSec: number;
  paceSecPerKm: number;
}

export interface DistanceSession {
  id: string;
  dateKey: string;
  startedAt: number;
  endedAt: number;
  distanceMeters: number;
  durationSec: number;
  activity: ActivityType;
  mode: MeasurementMode | 'manual';
  avgSpeedKmh: number;
  avgPaceSecPerKm: number;
  calories: number;
  estimatedSteps: number;
  splits: KmSplit[];
  points: TrackPoint[];
  carId?: string;
  carNumber?: string;
  driverName?: string;
  driverLicenseNumber?: string;
  note?: string;
}

export type SecurityStatus = 'disarmed' | 'armed' | 'alert';

export interface VehicleSecurity {
  status: SecurityStatus;
  armedAt?: number;
  parkedOdometerKm?: number;
  parkedLat?: number;
  parkedLng?: number;
  geofenceRadiusMeters: number;
  alertTriggeredAt?: number;
  unauthorizedMeters: number;
  lastKnownLat?: number;
  lastKnownLng?: number;
  lastSeenAt?: number;
  lastSpeedKmh?: number;
  theftRoutePoints: TrackPoint[];
}

export interface Vehicle {
  id: string;
  carNumber: string;
  label?: string;
  driverName?: string;
  driverLicenseNumber?: string;
  fuelType: FuelType;
  tankCapacityLiters: number;
  reserveThresholdLiters: number;
  currentFuelLiters: number;
  lastOdometerKm: number;
  defaultMileageKmPerL: number;
  createdAt: number;
  security?: VehicleSecurity;
}

export interface FuelFillEntry {
  id: string;
  carId: string;
  carNumber: string;
  fuelType: FuelType;
  dateKey: string;
  timestamp: number;
  litersAdded: number;
  totalCost?: number;
  odometerKm?: number;
  distanceSinceLastKm: number;
  mileageKmPerL: number | null;
  isFullTank: boolean;
  note?: string;
}

export interface TrackerSettings {
  dailyGoalKm: number;
  strideCm: number;
  bodyWeightKg: number;
  defaultActivity: ActivityType;
  showMilesEquivalent: boolean;
  theme: 'light' | 'dark';
  driverName?: string;
  driverLicenseNumber?: string;
}
