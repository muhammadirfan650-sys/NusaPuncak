import React, { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  BatteryCharging,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Compass,
  Droplets,
  Heart,
  Layers,
  MapPin,
  Maximize2,
  Mountain,
  Navigation,
  Pause,
  Play,
  Save,
  ShieldAlert,
  Tent,
  Thermometer,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ActiveCompassTarget,
  ClimbDirection,
  CompassSource,
  Coordinates,
  GeoJsonFeatureCollection,
  HikingPost,
  MapEngineType,
  MapOrientationMode,
  MountainInfo,
  MountainWeatherData,
  PersonalWaypoint,
  ResolvedTrailRoute,
  TrackPoint,
  TrailJunctionWarning,
} from '../types/hiking';
import { ActiveClimbSnapshot } from '../utils/activeClimb';
import { CompassTargetSummary, NearbyJunctionAlert } from '../utils/antiLostNav';
import {
  formatDurationCompact,
  formatStopwatch,
  TrailPositionStatus,
} from '../utils/hikingMath';
import { CompassPermissionState } from '../hooks/useLiveCompass';
import { LiveCompassCard } from './LiveCompassCard';
import { LiveTrailMap } from './LiveTrailMap';
import { JunctionProximityBanner } from './WaypointManagerSheet';

export interface OffTrackAlarmUiState {
  isOffTrack: boolean;
  elapsedSec: number;
  alarmActive: boolean;
  secondsUntilAlarm: number;
  isMuted: boolean;
}

interface ActiveClimbBarProps {
  mountain: MountainInfo;
  isTracking: boolean;
  hasSessionProgress: boolean;
  hikerElevationM: number;
  elapsedSeconds: number;
  trailPosition: TrailPositionStatus;
  snapshot: ActiveClimbSnapshot;
  climbDirection: ClimbDirection;
  onChangeClimbDirection: (dir: ClimbDirection) => void;
  batterySaverMode: boolean;
  offTrackAlarm: OffTrackAlarmUiState;
  liveHeartRateBpm: number | null;
  onStartOrResume: () => void;
  onPause: () => void;
  onOpenFocusCockpit: () => void;
  onOpenMapTab: () => void;
  isOnMapTab: boolean;
}

export const ActiveClimbBar: React.FC<ActiveClimbBarProps> = ({
  mountain,
  isTracking,
  hasSessionProgress,
  hikerElevationM,
  elapsedSeconds,
  trailPosition,
  snapshot,
  climbDirection,
  onChangeClimbDirection,
  batterySaverMode,
  offTrackAlarm,
  liveHeartRateBpm,
  onStartOrResume,
  onPause,
  onOpenFocusCockpit,
  onOpenMapTab,
  isOnMapTab,
}) => {
  const isOffTrack = hasSessionProgress && trailPosition.isOffTrack;
  const isDescent = climbDirection === 'turun';

  return (
    <section
      data-testid="active-climb-bar"
      aria-label="Ringkasan pendakian yang sedang berlangsung"
      className={`mb-tab-enter border-b ${
        batterySaverMode ? '' : 'transition-colors'
      } ${
        isOffTrack
          ? 'bg-red-950/95 border-red-500/50 text-white'
          : isTracking
          ? 'bg-emerald-950/95 dark:bg-[#0D1E1B] border-emerald-500/35 text-white'
          : 'bg-slate-900 dark:bg-[#111923] border-white/[0.08] text-slate-100'
      }`}
    >
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-2.5 space-y-2">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Left: Climb Status + Current Position & Next Pos */}
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              {(isOffTrack || isTracking) && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isOffTrack
                      ? `bg-red-400 ${batterySaverMode ? '' : 'animate-ping'}`
                      : `bg-emerald-400 ${batterySaverMode ? '' : 'animate-pulse'}`
                  }`}
                />
              )}
              <span className="text-[11px] font-mono font-bold tracking-wide text-emerald-300 shrink-0">
                {isOffTrack
                  ? offTrackAlarm.alarmActive
                    ? 'ALARM KELUAR JALUR'
                    : 'KELUAR JALUR'
                  : isTracking
                  ? isDescent
                    ? 'SEDANG TURUN'
                    : 'SEDANG NAIK'
                  : 'JEDA PENDAKIAN'}
              </span>
              <span className="text-xs sm:text-sm font-semibold text-white truncate">
                {mountain.name} · {mountain.activeBasecamp?.shortName || mountain.mainRoute}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-slate-200">
              <span className="text-emerald-300 font-bold">
                {Math.round(hikerElevationM).toLocaleString('id-ID')} mdpl
              </span>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span>
                {trailPosition.nextPost ? (
                  <>
                    Ke <strong className="font-sans text-white">{trailPosition.nextPost.name}</strong>{' '}
                    ({trailPosition.distanceToNextKm?.toFixed(2) ?? '0.00'} km
                    {snapshot.etaMinutesToNextPost !== null
                      ? ` · ~${formatDurationCompact(snapshot.etaMinutesToNextPost)}`
                      : ''}
                    )
                  </>
                ) : (
                  <strong className="font-sans text-amber-300">
                    {isDescent ? 'Tiba di Basecamp!' : 'Tiba di Puncak!'}
                  </strong>
                )}
              </span>
              {elapsedSeconds > 0 && (
                <>
                  <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
                    ·
                  </span>
                  <span className="hidden sm:inline text-slate-300">
                    {formatStopwatch(elapsedSeconds)}
                  </span>
                </>
              )}
              {liveHeartRateBpm !== null && (
                <>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-rose-300 inline-flex items-center gap-1">
                    <Heart className="w-3 h-3" />
                    {liveHeartRateBpm} bpm
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Right: Quick 1-Tap Direction Toggle + Field Controls */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              role="group"
              aria-label="Arah pendakian"
              className="inline-flex items-center p-0.5 rounded-lg bg-white/10 border border-white/15 text-[11px]"
            >
              <button
                type="button"
                data-testid="bar-mode-naik"
                aria-pressed={climbDirection === 'naik'}
                onClick={() => onChangeClimbDirection('naik')}
                className={`min-h-[32px] px-2 rounded-md font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  climbDirection === 'naik'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                <ArrowUpRight className="w-3 h-3" />
                Naik
              </button>
              <button
                type="button"
                data-testid="bar-mode-turun"
                aria-pressed={climbDirection === 'turun'}
                onClick={() => onChangeClimbDirection('turun')}
                className={`min-h-[32px] px-2 rounded-md font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  climbDirection === 'turun'
                    ? 'bg-sky-400 text-slate-950'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                <ArrowDownRight className="w-3 h-3" />
                Turun
              </button>
            </div>

            {isTracking ? (
              <button
                type="button"
                onClick={onPause}
                className="min-h-[36px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                Jeda
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartOrResume}
                className="min-h-[36px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {hasSessionProgress ? 'Lanjutkan' : isDescent ? 'Mulai Turun' : 'Mulai Mendaki'}
              </button>
            )}

            <button
              type="button"
              data-testid="open-focus-mode-btn"
              onClick={onOpenFocusCockpit}
              className="min-h-[36px] px-3 rounded-lg bg-white/12 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5 text-emerald-300" />
              Mode Fokus
            </button>

            {!isOnMapTab && (
              <button
                type="button"
                onClick={onOpenMapTab}
                className="min-h-[36px] px-2.5 rounded-lg border border-white/15 hover:bg-white/10 text-slate-200 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                Peta
              </button>
            )}
          </div>
        </div>

        {/* Thin Visual Target Progress Bar */}
        <div className="flex items-center gap-2.5">
          <div
            className="flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden"
            role="progressbar"
            aria-label={`Progres menuju ${snapshot.destinationLabel}`}
            aria-valuenow={hasSessionProgress ? trailPosition.trailProgressPercent : 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full ${batterySaverMode ? '' : 'transition-all duration-500'} ${
                isOffTrack ? 'bg-red-400' : isDescent ? 'bg-sky-400' : 'bg-emerald-400'
              }`}
              style={{
                width: `${hasSessionProgress ? Math.max(4, trailPosition.trailProgressPercent) : 0}%`,
              }}
            />
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-300 shrink-0">
            {hasSessionProgress ? `${trailPosition.trailProgressPercent}%` : '0%'} · Sisa{' '}
            {isDescent ? '-' : '+'}
            {snapshot.remainingElevationToTargetM.toLocaleString('id-ID')}m ke{' '}
            {snapshot.destinationLabel}
          </span>
        </div>
      </div>
    </section>
  );
};

interface ActiveClimbCockpitModalProps {
  isOpen: boolean;
  onClose: () => void;
  mountain: MountainInfo;
  weather: MountainWeatherData | null;
  isTracking: boolean;
  trackingSource: 'gps' | 'simulasi';
  onChangeTrackingSource: (src: 'gps' | 'simulasi') => void;
  climbDirection: ClimbDirection;
  onChangeClimbDirection: (dir: ClimbDirection) => void;
  batterySaverMode: boolean;
  onToggleBatterySaver: () => void;
  offTrackAlarm: OffTrackAlarmUiState;
  onToggleMuteOffTrackAlarm: () => void;
  onTestOffTrackAlarm: () => void;
  hikerCoords: Coordinates | null;
  hikerElevationM: number;
  distanceTrackedKm: number;
  elevationGainM: number;
  elapsedSeconds: number;
  recordedPoints: TrackPoint[];
  hikerHeadingDeg: number | null;
  selectedPost: HikingPost | null;
  onSelectPost: (post: HikingPost | null) => void;
  mapEngine: MapEngineType;
  onChangeMapEngine: (engine: MapEngineType) => void;
  isOfflineMode: boolean;
  onToggleOfflineMode: () => void;
  canSaveTrack: boolean;
  trailPosition: TrailPositionStatus;
  snapshot: ActiveClimbSnapshot;
  liveHeartRateBpm: number | null;
  onStartOrResume: () => void;
  onPause: () => void;
  onSaveTrack: () => void;
  onOpenMap: () => void;
  onOpenSos: () => void;
  trailRoute?: ResolvedTrailRoute | null;
  customGpxRoute?: ResolvedTrailRoute | null;
  storedGeoJson?: GeoJsonFeatureCollection | null;
  trailLoading?: boolean;
  // Anti-lost navigation props
  mapOrientation: MapOrientationMode;
  onToggleMapOrientation: () => void;
  compassHeadingDeg: number;
  compassSource: CompassSource;
  compassPermissionState: CompassPermissionState;
  onRequestCompassPermission: () => void;
  manualHeadingDeg: number | null;
  onChangeManualHeading: (deg: number | null) => void;
  compassTargetSummary: CompassTargetSummary;
  activeCompassTarget: ActiveCompassTarget;
  onResetTargetToTrail: () => void;
  trackBackActive: boolean;
  trackBackPath: Coordinates[] | null;
  canActivateTrackBack: boolean;
  onToggleTrackBack: () => void;
  junctionWarnings: TrailJunctionWarning[];
  nearbyJunctionAlert: NearbyJunctionAlert | null;
  selectedJunctionId: string | null;
  onSelectJunction: (junction: TrailJunctionWarning | null) => void;
  personalWaypoints: PersonalWaypoint[];
  onTargetWaypoint: (wp: PersonalWaypoint) => void;
  onDeleteWaypoint: (id: string) => void;
  onOpenAddWaypoint: () => void;
}

export const ActiveClimbCockpitModal: React.FC<ActiveClimbCockpitModalProps> = ({
  isOpen,
  onClose,
  mountain,
  weather,
  isTracking,
  trackingSource,
  onChangeTrackingSource,
  climbDirection,
  onChangeClimbDirection,
  batterySaverMode,
  onToggleBatterySaver,
  offTrackAlarm,
  onToggleMuteOffTrackAlarm,
  onTestOffTrackAlarm,
  hikerCoords,
  hikerElevationM,
  distanceTrackedKm,
  elevationGainM,
  elapsedSeconds,
  recordedPoints,
  hikerHeadingDeg,
  selectedPost,
  onSelectPost,
  mapEngine,
  onChangeMapEngine,
  isOfflineMode,
  onToggleOfflineMode,
  canSaveTrack,
  trailPosition,
  snapshot,
  liveHeartRateBpm,
  onStartOrResume,
  onPause,
  onSaveTrack,
  onOpenMap,
  onOpenSos,
  trailRoute = null,
  customGpxRoute = null,
  storedGeoJson = null,
  trailLoading = false,
  mapOrientation,
  onToggleMapOrientation,
  compassHeadingDeg,
  compassSource,
  compassPermissionState,
  onRequestCompassPermission,
  manualHeadingDeg,
  onChangeManualHeading,
  compassTargetSummary,
  activeCompassTarget,
  onResetTargetToTrail,
  trackBackActive,
  trackBackPath,
  canActivateTrackBack,
  onToggleTrackBack,
  junctionWarnings,
  nearbyJunctionAlert,
  selectedJunctionId,
  onSelectJunction,
  personalWaypoints,
  onTargetWaypoint,
  onDeleteWaypoint,
  onOpenAddWaypoint,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const hasCoords = Boolean(hikerCoords);
  const progressPct = hasCoords ? trailPosition.trailProgressPercent : 0;
  const isDescent = climbDirection === 'turun';

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] bg-[#070B10] flex flex-col overflow-hidden overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="focus-climb-title"
      data-testid="active-climb-cockpit"
    >
      {/* Pinned Top Bar — Never scrolls out of view on mobile */}
      <div
        data-testid="focus-cockpit-header"
        className="shrink-0 z-20 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 px-4 sm:px-6 bg-[#070B10]/95 backdrop-blur-xl border-b border-white/[0.1] transform-gpu"
      >
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              data-testid="back-focus-mode-btn"
              onClick={onClose}
              aria-label="Kembali dari Mode Fokus Mendaki"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.12] text-slate-100 flex items-center justify-center shrink-0 transition-colors active:scale-95 touch-manipulation cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-mono">
                {(isTracking || (hasCoords && trailPosition.isOffTrack)) && (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      hasCoords && trailPosition.isOffTrack
                        ? `bg-red-500 ${batterySaverMode ? '' : 'animate-ping'}`
                        : `bg-emerald-400 ${batterySaverMode ? '' : 'animate-pulse'}`
                    }`}
                  />
                )}
                <span className="font-semibold text-emerald-400 truncate">
                  Mode Fokus · {isDescent ? 'Turun ke Basecamp' : 'Naik ke Puncak'}
                </span>
              </div>
              <h2
                id="focus-climb-title"
                className="font-display text-lg sm:text-2xl font-bold text-white leading-tight truncate"
              >
                {mountain.name}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                {mountain.mainRoute} · Puncak {mountain.elevationM.toLocaleString('id-ID')} mdpl
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="close-focus-mode-btn"
            onClick={onClose}
            aria-label="Tutup Mode Fokus Mendaki"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/95 hover:bg-slate-700 border border-white/[0.14] text-white flex items-center justify-center shrink-0 transition-colors active:scale-95 touch-manipulation cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Independent Scrollable Cockpit Body */}
      <div
        data-testid="focus-cockpit-scroll"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
      >
        <div className="mb-modal-in max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-[calc(2.5rem+env(safe-area-inset-bottom))] space-y-4 sm:space-y-5 text-slate-100">

        {/* Mode Naik / Turun + Mode Hemat Baterai Quick Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* Mode Naik / Turun Toggle */}
          <div className="rounded-xl border border-slate-800 bg-[#121A24] p-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-300 pl-1">Arah Perjalanan</span>
            <div
              role="group"
              aria-label="Mode Naik atau Mode Turun"
              className="inline-flex p-0.5 rounded-lg bg-[#090E14] border border-slate-800 text-xs"
            >
              <button
                type="button"
                data-testid="focus-mode-naik"
                aria-pressed={climbDirection === 'naik'}
                onClick={() => onChangeClimbDirection('naik')}
                className={`min-h-[34px] px-3 rounded-md font-bold inline-flex items-center gap-1 cursor-pointer ${
                  climbDirection === 'naik'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                Mode Naik
              </button>
              <button
                type="button"
                data-testid="focus-mode-turun"
                aria-pressed={climbDirection === 'turun'}
                onClick={() => onChangeClimbDirection('turun')}
                className={`min-h-[34px] px-3 rounded-md font-bold inline-flex items-center gap-1 cursor-pointer ${
                  climbDirection === 'turun'
                    ? 'bg-sky-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowDownRight className="w-3.5 h-3.5" />
                Mode Turun
              </button>
            </div>
          </div>

          {/* Mode Hemat Baterai Toggle */}
          <button
            type="button"
            data-testid="battery-saver-toggle"
            aria-pressed={batterySaverMode}
            onClick={onToggleBatterySaver}
            className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 text-left cursor-pointer ${
              batterySaverMode
                ? 'border-amber-400/60 bg-amber-500/15 text-amber-100'
                : 'border-slate-800 bg-[#121A24] text-slate-200 hover:bg-slate-800/70'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <BatteryCharging
                className={`w-4 h-4 shrink-0 ${
                  batterySaverMode ? 'text-amber-400' : 'text-slate-400'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">
                  Mode Hemat Baterai {batterySaverMode ? 'AKTIF' : 'Nonaktif'}
                </p>
                <p className="text-[10.5px] text-slate-400 truncate">
                  {batterySaverMode
                    ? 'GPS tiap 20 dtk (30 dtk layar mati) · Animasi mati'
                    : 'Polling GPS 1 dtk · Ketuk untuk hemat daya'}
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold shrink-0 ${
                batterySaverMode ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {batterySaverMode ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        {/* High-Visibility On-Track / Off-Track Status + Haptic/Beep Alarm Banner */}
        {hasCoords && trailPosition.isOffTrack ? (
          <div
            role="alert"
            data-testid="focus-offtrack-alert"
            className="rounded-2xl border-2 border-red-500 bg-red-950/75 p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-base font-bold text-red-200">
                    {offTrackAlarm.alarmActive
                      ? `ALARM GETAR & BIP AKTIF · KELUAR JALUR ${trailPosition.deviationMeters}M`
                      : `KELUAR JALUR ${trailPosition.deviationMeters} METER`}
                  </p>
                  <p className="text-sm text-red-100 mt-1">
                    Kembali ke arah{' '}
                    <strong className="font-mono">
                      {trailPosition.compassToTrail} ({trailPosition.bearingToTrailDeg}°)
                    </strong>{' '}
                    untuk masuk kembali ke {mountain.mainRoute}.
                  </p>
                  <p className="text-xs font-mono text-red-300 mt-1">
                    {offTrackAlarm.alarmActive
                      ? `Durasi di luar jalur: ${Math.round(offTrackAlarm.elapsedSec)} dtk · Getar & bip berulang tiap 15 dtk`
                      : `Alarm getar & bip otomatis aktif dalam ${offTrackAlarm.secondsUntilAlarm} dtk`}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleMuteOffTrackAlarm}
                className="min-h-[36px] px-3 rounded-lg bg-red-900/90 hover:bg-red-800 border border-red-400/40 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {offTrackAlarm.isMuted ? (
                  <>
                    <Bell className="w-3.5 h-3.5" /> Aktifkan Suara &amp; Getar
                  </>
                ) : (
                  <>
                    <BellOff className="w-3.5 h-3.5" /> Bisukan Alarm
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onTestOffTrackAlarm}
                className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-red-100 cursor-pointer"
              >
                Bunyikan Ulang Alarm
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2 font-semibold text-emerald-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              {hasCoords ? 'Berada di Jalur Resmi' : 'Siap Mulai Pelacakan'}
            </span>
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums text-xs sm:text-sm text-emerald-200">
                {hasCoords
                  ? `Deviasi ±${trailPosition.deviationMeters}m · ${progressPct}%`
                  : `Alarm >60m/30dtk Siap`}
              </span>
              <button
                type="button"
                onClick={onTestOffTrackAlarm}
                data-testid="test-offtrack-alarm-btn"
                title="Uji getar & bip peringatan keluar jalur"
                className="px-2 py-1 rounded-md border border-emerald-500/40 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/15 cursor-pointer"
              >
                Tes Alarm
              </button>
            </div>
          </div>
        )}

        {/* Proximity Alert for Hazardous Trail Junctions (<= 120m) */}
        <JunctionProximityBanner
          nearbyAlert={nearbyJunctionAlert}
          climbDirection={climbDirection}
          onInspectJunction={(j) => onSelectJunction(j)}
          compact={true}
        />

        {/* Compact Live Compass, Turn-by-Turn Arrow, Heading-Up Toggle, TrackBack & Quick Pin */}
        <LiveCompassCard
          headingDeg={compassHeadingDeg}
          compassSource={compassSource}
          permissionState={compassPermissionState}
          onRequestCompassPermission={onRequestCompassPermission}
          manualHeadingDeg={manualHeadingDeg}
          onChangeManualHeading={onChangeManualHeading}
          mapOrientation={mapOrientation}
          onToggleMapOrientation={onToggleMapOrientation}
          targetSummary={compassTargetSummary}
          activeCompassTarget={activeCompassTarget}
          onResetTargetToTrail={onResetTargetToTrail}
          trackBackActive={trackBackActive}
          canActivateTrackBack={canActivateTrackBack}
          onToggleTrackBack={onToggleTrackBack}
          onOpenAddWaypoint={onOpenAddWaypoint}
          batterySaver={batterySaverMode}
          compact={true}
        />

        {/* Embedded Live Map (OpenTopoMap, Esri Satellite, or Local GeoJSON Offline Topo) */}
        <section
          data-testid="focus-live-map-section"
          className="rounded-2xl border border-slate-800 bg-[#121A24] p-3.5 sm:p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Layers className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white truncate">
                  Peta &amp; Posisi Live (
                  {isOfflineMode || mapEngine === 'offline-topo'
                    ? 'Topo Offline GeoJSON'
                    : mapEngine === 'esri-satellite'
                    ? 'Satelit Esri'
                    : 'Medan OpenTopoMap'}
                  )
                </h3>
                <p className="text-[11px] font-mono tabular-nums text-slate-400 truncate flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-sky-400 shrink-0" />
                  {(hikerCoords ?? mountain.posts[0].coordinates).lat.toFixed(4)},{' '}
                  {(hikerCoords ?? mountain.posts[0].coordinates).lng.toFixed(4)}
                  {hikerCoords ? ' · Live GPS' : ' · Basecamp'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div
                role="group"
                aria-label="Pilih peta pada Mode Fokus"
                className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-lg bg-[#090E14] border border-slate-800 text-[11px] w-full sm:w-auto"
              >
                <button
                  type="button"
                  aria-pressed={!isOfflineMode && mapEngine === 'osm-terrain'}
                  onClick={() => onChangeMapEngine('osm-terrain')}
                  className={`min-h-[38px] sm:min-h-[34px] px-2.5 rounded-md font-semibold touch-manipulation cursor-pointer ${
                    !isOfflineMode && mapEngine === 'osm-terrain'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  Medan
                </button>
                <button
                  type="button"
                  aria-pressed={!isOfflineMode && mapEngine === 'esri-satellite'}
                  onClick={() => onChangeMapEngine('esri-satellite')}
                  className={`min-h-[38px] sm:min-h-[34px] px-2.5 rounded-md font-semibold touch-manipulation cursor-pointer ${
                    !isOfflineMode && mapEngine === 'esri-satellite'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  Satelit
                </button>
                <button
                  type="button"
                  aria-pressed={isOfflineMode || mapEngine === 'offline-topo'}
                  onClick={() => onChangeMapEngine('offline-topo')}
                  className={`min-h-[38px] sm:min-h-[34px] px-2.5 rounded-md font-semibold touch-manipulation cursor-pointer ${
                    isOfflineMode || mapEngine === 'offline-topo'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  Topo Offline
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleOfflineMode}
                className={`min-h-[38px] sm:min-h-[36px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap touch-manipulation cursor-pointer ${
                  isOfflineMode
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {isOfflineMode ? (
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                )}
                {isOfflineMode ? 'Offline' : 'Online'}
              </button>
            </div>
          </div>

          <LiveTrailMap
            mountain={mountain}
            selectedPost={selectedPost}
            onSelectPost={onSelectPost}
            hikerCoords={hikerCoords}
            recordedPoints={recordedPoints}
            mapEngine={mapEngine}
            isOfflineMode={isOfflineMode}
            isDark={true}
            isTracking={isTracking}
            trailPosition={trailPosition}
            hikerHeadingDeg={hikerHeadingDeg}
            trailRoute={trailRoute}
            customGpxRoute={customGpxRoute}
            storedGeoJson={storedGeoJson}
            trailLoading={trailLoading}
            batterySaver={batterySaverMode}
            compact={true}
            mapOrientation={mapOrientation}
            onToggleMapOrientation={onToggleMapOrientation}
            compassHeadingDeg={compassHeadingDeg}
            trackBackPath={trackBackActive ? trackBackPath : null}
            junctionWarnings={junctionWarnings}
            selectedJunctionId={selectedJunctionId}
            onSelectJunction={onSelectJunction}
            personalWaypoints={personalWaypoints}
            activeTargetWaypointId={
              activeCompassTarget.type === 'waypoint' ? activeCompassTarget.waypointId : null
            }
            onTargetWaypoint={onTargetWaypoint}
            onDeleteWaypoint={onDeleteWaypoint}
            onOpenAddWaypoint={onOpenAddWaypoint}
            climbDirection={climbDirection}
          />
        </section>

        {/* Primary Extra-Large Readability Metrics (Elevation + Next Pos Target) */}
        <div
          data-testid="focus-primary-metrics"
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <div className="rounded-2xl border border-slate-800 bg-[#121A24] p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Mountain className="w-4 h-4 text-emerald-400" />
                Elevasi Saat Ini
              </span>
              <span className="font-mono text-emerald-400 font-semibold">
                {progressPct}% ke {snapshot.destinationLabel}
              </span>
            </div>
            <p className="text-4xl sm:text-5xl font-mono font-bold tabular-nums text-white tracking-tight">
              {Math.round(hikerElevationM).toLocaleString('id-ID')}
              <span className="text-lg font-normal text-slate-400 ml-1.5">mdpl</span>
            </p>
            <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  isDescent ? 'bg-sky-400' : 'bg-emerald-400'
                } ${batterySaverMode ? '' : 'transition-all duration-500'}`}
                style={{ width: `${Math.max(hasCoords ? 5 : 0, progressPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-300">
              <span>
                {isDescent ? 'Sisa turun:' : 'Sisa naik:'}{' '}
                <strong className={isDescent ? 'text-sky-300' : 'text-amber-300'}>
                  {isDescent ? '-' : '+'}
                  {snapshot.remainingElevationToTargetM.toLocaleString('id-ID')} m
                </strong>
              </span>
              <span>
                Sisa jarak:{' '}
                <strong className="text-white">{snapshot.remainingKmToTarget} km</strong>
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#121A24] p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Navigation className="w-4 h-4 text-sky-400" />
                {isDescent ? 'Pos Berikutnya (Turun)' : 'Target Pos Berikutnya'}
              </span>
              {trailPosition.compassToNextPost && (
                <span className="font-mono text-sky-300 font-semibold">
                  {trailPosition.compassToNextPost} {trailPosition.bearingToNextPostDeg}°
                </span>
              )}
            </div>

            {trailPosition.nextPost ? (
              <>
                <div>
                  <p
                    data-testid="focus-next-post-name"
                    className="text-2xl sm:text-3xl font-bold text-white leading-tight"
                  >
                    {trailPosition.nextPost.name}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {trailPosition.nextPost.elevationM.toLocaleString('id-ID')} mdpl ·{' '}
                    {trailPosition.nextPost.terrainNote}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 font-mono tabular-nums">
                  <div>
                    <span className="text-[11px] font-sans text-slate-400 block">Jarak ke Pos</span>
                    <span className="text-xl font-bold text-sky-300">
                      {trailPosition.distanceToNextKm?.toFixed(2) ?? '0.00'} km
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-sans text-slate-400 block">Estimasi Tiba</span>
                    <span className="text-xl font-bold text-white">
                      {snapshot.etaMinutesToNextPost !== null
                        ? `~${formatDurationCompact(snapshot.etaMinutesToNextPost)}`
                        : '—'}
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-3 space-y-2">
                <p className="text-2xl font-bold text-amber-300">
                  Anda berada di {snapshot.targetPost.name}
                </p>
                {!isDescent ? (
                  <button
                    type="button"
                    onClick={() => onChangeClimbDirection('turun')}
                    className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowDownRight className="w-4 h-4" />
                    Beralih ke Mode Turun ke Basecamp
                  </button>
                ) : (
                  <p className="text-xs text-slate-300">
                    Pendakian selesai! Simpan jejak Anda ke Riwayat Pendakian.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Critical Field Checkpoints Ahead: Water, Camp, Summit Weather */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-slate-800 bg-[#121A24] p-3.5 space-y-1">
            <span className="text-slate-400 inline-flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5 text-sky-400" />
              Sumber Air Di Depan
            </span>
            {snapshot.nextWaterPost ? (
              <p className="text-sm font-semibold text-white">
                {snapshot.nextWaterPost.post.name}{' '}
                <span className="font-mono text-sky-300">
                  ({snapshot.nextWaterPost.distanceKm} km)
                </span>
              </p>
            ) : (
              <p className="text-sm font-semibold text-amber-300">
                Tidak ada di depan · Hemat air
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#121A24] p-3.5 space-y-1">
            <span className="text-slate-400 inline-flex items-center gap-1.5">
              <Tent className="w-3.5 h-3.5 text-emerald-400" />
              Area Camp Di Depan
            </span>
            {snapshot.nextCampPost ? (
              <p className="text-sm font-semibold text-white">
                {snapshot.nextCampPost.post.name}{' '}
                <span className="font-mono text-emerald-300">
                  ({snapshot.nextCampPost.distanceKm} km)
                </span>
              </p>
            ) : (
              <p className="text-sm font-semibold text-slate-300">Area camp sudah terlewati</p>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#121A24] p-3.5 space-y-1">
            <span className="text-slate-400 inline-flex items-center gap-1.5">
              <Thermometer className="w-3.5 h-3.5 text-amber-400" />
              Cuaca Puncak Sekarang
            </span>
            {weather ? (
              <p className="text-sm font-semibold text-white font-mono tabular-nums">
                {weather.summitTempC}°C{' '}
                <span className="font-sans text-xs font-normal text-slate-300">
                  · {weather.conditionText} · Risiko {weather.hypothermiaRisk}
                </span>
              </p>
            ) : (
              <p className="text-sm font-semibold text-slate-300">
                Kisaran {mountain.summitTempRangeC}
              </p>
            )}
          </div>
        </div>

        {/* Live Telemetry Strip */}
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
          <div className="rounded-xl border border-slate-800 bg-[#121A24] p-3.5">
            <dt className="text-[11px] font-sans text-slate-400 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Durasi
            </dt>
            <dd className="text-xl font-bold text-white mt-0.5">
              {formatStopwatch(elapsedSeconds)}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#121A24] p-3.5">
            <dt className="text-[11px] font-sans text-slate-400">Jarak Tempuh</dt>
            <dd className="text-xl font-bold text-white mt-0.5">
              {distanceTrackedKm.toFixed(2)} km
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#121A24] p-3.5">
            <dt className="text-[11px] font-sans text-slate-400">Elevasi Naik</dt>
            <dd className="text-xl font-bold text-emerald-400 mt-0.5">
              +{Math.round(elevationGainM)} m
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#121A24] p-3.5">
            <dt className="text-[11px] font-sans text-slate-400">
              {liveHeartRateBpm !== null
                ? 'Detak Jantung'
                : `ETA ke ${snapshot.destinationLabel}`}
            </dt>
            <dd className="text-xl font-bold text-white mt-0.5">
              {liveHeartRateBpm !== null
                ? `${liveHeartRateBpm} bpm`
                : `~${formatDurationCompact(snapshot.etaMinutesToTarget)}`}
            </dd>
          </div>
        </dl>

        {/* Pos-by-Pos Trail Stepper (Automatically reversed in Mode Turun) */}
        <div className="rounded-2xl border border-slate-800 bg-[#121A24] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Urutan Pos ({isDescent ? 'Puncak → Basecamp' : 'Basecamp → Puncak'})
            </h3>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {snapshot.passedPostIds.length} / {mountain.posts.length} Pos dilewati
            </span>
          </div>

          <ol className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {snapshot.orderedPosts.map((post) => {
              const isPassed = snapshot.passedPostIds.includes(post.id);
              const isNext = trailPosition.nextPost?.id === post.id;

              return (
                <li
                  key={post.id}
                  className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                    isNext
                      ? 'border-sky-500/60 bg-sky-500/15 text-white'
                      : isPassed
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
                      : 'border-slate-800 bg-[#0C1219] text-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center font-mono text-[11px] font-bold shrink-0 ${
                        isNext
                          ? 'bg-sky-500 text-slate-950'
                          : isPassed
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {isPassed ? '✓' : post.isSummit ? '▲' : post.order}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate text-white">
                        {post.name}
                        {isNext && (
                          <span className="ml-2 text-[10px] font-mono uppercase text-sky-300">
                            Berikutnya
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {post.facilities.length > 0
                          ? `Fasilitas: ${post.facilities.join(', ')}`
                          : post.terrainNote}
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="font-semibold text-slate-200">
                      {post.elevationM.toLocaleString('id-ID')}m
                    </p>
                    <p className="text-[11px] text-slate-400">{post.cumulativeKm} km</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Source Switch + Glove-Friendly Big Bottom Action Row */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-400">Sumber Lokasi:</span>
            <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => onChangeTrackingSource('gps')}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  trackingSource === 'gps'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                GPS Perangkat (Asli)
              </button>
              <button
                type="button"
                onClick={() => onChangeTrackingSource('simulasi')}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  trackingSource === 'simulasi'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Simulasi Jalur
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {isTracking ? (
              <button
                type="button"
                onClick={onPause}
                className="min-h-[48px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Pause className="w-4 h-4" />
                Jeda
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartOrResume}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                {elapsedSeconds > 0 ? 'Lanjutkan' : 'Mulai'}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onOpenMap();
                onClose();
              }}
              className="min-h-[48px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Compass className="w-4 h-4 text-sky-400" />
              Lihat Peta
            </button>

            <button
              type="button"
              disabled={!canSaveTrack}
              onClick={() => {
                onSaveTrack();
                onClose();
              }}
              className="min-h-[48px] px-4 rounded-xl border border-slate-700 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4 text-emerald-400" />
              Simpan
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSos();
              }}
              className="min-h-[48px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" />
              SOS
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
