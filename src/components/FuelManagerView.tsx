import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Car,
  Download,
  Fuel,
  Gauge,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { FuelFillEntry, FuelType, Vehicle } from '../types/tracker';
import {
  computeVehicleStats,
  exportFuelFillsToCsv,
  getFuelLabel,
  toLocalDateKey,
} from '../utils/distance';
import { CloudSyncCard } from './CloudSyncCard';
import { TheftWatchPanel } from './TheftWatchPanel';

interface FuelManagerViewProps {
  vehicles: Vehicle[];
  selectedCarId: string | null;
  onSelectCar: (carId: string) => void;
  onAddVehicle: (vehicle: Vehicle) => void;
  onUpdateVehicle: (vehicle: Vehicle) => void;
  onDeleteVehicle: (carId: string) => void;
  fuelFills: FuelFillEntry[];
  onAddFuelFill: (fill: FuelFillEntry, nextFuelLiters: number, nextOdoKm?: number) => void;
  onDeleteFuelFill: (fillId: string) => void;
  simulatingTheftCarId: string | null;
  theftGpsError: string | null;
  onArmTheftWatch: (carId: string, radiusMeters: number) => void;
  onDisarmTheftWatch: (carId: string, recoveryOdometerKm?: number) => void;
  onToggleTheftSimulation: (carId: string) => void;
  onTriggerManualStolenAlert: (carId: string) => void;
  authUser: User | null;
  authReady: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  syncError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const FuelManagerView: React.FC<FuelManagerViewProps> = ({
  vehicles,
  selectedCarId,
  onSelectCar,
  onAddVehicle,
  onUpdateVehicle,
  onDeleteVehicle,
  fuelFills,
  onAddFuelFill,
  onDeleteFuelFill,
  simulatingTheftCarId,
  theftGpsError,
  onArmTheftWatch,
  onDisarmTheftWatch,
  onToggleTheftSimulation,
  onTriggerManualStolenAlert,
  authUser,
  authReady,
  syncStatus,
  syncError,
  onSignIn,
  onSignOut,
}) => {
  const [showAddCarForm, setShowAddCarForm] = useState(vehicles.length === 0);
  const [carNumberInput, setCarNumberInput] = useState('');
  const [carLabelInput, setCarLabelInput] = useState('');
  const [carFuelType, setCarFuelType] = useState<FuelType>('petrol');
  const [tankCapacityInput, setTankCapacityInput] = useState('45');
  const [reserveInput, setReserveInput] = useState('6');
  const [initialFuelInput, setInitialFuelInput] = useState('15');
  const [initialOdoInput, setInitialOdoInput] = useState('12000');
  const [defaultMileageInput, setDefaultMileageInput] = useState('16');
  const [carFormError, setCarFormError] = useState('');

  // Fill form state
  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedCarId) ?? vehicles[0] ?? null,
    [vehicles, selectedCarId]
  );

  const [fillFuelType, setFillFuelType] = useState<FuelType>('petrol');
  const [litersInput, setLitersInput] = useState('20');
  const [distanceMode, setDistanceMode] = useState<'km' | 'odometer'>('km');
  const [kmDrivenInput, setKmDrivenInput] = useState('320');
  const [odometerInput, setOdometerInput] = useState('');
  const [costInput, setCostInput] = useState('');
  const [isFullTank, setIsFullTank] = useState(false);
  const [fillDateKey, setFillDateKey] = useState(toLocalDateKey());
  const [fillNote, setFillNote] = useState('');
  const [fillError, setFillError] = useState('');

  // Inline edit tank/reserve & delete confirmations
  const [editingTank, setEditingTank] = useState(false);
  const [editFuelLevel, setEditFuelLevel] = useState('');
  const [editReserveLevel, setEditReserveLevel] = useState('');
  const [confirmDeleteCarId, setConfirmDeleteCarId] = useState<string | null>(null);
  const [confirmDeleteFillId, setConfirmDeleteFillId] = useState<string | null>(null);
  const [historyScope, setHistoryScope] = useState<'selected' | 'all'>('selected');

  useEffect(() => {
    if (vehicles.length === 0) {
      setShowAddCarForm(true);
    }
  }, [vehicles.length]);

  useEffect(() => {
    if (selectedVehicle) {
      setFillFuelType(selectedVehicle.fuelType);
      setOdometerInput(
        selectedVehicle.lastOdometerKm > 0
          ? String(selectedVehicle.lastOdometerKm + 300)
          : ''
      );
      setEditFuelLevel(selectedVehicle.currentFuelLiters.toFixed(1));
      setEditReserveLevel(selectedVehicle.reserveThresholdLiters.toFixed(1));
      setEditingTank(false);
    }
  }, [selectedVehicle?.id]);

  // All vehicles currently on reserve
  const reserveWarnings = useMemo(() => {
    return vehicles
      .map((v) => ({
        vehicle: v,
        stats: computeVehicleStats(v, fuelFills),
      }))
      .filter((item) => item.stats.isOnReserve);
  }, [vehicles, fuelFills]);

  const selectedStats = useMemo(() => {
    if (!selectedVehicle) return null;
    return computeVehicleStats(selectedVehicle, fuelFills);
  }, [selectedVehicle, fuelFills]);

  const handleCreateCar = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedPlate = carNumberInput.trim().toUpperCase();
    if (cleanedPlate.length < 3) {
      setCarFormError('Enter a valid car number (e.g., MH 12 AB 4567).');
      return;
    }

    const tankCap = parseFloat(tankCapacityInput);
    const reserve = parseFloat(reserveInput);
    const initialFuel = parseFloat(initialFuelInput);
    const initialOdo = parseFloat(initialOdoInput);
    const baseMileage = parseFloat(defaultMileageInput);

    if (!Number.isFinite(tankCap) || tankCap <= 5 || tankCap > 200) {
      setCarFormError('Tank capacity must be between 5 and 200 litres.');
      return;
    }
    if (!Number.isFinite(reserve) || reserve < 1 || reserve >= tankCap) {
      setCarFormError('Reserve level must be at least 1 L and less than tank capacity.');
      return;
    }

    const clampedFuel = Number.isFinite(initialFuel)
      ? Math.max(0, Math.min(tankCap, initialFuel))
      : reserve + 5;

    const newVehicle: Vehicle = {
      id: `car_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      carNumber: cleanedPlate,
      label: carLabelInput.trim() || undefined,
      fuelType: carFuelType,
      tankCapacityLiters: tankCap,
      reserveThresholdLiters: reserve,
      currentFuelLiters: clampedFuel,
      lastOdometerKm: Number.isFinite(initialOdo) && initialOdo >= 0 ? initialOdo : 0,
      defaultMileageKmPerL:
        Number.isFinite(baseMileage) && baseMileage > 0 ? baseMileage : 15,
      createdAt: Date.now(),
    };

    onAddVehicle(newVehicle);
    setCarNumberInput('');
    setCarLabelInput('');
    setCarFormError('');
    setShowAddCarForm(false);
  };

  // Live calculated mileage preview for fill form
  const previewLiters = parseFloat(litersInput);
  const previewDistKm =
    distanceMode === 'km'
      ? parseFloat(kmDrivenInput)
      : selectedVehicle
      ? parseFloat(odometerInput) - selectedVehicle.lastOdometerKm
      : NaN;
  const previewMileage =
    Number.isFinite(previewLiters) &&
    previewLiters > 0 &&
    Number.isFinite(previewDistKm) &&
    previewDistKm > 0
      ? previewDistKm / previewLiters
      : null;

  const handleSubmitFill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    setFillError('');

    const liters = parseFloat(litersInput);
    if (!Number.isFinite(liters) || liters <= 0 || liters > selectedVehicle.tankCapacityLiters * 1.5) {
      setFillError('Enter a valid number of litres added.');
      return;
    }

    let distanceKm = 0;
    let nextOdometer: number | undefined;

    if (distanceMode === 'odometer') {
      const odo = parseFloat(odometerInput);
      if (!Number.isFinite(odo) || odo < selectedVehicle.lastOdometerKm) {
        setFillError(
          `Odometer must be at least ${selectedVehicle.lastOdometerKm.toLocaleString()} km.`
        );
        return;
      }
      distanceKm = odo - selectedVehicle.lastOdometerKm;
      nextOdometer = odo;
    } else {
      const dist = parseFloat(kmDrivenInput);
      if (!Number.isFinite(dist) || dist < 0) {
        setFillError('Enter valid kilometers driven (0 or greater).');
        return;
      }
      distanceKm = dist;
      nextOdometer =
        selectedVehicle.lastOdometerKm > 0
          ? selectedVehicle.lastOdometerKm + dist
          : undefined;
    }

    const totalCost = parseFloat(costInput);
    const mileageKmPerL = distanceKm > 0 ? distanceKm / liters : null;

    const [y, m, d] = fillDateKey.split('-').map(Number);
    const now = new Date();
    const timestamp = new Date(
      y,
      (m || 1) - 1,
      d || 1,
      now.getHours(),
      now.getMinutes()
    ).getTime();

    const entry: FuelFillEntry = {
      id: `fill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      carId: selectedVehicle.id,
      carNumber: selectedVehicle.carNumber,
      fuelType: fillFuelType,
      dateKey: fillDateKey,
      timestamp,
      litersAdded: liters,
      totalCost: Number.isFinite(totalCost) && totalCost > 0 ? totalCost : undefined,
      odometerKm: nextOdometer,
      distanceSinceLastKm: distanceKm,
      mileageKmPerL,
      isFullTank,
      note: fillNote.trim() || undefined,
    };

    const nextFuelLiters = isFullTank
      ? selectedVehicle.tankCapacityLiters
      : Math.min(
          selectedVehicle.tankCapacityLiters,
          selectedVehicle.currentFuelLiters + liters
        );

    onAddFuelFill(entry, nextFuelLiters, nextOdometer);
    setFillNote('');
    setCostInput('');
    if (nextOdometer !== undefined) {
      setOdometerInput(String(Math.round(nextOdometer + 300)));
    }
  };

  const handleSaveTankAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    const nextFuel = parseFloat(editFuelLevel);
    const nextRes = parseFloat(editReserveLevel);
    if (!Number.isFinite(nextFuel) || nextFuel < 0 || nextFuel > selectedVehicle.tankCapacityLiters) {
      return;
    }
    if (!Number.isFinite(nextRes) || nextRes < 0.5 || nextRes >= selectedVehicle.tankCapacityLiters) {
      return;
    }
    onUpdateVehicle({
      ...selectedVehicle,
      currentFuelLiters: nextFuel,
      reserveThresholdLiters: nextRes,
    });
    setEditingTank(false);
  };

  const displayedFills = useMemo(() => {
    const list =
      historyScope === 'selected' && selectedVehicle
        ? fuelFills.filter((f) => f.carId === selectedVehicle.id)
        : fuelFills;
    return [...list].sort((a, b) => b.timestamp - a.timestamp);
  }, [fuelFills, historyScope, selectedVehicle]);

  return (
    <div className="space-y-6">
      {/* Active Reserve Fuel Warnings attached to Car Numbers */}
      {reserveWarnings.length > 0 && (
        <div className="space-y-3" role="alert">
          {reserveWarnings.map(({ vehicle, stats }) => (
            <div
              key={vehicle.id}
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                stats.isCriticalReserve
                  ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-100'
                  : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-100'
              }`}
            >
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    stats.isCriticalReserve
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
                <div>
                  <div className="text-sm font-semibold">
                    {stats.isCriticalReserve
                      ? `Critical Low Fuel — ${vehicle.carNumber}`
                      : `Fuel On Reserve — ${vehicle.carNumber}`}
                    {vehicle.label ? ` (${vehicle.label})` : ''}
                  </div>
                  <div className="mt-0.5 text-xs opacity-90 font-mono-tabular">
                    {getFuelLabel(vehicle.fuelType)} · {stats.currentFuelLiters.toFixed(1)} L left
                    (Reserve threshold {vehicle.reserveThresholdLiters.toFixed(1)} L) · ~
                    {Math.round(stats.estimatedRangeKm)} km range remaining
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectCar(vehicle.id)}
                className="min-h-[40px] px-4 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                Refuel {vehicle.carNumber}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Garage / Car Number Switcher */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Vehicle Fuel &amp; Mileage
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Track petrol or diesel fills, km/L mileage, and reserve warnings per car number.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAddCarForm((prev) => !prev)}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showAddCarForm && vehicles.length > 0 ? (
              <>
                <X className="w-3.5 h-3.5" /> Close Form
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" /> Add Car Number
              </>
            )}
          </button>
        </div>

        {/* Car selection tabs */}
        {vehicles.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {vehicles.map((car) => {
              const cStats = computeVehicleStats(car, fuelFills);
              const isSelected = selectedVehicle?.id === car.id;
              return (
                <button
                  key={car.id}
                  type="button"
                  onClick={() => onSelectCar(car.id)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-left transition-colors flex items-center gap-2.5 cursor-pointer ${
                    isSelected
                      ? 'border-emerald-600 bg-emerald-50/70 text-slate-900 dark:border-emerald-400 dark:bg-emerald-950/40 dark:text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Car className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
                  <div>
                    <div className="text-xs font-mono-tabular font-bold leading-tight">
                      {car.carNumber}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                      {getFuelLabel(car.fuelType)} ·{' '}
                      <span
                        className={
                          cStats.isOnReserve
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : ''
                        }
                      >
                        {cStats.isOnReserve
                          ? `Reserve (${cStats.currentFuelLiters.toFixed(1)} L)`
                          : `${cStats.currentFuelLiters.toFixed(1)} L`}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Register Car Form */}
        {showAddCarForm && (
          <form
            onSubmit={handleCreateCar}
            className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800/80 space-y-4"
          >
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Register Car by Number
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="car-number-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Car Number (Plate)
                </label>
                <input
                  id="car-number-input"
                  type="text"
                  required
                  placeholder="MH 12 AB 4567"
                  value={carNumberInput}
                  onChange={(e) => setCarNumberInput(e.target.value.toUpperCase())}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm font-semibold uppercase text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label
                  htmlFor="car-label-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Car Model / Name (optional)
                </label>
                <input
                  id="car-label-input"
                  type="text"
                  placeholder="Swift, Creta, Civic..."
                  value={carLabelInput}
                  onChange={(e) => setCarLabelInput(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Fuel Type
                </span>
                <div className="grid grid-cols-2 h-11 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  {(['petrol', 'diesel'] as FuelType[]).map((ft) => (
                    <button
                      key={ft}
                      type="button"
                      onClick={() => {
                        setCarFuelType(ft);
                        setDefaultMileageInput(ft === 'diesel' ? '18' : '15');
                      }}
                      className={`rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        carFuelType === ft
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {getFuelLabel(ft)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label
                  htmlFor="tank-cap"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Tank Size (L)
                </label>
                <input
                  id="tank-cap"
                  type="number"
                  min="10"
                  max="200"
                  step="1"
                  value={tankCapacityInput}
                  onChange={(e) => setTankCapacityInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label
                  htmlFor="reserve-level"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Reserve Warn (L)
                </label>
                <input
                  id="reserve-level"
                  type="number"
                  min="1"
                  max="50"
                  step="0.5"
                  value={reserveInput}
                  onChange={(e) => setReserveInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label
                  htmlFor="initial-fuel"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Fuel Now (L)
                </label>
                <input
                  id="initial-fuel"
                  type="number"
                  min="0"
                  max="200"
                  step="0.5"
                  value={initialFuelInput}
                  onChange={(e) => setInitialFuelInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label
                  htmlFor="initial-odo"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Odometer (km)
                </label>
                <input
                  id="initial-odo"
                  type="number"
                  min="0"
                  step="1"
                  value={initialOdoInput}
                  onChange={(e) => setInitialOdoInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label
                  htmlFor="baseline-mileage"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Est. km/L
                </label>
                <input
                  id="baseline-mileage"
                  type="number"
                  min="2"
                  max="60"
                  step="0.5"
                  value={defaultMileageInput}
                  onChange={(e) => setDefaultMileageInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {carFormError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {carFormError}
              </p>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Save Car
              </button>
              {vehicles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddCarForm(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}
      </section>

      {selectedVehicle && selectedStats && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Selected Car Fuel Gauge & Mileage Stats */}
          <section className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6 flex flex-col justify-between space-y-5">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Active Vehicle · {getFuelLabel(selectedVehicle.fuelType)}
                  </div>
                  <h2 className="mt-0.5 text-2xl font-display font-bold font-mono-tabular text-slate-900 dark:text-white">
                    {selectedVehicle.carNumber}
                  </h2>
                  {selectedVehicle.label && (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedVehicle.label}
                    </div>
                  )}
                </div>

                {confirmDeleteCarId === selectedVehicle.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteVehicle(selectedVehicle.id);
                        setConfirmDeleteCarId(null);
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCarId(null)}
                      className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCarId(selectedVehicle.id)}
                    aria-label={`Remove ${selectedVehicle.carNumber}`}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Tank Fuel Level Gauge with Reserve Line */}
              <div className="mt-6 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Tank Level ({selectedStats.fuelPercent}%)
                  </span>
                  <span
                    className={`font-semibold ${
                      selectedStats.isCriticalReserve
                        ? 'text-rose-600 dark:text-rose-400'
                        : selectedStats.isOnReserve
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {selectedStats.isCriticalReserve
                      ? 'Critical Low'
                      : selectedStats.isOnReserve
                      ? 'On Reserve'
                      : 'Normal'}
                  </span>
                </div>

                <div className="relative h-4 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      selectedStats.isCriticalReserve
                        ? 'bg-rose-600'
                        : selectedStats.isOnReserve
                        ? 'bg-amber-500'
                        : 'bg-emerald-600 dark:bg-emerald-400'
                    }`}
                    style={{ width: `${selectedStats.fuelPercent}%` }}
                  />
                  {/* Reserve threshold marker */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white"
                    style={{
                      left: `${Math.min(
                        98,
                        (selectedVehicle.reserveThresholdLiters /
                          selectedVehicle.tankCapacityLiters) *
                          100
                      )}%`,
                    }}
                    title={`Reserve threshold: ${selectedVehicle.reserveThresholdLiters} L`}
                  />
                </div>

                <div className="mt-2 flex items-center justify-between text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                  <span>
                    {selectedStats.currentFuelLiters.toFixed(1)} /{' '}
                    {selectedVehicle.tankCapacityLiters.toFixed(0)} L
                  </span>
                  <span>
                    Reserve at {selectedVehicle.reserveThresholdLiters.toFixed(1)} L
                  </span>
                </div>
              </div>

              {/* 4 KPI cards */}
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Avg Mileage
                  </div>
                  <div className="mt-1 font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
                    {selectedStats.avgMileageKmPerL.toFixed(1)}
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1">
                      km/L
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Last Fill
                  </div>
                  <div className="mt-1 font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
                    {selectedStats.lastFillMileageKmPerL !== null
                      ? selectedStats.lastFillMileageKmPerL.toFixed(1)
                      : '--'}
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1">
                      km/L
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Est. Range Left
                  </div>
                  <div className="mt-1 font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
                    {Math.round(selectedStats.estimatedRangeKm).toLocaleString()}
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1">
                      km
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Odometer
                  </div>
                  <div className="mt-1 font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
                    {Math.round(selectedVehicle.lastOdometerKm).toLocaleString()}
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1">
                      km
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Adjust tank or reserve threshold inline */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
              {editingTank ? (
                <form onSubmit={handleSaveTankAdjustment} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Current Fuel (L)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max={selectedVehicle.tankCapacityLiters}
                        value={editFuelLevel}
                        onChange={(e) => setEditFuelLevel(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Reserve Warn (L)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max={selectedVehicle.tankCapacityLiters - 1}
                        value={editReserveLevel}
                        onChange={(e) => setEditReserveLevel(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="min-h-[38px] px-4 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
                    >
                      Save Gauge
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTank(false)}
                      className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingTank(true)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Adjust Tank Level or Reserve Threshold
                </button>
              )}
            </div>
          </section>

          {/* Right: Add Petrol / Diesel Fill Form */}
          <section className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6">
            <div className="flex items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Add Diesel / Petrol Fill
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Attached to <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">{selectedVehicle.carNumber}</span> · Computes km per litre automatically
                </p>
              </div>
              <Fuel className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            </div>

            <form onSubmit={handleSubmitFill} className="space-y-4">
              {/* Fuel type + Litres */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Fuel Type
                  </span>
                  <div className="grid grid-cols-2 h-11 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                    {(['petrol', 'diesel'] as FuelType[]).map((ft) => (
                      <button
                        key={ft}
                        type="button"
                        onClick={() => setFillFuelType(ft)}
                        className={`rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          fillFuelType === ft
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {getFuelLabel(ft)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="fill-liters"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Litres Added (L)
                  </label>
                  <input
                    id="fill-liters"
                    type="number"
                    min="0.1"
                    step="0.01"
                    required
                    value={litersInput}
                    onChange={(e) => setLitersInput(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-base font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Distance driven or Odometer */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Distance Covered for Mileage (km/L)
                  </span>
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 self-start">
                    <button
                      type="button"
                      onClick={() => setDistanceMode('km')}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        distanceMode === 'km'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Km Driven
                    </button>
                    <button
                      type="button"
                      onClick={() => setDistanceMode('odometer')}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        distanceMode === 'odometer'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Odometer
                    </button>
                  </div>
                </div>

                {distanceMode === 'km' ? (
                  <div>
                    <label
                      htmlFor="fill-km-driven"
                      className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Kilometers driven since last fill
                    </label>
                    <input
                      id="fill-km-driven"
                      type="number"
                      min="0"
                      step="0.1"
                      value={kmDrivenInput}
                      onChange={(e) => setKmDrivenInput(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="fill-odometer"
                      className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Current Odometer (Last: {selectedVehicle.lastOdometerKm.toLocaleString()} km)
                    </label>
                    <input
                      id="fill-odometer"
                      type="number"
                      min={selectedVehicle.lastOdometerKm}
                      step="0.1"
                      value={odometerInput}
                      onChange={(e) => setOdometerInput(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <Gauge className="w-3.5 h-3.5" />
                    Calculated Mileage
                  </span>
                  <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                    {previewMileage !== null
                      ? `${previewMileage.toFixed(2)} km / L`
                      : 'Enter km & litres'}
                  </span>
                </div>
              </div>

              {/* Cost, Date, Note */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="fill-cost"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Total Cost (optional)
                  </label>
                  <input
                    id="fill-cost"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="2000"
                    value={costInput}
                    onChange={(e) => setCostInput(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fill-date"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Date
                  </label>
                  <input
                    id="fill-date"
                    type="date"
                    value={fillDateKey}
                    max={toLocalDateKey()}
                    onChange={(e) => setFillDateKey(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fill-note"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Station / Note
                  </label>
                  <input
                    id="fill-note"
                    type="text"
                    maxLength={60}
                    placeholder="Highway pump..."
                    value={fillNote}
                    onChange={(e) => setFillNote(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isFullTank}
                  onChange={(e) => setIsFullTank(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-600"
                />
                <span>
                  Filled to full tank (sets tank gauge to {selectedVehicle.tankCapacityLiters} L)
                </span>
              </label>

              {fillError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {fillError}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
              >
                Save {getFuelLabel(fillFuelType)} Fill for {selectedVehicle.carNumber}
              </button>
            </form>
          </section>
        </div>
      )}

      <CloudSyncCard
        compact
        user={authUser}
        authReady={authReady}
        syncStatus={syncStatus}
        syncError={syncError}
        onSignIn={onSignIn}
        onSignOut={onSignOut}
      />

      {selectedVehicle && selectedStats && (
        <TheftWatchPanel
          vehicle={selectedVehicle}
          avgMileageKmPerL={selectedStats.avgMileageKmPerL}
          isSimulatingTheft={simulatingTheftCarId === selectedVehicle.id}
          theftGpsError={theftGpsError}
          onArmTheftWatch={onArmTheftWatch}
          onDisarmTheftWatch={onDisarmTheftWatch}
          onToggleTheftSimulation={onToggleTheftSimulation}
          onTriggerManualStolenAlert={onTriggerManualStolenAlert}
        />
      )}

      {/* Fuel Fill Log */}
      {vehicles.length > 0 && (
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Fuel &amp; Mileage History
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                {displayedFills.length} recorded fills
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {vehicles.length > 1 && selectedVehicle && (
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setHistoryScope('selected')}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      historyScope === 'selected'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {selectedVehicle.carNumber}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryScope('all')}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      historyScope === 'all'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    All Cars
                  </button>
                </div>
              )}

              {displayedFills.length > 0 && (
                <button
                  type="button"
                  onClick={() => exportFuelFillsToCsv(displayedFills)}
                  className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              )}
            </div>
          </div>

          {displayedFills.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No petrol or diesel fills recorded yet. Add your first fill above to start tracking km/L mileage.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {displayedFills.map((fill) => (
                <div
                  key={fill.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono-tabular text-lg font-bold text-slate-900 dark:text-white">
                        {fill.litersAdded.toFixed(2)} L
                      </span>
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        {getFuelLabel(fill.fuelType)}
                      </span>
                      {fill.mileageKmPerL !== null && (
                        <span className="font-mono-tabular text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                          {fill.mileageKmPerL.toFixed(2)} km/L
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                      <span>{fill.carNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>{fill.dateKey}</span>
                      {fill.distanceSinceLastKm > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{fill.distanceSinceLastKm.toFixed(1)} km driven</span>
                        </>
                      )}
                      {fill.odometerKm !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Odo {Math.round(fill.odometerKm).toLocaleString()} km</span>
                        </>
                      )}
                      {fill.totalCost !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Cost {fill.totalCost.toLocaleString()}</span>
                        </>
                      )}
                      {fill.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">{fill.note}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {confirmDeleteFillId === fill.id ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteFuelFill(fill.id);
                          setConfirmDeleteFillId(null);
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFillId(null)}
                        className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteFillId(fill.id)}
                      aria-label="Delete fuel entry"
                      className="self-start sm:self-center min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
