import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Droplets,
  GitFork,
  LocateFixed,
  MapPinPlus,
  Maximize2,
  Minus,
  Plus,
  Tag,
  Tent,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClimbDirection,
  Coordinates,
  HikingPost,
  MapOrientationMode,
  MountainInfo,
  PersonalWaypoint,
  ResolvedTrailRoute,
  TrackPoint,
  TrailJunctionWarning,
} from '../types/hiking';
import {
  calculateBearingDegrees,
  haversineDistanceKm,
  TrailPositionStatus,
} from '../utils/hikingMath';
import { computeCollisionFreeLabels, getPostMapRole } from '../utils/mapLabels';
import {
  formatDistanceCompact,
  rotateScreenDelta,
  WAYPOINT_CATEGORY_META,
} from '../utils/antiLostNav';
import { renderWaypointCategoryIcon } from './WaypointManagerSheet';

export interface SlippyTileMapProps {
  mode: 'terrain' | 'satellite';
  mountain: MountainInfo;
  alignedPosts: HikingPost[];
  trailVertices: Coordinates[];
  isRealTrail: boolean;
  selectedPost: HikingPost | null;
  onSelectPost: (post: HikingPost | null) => void;
  hikerCoords: Coordinates | null;
  recordedPoints: TrackPoint[];
  isTracking: boolean;
  trailPosition: TrailPositionStatus;
  hikerHeadingDeg: number | null;
  trailRoute?: ResolvedTrailRoute | null;
  customGpxRoute?: ResolvedTrailRoute | null;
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

const TILE_SIZE = 256;
const MIN_ZOOM = 9.5;

function clampLat(lat: number): number {
  return Math.max(-85.05112878, Math.min(85.05112878, lat));
}

function latLngToWorld(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((clampLat(lat) * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function worldToLatLng(wx: number, wy: number, zoom: number): Coordinates {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (wx / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * wy) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat: clampLat(lat), lng };
}

function computeFitView(
  points: Coordinates[],
  width: number,
  height: number,
  maxZoom: number,
  fallbackCenter: Coordinates
): { center: Coordinates; zoom: number } {
  if (points.length < 2 || width < 80 || height < 80) {
    return { center: fallbackCenter, zoom: 13.2 };
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const pt of points) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lng < minLng) minLng = pt.lng;
    if (pt.lng > maxLng) maxLng = pt.lng;
  }

  const center: Coordinates = {
    lat: (minLat + maxLat) / 2,
    lng: (minLng + maxLng) / 2,
  };

  const nw = latLngToWorld(maxLat, minLng, 0);
  const se = latLngToWorld(minLat, maxLng, 0);
  const spanX = Math.max(1e-6, Math.abs(se.x - nw.x));
  const spanY = Math.max(1e-6, Math.abs(se.y - nw.y));

  const padX = Math.min(82, width * 0.16);
  const padY = Math.min(84, height * 0.18);
  const availW = Math.max(80, width - padX * 2);
  const availH = Math.max(80, height - padY * 2);

  const zoomX = Math.log2(availW / spanX);
  const zoomY = Math.log2(availH / spanY);
  const fitZoom = Math.min(maxZoom - 1, Math.max(MIN_ZOOM, Math.min(zoomX, zoomY)));

  return { center, zoom: Number(fitZoom.toFixed(2)) };
}

function getTileUrl(
  mode: 'terrain' | 'satellite',
  z: number,
  x: number,
  y: number,
  useFallback: boolean
): string {
  if (mode === 'satellite') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  }
  if (useFallback || z > 17) {
    return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  }
  return `https://tile.opentopomap.org/${z}/${x}/${y}.png`;
}

interface ClusteredMarkerItem {
  kind: 'post' | 'cluster';
  id: string;
  x: number;
  y: number;
  post?: HikingPost;
  postIdx?: number;
  posts?: Array<{ post: HikingPost; idx: number }>;
  centerCoord?: Coordinates;
}

export const SlippyTileMap: React.FC<SlippyTileMapProps> = ({
  mode,
  mountain,
  alignedPosts,
  trailVertices,
  isRealTrail,
  selectedPost,
  onSelectPost,
  hikerCoords,
  recordedPoints,
  isTracking,
  trailPosition,
  hikerHeadingDeg,
  trailRoute = null,
  customGpxRoute = null,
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
  const maxZoom = mode === 'satellite' ? 19 : 18;
  const maxNativeTileZoom = mode === 'satellite' ? 18 : 17;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 640, height: compact ? 340 : 480 });
  const [center, setCenter] = useState<Coordinates>(mountain.center);
  const [zoom, setZoom] = useState<number>(13.2);
  const [followGps, setFollowGps] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fallbackTiles, setFallbackTiles] = useState<Record<string, boolean>>({});
  const [sheetPostId, setSheetPostId] = useState<string | null>(null);
  const [sheetJunctionId, setSheetJunctionId] = useState<string | null>(selectedJunctionId);
  const [sheetWaypointId, setSheetWaypointId] = useState<string | null>(null);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [showLabels, setShowLabels] = useState(true);

  const mapRotationDeg = mapOrientation === 'heading-up' ? -(compassHeadingDeg ?? 0) : 0;
  const hasTrackBack = Boolean(trackBackPath && trackBackPath.length >= 2);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    worldX: number;
    worldY: number;
    zoom: number;
  } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    center: Coordinates;
  } | null>(null);
  const lastTapRef = useRef<number>(0);

  const hasCustomGpx = Boolean(customGpxRoute && customGpxRoute.coordinates.length >= 2);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    setFallbackTiles({});
    setZoom((prev) => Math.min(prev, maxZoom));
  }, [mode, maxZoom]);

  useEffect(() => {
    setSheetPostId(null);
    setSheetJunctionId(null);
    setSheetWaypointId(null);
    setSheetExpanded(false);
  }, [mountain.id, mountain.activeBasecamp?.id, customGpxRoute?.routeKey]);

  // Sync bottom toast when external selectedPost changes
  useEffect(() => {
    if (selectedPost && alignedPosts.some((p) => p.id === selectedPost.id)) {
      setSheetPostId(selectedPost.id);
      setSheetJunctionId(null);
      setSheetWaypointId(null);
      if (selectedPost.isCampRecommended) {
        setSheetExpanded(true);
      }
    }
  }, [selectedPost?.id, selectedPost?.isCampRecommended, alignedPosts]);

  // Sync bottom sheet when external selectedJunctionId changes
  useEffect(() => {
    if (selectedJunctionId && junctionWarnings.some((j) => j.id === selectedJunctionId)) {
      setSheetJunctionId(selectedJunctionId);
      setSheetPostId(null);
      setSheetWaypointId(null);
    }
  }, [selectedJunctionId, junctionWarnings]);

  const fitTrail = useCallback(() => {
    const pts = hasCustomGpx && customGpxRoute
      ? customGpxRoute.coordinates
      : [...trailVertices, ...alignedPosts.map((p) => p.coordinates)];
    const fallback = hasCustomGpx && customGpxRoute?.coordinates[0]
      ? customGpxRoute.coordinates[0]
      : mountain.center;
    const fitted = computeFitView(pts, size.width, size.height, maxZoom, fallback);
    setCenter(fitted.center);
    setZoom(fitted.zoom);
  }, [
    hasCustomGpx,
    customGpxRoute,
    trailVertices,
    alignedPosts,
    size.width,
    size.height,
    maxZoom,
    mountain.center,
  ]);

  // Auto-fit when mountain, basecamp, resolved OSM trail, or uploaded GPX track changes
  const lastFitKeyRef = useRef<string>('');
  useEffect(() => {
    if (size.width < 80) return;
    const gpxSig = hasCustomGpx && customGpxRoute
      ? `${customGpxRoute.routeKey}:${customGpxRoute.coordinates.length}:${customGpxRoute.fetchedAt}`
      : 'official';
    const key = `${mountain.id}:${mountain.activeBasecamp?.id ?? ''}:${trailVertices.length}:${gpxSig}:${Math.round(size.width / 80)}`;
    if (lastFitKeyRef.current !== key) {
      lastFitKeyRef.current = key;
      fitTrail();
    }
  }, [
    mountain.id,
    mountain.activeBasecamp?.id,
    trailVertices.length,
    hasCustomGpx,
    customGpxRoute?.routeKey,
    customGpxRoute?.coordinates.length,
    customGpxRoute?.fetchedAt,
    size.width,
    fitTrail,
  ]);

  useEffect(() => {
    if (isTracking) setFollowGps(true);
  }, [isTracking]);

  useEffect(() => {
    if (!followGps || !hikerCoords) return;
    setCenter(hikerCoords);
    setZoom((z) => Math.max(z, 15.5));
  }, [followGps, hikerCoords?.lat, hikerCoords?.lng]);

  const applyZoomDelta = useCallback(
    (delta: number) => {
      setZoom((prev) => Number(Math.max(MIN_ZOOM, Math.min(maxZoom, prev + delta)).toFixed(2)));
    },
    [maxZoom]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, [data-map-interactive="true"]')) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(12, dist), zoom, center };
      dragStartRef.current = null;
      setDragging(false);
      setFollowGps(false);
      return;
    }

    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      applyZoomDelta(1.5);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;

    const world = latLngToWorld(center.lat, center.lng, zoom);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      worldX: world.x,
      worldY: world.y,
      zoom,
    };
    setDragging(true);
    setFollowGps(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / pinchStartRef.current.dist;
      const nextZ = pinchStartRef.current.zoom + Math.log2(Math.max(0.2, ratio));
      setZoom(Number(Math.max(MIN_ZOOM, Math.min(maxZoom, nextZ)).toFixed(2)));
      return;
    }

    if (!dragging || !dragStartRef.current) return;
    const rawDx = e.clientX - dragStartRef.current.pointerX;
    const rawDy = e.clientY - dragStartRef.current.pointerY;
    const worldDelta =
      mapRotationDeg !== 0 ? rotateScreenDelta(rawDx, rawDy, mapRotationDeg) : { dx: rawDx, dy: rawDy };
    const nextCenter = worldToLatLng(
      dragStartRef.current.worldX - worldDelta.dx,
      dragStartRef.current.worldY - worldDelta.dy,
      dragStartRef.current.zoom
    );
    setCenter(nextCenter);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      dragStartRef.current = null;
      setDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    applyZoomDelta(e.deltaY < 0 ? 0.65 : -0.65);
  };

  const tileZoom = Math.min(maxNativeTileZoom, Math.max(Math.ceil(MIN_ZOOM), Math.floor(zoom)));
  const tileScale = Math.pow(2, zoom - tileZoom);
  const centerWorld = useMemo(
    () => latLngToWorld(center.lat, center.lng, zoom),
    [center.lat, center.lng, zoom]
  );

  const toScreen = useCallback(
    (coord: Coordinates) => {
      const w = latLngToWorld(coord.lat, coord.lng, zoom);
      return {
        x: size.width / 2 + (w.x - centerWorld.x),
        y: size.height / 2 + (w.y - centerWorld.y),
      };
    },
    [zoom, size.width, size.height, centerWorld.x, centerWorld.y]
  );

  // Projects coordinates into viewport visual space after Heading-Up rotation so markers & text labels stay upright
  const toVisualScreen = useCallback(
    (coord: Coordinates) => {
      const pt = toScreen(coord);
      if (mapRotationDeg === 0) return pt;
      const cx = size.width / 2;
      const cy = size.height / 2;
      const rad = (mapRotationDeg * Math.PI) / 180;
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      return {
        x: cx + dx * Math.cos(rad) - dy * Math.sin(rad),
        y: cy + dx * Math.sin(rad) + dy * Math.cos(rad),
      };
    },
    [toScreen, mapRotationDeg, size.width, size.height]
  );

  const visibleTiles = useMemo(() => {
    const scaledTilePx = TILE_SIZE * tileScale;
    const halfW = size.width / 2;
    const halfH = size.height / 2;
    // Diagonal overscan prevents blank corner gaps when rotated in Heading-Up mode
    const spanX = mapOrientation === 'heading-up' ? Math.hypot(halfW, halfH) : halfW;
    const spanY = mapOrientation === 'heading-up' ? Math.hypot(halfW, halfH) : halfH;
    const maxTileIdx = Math.pow(2, tileZoom);

    const minTx = Math.floor((centerWorld.x - spanX) / scaledTilePx) - 1;
    const maxTx = Math.floor((centerWorld.x + spanX) / scaledTilePx) + 1;
    const minTy = Math.max(0, Math.floor((centerWorld.y - spanY) / scaledTilePx) - 1);
    const maxTy = Math.min(
      maxTileIdx - 1,
      Math.floor((centerWorld.y + spanY) / scaledTilePx) + 1
    );

    const tiles: Array<{
      key: string;
      tx: number;
      ty: number;
      wrapX: number;
      left: number;
      top: number;
      sizePx: number;
    }> = [];

    for (let tx = minTx; tx <= maxTx; tx++) {
      const wrapX = ((tx % maxTileIdx) + maxTileIdx) % maxTileIdx;
      const left = halfW + tx * scaledTilePx - centerWorld.x;
      for (let ty = minTy; ty <= maxTy; ty++) {
        const top = halfH + ty * scaledTilePx - centerWorld.y;
        tiles.push({
          key: `${mode}-${tileZoom}-${wrapX}-${ty}-${tx}`,
          tx,
          ty,
          wrapX,
          left,
          top,
          sizePx: scaledTilePx + 0.6,
        });
      }
    }
    return tiles;
  }, [tileZoom, tileScale, size.width, size.height, centerWorld.x, centerWorld.y, mode, mapOrientation]);

  const trailPolylineStr = useMemo(
    () =>
      trailVertices
        .map((pt) => {
          const s = toScreen(pt);
          return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
        })
        .join(' '),
    [trailVertices, toScreen]
  );

  const customGpxPolylineStr = useMemo(() => {
    if (!hasCustomGpx || !customGpxRoute) return '';
    return customGpxRoute.coordinates
      .map((pt) => {
        const s = toScreen(pt);
        return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
      })
      .join(' ');
  }, [hasCustomGpx, customGpxRoute, toScreen]);

  const recordedPolylineStr = useMemo(
    () =>
      recordedPoints
        .map((pt) => {
          const s = toScreen(pt);
          return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
        })
        .join(' '),
    [recordedPoints, toScreen]
  );

  const trackBackPolylineStr = useMemo(() => {
    if (!hasTrackBack || !trackBackPath) return '';
    return trackBackPath
      .map((pt) => {
        const s = toScreen(pt);
        return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
      })
      .join(' ');
  }, [hasTrackBack, trackBackPath, toScreen]);

  // Zoom-aware clustering & slim badge computation for Pos markers (in upright visual coordinates)
  const clusteredMarkers = useMemo<ClusteredMarkerItem[]>(() => {
    const visible = alignedPosts
      .map((post, idx) => ({ post, idx, pt: toVisualScreen(post.coordinates) }))
      .filter(
        ({ pt }) =>
          pt.x >= -60 && pt.x <= size.width + 60 && pt.y >= -40 && pt.y <= size.height + 40
      );

    // Keep Basecamp (idx=0), Summit, Camp Areas, and currently selected Pos unclustered
    const shouldCluster = zoom < 13.0;
    if (!shouldCluster) {
      return visible.map(({ post, idx, pt }) => ({
        kind: 'post',
        id: post.id,
        x: pt.x,
        y: pt.y,
        post,
        postIdx: idx,
      }));
    }

    const clusterRadiusPx = zoom < 11.8 ? 32 : 24;
    const pinned: ClusteredMarkerItem[] = [];
    const intermediates: Array<{ post: HikingPost; idx: number; pt: { x: number; y: number } }> = [];

    for (const item of visible) {
      if (
        item.idx === 0 ||
        item.post.isSummit ||
        item.post.isCampRecommended ||
        item.post.id === sheetPostId
      ) {
        pinned.push({
          kind: 'post',
          id: item.post.id,
          x: item.pt.x,
          y: item.pt.y,
          post: item.post,
          postIdx: item.idx,
        });
      } else {
        intermediates.push(item);
      }
    }

    const used = new Array<boolean>(intermediates.length).fill(false);
    const groups: ClusteredMarkerItem[] = [];

    for (let i = 0; i < intermediates.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      const seed = intermediates[i];
      const members = [{ post: seed.post, idx: seed.idx, pt: seed.pt }];

      for (let j = i + 1; j < intermediates.length; j++) {
        if (used[j]) continue;
        const cand = intermediates[j];
        const dist = Math.hypot(cand.pt.x - seed.pt.x, cand.pt.y - seed.pt.y);
        if (dist <= clusterRadiusPx) {
          used[j] = true;
          members.push({ post: cand.post, idx: cand.idx, pt: cand.pt });
        }
      }

      if (members.length === 1) {
        groups.push({
          kind: 'post',
          id: members[0].post.id,
          x: members[0].pt.x,
          y: members[0].pt.y,
          post: members[0].post,
          postIdx: members[0].idx,
        });
      } else {
        const avgX = members.reduce((s, m) => s + m.pt.x, 0) / members.length;
        const avgY = members.reduce((s, m) => s + m.pt.y, 0) / members.length;
        const avgLat =
          members.reduce((s, m) => s + m.post.coordinates.lat, 0) / members.length;
        const avgLng =
          members.reduce((s, m) => s + m.post.coordinates.lng, 0) / members.length;
        groups.push({
          kind: 'cluster',
          id: `cluster-${members.map((m) => m.idx).join('-')}`,
          x: avgX,
          y: avgY,
          posts: members.map((m) => ({ post: m.post, idx: m.idx })),
          centerCoord: { lat: avgLat, lng: avgLng },
        });
      }
    }

    return [...groups, ...pinned];
  }, [alignedPosts, toVisualScreen, size.width, size.height, zoom, sheetPostId]);

  const gpxMarkers = useMemo(() => {
    if (!hasCustomGpx || !customGpxRoute) return [];
    const coords = customGpxRoute.coordinates;
    const markers: Array<{ id: string; label: string; coord: Coordinates; kind: 'start' | 'end' | 'wpt' }> = [
      { id: 'gpx-start', label: 'Start GPX', coord: coords[0], kind: 'start' },
      { id: 'gpx-end', label: 'Akhir GPX', coord: coords[coords.length - 1], kind: 'end' },
    ];
    (customGpxRoute.waypoints || []).slice(0, 14).forEach((wpt, i) => {
      markers.push({
        id: `gpx-wpt-${i}`,
        label: wpt.name,
        coord: { lat: wpt.lat, lng: wpt.lng },
        kind: 'wpt',
      });
    });
    return markers;
  }, [hasCustomGpx, customGpxRoute]);

  const hikerScreen = hikerCoords ? toScreen(hikerCoords) : null;
  const beaconRotationDeg = hikerHeadingDeg ?? trailPosition.bearingToNextPostDeg ?? 0;
  const activeSheetPost = sheetPostId
    ? alignedPosts.find((p) => p.id === sheetPostId) ?? null
    : null;
  const activeSheetJunction = sheetJunctionId
    ? junctionWarnings.find((j) => j.id === sheetJunctionId) ?? null
    : null;
  const activeSheetWaypoint = sheetWaypointId
    ? personalWaypoints.find((w) => w.id === sheetWaypointId) ?? null
    : null;
  const hasAnyBottomSheet = Boolean(activeSheetPost || activeSheetJunction || activeSheetWaypoint);

  // Collision-free readable labels for Basecamp, Camp Areas, Summit, and Pos markers
  const placedLabels = useMemo(() => {
    if (!showLabels) return [];
    const labelInputs = clusteredMarkers
      .filter((item): item is ClusteredMarkerItem & { post: HikingPost; postIdx: number } =>
        item.kind === 'post' && Boolean(item.post)
      )
      .map((item) => ({
        id: item.post.id,
        post: item.post,
        idx: item.postIdx ?? 0,
        x: item.x,
        y: item.y,
        isSelected: item.post.id === sheetPostId,
      }));

    return computeCollisionFreeLabels(labelInputs, size.width, size.height, {
      marginTop: 52,
      marginBottom: hasAnyBottomSheet ? (sheetExpanded ? 130 : 72) : 42,
      marginX: 8,
      marginRight: 58,
      compact: size.width < 460 || compact,
    });
  }, [
    showLabels,
    clusteredMarkers,
    sheetPostId,
    size.width,
    size.height,
    hasAnyBottomSheet,
    sheetExpanded,
    compact,
  ]);

  return (
    <div
      ref={containerRef}
      data-testid="slippy-live-map"
      data-map-type={mode === 'satellite' ? 'esri-satellite' : 'osm-terrain'}
      data-orientation={mapOrientation}
      data-trackback={hasTrackBack ? 'true' : 'false'}
      data-trail-source={
        hasCustomGpx ? 'custom-gpx' : isRealTrail ? trailRoute?.source : 'direct-guide'
      }
      data-zoom={zoom.toFixed(1)}
      data-battery-saver={batterySaver ? 'true' : 'false'}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={handleWheel}
      className={`relative w-full touch-none select-none ${
        compact ? 'h-[320px] sm:h-[360px]' : 'h-[390px] sm:h-[480px] lg:h-[580px]'
      } rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 ${
        dragging ? 'cursor-grabbing' : 'cursor-grab'
      } ${mode === 'satellite' ? 'bg-[#0C1914]' : 'bg-[#E5E7DF]'}`}
      role="region"
      aria-label={`Peta ${mode === 'satellite' ? 'Satelit Esri' : 'Medan OpenTopoMap'} ${mountain.name}`}
    >
      {/* Rotatable Map Canvas (Raster Tiles + Vector Trails + Live Hiker Beacon) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          transform: mapRotationDeg !== 0 ? `rotate(${mapRotationDeg}deg)` : undefined,
          transformOrigin: '50% 50%',
          transition: batterySaver || dragging ? 'none' : 'transform 160ms ease-out',
        }}
      >
        {/* Raster Map Tile Layer (OpenTopoMap/OSM or Esri World Imagery) */}
        <div className="absolute inset-0 pointer-events-none">
          {visibleTiles.map((tile) => {
            const tileFallbackKey = `${tileZoom}-${tile.wrapX}-${tile.ty}`;
            const useFallback = Boolean(fallbackTiles[tileFallbackKey]);
            const src = getTileUrl(mode, tileZoom, tile.wrapX, tile.ty, useFallback);
            return (
              <img
                key={tile.key}
                src={src}
                alt=""
                draggable={false}
                decoding="async"
                onError={() => {
                  if (mode === 'terrain' && !useFallback) {
                    setFallbackTiles((prev) => ({ ...prev, [tileFallbackKey]: true }));
                  }
                }}
                style={{
                  position: 'absolute',
                  left: `${tile.left}px`,
                  top: `${tile.top}px`,
                  width: `${tile.sizePx}px`,
                  height: `${tile.sizePx}px`,
                  maxWidth: 'none',
                }}
              />
            );
          })}
        </div>

        {/* Crisp SVG Vector Trail, Custom GPX, TrackBack & Live GPS Overlay */}
        <svg
          width={size.width}
          height={size.height}
          className="absolute inset-0 overflow-visible pointer-events-none"
        >
          {/* Official Trail Polyline (muted slightly if viewing custom GPX overlay) */}
          {trailPolylineStr && (
            <g opacity={hasCustomGpx ? 0.35 : 1}>
              {isRealTrail ? (
                <>
                  <polyline
                    points={trailPolylineStr}
                    fill="none"
                    stroke={
                      mode === 'satellite' ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.92)'
                    }
                    strokeWidth={7.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    data-testid="slippy-official-trail"
                    points={trailPolylineStr}
                    fill="none"
                    stroke={mode === 'satellite' ? '#FACC15' : '#059669'}
                    strokeWidth={4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              ) : (
                <polyline
                  data-testid="slippy-official-trail"
                  points={trailPolylineStr}
                  fill="none"
                  stroke={mode === 'satellite' ? '#FDE047' : '#059669'}
                  strokeWidth={3.5}
                  strokeDasharray="8 6"
                  strokeLinecap="round"
                />
              )}
            </g>
          )}

          {/* Uploaded Custom GPX Track (High-Contrast Primary Overlay) */}
          {hasCustomGpx && customGpxPolylineStr && (
            <g data-testid="slippy-custom-gpx-trail">
              <polyline
                points={customGpxPolylineStr}
                fill="none"
                stroke="rgba(15, 23, 42, 0.88)"
                strokeWidth={8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={customGpxPolylineStr}
                fill="none"
                stroke="#22D3EE"
                strokeWidth={4.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Recorded GPS Breadcrumb Track */}
          {!hasCustomGpx && recordedPoints.length > 1 && recordedPolylineStr && (
            <polyline
              points={recordedPolylineStr}
              fill="none"
              stroke="#38BDF8"
              strokeWidth={4.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* TrackBack Reversed Guidance Polyline (High-Contrast Orange-Magenta) */}
          {hasTrackBack && trackBackPolylineStr && (
            <g data-testid="slippy-trackback-trail">
              <polyline
                points={trackBackPolylineStr}
                fill="none"
                stroke="rgba(15, 23, 42, 0.9)"
                strokeWidth={8.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={trackBackPolylineStr}
                fill="none"
                stroke="#F97316"
                strokeWidth={4.5}
                strokeDasharray="10 6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Live Hiker GPS Beacon */}
          {hikerScreen && (
            <g transform={`translate(${hikerScreen.x}, ${hikerScreen.y})`}>
              <circle
                cx={0}
                cy={0}
                r={18}
                fill={trailPosition.isOffTrack ? '#F43F5E' : '#0EA5E9'}
                fillOpacity={0.28}
              />
              <g transform={`rotate(${beaconRotationDeg})`}>
                <polygon
                  points="0,-16 -6,-6 6,-6"
                  fill={trailPosition.isOffTrack ? '#F43F5E' : '#38BDF8'}
                  stroke="#FFFFFF"
                  strokeWidth={1.3}
                />
              </g>
              <circle
                cx={0}
                cy={0}
                r={6.5}
                fill={trailPosition.isOffTrack ? '#F43F5E' : '#0EA5E9'}
                stroke="#FFFFFF"
                strokeWidth={2.5}
              />
            </g>
          )}
        </svg>
      </div>

      {/* Upright Viewport SVG for Label Leader Lines */}
      <svg
        width={size.width}
        height={size.height}
        className="absolute inset-0 pointer-events-none"
      >
        {placedLabels.map((lbl) => {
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
              key={`leader-${lbl.id}`}
              x1={lbl.x}
              y1={lbl.y}
              x2={anchorX}
              y2={anchorY}
              stroke={
                lbl.isCampArea
                  ? 'rgba(52, 211, 153, 0.85)'
                  : lbl.role === 'summit'
                  ? 'rgba(251, 191, 36, 0.85)'
                  : 'rgba(255, 255, 255, 0.65)'
              }
              strokeWidth={1.3}
              strokeDasharray="2.5 2"
            />
          );
        })}
      </svg>

      {/* Interactive Pos & Camp Area Markers + Readable Collision-Free Track Labels */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {clusteredMarkers.map((item) => {
          if (item.kind === 'cluster' && item.posts && item.centerCoord) {
            return (
              <button
                key={item.id}
                type="button"
                data-map-interactive="true"
                data-testid="pos-cluster-badge"
                onClick={(e) => {
                  e.stopPropagation();
                  setFollowGps(false);
                  setCenter(item.centerCoord!);
                  applyZoomDelta(1.8);
                }}
                style={{
                  position: 'absolute',
                  left: `${item.x}px`,
                  top: `${item.y}px`,
                  transform: 'translate(-50%, -50%)',
                  zIndex: 18,
                }}
                title={`Zoom ke ${item.posts.length} pos: ${item.posts.map((p) => p.post.name).join(', ')}`}
                className="pointer-events-auto inline-flex items-center justify-center px-2 h-6 rounded-full bg-slate-900/95 text-emerald-300 border border-emerald-400/70 text-[10px] font-mono font-bold shadow-md touch-manipulation cursor-pointer"
              >
                +{item.posts.length} Pos
              </button>
            );
          }

          if (!item.post) return null;
          const post = item.post;
          const idx = item.postIdx ?? 0;
          const role = getPostMapRole(post, idx);
          const isSelected = sheetPostId === post.id;
          const badgeClass =
            role === 'summit'
              ? 'bg-amber-400 text-slate-950 border-amber-100 w-7 h-7'
              : role === 'camp'
              ? 'bg-emerald-500 text-slate-950 border-emerald-100 w-7 h-7'
              : role === 'basecamp'
              ? 'bg-blue-500 text-white border-blue-100 w-7 h-7'
              : role === 'water'
              ? 'bg-slate-900/95 text-sky-300 border-sky-300 w-6 h-6'
              : 'bg-slate-900/95 text-white border-slate-300 w-6 h-6';

          return (
            <button
              key={post.id}
              type="button"
              data-map-interactive="true"
              data-testid={`pos-marker-${idx}`}
              onClick={(e) => {
                e.stopPropagation();
                const nextOpen = sheetPostId === post.id ? null : post.id;
                setSheetPostId(nextOpen);
                setSheetJunctionId(null);
                setSheetWaypointId(null);
                setSheetExpanded(Boolean(nextOpen && post.isCampRecommended));
                onSelectPost(nextOpen ? post : null);
              }}
              style={{
                position: 'absolute',
                left: `${item.x}px`,
                top: `${item.y}px`,
                transform: 'translate(-50%, -50%)',
                zIndex: isSelected ? 36 : role === 'summit' || role === 'camp' ? 26 : 16,
              }}
              title={`${post.name} (${post.elevationM} mdpl)${post.isCampRecommended ? ' · Camp Area Resmi' : ''}`}
              className={`pointer-events-auto flex items-center justify-center rounded-full border-[1.75px] font-bold shadow-md touch-manipulation cursor-pointer ${
                batterySaver ? '' : 'transition-transform hover:scale-110'
              } ${badgeClass} ${isSelected ? 'ring-2 ring-amber-300 scale-110' : ''}`}
            >
              {role === 'camp' ? (
                <Tent className="w-3.5 h-3.5" aria-hidden="true" />
              ) : role === 'basecamp' ? (
                <span className="font-mono text-[9px] leading-none tracking-tighter">BC</span>
              ) : (
                <span className="font-mono text-[10px] leading-none">
                  {role === 'summit' ? '▲' : idx}
                </span>
              )}
            </button>
          );
        })}

        {/* Collision-Free Readable Pos & Camp Area Labels Directly on the Track */}
        {placedLabels.map((lbl) => {
          const isSelected = sheetPostId === lbl.id;
          const labelStyleClass = lbl.isCampArea
            ? 'bg-emerald-950/92 text-emerald-50 border-emerald-400/90'
            : lbl.role === 'summit'
            ? 'bg-amber-950/92 text-amber-50 border-amber-400/90'
            : lbl.role === 'basecamp'
            ? 'bg-blue-950/92 text-blue-50 border-blue-400/85'
            : lbl.hasWater
            ? 'bg-slate-950/90 text-sky-100 border-sky-400/75'
            : 'bg-slate-950/88 text-slate-100 border-white/25';

          return (
            <button
              key={`lbl-${lbl.id}`}
              type="button"
              data-map-interactive="true"
              data-testid={lbl.isCampArea ? `camp-track-label-${lbl.idx}` : `pos-track-label-${lbl.idx}`}
              onClick={(e) => {
                e.stopPropagation();
                const nextOpen = sheetPostId === lbl.id ? null : lbl.id;
                setSheetPostId(nextOpen);
                setSheetExpanded(Boolean(nextOpen && lbl.isCampArea));
                onSelectPost(nextOpen ? lbl.post : null);
              }}
              style={{
                position: 'absolute',
                left: `${lbl.boxX}px`,
                top: `${lbl.boxY}px`,
                maxWidth: `${lbl.width}px`,
                height: `${lbl.height}px`,
                zIndex: isSelected ? 34 : lbl.isCampArea || lbl.role === 'summit' ? 24 : 18,
              }}
              title={`${lbl.post.name} (${lbl.elevationLabel})${lbl.post.campNote ? ` — ${lbl.post.campNote}` : ''}`}
              className={`pointer-events-auto inline-flex items-center gap-1 px-1.5 rounded-md border text-[10px] leading-none font-semibold shadow-md backdrop-blur-xs whitespace-nowrap overflow-hidden touch-manipulation cursor-pointer ${labelStyleClass} ${
                isSelected ? 'ring-2 ring-amber-300' : ''
              }`}
            >
              {lbl.isCampArea && (
                <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-emerald-400 text-slate-950 text-[8.5px] font-extrabold tracking-wide shrink-0">
                  <Tent className="w-2.5 h-2.5 shrink-0" />
                  CAMP
                </span>
              )}
              {lbl.role === 'summit' && (
                <span className="text-amber-300 text-[9px] shrink-0">▲</span>
              )}
              <span className="truncate">{lbl.label}</span>
              {(lbl.isCampArea || lbl.role === 'summit') && (
                <span
                  className={`font-mono text-[9px] tabular-nums shrink-0 ${
                    lbl.isCampArea ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {lbl.elevationLabel}
                </span>
              )}
              {lbl.hasWater && !lbl.role.match(/basecamp|summit/) && (
                <Droplets className="w-2.5 h-2.5 text-sky-300 shrink-0" aria-label="Ada sumber air" />
              )}
            </button>
          );
        })}

        {/* Curated Verified Trail Junction Hazard Markers */}
        {junctionWarnings.map((junc) => {
          const pt = toVisualScreen(junc.coordinates);
          if (pt.x < -30 || pt.x > size.width + 30 || pt.y < -30 || pt.y > size.height + 30) {
            return null;
          }
          const isSelected = sheetJunctionId === junc.id;
          return (
            <button
              key={junc.id}
              type="button"
              data-map-interactive="true"
              data-testid={`junction-marker-${junc.id}`}
              onClick={(e) => {
                e.stopPropagation();
                const next = sheetJunctionId === junc.id ? null : junc.id;
                setSheetJunctionId(next);
                setSheetPostId(null);
                setSheetWaypointId(null);
                onSelectJunction?.(next ? junc : null);
              }}
              style={{
                position: 'absolute',
                left: `${pt.x + 14}px`,
                top: `${pt.y - 14}px`,
                transform: 'translate(-50%, -50%)',
                zIndex: isSelected ? 38 : 30,
              }}
              title={`Persimpangan Rawan: ${junc.name}`}
              aria-label={`Persimpangan rawan ${junc.name}`}
              className={`pointer-events-auto w-6 h-6 rounded-md rotate-45 border-[1.75px] bg-amber-400 text-slate-950 border-slate-950 shadow-md flex items-center justify-center touch-manipulation cursor-pointer ${
                isSelected ? 'ring-2 ring-white scale-115' : ''
              }`}
            >
              <GitFork className="w-3.5 h-3.5 -rotate-45" aria-hidden="true" />
            </button>
          );
        })}

        {/* Offline Personal Waypoint Pin Markers */}
        {personalWaypoints.map((wp) => {
          const pt = toVisualScreen(wp.coordinates);
          if (pt.x < -30 || pt.x > size.width + 30 || pt.y < -30 || pt.y > size.height + 30) {
            return null;
          }
          const isSelected = sheetWaypointId === wp.id;
          const isTargeted = activeTargetWaypointId === wp.id;
          const meta = WAYPOINT_CATEGORY_META[wp.category];
          return (
            <button
              key={wp.id}
              type="button"
              data-map-interactive="true"
              data-testid={`personal-pin-marker-${wp.id}`}
              onClick={(e) => {
                e.stopPropagation();
                const next = sheetWaypointId === wp.id ? null : wp.id;
                setSheetWaypointId(next);
                setSheetPostId(null);
                setSheetJunctionId(null);
              }}
              style={{
                position: 'absolute',
                left: `${pt.x}px`,
                top: `${pt.y}px`,
                transform: 'translate(-50%, -100%)',
                backgroundColor: meta.hex,
                zIndex: isSelected || isTargeted ? 39 : 31,
              }}
              title={`Pin Pribadi: ${wp.label}`}
              aria-label={`Pin pribadi ${wp.label}`}
              className={`pointer-events-auto px-1.5 h-6 rounded-full border-2 border-white text-slate-950 shadow-lg inline-flex items-center gap-1 text-[9.5px] font-extrabold whitespace-nowrap touch-manipulation cursor-pointer ${
                isTargeted || isSelected ? 'ring-2 ring-amber-300 scale-110' : ''
              }`}
            >
              {renderWaypointCategoryIcon(wp.category, 'w-3 h-3 shrink-0')}
              <span className="max-w-[78px] truncate">{wp.label}</span>
            </button>
          );
        })}

        {/* TrackBack Start Point Marker */}
        {hasTrackBack && trackBackPath && (() => {
          const startCoord = trackBackPath[trackBackPath.length - 1];
          const pt = toVisualScreen(startCoord);
          if (pt.x < -40 || pt.x > size.width + 40 || pt.y < -30 || pt.y > size.height + 30) {
            return null;
          }
          return (
            <div
              data-testid="trackback-start-marker"
              style={{
                position: 'absolute',
                left: `${pt.x}px`,
                top: `${pt.y}px`,
                transform: 'translate(-50%, -185%)',
                zIndex: 42,
              }}
              className="px-2 py-0.5 rounded-md border border-orange-200 bg-orange-500 text-slate-950 text-[9.5px] font-extrabold shadow-md whitespace-nowrap"
            >
              Awal Jejak
            </div>
          );
        })()}

        {/* Uploaded GPX Start / End / Waypoint Markers */}
        {gpxMarkers.map((wm) => {
          const pt = toVisualScreen(wm.coord);
          if (pt.x < -50 || pt.x > size.width + 50 || pt.y < -30 || pt.y > size.height + 30) {
            return null;
          }
          const colorCls =
            wm.kind === 'start'
              ? 'bg-cyan-500 text-slate-950 border-cyan-100'
              : wm.kind === 'end'
              ? 'bg-fuchsia-500 text-white border-fuchsia-100'
              : 'bg-slate-950/90 text-cyan-200 border-cyan-400/70';
          return (
            <div
              key={wm.id}
              data-testid={wm.kind === 'start' ? 'gpx-start-marker' : wm.kind === 'end' ? 'gpx-end-marker' : undefined}
              style={{
                position: 'absolute',
                left: `${pt.x}px`,
                top: `${pt.y}px`,
                transform: 'translate(-50%, -50%)',
                zIndex: 28,
              }}
              className={`px-1.5 py-0.5 rounded-md border text-[9.5px] font-semibold shadow-md whitespace-nowrap ${colorCls}`}
            >
              {wm.label}
            </div>
          );
        })}
      </div>

      {/* Top-Left Map Mode & Trail Source HUD */}
      <div className="absolute top-2.5 left-2.5 z-20 max-w-[calc(100%-64px)] px-2.5 py-1.5 rounded-lg bg-slate-950/85 text-white backdrop-blur-sm border border-white/15 shadow-md text-[11px] pointer-events-none">
        <div className="flex items-center gap-1.5 font-semibold truncate">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              hasCustomGpx
                ? 'bg-cyan-400'
                : isRealTrail
                ? mode === 'satellite'
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
                : 'bg-slate-400'
            }`}
          />
          <span className="truncate">
            {mode === 'satellite' ? 'Satelit Esri' : 'OpenTopoMap'} ·{' '}
            {hasCustomGpx && customGpxRoute
              ? `Jalur GPX (${customGpxRoute.distanceKm} km)`
              : trailLoading
              ? 'Memuat jalur asli...'
              : isRealTrail
              ? `Jalur Asli OSM (${trailRoute?.distanceKm} km)`
              : 'Panduan Antar Pos'}
          </span>
        </div>
      </div>

      {/* Right-Side Mobile-Friendly Orientation, Zoom, Fit Trail, Labels & Quick Pin Controls */}
      <div className="absolute top-2.5 right-2.5 z-20 flex flex-col gap-1.5">
        {onToggleMapOrientation && (
          <button
            type="button"
            data-map-interactive="true"
            data-testid="online-orientation-btn"
            aria-pressed={mapOrientation === 'heading-up'}
            onClick={onToggleMapOrientation}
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
            className={`w-10 h-10 rounded-lg border shadow-md flex flex-col items-center justify-center touch-manipulation cursor-pointer ${
              mapOrientation === 'heading-up'
                ? 'bg-emerald-600 text-white border-emerald-300/80'
                : 'bg-slate-950/88 text-white border-white/20 hover:bg-slate-900'
            }`}
          >
            <Compass
              className="w-4 h-4"
              style={{
                transform: `rotate(${mapRotationDeg}deg)`,
                transition: batterySaver ? 'none' : 'transform 160ms ease-out',
              }}
            />
            <span className="text-[8px] font-mono font-bold leading-none mt-0.5">
              {mapOrientation === 'heading-up' ? 'HDG' : 'U'}
            </span>
          </button>
        )}
        <button
          type="button"
          data-map-interactive="true"
          onClick={() => applyZoomDelta(1)}
          aria-label="Perbesar peta online"
          title="Perbesar peta"
          className="w-10 h-10 rounded-lg bg-slate-950/88 hover:bg-slate-900 text-white border border-white/20 shadow-md flex items-center justify-center touch-manipulation cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <div
          data-testid="online-zoom-level"
          className="w-10 py-0.5 rounded-md bg-slate-950/82 border border-white/15 text-[10px] font-mono font-semibold text-center text-slate-100 tabular-nums"
        >
          Z{Math.round(zoom)}
        </div>
        <button
          type="button"
          data-map-interactive="true"
          onClick={() => applyZoomDelta(-1)}
          aria-label="Perkecil peta online"
          title="Perkecil peta"
          className="w-10 h-10 rounded-lg bg-slate-950/88 hover:bg-slate-900 text-white border border-white/20 shadow-md flex items-center justify-center touch-manipulation cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          data-map-interactive="true"
          onClick={() => {
            setFollowGps(false);
            fitTrail();
          }}
          aria-label="Tampilkan seluruh jalur"
          title="Tampilkan seluruh jalur"
          className="w-10 h-10 rounded-lg bg-slate-950/88 hover:bg-slate-900 text-white border border-white/20 shadow-md flex items-center justify-center touch-manipulation cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          data-map-interactive="true"
          onClick={() => setShowLabels((v) => !v)}
          aria-pressed={showLabels}
          aria-label={showLabels ? 'Sembunyikan label pos & camp' : 'Tampilkan label pos & camp'}
          title={showLabels ? 'Label Pos & Camp aktif' : 'Tampilkan label Pos & Camp'}
          className={`w-10 h-10 rounded-lg border shadow-md flex items-center justify-center touch-manipulation cursor-pointer ${
            showLabels
              ? 'bg-emerald-600 text-white border-emerald-300/70'
              : 'bg-slate-950/88 text-slate-300 border-white/20 hover:bg-slate-900'
          }`}
        >
          <Tag className="w-4 h-4" />
        </button>
        {onOpenAddWaypoint && (
          <button
            type="button"
            data-map-interactive="true"
            data-testid="online-quick-pin-btn"
            onClick={onOpenAddWaypoint}
            aria-label="Tandai titik pin pribadi di posisi sekarang"
            title="Tandai Titik Pribadi (Offline)"
            className="w-10 h-10 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 border border-amber-200 shadow-md flex items-center justify-center touch-manipulation cursor-pointer"
          >
            <MapPinPlus className="w-4 h-4" />
          </button>
        )}
        {hikerCoords && (
          <button
            type="button"
            data-map-interactive="true"
            onClick={() => setFollowGps((v) => !v)}
            aria-label="Ikuti posisi GPS di peta online"
            title={followGps ? 'Auto-ikuti GPS aktif' : 'Pusatkan ke posisi saya'}
            className={`w-10 h-10 rounded-lg border shadow-md flex items-center justify-center touch-manipulation cursor-pointer ${
              followGps
                ? 'bg-sky-500 text-white border-sky-300'
                : 'bg-slate-950/88 text-white border-white/20 hover:bg-slate-900'
            }`}
          >
            <LocateFixed className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Slim Bottom Sheet: Verified Junction Hazard Warning */}
      {activeSheetJunction && (
        <div
          data-map-interactive="true"
          data-testid="map-junction-bottom-sheet"
          className="absolute bottom-2 left-2 right-2 z-30 rounded-xl bg-slate-950/96 text-white border border-amber-400/60 backdrop-blur-md shadow-xl overflow-hidden"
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
              aria-label="Tutup detail persimpangan"
              className="p-1 rounded-md hover:bg-white/10 text-slate-300 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Slim Bottom Sheet: Personal Offline Waypoint Pin */}
      {!activeSheetJunction && activeSheetWaypoint && (() => {
        const origin = hikerCoords ?? alignedPosts[0]?.coordinates ?? mountain.center;
        const distM = Math.round(haversineDistanceKm(origin, activeSheetWaypoint.coordinates) * 1000);
        const bearing = calculateBearingDegrees(origin, activeSheetWaypoint.coordinates);
        const meta = WAYPOINT_CATEGORY_META[activeSheetWaypoint.category];
        const isTargeted = activeTargetWaypointId === activeSheetWaypoint.id;
        return (
          <div
            data-map-interactive="true"
            data-testid="map-waypoint-bottom-sheet"
            className="absolute bottom-2 left-2 right-2 z-30 rounded-xl bg-slate-950/96 text-white border border-white/20 backdrop-blur-md shadow-xl overflow-hidden"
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
                  aria-label="Tutup detail pin pribadi"
                  className="p-1 rounded-md hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Slim 1-Row Bottom Toast / Expandable Thin Bottom Sheet for Selected Pos & Camp Area */}
      {!activeSheetJunction && !activeSheetWaypoint && activeSheetPost && (
        <div
          data-map-interactive="true"
          data-testid="map-pos-bottom-sheet"
          className="absolute bottom-2 left-2 right-2 z-30 rounded-xl bg-slate-950/95 text-white border border-white/15 backdrop-blur-md shadow-xl overflow-hidden"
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
      )}

      {/* Compact Legend & Attribution Footer (hidden when bottom sheet is open so no overlap) */}
      {!hasAnyBottomSheet && (
        <>
          <div className="absolute bottom-1.5 left-2 z-20 flex items-center gap-2 px-2 py-1 rounded-md bg-slate-950/82 border border-white/15 text-[9.5px] text-slate-100 pointer-events-none">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> BC
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" /> Camp
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Puncak
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <GitFork className="w-2.5 h-2.5" /> Simpang
            </span>
            {hasTrackBack && (
              <span className="inline-flex items-center gap-1 text-orange-400 font-semibold">
                <span className="w-2 h-0.5 bg-orange-400 inline-block" /> Balik
              </span>
            )}
          </div>
          <div className="absolute bottom-1.5 right-2 z-20 px-1.5 py-0.5 rounded bg-slate-950/70 text-[9.5px] text-slate-200 pointer-events-none">
            {mode === 'satellite' ? 'Esri World Imagery · OSM' : 'OpenTopoMap · OpenStreetMap'}
          </div>
        </>
      )}
    </div>
  );
};
