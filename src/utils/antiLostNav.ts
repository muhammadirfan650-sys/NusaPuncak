import {
  ActiveCompassTarget,
  ClimbDirection,
  Coordinates,
  PersonalWaypoint,
  PersonalWaypointCategory,
  TrackPoint,
  TrailJunctionWarning,
} from '../types/hiking';
import {
  calculateBearingDegrees,
  haversineDistanceKm,
  TrailPositionStatus,
} from './hikingMath';

const COMPASS_8 = [
  'Utara',
  'Timur Laut',
  'Timur',
  'Tenggara',
  'Selatan',
  'Barat Daya',
  'Barat',
  'Barat Laut',
] as const;

const COMPASS_SHORT_8 = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'] as const;

export function degreesToCompass(deg: number): string {
  const idx = Math.round(normalizeAngleDeg(deg) / 45) % 8;
  return COMPASS_8[idx];
}

export function degreesToCompassShort(deg: number): string {
  const idx = Math.round(normalizeAngleDeg(deg) / 45) % 8;
  return COMPASS_SHORT_8[idx];
}

export interface RelativeTurnGuidance {
  /** Signed angle in [-180, 180]: negative = left, positive = right */
  relativeDeg: number;
  /** Human-readable turn prompt in Indonesian */
  label: string;
  /** Compact turn prompt for narrow pills / HUDs */
  shortLabel: string;
  /** Semantic direction bucket */
  direction: 'straight' | 'slight-right' | 'right' | 'slight-left' | 'left' | 'u-turn';
}

export interface TrackBackStatus {
  active: boolean;
  returnPath: Coordinates[];
  /** Index inside returnPath of closest point to hiker */
  closestIdx: number;
  /** Next guidance point ahead along the reversed breadcrumb path */
  nextReturnPoint: Coordinates | null;
  /** Starting point of the recorded hike (final destination of TrackBack) */
  startPoint: Coordinates | null;
  deviationMeters: number;
  isOffTrackBack: boolean;
  distanceToNextMeters: number;
  remainingDistanceKm: number;
  bearingToReturnDeg: number;
  compassToReturn: string;
  progressPercent: number;
  arrivedAtStart: boolean;
}

export interface NearbyJunctionAlert {
  junction: TrailJunctionWarning;
  distanceMeters: number;
  bearingDeg: number;
  compass: string;
  isWithinAlertRadius: boolean;
}

export interface CompassTargetSummary {
  mode: 'off-track-return' | 'trackback' | 'waypoint' | 'next-post' | 'arrived';
  title: string;
  subtitle: string;
  targetBearingDeg: number | null;
  targetCompass: string | null;
  distanceMeters: number | null;
  accent: 'red' | 'orange' | 'sky' | 'emerald' | 'amber';
}

export const WAYPOINT_CATEGORY_META: Record<
  PersonalWaypointCategory,
  {
    label: string;
    defaultPrefix: string;
    shortBadge: string;
    hex: string;
  }
> = {
  tenda: {
    label: 'Tenda',
    defaultPrefix: 'Tenda Saya',
    shortBadge: 'TENDA',
    hex: '#10B981',
  },
  air: {
    label: 'Sumber Air',
    defaultPrefix: 'Sumber Air',
    shortBadge: 'AIR',
    hex: '#38BDF8',
  },
  sinyal: {
    label: 'Titik Sinyal',
    defaultPrefix: 'Titik Sinyal',
    shortBadge: 'SINYAL',
    hex: '#A855F7',
  },
  persimpangan: {
    label: 'Persimpangan',
    defaultPrefix: 'Cabang Jalur',
    shortBadge: 'SIMPANG',
    hex: '#F59E0B',
  },
  bahaya: {
    label: 'Bahaya',
    defaultPrefix: 'Titik Bahaya',
    shortBadge: 'BAHAYA',
    hex: '#F43F5E',
  },
};

export function normalizeAngleDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

/**
 * Signed shortest angular delta from `fromDeg` to `toDeg` in range (-180, 180].
 * Positive = clockwise (turn right), negative = counter-clockwise (turn left).
 */
export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  const raw = ((toDeg - fromDeg + 540) % 360) - 180;
  return raw === -180 ? 180 : raw;
}

/**
 * Circular low-pass filter so magnetic heading updates never jump across 359° -> 0°
 * and suppress small hand-tremor jitter.
 */
export function smoothCompassHeading(
  prevDeg: number | null,
  nextDeg: number,
  alpha = 0.28
): number {
  const normalizedNext = normalizeAngleDeg(nextDeg);
  if (prevDeg === null || !Number.isFinite(prevDeg)) {
    return Math.round(normalizedNext);
  }
  const delta = shortestAngleDeltaDeg(prevDeg, normalizedNext);
  if (Math.abs(delta) < 1.2) {
    return normalizeAngleDeg(prevDeg);
  }
  const clampedAlpha = Math.max(0.05, Math.min(1, alpha));
  return normalizeAngleDeg(prevDeg + delta * clampedAlpha);
}

/**
 * Computes human-readable turn instruction relative to the hiker's current facing heading.
 */
export function getRelativeTurnGuidance(
  headingDeg: number,
  targetBearingDeg: number
): RelativeTurnGuidance {
  const rel = Math.round(shortestAngleDeltaDeg(headingDeg, targetBearingDeg));
  const absRel = Math.abs(rel);

  if (absRel <= 18) {
    return {
      relativeDeg: rel,
      label: 'Lurus ke depan',
      shortLabel: 'Lurus',
      direction: 'straight',
    };
  }
  if (absRel >= 150) {
    return {
      relativeDeg: rel,
      label: 'Putar balik ke belakang',
      shortLabel: 'Putar Balik',
      direction: 'u-turn',
    };
  }
  if (rel > 0) {
    if (absRel <= 50) {
      return {
        relativeDeg: rel,
        label: `Serong kanan ${absRel}°`,
        shortLabel: `Serong Kanan ${absRel}°`,
        direction: 'slight-right',
      };
    }
    return {
      relativeDeg: rel,
      label: `Belok kanan ${absRel}°`,
      shortLabel: `Kanan ${absRel}°`,
      direction: 'right',
    };
  }
  if (absRel <= 50) {
    return {
      relativeDeg: rel,
      label: `Serong kiri ${absRel}°`,
      shortLabel: `Serong Kiri ${absRel}°`,
      direction: 'slight-left',
    };
  }
  return {
    relativeDeg: rel,
    label: `Belok kiri ${absRel}°`,
    shortLabel: `Kiri ${absRel}°`,
    direction: 'left',
  };
}

/**
 * Converts a screen-space pointer drag delta (dx, dy) into unrotated world/map space
 * when the visual map canvas is rotated clockwise by `mapRotationDeg` (e.g. -headingDeg).
 */
export function rotateScreenDelta(
  dx: number,
  dy: number,
  mapRotationDeg: number
): { dx: number; dy: number } {
  const rad = (-mapRotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    dx: dx * cos - dy * sin,
    dy: dx * sin + dy * cos,
  };
}

/**
 * Builds a clean reversed breadcrumb return path from recorded GPS points.
 * Filters near-duplicate points (< 6 meters apart) while preserving exact start and latest point.
 */
export function buildTrackBackPath(recordedPoints: TrackPoint[]): Coordinates[] {
  if (recordedPoints.length < 2) return [];
  const reversed: Coordinates[] = [];
  for (let i = recordedPoints.length - 1; i >= 0; i--) {
    const pt = { lat: recordedPoints[i].lat, lng: recordedPoints[i].lng };
    if (reversed.length === 0 || i === 0) {
      reversed.push(pt);
    } else {
      const prev = reversed[reversed.length - 1];
      if (haversineDistanceKm(prev, pt) * 1000 >= 6) {
        reversed.push(pt);
      }
    }
  }
  if (reversed.length === 1) {
    reversed.push({ lat: recordedPoints[0].lat, lng: recordedPoints[0].lng });
  }
  return reversed;
}

/**
 * Evaluates live hiker position against a TrackBack reversed breadcrumb route.
 */
export function evaluateTrackBackStatus(
  hikerCoord: Coordinates | null,
  returnPath: Coordinates[],
  offTrackThresholdMeters = 45
): TrackBackStatus {
  if (!hikerCoord || returnPath.length < 2) {
    return {
      active: false,
      returnPath,
      closestIdx: 0,
      nextReturnPoint: null,
      startPoint: returnPath[returnPath.length - 1] ?? null,
      deviationMeters: 0,
      isOffTrackBack: false,
      distanceToNextMeters: 0,
      remainingDistanceKm: 0,
      bearingToReturnDeg: 0,
      compassToReturn: 'Utara',
      progressPercent: 0,
      arrivedAtStart: false,
    };
  }

  let closestIdx = 0;
  let minDistKm = Infinity;
  for (let i = 0; i < returnPath.length; i++) {
    const d = haversineDistanceKm(hikerCoord, returnPath[i]);
    if (d < minDistKm) {
      minDistKm = d;
      closestIdx = i;
    }
  }

  const deviationMeters = Math.round(minDistKm * 1000);
  const startPoint = returnPath[returnPath.length - 1];
  const distToStartMeters = Math.round(haversineDistanceKm(hikerCoord, startPoint) * 1000);
  const arrivedAtStart = distToStartMeters <= 25 && closestIdx >= returnPath.length - 2;

  // Pick a lookahead breadcrumb point (~20-40m ahead along return path) for stable bearing
  let nextIdx = closestIdx;
  if (deviationMeters > offTrackThresholdMeters) {
    nextIdx = closestIdx;
  } else {
    let accumM = 0;
    for (let i = closestIdx; i < returnPath.length - 1; i++) {
      accumM += haversineDistanceKm(returnPath[i], returnPath[i + 1]) * 1000;
      nextIdx = i + 1;
      if (accumM >= 25) break;
    }
  }
  const nextReturnPoint = returnPath[nextIdx] ?? startPoint;

  // Compute remaining distance along return path from closestIdx to startPoint
  let totalPathKm = 0;
  let remainingPathKm = 0;
  for (let i = 0; i < returnPath.length - 1; i++) {
    const seg = haversineDistanceKm(returnPath[i], returnPath[i + 1]);
    totalPathKm += seg;
    if (i >= closestIdx) {
      remainingPathKm += seg;
    }
  }
  const effectiveRemainingKm = Number((remainingPathKm + minDistKm).toFixed(2));
  const progressPercent =
    totalPathKm > 0.01
      ? Math.max(0, Math.min(100, Math.round(((totalPathKm - remainingPathKm) / totalPathKm) * 100)))
      : arrivedAtStart
      ? 100
      : 0;

  const bearingToReturnDeg = calculateBearingDegrees(hikerCoord, nextReturnPoint);

  return {
    active: true,
    returnPath,
    closestIdx,
    nextReturnPoint,
    startPoint,
    deviationMeters,
    isOffTrackBack: deviationMeters > offTrackThresholdMeters,
    distanceToNextMeters: Math.round(haversineDistanceKm(hikerCoord, nextReturnPoint) * 1000),
    remainingDistanceKm: effectiveRemainingKm,
    bearingToReturnDeg,
    compassToReturn: degreesToCompass(bearingToReturnDeg),
    progressPercent: arrivedAtStart ? 100 : progressPercent,
    arrivedAtStart,
  };
}

/**
 * Evaluates distance & bearing from hiker to curated trail junction hazards.
 * Returns the closest junction overall and whether it falls inside `alertRadiusMeters` (default 120m).
 */
export function detectNearbyJunction(
  hikerCoord: Coordinates | null,
  junctions: TrailJunctionWarning[],
  alertRadiusMeters = 120
): NearbyJunctionAlert | null {
  if (!hikerCoord || junctions.length === 0) return null;

  let closest: NearbyJunctionAlert | null = null;
  for (const junction of junctions) {
    const distanceMeters = Math.round(haversineDistanceKm(hikerCoord, junction.coordinates) * 1000);
    if (!closest || distanceMeters < closest.distanceMeters) {
      const bearingDeg = calculateBearingDegrees(hikerCoord, junction.coordinates);
      closest = {
        junction,
        distanceMeters,
        bearingDeg,
        compass: degreesToCompass(bearingDeg),
        isWithinAlertRadius: distanceMeters <= alertRadiusMeters,
      };
    }
  }
  return closest;
}

/**
 * Validates and creates an offline PersonalWaypoint record.
 */
export function createPersonalWaypoint(params: {
  mountainId: string;
  basecampId: string;
  category: PersonalWaypointCategory;
  label: string;
  note?: string;
  coordinates: Coordinates;
  elevationM: number;
}): { ok: true; waypoint: PersonalWaypoint } | { ok: false; error: string } {
  const trimmedLabel = params.label.trim();
  if (trimmedLabel.length < 2) {
    return { ok: false, error: 'Nama pin minimal 2 karakter.' };
  }
  if (trimmedLabel.length > 48) {
    return { ok: false, error: 'Nama pin maksimal 48 karakter.' };
  }
  if (!Number.isFinite(params.coordinates.lat) || !Number.isFinite(params.coordinates.lng)) {
    return { ok: false, error: 'Koordinat GPS tidak valid.' };
  }

  return {
    ok: true,
    waypoint: {
      id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mountainId: params.mountainId,
      basecampId: params.basecampId,
      category: params.category,
      label: trimmedLabel,
      note: params.note?.trim() ? params.note.trim().slice(0, 120) : undefined,
      coordinates: {
        lat: Number(params.coordinates.lat.toFixed(6)),
        lng: Number(params.coordinates.lng.toFixed(6)),
      },
      elevationM: Math.round(params.elevationM),
      createdAt: new Date().toISOString(),
    },
  };
}

/**
 * Resolves the active target for the Live Compass dial (Off-Track Return > TrackBack > Personal Pin > Next Pos).
 */
export function resolveCompassTargetSummary(params: {
  activeTarget: ActiveCompassTarget;
  hikerCoords: Coordinates | null;
  referenceCoords: Coordinates;
  trailPosition: TrailPositionStatus;
  trackBackStatus: TrackBackStatus | null;
  personalWaypoints: PersonalWaypoint[];
  climbDirection: ClimbDirection;
}): CompassTargetSummary {
  const {
    activeTarget,
    hikerCoords,
    referenceCoords,
    trailPosition,
    trackBackStatus,
    personalWaypoints,
    climbDirection,
  } = params;

  // 1. TrackBack active target
  if (activeTarget.type === 'trackback' && trackBackStatus?.active) {
    if (trackBackStatus.arrivedAtStart) {
      return {
        mode: 'arrived',
        title: 'Tiba di Titik Awal Jejak',
        subtitle: 'TrackBack selesai · Anda kembali ke titik mulai pelacakan',
        targetBearingDeg: null,
        targetCompass: null,
        distanceMeters: 0,
        accent: 'emerald',
      };
    }
    return {
      mode: 'trackback',
      title: trackBackStatus.isOffTrackBack
        ? 'Kembali ke Jejak TrackBack'
        : 'TrackBack · Ikuti Jejak Balik',
      subtitle: `Sisa ${trackBackStatus.remainingDistanceKm.toFixed(2)} km ke titik awal · ${trackBackStatus.progressPercent}%`,
      targetBearingDeg: trackBackStatus.bearingToReturnDeg,
      targetCompass: trackBackStatus.compassToReturn,
      distanceMeters: trackBackStatus.isOffTrackBack
        ? trackBackStatus.deviationMeters
        : Math.round(trackBackStatus.remainingDistanceKm * 1000),
      accent: trackBackStatus.isOffTrackBack ? 'red' : 'orange',
    };
  }

  // 2. Personal Waypoint Pin target (e.g. Back to Tent / Water Spot)
  if (activeTarget.type === 'waypoint') {
    const wp = personalWaypoints.find((item) => item.id === activeTarget.waypointId);
    if (wp) {
      const origin = hikerCoords ?? referenceCoords;
      const distM = Math.round(haversineDistanceKm(origin, wp.coordinates) * 1000);
      const bearing = calculateBearingDegrees(origin, wp.coordinates);
      return {
        mode: 'waypoint',
        title: `Pin · ${wp.label}`,
        subtitle: `${WAYPOINT_CATEGORY_META[wp.category].label} · ${wp.elevationM.toLocaleString('id-ID')} mdpl`,
        targetBearingDeg: bearing,
        targetCompass: degreesToCompass(bearing),
        distanceMeters: distM,
        accent: 'amber',
      };
    }
  }

  // 3. Official Trail Safety Priority: Off-Track Return Guidance
  if (hikerCoords && trailPosition.isOffTrack) {
    return {
      mode: 'off-track-return',
      title: `Kembali ke Jalur (${trailPosition.deviationMeters} m)`,
      subtitle: 'Prioritas keselamatan · ikuti panah merah ke punggungan resmi',
      targetBearingDeg: trailPosition.bearingToTrailDeg,
      targetCompass: trailPosition.compassToTrail,
      distanceMeters: trailPosition.deviationMeters,
      accent: 'red',
    };
  }

  // 4. Default Official Trail Next Pos (respects Mode Naik / Mode Turun)
  if (trailPosition.nextPost) {
    return {
      mode: 'next-post',
      title: trailPosition.nextPost.name,
      subtitle: `${climbDirection === 'turun' ? 'Target turun' : 'Target naik'} · ${trailPosition.nextPost.elevationM.toLocaleString('id-ID')} mdpl`,
      targetBearingDeg: trailPosition.bearingToNextPostDeg,
      targetCompass: trailPosition.compassToNextPost,
      distanceMeters:
        trailPosition.distanceToNextKm !== null
          ? Math.round(trailPosition.distanceToNextKm * 1000)
          : null,
      accent: 'sky',
    };
  }

  return {
    mode: 'arrived',
    title: climbDirection === 'turun' ? 'Tiba di Basecamp' : 'Tiba di Puncak',
    subtitle: 'Semua pos pada arah aktif telah tercapai',
    targetBearingDeg: null,
    targetCompass: null,
    distanceMeters: 0,
    accent: 'emerald',
  };
}

export function formatDistanceCompact(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}
