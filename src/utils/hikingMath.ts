import {
  ClimbDirection,
  Coordinates,
  EmergencyCondition,
  HikingPost,
  LogisticsItem,
  MountainInfo,
  TrackPoint,
} from '../types/hiking';

const EARTH_RADIUS_KM = 6371;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in kilometers between two WGS84 coordinates.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Calculates total ascent (elevation gain) and descent across a sequence of posts.
 */
export function calculateElevationProfileStats(posts: HikingPost[]): {
  totalAscentM: number;
  totalDescentM: number;
  minElevationM: number;
  maxElevationM: number;
  totalEstimatedMinutes: number;
} {
  if (posts.length === 0) {
    return {
      totalAscentM: 0,
      totalDescentM: 0,
      minElevationM: 0,
      maxElevationM: 0,
      totalEstimatedMinutes: 0,
    };
  }

  let totalAscentM = 0;
  let totalDescentM = 0;
  let minElevationM = posts[0].elevationM;
  let maxElevationM = posts[0].elevationM;
  let totalEstimatedMinutes = 0;

  for (let i = 0; i < posts.length; i++) {
    const elev = posts[i].elevationM;
    if (elev < minElevationM) minElevationM = elev;
    if (elev > maxElevationM) maxElevationM = elev;
    totalEstimatedMinutes += posts[i].estimatedMinutesFromPrev;

    if (i > 0) {
      const diff = elev - posts[i - 1].elevationM;
      if (diff > 0) totalAscentM += diff;
      else totalDescentM += Math.abs(diff);
    }
  }

  return {
    totalAscentM,
    totalDescentM,
    minElevationM,
    maxElevationM,
    totalEstimatedMinutes,
  };
}

export interface TrailPositionStatus {
  nearestPost: HikingPost;
  distanceToNearestKm: number;
  nextPost: HikingPost | null;
  distanceToNextKm: number | null;
  isOffTrack: boolean;
  deviationMeters: number;
  nearestTrailPoint: Coordinates;
  bearingToTrailDeg: number;
  compassToTrail: string;
  bearingToNextPostDeg: number | null;
  compassToNextPost: string | null;
  trailProgressPercent: number;
}

/**
 * Computes initial compass bearing in degrees [0, 360) clockwise from true North.
 */
export function calculateBearingDegrees(from: Coordinates, to: Coordinates): number {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const dLng = toRadians(to.lng - from.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const raw = (Math.atan2(y, x) * 180) / Math.PI;
  return Math.round((raw + 360) % 360);
}

/**
 * Converts a compass bearing in degrees [0, 360) into an Indonesian 8-wind direction label.
 */
export function bearingToCompassLabel(deg: number): string {
  const labels = [
    'Utara',
    'Timur Laut',
    'Timur',
    'Tenggara',
    'Selatan',
    'Barat Daya',
    'Barat',
    'Barat Laut',
  ];
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return labels[idx];
}

export interface TrailVertex {
  lat: number;
  lng: number;
  elevationM: number;
  cumulativeKm: number;
  segmentIndex: number;
  segmentRatio: number;
}

/**
 * Aligns intermediate approximate Pos coordinates onto a real mapped OSM/GPX hiking footpath
 * so waypoint pins sit accurately on the real mountain trail rather than floating in adjacent valleys.
 * Basecamp (index 0) and Summit (last index) stay anchored to their real coordinates (or start/end of trail if close).
 */
export function alignPostsToTrail(
  posts: HikingPost[],
  realTrailCoords?: Coordinates[] | null
): HikingPost[] {
  if (!realTrailCoords || realTrailCoords.length < 2 || posts.length < 2) {
    return posts;
  }

  // Compute cumulative distance along realTrailCoords
  const cumKm: number[] = [0];
  for (let i = 1; i < realTrailCoords.length; i++) {
    cumKm.push(cumKm[i - 1] + haversineDistanceKm(realTrailCoords[i - 1], realTrailCoords[i]));
  }
  const totalRealKm = cumKm[cumKm.length - 1];
  if (totalRealKm < 0.1) return posts;

  const totalCatalogKm = Math.max(0.1, posts[posts.length - 1].cumulativeKm);

  const sampleAtDistKm = (targetKm: number): Coordinates => {
    const clamped = Math.max(0, Math.min(totalRealKm, targetKm));
    for (let i = 0; i < cumKm.length - 1; i++) {
      if (clamped >= cumKm[i] && clamped <= cumKm[i + 1]) {
        const span = cumKm[i + 1] - cumKm[i] || 1;
        const ratio = (clamped - cumKm[i]) / span;
        return {
          lat: Number(
            (realTrailCoords[i].lat + (realTrailCoords[i + 1].lat - realTrailCoords[i].lat) * ratio).toFixed(6)
          ),
          lng: Number(
            (realTrailCoords[i].lng + (realTrailCoords[i + 1].lng - realTrailCoords[i].lng) * ratio).toFixed(6)
          ),
        };
      }
    }
    return { ...realTrailCoords[realTrailCoords.length - 1] };
  };

  let lastMatchedKm = 0;

  return posts.map((post, idx) => {
    if (idx === 0) {
      const startDist = haversineDistanceKm(post.coordinates, realTrailCoords[0]);
      if (startDist <= 0.2) {
        return { ...post, coordinates: { ...realTrailCoords[0] } };
      }
      return post;
    }

    if (idx === posts.length - 1) {
      const endCoord = realTrailCoords[realTrailCoords.length - 1];
      const endDist = haversineDistanceKm(post.coordinates, endCoord);
      if (endDist <= 0.25) {
        return { ...post, coordinates: { ...endCoord } };
      }
      return post;
    }

    // Check if the post's existing coordinate is already close to the real OSM footpath
    let bestDistKm = Infinity;
    let bestIdx = 0;
    for (let i = 0; i < realTrailCoords.length; i++) {
      if (cumKm[i] < lastMatchedKm) continue;
      const d = haversineDistanceKm(post.coordinates, realTrailCoords[i]);
      if (d < bestDistKm) {
        bestDistKm = d;
        bestIdx = i;
      }
    }

    if (bestDistKm <= 0.18 && cumKm[bestIdx] > lastMatchedKm && cumKm[bestIdx] < totalRealKm) {
      lastMatchedKm = cumKm[bestIdx];
      return {
        ...post,
        coordinates: {
          lat: Number(realTrailCoords[bestIdx].lat.toFixed(6)),
          lng: Number(realTrailCoords[bestIdx].lng.toFixed(6)),
        },
      };
    }

    // Otherwise place proportionally along the real trail by cumulative distance ratio
    const frac = Math.max(0.05, Math.min(0.96, post.cumulativeKm / totalCatalogKm));
    const targetKm = Math.max(lastMatchedKm + 0.05, frac * totalRealKm);
    lastMatchedKm = Math.min(totalRealKm - 0.05, targetKm);
    return {
      ...post,
      coordinates: sampleAtDistKm(lastMatchedKm),
    };
  });
}

/**
 * Builds the official trail polyline vertices.
 * - When real mapped OSM/GPX trail coordinates are provided, follows the real footpath strictly
 *   without inventing fake zig-zags, computing cumulative distance and smoothly interpolated elevation.
 * - When real trail coordinates are unavailable (e.g. offline before download or unmapped route),
 *   returns an honest straight Pos-to-Pos guide line (never synthetic off-trail zig-zags).
 */
export function buildRealisticTrailPath(
  posts: HikingPost[],
  realTrailCoords?: Coordinates[] | null
): TrailVertex[] {
  if (posts.length === 0) return [];
  if (posts.length === 1) {
    return [
      {
        lat: posts[0].coordinates.lat,
        lng: posts[0].coordinates.lng,
        elevationM: posts[0].elevationM,
        cumulativeKm: posts[0].cumulativeKm,
        segmentIndex: 0,
        segmentRatio: 0,
      },
    ];
  }

  // 1. Real OpenStreetMap or user GPX footpath coordinates
  if (realTrailCoords && realTrailCoords.length >= 2) {
    const cumRealKm: number[] = [0];
    for (let i = 1; i < realTrailCoords.length; i++) {
      cumRealKm.push(
        cumRealKm[i - 1] + haversineDistanceKm(realTrailCoords[i - 1], realTrailCoords[i])
      );
    }
    const totalRealKm = Math.max(0.01, cumRealKm[cumRealKm.length - 1]);
    const totalCatalogKm = Math.max(0.01, posts[posts.length - 1].cumulativeKm);

    return realTrailCoords.map((pt, idx) => {
      const ratioOverall = cumRealKm[idx] / totalRealKm;
      const catalogKm = ratioOverall * totalCatalogKm;

      // Determine matching Pos segment for smooth elevation & progress tracking
      let segIdx = posts.length - 2;
      let segRatio = 1;
      for (let s = 0; s < posts.length - 1; s++) {
        if (catalogKm >= posts[s].cumulativeKm && catalogKm <= posts[s + 1].cumulativeKm) {
          segIdx = s;
          const segSpan = posts[s + 1].cumulativeKm - posts[s].cumulativeKm || 1;
          segRatio = Math.max(0, Math.min(1, (catalogKm - posts[s].cumulativeKm) / segSpan));
          break;
        }
      }

      const pA = posts[segIdx];
      const pB = posts[Math.min(posts.length - 1, segIdx + 1)];
      const elev = Math.round(pA.elevationM + (pB.elevationM - pA.elevationM) * segRatio);

      return {
        lat: Number(pt.lat.toFixed(6)),
        lng: Number(pt.lng.toFixed(6)),
        elevationM: elev,
        cumulativeKm: Number(cumRealKm[idx].toFixed(3)),
        segmentIndex: segIdx,
        segmentRatio: segRatio,
      };
    });
  }

  // 2. Honest Pos-to-Pos direct guide line (zero synthetic zig-zags)
  const vertices: TrailVertex[] = [];
  for (let i = 0; i < posts.length - 1; i++) {
    const pA = posts[i];
    const pB = posts[i + 1];
    const segDistKm = Math.max(0.05, haversineDistanceKm(pA.coordinates, pB.coordinates));
    const steps = Math.max(2, Math.min(8, Math.ceil(segDistKm * 3)));
    const startStep = i === 0 ? 0 : 1;

    for (let s = startStep; s <= steps; s++) {
      const t = s / steps;
      vertices.push({
        lat: Number((pA.coordinates.lat + (pB.coordinates.lat - pA.coordinates.lat) * t).toFixed(6)),
        lng: Number((pA.coordinates.lng + (pB.coordinates.lng - pA.coordinates.lng) * t).toFixed(6)),
        elevationM: Math.round(pA.elevationM + (pB.elevationM - pA.elevationM) * t),
        cumulativeKm: Number(
          (pA.cumulativeKm + (pB.cumulativeKm - pA.cumulativeKm) * t).toFixed(3)
        ),
        segmentIndex: i,
        segmentRatio: t,
      });
    }
  }

  return vertices;
}

/**
 * Finds the nearest hiking post, projected point on the active trail polyline (real OSM/GPX or Pos guide),
 * off-track deviation in meters, compass bearing back to trail / to next post, and progress %.
 */
export function evaluateTrailPosition(
  current: Coordinates,
  posts: HikingPost[],
  offTrackThresholdKm = 0.06,
  realTrailCoords?: Coordinates[] | null,
  direction: ClimbDirection = 'naik'
): TrailPositionStatus {
  const effectivePosts = alignPostsToTrail(posts, realTrailCoords);
  let nearestPost = effectivePosts[0];
  let nearestIndex = 0;
  let minDist = haversineDistanceKm(current, effectivePosts[0].coordinates);

  for (let i = 1; i < effectivePosts.length; i++) {
    const d = haversineDistanceKm(current, effectivePosts[i].coordinates);
    if (d < minDist) {
      minDist = d;
      nearestPost = effectivePosts[i];
      nearestIndex = i;
    }
  }

  const trailPath = buildRealisticTrailPath(effectivePosts, realTrailCoords);
  const totalPathKm = Math.max(
    0.01,
    trailPath[trailPath.length - 1]?.cumulativeKm ||
      effectivePosts[effectivePosts.length - 1]?.cumulativeKm ||
      1
  );

  let minSegmentDist = minDist;
  let nearestTrailPoint: Coordinates = { ...nearestPost.coordinates };
  let projectedKm =
    (nearestPost.cumulativeKm /
      Math.max(0.01, effectivePosts[effectivePosts.length - 1]?.cumulativeKm || 1)) *
    totalPathKm;
  let bestSegmentIndex = Math.min(nearestIndex, Math.max(0, effectivePosts.length - 2));

  for (let i = 0; i < trailPath.length - 1; i++) {
    const vA = trailPath[i];
    const vB = trailPath[i + 1];
    const seg = projectPointToSegment(current, vA, vB);
    if (seg.distanceKm < minSegmentDist) {
      minSegmentDist = seg.distanceKm;
      nearestTrailPoint = seg.projected;
      bestSegmentIndex = vB.segmentIndex;
      projectedKm = vA.cumulativeKm + seg.t * (vB.cumulativeKm - vA.cumulativeKm);
    }
  }

  // If the hiker is right at a Pos (<= 15m), preserve the exact Pos segment progression
  if (minDist <= 0.015) {
    minSegmentDist = minDist;
    nearestTrailPoint = { ...nearestPost.coordinates };
    projectedKm =
      (nearestPost.cumulativeKm /
        Math.max(0.01, effectivePosts[effectivePosts.length - 1]?.cumulativeKm || 1)) *
      totalPathKm;
    bestSegmentIndex = Math.min(nearestIndex, Math.max(0, effectivePosts.length - 2));
  }

  let nextPost: HikingPost | null = null;
  if (effectivePosts.length > 1) {
    if (direction === 'turun') {
      // Descending back to Basecamp (index 0)
      if (nearestIndex === 0 && minDist <= 0.03) {
        nextPost = null;
      } else if (minDist <= 0.02 && nearestIndex > 0) {
        nextPost = effectivePosts[nearestIndex - 1];
      } else {
        // Heading downward from bestSegmentIndex (which lies between bestSegmentIndex and bestSegmentIndex + 1)
        nextPost = effectivePosts[Math.max(0, bestSegmentIndex)];
      }
    } else {
      // Ascending toward Summit (last index)
      nextPost =
        nearestIndex === effectivePosts.length - 1 && minDist <= 0.03
          ? null
          : bestSegmentIndex + 1 < effectivePosts.length
          ? effectivePosts[bestSegmentIndex + 1]
          : null;
    }
  }

  const distanceToNextKm = nextPost ? haversineDistanceKm(current, nextPost.coordinates) : null;
  const bearingToTrailDeg = calculateBearingDegrees(current, nearestTrailPoint);
  const bearingToNextPostDeg = nextPost
    ? calculateBearingDegrees(current, nextPost.coordinates)
    : null;

  const rawAscentPercent = Math.max(
    0,
    Math.min(100, Math.round((projectedKm / totalPathKm) * 100))
  );
  const trailProgressPercent =
    direction === 'turun' ? Math.max(0, Math.min(100, 100 - rawAscentPercent)) : rawAscentPercent;

  return {
    nearestPost,
    distanceToNearestKm: minDist,
    nextPost,
    distanceToNextKm,
    isOffTrack: minSegmentDist > offTrackThresholdKm,
    deviationMeters: Math.round(minSegmentDist * 1000),
    nearestTrailPoint,
    bearingToTrailDeg,
    compassToTrail: bearingToCompassLabel(bearingToTrailDeg),
    bearingToNextPostDeg,
    compassToNextPost:
      bearingToNextPostDeg !== null ? bearingToCompassLabel(bearingToNextPostDeg) : null,
    trailProgressPercent,
  };
}

function projectPointToSegment(
  p: Coordinates,
  a: Coordinates,
  b: Coordinates
): { projected: Coordinates; distanceKm: number; t: number } {
  const dx = b.lng - a.lng;
  const dy = b.lat - a.lat;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return { projected: { ...a }, distanceKm: haversineDistanceKm(p, a), t: 0 };
  }

  const t = Math.max(0, Math.min(1, ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / lenSq));
  const projected: Coordinates = {
    lat: a.lat + t * dy,
    lng: a.lng + t * dx,
  };
  return {
    projected,
    distanceKm: haversineDistanceKm(p, projected),
    t,
  };
}

/**
 * Interpolates a simulated hiker coordinate and elevation along the active trail path for progress in [0, 1].
 */
export function interpolateTrailProgress(
  posts: HikingPost[],
  progress: number,
  realTrailCoords?: Coordinates[] | null
): { coordinates: Coordinates; elevationM: number; cumulativeKm: number } {
  if (posts.length === 0) {
    return { coordinates: { lat: 0, lng: 0 }, elevationM: 0, cumulativeKm: 0 };
  }
  const effectivePosts = alignPostsToTrail(posts, realTrailCoords);
  const clamped = Math.max(0, Math.min(1, progress));
  const trailPath = buildRealisticTrailPath(effectivePosts, realTrailCoords);
  const totalKm = Math.max(
    0.01,
    trailPath[trailPath.length - 1]?.cumulativeKm ||
      effectivePosts[effectivePosts.length - 1].cumulativeKm ||
      1
  );

  if (effectivePosts.length === 1 || clamped === 0) {
    const first = trailPath[0] || {
      lat: effectivePosts[0].coordinates.lat,
      lng: effectivePosts[0].coordinates.lng,
      elevationM: effectivePosts[0].elevationM,
      cumulativeKm: 0,
    };
    return {
      coordinates: { lat: first.lat, lng: first.lng },
      elevationM: first.elevationM,
      cumulativeKm: Number(first.cumulativeKm.toFixed(2)),
    };
  }
  if (clamped === 1) {
    const last = trailPath[trailPath.length - 1];
    return {
      coordinates: { lat: last.lat, lng: last.lng },
      elevationM: last.elevationM,
      cumulativeKm: Number(last.cumulativeKm.toFixed(2)),
    };
  }

  const targetKm = clamped * totalKm;

  for (let i = 0; i < trailPath.length - 1; i++) {
    const vA = trailPath[i];
    const vB = trailPath[i + 1];
    if (targetKm >= vA.cumulativeKm && targetKm <= vB.cumulativeKm) {
      const segSpan = vB.cumulativeKm - vA.cumulativeKm || 1;
      const ratio = (targetKm - vA.cumulativeKm) / segSpan;
      return {
        coordinates: {
          lat: vA.lat + (vB.lat - vA.lat) * ratio,
          lng: vA.lng + (vB.lng - vA.lng) * ratio,
        },
        elevationM: Math.round(vA.elevationM + (vB.elevationM - vA.elevationM) * ratio),
        cumulativeKm: Number(targetKm.toFixed(2)),
      };
    }
  }

  const last = trailPath[trailPath.length - 1];
  return {
    coordinates: { lat: last.lat, lng: last.lng },
    elevationM: last.elevationM,
    cumulativeKm: Number(last.cumulativeKm.toFixed(2)),
  };
}

/**
 * Adjusts temperature for summit elevation using standard environmental lapse rate (-0.65 C per 100m).
 */
export function estimateSummitTemperatureC(
  baseTempC: number,
  baseElevationM: number,
  summitElevationM: number
): number {
  const deltaM = Math.max(0, summitElevationM - baseElevationM);
  const adjusted = baseTempC - (deltaM / 100) * 0.65;
  return Number(adjusted.toFixed(1));
}

/**
 * Computes apparent wind-chill feels-like temperature and mountain hypothermia risk level.
 */
export function assessHypothermiaRisk(
  tempC: number,
  windKmh: number,
  precipChancePercent: number
): {
  feelsLikeC: number;
  risk: 'Rendah' | 'Sedang' | 'Tinggi' | 'Ekstrem';
} {
  let feelsLikeC = tempC;
  if (tempC <= 12 && windKmh >= 4.8) {
    feelsLikeC =
      13.12 +
      0.6215 * tempC -
      11.37 * Math.pow(windKmh, 0.16) +
      0.3965 * tempC * Math.pow(windKmh, 0.16);
  }
  const wetPenalty = precipChancePercent >= 60 ? 2.5 : precipChancePercent >= 35 ? 1.0 : 0;
  const effectiveC = feelsLikeC - wetPenalty;
  const roundedFeels = Number(feelsLikeC.toFixed(1));

  if (effectiveC <= 0) return { feelsLikeC: roundedFeels, risk: 'Ekstrem' };
  if (effectiveC <= 5) return { feelsLikeC: roundedFeels, risk: 'Tinggi' };
  if (effectiveC <= 10) return { feelsLikeC: roundedFeels, risk: 'Sedang' };
  return { feelsLikeC: roundedFeels, risk: 'Rendah' };
}

/**
 * Aggregates logistics weights and calculates recommended daily water and calories.
 */
export function calculateLogisticsSummary(
  items: LogisticsItem[],
  hikersCount: number,
  durationDays: number,
  elevationM: number
): {
  totalWeightKg: number;
  packedWeightKg: number;
  personalWeightKg: number;
  teamWeightPerHikerKg: number;
  packedCount: number;
  totalCount: number;
  essentialRemaining: number;
  recommendedWaterLitersTotal: number;
  recommendedCaloriesPerHikerPerDay: number;
  loadStatus: 'Ringan' | 'Ideal' | 'Berat';
} {
  const safeHikers = Math.max(1, hikersCount);
  const safeDays = Math.max(1, durationDays);

  let totalGrams = 0;
  let packedGrams = 0;
  let personalGrams = 0;
  let teamGrams = 0;
  let packedCount = 0;
  let essentialRemaining = 0;

  for (const item of items) {
    const itemTotalGrams = item.weightGrams * item.quantity;
    totalGrams += itemTotalGrams;
    if (item.packed) {
      packedGrams += itemTotalGrams;
      packedCount++;
    } else if (item.essential) {
      essentialRemaining++;
    }
    if (item.scope === 'Pribadi') {
      personalGrams += itemTotalGrams;
    } else {
      teamGrams += itemTotalGrams;
    }
  }

  const totalWeightKg = Number((totalGrams / 1000).toFixed(2));
  const packedWeightKg = Number((packedGrams / 1000).toFixed(2));
  const personalWeightKg = Number((personalGrams / 1000).toFixed(2));
  const teamWeightPerHikerKg = Number((teamGrams / safeHikers / 1000).toFixed(2));
  const perHikerCarryKg = personalWeightKg + teamWeightPerHikerKg;

  const waterPerHikerPerDayL = elevationM >= 3200 ? 3.5 : 3.0;
  const recommendedWaterLitersTotal = Number(
    (waterPerHikerPerDayL * safeHikers * safeDays).toFixed(1)
  );
  const recommendedCaloriesPerHikerPerDay = elevationM >= 3200 ? 3400 : 2900;

  let loadStatus: 'Ringan' | 'Ideal' | 'Berat' = 'Ideal';
  if (perHikerCarryKg < 8) loadStatus = 'Ringan';
  else if (perHikerCarryKg > 15) loadStatus = 'Berat';

  return {
    totalWeightKg,
    packedWeightKg,
    personalWeightKg,
    teamWeightPerHikerKg,
    packedCount,
    totalCount: items.length,
    essentialRemaining,
    recommendedWaterLitersTotal,
    recommendedCaloriesPerHikerPerDay,
    loadStatus,
  };
}

/**
 * Formats decimal degrees into DMS string suitable for Indonesian SAR radio/SMS reports.
 */
export function formatCoordinateDMS(value: number, isLat: boolean): string {
  const hemisphere = isLat ? (value >= 0 ? 'LU' : 'LS') : value >= 0 ? 'BT' : 'BB';
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = ((minFloat - min) * 60).toFixed(1);
  return `${deg}°${String(min).padStart(2, '0')}'${sec.padStart(4, '0')}" ${hemisphere}`;
}

/**
 * Builds an ultra-light single-SMS (<160 chars) coordinate payload optimized for weak 2G cellular signals.
 */
export function buildCompactSmsCoordinates(params: {
  mountainName: string;
  routeName: string;
  nearestPostName: string;
  coordinates: Coordinates;
  elevationM: number;
  condition?: EmergencyCondition;
  timestampMs?: number;
}): string {
  const latStr = params.coordinates.lat.toFixed(5);
  const lngStr = params.coordinates.lng.toFixed(5);
  const d = new Date(params.timestampMs ?? Date.now());
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const condPart = params.condition ? ` [${params.condition}]` : '';
  return `SOS MOUNTBLANC${condPart}: ${params.mountainName} (${params.routeName}), dekat ${params.nearestPostName}. GPS: ${latStr},${lngStr} | ${Math.round(
    params.elevationM
  )} mdpl | ${hh}:${mm}`;
}

/**
 * Builds a structured Indonesian SAR emergency SMS/WhatsApp message.
 */
export function buildSosMessage(params: {
  mountain: MountainInfo;
  condition: EmergencyCondition;
  coordinates: Coordinates;
  elevationM: number;
  nearestPostName: string;
  hikerName: string;
  partySize: number;
  note: string;
}): string {
  const latStr = params.coordinates.lat.toFixed(6);
  const lngStr = params.coordinates.lng.toFixed(6);
  const dmsLat = formatCoordinateDMS(params.coordinates.lat, true);
  const dmsLng = formatCoordinateDMS(params.coordinates.lng, false);

  return [
    `[SOS DARURAT PENDAKIAN - MOUNTBLANC]`,
    `Kondisi: ${params.condition}`,
    `Lokasi: ${params.mountain.name} (${params.mountain.mainRoute})`,
    `Pos Terdekat: ${params.nearestPostName}`,
    `Koordinat: ${latStr}, ${lngStr} (${dmsLat}, ${dmsLng})`,
    `Elevasi: ${Math.round(params.elevationM)} mdpl`,
    `Pelapor: ${params.hikerName.trim() || 'Pendaki'} (${params.partySize} orang)`,
    params.note.trim() ? `Catatan: ${params.note.trim()}` : null,
    `Peta OSM: https://www.openstreetmap.org/?mlat=${latStr}&mlon=${lngStr}#map=16/${latStr}/${lngStr}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Generates a valid GPX 1.1 XML string from recorded track points for offline GPS export.
 */
export function generateGpxXml(
  mountainName: string,
  routeName: string,
  points: TrackPoint[]
): string {
  const safeName = `${mountainName} - ${routeName}`.replace(/[<>&'"]/g, '');
  const trkpts = points
    .map(
      (pt) =>
        `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}"><ele>${Math.round(
          pt.elevationM
        )}</ele><time>${new Date(pt.timestamp).toISOString()}</time></trkpt>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MountBlanc" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${safeName}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

export function formatDurationCompact(totalMinutes: number): string {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs === 0) return `${mins} mnt`;
  if (mins === 0) return `${hrs} jam`;
  return `${hrs}j ${mins}m`;
}

export function formatStopwatch(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

/**
 * Resolves a MountainInfo object merged with the selected BasecampRoute's posts, route info, and contacts.
 */
export function resolveMountainBasecamp(
  mountain: MountainInfo,
  basecampId?: string | null
): MountainInfo {
  const chosen =
    mountain.basecamps.find((b) => b.id === basecampId) || mountain.basecamps[0];
  if (!chosen) return mountain;

  return {
    ...mountain,
    mainRoute: chosen.routeLabel,
    alternativeRoutes: mountain.basecamps
      .filter((b) => b.id !== chosen.id)
      .map((b) => b.routeLabel),
    difficulty: chosen.difficulty,
    status: chosen.status,
    totalDistanceRoundTripKm: chosen.totalDistanceRoundTripKm,
    estimatedDuration: chosen.estimatedDuration,
    recommendedDays: chosen.recommendedDays,
    simaksiFeeIdr: chosen.simaksiFeeIdr,
    waterAvailability: chosen.waterAvailability,
    hasWaterOnTrail: chosen.hasWaterOnTrail,
    basecampContact: chosen.basecampContact,
    center: chosen.center,
    posts: chosen.posts,
    activeBasecamp: chosen,
  };
}

/**
 * Creates a default Indonesian hiking logistics checklist tailored to a mountain, active basecamp, and team size.
 */
export function buildDefaultLogistics(
  mountain: MountainInfo,
  hikersCount: number,
  durationDays: number
): LogisticsItem[] {
  const highAltitude = mountain.elevationM >= 3100;
  const noWaterRoute = mountain.hasWaterOnTrail === false;
  const waterLitersPerHiker = noWaterRoute ? 4 : Math.max(2, durationDays + 1);

  return [
    {
      id: 'item-jaket',
      name: highAltitude ? 'Jaket Gunung Insulasi / Bulu Angsa' : 'Jaket Windproof / Polar',
      category: 'Pribadi & Pakaian',
      quantity: 1,
      unit: 'pcs',
      weightGrams: highAltitude ? 650 : 450,
      packed: true,
      essential: true,
      scope: 'Pribadi',
    },
    {
      id: 'item-sb',
      name: highAltitude ? 'Sleeping Bag Comfort 0°C' : 'Sleeping Bag Comfort 5°C',
      category: 'Pribadi & Pakaian',
      quantity: 1,
      unit: 'pcs',
      weightGrams: highAltitude ? 1100 : 850,
      packed: true,
      essential: true,
      scope: 'Pribadi',
    },
    {
      id: 'item-jashujan',
      name: 'Jas Hujan Setelan / Ponco',
      category: 'Pribadi & Pakaian',
      quantity: 1,
      unit: 'set',
      weightGrams: 320,
      packed: true,
      essential: true,
      scope: 'Pribadi',
    },
    {
      id: 'item-headlamp',
      name: 'Headlamp + Baterai Cadangan',
      category: 'Navigasi & P3K',
      quantity: 1,
      unit: 'set',
      weightGrams: 180,
      packed: true,
      essential: true,
      scope: 'Pribadi',
    },
    {
      id: 'item-tenda',
      name: `Tenda Double-Layer (Kapasitas ${Math.min(4, Math.max(2, hikersCount))}P)`,
      category: 'Shelter & Masak',
      quantity: Math.ceil(hikersCount / 3),
      unit: 'unit',
      weightGrams: 2450,
      packed: false,
      essential: true,
      scope: 'Kelompok',
    },
    {
      id: 'item-kompor',
      name: 'Kompor Ultralight + Nesting',
      category: 'Shelter & Masak',
      quantity: 1,
      unit: 'set',
      weightGrams: 540,
      packed: false,
      essential: true,
      scope: 'Kelompok',
    },
    {
      id: 'item-gas',
      name: 'Tabung Gas Kaleng (230g)',
      category: 'Shelter & Masak',
      quantity: Math.max(1, durationDays),
      unit: 'kaleng',
      weightGrams: 350,
      packed: false,
      essential: true,
      scope: 'Kelompok',
    },
    {
      id: 'item-air',
      name: noWaterRoute ? 'Air Minum Penuh (Jalur Tanpa Sumber Air)' : 'Air Minum / Water Bladder',
      category: 'Konsumsi & Air',
      quantity: waterLitersPerHiker,
      unit: 'liter',
      weightGrams: 1000,
      packed: false,
      essential: true,
      scope: 'Pribadi',
    },
    {
      id: 'item-logistik-makan',
      name: 'Paket Makanan Berat (Beras / Lauk Kering)',
      category: 'Konsumsi & Air',
      quantity: durationDays * hikersCount,
      unit: 'porsi',
      weightGrams: 320,
      packed: false,
      essential: true,
      scope: 'Kelompok',
    },
    {
      id: 'item-snack',
      name: 'Camilan Energi (Kurma, Cokelat, Elektrolit)',
      category: 'Konsumsi & Air',
      quantity: durationDays,
      unit: 'paket',
      weightGrams: 250,
      packed: true,
      essential: false,
      scope: 'Pribadi',
    },
    {
      id: 'item-p3k',
      name: 'Kotak P3K + Emergency Blanket + Peluit',
      category: 'Navigasi & P3K',
      quantity: 1,
      unit: 'kit',
      weightGrams: 290,
      packed: true,
      essential: true,
      scope: 'Pribadi',
    },
    {
      id: 'item-powerbank',
      name: 'Powerbank 20.000 mAh + Kabel Tahan Air',
      category: 'Navigasi & P3K',
      quantity: 1,
      unit: 'unit',
      weightGrams: 390,
      packed: false,
      essential: true,
      scope: 'Pribadi',
    },
  ];
}
