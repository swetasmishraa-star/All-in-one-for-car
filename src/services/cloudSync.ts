import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DistanceSession,
  FuelFillEntry,
  TrackerSettings,
  TrackPoint,
  Vehicle,
  VehicleSecurity,
} from '../types/tracker';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export function downsamplePoints(points: TrackPoint[], maxPoints: number): TrackPoint[] {
  if (points.length <= maxPoints) {
    return points.map((p) => ({
      lat: Number(p.lat.toFixed(6)),
      lng: Number(p.lng.toFixed(6)),
      timestamp: p.timestamp,
      cumulativeMeters: Math.round(p.cumulativeMeters * 10) / 10,
      ...(p.accuracy !== undefined ? { accuracy: Math.round(p.accuracy) } : {}),
      ...(p.speedKmh !== undefined ? { speedKmh: Math.round(p.speedKmh * 10) / 10 } : {}),
    }));
  }

  const sampled: TrackPoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    const p = points[Math.round(i * step)];
    sampled.push({
      lat: Number(p.lat.toFixed(6)),
      lng: Number(p.lng.toFixed(6)),
      timestamp: p.timestamp,
      cumulativeMeters: Math.round(p.cumulativeMeters * 10) / 10,
      ...(p.accuracy !== undefined ? { accuracy: Math.round(p.accuracy) } : {}),
      ...(p.speedKmh !== undefined ? { speedKmh: Math.round(p.speedKmh * 10) / 10 } : {}),
    });
  }
  return sampled;
}

function sanitizeSecurity(sec: VehicleSecurity): VehicleSecurity {
  return {
    status: sec.status,
    geofenceRadiusMeters: Math.max(10, Math.min(10000, sec.geofenceRadiusMeters)),
    unauthorizedMeters: Math.max(0, Math.min(5000000, sec.unauthorizedMeters)),
    theftRoutePoints: downsamplePoints(sec.theftRoutePoints ?? [], 220),
    ...(sec.armedAt !== undefined ? { armedAt: sec.armedAt } : {}),
    ...(sec.parkedOdometerKm !== undefined
      ? { parkedOdometerKm: Math.max(0, sec.parkedOdometerKm) }
      : {}),
    ...(sec.parkedLat !== undefined
      ? { parkedLat: Math.max(-90, Math.min(90, sec.parkedLat)) }
      : {}),
    ...(sec.parkedLng !== undefined
      ? { parkedLng: Math.max(-180, Math.min(180, sec.parkedLng)) }
      : {}),
    ...(sec.alertTriggeredAt !== undefined ? { alertTriggeredAt: sec.alertTriggeredAt } : {}),
    ...(sec.lastKnownLat !== undefined
      ? { lastKnownLat: Math.max(-90, Math.min(90, sec.lastKnownLat)) }
      : {}),
    ...(sec.lastKnownLng !== undefined
      ? { lastKnownLng: Math.max(-180, Math.min(180, sec.lastKnownLng)) }
      : {}),
    ...(sec.lastSeenAt !== undefined ? { lastSeenAt: sec.lastSeenAt } : {}),
    ...(sec.lastSpeedKmh !== undefined
      ? { lastSpeedKmh: Math.max(0, Math.min(400, sec.lastSpeedKmh)) }
      : {}),
  };
}

export async function ensureUserRootDoc(
  uid: string,
  localSettings: TrackerSettings
): Promise<TrackerSettings> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        dailyGoalKm: typeof data.dailyGoalKm === 'number' ? data.dailyGoalKm : localSettings.dailyGoalKm,
        strideCm: typeof data.strideCm === 'number' ? data.strideCm : localSettings.strideCm,
        bodyWeightKg: typeof data.bodyWeightKg === 'number' ? data.bodyWeightKg : localSettings.bodyWeightKg,
        defaultActivity: data.defaultActivity ?? localSettings.defaultActivity,
        showMilesEquivalent:
          typeof data.showMilesEquivalent === 'boolean'
            ? data.showMilesEquivalent
            : localSettings.showMilesEquivalent,
        theme: data.theme === 'dark' ? 'dark' : 'light',
      };
    }

    await setDoc(ref, {
      uid,
      dailyGoalKm: Math.max(0.5, Math.min(200, localSettings.dailyGoalKm)),
      strideCm: Math.max(30, Math.min(150, localSettings.strideCm)),
      bodyWeightKg: Math.max(20, Math.min(300, localSettings.bodyWeightKg)),
      defaultActivity: localSettings.defaultActivity,
      showMilesEquivalent: localSettings.showMilesEquivalent,
      theme: localSettings.theme,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return localSettings;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSettingsToCloud(
  uid: string,
  settings: TrackerSettings
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      dailyGoalKm: Math.max(0.5, Math.min(200, settings.dailyGoalKm)),
      strideCm: Math.max(30, Math.min(150, settings.strideCm)),
      bodyWeightKg: Math.max(20, Math.min(300, settings.bodyWeightKg)),
      defaultActivity: settings.defaultActivity,
      showMilesEquivalent: settings.showMilesEquivalent,
      theme: settings.theme,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveSessionToCloud(
  uid: string,
  session: DistanceSession
): Promise<void> {
  const id = sanitizeId(session.id);
  const path = `users/${uid}/sessions/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'sessions', id), {
      id,
      ownerId: uid,
      dateKey: session.dateKey.slice(0, 10),
      startedAt: session.startedAt,
      endedAt: Math.max(session.startedAt, session.endedAt),
      distanceMeters: Math.max(0, Math.min(500000, session.distanceMeters)),
      durationSec: Math.max(0, Math.min(604800, session.durationSec)),
      activity: session.activity,
      mode: session.mode,
      avgSpeedKmh: Math.max(0, Math.min(400, session.avgSpeedKmh)),
      avgPaceSecPerKm: Math.max(0, Math.min(100000, session.avgPaceSecPerKm)),
      calories: Math.max(0, Math.min(50000, session.calories)),
      estimatedSteps: Math.max(0, Math.min(1000000, session.estimatedSteps)),
      splits: (session.splits ?? []).slice(0, 200),
      points: downsamplePoints(session.points ?? [], 300),
      ...(session.carId ? { carId: sanitizeId(session.carId) } : {}),
      ...(session.carNumber ? { carNumber: session.carNumber.slice(0, 32) } : {}),
      ...(session.note ? { note: session.note.slice(0, 200) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSessionFromCloud(uid: string, sessionId: string): Promise<void> {
  const id = sanitizeId(sessionId);
  const path = `users/${uid}/sessions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'sessions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveVehicleToCloud(uid: string, vehicle: Vehicle): Promise<void> {
  const id = sanitizeId(vehicle.id);
  const path = `users/${uid}/vehicles/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'vehicles', id), {
      id,
      ownerId: uid,
      carNumber: vehicle.carNumber.trim().slice(0, 32),
      ...(vehicle.label ? { label: vehicle.label.trim().slice(0, 64) } : {}),
      fuelType: vehicle.fuelType,
      tankCapacityLiters: Math.max(5, Math.min(500, vehicle.tankCapacityLiters)),
      reserveThresholdLiters: Math.max(
        0.5,
        Math.min(vehicle.tankCapacityLiters - 0.5, vehicle.reserveThresholdLiters)
      ),
      currentFuelLiters: Math.max(
        0,
        Math.min(vehicle.tankCapacityLiters, vehicle.currentFuelLiters)
      ),
      lastOdometerKm: Math.max(0, Math.min(10000000, vehicle.lastOdometerKm)),
      defaultMileageKmPerL: Math.max(1, Math.min(100, vehicle.defaultMileageKmPerL)),
      createdAtMs: vehicle.createdAt > 0 ? vehicle.createdAt : Date.now(),
      ...(vehicle.security ? { security: sanitizeSecurity(vehicle.security) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVehicleSecurityInCloud(
  uid: string,
  vehicle: Vehicle
): Promise<void> {
  const id = sanitizeId(vehicle.id);
  const path = `users/${uid}/vehicles/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'vehicles', id), {
      ...(vehicle.security ? { security: sanitizeSecurity(vehicle.security) } : {}),
      currentFuelLiters: Math.max(
        0,
        Math.min(vehicle.tankCapacityLiters, vehicle.currentFuelLiters)
      ),
      lastOdometerKm: Math.max(0, Math.min(10000000, vehicle.lastOdometerKm)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateVehicleTankInCloud(
  uid: string,
  vehicle: Vehicle
): Promise<void> {
  const id = sanitizeId(vehicle.id);
  const path = `users/${uid}/vehicles/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'vehicles', id), {
      currentFuelLiters: Math.max(
        0,
        Math.min(vehicle.tankCapacityLiters, vehicle.currentFuelLiters)
      ),
      reserveThresholdLiters: Math.max(
        0.5,
        Math.min(vehicle.tankCapacityLiters - 0.5, vehicle.reserveThresholdLiters)
      ),
      lastOdometerKm: Math.max(0, Math.min(10000000, vehicle.lastOdometerKm)),
      tankCapacityLiters: Math.max(5, Math.min(500, vehicle.tankCapacityLiters)),
      defaultMileageKmPerL: Math.max(1, Math.min(100, vehicle.defaultMileageKmPerL)),
      ...(vehicle.label ? { label: vehicle.label.trim().slice(0, 64) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVehicleFromCloud(uid: string, vehicleId: string): Promise<void> {
  const id = sanitizeId(vehicleId);
  const path = `users/${uid}/vehicles/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'vehicles', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveFuelFillToCloud(
  uid: string,
  fill: FuelFillEntry
): Promise<void> {
  const id = sanitizeId(fill.id);
  const path = `users/${uid}/fuelFills/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'fuelFills', id), {
      id,
      ownerId: uid,
      carId: sanitizeId(fill.carId),
      carNumber: fill.carNumber.trim().slice(0, 32),
      fuelType: fill.fuelType,
      dateKey: fill.dateKey.slice(0, 10),
      timestamp: fill.timestamp,
      litersAdded: Math.max(0.01, Math.min(500, fill.litersAdded)),
      ...(fill.totalCost !== undefined
        ? { totalCost: Math.max(0, Math.min(10000000, fill.totalCost)) }
        : {}),
      ...(fill.odometerKm !== undefined
        ? { odometerKm: Math.max(0, Math.min(10000000, fill.odometerKm)) }
        : {}),
      distanceSinceLastKm: Math.max(0, Math.min(100000, fill.distanceSinceLastKm)),
      mileageKmPerL:
        fill.mileageKmPerL !== null && Number.isFinite(fill.mileageKmPerL)
          ? Math.max(0, Math.min(200, fill.mileageKmPerL))
          : null,
      isFullTank: fill.isFullTank,
      ...(fill.note ? { note: fill.note.slice(0, 120) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteFuelFillFromCloud(uid: string, fillId: string): Promise<void> {
  const id = sanitizeId(fillId);
  const path = `users/${uid}/fuelFills/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'fuelFills', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function uploadMissingLocalData(
  uid: string,
  localSessions: DistanceSession[],
  localVehicles: Vehicle[],
  localFills: FuelFillEntry[],
  cloudVehicleIds: Set<string>,
  cloudSessionIds: Set<string>,
  cloudFillIds: Set<string>
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;

  const knownCarIds = new Set<string>(cloudVehicleIds);
  for (const v of localVehicles) {
    const vid = sanitizeId(v.id);
    knownCarIds.add(vid);
    if (!cloudVehicleIds.has(vid)) {
      await saveVehicleToCloud(uid, v);
    }
  }
  for (const s of localSessions) {
    if (!cloudSessionIds.has(sanitizeId(s.id))) {
      await saveSessionToCloud(uid, s);
    }
  }
  for (const f of localFills) {
    if (!cloudFillIds.has(sanitizeId(f.id)) && knownCarIds.has(sanitizeId(f.carId))) {
      await saveFuelFillToCloud(uid, f);
    }
  }
}
