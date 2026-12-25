import React, { useEffect, useMemo, useState } from 'react';
import { Compass, LocateFixed, Minus, Plus, RotateCcw } from 'lucide-react';
import { Coordinates, HikingPost, MountainInfo, TrackPoint } from '../types/hiking';
import { TrailPositionStatus } from '../utils/hikingMath';

interface OfflineTopoMapProps {
  mountain: MountainInfo;
  selectedPostId: string | null;
  onSelectPost: (post: HikingPost) => void;
  hikerCoords: Coordinates | null;
  recordedPoints: TrackPoint[];
  isDark: boolean;
  isTracking: boolean;
  trailPosition: TrailPositionStatus;
  hikerHeadingDeg: number | null;
  compact?: boolean;
}

export const OfflineTopoMap: React.FC<OfflineTopoMapProps> = ({
  mountain,
  selectedPostId,
  onSelectPost,
  hikerCoords,
  recordedPoints,
  isDark,
  isTracking,
  trailPosition,
  hikerHeadingDeg,
  compact = false,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [autoFollow, setAutoFollow] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0 });

  const width = 920;
  const height = 560;
  const pad = 74;

  const projection = useMemo(() => {
    const lats = mountain.posts.map((p) => p.coordinates.lat);
    const lngs = mountain.posts.map((p) => p.coordinates.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const latSpan = Math.max(0.015, maxLat - minLat);
    const lngSpan = Math.max(0.015, maxLng - minLng);

    const paddedMinLat = minLat - latSpan * 0.28;
    const paddedMaxLat = maxLat + latSpan * 0.28;
    const paddedMinLng = minLng - lngSpan * 0.35;
    const paddedMaxLng = maxLng + lngSpan * 0.35;

    const toXY = (c: Coordinates) => {
      const x =
        pad +
        ((c.lng - paddedMinLng) / (paddedMaxLng - paddedMinLng)) * (width - pad * 2);
      const y =
        height -
        pad -
        ((c.lat - paddedMinLat) / (paddedMaxLat - paddedMinLat)) * (height - pad * 2);
      return { x, y };
    };

    const summitPost =
      mountain.posts.find((p) => p.isSummit) || mountain.posts[mountain.posts.length - 1];
    const summitXY = toXY(summitPost.coordinates);

    // Deterministic organic topographic contour rings centered around the summit ridge
    const contours = Array.from({ length: 11 }, (_, idx) => {
      const ring = idx + 1;
      const rx = 38 + ring * 44;
      const ry = 28 + ring * 34;
      const elev = Math.max(
        mountain.posts[0].elevationM - 200,
        mountain.elevationM - ring * 150
      );
      const points: string[] = [];
      const steps = 48;
      for (let s = 0; s < steps; s++) {
        const angle = (s / steps) * Math.PI * 2;
        const wobble =
          1 +
          0.09 * Math.sin(angle * 3 + ring * 0.7) +
          0.06 * Math.cos(angle * 5 - ring * 0.4);
        const px = summitXY.x + Math.cos(angle) * rx * wobble;
        const py = summitXY.y + Math.sin(angle) * ry * wobble;
        points.push(`${s === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
      }
      points.push('Z');
      return {
        path: points.join(' '),
        elev,
        isIndex: ring % 3 === 0,
        labelX: summitXY.x + rx * 0.72,
        labelY: summitXY.y - ry * 0.58,
      };
    });

    return { toXY, contours, paddedMinLat, paddedMaxLat, paddedMinLng, paddedMaxLng };
  }, [mountain]);

  const trailPointsStr = mountain.posts
    .map((p) => {
      const { x, y } = projection.toXY(p.coordinates);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const recordedPointsStr = recordedPoints
    .map((pt) => {
      const { x, y } = projection.toXY(pt);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const hikerXY = hikerCoords ? projection.toXY(hikerCoords) : null;
  const nearestTrailXY = hikerCoords
    ? projection.toXY(trailPosition.nearestTrailPoint)
    : null;
  const showReturnGuide =
    Boolean(hikerXY && nearestTrailXY) &&
    (trailPosition.isOffTrack || trailPosition.deviationMeters > 35);

  // Automatically enable GPS auto-follow when live tracking starts
  useEffect(() => {
    if (isTracking) {
      setAutoFollow(true);
    }
  }, [isTracking]);

  // Reset pan & zoom when switching mountain/basecamp
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [mountain.id, mountain.activeBasecamp?.id]);

  // Smoothly center viewport onto live GPS position when autoFollow is active
  useEffect(() => {
    if (!autoFollow || !hikerXY) return;
    const targetPanX = Math.max(-320, Math.min(320, (width / 2 - hikerXY.x) * zoom));
    const targetPanY = Math.max(-240, Math.min(240, (height / 2 - hikerXY.y) * zoom));
    setPan({ x: targetPanX, y: targetPanY });
  }, [autoFollow, hikerXY?.x, hikerXY?.y, zoom]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-post-node="true"]')) return;
    setDragging(true);
    setAutoFollow(false);
    setDragOrigin({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    setPan({
      x: Math.max(-320, Math.min(320, e.clientX - dragOrigin.x)),
      y: Math.max(-240, Math.min(240, e.clientY - dragOrigin.y)),
    });
  };

  const handlePointerUp = () => setDragging(false);

  const resetView = () => {
    setAutoFollow(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleCenterOnGps = () => {
    const target = hikerXY ?? projection.toXY(mountain.posts[0].coordinates);
    const nextZoom = Math.max(zoom, 1.25);
    setZoom(nextZoom);
    setPan({
      x: Math.max(-320, Math.min(320, (width / 2 - target.x) * nextZoom)),
      y: Math.max(-240, Math.min(240, (height / 2 - target.y) * nextZoom)),
    });
    setAutoFollow(true);
  };

  const beaconRotationDeg =
    hikerHeadingDeg ?? trailPosition.bearingToNextPostDeg ?? 0;

  const bgCanvas = isDark ? '#0D131A' : '#EFECE4';
  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.10)' : 'rgba(51, 65, 85, 0.12)';
  const contourStroke = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(120, 102, 74, 0.28)';
  const contourIndexStroke = isDark ? 'rgba(16, 185, 129, 0.36)' : 'rgba(101, 82, 54, 0.52)';

  return (
    <div
      data-testid="offline-topo-map"
      className={`relative w-full ${
        compact ? 'h-[310px] sm:h-[340px]' : 'h-[380px] sm:h-[460px] lg:h-[560px]'
      } rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 select-none`}
      style={{ backgroundColor: bgCanvas }}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`w-full h-full touch-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        role="img"
        aria-label={`Peta topografi offline ${mountain.name} (${mountain.mainRoute})`}
      >
        <g
          transform={`translate(${width / 2 + pan.x}, ${height / 2 + pan.y}) scale(${zoom}) translate(${-width / 2}, ${-height / 2})`}
        >
          {/* Coordinate Grid */}
          {[1, 2, 3, 4, 5, 6].map((i) => {
            const gx = (width / 7) * i;
            return (
              <line
                key={`vx-${i}`}
                x1={gx}
                y1={0}
                x2={gx}
                y2={height}
                stroke={gridStroke}
                strokeWidth="1"
              />
            );
          })}
          {[1, 2, 3, 4].map((i) => {
            const gy = (height / 5) * i;
            return (
              <line
                key={`hy-${i}`}
                x1={0}
                y1={gy}
                x2={width}
                y2={gy}
                stroke={gridStroke}
                strokeWidth="1"
              />
            );
          })}

          {/* Topographic Elevation Contours */}
          {projection.contours.map((c, idx) => (
            <g key={idx}>
              <path
                d={c.path}
                fill="none"
                stroke={c.isIndex ? contourIndexStroke : contourStroke}
                strokeWidth={c.isIndex ? 1.5 : 0.9}
              />
              {c.isIndex && (
                <text
                  x={c.labelX}
                  y={c.labelY}
                  className="text-[10px] font-mono tabular-nums"
                  fill={isDark ? '#64748B' : '#786852'}
                >
                  {c.elev}m
                </text>
              )}
            </g>
          ))}

          {/* Official Trail Corridor Buffer (subtle safety corridor around official trail) */}
          <polyline
            points={trailPointsStr}
            fill="none"
            stroke={isDark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(4, 120, 87, 0.14)'}
            strokeWidth="16"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Main Official Trail Polyline */}
          <polyline
            points={trailPointsStr}
            fill="none"
            stroke={isDark ? '#10B981' : '#047857'}
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="10 6"
          />

          {/* Recorded GPS Breadcrumb Track */}
          {recordedPoints.length > 1 && (
            <polyline
              points={recordedPointsStr}
              fill="none"
              stroke="#38BDF8"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Off-Track Return-to-Trail Guide Vector */}
          {showReturnGuide && hikerXY && nearestTrailXY && (
            <g>
              <line
                x1={hikerXY.x}
                y1={hikerXY.y}
                x2={nearestTrailXY.x}
                y2={nearestTrailXY.y}
                stroke={trailPosition.isOffTrack ? '#F43F5E' : '#F59E0B'}
                strokeWidth="2.5"
                strokeDasharray="5 4"
              />
              <circle
                cx={nearestTrailXY.x}
                cy={nearestTrailXY.y}
                r="5"
                fill={trailPosition.isOffTrack ? '#F43F5E' : '#F59E0B'}
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* Hiking Posts */}
          {mountain.posts.map((post, idx) => {
            const { x, y } = projection.toXY(post.coordinates);
            const isSelected = post.id === selectedPostId;
            const fillCol = post.isSummit
              ? '#F59E0B'
              : post.isCampRecommended
              ? '#10B981'
              : idx === 0
              ? '#3B82F6'
              : isDark
              ? '#1E293B'
              : '#FFFFFF';

            // Flip callout box to left side when node sits near right edge so it stays clear of zoom controls
            const placeLeft = x > width * 0.64;
            const boxWidth = Math.min(188, Math.max(96, post.name.length * 6.2 + 14));
            const labelOffsetX = placeLeft ? -(boxWidth + 10) : 12;

            return (
              <g
                key={post.id}
                data-post-node="true"
                onClick={() => onSelectPost(post)}
                className="cursor-pointer"
              >
                {isSelected && (
                  <circle
                    cx={x}
                    cy={y}
                    r="16"
                    fill="#10B981"
                    fillOpacity="0.24"
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={post.isSummit ? 9 : 7.5}
                  fill={fillCol}
                  stroke={isSelected ? '#F59E0B' : isDark ? '#F8FAFC' : '#0F172A'}
                  strokeWidth={isSelected ? '2.5' : '1.8'}
                />
                <text
                  x={x}
                  y={y + 3.5}
                  textAnchor="middle"
                  className="text-[9px] font-mono font-bold pointer-events-none"
                  fill={
                    post.isSummit || post.isCampRecommended || idx === 0
                      ? '#0B0F14'
                      : isDark
                      ? '#F8FAFC'
                      : '#0F172A'
                  }
                >
                  {post.isSummit ? '▲' : idx}
                </text>

                {/* Clean legible map callout */}
                <g transform={`translate(${x + labelOffsetX}, ${y - 6})`}>
                  <rect
                    x="-4"
                    y="-12"
                    width={boxWidth}
                    height="28"
                    rx="6"
                    fill={isDark ? 'rgba(11, 15, 20, 0.88)' : 'rgba(255, 255, 255, 0.92)'}
                    stroke={
                      isSelected
                        ? '#F59E0B'
                        : isDark
                        ? 'rgba(51,65,85,0.9)'
                        : 'rgba(203,213,225,1)'
                    }
                    strokeWidth="1"
                  />
                  <text
                    x="3"
                    y="-1"
                    className="text-[10.5px] font-semibold"
                    fill={isDark ? '#F1F5F9' : '#0F172A'}
                  >
                    {post.name.length > 24 ? `${post.name.slice(0, 23)}…` : post.name}
                  </text>
                  <text
                    x="3"
                    y="11"
                    className="text-[9.5px] font-mono tabular-nums"
                    fill={isDark ? '#94A3B8' : '#475569'}
                  >
                    {post.elevationM.toLocaleString('id-ID')} mdpl · {post.cumulativeKm} km
                  </text>
                </g>
              </g>
            );
          })}

          {/* Live Hiker GPS Beacon with Directional Cone */}
          {hikerXY && (
            <g data-testid="offline-hiker-beacon">
              <circle
                cx={hikerXY.x}
                cy={hikerXY.y}
                r="20"
                fill={trailPosition.isOffTrack ? '#F43F5E' : '#0EA5E9'}
                fillOpacity="0.22"
              />
              {/* Directional heading arrow */}
              <g transform={`translate(${hikerXY.x}, ${hikerXY.y}) rotate(${beaconRotationDeg})`}>
                <polygon
                  points="0,-16 -6,-6 6,-6"
                  fill={trailPosition.isOffTrack ? '#F43F5E' : '#38BDF8'}
                  stroke="#FFFFFF"
                  strokeWidth="1.2"
                />
              </g>
              <circle
                cx={hikerXY.x}
                cy={hikerXY.y}
                r="7"
                fill={trailPosition.isOffTrack ? '#F43F5E' : '#0EA5E9'}
                stroke="#FFFFFF"
                strokeWidth="2.5"
              />
            </g>
          )}
        </g>
      </svg>

      {/* Top-Left Offline Topo & Live Trail Guidance HUD */}
      <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 max-w-[calc(100%-68px)] px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 backdrop-blur-sm border border-slate-200 dark:border-slate-800 text-xs space-y-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
            Topografi Offline · {mountain.name}
          </p>
          {isTracking && (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              LIVE
            </span>
          )}
        </div>
        {hikerCoords ? (
          <p
            className={`text-[11px] font-mono tabular-nums truncate ${
              trailPosition.isOffTrack
                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {trailPosition.isOffTrack
              ? `Keluar jalur ${trailPosition.deviationMeters}m · Arah ${trailPosition.compassToTrail} (${trailPosition.bearingToTrailDeg}°)`
              : `Di Jalur (±${trailPosition.deviationMeters}m)${
                  trailPosition.compassToNextPost
                    ? ` · ${trailPosition.compassToNextPost} ${trailPosition.bearingToNextPostDeg}°`
                    : ''
                } · ${trailPosition.trailProgressPercent}%`}
          </p>
        ) : (
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
            {mountain.mainRoute} · {mountain.posts.length} Pos · GPS Satelit Siap Offline
          </p>
        )}
      </div>

      {/* Top-Right Compass, Zoom & Auto-Follow GPS Controls */}
      <div
        className={`absolute top-2.5 right-2.5 sm:top-3 sm:right-3 flex flex-col ${
          compact ? 'gap-1 sm:gap-1.5' : 'gap-1.5'
        }`}
      >
        <div
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-11 h-11 sm:w-10 sm:h-10'
          } rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-slate-700 dark:text-slate-200`}
          title="Arah Utara"
        >
          <Compass className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500" />
          <span className="text-[9px] font-mono font-semibold leading-none mt-0.5">U</span>
        </div>
        <button
          type="button"
          onClick={handleCenterOnGps}
          aria-label="Ikuti posisi GPS di peta offline"
          title={autoFollow ? 'Auto-ikuti GPS aktif' : 'Pusatkan ke posisi GPS'}
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-11 h-11 sm:w-10 sm:h-10'
          } rounded-lg border flex items-center justify-center transition-colors ${
            autoFollow
              ? 'bg-sky-500 text-white border-sky-400 shadow-sm'
              : 'bg-white/92 dark:bg-[#0B0F14]/92 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <LocateFixed className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.25).toFixed(2))))}
          aria-label="Perbesar peta topografi"
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-11 h-11 sm:w-10 sm:h-10'
          } rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors`}
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
          aria-label="Perkecil peta topografi"
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-11 h-11 sm:w-10 sm:h-10'
          } rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors`}
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={resetView}
          aria-label="Reset tampilan peta topografi"
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-11 h-11 sm:w-10 sm:h-10'
          } rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors`}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Scale & Legend Bar */}
      <div
        className={`absolute bottom-2.5 left-2.5 right-2.5 sm:bottom-3 sm:left-3 sm:right-3 flex items-center justify-between gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 backdrop-blur-sm border border-slate-200 dark:border-slate-800 ${
          compact ? 'text-[10px] sm:text-[11px] overflow-x-auto' : 'flex-wrap text-[11px]'
        } text-slate-600 dark:text-slate-300`}
      >
        <div
          className={`flex items-center ${
            compact ? 'gap-2.5 whitespace-nowrap shrink-0' : 'gap-2.5 sm:gap-3 flex-wrap'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-blue-500 inline-block" /> Basecamp
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-500 inline-block" /> Jalur/Camp
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-amber-400 inline-block" /> Puncak
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-sky-400 inline-block" /> Jejak GPS
          </span>
        </div>
        <span className="hidden sm:inline font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
          {autoFollow ? 'Ikuti GPS Aktif · ' : ''}Skala {(1 / zoom).toFixed(2)}×
        </span>
      </div>
    </div>
  );
};
