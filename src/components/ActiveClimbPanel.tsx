import React from 'react';
import {
  AlertTriangle,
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
  Coordinates,
  HikingPost,
  MountainInfo,
  MountainWeatherData,
  TrackPoint,
} from '../types/hiking';
import { ActiveClimbSnapshot } from '../utils/activeClimb';
import {
  formatDurationCompact,
  formatStopwatch,
  TrailPositionStatus,
} from '../utils/hikingMath';
import { LiveTrailMap } from './LiveTrailMap';

interface ActiveClimbBarProps {
  mountain: MountainInfo;
  isTracking: boolean;
  hasSessionProgress: boolean;
  hikerElevationM: number;
  elapsedSeconds: number;
  trailPosition: TrailPositionStatus;
  snapshot: ActiveClimbSnapshot;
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
  liveHeartRateBpm,
  onStartOrResume,
  onPause,
  onOpenFocusCockpit,
  onOpenMapTab,
  isOnMapTab,
}) => {
  const isOffTrack = hasSessionProgress && trailPosition.isOffTrack;

  return (
    <section
      data-testid="active-climb-bar"
      aria-label="Ringkasan pendakian yang sedang berlangsung"
      className={`border-b transition-colors ${
        isOffTrack
          ? 'bg-red-950/90 border-red-500/60 text-white'
          : isTracking
          ? 'bg-emerald-950/90 dark:bg-[#0D1E1B] border-emerald-500/40 text-white'
          : 'bg-slate-900 dark:bg-[#111923] border-slate-800 text-slate-100'
      }`}
    >
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-2.5 space-y-2">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Left: Climb Status + Current Position & Next Pos */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  isOffTrack
                    ? 'bg-red-400 animate-ping'
                    : isTracking
                    ? 'bg-emerald-400 animate-pulse'
                    : 'bg-amber-400'
                }`}
              />
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-300 shrink-0">
                {isOffTrack
                  ? 'KELUAR JALUR'
                  : isTracking
                  ? 'SEDANG MENDAKI'
                  : hasSessionProgress
                  ? 'JEDA MENDAKI'
                  : 'SIAP MENDAKI'}
              </span>
              <span className="text-xs sm:text-sm font-semibold text-white truncate">
                {mountain.name} · {mountain.activeBasecamp?.shortName || mountain.mainRoute}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-200">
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
                  <strong className="font-sans text-amber-300">Tiba di Puncak!</strong>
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

          {/* Right: Quick 1-Tap Field Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {isTracking ? (
              <button
                type="button"
                onClick={onPause}
                className="min-h-[36px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Pause className="w-3.5 h-3.5" />
                Jeda
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartOrResume}
                className="min-h-[36px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                {hasSessionProgress ? 'Lanjutkan' : 'Mulai Mendaki'}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenFocusCockpit}
              className="min-h-[36px] px-3 rounded-lg bg-white/12 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5 text-emerald-300" />
              Mode Fokus
            </button>

            {!isOnMapTab && (
              <button
                type="button"
                onClick={onOpenMapTab}
                className="min-h-[36px] px-2.5 rounded-lg border border-white/15 hover:bg-white/10 text-slate-200 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <Compass className="w-3.5 h-3.5" />
                Peta
              </button>
            )}
          </div>
        </div>

        {/* Thin Visual Summit Progress Bar */}
        <div className="flex items-center gap-2.5">
          <div
            className="flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden"
            role="progressbar"
            aria-label="Progres pendakian menuju puncak"
            aria-valuenow={hasSessionProgress ? trailPosition.trailProgressPercent : 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isOffTrack ? 'bg-red-400' : 'bg-emerald-400'
              }`}
              style={{
                width: `${hasSessionProgress ? Math.max(4, trailPosition.trailProgressPercent) : 0}%`,
              }}
            />
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-300 shrink-0">
            {hasSessionProgress ? `${trailPosition.trailProgressPercent}%` : '0%'} · Sisa{' '}
            {snapshot.remainingElevationToSummitM.toLocaleString('id-ID')}m ke puncak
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
  hikerCoords: Coordinates | null;
  hikerElevationM: number;
  distanceTrackedKm: number;
  elevationGainM: number;
  elapsedSeconds: number;
  recordedPoints: TrackPoint[];
  hikerHeadingDeg: number | null;
  selectedPost: HikingPost | null;
  onSelectPost: (post: HikingPost | null) => void;
  mapEngine: 'google-terrain' | 'google-satellite' | 'offline-topo';
  onChangeMapEngine: (engine: 'google-terrain' | 'google-satellite' | 'offline-topo') => void;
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
}

export const ActiveClimbCockpitModal: React.FC<ActiveClimbCockpitModalProps> = ({
  isOpen,
  onClose,
  mountain,
  weather,
  isTracking,
  trackingSource,
  onChangeTrackingSource,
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
}) => {
  if (!isOpen) return null;

  const hasCoords = Boolean(hikerCoords);
  const progressPct = hasCoords ? trailPosition.trailProgressPercent : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#070B10] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="focus-climb-title"
      data-testid="active-climb-cockpit"
    >
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-10 space-y-4 sm:space-y-5 text-slate-100">
        {/* Top Bar */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  hasCoords && trailPosition.isOffTrack
                    ? 'bg-red-500 animate-ping'
                    : isTracking
                    ? 'bg-emerald-400 animate-pulse'
                    : 'bg-amber-400'
                }`}
              />
              <span className="uppercase tracking-wider font-bold text-emerald-400">
                Mode Fokus Mendaki · {trackingSource === 'gps' ? 'GPS Satelit' : 'Simulasi'}
              </span>
            </div>
            <h2
              id="focus-climb-title"
              className="font-display text-2xl sm:text-3xl font-bold text-white mt-1 truncate"
            >
              {mountain.name}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 truncate">
              {mountain.mainRoute} · Puncak {mountain.elevationM.toLocaleString('id-ID')} mdpl
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Mode Fokus Mendaki"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* High-Visibility On-Track / Off-Track Status Banner */}
        {hasCoords && trailPosition.isOffTrack ? (
          <div
            role="alert"
            className="rounded-2xl border-2 border-red-500 bg-red-950/70 p-4 flex items-start gap-3"
          >
            <AlertTriangle className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-bold text-red-200">
                PERINGATAN: KELUAR JALUR {trailPosition.deviationMeters} METER
              </p>
              <p className="text-sm text-red-100 mt-1">
                Kembali ke arah{' '}
                <strong className="font-mono">
                  {trailPosition.compassToTrail} ({trailPosition.bearingToTrailDeg}°)
                </strong>{' '}
                untuk kembali ke koridor resmi {mountain.mainRoute}.
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2 font-semibold text-emerald-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              {hasCoords ? 'Berada di Jalur Resmi' : 'Siap Mulai Pelacakan'}
            </span>
            <span className="font-mono tabular-nums text-xs sm:text-sm text-emerald-200">
              {hasCoords
                ? `Deviasi ±${trailPosition.deviationMeters}m · Progres ${progressPct}%`
                : `Start ${mountain.posts[0].name} (${mountain.posts[0].elevationM} mdpl)`}
            </span>
          </div>
        )}

        {/* Primary Extra-Large Readability Metrics (Elevation + Next Pos Target) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-800 bg-[#121A24] p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Mountain className="w-4 h-4 text-emerald-400" />
                Elevasi Saat Ini
              </span>
              <span className="font-mono text-emerald-400 font-semibold">{progressPct}% ke Puncak</span>
            </div>
            <p className="text-4xl sm:text-5xl font-mono font-bold tabular-nums text-white tracking-tight">
              {Math.round(hikerElevationM).toLocaleString('id-ID')}
              <span className="text-lg font-normal text-slate-400 ml-1.5">mdpl</span>
            </p>
            <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                style={{ width: `${Math.max(hasCoords ? 5 : 0, progressPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-300">
              <span>
                Sisa elevasi:{' '}
                <strong className="text-amber-300">
                  +{snapshot.remainingElevationToSummitM.toLocaleString('id-ID')} m
                </strong>
              </span>
              <span>
                Sisa jarak: <strong className="text-white">{snapshot.remainingKmToSummit} km</strong>
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#121A24] p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Navigation className="w-4 h-4 text-sky-400" />
                Target Pos Berikutnya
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
                  <p className="text-2xl sm:text-3xl font-bold text-white leading-tight">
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
              <div className="py-3">
                <p className="text-2xl font-bold text-amber-300">
                  Anda berada di {snapshot.summitPost.name}
                </p>
                <p className="text-xs text-slate-300 mt-1">
                  Simpan jejak pendakian Anda ke Riwayat sebelum mulai turun kembali ke basecamp.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Embedded Live Map (Online Google Maps & Offline Topo with Live GPS Position) */}
        <section
          data-testid="focus-live-map-section"
          className="rounded-2xl border border-slate-800 bg-[#121A24] p-3.5 sm:p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Layers className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white truncate">
                  Peta &amp; Posisi Live ({isOfflineMode || mapEngine === 'offline-topo' ? 'Topo Offline' : mapEngine === 'google-satellite' ? 'Satelit Online' : 'Medan Online'})
                </h3>
                <p className="text-[11px] font-mono tabular-nums text-slate-400 truncate flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-sky-400 shrink-0" />
                  {(hikerCoords ?? mountain.posts[0].coordinates).lat.toFixed(5)},{' '}
                  {(hikerCoords ?? mountain.posts[0].coordinates).lng.toFixed(5)}
                  {hikerCoords ? ' · Posisi Live Aktif' : ' · Titik Awal Basecamp'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div
                role="group"
                aria-label="Pilih peta pada Mode Fokus"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#090E14] border border-slate-800 text-[11px]"
              >
                <button
                  type="button"
                  disabled={isOfflineMode}
                  onClick={() => onChangeMapEngine('google-terrain')}
                  className={`min-h-[32px] px-2.5 rounded-md font-semibold transition-colors ${
                    !isOfflineMode && mapEngine === 'google-terrain'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white disabled:opacity-35'
                  }`}
                >
                  Medan
                </button>
                <button
                  type="button"
                  disabled={isOfflineMode}
                  onClick={() => onChangeMapEngine('google-satellite')}
                  className={`min-h-[32px] px-2.5 rounded-md font-semibold transition-colors ${
                    !isOfflineMode && mapEngine === 'google-satellite'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white disabled:opacity-35'
                  }`}
                >
                  Satelit
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMapEngine('offline-topo')}
                  className={`min-h-[32px] px-2.5 rounded-md font-semibold transition-colors ${
                    isOfflineMode || mapEngine === 'offline-topo'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Topo Offline
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleOfflineMode}
                className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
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
            compact={true}
          />
        </section>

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
                <span className="font-mono text-sky-300">({snapshot.nextWaterPost.distanceKm} km)</span>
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
              Area Camp Berikutnya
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
              {liveHeartRateBpm !== null ? 'Detak Jantung' : 'ETA ke Puncak'}
            </dt>
            <dd className="text-xl font-bold text-white mt-0.5">
              {liveHeartRateBpm !== null
                ? `${liveHeartRateBpm} bpm`
                : `~${formatDurationCompact(snapshot.etaMinutesToSummit)}`}
            </dd>
          </div>
        </dl>

        {/* Pos-by-Pos Trail Stepper */}
        <div className="rounded-2xl border border-slate-800 bg-[#121A24] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Tahapan Pos · {mountain.mainRoute}
            </h3>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {snapshot.passedPostIds.length} / {mountain.posts.length} Pos dilewati
            </span>
          </div>

          <ol className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {mountain.posts.map((post, idx) => {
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
                      {isPassed ? '✓' : post.isSummit ? '▲' : idx}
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
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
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
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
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
                className="min-h-[48px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Pause className="w-4 h-4" />
                Jeda
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartOrResume}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2"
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
              className="min-h-[48px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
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
              className="min-h-[48px] px-4 rounded-xl border border-slate-700 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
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
              className="min-h-[48px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              <ShieldAlert className="w-4 h-4" />
              SOS
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
