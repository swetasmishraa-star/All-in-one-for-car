import React from 'react';
import { formatKm, formatMeters } from '../utils/distance';

interface GoalRingProps {
  todayMeters: number;
  sessionMeters: number;
  dailyGoalKm: number;
  isTracking: boolean;
  showMilesEquivalent: boolean;
}

export const GoalRing: React.FC<GoalRingProps> = ({
  todayMeters,
  sessionMeters,
  dailyGoalKm,
  isTracking,
  showMilesEquivalent,
}) => {
  const goalMeters = Math.max(500, dailyGoalKm * 1000);
  const progress = Math.min(1, todayMeters / goalMeters);
  const percent = Math.round((todayMeters / goalMeters) * 100);
  const remainingMeters = Math.max(0, goalMeters - todayMeters);

  const size = 264;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const miles = ((todayMeters / 1000) * 0.621371).toFixed(2);

  return (
    <div className="flex flex-col items-center justify-center py-2">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          role="img"
          aria-label={`Daily kilometer progress: ${formatKm(todayMeters)} of ${dailyGoalKm} kilometers`}
        >
          {/* Precision outer dial ticks */}
          {Array.from({ length: 40 }).map((_, idx) => {
            const angle = (idx / 40) * Math.PI * 2;
            const isMajor = idx % 10 === 0;
            const innerR = radius + 11;
            const outerR = radius + (isMajor ? 16 : 13);
            const x1 = size / 2 + Math.cos(angle) * innerR;
            const y1 = size / 2 + Math.sin(angle) * innerR;
            const x2 = size / 2 + Math.cos(angle) * outerR;
            const y2 = size / 2 + Math.sin(angle) * outerR;
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                className={
                  isMajor
                    ? 'stroke-slate-300 dark:stroke-slate-600'
                    : 'stroke-slate-200 dark:stroke-slate-800'
                }
                strokeWidth={isMajor ? 1.5 : 1}
              />
            );
          })}

          {/* Track background */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            className="stroke-slate-100 dark:stroke-slate-800/90"
          />

          {/* Progress arc */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="stroke-emerald-600 dark:stroke-emerald-400 transition-[stroke-dashoffset] duration-300 ease-out"
          />
        </svg>

        {/* Center readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Today&apos;s Distance
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono-tabular text-5xl font-bold tracking-tight text-slate-900 dark:text-white">
              {formatKm(todayMeters, 2)}
            </span>
            <span className="text-base font-semibold text-slate-500 dark:text-slate-400">
              km
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
            <span>{formatMeters(todayMeters)}</span>
            {showMilesEquivalent && (
              <>
                <span aria-hidden="true">·</span>
                <span>{miles} mi</span>
              </>
            )}
          </div>
          {isTracking && sessionMeters > 0 && (
            <div className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 font-mono-tabular">
              +{formatKm(sessionMeters, 2)} km this session
            </div>
          )}
        </div>
      </div>

      {/* Goal progress linear summary below dial */}
      <div className="mt-4 w-full max-w-xs">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
          <span className="font-medium text-slate-700 dark:text-slate-300 font-mono-tabular">
            {percent}% of {dailyGoalKm.toFixed(1)} km goal
          </span>
          <span className="font-mono-tabular">
            {remainingMeters === 0
              ? 'Goal reached'
              : `${formatKm(remainingMeters, 2)} km left`}
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-300"
            style={{ width: `${Math.min(100, percent)}%` }}
          />
        </div>
      </div>
    </div>
  );
};
