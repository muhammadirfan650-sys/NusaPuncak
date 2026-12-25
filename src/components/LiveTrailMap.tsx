import React, { useMemo } from 'react';
import {
  Coordinates,
  GeoJsonFeatureCollection,
  HikingPost,
  MapEngineType,
  MountainInfo,
  ResolvedTrailRoute,
  TrackPoint,
} from '../types/hiking';
import {
  alignPostsToTrail,
  buildRealisticTrailPath,
  TrailPositionStatus,
} from '../utils/hikingMath';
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
}

/**
 * Primary Map Router (100% Free of Google Maps JS API / Zero Cloud Quota Limits):
 * - 'osm-terrain'   -> OpenTopoMap + OpenStreetMap tiles (SlippyTileMap terrain)
 * - 'esri-satellite' -> Esri World Imagery satellite tiles (SlippyTileMap satellite)
 * - 'offline-topo'  -> Local GeoJSON Elevation Contour Vector Map (OfflineTopoMap)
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
    />
  );
};
