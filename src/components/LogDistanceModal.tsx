import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { ActivityType, DistanceSession, TrackerSettings, Vehicle } from '../types/tracker';
import {
  estimateCalories,
  estimateStepsFromMeters,
  toLocalDateKey,
} from '../utils/distance';

interface LogDistanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: TrackerSettings;
  vehicles: Vehicle[];
  defaultCarId: string | null;
  onSaveSession: (session: DistanceSession) => void;
}

export const LogDistanceModal: React.FC<LogDistanceModalProps> = ({
  isOpen,
  onClose,
  settings,
  vehicles,
  defaultCarId,
  onSaveSession,
}) => {
  const [unit, setUnit] = useState<'km' | 'm'>('km');
  const [distanceInput, setDistanceInput] = useState('2.00');
  const [minutesInput, setMinutesInput] = useState('22');
  const [activity, setActivity] = useState<ActivityType>(settings.defaultActivity);
  const [selectedCarId, setSelectedCarId] = useState<string>(defaultCarId ?? '');
  const [dateKey, setDateKey] = useState(toLocalDateKey());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setActivity(settings.defaultActivity);
      setSelectedCarId(defaultCarId ?? vehicles[0]?.id ?? '');
      setDateKey(toLocalDateKey());
      setError('');
    }
  }, [isOpen, settings.defaultActivity, defaultCarId, vehicles]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericDistance = parseFloat(distanceInput);
    const numericMinutes = parseFloat(minutesInput);

    if (!Number.isFinite(numericDistance) || numericDistance <= 0) {
      setError('Enter a distance greater than zero.');
      return;
    }

    const distanceMeters = unit === 'km' ? numericDistance * 1000 : numericDistance;
    if (distanceMeters > 300000) {
      setError('Distance must be under 300 km per session.');
      return;
    }

    const durationSec =
      Number.isFinite(numericMinutes) && numericMinutes > 0
        ? Math.round(numericMinutes * 60)
        : Math.round((distanceMeters / 1000) * 600);

    const km = distanceMeters / 1000;
    const avgSpeedKmh = durationSec > 0 ? km / (durationSec / 3600) : 0;
    const avgPaceSecPerKm = km > 0 ? durationSec / km : 0;

    const [y, m, d] = dateKey.split('-').map(Number);
    const now = new Date();
    const sessionStart = new Date(
      y,
      (m || 1) - 1,
      d || 1,
      now.getHours(),
      now.getMinutes()
    ).getTime();

    const attachedCar =
      activity === 'drive'
        ? vehicles.find((v) => v.id === selectedCarId)
        : undefined;

    const session: DistanceSession = {
      id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      dateKey,
      startedAt: sessionStart,
      endedAt: sessionStart + durationSec * 1000,
      distanceMeters,
      durationSec,
      activity,
      mode: 'manual',
      avgSpeedKmh,
      avgPaceSecPerKm,
      calories: estimateCalories(distanceMeters, activity, settings.bodyWeightKg),
      estimatedSteps: estimateStepsFromMeters(
        distanceMeters,
        settings.strideCm,
        activity
      ),
      splits: [],
      points: [],
      carId: attachedCar?.id,
      carNumber: attachedCar?.carNumber,
      note: note.trim() || undefined,
    };

    onSaveSession(session);
    setNote('');
    onClose();
  };

  const quickKmPresets = ['0.5', '1.0', '2.5', '5.0'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-distance-title"
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-4 sm:hidden" />

        <div className="flex items-center justify-between mb-5">
          <h2
            id="log-distance-title"
            className="text-lg font-semibold text-slate-900 dark:text-white"
          >
            Log Distance
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Quick km presets */}
          <div>
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              Quick Presets
            </span>
            <div className="grid grid-cols-4 gap-2">
              {quickKmPresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setUnit('km');
                    setDistanceInput(preset);
                  }}
                  className={`min-h-[40px] rounded-xl text-xs font-mono-tabular font-medium border transition-colors cursor-pointer ${
                    unit === 'km' && distanceInput === preset
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-400 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset} km
                </button>
              ))}
            </div>
          </div>

          {/* Distance + unit */}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label
                htmlFor="manual-distance"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Distance
              </label>
              <input
                id="manual-distance"
                type="number"
                step={unit === 'km' ? '0.01' : '10'}
                min="0"
                value={distanceInput}
                onChange={(e) => setDistanceInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-base font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Unit
              </span>
              <div className="grid grid-cols-2 h-11 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setUnit('km')}
                  className={`rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    unit === 'km'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  km
                </button>
                <button
                  type="button"
                  onClick={() => setUnit('m')}
                  className={`rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    unit === 'm'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  m
                </button>
              </div>
            </div>
          </div>

          {/* Activity + Duration */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="manual-activity"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Activity
              </label>
              <select
                id="manual-activity"
                value={activity}
                onChange={(e) => setActivity(e.target.value as ActivityType)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="walk">Walk</option>
                <option value="run">Run</option>
                <option value="hike">Hike</option>
                <option value="cycle">Cycle</option>
                <option value="drive">Drive (Car)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="manual-duration"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Duration (min)
              </label>
              <input
                id="manual-duration"
                type="number"
                min="1"
                step="1"
                value={minutesInput}
                onChange={(e) => setMinutesInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {activity === 'drive' && vehicles.length > 0 && (
            <div>
              <label
                htmlFor="manual-car"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Attach Car Number (deducts estimated fuel)
              </label>
              <select
                id="manual-car"
                value={selectedCarId}
                onChange={(e) => setSelectedCarId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">No car attached</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.carNumber} ({v.fuelType === 'diesel' ? 'Diesel' : 'Petrol'})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="manual-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Date
              </label>
              <input
                id="manual-date"
                type="date"
                value={dateKey}
                max={toLocalDateKey()}
                onChange={(e) => setDateKey(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="manual-note"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Note (optional)
              </label>
              <input
                id="manual-note"
                type="text"
                maxLength={80}
                placeholder="Morning loop, treadmill..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[44px] rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Save Distance
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
