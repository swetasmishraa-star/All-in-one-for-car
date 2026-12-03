import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { ActivityType, TrackerSettings } from '../types/tracker';
import { CloudSyncCard } from './CloudSyncCard';
import { PermissionsCard } from './PermissionsCard';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: TrackerSettings;
  onUpdateSettings: (next: TrackerSettings) => void;
  onClearAllSessions: () => void;
  sessionCount: number;
  authUser: User | null;
  authReady: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  syncError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onClearAllSessions,
  sessionCount,
  authUser,
  authReady,
  syncStatus,
  syncError,
  onSignIn,
  onSignOut,
}) => {
  const [heightCm, setHeightCm] = useState('172');
  const [confirmClear, setConfirmClear] = useState(false);

  const goalPresets = [3, 5, 8, 10, 15];

  const applyHeightToStride = () => {
    const h = parseFloat(heightCm);
    if (Number.isFinite(h) && h >= 120 && h <= 230) {
      const estimatedStride = Math.round(h * 0.415);
      onUpdateSettings({ ...settings, strideCm: estimatedStride });
    }
  };

  const stepsPerKm = Math.round(100000 / Math.max(30, settings.strideCm));

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <CloudSyncCard
        user={authUser}
        authReady={authReady}
        syncStatus={syncStatus}
        syncError={syncError}
        onSignIn={onSignIn}
        onSignOut={onSignOut}
      />

      <PermissionsCard />

      <PWAInstallButton variant="card" showShareWhenInstalled />

      {/* Daily Goal Calibration */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Daily Kilometer Goal
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Set your target distance per day.
            </p>
          </div>
          <span className="font-mono-tabular text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {settings.dailyGoalKm.toFixed(1)} km
          </span>
        </div>

        <input
          type="range"
          min="1"
          max="30"
          step="0.5"
          value={settings.dailyGoalKm}
          onChange={(e) =>
            onUpdateSettings({
              ...settings,
              dailyGoalKm: parseFloat(e.target.value),
            })
          }
          aria-label="Daily kilometer goal"
          className="w-full accent-emerald-600 cursor-pointer"
        />

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {goalPresets.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onUpdateSettings({ ...settings, dailyGoalKm: preset })}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-mono-tabular font-medium border transition-colors cursor-pointer ${
                settings.dailyGoalKm === preset
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-400 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {preset} km
            </button>
          ))}
        </div>
      </section>

      {/* Stride & Body Calibration */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Stride & Body Calibration
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Used when measuring kilometers in Stride mode or converting kilometers to estimated steps.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="stride-range"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Stride Length
              </label>
              <span className="font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white">
                {settings.strideCm} cm
              </span>
            </div>
            <input
              id="stride-range"
              type="range"
              min="45"
              max="120"
              step="1"
              value={settings.strideCm}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  strideCm: parseInt(e.target.value, 10),
                })
              }
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              Equals {stepsPerKm.toLocaleString()} steps per 1.00 km
            </p>
          </div>

          <div>
            <label
              htmlFor="height-calc"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Estimate Stride From Height (cm)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="height-calc"
                type="number"
                min="120"
                max="230"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="flex-1 h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={applyHeightToStride}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                Calculate
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
          <div>
            <label
              htmlFor="weight-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Body Weight (kg)
            </label>
            <input
              id="weight-input"
              type="number"
              min="30"
              max="200"
              value={settings.bodyWeightKg}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (Number.isFinite(val) && val >= 30 && val <= 200) {
                  onUpdateSettings({ ...settings, bodyWeightKg: val });
                }
              }}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="default-activity"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Default Activity
            </label>
            <select
              id="default-activity"
              value={settings.defaultActivity}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  defaultActivity: e.target.value as ActivityType,
                })
              }
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="walk">Walk</option>
              <option value="run">Run</option>
              <option value="hike">Hike</option>
              <option value="cycle">Cycle</option>
              <option value="drive">Drive</option>
            </select>
          </div>
        </div>
      </section>

      {/* Display & Appearance */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6 space-y-5">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Display & Appearance
        </h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-white">
              Theme
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              High-contrast daylight mode or low-glare dark mode.
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, theme: 'light' })}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                settings.theme === 'light'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Light
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, theme: 'dark' })}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                settings.theme === 'dark'
                  ? 'bg-slate-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Dark
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-white">
              Show Miles Equivalent
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Display secondary mile conversion beneath the kilometer dial.
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.showMilesEquivalent}
            onClick={() =>
              onUpdateSettings({
                ...settings,
                showMilesEquivalent: !settings.showMilesEquivalent,
              })
            }
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              settings.showMilesEquivalent
                ? 'bg-emerald-600'
                : 'bg-slate-200 dark:bg-slate-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-xs transition-transform ${
                settings.showMilesEquivalent ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Data management */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Stored History
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {sessionCount} recorded sessions saved locally in this browser.
          </p>
        </div>

        {sessionCount > 0 && (
          confirmClear ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearAllSessions();
                  setConfirmClear(false);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors cursor-pointer"
              >
                Confirm Delete All
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[40px] px-4 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Clear All History
            </button>
          )
        )}
      </section>
    </div>
  );
};
