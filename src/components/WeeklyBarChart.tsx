import React from 'react';
import { DistanceSession } from '../types/tracker';
import { formatKm, getRecentDays } from '../utils/distance';

interface WeeklyBarChartProps {
  sessions: DistanceSession[];
  activeSessionMeters: number;
  dailyGoalKm: number;
  selectedDateKey: string;
  onSelectDate: (dateKey: string) => void;
}

export const WeeklyBarChart: React.FC<WeeklyBarChartProps> = ({
  sessions,
  activeSessionMeters,
  dailyGoalKm,
  selectedDateKey,
  onSelectDate,
}) => {
  const days = getRecentDays(7);

  const dayTotals = days.map((day) => {
    const savedMeters = sessions
      .filter((s) => s.dateKey === day.dateKey)
      .reduce((acc, s) => acc + s.distanceMeters, 0);
    const totalMeters = savedMeters + (day.isToday ? activeSessionMeters : 0);
    return {
      ...day,
      totalMeters,
      km: totalMeters / 1000,
    };
  });

  const weeklyMeters = dayTotals.reduce((acc, d) => acc + d.totalMeters, 0);
  const dailyAvgKm = weeklyMeters / 1000 / 7;
  const goalDaysCount = dayTotals.filter((d) => d.km >= dailyGoalKm).length;

  const maxChartKm = Math.max(dailyGoalKm * 1.2, ...dayTotals.map((d) => d.km), 1);
  const goalLinePercent = Math.min(100, (dailyGoalKm / maxChartKm) * 100);

  return (
    <section
      aria-labelledby="weekly-summary-heading"
      className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800/80">
        <div>
          <h2
            id="weekly-summary-heading"
            className="text-lg font-semibold text-slate-900 dark:text-white"
          >
            7-Day Distance Overview
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono-tabular font-medium text-slate-700 dark:text-slate-300">
              {formatKm(weeklyMeters, 2)} km total
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{dailyAvgKm.toFixed(2)} km/day avg</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {goalDaysCount}/7 goals met
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectDate('all')}
          className={`self-start sm:self-auto min-h-[40px] px-4 py-2 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            selectedDateKey === 'all'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
          }`}
        >
          Show All 7 Days
        </button>
      </div>

      {/* Bar chart + horizontal day selector */}
      <div className="relative mt-6 pt-4">
        {/* Goal reference line */}
        <div
          className="absolute left-0 right-0 border-t border-dashed border-emerald-500/50 dark:border-emerald-400/40 pointer-events-none z-0 flex justify-end"
          style={{ bottom: `calc(58px + ${(goalLinePercent / 100) * 128}px)` }}
        >
          <span className="text-[11px] font-mono-tabular text-emerald-700 dark:text-emerald-300 bg-white dark:bg-[#131924] px-1.5 -mt-2.5">
            Goal {dailyGoalKm.toFixed(1)} km
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end">
          {dayTotals.map((day) => {
            const barPercent = Math.max(4, Math.min(100, (day.km / maxChartKm) * 100));
            const isGoalMet = day.km >= dailyGoalKm;
            const isSelected = selectedDateKey === day.dateKey;

            return (
              <div key={day.dateKey} className="flex flex-col items-center">
                <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 mb-2 h-4">
                  {day.km > 0 ? day.km.toFixed(1) : '0.0'}
                </span>

                <div className="w-full max-w-[44px] h-32 flex items-end justify-center rounded-xl bg-slate-100/70 dark:bg-slate-800/50 p-1">
                  <div
                    className={`w-full rounded-lg transition-all duration-300 ${
                      isGoalMet
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : day.km > 0
                        ? 'bg-slate-800 dark:bg-slate-300'
                        : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                    style={{ height: `${day.km > 0 ? barPercent : 4}%` }}
                  />
                </div>

                {/* Day selector button (mobile touch target >= 44px) */}
                <button
                  type="button"
                  onClick={() =>
                    onSelectDate(isSelected ? 'all' : day.dateKey)
                  }
                  aria-pressed={isSelected}
                  className={`mt-2.5 min-h-[44px] w-full max-w-[52px] rounded-xl flex flex-col items-center justify-center text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                      : day.isToday
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="text-[11px] leading-tight">{day.dayShort}</span>
                  <span className="font-mono-tabular text-xs leading-tight mt-0.5">
                    {day.dayNum}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
