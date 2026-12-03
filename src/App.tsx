import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  AlertTriangle,
  Car,
  Compass,
  Flag,
  History,
  Map as MapIcon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  Square,
} from 'lucide-react';
import { FuelManagerView } from './components/FuelManagerView';
import { GoalRing } from './components/GoalRing';
import { LogDistanceModal } from './components/LogDistanceModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { RouteVisualizer } from './components/RouteVisualizer';
import { SessionHistory } from './components/SessionHistory';
import { SettingsView } from './components/SettingsView';
import { WeeklyBarChart } from './components/WeeklyBarChart';
import {
  ActivityType,
  DistanceSession,
  FuelFillEntry,
  KmSplit,
  MeasurementMode,
  NavTab,
  TrackerSettings,
  TrackPoint,
  Vehicle,
} from './types/tracker';
import {
  calculateHaversineMeters,
  computeVehicleStats,
  estimateCalories,
  estimateStepsFromMeters,
  formatDuration,
  formatKm,
  formatMeters,
  formatPace,
  getActivityLabel,
  getFuelLabel,
  loadFuelFills,
  loadSessions,
  loadSettings,
  loadVehicles,
  saveFuelFills,
  saveSessions,
  saveSettings,
  saveVehicles,
  toLocalDateKey,
} from './utils/distance';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { sendSystemAlert } from './utils/notifications';
import {
  deleteFuelFillFromCloud,
  deleteSessionFromCloud,
  deleteVehicleFromCloud,
  ensureUserRootDoc,
  saveFuelFillToCloud,
  saveSessionToCloud,
  saveSettingsToCloud,
  saveVehicleToCloud,
  updateVehicleSecurityInCloud,
  updateVehicleTankInCloud,
  uploadMissingLocalData,
} from './services/cloudSync';

const ACTIVITY_SIM_SPEED_KMH: Record<ActivityType, number> = {
  walk: 5.4,
  run: 10.5,
  hike: 4.2,
  cycle: 21.0,
  drive: 42.0,
};

export default function App() {
  const [settings, setSettings] = useState<TrackerSettings>(() => loadSettings());
  const [sessions, setSessions] = useState<DistanceSession[]>(() => loadSessions());
  const [vehicles, setVehicles] = useState<Vehicle[]>(() => loadVehicles());
  const [fuelFills, setFuelFills] = useState<FuelFillEntry[]>(() => loadFuelFills());
  const [selectedCarId, setSelectedCarId] = useState<string | null>(() => loadVehicles()[0]?.id ?? null);
  const [activeTab, setActiveTab] = useState<NavTab>('tracker');
  const [selectedDateKey, setSelectedDateKey] = useState<string>('all');
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);

  // Live session state
  const [activity, setActivity] = useState<ActivityType>(() => loadSettings().defaultActivity);
  const [mode, setMode] = useState<MeasurementMode>('gps');
  const [trackingState, setTrackingState] = useState<'idle' | 'running' | 'paused'>('idle');
  const [sessionMeters, setSessionMeters] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState(0);
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const [splits, setSplits] = useState<KmSplit[]>([]);
  const [strideSteps, setStrideSteps] = useState(0);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [milestoneBanner, setMilestoneBanner] = useState<string | null>(null);
  const [motionListening, setMotionListening] = useState(false);
  const [simulatingTheftCarId, setSimulatingTheftCarId] = useState<string | null>(null);
  const [theftGpsError, setTheftGpsError] = useState<string | null>(null);

  // Firebase Auth & Cloud Sync state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);

  // Refs for accurate intervals & callbacks
  const sessionStartedAtRef = useRef<number | null>(null);
  const sessionMetersRef = useRef(0);
  const elapsedSecRef = useRef(0);
  const lastSplitMetersRef = useRef(0);
  const lastSplitTimeRef = useRef(0);
  const nextAutoKmRef = useRef(1000);
  const watchIdRef = useRef<number | null>(null);
  const simHeadingRef = useRef(0.35);
  const theftHeadingRef = useRef(0.65);
  const lastMotionStepTimeRef = useRef(0);
  const lastAccelMagRef = useRef(9.81);
  const settingsRef = useRef(settings);
  const sessionsRef = useRef(sessions);
  const vehiclesRef = useRef(vehicles);
  const fuelFillsRef = useRef(fuelFills);
  const rootDocReadyUidRef = useRef<string | null>(null);
  const settingsDebounceRef = useRef<number | null>(null);
  const lastTheftCloudSyncRef = useRef<Record<string, number>>({});

  useEffect(() => {
    sessionMetersRef.current = sessionMeters;
  }, [sessionMeters]);

  useEffect(() => {
    elapsedSecRef.current = elapsedSec;
  }, [elapsedSec]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Sync theme to document root
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    sessionsRef.current = sessions;
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    vehiclesRef.current = vehicles;
    saveVehicles(vehicles);
  }, [vehicles]);

  useEffect(() => {
    fuelFillsRef.current = fuelFills;
    saveFuelFills(fuelFills);
  }, [fuelFills]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const runCloudWrite = useCallback(async (fn: () => Promise<void>) => {
    try {
      setSyncStatus('syncing');
      await fn();
      setSyncStatus('synced');
      setSyncError(null);
    } catch (err) {
      console.error('Cloud sync write error:', err);
      setSyncStatus('error');
      setSyncError('Cloud sync could not save the latest change. Check connection and try again.');
    }
  }, []);

  const syncVehicleSecurityThrottled = useCallback(
    (updatedCar: Vehicle, forceImmediate = false) => {
      const uid = rootDocReadyUidRef.current;
      if (!uid) return;
      const now = Date.now();
      const last = lastTheftCloudSyncRef.current[updatedCar.id] ?? 0;
      if (!forceImmediate && now - last < 3000) {
        return;
      }
      lastTheftCloudSyncRef.current[updatedCar.id] = now;
      void runCloudWrite(() => updateVehicleSecurityInCloud(uid, updatedCar));
    },
    [runCloudWrite]
  );

  const handleSignIn = useCallback(async () => {
    setSyncError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setSyncError(
        err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.'
      );
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setSyncError(null);
    rootDocReadyUidRef.current = null;
    if (settingsDebounceRef.current !== null) {
      window.clearTimeout(settingsDebounceRef.current);
      settingsDebounceRef.current = null;
    }
    try {
      await signOut(auth);
      setSyncStatus('idle');
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to sign out.');
    }
  }, []);

  // Real-time Firestore listeners & initial local-to-cloud migration
  useEffect(() => {
    if (!authUser) {
      rootDocReadyUidRef.current = null;
      setSyncStatus('idle');
      return;
    }
    if (!authUser.emailVerified) {
      rootDocReadyUidRef.current = null;
      setSyncStatus('error');
      setSyncError('Please verify your Google account email to use Cloud Sync.');
      return;
    }

    let cancelled = false;
    const uid = authUser.uid;
    const pendingLocalSessions = sessionsRef.current;
    const pendingLocalVehicles = vehiclesRef.current;
    const pendingLocalFills = fuelFillsRef.current;

    const loaded = { vehicles: false, sessions: false, fills: false };
    const cloudVehicleIds = new Set<string>();
    const cloudSessionIds = new Set<string>();
    const cloudFillIds = new Set<string>();
    let migratedLocal = false;

    const unsubs: Array<() => void> = [];

    const maybeUploadLocal = () => {
      if (
        cancelled ||
        migratedLocal ||
        !loaded.vehicles ||
        !loaded.sessions ||
        !loaded.fills
      ) {
        return;
      }
      migratedLocal = true;
      void uploadMissingLocalData(
        uid,
        pendingLocalSessions,
        pendingLocalVehicles,
        pendingLocalFills,
        cloudVehicleIds,
        cloudSessionIds,
        cloudFillIds
      )
        .then(() => {
          if (!cancelled) setSyncStatus('synced');
        })
        .catch((err) => {
          console.error('Local-to-cloud migration error:', err);
          if (!cancelled) {
            setSyncStatus('error');
            setSyncError('Some local records could not be synced to the cloud.');
          }
        });
    };

    const startSync = async () => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const mergedSettings = await ensureUserRootDoc(uid, settingsRef.current);
        if (cancelled) return;
        rootDocReadyUidRef.current = uid;
        setSettings(mergedSettings);

        const userDocRef = doc(db, 'users', uid);
        unsubs.push(
          onSnapshot(
            userDocRef,
            (snap) => {
              if (!snap.exists()) return;
              const data = snap.data();
              setSettings((prev) => ({
                dailyGoalKm:
                  typeof data.dailyGoalKm === 'number' ? data.dailyGoalKm : prev.dailyGoalKm,
                strideCm: typeof data.strideCm === 'number' ? data.strideCm : prev.strideCm,
                bodyWeightKg:
                  typeof data.bodyWeightKg === 'number' ? data.bodyWeightKg : prev.bodyWeightKg,
                defaultActivity: data.defaultActivity ?? prev.defaultActivity,
                showMilesEquivalent:
                  typeof data.showMilesEquivalent === 'boolean'
                    ? data.showMilesEquivalent
                    : prev.showMilesEquivalent,
                theme: data.theme === 'dark' ? 'dark' : 'light',
              }));
            },
            (err) => {
              try {
                handleFirestoreError(err, OperationType.GET, `users/${uid}`);
              } catch {
                if (!cancelled) {
                  setSyncStatus('error');
                  setSyncError('Unable to sync settings from cloud.');
                }
              }
            }
          )
        );

        const vehiclesQuery = query(
          collection(db, 'users', uid, 'vehicles'),
          where('ownerId', '==', uid)
        );
        unsubs.push(
          onSnapshot(
            vehiclesQuery,
            (snap) => {
              cloudVehicleIds.clear();
              const list: Vehicle[] = snap.docs.map((d) => {
                cloudVehicleIds.add(d.id);
                const data = d.data();
                return {
                  id: d.id,
                  carNumber: String(data.carNumber ?? ''),
                  ...(typeof data.label === 'string' && data.label ? { label: data.label } : {}),
                  fuelType: data.fuelType === 'diesel' ? 'diesel' : 'petrol',
                  tankCapacityLiters: Number(data.tankCapacityLiters ?? 45),
                  reserveThresholdLiters: Number(data.reserveThresholdLiters ?? 6),
                  currentFuelLiters: Number(data.currentFuelLiters ?? 0),
                  lastOdometerKm: Number(data.lastOdometerKm ?? 0),
                  defaultMileageKmPerL: Number(data.defaultMileageKmPerL ?? 15),
                  createdAt: Number(data.createdAtMs ?? Date.now()),
                  ...(data.security ? { security: data.security } : {}),
                };
              });
              list.sort((a, b) => a.createdAt - b.createdAt);
              setVehicles(list);
              setSelectedCarId((prev) =>
                prev && list.some((v) => v.id === prev) ? prev : list[0]?.id ?? null
              );
              loaded.vehicles = true;
              maybeUploadLocal();
            },
            (err) => {
              try {
                handleFirestoreError(err, OperationType.LIST, `users/${uid}/vehicles`);
              } catch {
                if (!cancelled) {
                  setSyncStatus('error');
                  setSyncError('Unable to sync vehicles from cloud.');
                }
              }
            }
          )
        );

        const sessionsQuery = query(
          collection(db, 'users', uid, 'sessions'),
          where('ownerId', '==', uid)
        );
        unsubs.push(
          onSnapshot(
            sessionsQuery,
            (snap) => {
              cloudSessionIds.clear();
              const list: DistanceSession[] = snap.docs.map((d) => {
                cloudSessionIds.add(d.id);
                const data = d.data();
                return {
                  id: d.id,
                  dateKey: String(data.dateKey ?? ''),
                  startedAt: Number(data.startedAt ?? Date.now()),
                  endedAt: Number(data.endedAt ?? Date.now()),
                  distanceMeters: Number(data.distanceMeters ?? 0),
                  durationSec: Number(data.durationSec ?? 0),
                  activity: data.activity ?? 'walk',
                  mode: data.mode ?? 'gps',
                  avgSpeedKmh: Number(data.avgSpeedKmh ?? 0),
                  avgPaceSecPerKm: Number(data.avgPaceSecPerKm ?? 0),
                  calories: Number(data.calories ?? 0),
                  estimatedSteps: Number(data.estimatedSteps ?? 0),
                  splits: Array.isArray(data.splits) ? data.splits : [],
                  points: Array.isArray(data.points) ? data.points : [],
                  ...(typeof data.carId === 'string' ? { carId: data.carId } : {}),
                  ...(typeof data.carNumber === 'string' ? { carNumber: data.carNumber } : {}),
                  ...(typeof data.note === 'string' ? { note: data.note } : {}),
                };
              });
              list.sort((a, b) => b.startedAt - a.startedAt);
              setSessions(list);
              loaded.sessions = true;
              maybeUploadLocal();
            },
            (err) => {
              try {
                handleFirestoreError(err, OperationType.LIST, `users/${uid}/sessions`);
              } catch {
                if (!cancelled) {
                  setSyncStatus('error');
                  setSyncError('Unable to sync distance history from cloud.');
                }
              }
            }
          )
        );

        const fillsQuery = query(
          collection(db, 'users', uid, 'fuelFills'),
          where('ownerId', '==', uid)
        );
        unsubs.push(
          onSnapshot(
            fillsQuery,
            (snap) => {
              cloudFillIds.clear();
              const list: FuelFillEntry[] = snap.docs.map((d) => {
                cloudFillIds.add(d.id);
                const data = d.data();
                return {
                  id: d.id,
                  carId: String(data.carId ?? ''),
                  carNumber: String(data.carNumber ?? ''),
                  fuelType: data.fuelType === 'diesel' ? 'diesel' : 'petrol',
                  dateKey: String(data.dateKey ?? ''),
                  timestamp: Number(data.timestamp ?? Date.now()),
                  litersAdded: Number(data.litersAdded ?? 0),
                  ...(typeof data.totalCost === 'number' ? { totalCost: data.totalCost } : {}),
                  ...(typeof data.odometerKm === 'number' ? { odometerKm: data.odometerKm } : {}),
                  distanceSinceLastKm: Number(data.distanceSinceLastKm ?? 0),
                  mileageKmPerL:
                    typeof data.mileageKmPerL === 'number' ? data.mileageKmPerL : null,
                  isFullTank: Boolean(data.isFullTank),
                  ...(typeof data.note === 'string' ? { note: data.note } : {}),
                };
              });
              list.sort((a, b) => b.timestamp - a.timestamp);
              setFuelFills(list);
              loaded.fills = true;
              maybeUploadLocal();
            },
            (err) => {
              try {
                handleFirestoreError(err, OperationType.LIST, `users/${uid}/fuelFills`);
              } catch {
                if (!cancelled) {
                  setSyncStatus('error');
                  setSyncError('Unable to sync fuel fills from cloud.');
                }
              }
            }
          )
        );
      } catch (err) {
        console.error('Failed to initialize cloud sync:', err);
        if (!cancelled) {
          setSyncStatus('error');
          setSyncError('Could not connect to cloud database.');
        }
      }
    };

    void startSync();

    return () => {
      cancelled = true;
      rootDocReadyUidRef.current = null;
      unsubs.forEach((u) => u());
    };
  }, [authUser]);

  const handleUpdateSettings = useCallback(
    (next: TrackerSettings) => {
      setSettings(next);
      const uid = rootDocReadyUidRef.current;
      if (!uid) return;
      if (settingsDebounceRef.current !== null) {
        window.clearTimeout(settingsDebounceRef.current);
      }
      settingsDebounceRef.current = window.setTimeout(() => {
        settingsDebounceRef.current = null;
        void runCloudWrite(() => saveSettingsToCloud(uid, next));
      }, 400);
    },
    [runCloudWrite]
  );

  // Vehicles currently on reserve
  const reserveAlertVehicles = useMemo(() => {
    return vehicles
      .map((v) => ({
        vehicle: v,
        stats: computeVehicleStats(v, fuelFills),
      }))
      .filter((item) => item.stats.isOnReserve);
  }, [vehicles, fuelFills]);

  const applyDriveFuelDeduction = useCallback(
    (carId: string | undefined, distanceMeters: number) => {
      if (!carId || distanceMeters <= 0) return;
      const kmDriven = distanceMeters / 1000;
      const targetCar = vehiclesRef.current.find((c) => c.id === carId);
      if (!targetCar) return;

      const stats = computeVehicleStats(targetCar, fuelFillsRef.current);
      const fuelUsed = kmDriven / Math.max(1, stats.avgMileageKmPerL);
      const nextFuel = Math.max(0, targetCar.currentFuelLiters - fuelUsed);
      const nextOdo = targetCar.lastOdometerKm + kmDriven;

      if (nextFuel <= targetCar.reserveThresholdLiters) {
        const msg = `Reserve Warning — ${targetCar.carNumber}: ~${nextFuel.toFixed(1)} L remaining`;
        setMilestoneBanner(msg);
        void sendSystemAlert(`Fuel On Reserve — ${targetCar.carNumber}`, `~${nextFuel.toFixed(1)} L remaining`, `reserve_${targetCar.id}`);
      }

      const updatedCar: Vehicle = {
        ...targetCar,
        currentFuelLiters: nextFuel,
        lastOdometerKm: nextOdo,
      };

      setVehicles((prev) =>
        prev.map((car) => (car.id === carId ? updatedCar : car))
      );

      const uid = rootDocReadyUidRef.current;
      if (uid) {
        void runCloudWrite(() => updateVehicleSecurityInCloud(uid, updatedCar));
      }
    },
    [runCloudWrite]
  );

  // Vehicles currently on theft alert or armed
  const theftAlertVehicles = useMemo(
    () => vehicles.filter((v) => v.security?.status === 'alert'),
    [vehicles]
  );

  const hasArmedGpsVehicle = useMemo(
    () =>
      vehicles.some(
        (v) =>
          (v.security?.status === 'armed' || v.security?.status === 'alert') &&
          v.id !== simulatingTheftCarId
      ),
    [vehicles, simulatingTheftCarId]
  );

  // Live GPS Theft Watch monitor
  useEffect(() => {
    if (!hasArmedGpsVehicle) return;
    if (!('geolocation' in navigator)) {
      setTheftGpsError(
        'GPS not available in this browser. Use Simulate Movement to test theft tracking.'
      );
      return;
    }

    setTheftGpsError(null);
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed } = pos.coords;
        const now = pos.timestamp || Date.now();
        if (accuracy > 65) return;

        const carsToSync: { car: Vehicle; force: boolean }[] = [];
        let changed = false;

        const nextVehicles = vehiclesRef.current.map((car) => {
          const sec = car.security;
          if (
            !sec ||
            (sec.status !== 'armed' && sec.status !== 'alert') ||
            car.id === simulatingTheftCarId
          ) {
            return car;
          }

          changed = true;

          // Establish parked anchor on first GPS fix
          if (sec.parkedLat === undefined || sec.parkedLng === undefined) {
            const initPt: TrackPoint = {
              lat: latitude,
              lng: longitude,
              timestamp: now,
              accuracy,
              speedKmh: 0,
              cumulativeMeters: 0,
            };
            const updatedCar: Vehicle = {
              ...car,
              security: {
                ...sec,
                parkedLat: latitude,
                parkedLng: longitude,
                lastKnownLat: latitude,
                lastKnownLng: longitude,
                lastSeenAt: now,
                lastSpeedKmh: 0,
                theftRoutePoints: [initPt],
              },
            };
            carsToSync.push({ car: updatedCar, force: true });
            return updatedCar;
          }

          const lastPt =
            sec.theftRoutePoints[sec.theftRoutePoints.length - 1] ?? {
              lat: sec.parkedLat,
              lng: sec.parkedLng,
              timestamp: now,
              cumulativeMeters: sec.unauthorizedMeters,
            };

          const distFromAnchor = calculateHaversineMeters(
            sec.parkedLat,
            sec.parkedLng,
            latitude,
            longitude
          );
          const delta = calculateHaversineMeters(
            lastPt.lat,
            lastPt.lng,
            latitude,
            longitude
          );
          const dtSec = Math.max(0.5, (now - lastPt.timestamp) / 1000);
          const speedKmh =
            typeof speed === 'number' && speed >= 0
              ? speed * 3.6
              : (delta / dtSec) * 3.6;

          const breachedGeofence =
            sec.status === 'armed' && distFromAnchor > sec.geofenceRadiusMeters;
          const nextStatus = breachedGeofence ? 'alert' : sec.status;
          const shouldAccumulate = nextStatus === 'alert' && delta >= 3 && delta / dtSec <= 60;
          const nextUnauthorized = shouldAccumulate
            ? sec.unauthorizedMeters + delta
            : sec.unauthorizedMeters;

          const nextPoints = shouldAccumulate
            ? [
                ...sec.theftRoutePoints,
                {
                  lat: latitude,
                  lng: longitude,
                  timestamp: now,
                  accuracy,
                  speedKmh,
                  cumulativeMeters: nextUnauthorized,
                },
              ]
            : sec.theftRoutePoints;

          if (breachedGeofence) {
            setMilestoneBanner(
              `THEFT ALERT — ${car.carNumber} moved beyond ${sec.geofenceRadiusMeters} m parked zone`
            );
            void sendSystemAlert(
              `THEFT ALERT — ${car.carNumber}`,
              `Vehicle moved beyond ${sec.geofenceRadiusMeters} m parked zone.`,
              `theft_${car.id}`
            );
          }

          const updatedCar: Vehicle = {
            ...car,
            security: {
              ...sec,
              status: nextStatus,
              alertTriggeredAt: breachedGeofence
                ? now
                : sec.alertTriggeredAt,
              unauthorizedMeters: nextUnauthorized,
              lastKnownLat: latitude,
              lastKnownLng: longitude,
              lastSeenAt: now,
              lastSpeedKmh: speedKmh,
              theftRoutePoints: nextPoints,
            },
          };

          if (breachedGeofence || shouldAccumulate) {
            carsToSync.push({ car: updatedCar, force: breachedGeofence });
          }

          return updatedCar;
        });

        if (changed) {
          setVehicles(nextVehicles);
          carsToSync.forEach(({ car, force }) => syncVehicleSecurityThrottled(car, force));
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setTheftGpsError(
            'Location permission denied. Use Simulate Movement to test theft tracking or enable GPS.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 15000,
      }
    );

    return () => navigator.geolocation.clearWatch(id);
  }, [hasArmedGpsVehicle, simulatingTheftCarId, syncVehicleSecurityThrottled]);

  // Simulate theft movement interval
  useEffect(() => {
    if (!simulatingTheftCarId) return;

    const interval = window.setInterval(() => {
      const targetCar = vehiclesRef.current.find((c) => c.id === simulatingTheftCarId);
      if (!targetCar) return;

      const speedKmh = 54 * (0.9 + Math.random() * 0.2);
      const metersPerTick = ((speedKmh * 1000) / 3600) * 0.6;
      theftHeadingRef.current += (Math.random() - 0.45) * 0.08;

      const now = Date.now();
      const sec = targetCar.security ?? {
        status: 'armed' as const,
        armedAt: now,
        parkedOdometerKm: targetCar.lastOdometerKm,
        geofenceRadiusMeters: 100,
        unauthorizedMeters: 0,
        theftRoutePoints: [],
      };

      const parkedLat = sec.parkedLat ?? 37.7749;
      const parkedLng = sec.parkedLng ?? -122.4194;
      const lastPt =
        sec.theftRoutePoints[sec.theftRoutePoints.length - 1] ?? {
          lat: parkedLat,
          lng: parkedLng,
          timestamp: now,
          cumulativeMeters: 0,
        };

      const dNorth = Math.cos(theftHeadingRef.current) * metersPerTick;
      const dEast = Math.sin(theftHeadingRef.current) * metersPerTick;
      const nextLat = lastPt.lat + dNorth / 111320;
      const nextLng =
        lastPt.lng + dEast / (111320 * Math.cos((lastPt.lat * Math.PI) / 180));

      const distFromAnchor = calculateHaversineMeters(
        parkedLat,
        parkedLng,
        nextLat,
        nextLng
      );
      const nextUnauthorized = sec.unauthorizedMeters + metersPerTick;
      const breached =
        sec.status === 'armed' && distFromAnchor > sec.geofenceRadiusMeters;
      const nextStatus = breached ? 'alert' : sec.status;

      if (breached) {
        setMilestoneBanner(
          `THEFT ALERT — ${targetCar.carNumber} breached ${sec.geofenceRadiusMeters} m parked zone`
        );
        void sendSystemAlert(
          `THEFT ALERT — ${targetCar.carNumber}`,
          `Vehicle breached ${sec.geofenceRadiusMeters} m parked zone.`,
          `theft_${targetCar.id}`
        );
      }

      const updatedCar: Vehicle = {
        ...targetCar,
        security: {
          ...sec,
          status: nextStatus,
          parkedLat,
          parkedLng,
          alertTriggeredAt: breached ? now : sec.alertTriggeredAt,
          unauthorizedMeters: nextUnauthorized,
          lastKnownLat: nextLat,
          lastKnownLng: nextLng,
          lastSeenAt: now,
          lastSpeedKmh: speedKmh,
          theftRoutePoints: [
            ...sec.theftRoutePoints,
            {
              lat: nextLat,
              lng: nextLng,
              timestamp: now,
              accuracy: 5,
              speedKmh,
              cumulativeMeters: nextUnauthorized,
            },
          ],
        },
      };

      setVehicles((prev) =>
        prev.map((car) => (car.id === simulatingTheftCarId ? updatedCar : car))
      );
      syncVehicleSecurityThrottled(updatedCar, breached);
    }, 600);

    return () => window.clearInterval(interval);
  }, [simulatingTheftCarId, syncVehicleSecurityThrottled]);

  const handleArmTheftWatch = (carId: string, radiusMeters: number) => {
    setTheftGpsError(null);
    const now = Date.now();
    const targetCar = vehiclesRef.current.find((v) => v.id === carId);
    if (!targetCar) return;

    const updatedCar: Vehicle = {
      ...targetCar,
      security: {
        status: 'armed',
        armedAt: now,
        parkedOdometerKm: targetCar.lastOdometerKm,
        geofenceRadiusMeters: radiusMeters,
        unauthorizedMeters: 0,
        theftRoutePoints: [],
      },
    };

    setVehicles((prev) => prev.map((car) => (car.id === carId ? updatedCar : car)));
    syncVehicleSecurityThrottled(updatedCar, true);
    setMilestoneBanner(`Theft Watch armed for ${targetCar.carNumber} (${radiusMeters} m)`);
  };

  const handleDisarmTheftWatch = (carId: string, recoveryOdometerKm?: number) => {
    if (simulatingTheftCarId === carId) {
      setSimulatingTheftCarId(null);
    }
    setTheftGpsError(null);
    const targetCar = vehiclesRef.current.find((v) => v.id === carId);
    if (!targetCar) return;

    const sec = targetCar.security;
    const odoDeltaKm =
      recoveryOdometerKm !== undefined
        ? Math.max(0, recoveryOdometerKm - (sec?.parkedOdometerKm ?? targetCar.lastOdometerKm))
        : 0;
    const totalStolenMeters = Math.max(
      sec?.unauthorizedMeters ?? 0,
      odoDeltaKm * 1000
    );

    let nextFuel = targetCar.currentFuelLiters;
    if (totalStolenMeters >= 10) {
      const stats = computeVehicleStats(targetCar, fuelFillsRef.current);
      const fuelUsed = (totalStolenMeters / 1000) / Math.max(1, stats.avgMileageKmPerL);
      nextFuel = Math.max(0, targetCar.currentFuelLiters - fuelUsed);
    }

    const updatedCar: Vehicle = {
      ...targetCar,
      currentFuelLiters: nextFuel,
      lastOdometerKm:
        recoveryOdometerKm !== undefined
          ? Math.max(targetCar.lastOdometerKm, recoveryOdometerKm)
          : targetCar.lastOdometerKm + (sec?.unauthorizedMeters ?? 0) / 1000,
      security: {
        status: 'disarmed',
        geofenceRadiusMeters: sec?.geofenceRadiusMeters ?? 100,
        unauthorizedMeters: 0,
        theftRoutePoints: [],
      },
    };

    setVehicles((prev) => prev.map((car) => (car.id === carId ? updatedCar : car)));
    syncVehicleSecurityThrottled(updatedCar, true);

    setMilestoneBanner(
      totalStolenMeters > 0
        ? `Recovered ${targetCar.carNumber} · Thief ran ${formatKm(totalStolenMeters, 2)} km`
        : `Theft Watch disarmed for ${targetCar.carNumber}`
    );
  };

  const handleToggleTheftSimulation = (carId: string) => {
    if (simulatingTheftCarId === carId) {
      setSimulatingTheftCarId(null);
      return;
    }
    setTheftGpsError(null);
    const now = Date.now();
    const targetCar = vehiclesRef.current.find((v) => v.id === carId);
    if (!targetCar) return;

    const existing = targetCar.security;
    const parkedLat = existing?.parkedLat ?? 37.7749;
    const parkedLng = existing?.parkedLng ?? -122.4194;

    const updatedCar: Vehicle = {
      ...targetCar,
      security: {
        status: existing?.status === 'alert' ? 'alert' : 'armed',
        armedAt: existing?.armedAt ?? now,
        parkedOdometerKm: existing?.parkedOdometerKm ?? targetCar.lastOdometerKm,
        parkedLat,
        parkedLng,
        geofenceRadiusMeters: existing?.geofenceRadiusMeters ?? 100,
        alertTriggeredAt: existing?.alertTriggeredAt,
        unauthorizedMeters: existing?.unauthorizedMeters ?? 0,
        lastKnownLat: existing?.lastKnownLat ?? parkedLat,
        lastKnownLng: existing?.lastKnownLng ?? parkedLng,
        lastSeenAt: now,
        lastSpeedKmh: existing?.lastSpeedKmh ?? 0,
        theftRoutePoints:
          existing && existing.theftRoutePoints.length > 0
            ? existing.theftRoutePoints
            : [
                {
                  lat: parkedLat,
                  lng: parkedLng,
                  timestamp: now,
                  accuracy: 5,
                  speedKmh: 0,
                  cumulativeMeters: 0,
                },
              ],
      },
    };

    setVehicles((prev) => prev.map((car) => (car.id === carId ? updatedCar : car)));
    syncVehicleSecurityThrottled(updatedCar, true);
    setSimulatingTheftCarId(carId);
  };

  const handleTriggerManualStolenAlert = (carId: string) => {
    const now = Date.now();
    const targetCar = vehiclesRef.current.find((v) => v.id === carId);
    if (!targetCar) return;

    const updatedCar: Vehicle = {
      ...targetCar,
      security: {
        status: 'alert',
        armedAt: targetCar.security?.armedAt ?? now,
        parkedOdometerKm: targetCar.lastOdometerKm,
        geofenceRadiusMeters: targetCar.security?.geofenceRadiusMeters ?? 100,
        alertTriggeredAt: now,
        unauthorizedMeters: targetCar.security?.unauthorizedMeters ?? 0,
        theftRoutePoints: targetCar.security?.theftRoutePoints ?? [],
      },
    };

    setVehicles((prev) => prev.map((car) => (car.id === carId ? updatedCar : car)));
    syncVehicleSecurityThrottled(updatedCar, true);
    setMilestoneBanner(`Stolen alert activated for ${targetCar.carNumber}`);
    void sendSystemAlert(
      `THEFT ALERT — ${targetCar.carNumber}`,
      `Stolen alert activated. Live distance tracking is active.`,
      `theft_${targetCar.id}`
    );
  };

  // Auto-dismiss milestone banner
  useEffect(() => {
    if (!milestoneBanner) return;
    const t = window.setTimeout(() => setMilestoneBanner(null), 5000);
    return () => window.clearTimeout(t);
  }, [milestoneBanner]);

  const checkAutoKmSplit = useCallback((totalMeters: number, totalSec: number) => {
    while (totalMeters >= nextAutoKmRef.current) {
      const kmNumber = Math.round(nextAutoKmRef.current / 1000);
      const splitDuration = Math.max(1, totalSec - lastSplitTimeRef.current);
      const splitDistMeters = Math.max(1, totalMeters - lastSplitMetersRef.current);
      const paceSecPerKm = (splitDuration / splitDistMeters) * 1000;

      const newSplit: KmSplit = {
        kmNumber,
        splitDurationSec: splitDuration,
        totalDurationSec: totalSec,
        paceSecPerKm,
      };

      setSplits((prev) => [...prev, newSplit]);
      setMilestoneBanner(`${kmNumber}.00 km reached · Split ${formatDuration(splitDuration)}`);

      lastSplitMetersRef.current = nextAutoKmRef.current;
      lastSplitTimeRef.current = totalSec;
      nextAutoKmRef.current += 1000;
    }
  }, []);

  const addMeasuredDistance = useCallback(
    (deltaMeters: number, newPoint?: Omit<TrackPoint, 'cumulativeMeters'>, instSpeedKmh?: number) => {
      if (deltaMeters < 0) return;

      setSessionMeters((prevMeters) => {
        const updatedMeters = prevMeters + deltaMeters;
        sessionMetersRef.current = updatedMeters;

        if (newPoint) {
          setPoints((prevPts) => [
            ...prevPts,
            {
              ...newPoint,
              cumulativeMeters: updatedMeters,
            },
          ]);
        }

        if (typeof instSpeedKmh === 'number' && Number.isFinite(instSpeedKmh)) {
          setCurrentSpeedKmh(instSpeedKmh);
        }

        checkAutoKmSplit(updatedMeters, elapsedSecRef.current);
        return updatedMeters;
      });
    },
    [checkAutoKmSplit]
  );

  // Elapsed timer when running
  useEffect(() => {
    if (trackingState !== 'running') return;
    const interval = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        elapsedSecRef.current = next;
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [trackingState]);

  // Real GPS watchPosition effect
  useEffect(() => {
    if (trackingState !== 'running' || mode !== 'gps') {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!('geolocation' in navigator)) {
      setStatusNotice('GPS is not supported in this browser. Switch to Stride or Simulate mode.');
      return;
    }

    setStatusNotice(null);
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed } = pos.coords;
        const timestamp = pos.timestamp || Date.now();
        setGpsAccuracy(Math.round(accuracy));

        // Filter poor accuracy once tracking has started
        setPoints((prevPts) => {
          if (prevPts.length === 0) {
            return [
              {
                lat: latitude,
                lng: longitude,
                timestamp,
                accuracy,
                speedKmh: speed ? speed * 3.6 : 0,
                cumulativeMeters: sessionMetersRef.current,
              },
            ];
          }

          if (accuracy > 45) {
            return prevPts;
          }

          const last = prevPts[prevPts.length - 1];
          const delta = calculateHaversineMeters(last.lat, last.lng, latitude, longitude);
          const dtSec = Math.max(0.5, (timestamp - last.timestamp) / 1000);
          const impliedSpeedMs = delta / dtSec;

          // Ignore GPS drift < 2.2m or unrealistic spikes > 38 m/s
          if (delta < 2.2 || impliedSpeedMs > 38) {
            return prevPts;
          }

          const speedKmh =
            typeof speed === 'number' && speed >= 0 ? speed * 3.6 : impliedSpeedMs * 3.6;

          const nextTotal = sessionMetersRef.current + delta;
          sessionMetersRef.current = nextTotal;
          setSessionMeters(nextTotal);
          setCurrentSpeedKmh(speedKmh);
          checkAutoKmSplit(nextTotal, elapsedSecRef.current);

          return [
            ...prevPts,
            {
              lat: latitude,
              lng: longitude,
              timestamp,
              accuracy,
              speedKmh,
              cumulativeMeters: nextTotal,
            },
          ];
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setStatusNotice(
            'Location access was denied. Enable GPS permissions or switch to Stride / Simulate mode.'
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setStatusNotice(
            'GPS signal unavailable indoors. Try Stride mode or Simulate mode.'
          );
        } else {
          setStatusNotice('Waiting for stronger GPS fix...');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 15000,
      }
    );

    watchIdRef.current = id;

    return () => {
      navigator.geolocation.clearWatch(id);
      watchIdRef.current = null;
    };
  }, [trackingState, mode, checkAutoKmSplit]);

  // Simulate live route movement effect
  useEffect(() => {
    if (trackingState !== 'running' || mode !== 'simulate') return;

    // Seed initial coordinate if empty
    setPoints((prev) => {
      if (prev.length > 0) return prev;
      return [
        {
          lat: 37.7694,
          lng: -122.4862,
          timestamp: Date.now(),
          accuracy: 5,
          speedKmh: ACTIVITY_SIM_SPEED_KMH[activity],
          cumulativeMeters: sessionMetersRef.current,
        },
      ];
    });

    const interval = window.setInterval(() => {
      const targetKmh = ACTIVITY_SIM_SPEED_KMH[activity];
      const jitterFactor = 0.92 + Math.random() * 0.16;
      const speedKmh = targetKmh * jitterFactor;
      const metersPerStep = (speedKmh * 1000) / 3600 * 0.5; // 500ms tick

      // Gently curve heading to form a realistic park loop
      simHeadingRef.current += 0.045 + (Math.random() - 0.5) * 0.03;

      setPoints((prevPts) => {
        const last = prevPts[prevPts.length - 1] ?? {
          lat: 37.7694,
          lng: -122.4862,
          timestamp: Date.now(),
          cumulativeMeters: sessionMetersRef.current,
        };

        const dNorth = Math.cos(simHeadingRef.current) * metersPerStep;
        const dEast = Math.sin(simHeadingRef.current) * metersPerStep;

        const dLat = dNorth / 111320;
        const dLng = dEast / (111320 * Math.cos((last.lat * Math.PI) / 180));

        const nextLat = last.lat + dLat;
        const nextLng = last.lng + dLng;
        const nextTotal = sessionMetersRef.current + metersPerStep;
        sessionMetersRef.current = nextTotal;

        setSessionMeters(nextTotal);
        setCurrentSpeedKmh(speedKmh);
        if (activity !== 'cycle' && activity !== 'drive') {
          const stepMeters = Math.max(0.3, settings.strideCm / 100);
          setStrideSteps(Math.round(nextTotal / stepMeters));
        }
        checkAutoKmSplit(nextTotal, elapsedSecRef.current);

        return [
          ...prevPts,
          {
            lat: nextLat,
            lng: nextLng,
            timestamp: Date.now(),
            accuracy: 4,
            speedKmh,
            cumulativeMeters: nextTotal,
          },
        ];
      });
    }, 500);

    return () => window.clearInterval(interval);
  }, [trackingState, mode, activity, settings.strideCm, checkAutoKmSplit]);

  // DeviceMotion accelerometer step detector for Stride mode
  useEffect(() => {
    if (trackingState !== 'running' || mode !== 'stride') {
      setMotionListening(false);
      return;
    }

    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      return;
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      const acc = event.accelerationIncludingGravity || event.acceleration;
      if (!acc || acc.x === null || acc.y === null || acc.z === null) return;

      const mag = Math.sqrt(acc.x * acc.x + acc.y * acc.y + acc.z * acc.z);
      const delta = mag - lastAccelMagRef.current;
      lastAccelMagRef.current = mag;

      const now = Date.now();
      // Peak threshold for walking/running step detection with 320ms debounce
      if (delta > 2.2 && now - lastMotionStepTimeRef.current > 320) {
        lastMotionStepTimeRef.current = now;
        const stepMeters = Math.max(0.35, settings.strideCm / 100);
        setStrideSteps((s) => s + 1);
        addMeasuredDistance(stepMeters, undefined, (stepMeters / 0.55) * 3.6);
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    setMotionListening(true);

    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      setMotionListening(false);
    };
  }, [trackingState, mode, settings.strideCm, addMeasuredDistance]);

  const handleStart = async () => {
    setStatusNotice(null);

    // Request DeviceMotion permission on iOS Safari if applicable
    if (
      mode === 'stride' &&
      typeof DeviceMotionEvent !== 'undefined' &&
      typeof (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> })
        .requestPermission === 'function'
    ) {
      try {
        await (
          DeviceMotionEvent as unknown as { requestPermission: () => Promise<string> }
        ).requestPermission();
      } catch {
        setStatusNotice('Motion sensor permission skipped. You can use the manual stride buttons below.');
      }
    }

    if (trackingState === 'idle') {
      sessionStartedAtRef.current = Date.now();
      setSessionMeters(0);
      sessionMetersRef.current = 0;
      setElapsedSec(0);
      elapsedSecRef.current = 0;
      setPoints([]);
      setSplits([]);
      setStrideSteps(0);
      setCurrentSpeedKmh(0);
      lastSplitMetersRef.current = 0;
      lastSplitTimeRef.current = 0;
      nextAutoKmRef.current = 1000;
    }

    setTrackingState('running');
  };

  const handlePause = () => {
    setTrackingState('paused');
    setCurrentSpeedKmh(0);
  };

  const handleManualSplit = () => {
    if (sessionMeters <= lastSplitMetersRef.current + 5) return;
    const splitDuration = Math.max(1, elapsedSec - lastSplitTimeRef.current);
    const splitDist = sessionMeters - lastSplitMetersRef.current;
    const paceSecPerKm = (splitDuration / splitDist) * 1000;

    setSplits((prev) => [
      ...prev,
      {
        kmNumber: prev.length + 1,
        splitDurationSec: splitDuration,
        totalDurationSec: elapsedSec,
        paceSecPerKm,
      },
    ]);
    lastSplitMetersRef.current = sessionMeters;
    lastSplitTimeRef.current = elapsedSec;
  };

  const handleFinishAndSave = () => {
    const finalMeters = sessionMetersRef.current;
    const finalSec = Math.max(1, elapsedSecRef.current);

    if (finalMeters >= 5) {
      const km = finalMeters / 1000;
      const avgSpeedKmh = km / (finalSec / 3600);
      const avgPaceSecPerKm = km > 0 ? finalSec / km : 0;
      const startedAt = sessionStartedAtRef.current ?? Date.now() - finalSec * 1000;

      const attachedCar =
        activity === 'drive'
          ? vehicles.find((v) => v.id === selectedCarId)
          : undefined;

      const newSession: DistanceSession = {
        id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        dateKey: toLocalDateKey(new Date(startedAt)),
        startedAt,
        endedAt: Date.now(),
        distanceMeters: finalMeters,
        durationSec: finalSec,
        activity,
        mode,
        avgSpeedKmh,
        avgPaceSecPerKm,
        calories: estimateCalories(finalMeters, activity, settings.bodyWeightKg),
        estimatedSteps:
          mode === 'stride' && strideSteps > 0
            ? strideSteps
            : estimateStepsFromMeters(finalMeters, settings.strideCm, activity),
        splits,
        points,
        carId: attachedCar?.id,
        carNumber: attachedCar?.carNumber,
      };

      setSessions((prev) => [newSession, ...prev]);
      const uid = rootDocReadyUidRef.current;
      if (uid) {
        void runCloudWrite(() => saveSessionToCloud(uid, newSession));
      }
      if (attachedCar) {
        applyDriveFuelDeduction(attachedCar.id, finalMeters);
      } else {
        setMilestoneBanner(`Saved ${formatKm(finalMeters, 2)} km ${getActivityLabel(activity).toLowerCase()}`);
      }
    }

    setTrackingState('idle');
    setSessionMeters(0);
    sessionMetersRef.current = 0;
    setElapsedSec(0);
    elapsedSecRef.current = 0;
    setPoints([]);
    setSplits([]);
    setStrideSteps(0);
    setCurrentSpeedKmh(0);
    setGpsAccuracy(null);
    setStatusNotice(null);
  };

  const handleDiscard = () => {
    setTrackingState('idle');
    setSessionMeters(0);
    sessionMetersRef.current = 0;
    setElapsedSec(0);
    elapsedSecRef.current = 0;
    setPoints([]);
    setSplits([]);
    setStrideSteps(0);
    setCurrentSpeedKmh(0);
    setGpsAccuracy(null);
    setStatusNotice(null);
  };

  const handleAddStrideSteps = (stepsToAdd: number) => {
    if (trackingState === 'idle') {
      sessionStartedAtRef.current = Date.now();
      setTrackingState('running');
    }
    const stepMeters = Math.max(0.35, settings.strideCm / 100);
    const deltaMeters = stepsToAdd * stepMeters;
    setStrideSteps((prev) => prev + stepsToAdd);
    addMeasuredDistance(deltaMeters, undefined, ACTIVITY_SIM_SPEED_KMH[activity]);
  };

  const handleStartDemoWalk = () => {
    setActiveTab('tracker');
    setMode('simulate');
    setActivity('walk');
    sessionStartedAtRef.current = Date.now();
    setSessionMeters(0);
    sessionMetersRef.current = 0;
    setElapsedSec(0);
    elapsedSecRef.current = 0;
    setPoints([]);
    setSplits([]);
    setStrideSteps(0);
    lastSplitMetersRef.current = 0;
    lastSplitTimeRef.current = 0;
    nextAutoKmRef.current = 1000;
    setTrackingState('running');
  };

  // Compute today's total distance (saved sessions today + active session)
  const todayKey = toLocalDateKey();
  const savedTodayMeters = sessions
    .filter((s) => s.dateKey === todayKey)
    .reduce((acc, s) => acc + s.distanceMeters, 0);
  const todayTotalMeters = savedTodayMeters + sessionMeters;

  // Live session derived metrics
  const sessionKm = sessionMeters / 1000;
  const avgPaceSecPerKm = sessionKm > 0.01 ? elapsedSec / sessionKm : 0;
  const sessionCalories = estimateCalories(sessionMeters, activity, settings.bodyWeightKg);
  const sessionEstimatedSteps =
    mode === 'stride' && strideSteps > 0
      ? strideSteps
      : estimateStepsFromMeters(sessionMeters, settings.strideCm, activity);

  const selectedCar = vehicles.find((v) => v.id === selectedCarId) ?? null;
  const selectedCarStats = selectedCar ? computeVehicleStats(selectedCar, fuelFills) : null;
  const liveDriveFuelUsedL =
    activity === 'drive' && selectedCarStats
      ? sessionKm / Math.max(1, selectedCarStats.avgMileageKmPerL)
      : 0;

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'tracker', label: 'Tracker', icon: <Compass className="w-5 h-5" /> },
    { id: 'route', label: 'Route', icon: <MapIcon className="w-5 h-5" /> },
    { id: 'fuel', label: 'Vehicles', icon: <Car className="w-5 h-5" /> },
    { id: 'history', label: 'History', icon: <History className="w-5 h-5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 md:h-16 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-[#0B0F17]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('tracker')}
            className="text-lg sm:text-xl font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            KiloTrack
          </button>

          {/* Zone 2: 4 concise single-line nav links on desktop */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'border-emerald-600 text-slate-900 dark:border-emerald-400 dark:text-white'
                      : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setIsLogModalOpen(true)}
              className="min-h-[40px] px-4 py-2 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Distance
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-12">
        {/* Milestone toast notification */}
        {milestoneBanner && (
          <div
            role="status"
            className="mb-5 px-4 py-3 rounded-2xl bg-emerald-600 text-white text-sm font-medium flex items-center justify-between shadow-sm"
          >
            <span>{milestoneBanner}</span>
            <button
              type="button"
              onClick={() => setMilestoneBanner(null)}
              className="text-xs underline ml-4 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Global Theft Alert Banner */}
        {theftAlertVehicles.length > 0 && (
          <div className="mb-5 space-y-2" role="alert">
            {theftAlertVehicles.map((car) => (
              <div
                key={`theft_${car.id}`}
                className="px-4 py-3 rounded-2xl border border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 text-xs sm:text-sm">
                  <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>
                    <strong>
                      THEFT ALERT — <span className="font-mono-tabular">{car.carNumber}</span>
                    </strong>{' '}
                    · Thief ran{' '}
                    <span className="font-mono-tabular font-semibold">
                      {formatKm(car.security?.unauthorizedMeters ?? 0, 2)} km
                    </span>
                    {car.security?.lastKnownLat !== undefined &&
                      car.security?.lastKnownLng !== undefined && (
                        <span className="font-mono-tabular">
                          {' '}
                          · {car.security.lastKnownLat.toFixed(4)},{' '}
                          {car.security.lastKnownLng.toFixed(4)}
                        </span>
                      )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCarId(car.id);
                    setActiveTab('fuel');
                  }}
                  className="self-start sm:self-auto min-h-[34px] px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Track Car
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Global Reserve Fuel Warning attached to Car Number */}
        {activeTab !== 'fuel' && reserveAlertVehicles.length > 0 && (
          <div className="mb-5 space-y-2" role="alert">
            {reserveAlertVehicles.map(({ vehicle, stats }) => (
              <div
                key={vehicle.id}
                className={`px-4 py-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                  stats.isCriticalReserve
                    ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-100'
                    : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-100'
                }`}
              >
                <div className="flex items-center gap-2.5 text-xs sm:text-sm">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 ${
                      stats.isCriticalReserve
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <span>
                    <strong>
                      {stats.isCriticalReserve ? 'Critical Low Fuel' : 'Fuel On Reserve'} —{' '}
                      <span className="font-mono-tabular">{vehicle.carNumber}</span>
                    </strong>{' '}
                    ({getFuelLabel(vehicle.fuelType)}) ·{' '}
                    <span className="font-mono-tabular">
                      {stats.currentFuelLiters.toFixed(1)} L left (~
                      {Math.round(stats.estimatedRangeKm)} km)
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCarId(vehicle.id);
                    setActiveTab('fuel');
                  }}
                  className="self-start sm:self-auto min-h-[34px] px-3 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Add Fuel Fill
                </button>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'tracker' && (
          <div className="space-y-6">
            {/* Hero 2-Column Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left Focal Anchor: Kilometer Dial & Controls */}
              <section
                aria-label="Kilometer odometer and session controls"
                className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6 flex flex-col justify-between"
              >
                <div>
                  {/* Mode + Live state bar */}
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                      {(
                        [
                          { id: 'gps', label: 'GPS' },
                          { id: 'stride', label: 'Stride' },
                          { id: 'simulate', label: 'Simulate' },
                        ] as { id: MeasurementMode; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          disabled={trackingState !== 'idle'}
                          onClick={() => setMode(m.id)}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
                            mode === m.id
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          } ${trackingState !== 'idle' && mode !== m.id ? 'opacity-50' : ''}`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Real live status indicator (only shown when actively tracking) */}
                    {trackingState === 'running' ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <span>
                          {mode === 'gps'
                            ? gpsAccuracy
                              ? `GPS ±${gpsAccuracy}m`
                              : 'GPS Active'
                            : mode === 'stride'
                            ? motionListening
                              ? 'Sensor Live'
                              : 'Stride Active'
                            : 'Simulating'}
                        </span>
                      </div>
                    ) : trackingState === 'paused' ? (
                      <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                        Paused
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Ready
                      </span>
                    )}
                  </div>

                  {/* Hero Kilometer Ring */}
                  <GoalRing
                    todayMeters={todayTotalMeters}
                    sessionMeters={sessionMeters}
                    dailyGoalKm={settings.dailyGoalKm}
                    isTracking={trackingState !== 'idle'}
                    showMilesEquivalent={settings.showMilesEquivalent}
                  />

                  {/* Activity selector */}
                  <div className="mt-5 space-y-2.5">
                    <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                      {(['walk', 'run', 'hike', 'cycle', 'drive'] as ActivityType[]).map((act) => (
                        <button
                          key={act}
                          type="button"
                          onClick={() => setActivity(act)}
                          className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            activity === act
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {getActivityLabel(act)}
                        </button>
                      ))}
                    </div>

                    {activity === 'drive' && (
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                        {vehicles.length > 0 ? (
                          <>
                            <span className="text-xs text-slate-600 dark:text-slate-300 shrink-0">
                              Car:
                            </span>
                            <select
                              aria-label="Select car number"
                              value={selectedCarId ?? ''}
                              onChange={(e) => setSelectedCarId(e.target.value)}
                              className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono-tabular text-xs font-semibold text-slate-900 dark:text-white"
                            >
                              {vehicles.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.carNumber} ({getFuelLabel(v.fuelType)} ·{' '}
                                  {v.currentFuelLiters.toFixed(1)} L)
                                </option>
                              ))}
                            </select>
                          </>
                        ) : (
                          <>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              No car number added yet.
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveTab('fuel')}
                              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
                            >
                              Add Car
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Stride manual/calibration controls when in Stride mode */}
                  {mode === 'stride' && (
                    <div className="mt-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-2.5">
                        <span>Stride Calibrator ({settings.strideCm} cm/step)</span>
                        <span className="font-mono-tabular font-semibold">
                          {strideSteps.toLocaleString()} steps
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddStrideSteps(1)}
                          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                        >
                          +1 Step
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddStrideSteps(50)}
                          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                        >
                          +50 Steps
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAddStrideSteps(
                              Math.round(100 / Math.max(0.35, settings.strideCm / 100))
                            )
                          }
                          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono-tabular font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                        >
                          +100 m
                        </button>
                      </div>
                    </div>
                  )}

                  {statusNotice && (
                    <p className="mt-3 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 rounded-xl px-3.5 py-2.5">
                      {statusNotice}
                    </p>
                  )}
                </div>

                {/* Primary Session Action Controls */}
                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                  {trackingState === 'idle' ? (
                    <button
                      type="button"
                      onClick={handleStart}
                      className="w-full min-h-[50px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      Start Measuring Kilometers
                    </button>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        {trackingState === 'running' ? (
                          <button
                            type="button"
                            onClick={handlePause}
                            className="min-h-[48px] rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-sm inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
                          >
                            <Pause className="w-4 h-4 fill-current" />
                            Pause
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleStart}
                            className="min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                          >
                            <Play className="w-4 h-4 fill-current" />
                            Resume
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleFinishAndSave}
                          className="min-h-[48px] rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                          Finish & Save
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={handleManualSplit}
                          disabled={sessionMeters <= lastSplitMetersRef.current + 5}
                          className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          Mark Split
                        </button>
                        <button
                          type="button"
                          onClick={handleDiscard}
                          className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-500 dark:text-slate-400 inline-flex items-center justify-center gap-1.5 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50/60 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Discard
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Right Telemetry & Route Panel */}
              <div className="lg:col-span-7 flex flex-col gap-6">
                {/* 4-column Live Telemetry Strip */}
                <section
                  aria-label="Current session telemetry"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-3"
                >
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Session Time
                    </div>
                    <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                      {formatDuration(elapsedSec)}
                    </div>
                    <div className="mt-0.5 text-xs font-mono-tabular text-slate-400 dark:text-slate-500">
                      {formatMeters(sessionMeters)}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Avg Pace
                    </div>
                    <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                      {formatPace(avgPaceSecPerKm)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      min / km
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Live Speed
                    </div>
                    <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                      {currentSpeedKmh.toFixed(1)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      km / h
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {activity === 'drive'
                        ? 'Est. Fuel Used'
                        : activity === 'cycle'
                        ? 'Energy'
                        : 'Est. Steps'}
                    </div>
                    <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                      {activity === 'drive'
                        ? `${liveDriveFuelUsedL.toFixed(2)} L`
                        : activity === 'cycle'
                        ? sessionCalories
                        : sessionEstimatedSteps.toLocaleString()}
                    </div>
                    <div className="mt-0.5 text-xs font-mono-tabular text-slate-400 dark:text-slate-500">
                      {activity === 'drive'
                        ? selectedCarStats
                          ? `${selectedCarStats.avgMileageKmPerL.toFixed(1)} km/L`
                          : 'No car selected'
                        : `${sessionCalories} kcal`}
                    </div>
                  </div>
                </section>

                {/* Route Visualizer Card */}
                <section className="flex-1 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Live Kilometer Route
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Automatically marks 1 km milestones along your path.
                      </p>
                    </div>
                    {trackingState === 'idle' && points.length === 0 && (
                      <button
                        type="button"
                        onClick={handleStartDemoWalk}
                        className="min-h-[36px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Simulate Walk
                      </button>
                    )}
                  </div>

                  <RouteVisualizer
                    points={points}
                    isTracking={trackingState === 'running'}
                  />

                  {/* Splits Strip */}
                  {splits.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                        Kilometer Splits
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {splits.map((split) => (
                          <div
                            key={split.kmNumber}
                            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between text-xs font-mono-tabular"
                          >
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {split.kmNumber} km
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {formatPace(split.paceSecPerKm)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* Install / Shortcut Prompt (auto-hides when installed) */}
            <PWAInstallButton variant="card" />

            {/* 7-Day Bar Chart */}
            <WeeklyBarChart
              sessions={sessions}
              activeSessionMeters={sessionMeters}
              dailyGoalKm={settings.dailyGoalKm}
              selectedDateKey={selectedDateKey}
              onSelectDate={setSelectedDateKey}
            />

            {/* History Preview */}
            <SessionHistory
              sessions={sessions}
              selectedDateKey={selectedDateKey}
              onClearDateFilter={() => setSelectedDateKey('all')}
              onDeleteSession={(id) => {
                setSessions((prev) => prev.filter((s) => s.id !== id));
                const uid = rootDocReadyUidRef.current;
                if (uid) {
                  void runCloudWrite(() => deleteSessionFromCloud(uid, id));
                }
              }}
              onStartDemoWalk={handleStartDemoWalk}
            />
          </div>
        )}

        {activeTab === 'route' && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
                <div>
                  <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                    Route Telemetry
                  </h1>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    <span>{formatKm(sessionMeters, 2)} km current session</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(elapsedSec)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{splits.length} splits</span>
                  </div>
                </div>

                {trackingState === 'idle' ? (
                  <button
                    type="button"
                    onClick={handleStartDemoWalk}
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Start Walk Simulation
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleFinishAndSave}
                    className="min-h-[44px] px-5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Finish & Save Session
                  </button>
                )}
              </div>

              <RouteVisualizer
                points={points}
                isTracking={trackingState === 'running'}
              />

              {splits.length > 0 && (
                <div className="mt-6">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                    Recorded Splits
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 pr-4 font-medium">Split</th>
                          <th className="py-2.5 pr-4 font-medium">Split Time</th>
                          <th className="py-2.5 pr-4 font-medium">Pace (/km)</th>
                          <th className="py-2.5 font-medium">Total Elapsed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono-tabular">
                        {splits.map((s) => (
                          <tr key={s.kmNumber}>
                            <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-white">
                              Km {s.kmNumber}
                            </td>
                            <td className="py-2.5 pr-4 text-slate-700 dark:text-slate-300">
                              {formatDuration(s.splitDurationSec)}
                            </td>
                            <td className="py-2.5 pr-4 text-emerald-700 dark:text-emerald-400 font-medium">
                              {formatPace(s.paceSecPerKm)} /km
                            </td>
                            <td className="py-2.5 text-slate-500 dark:text-slate-400">
                              {formatDuration(s.totalDurationSec)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'fuel' && (
          <FuelManagerView
            vehicles={vehicles}
            selectedCarId={selectedCarId}
            onSelectCar={(id) => setSelectedCarId(id)}
            onAddVehicle={(car) => {
              setVehicles((prev) => [...prev, car]);
              setSelectedCarId(car.id);
              setMilestoneBanner(`Added car ${car.carNumber}`);
              const uid = rootDocReadyUidRef.current;
              if (uid) {
                void runCloudWrite(() => saveVehicleToCloud(uid, car));
              }
            }}
            onUpdateVehicle={(updated) => {
              setVehicles((prev) =>
                prev.map((v) => (v.id === updated.id ? updated : v))
              );
              setMilestoneBanner(`Updated tank settings for ${updated.carNumber}`);
              const uid = rootDocReadyUidRef.current;
              if (uid) {
                void runCloudWrite(() => updateVehicleTankInCloud(uid, updated));
              }
            }}
            onDeleteVehicle={(carId) => {
              const fillsToDelete = fuelFillsRef.current.filter((f) => f.carId === carId);
              setVehicles((prev) => {
                const next = prev.filter((v) => v.id !== carId);
                if (selectedCarId === carId) {
                  setSelectedCarId(next[0]?.id ?? null);
                }
                return next;
              });
              setFuelFills((prev) => prev.filter((f) => f.carId !== carId));
              const uid = rootDocReadyUidRef.current;
              if (uid) {
                void runCloudWrite(async () => {
                  for (const fill of fillsToDelete) {
                    await deleteFuelFillFromCloud(uid, fill.id);
                  }
                  await deleteVehicleFromCloud(uid, carId);
                });
              }
            }}
            fuelFills={fuelFills}
            onAddFuelFill={(entry, nextFuelLiters, nextOdoKm) => {
              const targetCar = vehiclesRef.current.find((v) => v.id === entry.carId);
              const updatedCar = targetCar
                ? {
                    ...targetCar,
                    currentFuelLiters: nextFuelLiters,
                    lastOdometerKm:
                      nextOdoKm !== undefined ? nextOdoKm : targetCar.lastOdometerKm,
                  }
                : null;
              setFuelFills((prev) => [entry, ...prev]);
              if (updatedCar) {
                setVehicles((prev) =>
                  prev.map((v) => (v.id === entry.carId ? updatedCar : v))
                );
              }
              setMilestoneBanner(
                entry.mileageKmPerL !== null
                  ? `Saved ${entry.litersAdded.toFixed(1)} L ${getFuelLabel(entry.fuelType)} for ${entry.carNumber} · ${entry.mileageKmPerL.toFixed(1)} km/L`
                  : `Saved ${entry.litersAdded.toFixed(1)} L ${getFuelLabel(entry.fuelType)} for ${entry.carNumber}`
              );
              const uid = rootDocReadyUidRef.current;
              if (uid) {
                void runCloudWrite(async () => {
                  await saveFuelFillToCloud(uid, entry);
                  if (updatedCar) {
                    await updateVehicleTankInCloud(uid, updatedCar);
                  }
                });
              }
            }}
            onDeleteFuelFill={(fillId) => {
              setFuelFills((prev) => prev.filter((f) => f.id !== fillId));
              const uid = rootDocReadyUidRef.current;
              if (uid) {
                void runCloudWrite(() => deleteFuelFillFromCloud(uid, fillId));
              }
            }}
            simulatingTheftCarId={simulatingTheftCarId}
            theftGpsError={theftGpsError}
            onArmTheftWatch={handleArmTheftWatch}
            onDisarmTheftWatch={handleDisarmTheftWatch}
            onToggleTheftSimulation={handleToggleTheftSimulation}
            onTriggerManualStolenAlert={handleTriggerManualStolenAlert}
            authUser={authUser}
            authReady={authReady}
            syncStatus={syncStatus}
            syncError={syncError}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
          />
        )}

        {activeTab === 'history' && (
          <div className="space-y-6">
            <WeeklyBarChart
              sessions={sessions}
              activeSessionMeters={sessionMeters}
              dailyGoalKm={settings.dailyGoalKm}
              selectedDateKey={selectedDateKey}
              onSelectDate={setSelectedDateKey}
            />
            <SessionHistory
              sessions={sessions}
              selectedDateKey={selectedDateKey}
              onClearDateFilter={() => setSelectedDateKey('all')}
              onDeleteSession={(id) => {
                setSessions((prev) => prev.filter((s) => s.id !== id));
                const uid = rootDocReadyUidRef.current;
                if (uid) {
                  void runCloudWrite(() => deleteSessionFromCloud(uid, id));
                }
              }}
              onStartDemoWalk={handleStartDemoWalk}
            />
          </div>
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onClearAllSessions={() => {
              const idsToDelete = sessionsRef.current.map((s) => s.id);
              setSessions([]);
              const uid = rootDocReadyUidRef.current;
              if (uid && idsToDelete.length > 0) {
                void runCloudWrite(async () => {
                  for (const sid of idsToDelete) {
                    await deleteSessionFromCloud(uid, sid);
                  }
                });
              }
            }}
            sessionCount={sessions.length}
            authUser={authUser}
            authReady={authReady}
            syncStatus={syncStatus}
            syncError={syncError}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (Thumb-Zone Navigation, <= 15% sticky cap with top bar) */}
      <nav
        aria-label="Primary mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                isActive
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="text-[10px] tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />

      {/* Manual Distance Logger Modal */}
      <LogDistanceModal
        isOpen={isLogModalOpen}
        onClose={() => setIsLogModalOpen(false)}
        settings={settings}
        vehicles={vehicles}
        defaultCarId={selectedCarId}
        onSaveSession={(newSess) => {
          setSessions((prev) => [newSess, ...prev]);
          const uid = rootDocReadyUidRef.current;
          if (uid) {
            void runCloudWrite(() => saveSessionToCloud(uid, newSess));
          }
          if (newSess.carId) {
            applyDriveFuelDeduction(newSess.carId, newSess.distanceMeters);
          } else {
            setMilestoneBanner(
              `Logged ${formatKm(newSess.distanceMeters, 2)} km ${getActivityLabel(newSess.activity).toLowerCase()}`
            );
          }
        }}
      />
    </div>
  );
}
