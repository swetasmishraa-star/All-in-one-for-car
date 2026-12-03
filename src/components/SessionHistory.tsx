import React, { useState } from 'react';
import { Download, Trash2, ChevronDown, ChevronUp, Footprints } from 'lucide-react';
import { ActivityType, DistanceSession } from '../types/tracker';
import {
  exportSessionsToCsv,
  formatDuration,
  formatKm,
  formatMeters,
  formatPace,
  getActivityLabel,
} from '../utils/distance';
import { RouteVisualizer } from './RouteVisualizer';

interface SessionHistoryProps {
  sessions: DistanceSession[];
  selectedDateKey: string;
  onClearDateFilter: () => void;
  onDeleteSession: (id: string) => void;
  onStartDemoWalk: () => void;
}

export const SessionHistory: React.FC<SessionHistoryProps> = ({
  sessions,
  selectedDateKey,
  onClearDateFilter,
  onDeleteSession,
  onStartDemoWalk,
}) => {
  const [activityFilter, setActivityFilter] = useState<'all' | ActivityType>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = sessions
    .filter((s) => (selectedDateKey === 'all' ? true : s.dateKey === selectedDateKey))
    .filter((s) => (activityFilter === 'all' ? true : s.activity === activityFilter))
    .sort((a, b) => b.startedAt - a.startedAt);

  const filterOptions: { value: 'all' | ActivityType; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'walk', label: 'Walk' },
    { value: 'run', label: 'Run' },
    { value: 'hike', label: 'Hike' },
    { value: 'cycle', label: 'Cycle' },
    { value: 'drive', label: 'Drive' },
  ];

  return (
    <section
      aria-labelledby="session-history-heading"
      className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800/80">
        <div>
          <h2
            id="session-history-heading"
            className="text-lg font-semibold text-slate-900 dark:text-white"
          >
            Recorded Sessions
          </h2>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono-tabular">{filtered.length} sessions</span>
            {selectedDateKey !== 'all' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Filtered to {selectedDateKey}</span>
                <button
                  type="button"
                  onClick={onClearDateFilter}
                  className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium cursor-pointer"
                >
                  Clear date
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Interactive segmented filter */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 overflow-x-auto">
            {filterOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setActivityFilter(opt.value)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activityFilter === opt.value
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {sessions.length > 0 && (
            <button
              type="button"
              onClick={() => exportSessionsToCsv(filtered.length > 0 ? filtered : sessions)}
              className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-14 flex flex-col items-center justify-center text-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500 mb-3">
            <Footprints className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No kilometer sessions recorded yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
            Start a live GPS track, tap Stride mode, or run a live walk simulation to save your first kilometer session.
          </p>
          <button
            type="button"
            onClick={onStartDemoWalk}
            className="mt-4 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            Try Live Walk Simulation
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {filtered.map((session) => {
            const isExpanded = expandedId === session.id;
            const dateDisplay = new Date(session.startedAt).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            });
            const timeDisplay = new Date(session.startedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div key={session.id} className="py-4 first:pt-4 last:pb-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono-tabular text-xl font-bold text-slate-900 dark:text-white">
                        {formatKm(session.distanceMeters, 2)} km
                      </span>
                      <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                        {getActivityLabel(session.activity)}
                      </span>
                      {session.carNumber && (
                        <span className="font-mono-tabular text-xs font-semibold text-slate-500 dark:text-slate-400">
                          · {session.carNumber}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{dateDisplay} at {timeDisplay}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatMeters(session.distanceMeters)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatDuration(session.durationSec)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatPace(session.avgPaceSecPerKm)} /km</span>
                      {session.calories > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{session.calories} kcal</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : session.id)}
                      className="min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {isExpanded ? (
                        <>
                          Hide Details <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          Details <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>

                    {confirmDeleteId === session.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteSession(session.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 transition-colors cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(session.id)}
                        aria-label={`Delete ${getActivityLabel(session.activity)} session`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7">
                      <RouteVisualizer
                        points={session.points}
                        isTracking={false}
                        compact
                        emptyLabel="Logged manually or via stride sensor without GPS coordinates."
                      />
                    </div>
                    <div className="lg:col-span-5 flex flex-col justify-between gap-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60">
                          <div className="text-xs text-slate-500 dark:text-slate-400">Avg Speed</div>
                          <div className="mt-0.5 font-mono-tabular text-base font-semibold text-slate-900 dark:text-white">
                            {session.avgSpeedKmh.toFixed(1)} km/h
                          </div>
                        </div>
                        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60">
                          <div className="text-xs text-slate-500 dark:text-slate-400">Est. Steps</div>
                          <div className="mt-0.5 font-mono-tabular text-base font-semibold text-slate-900 dark:text-white">
                            {session.estimatedSteps > 0
                              ? session.estimatedSteps.toLocaleString()
                              : 'N/A'}
                          </div>
                        </div>
                      </div>

                      {session.splits.length > 0 && (
                        <div>
                          <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                            Kilometer Splits
                          </div>
                          <div className="max-h-32 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 px-3">
                            {session.splits.map((split) => (
                              <div
                                key={split.kmNumber}
                                className="py-1.5 flex items-center justify-between text-xs font-mono-tabular"
                              >
                                <span className="text-slate-700 dark:text-slate-300">
                                  Km {split.kmNumber}
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {formatPace(split.paceSecPerKm)} /km
                                </span>
                                <span className="text-slate-900 dark:text-white font-medium">
                                  {formatDuration(split.splitDurationSec)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {session.note && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Note: {session.note}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
