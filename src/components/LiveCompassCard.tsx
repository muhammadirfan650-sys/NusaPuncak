import React, { useState } from 'react';
import {
  Compass,
  MapPinPlus,
  Navigation,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react';
import {
  ActiveCompassTarget,
  CompassSource,
  MapOrientationMode,
} from '../types/hiking';
import {
  CompassTargetSummary,
  degreesToCompassShort,
  formatDistanceCompact,
  getRelativeTurnGuidance,
} from '../utils/antiLostNav';
import { CompassPermissionState } from '../hooks/useLiveCompass';

interface LiveCompassCardProps {
  headingDeg: number;
  compassSource: CompassSource;
  permissionState: CompassPermissionState;
  onRequestCompassPermission: () => void;
  manualHeadingDeg: number | null;
  onChangeManualHeading: (deg: number | null) => void;
  mapOrientation: MapOrientationMode;
  onToggleMapOrientation: () => void;
  targetSummary: CompassTargetSummary;
  activeCompassTarget: ActiveCompassTarget;
  onResetTargetToTrail: () => void;
  trackBackActive: boolean;
  canActivateTrackBack: boolean;
  onToggleTrackBack: () => void;
  onOpenAddWaypoint: () => void;
  batterySaver?: boolean;
  compact?: boolean;
}

const ACCENT_STYLES: Record<
  CompassTargetSummary['accent'],
  { arrow: string; ring: string; badgeText: string; surface: string }
> = {
  red: {
    arrow: '#F43F5E',
    ring: 'border-red-500/50',
    badgeText: 'text-red-500 dark:text-red-300',
    surface: 'bg-red-500/10 border-red-500/40',
  },
  orange: {
    arrow: '#F97316',
    ring: 'border-orange-500/50',
    badgeText: 'text-orange-600 dark:text-orange-300',
    surface: 'bg-orange-500/10 border-orange-500/40',
  },
  amber: {
    arrow: '#F59E0B',
    ring: 'border-amber-500/50',
    badgeText: 'text-amber-600 dark:text-amber-300',
    surface: 'bg-amber-500/10 border-amber-500/40',
  },
  sky: {
    arrow: '#38BDF8',
    ring: 'border-sky-500/40',
    badgeText: 'text-sky-600 dark:text-sky-300',
    surface: 'bg-sky-500/10 border-sky-500/35',
  },
  emerald: {
    arrow: '#10B981',
    ring: 'border-emerald-500/40',
    badgeText: 'text-emerald-600 dark:text-emerald-300',
    surface: 'bg-emerald-500/10 border-emerald-500/35',
  },
};

export const LiveCompassCard: React.FC<LiveCompassCardProps> = ({
  headingDeg,
  compassSource,
  permissionState,
  onRequestCompassPermission,
  manualHeadingDeg,
  onChangeManualHeading,
  mapOrientation,
  onToggleMapOrientation,
  targetSummary,
  activeCompassTarget,
  onResetTargetToTrail,
  trackBackActive,
  canActivateTrackBack,
  onToggleTrackBack,
  onOpenAddWaypoint,
  batterySaver = false,
  compact = false,
}) => {
  const [showCalibrator, setShowCalibrator] = useState(false);

  const accent = ACCENT_STYLES[targetSummary.accent];
  const turnGuidance =
    targetSummary.targetBearingDeg !== null
      ? getRelativeTurnGuidance(headingDeg, targetSummary.targetBearingDeg)
      : null;

  const arrowRotationDeg = turnGuidance ? turnGuidance.relativeDeg : 0;
  const headingShort = degreesToCompassShort(headingDeg);
  const sourceLabel =
    compassSource === 'magnetometer'
      ? 'Sensor Magnetik'
      : compassSource === 'simulasi'
      ? 'Arah Uji Manual'
      : 'Arah Gerak GPS';

  const dialSize = compact ? 104 : 116;

  return (
    <section
      data-testid={compact ? 'focus-live-compass-card' : 'live-compass-card'}
      aria-label="Kompas live, panah arah, dan TrackBack"
      className={`rounded-2xl border ${
        compact
          ? 'border-slate-800 bg-[#121A24] text-slate-100 p-4'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-4 sm:p-5'
      } space-y-3.5`}
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-emerald-500 shrink-0" />
          <div className="min-w-0">
            <h2
              className={`text-sm font-semibold truncate ${
                compact ? 'text-white' : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              Kompas Live &amp; Arah Target
            </h2>
            <p
              className={`text-[11px] truncate ${
                compact ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {sourceLabel} · Peta{' '}
              {mapOrientation === 'heading-up' ? 'Ikuti Arah Hadap' : 'Utara di Atas'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCalibrator((v) => !v)}
          aria-expanded={showCalibrator}
          aria-label="Atur uji arah hadap kompas"
          title="Uji / kalibrasi arah hadap kompas"
          className={`min-h-[36px] min-w-[36px] rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
            showCalibrator || manualHeadingDeg !== null
              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-500 dark:text-emerald-300'
              : compact
              ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Instrument Row: Live Rotating Dial + Turn Guidance */}
      <div className="flex items-center gap-3.5 sm:gap-4">
        {/* Live SVG Compass Dial */}
        <div
          className="relative shrink-0 flex items-center justify-center"
          style={{ width: dialSize, height: dialSize }}
        >
          <svg
            width={dialSize}
            height={dialSize}
            viewBox="0 0 120 120"
            role="img"
            aria-label={`Kompas menghadap ${headingDeg} derajat ${headingShort}`}
            className="overflow-visible"
          >
            {/* Outer instrument ring */}
            <circle
              cx={60}
              cy={60}
              r={55}
              fill={compact ? '#0A1017' : 'currentColor'}
              className={compact ? '' : 'text-slate-50 dark:text-[#0A1017]'}
              stroke={compact ? '#334155' : 'rgba(148,163,184,0.35)'}
              strokeWidth={1.5}
            />

            {/* Top fixed lubber line (direction phone is pointing) */}
            <polygon points="60,2 56,9 64,9" fill="#10B981" />

            {/* Rotating Compass Rose (-headingDeg so North sits at true relative bearing) */}
            <g
              style={{
                transform: `rotate(${-headingDeg}deg)`,
                transformOrigin: '60px 60px',
                transition: batterySaver ? 'none' : 'transform 140ms ease-out',
              }}
            >
              {Array.from({ length: 24 }).map((_, i) => {
                const angle = i * 15;
                const isCardinal = i % 6 === 0;
                const r1 = isCardinal ? 46 : 49;
                const r2 = 53;
                const rad = ((angle - 90) * Math.PI) / 180;
                return (
                  <line
                    key={angle}
                    x1={60 + r1 * Math.cos(rad)}
                    y1={60 + r1 * Math.sin(rad)}
                    x2={60 + r2 * Math.cos(rad)}
                    y2={60 + r2 * Math.sin(rad)}
                    stroke={
                      angle === 0
                        ? '#F43F5E'
                        : isCardinal
                        ? '#94A3B8'
                        : 'rgba(148,163,184,0.45)'
                    }
                    strokeWidth={angle === 0 ? 2.4 : isCardinal ? 1.6 : 1}
                  />
                );
              })}

              {/* Cardinal letters (U, T, S, B) stay upright while orbiting outside the arrow radius */}
              {(
                [
                  { label: 'U', deg: 0, fill: '#F43F5E', cls: 'text-[10.5px] font-mono font-extrabold' },
                  { label: 'T', deg: 90, fill: compact ? '#CBD5E1' : '#64748B', cls: 'text-[9.5px] font-mono font-bold' },
                  { label: 'S', deg: 180, fill: compact ? '#CBD5E1' : '#64748B', cls: 'text-[9.5px] font-mono font-bold' },
                  { label: 'B', deg: 270, fill: compact ? '#CBD5E1' : '#64748B', cls: 'text-[9.5px] font-mono font-bold' },
                ] as const
              ).map(({ label, deg, fill, cls }) => {
                const rad = ((deg - 90) * Math.PI) / 180;
                const cx = 60 + 38.5 * Math.cos(rad);
                const cy = 60 + 38.5 * Math.sin(rad);
                return (
                  <text
                    key={label}
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={fill}
                    className={cls}
                    transform={`rotate(${headingDeg} ${cx} ${cy})`}
                  >
                    {label}
                  </text>
                );
              })}
            </g>

            {/* Target Direction Guidance Arrow (relative to current phone heading) */}
            {targetSummary.targetBearingDeg !== null && (
              <g
                data-testid="compass-target-arrow"
                style={{
                  transform: `rotate(${arrowRotationDeg}deg)`,
                  transformOrigin: '60px 60px',
                  transition: batterySaver ? 'none' : 'transform 160ms ease-out',
                }}
              >
                <line
                  x1={60}
                  y1={60}
                  x2={60}
                  y2={37}
                  stroke={accent.arrow}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
                <polygon points="60,29 54,39 66,39" fill={accent.arrow} />
              </g>
            )}

            {/* Center hub */}
            <circle cx={60} cy={60} r={4.8} fill={accent.arrow} stroke="#FFFFFF" strokeWidth={1.8} />
          </svg>
        </div>

        {/* Numeric Heading & Target Guidance Details */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <p
              data-testid="compass-heading-readout"
              className={`font-mono text-2xl font-bold tabular-nums tracking-tight ${
                compact ? 'text-white' : 'text-slate-900 dark:text-white'
              }`}
            >
              {headingDeg}°{' '}
              <span className="text-sm font-semibold text-emerald-500 dark:text-emerald-400">
                {headingShort}
              </span>
            </p>
            {targetSummary.distanceMeters !== null && (
              <span
                className={`font-mono text-xs font-bold tabular-nums shrink-0 ${accent.badgeText}`}
              >
                {formatDistanceCompact(targetSummary.distanceMeters)}
              </span>
            )}
          </div>

          {/* Active Target Box */}
          <div className={`rounded-xl border px-2.5 py-2 space-y-0.5 ${accent.surface}`}>
            <div className="flex items-center justify-between gap-1.5">
              <p
                data-testid="compass-target-title"
                className={`text-xs font-bold truncate ${
                  compact ? 'text-white' : 'text-slate-900 dark:text-white'
                }`}
              >
                {targetSummary.title}
              </p>
              {activeCompassTarget.type !== 'trail' && (
                <button
                  type="button"
                  onClick={onResetTargetToTrail}
                  aria-label="Kembalikan target kompas ke jalur resmi"
                  className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 text-slate-500 dark:text-slate-300 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p
              data-testid="compass-turn-guidance"
              className={`text-xs font-semibold ${accent.badgeText}`}
            >
              {turnGuidance
                ? `${turnGuidance.label} (${targetSummary.targetBearingDeg}° ${targetSummary.targetCompass})`
                : targetSummary.subtitle}
            </p>
            {turnGuidance && (
              <p
                className={`text-[11px] truncate ${
                  compact ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {targetSummary.subtitle}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* iOS Compass Sensor Permission Prompt (only shown on iOS Safari when permission is required) */}
      {permissionState === 'prompt' && (
        <button
          type="button"
          onClick={onRequestCompassPermission}
          className="w-full min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Compass className="w-4 h-4" />
          Aktifkan Sensor Kompas Perangkat (iOS)
        </button>
      )}

      {/* Optional Manual Heading Calibration / Desktop Test Slider */}
      {showCalibrator && (
        <div
          data-testid="compass-calibrator"
          className={`rounded-xl border p-3 space-y-2 text-xs ${
            compact
              ? 'border-slate-800 bg-[#0B1017]'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1017]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={compact ? 'focus-heading-slider' : 'map-heading-slider'} className="font-semibold">
              Simulasi / Kalibrasi Arah Hadap
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums font-bold text-emerald-500">
                {headingDeg}° {headingShort}
              </span>
              {manualHeadingDeg !== null && (
                <button
                  type="button"
                  onClick={() => onChangeManualHeading(null)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-emerald-500 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Auto
                </button>
              )}
            </div>
          </div>
          <input
            id={compact ? 'focus-heading-slider' : 'map-heading-slider'}
            type="range"
            min={0}
            max={359}
            step={1}
            value={headingDeg}
            onChange={(e) => onChangeManualHeading(Number(e.target.value))}
            className="w-full accent-emerald-500 cursor-pointer"
          />
        </div>
      )}

      {/* 3 Primary Glove-Friendly Field Action Controls */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          data-testid={compact ? 'focus-orientation-toggle' : 'compass-orientation-toggle'}
          aria-pressed={mapOrientation === 'heading-up'}
          onClick={onToggleMapOrientation}
          className={`min-h-[44px] px-2 rounded-xl border text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 whitespace-nowrap touch-manipulation cursor-pointer ${
            mapOrientation === 'heading-up'
              ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : compact
              ? 'border-slate-700 bg-slate-900/80 text-slate-200 hover:bg-slate-800'
              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Navigation className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {mapOrientation === 'heading-up' ? 'Arah Hadap' : 'Utara Atas'}
          </span>
        </button>

        <button
          type="button"
          data-testid={compact ? 'focus-trackback-toggle' : 'compass-trackback-toggle'}
          aria-pressed={trackBackActive}
          disabled={!trackBackActive && !canActivateTrackBack}
          onClick={onToggleTrackBack}
          title={
            canActivateTrackBack || trackBackActive
              ? 'Balikkan jejak GPS yang sudah dilalui untuk kembali ke titik awal'
              : 'Mulai pelacakan minimal 2 titik GPS untuk mengaktifkan TrackBack'
          }
          className={`min-h-[44px] px-2 rounded-xl border text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 whitespace-nowrap touch-manipulation cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            trackBackActive
              ? 'border-orange-500 bg-orange-500 text-slate-950 font-bold'
              : compact
              ? 'border-slate-700 bg-slate-900/80 text-slate-200 hover:bg-slate-800'
              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Undo2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{trackBackActive ? 'Stop Balik' : 'TrackBack'}</span>
        </button>

        <button
          type="button"
          data-testid={compact ? 'focus-add-pin-btn' : 'compass-add-pin-btn'}
          onClick={onOpenAddWaypoint}
          className={`min-h-[44px] px-2 rounded-xl border text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 whitespace-nowrap touch-manipulation cursor-pointer ${
            compact
              ? 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              : 'border-amber-500/45 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20'
          }`}
        >
          <MapPinPlus className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Tandai Titik</span>
        </button>
      </div>
    </section>
  );
};
