import { MountainInfo, OfflinePackRecord, ResolvedTrailRoute } from '../types/hiking';

const TRAIL_CACHE_STORAGE_KEY = 'mountblanc_osm_trails_v5';
const memoryTrailCache = new Map<string, ResolvedTrailRoute>();

export function buildTrailRouteKey(mountainId: string, basecampId: string): string {
  return `${mountainId}:${basecampId}`;
}

function loadStoredTrails(): Record<string, ResolvedTrailRoute> {
  try {
    const raw = localStorage.getItem(TRAIL_CACHE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, ResolvedTrailRoute>) : {};
  } catch {
    return {};
  }
}

function saveStoredTrail(route: ResolvedTrailRoute): void {
  try {
    const current = loadStoredTrails();
    // Keep up to 40 cached routes so localStorage stays lean
    const keys = Object.keys(current);
    if (keys.length >= 40 && !current[route.routeKey]) {
      delete current[keys[0]];
    }
    current[route.routeKey] = route;
    localStorage.setItem(TRAIL_CACHE_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getCachedTrailRoute(
  routeKey: string,
  offlinePack?: OfflinePackRecord
): ResolvedTrailRoute | null {
  const mem = memoryTrailCache.get(routeKey);
  if (mem) return mem;

  if (offlinePack?.cachedTrails?.[routeKey]) {
    memoryTrailCache.set(routeKey, offlinePack.cachedTrails[routeKey]);
    return offlinePack.cachedTrails[routeKey];
  }

  const stored = loadStoredTrails()[routeKey];
  if (stored) {
    memoryTrailCache.set(routeKey, stored);
    return stored;
  }

  return null;
}

export function saveCustomTrailRoute(route: ResolvedTrailRoute): void {
  memoryTrailCache.set(route.routeKey, route);
  saveStoredTrail(route);
}

/**
 * Fetches the real mapped OpenStreetMap hiking footpath between Basecamp and Summit
 * via /api/trail-route, caching in memory and localStorage for instant offline reuse.
 */
export async function fetchOfficialTrailRoute(
  mountain: MountainInfo,
  isOfflineMode: boolean,
  offlinePack?: OfflinePackRecord
): Promise<ResolvedTrailRoute> {
  const basecampId = mountain.activeBasecamp?.id ?? mountain.basecamps[0]?.id ?? 'default';
  const routeKey = buildTrailRouteKey(mountain.id, basecampId);

  const cached = getCachedTrailRoute(routeKey, offlinePack);
  if (cached && cached.coordinates.length >= 4) {
    return cached;
  }

  const fallback: ResolvedTrailRoute = {
    routeKey,
    source: 'direct-guide',
    sourceLabel: 'Garis Panduan Antar Pos',
    distanceKm: Number((mountain.totalDistanceRoundTripKm / 2).toFixed(2)),
    trailNames: [],
    coordinates: [],
    fetchedAt: new Date().toISOString(),
  };

  if (isOfflineMode || mountain.posts.length < 2) {
    return cached ?? fallback;
  }

  const start = mountain.posts[0].coordinates;
  const end = mountain.posts[mountain.posts.length - 1].coordinates;
  const midPost =
    mountain.posts.length >= 3
      ? mountain.posts[Math.floor(mountain.posts.length / 2)].coordinates
      : null;
  const expectedOneWayKm = Number((mountain.totalDistanceRoundTripKm / 2).toFixed(2));

  try {
    const waypointsParam = mountain.posts
      .slice(0, 20)
      .map((p) => `${p.coordinates.lat.toFixed(5)},${p.coordinates.lng.toFixed(5)}`)
      .join(';');

    const params = new URLSearchParams({
      startLat: String(start.lat),
      startLng: String(start.lng),
      endLat: String(end.lat),
      endLng: String(end.lng),
      expectedKm: String(expectedOneWayKm),
      waypoints: waypointsParam,
    });
    if (midPost) {
      params.set('midLat', String(midPost.lat));
      params.set('midLng', String(midPost.lng));
    }

    const res = await fetch(`/api/trail-route?${params.toString()}`, {
      signal: AbortSignal.timeout(8500),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.coordinates) && data.coordinates.length >= 4) {
        const resolved: ResolvedTrailRoute = {
          routeKey,
          source: data.source === 'osm-foot' ? 'osm-foot' : 'direct-guide',
          sourceLabel: data.sourceLabel || 'Jalur Asli OpenStreetMap',
          distanceKm: Number(data.distanceKm || expectedOneWayKm),
          trailNames: Array.isArray(data.trailNames) ? data.trailNames : [],
          coordinates: data.coordinates,
          fetchedAt: data.fetchedAt || new Date().toISOString(),
        };
        memoryTrailCache.set(routeKey, resolved);
        saveStoredTrail(resolved);
        return resolved;
      }
    }
  } catch {
    // Fall back honestly without synthetic zig-zags
  }

  return cached ?? fallback;
}
