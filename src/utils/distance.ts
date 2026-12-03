import {
  ActivityType,
  DistanceSession,
  FuelFillEntry,
  FuelType,
  TrackerSettings,
  Vehicle,
} from '../types/tracker';

const EARTH_RADIUS_METERS = 6371000;

export function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getRecentDays(count: number = 7): { dateKey: string; dayShort: string; dayNum: string; isToday: boolean }[] {
  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const days: { dateKey: string; dayShort: string; dayNum: string; isToday: boolean }[] = [];

  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = toLocalDateKey(d);
    days.push({
      dateKey: key,
      dayShort: d.toLocaleDateString('en-US', { weekday: 'short' }),
      dayNum: String(d.getDate()),
      isToday: key === todayKey,
    });
  }

  return days;
}

export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export function formatKm(meters: number, decimals: number = 2): string {
  return (meters / 1000).toFixed(decimals);
}

export function formatMeters(meters: number): string {
  return `${Math.round(meters).toLocaleString()} m`;
}

export function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;

  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
}

export function formatPace(secPerKm: number): string {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 3600) {
    return '--:--';
  }
  const mins = Math.floor(secPerKm / 60);
  const secs = Math.round(secPerKm % 60);
  if (secs === 60) {
    return `${mins + 1}:00`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function estimateCalories(
  distanceMeters: number,
  activity: ActivityType,
  weightKg: number
): number {
  if (activity === 'drive') return 0;
  const km = distanceMeters / 1000;
  const kcalPerKgPerKm: Record<Exclude<ActivityType, 'drive'>, number> = {
    walk: 0.72,
    run: 1.03,
    hike: 0.88,
    cycle: 0.36,
  };
  return Math.round(km * weightKg * kcalPerKgPerKm[activity]);
}

export function estimateStepsFromMeters(
  distanceMeters: number,
  strideCm: number,
  activity: ActivityType
): number {
  if (activity === 'cycle' || activity === 'drive') return 0;
  const strideMeters = Math.max(0.3, strideCm / 100);
  const multiplier = activity === 'run' ? 1.25 : 1;
  return Math.round(distanceMeters / (strideMeters * multiplier));
}

export function getActivityLabel(activity: ActivityType): string {
  switch (activity) {
    case 'walk':
      return 'Walk';
    case 'run':
      return 'Run';
    case 'hike':
      return 'Hike';
    case 'cycle':
      return 'Cycle';
    case 'drive':
      return 'Drive';
  }
}

export function getFuelLabel(fuel: FuelType): string {
  return fuel === 'diesel' ? 'Diesel' : 'Petrol';
}

export function computeVehicleStats(vehicle: Vehicle, fills: FuelFillEntry[]) {
  const carFills = fills
    .filter((f) => f.carId === vehicle.id)
    .sort((a, b) => b.timestamp - a.timestamp);

  const validMileageFills = carFills.filter(
    (f) => f.mileageKmPerL !== null && f.mileageKmPerL > 0
  );

  const totalDistanceForMileage = validMileageFills.reduce(
    (acc, f) => acc + f.distanceSinceLastKm,
    0
  );
  const totalLitersForMileage = validMileageFills.reduce(
    (acc, f) => acc + f.litersAdded,
    0
  );

  const avgMileageKmPerL =
    totalLitersForMileage > 0 && totalDistanceForMileage > 0
      ? totalDistanceForMileage / totalLitersForMileage
      : vehicle.defaultMileageKmPerL;

  const lastFillMileageKmPerL =
    validMileageFills.length > 0 ? validMileageFills[0].mileageKmPerL : null;

  const totalFuelAddedLiters = carFills.reduce((acc, f) => acc + f.litersAdded, 0);
  const totalFuelCost = carFills.reduce((acc, f) => acc + (f.totalCost ?? 0), 0);
  const totalDistanceTrackedKm = carFills.reduce(
    (acc, f) => acc + f.distanceSinceLastKm,
    0
  );

  const currentFuelLiters = Math.max(
    0,
    Math.min(vehicle.tankCapacityLiters, vehicle.currentFuelLiters)
  );
  const fuelPercent =
    vehicle.tankCapacityLiters > 0
      ? Math.round((currentFuelLiters / vehicle.tankCapacityLiters) * 100)
      : 0;
  const estimatedRangeKm = currentFuelLiters * avgMileageKmPerL;
  const isOnReserve = currentFuelLiters <= vehicle.reserveThresholdLiters;
  const isCriticalReserve =
    currentFuelLiters <= Math.max(1.5, vehicle.reserveThresholdLiters * 0.4);

  return {
    carFills,
    avgMileageKmPerL,
    lastFillMileageKmPerL,
    totalFuelAddedLiters,
    totalFuelCost,
    totalDistanceTrackedKm,
    currentFuelLiters,
    fuelPercent,
    estimatedRangeKm,
    isOnReserve,
    isCriticalReserve,
  };
}

export const DEFAULT_SETTINGS: TrackerSettings = {
  dailyGoalKm: 5,
  strideCm: 74,
  bodyWeightKg: 70,
  defaultActivity: 'walk',
  showMilesEquivalent: false,
  theme: 'light',
};

const STORAGE_SESSIONS_KEY = 'kilotrack_sessions_v1';
const STORAGE_SETTINGS_KEY = 'kilotrack_settings_v1';
const STORAGE_VEHICLES_KEY = 'kilotrack_vehicles_v1';
const STORAGE_FUEL_FILLS_KEY = 'kilotrack_fuel_fills_v1';

export function loadSessions(): DistanceSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSessions(sessions: DistanceSession[]): void {
  try {
    localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadSettings(): TrackerSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: TrackerSettings): void {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadVehicles(): Vehicle[] {
  try {
    const raw = localStorage.getItem(STORAGE_VEHICLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveVehicles(vehicles: Vehicle[]): void {
  try {
    localStorage.setItem(STORAGE_VEHICLES_KEY, JSON.stringify(vehicles));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadFuelFills(): FuelFillEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_FUEL_FILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFuelFills(fills: FuelFillEntry[]): void {
  try {
    localStorage.setItem(STORAGE_FUEL_FILLS_KEY, JSON.stringify(fills));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function exportSessionsToCsv(sessions: DistanceSession[]): void {
  const headers = [
    'Date',
    'Start Time',
    'Activity',
    'Car Number',
    'Driver License',
    'Mode',
    'Distance (km)',
    'Distance (m)',
    'Duration',
    'Avg Pace (min/km)',
    'Avg Speed (km/h)',
    'Estimated Steps',
    'Calories (kcal)',
    'Splits',
  ];

  const rows = sessions.map((s) => [
    s.dateKey,
    new Date(s.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    getActivityLabel(s.activity),
    s.carNumber ?? '',
    s.driverLicenseNumber ?? '',
    s.mode,
    formatKm(s.distanceMeters, 2),
    Math.round(s.distanceMeters),
    formatDuration(s.durationSec),
    formatPace(s.avgPaceSecPerKm),
    s.avgSpeedKmh.toFixed(1),
    s.estimatedSteps,
    s.calories,
    s.splits.length,
  ]);

  const csvContent = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `kilotrack-sessions-${toLocalDateKey()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportFuelFillsToCsv(fills: FuelFillEntry[]): void {
  const headers = [
    'Date',
    'Car Number',
    'Fuel Type',
    'Litres Added (L)',
    'Distance Since Last (km)',
    'Mileage (km/L)',
    'Odometer (km)',
    'Total Cost',
    'Full Tank',
    'Note',
  ];

  const rows = fills.map((f) => [
    f.dateKey,
    f.carNumber,
    getFuelLabel(f.fuelType),
    f.litersAdded.toFixed(2),
    f.distanceSinceLastKm.toFixed(1),
    f.mileageKmPerL !== null ? f.mileageKmPerL.toFixed(2) : '',
    f.odometerKm !== undefined ? f.odometerKm.toFixed(1) : '',
    f.totalCost !== undefined ? f.totalCost.toFixed(2) : '',
    f.isFullTank ? 'Yes' : 'No',
    f.note ?? '',
  ]);

  const csvContent = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `kilotrack-fuel-log-${toLocalDateKey()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
