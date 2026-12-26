import React, { useMemo } from 'react';
import {
  ClimbDirection,
  Coordinates,
  GeoJsonFeatureCollection,
  HikingPost,
  MapEngineType,
  MapOrientationMode,
  MountainInfo,
  PersonalWaypoint,
  ResolvedTrailRoute,
  TrackPoint,
  TrailJunctionWarning,
} from '../types/hiking';
import {
  alignPostsToTrail,
  buildRealisticTrailPath,
  TrailPositionStatus,
} from '../utils/hikingMath';
import { resolveMountainJunctions } from '../data/trailJunctions';
import { OfflineTopoMap } from './OfflineTopoMap';
import { SlippyTileMap } from './SlippyTileMap';

interface LiveTrailMapProps {
  mountain: MountainInfo;
  selectedPost: HikingPost | null;
  onSelectPost: (post: HikingPost | null) => void;
  hikerCoords: Coordinates | null;
  recordedPoints: TrackPoint[];
  mapEngine: MapEngineType;
  isOfflineMode: boolean;
  isDark: boolean;
  isTracking: boolean;
  trailPosition: TrailPositionStatus;
  hikerHeadingDeg: number | null;
  trailRoute?: ResolvedTrailRoute | null;
  customGpxRoute?: ResolvedTrailRoute | null;
  storedGeoJson?: GeoJsonFeatureCollection | null;
  trailLoading?: boolean;
  batterySaver?: boolean;
  compact?: boolean;
  // Anti-lost navigation props
  mapOrientation?: MapOrientationMode;
  onToggleMapOrientation?: () => void;
  compassHeadingDeg?: number;
  trackBackPath?: Coordinates[] | null;
  junctionWarnings?: TrailJunctionWarning[];
  selectedJunctionId?: string | null;
  onSelectJunction?: (junction: TrailJunctionWarning | null) => void;
  personalWaypoints?: PersonalWaypoint[];
  activeTargetWaypointId?: string | null;
  onTargetWaypoint?: (wp: PersonalWaypoint) => void;
  onDeleteWaypoint?: (id: string) => void;
  onOpenAddWaypoint?: () => void;
  climbDirection?: ClimbDirection;
}

/**
 * Primary Map Router (100% Free of Google Maps JS API / Zero Cloud Quota Limits):
 * - 'osm-terrain'    -> OpenTopoMap + OpenStreetMap tiles (SlippyTileMap terrain)
 * - 'esri-satellite' -> Esri World Imagery satellite tiles (SlippyTileMap satellite)
 * - 'offline-topo'   -> Local GeoJSON Elevation Contour Vector Map (OfflineTopoMap)
 */
export const LiveTrailMap: React.FC<LiveTrailMapProps> = ({
  mountain,
  selectedPost,
  onSelectPost,
  hikerCoords,
  recordedPoints,
  mapEngine,
  isOfflineMode,
  isDark,
  isTracking,
  trailPosition,
  hikerHeadingDeg,
  trailRoute = null,
  customGpxRoute = null,
  storedGeoJson = null,
  trailLoading = false,
  batterySaver = false,
  compact = false,
  mapOrientation = 'north-up',
  onToggleMapOrientation,
  compassHeadingDeg = 0,
  trackBackPath = null,
  junctionWarnings,
  selectedJunctionId = null,
  onSelectJunction,
  personalWaypoints = [],
  activeTargetWaypointId = null,
  onTargetWaypoint,
  onDeleteWaypoint,
  onOpenAddWaypoint,
  climbDirection = 'naik',
}) => {
  const realTrailCoords =
    trailRoute && trailRoute.coordinates.length >= 4 ? trailRoute.coordinates : null;
  const isRealTrail = Boolean(realTrailCoords);

  const alignedPosts = useMemo(
    () => alignPostsToTrail(mountain.posts, realTrailCoords),
    [mountain.posts, realTrailCoords]
  );

  const trailVertices = useMemo(
    () => buildRealisticTrailPath(alignedPosts, realTrailCoords),
    [alignedPosts, realTrailCoords]
  );

  const resolvedJunctions = useMemo(
    () => junctionWarnings ?? resolveMountainJunctions(mountain, alignedPosts),
    [junctionWarnings, mountain, alignedPosts]
  );

  const shouldRenderOfflineTopo = isOfflineMode || mapEngine === 'offline-topo';

  if (shouldRenderOfflineTopo) {
    return (
      <OfflineTopoMap
        mountain={mountain}
        selectedPostId={selectedPost?.id ?? null}
        onSelectPost={(post) => onSelectPost(post)}
        hikerCoords={hikerCoords}
        recordedPoints={recordedPoints}
        isDark={isDark}
        isTracking={isTracking}
        trailPosition={trailPosition}
        hikerHeadingDeg={hikerHeadingDeg}
        trailRoute={trailRoute}
        customGpxRoute={customGpxRoute}
        storedGeoJson={storedGeoJson}
        trailLoading={trailLoading}
        batterySaver={batterySaver}
        compact={compact}
        mapOrientation={mapOrientation}
        onToggleMapOrientation={onToggleMapOrientation}
        compassHeadingDeg={compassHeadingDeg}
        trackBackPath={trackBackPath}
        junctionWarnings={resolvedJunctions}
        selectedJunctionId={selectedJunctionId}
        onSelectJunction={onSelectJunction}
        personalWaypoints={personalWaypoints}
        activeTargetWaypointId={activeTargetWaypointId}
        onTargetWaypoint={onTargetWaypoint}
        onDeleteWaypoint={onDeleteWaypoint}
        onOpenAddWaypoint={onOpenAddWaypoint}
        climbDirection={climbDirection}
      />
    );
  }

  return (
    <SlippyTileMap
      mode={mapEngine === 'esri-satellite' ? 'satellite' : 'terrain'}
      mountain={mountain}
      alignedPosts={alignedPosts}
      trailVertices={trailVertices}
      isRealTrail={isRealTrail}
      selectedPost={selectedPost}
      onSelectPost={onSelectPost}
      hikerCoords={hikerCoords}
      recordedPoints={recordedPoints}
      isTracking={isTracking}
      trailPosition={trailPosition}
      hikerHeadingDeg={hikerHeadingDeg}
      trailRoute={trailRoute}
      customGpxRoute={customGpxRoute}
      trailLoading={trailLoading}
      batterySaver={batterySaver}
      compact={compact}
      mapOrientation={mapOrientation}
      onToggleMapOrientation={onToggleMapOrientation}
      compassHeadingDeg={compassHeadingDeg}
      trackBackPath={trackBackPath}
      junctionWarnings={resolvedJunctions}
      selectedJunctionId={selectedJunctionId}
      onSelectJunction={onSelectJunction}
      personalWaypoints={personalWaypoints}
      activeTargetWaypointId={activeTargetWaypointId}
      onTargetWaypoint={onTargetWaypoint}
      onDeleteWaypoint={onDeleteWaypoint}
      onOpenAddWaypoint={onOpenAddWaypoint}
      climbDirection={climbDirection}
    />
  );
};
