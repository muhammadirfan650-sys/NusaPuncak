import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Droplets,
  GitFork,
  LocateFixed,
  MapPinPlus,
  Minus,
  Plus,
  RotateCcw,
  Tag,
  Tent,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClimbDirection,
  Coordinates,
  GeoJsonContourFeature,
  GeoJsonFeatureCollection,
  HikingPost,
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
  calculateBearingDegrees,
  haversineDistanceKm,
  TrailPositionStatus,
} from '../utils/hikingMath';
import { computeCollisionFreeLabels, getPostMapRole } from '../utils/mapLabels';
import { buildLocalTopoGeoJson } from '../utils/offlineGeoJson';
import { formatDistanceCompact, WAYPOINT_CATEGORY_META } from '../utils/antiLostNav';
import { renderWaypointCategoryIcon } from './WaypointManagerSheet';

interface OfflineTopoMapProps {
  mountain: MountainInfo;
  selectedPostId: string | null;
  onSelectPost: (post: HikingPost | null) => void;
  hikerCoords: Coordinates | null;
  recordedPoints: TrackPoint[];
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

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 6.0;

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
  junctionWarnings = [],
  selectedJunctionId = null,
  onSelectJunction,
  personalWaypoints = [],
  activeTargetWaypointId = null,
  onTargetWaypoint,
  onDeleteWaypoint,
  onOpenAddWaypoint,
  climbDirection = 'naik',
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [autoFollow, setAutoFollow] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [sheetPostId, setSheetPostId] = useState<string | null>(selectedPostId);
  const [sheetJunctionId, setSheetJunctionId] = useState<string | null>(selectedJunctionId);
  const [sheetWaypointId, setSheetWaypointId] = useState<string | null>(null);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [showLabels, setShowLabels] = useState(true);

  const mapRotationDeg = mapOrientation === 'heading-up' ? -(compassHeadingDeg ?? 0) : 0;
  const hasTrackBack = Boolean(trackBackPath && trackBackPath.length >= 2);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const lastTapTimeRef = useRef<number>(0);

  const width = 920;
  const height = 560;
  const pad = 74;

  const hasCustomGpx = Boolean(customGpxRoute && customGpxRoute.coordinates.length >= 2);
  const realTrailCoords =
    trailRoute && trailRoute.coordinates.length >= 4 ? trailRoute.coordinates : null;
  const isRealTrail = Boolean(realTrailCoords);
  const basecampId = mountain.activeBasecamp?.id ?? mountain.basecamps[0]?.id ?? 'default';

  const alignedPosts = useMemo(
    () => alignPostsToTrail(mountain.posts, realTrailCoords),
    [mountain.posts, realTrailCoords]
  );

  const trailVertices = useMemo(
    () => buildRealisticTrailPath(alignedPosts, realTrailCoords),
    [alignedPosts, realTrailCoords]
  );

  // Use stored local GeoJSON contour pack when available, otherwise compute deterministic Marching Squares GeoJSON locally
  const hasStoredGeoJson = Boolean(
    storedGeoJson &&
      storedGeoJson.properties.mountainId === mountain.id &&
      storedGeoJson.properties.basecampId === basecampId &&
      storedGeoJson.features.some((f) => f.properties.kind === 'contour')
  );

  const topoGeoJson = useMemo<GeoJsonFeatureCollection>(() => {
    if (hasStoredGeoJson && storedGeoJson) {
      return storedGeoJson;
    }
    return buildLocalTopoGeoJson({
      mountain,
      basecampId,
      alignedPosts,
      trailCoords: trailVertices,
      trailSource: isRealTrail ? (trailRoute?.source ?? 'osm-foot') : 'direct-guide',
      trailDistanceKm: trailRoute?.distanceKm ?? Number((mountain.totalDistanceRoundTripKm / 2).toFixed(2)),
    });
  }, [
    hasStoredGeoJson,
    storedGeoJson,
    mountain,
    basecampId,
    alignedPosts,
    trailVertices,
    isRealTrail,
    trailRoute?.source,
    trailRoute?.distanceKm,
  ]);

  const contourFeatures = useMemo<GeoJsonContourFeature[]>(
    () =>
      topoGeoJson.features.filter(
        (f): f is GeoJsonContourFeature => f.properties.kind === 'contour'
      ),
    [topoGeoJson]
  );

  const clampPan = (x: number, y: number, z: number) => {
    const maxPanX = Math.max(320, (width * z) / 2);
    const maxPanY = Math.max(240, (height * z) / 2);
    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, x)),
      y: Math.max(-maxPanY, Math.min(maxPanY, y)),
    };
  };

  const projection = useMemo(() => {
    const allCoords: Coordinates[] = hasCustomGpx && customGpxRoute
      ? [...customGpxRoute.coordinates]
      : [...alignedPosts.map((p) => p.coordinates), ...(realTrailCoords ?? [])];

    const lats = allCoords.map((c) => c.lat);
    const lngs = allCoords.map((c) => c.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const latSpan = Math.max(0.012, maxLat - minLat);
    const lngSpan = Math.max(0.012, maxLng - minLng);

    const paddedMinLat = minLat - latSpan * 0.24;
    const paddedMaxLat = maxLat + latSpan * 0.24;
    const paddedMinLng = minLng - lngSpan * 0.3;
    const paddedMaxLng = maxLng + lngSpan * 0.3;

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

    // Project real GeoJSON contour LineStrings from WGS84 [lng, lat] to SVG paths
    const projectedContours = contourFeatures.map((feat) => {
      const coords = feat.geometry.coordinates;
      const d = coords
        .map(([lng, lat], i) => {
          const pt = toXY({ lat, lng });
          return `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
        })
        .join(' ');
      const midIdx = Math.floor(coords.length / 2);
      const midPt = toXY({ lat: coords[midIdx][1], lng: coords[midIdx][0] });
      return {
        path: d,
        elev: feat.properties.elevationM,
        isIndex: feat.properties.isIndex,
        labelX: midPt.x,
        labelY: midPt.y,
      };
    });

    return { toXY, contours: projectedContours };
  }, [alignedPosts, realTrailCoords, hasCustomGpx, customGpxRoute, contourFeatures]);

  const trailPointsStr = useMemo(
    () =>
      trailVertices
        .map((pt) => {
          const { x, y } = projection.toXY(pt);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' '),
    [trailVertices, projection]
  );

  const customGpxPointsStr = useMemo(() => {
    if (!hasCustomGpx || !customGpxRoute) return '';
    return customGpxRoute.coordinates
      .map((pt) => {
        const { x, y } = projection.toXY(pt);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [hasCustomGpx, customGpxRoute, projection]);

  const recordedPointsStr = recordedPoints
    .map((pt) => {
      const { x, y } = projection.toXY(pt);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const trackBackPointsStr = useMemo(() => {
    if (!hasTrackBack || !trackBackPath) return '';
    return trackBackPath
      .map((pt) => {
        const { x, y } = projection.toXY(pt);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [hasTrackBack, trackBackPath, projection]);

  const hikerXY = hikerCoords ? projection.toXY(hikerCoords) : null;
  const nearestTrailXY = hikerCoords
    ? projection.toXY(trailPosition.nearestTrailPoint)
    : null;
  const showReturnGuide =
    Boolean(hikerXY && nearestTrailXY) &&
    (trailPosition.isOffTrack || trailPosition.deviationMeters > 35);

  useEffect(() => {
    if (isTracking) setAutoFollow(true);
  }, [isTracking]);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSheetPostId(null);
    setSheetJunctionId(null);
    setSheetWaypointId(null);
    setSheetExpanded(false);
  }, [mountain.id, mountain.activeBasecamp?.id, customGpxRoute?.routeKey]);

  useEffect(() => {
    if (selectedPostId && alignedPosts.some((p) => p.id === selectedPostId)) {
      setSheetPostId(selectedPostId);
      setSheetJunctionId(null);
      setSheetWaypointId(null);
      const matched = alignedPosts.find((p) => p.id === selectedPostId);
      if (matched?.isCampRecommended) {
        setSheetExpanded(true);
      }
    }
  }, [selectedPostId, alignedPosts]);

  useEffect(() => {
    if (selectedJunctionId && junctionWarnings.some((j) => j.id === selectedJunctionId)) {
      setSheetJunctionId(selectedJunctionId);
      setSheetPostId(null);
      setSheetWaypointId(null);
    }
  }, [selectedJunctionId, junctionWarnings]);

  useEffect(() => {
    if (!autoFollow || !hikerXY) return;
    const dx = hikerXY.x - width / 2;
    const dy = hikerXY.y - height / 2;
    const rad = (mapRotationDeg * Math.PI) / 180;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    setPan(clampPan(-rx * zoom, -ry * zoom, zoom));
  }, [autoFollow, hikerXY?.x, hikerXY?.y, zoom, mapRotationDeg]);

  const applyZoom = (nextRaw: number) => {
    const nextZoom = Number(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextRaw)).toFixed(2));
    setZoom((prevZoom) => {
      const scaleRatio = nextZoom / prevZoom;
      setPan((prevPan) => clampPan(prevPan.x * scaleRatio, prevPan.y * scaleRatio, nextZoom));
      return nextZoom;
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-post-node="true"]')) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(10, dist), zoom };
      setDragging(false);
      setAutoFollow(false);
      return;
    }

    const now = Date.now();
    if (now - lastTapTimeRef.current < 280) {
      applyZoom(zoom < 4.5 ? zoom * 1.6 : 1);
      lastTapTimeRef.current = 0;
      return;
    }
    lastTapTimeRef.current = now;

    setDragging(true);
    setAutoFollow(false);
    dragOriginRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / pinchStartRef.current.dist;
      applyZoom(pinchStartRef.current.zoom * ratio);
      return;
    }

    if (!dragging) return;
    setPan(
      clampPan(
        e.clientX - dragOriginRef.current.x,
        e.clientY - dragOriginRef.current.y,
        zoom
      )
    );
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      setDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    applyZoom(zoom * factor);
  };

  const resetView = () => {
    setAutoFollow(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleCenterOnGps = () => {
    const target = hikerXY ?? projection.toXY(alignedPosts[0].coordinates);
    const nextZoom = Math.max(zoom, 1.8);
    setZoom(nextZoom);
    setPan(
      clampPan(
        (width / 2 - target.x) * nextZoom,
        (height / 2 - target.y) * nextZoom,
        nextZoom
      )
    );
    setAutoFollow(true);
  };

  const invMarkerScale = 1 / Math.pow(zoom, 0.55);
  const invStrokeScale = 1 / Math.pow(zoom, 0.45);
  const beaconRotationDeg = hikerHeadingDeg ?? trailPosition.bearingToNextPostDeg ?? 0;

  const bgCanvas = isDark ? '#0D131A' : '#EFECE4';
  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.10)' : 'rgba(51, 65, 85, 0.12)';
  const contourStroke = isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(120, 102, 74, 0.30)';
  const contourIndexStroke = isDark ? 'rgba(16, 185, 129, 0.44)' : 'rgba(101, 82, 54, 0.56)';

  const activeSheetPost = sheetPostId
    ? alignedPosts.find((p) => p.id === sheetPostId) ?? null
    : null;
  const activeSheetJunction = sheetJunctionId
    ? junctionWarnings.find((j) => j.id === sheetJunctionId) ?? null
    : null;
  const activeSheetWaypoint = sheetWaypointId
    ? personalWaypoints.find((w) => w.id === sheetWaypointId) ?? null
    : null;

  // Collision-free readable labels in true visual SVG viewport space (stays overlap-free even in Heading-Up rotation)
  const placedSvgLabels = useMemo(() => {
    if (!showLabels) return [];
    const rotRad = (mapRotationDeg * Math.PI) / 180;
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);
    const inputs = alignedPosts.map((post, idx) => {
      const raw = projection.toXY(post.coordinates);
      const dx = (raw.x - width / 2) * zoom;
      const dy = (raw.y - height / 2) * zoom;
      const vx = width / 2 + pan.x + (dx * cosR - dy * sinR);
      const vy = height / 2 + pan.y + (dx * sinR + dy * cosR);
      return {
        id: post.id,
        post,
        idx,
        x: vx,
        y: vy,
        isSelected: post.id === sheetPostId,
      };
    });
    return computeCollisionFreeLabels(inputs, width, height, {
      marginTop: 58,
      marginBottom: 60,
      marginX: 14,
      marginRight: 72,
      compact: compact,
    });
  }, [showLabels, alignedPosts, projection, sheetPostId, width, height, compact, zoom, pan.x, pan.y, mapRotationDeg]);

  return (
    <div
      data-testid="offline-topo-map"
      data-orientation={mapOrientation}
      data-trackback={hasTrackBack ? 'true' : 'false'}
      data-trail-source={
        hasCustomGpx ? 'custom-gpx' : isRealTrail ? trailRoute?.source : 'direct-guide'
      }
      data-geojson-contours={contourFeatures.length}
      data-geojson-stored={hasStoredGeoJson ? 'true' : 'false'}
      data-zoom={zoom.toFixed(2)}
      className={`relative w-full ${
        compact ? 'h-[320px] sm:h-[360px]' : 'h-[390px] sm:h-[480px] lg:h-[580px]'
      } rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 select-none`}
      style={{ backgroundColor: bgCanvas }}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`w-full h-full touch-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={handleWheel}
        role="img"
        aria-label={`Peta topografi vektor GeoJSON offline ${mountain.name}`}
      >
        <g
          transform={`translate(${width / 2 + pan.x}, ${height / 2 + pan.y}) rotate(${mapRotationDeg}) scale(${zoom}) translate(${-width / 2}, ${-height / 2})`}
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
                strokeWidth={1 * invStrokeScale}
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
                strokeWidth={1 * invStrokeScale}
              />
            );
          })}

          {/* Real Local GeoJSON Elevation Contours (Marching Squares Vector Features) */}
          <g data-testid="geojson-contour-layer">
            {projection.contours.map((c, idx) => (
              <g key={`cnt-${idx}`}>
                <path
                  d={c.path}
                  fill="none"
                  stroke={c.isIndex ? contourIndexStroke : contourStroke}
                  strokeWidth={(c.isIndex ? 1.55 : 0.9) * invStrokeScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {c.isIndex && idx % 2 === 0 && (
                  <text
                    x={c.labelX}
                    y={c.labelY}
                    transform={
                      mapRotationDeg !== 0
                        ? `rotate(${-mapRotationDeg} ${c.labelX} ${c.labelY})`
                        : undefined
                    }
                    className="text-[9.5px] font-mono tabular-nums pointer-events-none"
                    fill={isDark ? '#94A3B8' : '#786852'}
                  >
                    {c.elev}m
                  </text>
                )}
              </g>
            ))}
          </g>

          {/* Official Trail Corridor & Polyline */}
          <g opacity={hasCustomGpx ? 0.32 : 1}>
            <polyline
              points={trailPointsStr}
              fill="none"
              stroke={isDark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(4, 120, 87, 0.14)'}
              strokeWidth={14 * invStrokeScale}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              data-testid="offline-official-trail"
              points={trailPointsStr}
              fill="none"
              stroke={isDark ? '#10B981' : '#047857'}
              strokeWidth={(isRealTrail ? 3.4 : 2.8) * invStrokeScale}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={
                isRealTrail ? undefined : `${6 * invStrokeScale} ${5 * invStrokeScale}`
              }
            />
          </g>

          {/* Uploaded Custom GPX Track */}
          {hasCustomGpx && customGpxPointsStr && (
            <g data-testid="offline-custom-gpx-trail">
              <polyline
                points={customGpxPointsStr}
                fill="none"
                stroke={isDark ? 'rgba(2, 6, 23, 0.85)' : 'rgba(15, 23, 42, 0.55)'}
                strokeWidth={7 * invStrokeScale}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={customGpxPointsStr}
                fill="none"
                stroke="#22D3EE"
                strokeWidth={3.8 * invStrokeScale}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Recorded GPS Breadcrumb Track */}
          {!hasCustomGpx && recordedPoints.length > 1 && (
            <polyline
              points={recordedPointsStr}
              fill="none"
              stroke="#38BDF8"
              strokeWidth={4.2 * invStrokeScale}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* TrackBack Reversed Breadcrumb Guidance Path */}
          {hasTrackBack && trackBackPointsStr && (
            <g data-testid="offline-trackback-trail">
              <polyline
                points={trackBackPointsStr}
                fill="none"
                stroke={isDark ? 'rgba(2, 6, 23, 0.9)' : 'rgba(15, 23, 42, 0.7)'}
                strokeWidth={7.5 * invStrokeScale}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={trackBackPointsStr}
                fill="none"
                stroke="#F97316"
                strokeWidth={4.2 * invStrokeScale}
                strokeDasharray={`${9 * invStrokeScale} ${5 * invStrokeScale}`}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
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
                strokeWidth={2.4 * invStrokeScale}
                strokeDasharray="5 4"
              />
              <circle
                cx={nearestTrailXY.x}
                cy={nearestTrailXY.y}
                r={5 * invMarkerScale}
                fill={trailPosition.isOffTrack ? '#F43F5E' : '#F59E0B'}
                stroke="#FFFFFF"
                strokeWidth={1.5 * invMarkerScale}
              />
            </g>
          )}

          {/* Subtle Leader Lines Connecting Offline Track Labels to Markers */}
          {placedSvgLabels.map((lbl) => {
            const anchorX =
              lbl.anchor === 'right'
                ? lbl.boxX
                : lbl.anchor === 'left'
                ? lbl.boxX + lbl.width
                : lbl.boxX + lbl.width / 2;
            const anchorY =
              lbl.anchor === 'bottom'
                ? lbl.boxY
                : lbl.anchor === 'top'
                ? lbl.boxY + lbl.height
                : lbl.boxY + lbl.height / 2;
            return (
              <line
                key={`svg-leader-${lbl.id}`}
                x1={lbl.x}
                y1={lbl.y}
                x2={anchorX}
                y2={anchorY}
                stroke={
                  lbl.isCampArea
                    ? '#10B981'
                    : lbl.role === 'summit'
                    ? '#F59E0B'
                    : isDark
                    ? 'rgba(148,163,184,0.6)'
                    : 'rgba(51,65,85,0.5)'
                }
                strokeWidth={1.2 * invStrokeScale}
                strokeDasharray={`${3 * invStrokeScale} ${2.5 * invStrokeScale}`}
              />
            );
          })}

          {/* Hiking Posts & Camp Area Markers */}
          {alignedPosts.map((post, idx) => {
            const { x, y } = projection.toXY(post.coordinates);
            const isSelected = post.id === sheetPostId;
            const role = getPostMapRole(post, idx);
            const fillCol =
              role === 'summit'
                ? '#F59E0B'
                : role === 'camp'
                ? '#10B981'
                : role === 'basecamp'
                ? '#3B82F6'
                : role === 'water'
                ? isDark
                  ? '#0C4A6E'
                  : '#E0F2FE'
                : isDark
                ? '#1E293B'
                : '#FFFFFF';

            return (
              <g
                key={post.id}
                data-post-node="true"
                onClick={() => {
                  const nextOpen = sheetPostId === post.id ? null : post.id;
                  setSheetPostId(nextOpen);
                  setSheetJunctionId(null);
                  setSheetWaypointId(null);
                  setSheetExpanded(Boolean(nextOpen && post.isCampRecommended));
                  onSelectPost(nextOpen ? post : null);
                }}
                className="cursor-pointer"
                transform={`translate(${x}, ${y}) rotate(${-mapRotationDeg}) scale(${invMarkerScale})`}
              >
                {isSelected && (
                  <circle cx={0} cy={0} r="15" fill="#10B981" fillOpacity="0.26" />
                )}
                <circle
                  cx={0}
                  cy={0}
                  r={role === 'summit' || role === 'camp' || role === 'basecamp' ? 9.5 : 7.5}
                  fill={fillCol}
                  stroke={
                    isSelected
                      ? '#F59E0B'
                      : role === 'water'
                      ? '#38BDF8'
                      : isDark
                      ? '#F8FAFC'
                      : '#0F172A'
                  }
                  strokeWidth={isSelected ? '2.5' : '1.8'}
                />
                {role === 'camp' ? (
                  <path
                    d="M -4.2 3.2 L 0 -4.2 L 4.2 3.2 Z M 0 -0.5 L -1.5 3.2 L 1.5 3.2 Z"
                    fill="#06281E"
                    className="pointer-events-none"
                  />
                ) : (
                  <text
                    x={0}
                    y={3.3}
                    textAnchor="middle"
                    className={`${role === 'basecamp' ? 'text-[8px]' : 'text-[9px]'} font-mono font-bold pointer-events-none`}
                    fill={
                      role === 'summit'
                        ? '#0B0F14'
                        : role === 'basecamp'
                        ? '#FFFFFF'
                        : role === 'water'
                        ? isDark
                          ? '#7DD3FC'
                          : '#0369A1'
                        : isDark
                        ? '#F8FAFC'
                        : '#0F172A'
                    }
                  >
                    {role === 'summit' ? '▲' : role === 'basecamp' ? 'BC' : idx}
                  </text>
                )}
              </g>
            );
          })}

          {/* Labels are rendered in unrotated screen-space SVG layer below for zero Heading-Up overlap */}

          {/* Verified Trail Junction Hazard Markers on Offline Topo Map */}
          {junctionWarnings.map((junc) => {
            const { x, y } = projection.toXY(junc.coordinates);
            const isSelected = sheetJunctionId === junc.id;
            return (
              <g
                key={junc.id}
                data-post-node="true"
                data-testid={`offline-junction-marker-${junc.id}`}
                onClick={() => {
                  const next = sheetJunctionId === junc.id ? null : junc.id;
                  setSheetJunctionId(next);
                  setSheetPostId(null);
                  setSheetWaypointId(null);
                  onSelectJunction?.(next ? junc : null);
                }}
                className="cursor-pointer"
                transform={`translate(${x + 15}, ${y - 15}) rotate(${-mapRotationDeg}) scale(${invMarkerScale})`}
              >
                <rect
                  x={-9}
                  y={-9}
                  width={18}
                  height={18}
                  rx={3}
                  transform="rotate(45)"
                  fill="#FBBF24"
                  stroke={isSelected ? '#FFFFFF' : '#0F172A'}
                  strokeWidth={isSelected ? 2.4 : 1.6}
                />
                <text
                  x={0}
                  y={3.5}
                  textAnchor="middle"
                  fill="#0F172A"
                  className="text-[10px] font-mono font-extrabold pointer-events-none"
                >
                  !
                </text>
              </g>
            );
          })}

          {/* Personal Offline Waypoint Pins on Offline Topo Map */}
          {personalWaypoints.map((wp) => {
            const { x, y } = projection.toXY(wp.coordinates);
            const isSelected = sheetWaypointId === wp.id;
            const isTargeted = activeTargetWaypointId === wp.id;
            const meta = WAYPOINT_CATEGORY_META[wp.category];
            const shortLabel = wp.label.length > 16 ? `${wp.label.slice(0, 15)}…` : wp.label;
            return (
              <g
                key={wp.id}
                data-post-node="true"
                data-testid={`offline-pin-marker-${wp.id}`}
                onClick={() => {
                  const next = sheetWaypointId === wp.id ? null : wp.id;
                  setSheetWaypointId(next);
                  setSheetPostId(null);
                  setSheetJunctionId(null);
                }}
                className="cursor-pointer"
                transform={`translate(${x}, ${y - 16}) rotate(${-mapRotationDeg}) scale(${invMarkerScale})`}
              >
                <rect
                  x={-44}
                  y={-11}
                  width={88}
                  height={20}
                  rx={10}
                  fill={meta.hex}
                  stroke={isTargeted || isSelected ? '#FDE047' : '#FFFFFF'}
                  strokeWidth={isTargeted || isSelected ? 2.4 : 1.6}
                />
                <text
                  x={0}
                  y={2.5}
                  textAnchor="middle"
                  fill="#0B0F14"
                  className="text-[9px] font-bold pointer-events-none"
                >
                  {shortLabel}
                </text>
              </g>
            );
          })}

          {/* GPX Start / End Markers */}
          {hasCustomGpx && customGpxRoute && customGpxRoute.coordinates.length >= 2 && (
            <>
              {[
                { label: 'Start GPX', coord: customGpxRoute.coordinates[0], fill: '#06B6D4' },
                {
                  label: 'Akhir GPX',
                  coord: customGpxRoute.coordinates[customGpxRoute.coordinates.length - 1],
                  fill: '#D946EF',
                },
              ].map((m) => {
                const pt = projection.toXY(m.coord);
                return (
                  <g
                    key={m.label}
                    transform={`translate(${pt.x}, ${pt.y}) scale(${invMarkerScale})`}
                  >
                    <circle cx={0} cy={0} r={6.5} fill={m.fill} stroke="#FFFFFF" strokeWidth={2} />
                    <text
                      x={10}
                      y={4}
                      className="text-[10px] font-bold"
                      fill={isDark ? '#67E8F9' : '#0E7490'}
                    >
                      {m.label}
                    </text>
                  </g>
                );
              })}
            </>
          )}

          {/* Live Hiker GPS Beacon */}
          {hikerXY && (
            <g
              data-testid="offline-hiker-beacon"
              transform={`translate(${hikerXY.x}, ${hikerXY.y}) scale(${invMarkerScale})`}
            >
              <circle
                cx={0}
                cy={0}
                r="20"
                fill={trailPosition.isOffTrack ? '#F43F5E' : '#0EA5E9'}
                fillOpacity="0.22"
              />
              <g transform={`rotate(${beaconRotationDeg})`}>
                <polygon
                  points="0,-16 -6,-6 6,-6"
                  fill={trailPosition.isOffTrack ? '#F43F5E' : '#38BDF8'}
                  stroke="#FFFFFF"
                  strokeWidth="1.2"
                />
              </g>
              <circle
                cx={0}
                cy={0}
                r="7"
                fill={trailPosition.isOffTrack ? '#F43F5E' : '#0EA5E9'}
                stroke="#FFFFFF"
                strokeWidth="2.5"
              />
            </g>
          )}
        </g>

        {/* Screen-Space Collision-Free Pos & Camp Area Labels (always upright & overlap-free in Heading-Up) */}
        <g>
          {placedSvgLabels.map((lbl) => {
            const isSelected = lbl.id === sheetPostId;
            const bgFill = lbl.isCampArea
              ? isDark
                ? 'rgba(6, 78, 59, 0.95)'
                : 'rgba(236, 253, 245, 0.96)'
              : lbl.role === 'summit'
              ? isDark
                ? 'rgba(120, 53, 15, 0.95)'
                : 'rgba(254, 243, 199, 0.96)'
              : lbl.role === 'basecamp'
              ? isDark
                ? 'rgba(30, 58, 138, 0.94)'
                : 'rgba(239, 246, 255, 0.96)'
              : isDark
              ? 'rgba(11, 15, 20, 0.92)'
              : 'rgba(255, 255, 255, 0.95)';

            const borderCol = isSelected
              ? '#F59E0B'
              : lbl.isCampArea
              ? '#10B981'
              : lbl.role === 'summit'
              ? '#F59E0B'
              : lbl.role === 'basecamp'
              ? '#3B82F6'
              : lbl.hasWater
              ? '#38BDF8'
              : isDark
              ? 'rgba(71, 85, 105, 0.9)'
              : 'rgba(148, 163, 184, 0.9)';

            const textCol = lbl.isCampArea
              ? isDark
                ? '#ECFDF5'
                : '#064E3B'
              : lbl.role === 'summit'
              ? isDark
                ? '#FEF3C7'
                : '#78350F'
              : lbl.role === 'basecamp'
              ? isDark
                ? '#DBEAFE'
                : '#1E3A8A'
              : isDark
              ? '#F1F5F9'
              : '#0F172A';

            const rawText = lbl.isCampArea
              ? `CAMP · ${lbl.label} (${lbl.elevationLabel})`
              : lbl.role === 'summit'
              ? `▲ ${lbl.label} (${lbl.elevationLabel})`
              : lbl.hasWater
              ? `${lbl.label} · Air`
              : lbl.label;

            const maxChars = Math.max(12, Math.floor((lbl.width - 12) / 5.7));
            const displayText =
              rawText.length > maxChars ? `${rawText.slice(0, maxChars - 1).trim()}…` : rawText;

            const boxW = lbl.width;
            const boxH = lbl.height;
            const centerX = lbl.boxX + lbl.width / 2;
            const centerY = lbl.boxY + lbl.height / 2;

            return (
              <g
                key={`svg-label-${lbl.id}`}
                data-post-node="true"
                data-testid={
                  lbl.isCampArea ? `offline-camp-label-${lbl.idx}` : `offline-pos-label-${lbl.idx}`
                }
                onClick={() => {
                  const nextOpen = sheetPostId === lbl.id ? null : lbl.id;
                  setSheetPostId(nextOpen);
                  setSheetJunctionId(null);
                  setSheetWaypointId(null);
                  setSheetExpanded(Boolean(nextOpen && lbl.isCampArea));
                  onSelectPost(nextOpen ? lbl.post : null);
                }}
                className="cursor-pointer"
                transform={`translate(${centerX}, ${centerY})`}
              >
                <rect
                  x={-boxW / 2}
                  y={-boxH / 2}
                  width={boxW}
                  height={boxH}
                  rx="5"
                  fill={bgFill}
                  stroke={borderCol}
                  strokeWidth={isSelected || lbl.isCampArea ? '1.5' : '1'}
                />
                <text
                  x={0}
                  y={3.5}
                  textAnchor="middle"
                  className="text-[10px] font-semibold"
                  fill={textCol}
                >
                  {displayText}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Top-Left Offline Topo & GeoJSON Vector HUD */}
      <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 max-w-[calc(100%-64px)] px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 backdrop-blur-sm border border-slate-200 dark:border-slate-800 text-xs space-y-0.5 pointer-events-none">
        <div className="flex items-center gap-2 min-w-0">
          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
            Topo Vektor GeoJSON · {mountain.name}
          </p>
          {isTracking && (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
              <span
                className={`w-1.5 h-1.5 rounded-full bg-emerald-500 ${
                  batterySaver ? '' : 'animate-pulse'
                }`}
              />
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
            {hasCustomGpx && customGpxRoute
              ? `Jalur GPX (${customGpxRoute.distanceKm} km) · ${contourFeatures.length} kontur lokal`
              : trailLoading
              ? 'Memuat jalur asli OSM...'
              : `${contourFeatures.length} kontur GeoJSON · interval ${topoGeoJson.properties.contourIntervalM}m`}
          </p>
        )}
      </div>

      {/* Top-Right Compass, Zoom (up to 6x) & Auto-Follow GPS Controls */}
      <div
        className={`absolute top-2.5 right-2.5 sm:top-3 sm:right-3 z-10 flex flex-col ${
          compact ? 'gap-1 sm:gap-1.5' : 'gap-1.5'
        }`}
      >
        <button
          type="button"
          data-testid="offline-orientation-btn"
          aria-pressed={mapOrientation === 'heading-up'}
          onClick={() => onToggleMapOrientation?.()}
          aria-label={
            mapOrientation === 'heading-up'
              ? 'Orientasi Ikuti Arah Hadap aktif — ketuk untuk Utara di Atas'
              : 'Orientasi Utara di Atas — ketuk untuk Ikuti Arah Hadap'
          }
          title={
            mapOrientation === 'heading-up'
              ? 'Ikuti Arah Hadap (ketuk untuk Utara di Atas)'
              : 'Utara di Atas (ketuk untuk Ikuti Arah Hadap)'
          }
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-10 h-10'
          } rounded-lg border flex flex-col items-center justify-center touch-manipulation cursor-pointer ${
            mapOrientation === 'heading-up'
              ? 'bg-emerald-600 text-white border-emerald-400 shadow-sm'
              : 'bg-white/92 dark:bg-[#0B0F14]/92 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Compass
            className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
              mapOrientation === 'heading-up' ? 'text-white' : 'text-emerald-500'
            }`}
            style={{
              transform: `rotate(${mapRotationDeg}deg)`,
              transition: batterySaver ? 'none' : 'transform 160ms ease-out',
            }}
          />
          <span className="text-[8.5px] font-mono font-bold leading-none mt-0.5">
            {mapOrientation === 'heading-up' ? 'HDG' : 'U'}
          </span>
        </button>
        {onOpenAddWaypoint && (
          <button
            type="button"
            data-testid="offline-quick-pin-btn"
            onClick={onOpenAddWaypoint}
            aria-label="Tandai titik pin pribadi di peta offline"
            title="Tandai Titik Pribadi (Offline)"
            className={`${
              compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-10 h-10'
            } rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 border border-amber-500/60 flex items-center justify-center touch-manipulation cursor-pointer`}
          >
            <MapPinPlus className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={handleCenterOnGps}
          aria-label="Ikuti posisi GPS di peta offline"
          title={autoFollow ? 'Auto-ikuti GPS aktif' : 'Pusatkan ke posisi GPS'}
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-10 h-10'
          } rounded-lg border flex items-center justify-center touch-manipulation cursor-pointer ${
            autoFollow
              ? 'bg-sky-500 text-white border-sky-400 shadow-sm'
              : 'bg-white/92 dark:bg-[#0B0F14]/92 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <LocateFixed className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => applyZoom(zoom * 1.38)}
          aria-label="Perbesar peta topografi"
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-10 h-10'
          } rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 touch-manipulation cursor-pointer`}
        >
          <Plus className="w-4 h-4" />
        </button>
        <div
          data-testid="offline-zoom-readout"
          className={`${
            compact ? 'w-9 sm:w-10' : 'w-10'
          } py-0.5 rounded-md bg-white/92 dark:bg-[#0B0F14]/92 border border-slate-200 dark:border-slate-800 text-[10px] font-mono font-semibold text-center text-slate-600 dark:text-slate-300 tabular-nums`}
        >
          {zoom.toFixed(1)}×
        </div>
        <button
          type="button"
          onClick={() => applyZoom(zoom / 1.38)}
          aria-label="Perkecil peta topografi"
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-10 h-10'
          } rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 touch-manipulation cursor-pointer`}
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          aria-pressed={showLabels}
          aria-label={showLabels ? 'Sembunyikan label pos & camp' : 'Tampilkan label pos & camp'}
          title={showLabels ? 'Label Pos & Camp aktif' : 'Tampilkan label Pos & Camp'}
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-10 h-10'
          } rounded-lg border flex items-center justify-center touch-manipulation cursor-pointer ${
            showLabels
              ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
              : 'bg-white/92 dark:bg-[#0B0F14]/92 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Tag className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={resetView}
          aria-label="Reset tampilan peta topografi"
          className={`${
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-10 h-10'
          } rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 touch-manipulation cursor-pointer`}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Slim Bottom Sheet: Junction Warning, Personal Pin, or Selected Pos */}
      {activeSheetJunction ? (
        <div
          data-testid="offline-junction-bottom-sheet"
          className="absolute bottom-2 left-2 right-2 z-20 rounded-xl bg-slate-950/96 text-white border border-amber-400/60 backdrop-blur-md shadow-xl overflow-hidden"
        >
          <div className="flex items-start justify-between gap-2 px-3 py-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <span className="w-6 h-6 rounded-md bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 mt-0.5">
                <GitFork className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-bold text-amber-300 truncate">
                  Persimpangan Rawan · {activeSheetJunction.name}
                </p>
                <p className="text-[11px] text-white leading-relaxed">
                  <strong>Arah {climbDirection === 'turun' ? 'Turun' : 'Naik'}:</strong>{' '}
                  {climbDirection === 'turun'
                    ? activeSheetJunction.correctDirectionDescent
                    : activeSheetJunction.correctDirectionAscent}
                </p>
                <p className="text-[10.5px] text-amber-200/90 leading-relaxed">
                  <strong>Waspada:</strong> {activeSheetJunction.wrongTurnHazard}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSheetJunctionId(null);
                onSelectJunction?.(null);
              }}
              aria-label="Tutup detail persimpangan offline"
              className="p-1 rounded-md hover:bg-white/10 text-slate-300 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : activeSheetWaypoint ? (() => {
        const origin = hikerCoords ?? alignedPosts[0]?.coordinates ?? mountain.center;
        const distM = Math.round(haversineDistanceKm(origin, activeSheetWaypoint.coordinates) * 1000);
        const bearing = calculateBearingDegrees(origin, activeSheetWaypoint.coordinates);
        const meta = WAYPOINT_CATEGORY_META[activeSheetWaypoint.category];
        const isTargeted = activeTargetWaypointId === activeSheetWaypoint.id;
        return (
          <div
            data-testid="offline-waypoint-bottom-sheet"
            className="absolute bottom-2 left-2 right-2 z-20 rounded-xl bg-slate-950/96 text-white border border-white/20 backdrop-blur-md shadow-xl overflow-hidden"
          >
            <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span
                  className="w-6 h-6 rounded-lg text-slate-950 flex items-center justify-center shrink-0"
                  style={{ backgroundColor: meta.hex }}
                >
                  {renderWaypointCategoryIcon(activeSheetWaypoint.category, 'w-3.5 h-3.5')}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {activeSheetWaypoint.label}
                  </p>
                  <p className="text-[10.5px] font-mono text-slate-300 tabular-nums truncate">
                    {meta.label} · {activeSheetWaypoint.elevationM}m · {formatDistanceCompact(distM)} ({bearing}°)
                    {activeSheetWaypoint.note ? ` · ${activeSheetWaypoint.note}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onTargetWaypoint && (
                  <button
                    type="button"
                    onClick={() => onTargetWaypoint(activeSheetWaypoint)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                      isTargeted
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    {isTargeted ? 'Target Aktif' : 'Arahkan Kompas'}
                  </button>
                )}
                {onDeleteWaypoint && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteWaypoint(activeSheetWaypoint.id);
                      setSheetWaypointId(null);
                    }}
                    aria-label={`Hapus pin ${activeSheetWaypoint.label}`}
                    className="min-h-[32px] min-w-[32px] rounded-lg bg-red-500/20 hover:bg-red-500/35 text-red-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSheetWaypointId(null)}
                  aria-label="Tutup detail pin offline"
                  className="p-1 rounded-md hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        );
      })() : activeSheetPost ? (
        <div
          data-testid="offline-pos-bottom-sheet"
          className="absolute bottom-2 left-2 right-2 z-20 rounded-xl bg-slate-950/95 text-white border border-white/15 backdrop-blur-md shadow-xl overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <button
              type="button"
              onClick={() => setSheetExpanded((v) => !v)}
              className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
            >
              <span
                className={`w-5 h-5 rounded-full text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                  activeSheetPost.isSummit
                    ? 'bg-amber-400 text-slate-950'
                    : activeSheetPost.isCampRecommended
                    ? 'bg-emerald-500 text-slate-950'
                    : activeSheetPost.order === 0
                    ? 'bg-blue-500 text-white'
                    : 'bg-slate-700 text-white'
                }`}
              >
                {activeSheetPost.isSummit ? (
                  '▲'
                ) : activeSheetPost.isCampRecommended ? (
                  <Tent className="w-3 h-3" />
                ) : activeSheetPost.order === 0 ? (
                  'BC'
                ) : (
                  activeSheetPost.order
                )}
              </span>
              <span className="text-xs font-semibold text-white truncate">
                {activeSheetPost.name}
              </span>
              {activeSheetPost.isCampRecommended && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-[9.5px] font-bold shrink-0">
                  CAMP
                </span>
              )}
              <span className="text-[11px] font-mono text-emerald-300 tabular-nums shrink-0">
                {activeSheetPost.elevationM.toLocaleString('id-ID')}m · {activeSheetPost.cumulativeKm} km
              </span>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSheetExpanded((v) => !v)}
                aria-label={sheetExpanded ? 'Ringkas detail pos' : 'Lihat detail pos'}
                className="p-1 rounded-md hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                {sheetExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheetPostId(null);
                  setSheetExpanded(false);
                  onSelectPost(null);
                }}
                aria-label="Tutup detail pos"
                className="p-1 rounded-md hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {sheetExpanded && (
            <div className="px-3 pb-2.5 pt-1.5 border-t border-white/10 text-[11px] space-y-1.5">
              {(activeSheetPost.isCampRecommended || activeSheetPost.campNote) && (
                <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-100 leading-relaxed">
                  <span className="font-bold text-emerald-300">Info Camp Area: </span>
                  {activeSheetPost.campNote || activeSheetPost.terrainNote}
                </div>
              )}
              <p className="text-slate-200 leading-relaxed">{activeSheetPost.terrainNote}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {activeSheetPost.facilities.includes('Air') && (
                  <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                    <Droplets className="w-3 h-3" /> Sumber Air Tersedia
                  </span>
                )}
                {activeSheetPost.facilities.length > 0 && (
                  <span className="text-amber-300 font-medium">
                    Fasilitas: {activeSheetPost.facilities.join(' · ')}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="absolute bottom-2.5 left-2.5 right-2.5 sm:bottom-3 sm:left-3 sm:right-3 flex items-center justify-between gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/92 dark:bg-[#0B0F14]/92 backdrop-blur-sm border border-slate-200 dark:border-slate-800 text-[10.5px] sm:text-[11px] text-slate-600 dark:text-slate-300 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2.5 sm:gap-3 whitespace-nowrap shrink-0">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> Basecamp
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
              <Tent className="w-3 h-3" /> Camp Area
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Puncak
            </span>
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300 font-medium">
              <GitFork className="w-3 h-3" /> Simpang Rawan
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-cyan-400 inline-block" /> {hasCustomGpx ? 'Jalur GPX' : 'Jejak GPS'}
            </span>
            {hasTrackBack && (
              <span className="inline-flex items-center gap-1 text-orange-500 font-semibold">
                <span className="w-2.5 h-0.5 bg-orange-500 inline-block" /> TrackBack
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
