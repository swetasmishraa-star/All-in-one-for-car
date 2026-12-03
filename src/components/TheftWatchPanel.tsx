import React, { useState } from 'react';
import {
  AlertOctagon,
  Check,
  Copy,
  MapPin,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Vehicle } from '../types/tracker';
import { formatKm, formatMeters, getFuelLabel } from '../utils/distance';
import { RouteVisualizer } from './RouteVisualizer';

interface TheftWatchPanelProps {
  vehicle: Vehicle;
  avgMileageKmPerL: number;
  isSimulatingTheft: boolean;
  theftGpsError: string | null;
  onArmTheftWatch: (carId: string, radiusMeters: number) => void;
  onDisarmTheftWatch: (carId: string, recoveryOdometerKm?: number) => void;
  onToggleTheftSimulation: (carId: string) => void;
  onTriggerManualStolenAlert: (carId: string) => void;
}

export const TheftWatchPanel: React.FC<TheftWatchPanelProps> = ({
  vehicle,
  avgMileageKmPerL,
  isSimulatingTheft,
  theftGpsError,
  onArmTheftWatch,
  onDisarmTheftWatch,
  onToggleTheftSimulation,
  onTriggerManualStolenAlert,
}) => {
  const [radiusMeters, setRadiusMeters] = useState<number>(
    vehicle.security?.geofenceRadiusMeters ?? 100
  );
  const [showRecoveryForm, setShowRecoveryForm] = useState(false);
  const [recoveryOdoInput, setRecoveryOdoInput] = useState(
    String(Math.round(vehicle.lastOdometerKm))
  );
  const [copiedReport, setCopiedReport] = useState(false);

  const security = vehicle.security ?? {
    status: 'disarmed',
    geofenceRadiusMeters: 100,
    unauthorizedMeters: 0,
    theftRoutePoints: [],
  };

  const unauthorizedKm = security.unauthorizedMeters / 1000;
  const fuelBurnedByThiefL = unauthorizedKm / Math.max(1, avgMileageKmPerL);
  const estRemainingFuelL = Math.max(0, vehicle.currentFuelLiters - fuelBurnedByThiefL);
  const estRemainingRangeKm = estRemainingFuelL * avgMileageKmPerL;

  const handleCopyReport = async () => {
    const lines = [
      `VEHICLE THEFT / MOVEMENT REPORT`,
      `Car Number: ${vehicle.carNumber}${vehicle.label ? ` (${vehicle.label})` : ''}`,
      `Fuel Type: ${getFuelLabel(vehicle.fuelType)}`,
      `Status: ${security.status === 'alert' ? 'UNAUTHORIZED MOVEMENT / STOLEN ALERT' : security.status.toUpperCase()}`,
      `Kilometers Thief Ran Car: ${formatKm(security.unauthorizedMeters, 2)} km (${formatMeters(security.unauthorizedMeters)})`,
      `Parked At: ${security.armedAt ? new Date(security.armedAt).toLocaleString() : 'N/A'}`,
      `Alert Triggered At: ${security.alertTriggeredAt ? new Date(security.alertTriggeredAt).toLocaleString() : 'N/A'}`,
      `Parked Odometer: ${security.parkedOdometerKm !== undefined ? `${security.parkedOdometerKm.toFixed(1)} km` : 'N/A'}`,
      `Last-Known Coordinates: ${
        security.lastKnownLat !== undefined && security.lastKnownLng !== undefined
          ? `${security.lastKnownLat.toFixed(6)}, ${security.lastKnownLng.toFixed(6)}`
          : 'Unavailable'
      }`,
      `Est. Fuel Remaining: ${estRemainingFuelL.toFixed(1)} L (~${Math.round(estRemainingRangeKm)} km range)`,
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      // Clipboard blocked cleanly
    }
  };

  const handleConfirmRecovery = (e: React.FormEvent) => {
    e.preventDefault();
    const odo = parseFloat(recoveryOdoInput);
    onDisarmTheftWatch(
      vehicle.id,
      Number.isFinite(odo) && odo >= vehicle.lastOdometerKm ? odo : undefined
    );
    setShowRecoveryForm(false);
  };

  return (
    <section
      aria-labelledby="theft-watch-heading"
      className={`rounded-3xl border p-6 space-y-5 ${
        security.status === 'alert'
          ? 'border-rose-300 bg-rose-50/40 dark:border-rose-800/80 dark:bg-rose-950/20'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924]'
      }`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              security.status === 'alert'
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                : security.status === 'armed'
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {security.status === 'alert' ? (
              <ShieldAlert className="w-5 h-5" />
            ) : security.status === 'armed' ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Shield className="w-5 h-5" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="theft-watch-heading"
                className="text-lg font-semibold text-slate-900 dark:text-white"
              >
                Theft Watch &amp; Car Security
              </h2>
              <span className="font-mono-tabular text-xs font-semibold text-slate-600 dark:text-slate-300">
                · {vehicle.carNumber}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {security.status === 'alert'
                ? 'Unauthorized movement detected beyond parked geofence. Tracking kilometers run and last-known route.'
                : security.status === 'armed'
                ? `Parked guard armed (${security.geofenceRadiusMeters} m radius). Triggers alert if the car moves.`
                : 'Arm parked guard to detect movement outside a geofence and measure kilometers run if stolen.'}
            </p>
          </div>
        </div>

        {/* Status label */}
        <div className="text-xs font-semibold whitespace-nowrap shrink-0">
          {security.status === 'alert' ? (
            <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
              <AlertOctagon className="w-4 h-4" />
              Theft Alert Active
            </span>
          ) : security.status === 'armed' ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Armed &amp; Watching
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">Disarmed</span>
          )}
        </div>
      </div>

      {theftGpsError && (
        <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 rounded-xl px-3.5 py-2.5">
          {theftGpsError}
        </p>
      )}

      {security.status === 'disarmed' ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
            <div>
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Parked Geofence Radius
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Movement beyond this distance triggers a theft alert.
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 self-start">
              {[50, 100, 250].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRadiusMeters(r)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-mono-tabular font-medium transition-colors cursor-pointer ${
                    radiusMeters === r
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {r} m
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onArmTheftWatch(vehicle.id, radiusMeters)}
              className="min-h-[44px] px-5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              Arm Theft Watch (GPS)
            </button>

            <button
              type="button"
              onClick={() => onToggleTheftSimulation(vehicle.id)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Simulate Theft Movement
            </button>

            <button
              type="button"
              onClick={() => onTriggerManualStolenAlert(vehicle.id)}
              className="min-h-[44px] px-4 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
            >
              Report Car Stolen
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Live Theft / Unauthorized Distance Telemetry */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Km Thief Ran Car
              </div>
              <div
                className={`mt-1 font-mono-tabular text-2xl font-bold ${
                  security.status === 'alert'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatKm(security.unauthorizedMeters, 2)}
                <span className="text-xs font-medium ml-1">km</span>
              </div>
              <div className="mt-0.5 text-xs font-mono-tabular text-slate-400">
                {formatMeters(security.unauthorizedMeters)}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Current Speed
              </div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                {(security.lastSpeedKmh ?? 0).toFixed(1)}
                <span className="text-xs font-medium ml-1">km/h</span>
              </div>
              <div className="mt-0.5 text-xs text-slate-400">
                {isSimulatingTheft ? 'Simulated GPS' : 'Live GPS'}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fuel Left (Thief)
              </div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                {estRemainingFuelL.toFixed(1)}
                <span className="text-xs font-medium ml-1">L</span>
              </div>
              <div className="mt-0.5 text-xs font-mono-tabular text-slate-400">
                ~{Math.round(estRemainingRangeKm)} km range
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Last Coordinates
              </div>
              <div className="mt-1 font-mono-tabular text-xs font-semibold text-slate-900 dark:text-white break-all">
                {security.lastKnownLat !== undefined && security.lastKnownLng !== undefined ? (
                  <span className="inline-flex items-start gap-1">
                    <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                    <span>
                      {security.lastKnownLat.toFixed(5)}, {security.lastKnownLng.toFixed(5)}
                    </span>
                  </span>
                ) : (
                  'Waiting for GPS...'
                )}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {security.lastSeenAt
                  ? `Updated ${new Date(security.lastSeenAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}`
                  : 'No fix yet'}
              </div>
            </div>
          </div>

          {/* Stolen / Unauthorized Route Visualizer */}
          <RouteVisualizer
            points={security.theftRoutePoints}
            isTracking={security.status === 'armed' || security.status === 'alert'}
            compact
            emptyLabel="Armed and watching parked coordinates. Any movement beyond the geofence will be plotted here."
          />

          {/* Controls */}
          {showRecoveryForm ? (
            <form
              onSubmit={handleConfirmRecovery}
              className="p-4 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 space-y-3"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Recover Car &amp; Finalize Kilometers Run
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Optionally enter the car&apos;s current odometer (km) upon recovery to log exact kilometers driven since parked ({Math.round(security.parkedOdometerKm ?? vehicle.lastOdometerKm).toLocaleString()} km).
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <input
                  type="number"
                  step="0.1"
                  min={vehicle.lastOdometerKm}
                  value={recoveryOdoInput}
                  onChange={(e) => setRecoveryOdoInput(e.target.value)}
                  className="flex-1 h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono-tabular text-sm text-slate-900 dark:text-white"
                  placeholder="Recovery odometer (km)"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
                >
                  Confirm Recovered
                </button>
                <button
                  type="button"
                  onClick={() => setShowRecoveryForm(false)}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopyReport}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
              >
                {copiedReport ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />
                    Report Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy Police / Incident Report
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onToggleTheftSimulation(vehicle.id)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                {isSimulatingTheft ? 'Pause Simulation' : 'Simulate Movement'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setRecoveryOdoInput(
                    String(
                      Math.round(
                        (security.parkedOdometerKm ?? vehicle.lastOdometerKm) +
                          unauthorizedKm
                      )
                    )
                  );
                  setShowRecoveryForm(true);
                }}
                className="min-h-[44px] px-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
              >
                Car Recovered / Disarm
              </button>
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
        Live GPS theft tracking works when a GPS-enabled device (such as a spare phone running KiloTrack) stays inside the vehicle; you can also log recovery odometer manually if the car is recovered offline.
      </p>
    </section>
  );
};
