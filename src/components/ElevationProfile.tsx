import React from 'react';
import { HikingPost } from '../types/hiking';

interface ElevationProfileProps {
  posts: HikingPost[];
  selectedPostId: string | null;
  onSelectPost: (post: HikingPost) => void;
  hikerProgressKm?: number | null;
}

export const ElevationProfile: React.FC<ElevationProfileProps> = ({
  posts,
  selectedPostId,
  onSelectPost,
  hikerProgressKm,
}) => {
  if (posts.length < 2) return null;

  const width = 1040;
  const height = 190;
  const padLeft = 52;
  const padRight = 28;
  const padTop = 22;
  const padBottom = 34;

  const maxKm = Math.max(0.5, posts[posts.length - 1].cumulativeKm);
  const elevs = posts.map((p) => p.elevationM);
  const minElev = Math.floor((Math.min(...elevs) - 120) / 100) * 100;
  const maxElev = Math.ceil((Math.max(...elevs) + 120) / 100) * 100;
  const elevSpan = Math.max(100, maxElev - minElev);

  const xScale = (km: number) =>
    padLeft + (km / maxKm) * (width - padLeft - padRight);
  const yScale = (elev: number) =>
    height - padBottom - ((elev - minElev) / elevSpan) * (height - padTop - padBottom);

  const linePoints = posts
    .map((p) => `${xScale(p.cumulativeKm).toFixed(1)},${yScale(p.elevationM).toFixed(1)}`)
    .join(' ');

  const areaPath = [
    `M ${xScale(posts[0].cumulativeKm).toFixed(1)} ${(height - padBottom).toFixed(1)}`,
    ...posts.map(
      (p) => `L ${xScale(p.cumulativeKm).toFixed(1)} ${yScale(p.elevationM).toFixed(1)}`
    ),
    `L ${xScale(posts[posts.length - 1].cumulativeKm).toFixed(1)} ${(height - padBottom).toFixed(1)}`,
    'Z',
  ].join(' ');

  const yTicks = [minElev, Math.round((minElev + maxElev) / 2), maxElev];

  // Calculate hiker dot position along elevation curve if tracking
  let hikerPoint: { x: number; y: number } | null = null;
  if (typeof hikerProgressKm === 'number' && hikerProgressKm >= 0) {
    const clampedKm = Math.min(maxKm, Math.max(0, hikerProgressKm));
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i];
      const b = posts[i + 1];
      if (clampedKm >= a.cumulativeKm && clampedKm <= b.cumulativeKm) {
        const span = b.cumulativeKm - a.cumulativeKm || 1;
        const t = (clampedKm - a.cumulativeKm) / span;
        const elev = a.elevationM + (b.elevationM - a.elevationM) * t;
        hikerPoint = { x: xScale(clampedKm), y: yScale(elev) };
        break;
      }
    }
  }

  return (
    <div className="w-full">
      <p className="sm:hidden text-[11px] text-slate-500 dark:text-slate-400 mb-1">
        Geser grafik ke samping untuk melihat seluruh pos →
      </p>
      <div className="w-full overflow-x-auto touch-pan-x pb-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-40 sm:h-48 min-w-[540px] select-none"
          role="img"
          aria-label="Grafik profil elevasi pos pendakian"
        >
        <defs>
          <linearGradient id="elevFillGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {yTicks.map((tick) => {
          const y = yScale(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray="3 4"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {tick}m
              </text>
            </g>
          );
        })}

        {/* Area & elevation line */}
        <path d={areaPath} fill="url(#elevFillGrad)" />
        <polyline
          fill="none"
          stroke="#10B981"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={linePoints}
        />

        {/* Post nodes */}
        {posts.map((post, idx) => {
          const cx = xScale(post.cumulativeKm);
          const cy = yScale(post.elevationM);
          const isSelected = post.id === selectedPostId;
          const shortLabel = post.isSummit
            ? 'Puncak'
            : idx === 0
            ? 'BC'
            : post.name.split(' ').slice(0, 2).join(' ');

          return (
            <g
              key={post.id}
              onClick={() => onSelectPost(post)}
              className="cursor-pointer group"
            >
              <line
                x1={cx}
                y1={cy}
                x2={cx}
                y2={height - padBottom}
                className={
                  isSelected
                    ? 'stroke-amber-400/70'
                    : 'stroke-slate-300/60 dark:stroke-slate-700/60'
                }
                strokeWidth={isSelected ? '1.5' : '1'}
              />
              <circle
                cx={cx}
                cy={cy}
                r={isSelected ? 6.5 : post.isSummit ? 5.5 : 4.5}
                className={
                  post.isSummit
                    ? 'fill-amber-400 stroke-slate-950'
                    : isSelected
                    ? 'fill-emerald-400 stroke-slate-950'
                    : 'fill-white dark:fill-slate-900 stroke-emerald-500'
                }
                strokeWidth="2"
              />
              <text
                x={cx}
                y={height - 12}
                textAnchor="middle"
                className={`text-[9.5px] font-medium ${
                  isSelected
                    ? 'fill-emerald-600 dark:fill-emerald-400'
                    : 'fill-slate-500 dark:fill-slate-400'
                }`}
              >
                {shortLabel.length > 10 ? `${shortLabel.slice(0, 9)}…` : shortLabel}
              </text>
            </g>
          );
        })}

        {/* Live Hiker Beacon */}
        {hikerPoint && (
          <g>
            <circle
              cx={hikerPoint.x}
              cy={hikerPoint.y}
              r="9"
              fill="#38BDF8"
              fillOpacity="0.25"
            />
            <circle
              cx={hikerPoint.x}
              cy={hikerPoint.y}
              r="4.5"
              fill="#0EA5E9"
              stroke="#FFFFFF"
              strokeWidth="2"
            />
          </g>
        )}
      </svg>
      </div>
    </div>
  );
};
