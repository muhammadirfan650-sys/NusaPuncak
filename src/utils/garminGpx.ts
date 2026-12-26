import {
  BasecampRoute,
  GpxWaypoint,
  HikingPost,
  MountainInfo,
  SavedTrackSession,
  TrackPoint,
} from '../types/hiking';
import { alignPostsToTrail, buildRealisticTrailPath, haversineDistanceKm } from './hikingMath';

export interface ParsedGpxTrack {
  name: string;
  startedAt: string;
  durationSec: number;
  distanceKm: number;
  elevationGainM: number;
  maxElevationM: number;
  avgHeartRateBpm?: number;
  points: TrackPoint[];
  waypoints: GpxWaypoint[];
}

export interface HikingHistoryStats {
  totalHikes: number;
  uniqueMountainsCount: number;
  summitReachedCount: number;
  totalDistanceKm: number;
  totalElevationGainM: number;
  highestElevationM: number;
  highestMountainName: string | null;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a Garmin Connect / Forerunner 165 compatible GPX 1.1 Course file
 * containing both <wpt> waypoints for every hiking post and interpolated <trkpt> route points.
 */
export function generateOfficialRouteGpx(
  mountain: MountainInfo,
  realTrailCoords?: Array<{ lat: number; lng: number }> | null
): string {
  const courseName = `${mountain.name} - ${mountain.mainRoute}`;
  const safeName = escapeXml(courseName);
  const nowIso = new Date().toISOString();

  const syncedPosts = alignPostsToTrail(mountain.posts, realTrailCoords);

  const waypoints = syncedPosts
    .map((post: HikingPost, idx: number) => {
      const sym = post.isSummit
        ? 'Summit'
        : idx === 0
        ? 'Trail Head'
        : post.isCampRecommended
        ? 'Campground'
        : 'Waypoint';
      const desc = [
        `Elevasi ${post.elevationM} mdpl`,
        `Jarak ${post.cumulativeKm} km`,
        post.facilities.length > 0 ? `Fasilitas: ${post.facilities.join(', ')}` : null,
        post.terrainNote,
      ]
        .filter(Boolean)
        .join(' | ');

      return `  <wpt lat="${post.coordinates.lat.toFixed(6)}" lon="${post.coordinates.lng.toFixed(6)}">
    <ele>${Math.round(post.elevationM)}</ele>
    <name>${escapeXml(post.name)}</name>
    <desc>${escapeXml(desc)}</desc>
    <sym>${sym}</sym>
  </wpt>`;
    })
    .join('\n');

  // Export real OSM/GPX footpath coordinates when available, or clean Pos-to-Pos route
  const trackPoints = buildRealisticTrailPath(syncedPosts, realTrailCoords).map((pt) => ({
    lat: pt.lat,
    lng: pt.lng,
    ele: pt.elevationM,
  }));

  const trkpts = trackPoints
    .map(
      (pt) =>
        `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}"><ele>${Math.round(
          pt.ele
        )}</ele></trkpt>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MountBlanc - Garmin GPX Course" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${safeName}</name>
    <desc>${escapeXml(`Jalur resmi pendakian ${mountain.name} (${mountain.elevationM} mdpl) via ${mountain.mainRoute}`)}</desc>
    <time>${nowIso}</time>
  </metadata>
${waypoints}
  <trk>
    <name>${safeName}</name>
    <type>hiking</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

/**
 * Parses a Garmin / standard GPX 1.1 XML file into track points, distance, elevation gain, duration, and optional average heart rate.
 * Uses pure regex/string parsing so it works identically in browsers and Node.js unit tests without DOMParser dependency.
 */
const MAX_GPX_CHARS = 10 * 1024 * 1024;
const MAX_GPX_POINTS = 25000;

export function parseGpxXml(xmlText: string): ParsedGpxTrack {
  if (xmlText.length > MAX_GPX_CHARS) {
    throw new Error('Ukuran file GPX terlalu besar (maksimal 10 MB).');
  }

  const trimmed = xmlText.trim();
  if (!trimmed || !/<gpx[\s>]/i.test(trimmed)) {
    throw new Error('File bukan format GPX yang valid.');
  }

  const trkNameMatch =
    trimmed.match(/<trk>[\s\S]*?<name>([\s\S]*?)<\/name>/i) ||
    trimmed.match(/<metadata>[\s\S]*?<name>([\s\S]*?)<\/name>/i) ||
    trimmed.match(/<name>([\s\S]*?)<\/name>/i);
  const rawName = trkNameMatch ? trkNameMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : 'Rekaman GPX Garmin';

  // Extract <trkpt ...>...</trkpt>, self-closing <trkpt .../>, or fallback to <rtept>
  const pointRegex = /<(trkpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;
  const points: TrackPoint[] = [];
  const hrValues: number[] = [];

  let match: RegExpExecArray | null;
  let fallbackTime = Date.now();

  while ((match = pointRegex.exec(trimmed)) !== null && points.length < MAX_GPX_POINTS) {
    const attrs = match[2] || '';
    const inner = match[3] || '';

    const latMatch = attrs.match(/\blat\s*=\s*["']([^"']+)["']/i);
    const lonMatch = attrs.match(/\blon\s*=\s*["']([^"']+)["']/i);
    if (!latMatch || !lonMatch) continue;

    const lat = Number(latMatch[1]);
    const lng = Number(lonMatch[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      continue;
    }

    const eleMatch = inner.match(/<ele>([^<]+)<\/ele>/i);
    const ele = eleMatch && Number.isFinite(Number(eleMatch[1])) ? Number(eleMatch[1]) : 0;

    const timeMatch = inner.match(/<time>([^<]+)<\/time>/i);
    const parsedTs = timeMatch ? Date.parse(timeMatch[1].trim()) : NaN;
    const timestamp = Number.isFinite(parsedTs) ? parsedTs : fallbackTime;
    fallbackTime = timestamp + 10000;

    const hrMatch = inner.match(/<(?:[\w-]+:)?hr>(\d+(?:\.\d+)?)<\/(?:[\w-]+:)?hr>/i);
    if (hrMatch) {
      const bpm = Number(hrMatch[1]);
      if (Number.isFinite(bpm) && bpm >= 30 && bpm <= 240) {
        hrValues.push(bpm);
      }
    }

    points.push({
      lat,
      lng,
      elevationM: Math.round(ele),
      timestamp,
    });
  }

  if (points.length < 2) {
    throw new Error('File GPX tidak memiliki cukup titik koordinat jalur (minimal 2 titik).');
  }

  let distanceKm = 0;
  let elevationGainM = 0;
  let maxElevationM = points[0].elevationM;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    distanceKm += haversineDistanceKm(prev, curr);
    const diffEle = curr.elevationM - prev.elevationM;
    if (diffEle > 0) {
      elevationGainM += diffEle;
    }
    if (curr.elevationM > maxElevationM) {
      maxElevationM = curr.elevationM;
    }
  }

  const firstTs = points[0].timestamp;
  const lastTs = points[points.length - 1].timestamp;
  const durationSec = Math.max(0, Math.round((lastTs - firstTs) / 1000));
  const avgHeartRateBpm =
    hrValues.length > 0
      ? Math.round(hrValues.reduce((sum, v) => sum + v, 0) / hrValues.length)
      : undefined;

  // Parse optional <wpt> waypoints embedded in the GPX file
  const wptRegex = /<wpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/wpt>)/gi;
  const waypoints: GpxWaypoint[] = [];
  let wptMatch: RegExpExecArray | null;
  while ((wptMatch = wptRegex.exec(trimmed)) !== null && waypoints.length < 100) {
    const attrs = wptMatch[1] || '';
    const inner = wptMatch[2] || '';
    const latM = attrs.match(/\blat\s*=\s*["']([^"']+)["']/i);
    const lonM = attrs.match(/\blon\s*=\s*["']([^"']+)["']/i);
    if (!latM || !lonM) continue;
    const lat = Number(latM[1]);
    const lng = Number(lonM[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      continue;
    }
    const nameM = inner.match(/<name>([\s\S]*?)<\/name>/i);
    const eleM = inner.match(/<ele>([^<]+)<\/ele>/i);
    waypoints.push({
      name: nameM ? nameM[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : `Titik ${waypoints.length + 1}`,
      lat,
      lng,
      elevationM: eleM && Number.isFinite(Number(eleM[1])) ? Math.round(Number(eleM[1])) : 0,
    });
  }

  return {
    name: rawName || 'Rekaman GPX Garmin',
    startedAt: new Date(firstTs).toISOString(),
    durationSec,
    distanceKm: Number(distanceKm.toFixed(2)),
    elevationGainM: Math.round(elevationGainM),
    maxElevationM: Math.round(maxElevationM),
    avgHeartRateBpm,
    points,
    waypoints,
  };
}

/**
 * Matches an imported GPX track's starting coordinates to the closest mountain in the catalog (within 25 km).
 */
export function matchMountainByCoordinates(
  coord: { lat: number; lng: number },
  mountains: MountainInfo[]
): MountainInfo | null {
  let closest: MountainInfo | null = null;
  let minKm = 25;
  for (const m of mountains) {
    const d = haversineDistanceKm(coord, m.center);
    if (d < minKm) {
      minKm = d;
      closest = m;
    }
  }
  return closest;
}

/**
 * Matches an uploaded GPX track to the closest mountain AND exact basecamp route
 * by comparing both the GPX start and midpoint/peak against every basecamp's trailhead.
 */
export function matchMountainAndBasecampByGpx(
  points: TrackPoint[],
  mountains: MountainInfo[]
): { mountain: MountainInfo; basecamp: BasecampRoute; distanceKm: number } | null {
  if (points.length === 0) return null;
  const start = points[0];
  const end = points[points.length - 1];
  const mid = points[Math.floor(points.length / 2)];

  let best: { mountain: MountainInfo; basecamp: BasecampRoute; distanceKm: number } | null = null;
  let bestScore = 12; // max 12 km tolerance from known trailhead

  for (const m of mountains) {
    for (const bc of m.basecamps) {
      const bcStart = bc.posts[0]?.coordinates ?? bc.center;
      const bcEnd = bc.posts[bc.posts.length - 1]?.coordinates ?? bc.center;
      const dStart = Math.min(haversineDistanceKm(start, bcStart), haversineDistanceKm(end, bcStart));
      const dMid = haversineDistanceKm(mid, bc.center);
      const dSummit = Math.min(haversineDistanceKm(mid, bcEnd), haversineDistanceKm(end, bcEnd));
      const score = dStart * 0.65 + Math.min(dMid, dSummit) * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = { mountain: m, basecamp: bc, distanceKm: Number(dStart.toFixed(2)) };
      }
    }
  }

  return best;
}

/**
 * Aggregates lifetime hiker statistics from saved hiking history sessions.
 */
export function calculateHistoryStats(sessions: SavedTrackSession[]): HikingHistoryStats {
  if (sessions.length === 0) {
    return {
      totalHikes: 0,
      uniqueMountainsCount: 0,
      summitReachedCount: 0,
      totalDistanceKm: 0,
      totalElevationGainM: 0,
      highestElevationM: 0,
      highestMountainName: null,
    };
  }

  const uniqueIds = new Set<string>();
  let summitReachedCount = 0;
  let totalDistanceKm = 0;
  let totalElevationGainM = 0;
  let highestElevationM = 0;
  let highestMountainName: string | null = null;

  for (const s of sessions) {
    if (s.mountainId && s.mountainId !== 'custom-gpx') {
      uniqueIds.add(s.mountainId);
    }
    if (s.summitReached !== false) {
      summitReachedCount++;
    }
    totalDistanceKm += s.distanceKm;
    totalElevationGainM += s.elevationGainM;
    if (s.maxElevationM > highestElevationM) {
      highestElevationM = s.maxElevationM;
      highestMountainName = s.mountainName;
    }
  }

  return {
    totalHikes: sessions.length,
    uniqueMountainsCount: uniqueIds.size,
    summitReachedCount,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    totalElevationGainM: Math.round(totalElevationGainM),
    highestElevationM: Math.round(highestElevationM),
    highestMountainName,
  };
}
