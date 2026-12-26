import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  Droplets,
  FileDown,
  Layers,
  MapPin,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Save,
  Tent,
  Trash2,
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
  OfflinePackRecord,
  PersonalWaypoint,
  ResolvedTrailRoute,
  SavedTrackSession,
  TrackPoint,
  TrailJunctionWarning,
} from '../types/hiking';
import {
  calculateBearingDegrees,
  evaluateTrailPosition,
  formatStopwatch,
  generateGpxXml,
} from '../utils/hikingMath';
import { CompassTargetSummary, NearbyJunctionAlert } from '../utils/antiLostNav';
import { getCampAreasForPosts } from '../utils/mapLabels';
import { CompassPermissionState } from '../hooks/useLiveCompass';
import { OffTrackAlarmUiState } from './ActiveClimbPanel';
import { ElevationProfile } from './ElevationProfile';
import { GarminSyncCard } from './GarminSyncCard';
import { LiveCompassCard } from './LiveCompassCard';
import { LiveTrailMap } from './LiveTrailMap';
import {
  JunctionProximityBanner,
  PersonalWaypointsAndJunctionsCard,
} from './WaypointManagerSheet';

interface MapTrackingViewProps {
  mountains: MountainInfo[];
  selectedMountain: MountainInfo;
  onSelectMountain: (m: MountainInfo) => void;
  onSelectBasecamp: (basecampId: string) => void;
  selectedPost: HikingPost | null;
  onSelectPost: (post: HikingPost | null) => void;
  mapEngine: MapEngineType;
  onChangeMapEngine: (engine: MapEngineType) => void;
  isOfflineMode: boolean;
  onToggleOfflineMode: () => void;
  offlinePacks: Record<string, OfflinePackRecord>;
  onDownloadOfflinePack: (m: MountainInfo) => void;
  onDeleteOfflinePack: (mountainId: string) => void;
  isDark: boolean;
  // Live Tracking props
  isTracking: boolean;
  trackingSource: 'gps' | 'simulasi';
  onChangeTrackingSource: (src: 'gps' | 'simulasi') => void;
  climbDirection: ClimbDirection;
  onChangeClimbDirection: (dir: ClimbDirection) => void;
  batterySaverMode: boolean;
  offTrackAlarm: OffTrackAlarmUiState;
  onToggleMuteOffTrackAlarm: () => void;
  onTestOffTrackAlarm: () => void;
  onStartTracking: () => void;
  onPauseTracking: () => void;
  onResetTracking: () => void;
  onSaveTrack: () => void;
  trackingError: string | null;
  hikerCoords: Coordinates | null;
  hikerElevationM: number;
  distanceTrackedKm: number;
  elevationGainM: number;
  elapsedSeconds: number;
  recordedPoints: TrackPoint[];
  savedSessions: SavedTrackSession[];
  onDeleteSavedSession: (id: string) => void;
  liveHeartRateBpm: number | null;
  hrDeviceName: string | null;
  onUpdateHeartRate: (bpm: number | null, deviceName: string | null) => void;
  onImportGpxSession: (session: SavedTrackSession, openOnMap: boolean) => void;
  onOpenHistoryTab: () => void;
  trailRoute?: ResolvedTrailRoute | null;
  customGpxRoute?: ResolvedTrailRoute | null;
  onClearCustomGpx?: () => void;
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

export const MapTrackingView: React.FC<MapTrackingViewProps> = ({
  mountains,
  selectedMountain,
  onSelectMountain,
  onSelectBasecamp,
  selectedPost,
  onSelectPost,
  mapEngine,
  onChangeMapEngine,
  isOfflineMode,
  onToggleOfflineMode,
  offlinePacks,
  onDownloadOfflinePack,
  onDeleteOfflinePack,
  isDark,
  isTracking,
  trackingSource,
  onChangeTrackingSource,
  climbDirection,
  onChangeClimbDirection,
  batterySaverMode,
  offTrackAlarm,
  onToggleMuteOffTrackAlarm,
  onTestOffTrackAlarm,
  onStartTracking,
  onPauseTracking,
  onResetTracking,
  onSaveTrack,
  trackingError,
  hikerCoords,
  hikerElevationM,
  distanceTrackedKm,
  elevationGainM,
  elapsedSeconds,
  recordedPoints,
  savedSessions,
  onDeleteSavedSession,
  liveHeartRateBpm,
  hrDeviceName,
  onUpdateHeartRate,
  onImportGpxSession,
  onOpenHistoryTab,
  trailRoute = null,
  customGpxRoute = null,
  onClearCustomGpx,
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
  const realTrailCoords =
    customGpxRoute && customGpxRoute.coordinates.length >= 2
      ? customGpxRoute.coordinates
      : trailRoute && trailRoute.coordinates.length >= 4
      ? trailRoute.coordinates
      : null;

  const trailPosition = useMemo(() => {
    const refCoord = hikerCoords ?? selectedMountain.posts[0].coordinates;
    return evaluateTrailPosition(
      refCoord,
      selectedMountain.posts,
      0.06,
      realTrailCoords,
      climbDirection
    );
  }, [hikerCoords, selectedMountain.posts, realTrailCoords, climbDirection]);

  const hikerHeadingDeg = useMemo(() => {
    if (recordedPoints.length >= 2) {
      const prev = recordedPoints[recordedPoints.length - 2];
      const curr = recordedPoints[recordedPoints.length - 1];
      if (prev.lat !== curr.lat || prev.lng !== curr.lng) {
        return calculateBearingDegrees(prev, curr);
      }
    }
    return trailPosition.bearingToNextPostDeg;
  }, [recordedPoints, trailPosition.bearingToNextPostDeg]);

  const activePack = offlinePacks[selectedMountain.id];

  const handleExportGpx = (session: SavedTrackSession) => {
    const xml = generateGpxXml(session.mountainName, session.routeName, session.points);
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mountblanc-${session.mountainId}-${session.id.slice(-4)}.gpx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeBasecampId =
    selectedMountain.activeBasecamp?.id ?? selectedMountain.basecamps[0]?.id;

  const campAreas = useMemo(
    () => getCampAreasForPosts(selectedMountain.posts),
    [selectedMountain.posts]
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Map Controls Strip */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-500 shrink-0" />
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Peta &amp; Pelacakan GPS
              </span>
            </div>
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">|</span>
            <div
              role="group"
              aria-label="Pilih jenis peta"
              className="grid grid-cols-3 sm:flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800"
            >
              <button
                type="button"
                aria-pressed={!isOfflineMode && mapEngine === 'osm-terrain'}
                onClick={() => onChangeMapEngine('osm-terrain')}
                className={`min-h-[42px] sm:min-h-[36px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap touch-manipulation cursor-pointer ${
                  !isOfflineMode && mapEngine === 'osm-terrain'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70'
                }`}
              >
                Medan
              </button>
              <button
                type="button"
                aria-pressed={!isOfflineMode && mapEngine === 'esri-satellite'}
                onClick={() => onChangeMapEngine('esri-satellite')}
                className={`min-h-[42px] sm:min-h-[36px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap touch-manipulation cursor-pointer ${
                  !isOfflineMode && mapEngine === 'esri-satellite'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70'
                }`}
              >
                Satelit
              </button>
              <button
                type="button"
                aria-pressed={isOfflineMode || mapEngine === 'offline-topo'}
                onClick={() => onChangeMapEngine('offline-topo')}
                className={`min-h-[42px] sm:min-h-[36px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap touch-manipulation cursor-pointer ${
                  isOfflineMode || mapEngine === 'offline-topo'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70'
                }`}
              >
                Topo Offline
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleOfflineMode}
              className={`min-h-[42px] sm:min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                isOfflineMode
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              {isOfflineMode ? 'Offline Aktif' : 'Mode Offline'}
            </button>

            <button
              type="button"
              onClick={() => onDownloadOfflinePack(selectedMountain)}
              className="min-h-[42px] sm:min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap truncate cursor-pointer"
            >
              {activePack ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {activePack ? (
                  'Topo Tersimpan'
                ) : (
                  <>
                    <span className="sm:hidden">Unduh ({selectedMountain.offlinePackSizeMb} MB)</span>
                    <span className="hidden sm:inline">
                      Simpan Offline ({selectedMountain.offlinePackSizeMb} MB)
                    </span>
                  </>
                )}
              </span>
            </button>
          </div>
        </div>

        {/* Basecamp Route Switcher Strip */}
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Jalur Basecamp:
          </span>
          {selectedMountain.basecamps.map((bc) => {
            const active = bc.id === activeBasecampId;
            return (
              <button
                key={bc.id}
                type="button"
                onClick={() => onSelectBasecamp(bc.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {bc.shortName} ({bc.posts.length} pos)
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Map + Telemetry Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: Map Canvas & Elevation Strip */}
        <div className="lg:col-span-8 space-y-4">
          {/* Active Uploaded GPX Overlay Banner */}
          {customGpxRoute && (
            <div
              data-testid="active-gpx-banner"
              className="rounded-xl border border-cyan-500/45 bg-cyan-500/10 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0">
                <p className="font-semibold text-cyan-800 dark:text-cyan-200 truncate">
                  Menampilkan Jalur GPX: {customGpxRoute.sourceLabel}
                </p>
                <p className="text-[11px] font-mono text-cyan-700 dark:text-cyan-300 tabular-nums">
                  {customGpxRoute.distanceKm} km · {customGpxRoute.coordinates.length} titik GPS
                  {customGpxRoute.waypoints && customGpxRoute.waypoints.length > 0
                    ? ` · ${customGpxRoute.waypoints.length} waypoint`
                    : ''}
                </p>
              </div>
              {onClearCustomGpx && (
                <button
                  type="button"
                  onClick={onClearCustomGpx}
                  className="min-h-[34px] px-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Jalur Resmi
                </button>
              )}
            </div>
          )}

          {/* Curated Junction Proximity Alert Banner (triggered <= 120m from a hazardous fork) */}
          <JunctionProximityBanner
            nearbyAlert={nearbyJunctionAlert}
            climbDirection={climbDirection}
            onInspectJunction={(j) => onSelectJunction(j)}
          />

          <LiveTrailMap
            mountain={selectedMountain}
            selectedPost={selectedPost}
            onSelectPost={onSelectPost}
            hikerCoords={hikerCoords}
            recordedPoints={recordedPoints}
            mapEngine={mapEngine}
            isOfflineMode={isOfflineMode}
            isDark={isDark}
            isTracking={isTracking}
            trailPosition={trailPosition}
            hikerHeadingDeg={hikerHeadingDeg}
            trailRoute={trailRoute}
            customGpxRoute={customGpxRoute}
            storedGeoJson={storedGeoJson}
            trailLoading={trailLoading}
            batterySaver={batterySaverMode}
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

          {/* Official Camp Areas Strip synced with Track Map */}
          {campAreas.length > 0 && (
            <div
              data-testid="map-camp-area-strip"
              className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] dark:bg-emerald-950/20 p-3.5 sm:p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tent className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Camp Area Resmi · {selectedMountain.activeBasecamp?.shortName ?? selectedMountain.mainRoute}
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                  {campAreas.length} Titik Camp
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {campAreas.map((camp) => {
                  const isActive = selectedPost?.id === camp.id;
                  const hasWater = camp.facilities.includes('Air');
                  return (
                    <button
                      key={camp.id}
                      type="button"
                      onClick={() => onSelectPost(camp)}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        isActive
                          ? 'border-emerald-500 bg-emerald-500/15 ring-1 ring-emerald-500/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] hover:border-emerald-500/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {camp.name}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                          {camp.elevationM.toLocaleString('id-ID')}m
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 line-clamp-2 leading-relaxed">
                        {camp.campNote || camp.terrainNote}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5 text-[10.5px] font-mono">
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {camp.cumulativeKm} km dari BC
                        </span>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span
                          className={
                            hasWater
                              ? 'text-sky-600 dark:text-sky-400 font-sans font-semibold inline-flex items-center gap-0.5'
                              : 'text-amber-600 dark:text-amber-400 font-sans font-medium'
                          }
                        >
                          {hasWater ? (
                            <>
                              <Droplets className="w-3 h-3" /> Ada Air
                            </>
                          ) : (
                            'Bawa Air Sendiri'
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Elevation Profile synchronized with live hiker progress */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Profil Elevasi &amp; Progres Jalur
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {selectedMountain.posts[0].elevationM}m → {selectedMountain.elevationM}m
              </span>
            </div>
            <ElevationProfile
              posts={selectedMountain.posts}
              selectedPostId={selectedPost?.id ?? null}
              onSelectPost={(p) => onSelectPost(p)}
              hikerProgressKm={hikerCoords ? distanceTrackedKm : null}
            />
          </div>
        </div>

        {/* Right 4 Cols: Live Compass, GPS Tracker, Waypoints & Offline Pack Manager */}
        <div className="lg:col-span-4 space-y-5">
          {/* Live Compass, Turn-by-Turn Guidance, Heading-Up Toggle & TrackBack */}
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
          />

          {/* Live GPS Tracking Console */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Navigation className="w-4 h-4 text-sky-500" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Live GPS Tracking
                </h2>
              </div>
              {isTracking && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <span
                    className={`w-2 h-2 rounded-full bg-emerald-500 ${
                      batterySaverMode ? '' : 'animate-pulse'
                    }`}
                  />
                  Merekam
                </span>
              )}
            </div>

            {/* Mode Naik / Mode Turun Toggle */}
            <div
              role="group"
              aria-label="Mode Naik atau Mode Turun"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800"
            >
              <button
                type="button"
                onClick={() => onChangeClimbDirection('naik')}
                className={`py-2 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  climbDirection === 'naik'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                Mode Naik
              </button>
              <button
                type="button"
                onClick={() => onChangeClimbDirection('turun')}
                className={`py-2 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  climbDirection === 'turun'
                    ? 'bg-sky-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ArrowDownRight className="w-3.5 h-3.5" />
                Mode Turun
              </button>
            </div>

            {/* Source toggle: Real Device GPS vs Trail Simulation */}
            <div
              role="group"
              aria-label="Sumber pelacakan lokasi"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800"
            >
              <button
                type="button"
                onClick={() => onChangeTrackingSource('simulasi')}
                className={`py-2 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                  trackingSource === 'simulasi'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Simulasi Jalur GPS
              </button>
              <button
                type="button"
                onClick={() => onChangeTrackingSource('gps')}
                className={`py-2 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                  trackingSource === 'gps'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                GPS Perangkat
              </button>
            </div>

            {/* Primary Tracking Controls */}
            <div className="grid grid-cols-2 gap-2.5">
              {!isTracking ? (
                <button
                  type="button"
                  onClick={onStartTracking}
                  className="col-span-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  {elapsedSeconds > 0 ? 'Lanjutkan Tracking' : 'Mulai Live Tracking'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPauseTracking}
                  className="col-span-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                  Jeda Pelacakan
                </button>
              )}

              <button
                type="button"
                onClick={onSaveTrack}
                disabled={recordedPoints.length < 2}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Jejak
              </button>
              <button
                type="button"
                onClick={onResetTracking}
                disabled={elapsedSeconds === 0 && recordedPoints.length === 0}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>

            {trackingError && (
              <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300">
                {trackingError}
              </div>
            )}

            {/* Offline Satellite GPS Readiness & Live On-Trail / Off-Track Alarm Guidance */}
            {hikerCoords ? (
              trailPosition.isOffTrack ? (
                <div className="p-3 rounded-xl border border-red-500/50 bg-red-500/10 text-xs text-red-600 dark:text-red-300 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Keluar jalur {trailPosition.deviationMeters} m dari {selectedMountain.mainRoute}
                      </p>
                      <p className="mt-0.5">
                        Kembali ke arah <strong>{trailPosition.compassToTrail}</strong> (
                        <span className="font-mono">{trailPosition.bearingToTrailDeg}°</span>).{' '}
                        {offTrackAlarm.alarmActive
                          ? 'Alarm getar & bip aktif!'
                          : `Alarm getar & bip dalam ${offTrackAlarm.secondsUntilAlarm} dtk.`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onToggleMuteOffTrackAlarm}
                      className="px-2.5 py-1 rounded-lg border border-red-500/40 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {offTrackAlarm.isMuted ? (
                        <>
                          <Bell className="w-3 h-3" /> Aktifkan Alarm
                        </>
                      ) : (
                        <>
                          <BellOff className="w-3 h-3" /> Bisukan
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onTestOffTrackAlarm}
                      className="px-2.5 py-1 rounded-lg bg-red-600/20 text-[11px] font-semibold cursor-pointer"
                    >
                      Tes Bip &amp; Getar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-300 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Sesuai Jalur Resmi
                    </span>
                    <span className="font-mono tabular-nums text-[11px]">
                      Deviasi ±{trailPosition.deviationMeters}m · {trailPosition.trailProgressPercent}%
                    </span>
                  </div>
                  {trailPosition.nextPost && trailPosition.compassToNextPost && (
                    <p className="text-[11px] text-emerald-700/90 dark:text-emerald-200/90">
                      Arah {trailPosition.nextPost.name}:{' '}
                      <strong className="font-mono">
                        {trailPosition.compassToNextPost} ({trailPosition.bearingToNextPostDeg}°)
                      </strong>
                    </p>
                  )}
                </div>
              )
            ) : (
              (isOfflineMode || mapEngine === 'offline-topo') && (
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] text-xs text-slate-600 dark:text-slate-300">
                  Peta Topo Offline merender kontur elevasi GeoJSON lokal &amp; satelit GPS tetap
                  aktif tanpa internet. Alarm getar &amp; bip aktif otomatis jika keluar jalur &gt;60m selama 30 detik.
                </div>
              )
            )}

            {/* Live Metrics */}
            <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D131A] border border-slate-100 dark:border-slate-800/80">
                <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">Durasi</dt>
                <dd className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatStopwatch(elapsedSeconds)}
                </dd>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D131A] border border-slate-100 dark:border-slate-800/80">
                <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">Jarak Tempuh</dt>
                <dd className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {distanceTrackedKm.toFixed(2)} km
                </dd>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D131A] border border-slate-100 dark:border-slate-800/80">
                <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">Elevasi Saat Ini</dt>
                <dd className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {Math.round(hikerElevationM).toLocaleString('id-ID')} mdpl
                </dd>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D131A] border border-slate-100 dark:border-slate-800/80">
                <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">Elevasi Naik</dt>
                <dd className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  +{Math.round(elevationGainM)} m
                </dd>
              </div>
            </dl>

            {/* Nearest & Next Post Info */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Pos Terdekat</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                  {trailPosition.nearestPost.name}
                </span>
              </div>
              {trailPosition.nextPost && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {climbDirection === 'turun' ? 'Pos Berikutnya (Turun)' : 'Pos Berikutnya'}
                  </span>
                  <span className="font-medium text-emerald-600 dark:text-emerald-400 text-right font-mono tabular-nums">
                    {trailPosition.nextPost.name} ({trailPosition.distanceToNextKm?.toFixed(2)} km)
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Koordinat GPS</span>
                <span className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                  {(hikerCoords ?? selectedMountain.posts[0].coordinates).lat.toFixed(5)},{' '}
                  {(hikerCoords ?? selectedMountain.posts[0].coordinates).lng.toFixed(5)}
                </span>
              </div>
            </div>
          </section>

          {/* Curated Trail Junction Warnings & Offline Personal Waypoints */}
          <PersonalWaypointsAndJunctionsCard
            waypoints={personalWaypoints}
            junctions={junctionWarnings}
            referenceCoords={hikerCoords ?? selectedMountain.posts[0].coordinates}
            activeTargetWaypointId={
              activeCompassTarget.type === 'waypoint' ? activeCompassTarget.waypointId : null
            }
            climbDirection={climbDirection}
            onTargetWaypoint={onTargetWaypoint}
            onDeleteWaypoint={onDeleteWaypoint}
            onOpenAddWaypoint={onOpenAddWaypoint}
            onSelectJunction={(j) => {
              onSelectJunction(j);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />

          {/* Garmin Forerunner 165 & GPX Course Integration */}
          <GarminSyncCard
            mountain={selectedMountain}
            allMountains={mountains}
            liveHeartRateBpm={liveHeartRateBpm}
            hrDeviceName={hrDeviceName}
            onUpdateHeartRate={onUpdateHeartRate}
            onImportGpxSession={onImportGpxSession}
            trailRoute={trailRoute}
          />

          {/* Offline Map Packs Manager */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-5 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Manajer Paket Peta Offline (GeoJSON)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Menyimpan data vektor kontur elevasi GeoJSON lokal, jalur asli OSM, seluruh pos
                &amp; basecamp, cuaca terakhir, dan kontak SAR ke perangkat untuk mode pesawat.
              </p>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 pr-1">
              {mountains.map((m) => {
                const pack = offlinePacks[m.id];
                return (
                  <div
                    key={m.id}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectMountain(m)}
                      className="text-left min-w-0 flex-1 group py-1 cursor-pointer"
                    >
                      <p className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-emerald-500 truncate">
                        {m.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {m.basecamps.length} basecamp · {m.offlinePackSizeMb} MB
                        {pack ? ' · GeoJSON Tersimpan' : ''}
                      </p>
                    </button>

                    {pack ? (
                      <button
                        type="button"
                        onClick={() => onDeleteOfflinePack(m.id)}
                        aria-label={`Hapus paket offline ${m.name}`}
                        className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 hover:border-red-500/40 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onDownloadOfflinePack(m)}
                        aria-label={`Unduh paket offline ${m.name}`}
                        className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Saved GPX Track History */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Riwayat Rekam Jejak ({savedSessions.length})
              </h2>
              <button
                type="button"
                onClick={onOpenHistoryTab}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                Buka Logbook
              </button>
            </div>
            {savedSessions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Belum ada rekam jejak tersimpan. Mulai pelacakan GPS atau impor GPX Garmin lalu
                tekan <strong className="text-slate-700 dark:text-slate-200">Simpan Jejak</strong>{' '}
                untuk menyimpannya ke Riwayat Pendakian.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {savedSessions.map((sess) => (
                  <div key={sess.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {sess.mountainName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {sess.distanceKm.toFixed(2)} km · +{sess.elevationGainM}m ·{' '}
                        {formatStopwatch(sess.durationSec)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleExportGpx(sess)}
                        aria-label={`Ekspor GPX ${sess.mountainName}`}
                        className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 font-medium cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        GPX
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedSession(sess.id)}
                        aria-label={`Hapus jejak ${sess.mountainName}`}
                        className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Quick Pos Jump Strip */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Daftar Pos di {selectedMountain.mainRoute}
          </h3>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {selectedMountain.posts.length} Titik · {campAreas.length} Camp Area
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {selectedMountain.posts.map((post, idx) => {
            const active = selectedPost?.id === post.id;
            const hasWater = post.facilities.includes('Air');
            return (
              <button
                key={post.id}
                type="button"
                onClick={() => onSelectPost(post)}
                className={`p-3 rounded-xl border text-left min-h-[44px] cursor-pointer ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : post.isCampRecommended
                    ? 'border-emerald-500/35 bg-emerald-500/[0.04] hover:bg-emerald-500/10'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs">
                  <span
                    className={`font-mono font-semibold inline-flex items-center gap-1 ${
                      post.isSummit
                        ? 'text-amber-600 dark:text-amber-400'
                        : post.isCampRecommended
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : idx === 0
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {post.isSummit ? (
                      '▲ PUNCAK'
                    ) : post.isCampRecommended ? (
                      <>
                        <Tent className="w-3 h-3 shrink-0" /> CAMP
                      </>
                    ) : idx === 0 ? (
                      'BASECAMP'
                    ) : (
                      `POS ${idx}`
                    )}
                  </span>
                  <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {post.elevationM}m
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 truncate">
                  {post.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1 truncate">
                  {hasWater ? (
                    <Droplets className="w-3 h-3 text-sky-500 shrink-0" />
                  ) : (
                    <MapPin className="w-3 h-3 shrink-0" />
                  )}
                  <span className="truncate">
                    {post.cumulativeKm} km · {post.facilities.slice(0, 2).join(', ') || 'Terbuka'}
                  </span>
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
