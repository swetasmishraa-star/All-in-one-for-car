import React, { useMemo } from 'react';
import { Navigation, MapPin } from 'lucide-react';
import { TrackPoint } from '../types/tracker';
import { formatKm } from '../utils/distance';

interface RouteVisualizerProps {
  points: TrackPoint[];
  isTracking: boolean;
  compact?: boolean;
  emptyLabel?: string;
}

export const RouteVisualizer: React.FC<RouteVisualizerProps> = ({
  points,
  isTracking,
  compact = false,
  emptyLabel = 'Start GPS or Simulate mode to trace your kilometer route in real time.',
}) => {
  const height = compact ? 180 : 280;
  const width = 560;
  const padding = 32;

  const projection = useMemo(() => {
    if (points.length === 0) return null;

    // Convert lat/lng to local flat meters using equirectangular projection around first point
    const origin = points[0];
    const cosLat = Math.cos((origin.lat * Math.PI) / 180);
    const metersPerDegLat = 111320;
    const metersPerDegLng = 111320 * cosLat;

    const xy = points.map((p) => ({
      x: (p.lng - origin.lng) * metersPerDegLng,
      y: -(p.lat - origin.lat) * metersPerDegLat, // North is up (-y in SVG)
      cumulativeMeters: p.cumulativeMeters,
    }));

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of xy) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }

    const spanX = Math.max(40, maxX - minX);
    const spanY = Math.max(40, maxY - minY);
    const drawW = width - padding * 2;
    const drawH = height - padding * 2;
    const scale = Math.min(drawW / spanX, drawH / spanY);

    const offsetX = padding + (drawW - spanX * scale) / 2 - minX * scale;
    const offsetY = padding + (drawH - spanY * scale) / 2 - minY * scale;

    const svgPoints = xy.map((pt) => ({
      sx: pt.x * scale + offsetX,
      sy: pt.y * scale + offsetY,
      cumulativeMeters: pt.cumulativeMeters,
    }));

    const pathD = svgPoints
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.sx.toFixed(1)} ${pt.sy.toFixed(1)}`)
      .join(' ');

    // Find 1 km milestone points along route
    const milestones: { km: number; sx: number; sy: number }[] = [];
    let nextKm = 1000;
    for (const pt of svgPoints) {
      if (pt.cumulativeMeters >= nextKm) {
        milestones.push({
          km: Math.round(nextKm / 1000),
          sx: pt.sx,
          sy: pt.sy,
        });
        nextKm += 1000;
      }
    }

    // Choose crisp scale bar length in meters
    const targetBarMeters = 80 / scale;
    const niceSteps = [25, 50, 100, 200, 500, 1000, 2000, 5000];
    const barMeters =
      niceSteps.find((s) => s >= targetBarMeters) ?? niceSteps[niceSteps.length - 1];
    const barPx = Math.min(120, Math.max(36, barMeters * scale));

    return {
      svgPoints,
      pathD,
      start: svgPoints[0],
      current: svgPoints[svgPoints.length - 1],
      milestones,
      scaleLabel: barMeters >= 1000 ? `${barMeters / 1000} km` : `${barMeters} m`,
      barPx,
      totalMeters: points[points.length - 1].cumulativeMeters,
    };
  }, [points, height]);

  if (!projection || points.length === 0) {
    return (
      <div
        className="w-full rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex flex-col items-center justify-center text-center px-6"
        style={{ minHeight: height }}
      >
        <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500 mb-3">
          <Navigation className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300 max-w-sm">
          No route path recorded yet
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
          {emptyLabel}
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        role="img"
        aria-label={`Recorded route spanning ${formatKm(projection.totalMeters)} kilometers`}
      >
        {/* Subtle coordinate grid */}
        <defs>
          <pattern
            id="route-grid"
            width="28"
            height="28"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 28 0 L 0 0 0 28"
              fill="none"
              className="stroke-slate-200/70 dark:stroke-slate-800/60"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width={width} height={height} fill="url(#route-grid)" />

        {/* Route shadow / casing */}
        {projection.svgPoints.length > 1 && (
          <>
            <path
              d={projection.pathD}
              fill="none"
              className="stroke-emerald-500/20 dark:stroke-emerald-400/20"
              strokeWidth="10"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={projection.pathD}
              fill="none"
              className="stroke-emerald-600 dark:stroke-emerald-400"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {/* Kilometer milestone markers */}
        {projection.milestones.map((m) => (
          <g key={m.km} transform={`translate(${m.sx}, ${m.sy})`}>
            <circle
              r="10"
              className="fill-slate-900 dark:fill-white stroke-white dark:stroke-slate-900"
              strokeWidth="2"
            />
            <text
              textAnchor="middle"
              dy="3.5"
              className="fill-white dark:fill-slate-900 text-[9px] font-bold font-mono"
            >
              {m.km}
            </text>
          </g>
        ))}

        {/* Start marker */}
        <g transform={`translate(${projection.start.sx}, ${projection.start.sy})`}>
          <circle
            r="6"
            className="fill-white dark:fill-slate-900 stroke-slate-700 dark:stroke-slate-300"
            strokeWidth="2.5"
          />
        </g>

        {/* Current / End marker */}
        <g transform={`translate(${projection.current.sx}, ${projection.current.sy})`}>
          {isTracking && (
            <circle
              r="11"
              className="fill-emerald-500/25 dark:fill-emerald-400/25 animate-ping"
            />
          )}
          <circle
            r="6.5"
            className="fill-emerald-600 dark:fill-emerald-400 stroke-white dark:stroke-slate-900"
            strokeWidth="2.5"
          />
        </g>
      </svg>

      {/* Bottom overlay telemetry bar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-xs text-slate-600 dark:text-slate-400">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200 font-mono-tabular">
            <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            {formatKm(projection.totalMeters, 2)} km traced
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{points.length} pts</span>
        </div>

        {/* Scale bar */}
        <div className="flex items-center gap-2 font-mono-tabular">
          <span>{projection.scaleLabel}</span>
          <span
            className="h-1.5 border-x border-b border-slate-500 dark:border-slate-400"
            style={{ width: projection.barPx }}
          />
        </div>
      </div>
    </div>
  );
};
