import { ClimbDirection, Coordinates, HikingPost, MountainInfo } from '../types/hiking';
import { haversineDistanceKm, TrailPositionStatus } from './hikingMath';

export interface ActiveClimbSnapshot {
  direction: ClimbDirection;
  destinationLabel: string;
  targetPost: HikingPost;
  remainingElevationToSummitM: number;
  remainingElevationToTargetM: number;
  remainingKmToSummit: number;
  remainingKmToTarget: number;
  etaMinutesToNextPost: number | null;
  etaMinutesToSummit: number;
  etaMinutesToTarget: number;
  currentPostIndex: number;
  passedPostIds: string[];
  orderedPosts: HikingPost[];
  nextWaterPost: { post: HikingPost; distanceKm: number } | null;
  nextCampPost: { post: HikingPost; distanceKm: number } | null;
  paceKmPerHour: number | null;
  summitPost: HikingPost;
  basecampPost: HikingPost;
}

/**
 * Estimates hiking ascent time in minutes using Naismith's Rule tailored for Indonesian mountain terrain
 * (3.2 km/h horizontal + 12 minutes per 100m vertical ascent, minimum 1 min when > 20m away).
 */
export function estimateNaismithMinutes(distanceKm: number, ascentM: number): number {
  if (distanceKm <= 0.02 && ascentM <= 5) return 0;
  const horizontalMin = (Math.max(0, distanceKm) / 3.2) * 60;
  const climbMin = (Math.max(0, ascentM) / 100) * 12;
  return Math.max(1, Math.round(horizontalMin + climbMin));
}

/**
 * Estimates mountain descent time in minutes (4.0 km/h horizontal + 5 min per 100m steep descent caution).
 */
export function estimateDescentMinutes(distanceKm: number, descentM: number): number {
  if (distanceKm <= 0.02 && descentM <= 5) return 0;
  const horizontalMin = (Math.max(0, distanceKm) / 4.0) * 60;
  const descentMin = (Math.max(0, descentM) / 100) * 5;
  return Math.max(1, Math.round(horizontalMin + descentMin));
}

/**
 * Computes a complete, glanceable snapshot of the hike currently in progress.
 * Supports both 'naik' (ascent to Summit) and 'turun' (descent back to Basecamp).
 */
export function computeActiveClimbSnapshot(params: {
  mountain: MountainInfo;
  hikerCoords: Coordinates | null;
  hikerElevationM: number;
  distanceTrackedKm: number;
  elapsedSeconds: number;
  trailPosition: TrailPositionStatus;
  direction?: ClimbDirection;
}): ActiveClimbSnapshot {
  const {
    mountain,
    hikerCoords,
    hikerElevationM,
    distanceTrackedKm,
    elapsedSeconds,
    trailPosition,
    direction = 'naik',
  } = params;

  const posts = mountain.posts;
  const basecampPost = posts[0];
  const summitPost = posts.find((p) => p.isSummit) || posts[posts.length - 1];
  const refCoord = hikerCoords ?? (direction === 'turun' ? summitPost.coordinates : basecampPost.coordinates);
  const totalRouteKm = summitPost.cumulativeKm || 1;

  // Compute physical km from Basecamp along trail regardless of direction
  const progressRatio = Math.max(0, Math.min(1, trailPosition.trailProgressPercent / 100));
  const projectedKmFromBasecamp =
    direction === 'turun' ? (1 - progressRatio) * totalRouteKm : progressRatio * totalRouteKm;

  const isDescent = direction === 'turun';
  const targetPost = isDescent ? basecampPost : summitPost;
  const destinationLabel = isDescent ? 'Basecamp' : 'Puncak';

  const remainingElevationToSummitM = Math.max(
    0,
    Math.round(summitPost.elevationM - hikerElevationM)
  );
  const remainingElevationToBasecampM = Math.max(
    0,
    Math.round(hikerElevationM - basecampPost.elevationM)
  );
  const remainingElevationToTargetM = isDescent
    ? remainingElevationToBasecampM
    : remainingElevationToSummitM;

  const remainingKmToSummit = Number(Math.max(0, totalRouteKm - projectedKmFromBasecamp).toFixed(2));
  const remainingKmToBasecamp = Number(Math.max(0, projectedKmFromBasecamp).toFixed(2));
  const remainingKmToTarget = isDescent ? remainingKmToBasecamp : remainingKmToSummit;

  // Determine current post index and passed posts in the active direction
  let currentPostIndex = isDescent ? posts.length - 1 : 0;
  if (hikerCoords) {
    if (isDescent) {
      for (let i = posts.length - 1; i >= 0; i--) {
        if (posts[i].cumulativeKm >= projectedKmFromBasecamp - 0.08) {
          currentPostIndex = i;
        }
      }
    } else {
      for (let i = 0; i < posts.length; i++) {
        if (posts[i].cumulativeKm <= projectedKmFromBasecamp + 0.08) {
          currentPostIndex = i;
        }
      }
    }
  }

  const orderedPosts = isDescent ? [...posts].reverse() : posts;
  const passedPostIds = hikerCoords
    ? isDescent
      ? posts.slice(currentPostIndex).map((p) => p.id)
      : posts.slice(0, currentPostIndex + 1).map((p) => p.id)
    : [];

  let etaMinutesToNextPost: number | null = null;
  if (trailPosition.nextPost) {
    const distNext =
      trailPosition.distanceToNextKm ??
      haversineDistanceKm(refCoord, trailPosition.nextPost.coordinates);
    if (isDescent) {
      const dropNext = Math.max(0, hikerElevationM - trailPosition.nextPost.elevationM);
      etaMinutesToNextPost = estimateDescentMinutes(distNext, dropNext);
    } else {
      const ascentNext = Math.max(0, trailPosition.nextPost.elevationM - hikerElevationM);
      etaMinutesToNextPost = estimateNaismithMinutes(distNext, ascentNext);
    }
  }

  const etaMinutesToSummit = estimateNaismithMinutes(
    remainingKmToSummit,
    remainingElevationToSummitM
  );
  const etaMinutesToTarget = isDescent
    ? estimateDescentMinutes(remainingKmToBasecamp, remainingElevationToBasecampM)
    : etaMinutesToSummit;

  // Locate next water source and next camp area ahead along the active direction
  let nextWaterPost: { post: HikingPost; distanceKm: number } | null = null;
  let nextCampPost: { post: HikingPost; distanceKm: number } | null = null;

  if (isDescent) {
    for (let i = currentPostIndex - 1; i >= 0; i--) {
      const post = posts[i];
      const distAhead = Number(Math.max(0.05, projectedKmFromBasecamp - post.cumulativeKm).toFixed(2));
      if (!nextWaterPost && post.facilities.includes('Air')) {
        nextWaterPost = { post, distanceKm: distAhead };
      }
      if (!nextCampPost && (post.isCampRecommended || post.facilities.includes('Camp'))) {
        nextCampPost = { post, distanceKm: distAhead };
      }
      if (nextWaterPost && nextCampPost) break;
    }
  } else {
    for (let i = currentPostIndex + 1; i < posts.length; i++) {
      const post = posts[i];
      const distAhead = Number(Math.max(0.05, post.cumulativeKm - projectedKmFromBasecamp).toFixed(2));
      if (!nextWaterPost && post.facilities.includes('Air')) {
        nextWaterPost = { post, distanceKm: distAhead };
      }
      if (!nextCampPost && (post.isCampRecommended || post.facilities.includes('Camp'))) {
        nextCampPost = { post, distanceKm: distAhead };
      }
      if (nextWaterPost && nextCampPost) break;
    }
  }

  const paceKmPerHour =
    elapsedSeconds >= 30 && distanceTrackedKm >= 0.02
      ? Number((distanceTrackedKm / (elapsedSeconds / 3600)).toFixed(1))
      : null;

  return {
    direction,
    destinationLabel,
    targetPost,
    remainingElevationToSummitM,
    remainingElevationToTargetM,
    remainingKmToSummit,
    remainingKmToTarget,
    etaMinutesToNextPost,
    etaMinutesToSummit,
    etaMinutesToTarget,
    currentPostIndex,
    passedPostIds,
    orderedPosts,
    nextWaterPost,
    nextCampPost,
    paceKmPerHour,
    summitPost,
    basecampPost,
  };
}
