import { Coordinates, HikingPost, MountainInfo } from '../types/hiking';
import { haversineDistanceKm, TrailPositionStatus } from './hikingMath';

export interface ActiveClimbSnapshot {
  remainingElevationToSummitM: number;
  remainingKmToSummit: number;
  etaMinutesToNextPost: number | null;
  etaMinutesToSummit: number;
  currentPostIndex: number;
  passedPostIds: string[];
  nextWaterPost: { post: HikingPost; distanceKm: number } | null;
  nextCampPost: { post: HikingPost; distanceKm: number } | null;
  paceKmPerHour: number | null;
  summitPost: HikingPost;
}

/**
 * Estimates hiking time in minutes using Naismith's Rule tailored for Indonesian mountain terrain
 * (3.2 km/h horizontal + 12 minutes per 100m vertical ascent, minimum 1 min when > 20m away).
 */
export function estimateNaismithMinutes(distanceKm: number, ascentM: number): number {
  if (distanceKm <= 0.02 && ascentM <= 5) return 0;
  const horizontalMin = (Math.max(0, distanceKm) / 3.2) * 60;
  const climbMin = (Math.max(0, ascentM) / 100) * 12;
  return Math.max(1, Math.round(horizontalMin + climbMin));
}

/**
 * Computes a complete, glanceable snapshot of the hike currently in progress:
 * remaining elevation & distance to summit, ETA to next pos & summit, passed posts,
 * and next water/camp checkpoints ahead on the active basecamp route.
 */
export function computeActiveClimbSnapshot(params: {
  mountain: MountainInfo;
  hikerCoords: Coordinates | null;
  hikerElevationM: number;
  distanceTrackedKm: number;
  elapsedSeconds: number;
  trailPosition: TrailPositionStatus;
}): ActiveClimbSnapshot {
  const {
    mountain,
    hikerCoords,
    hikerElevationM,
    distanceTrackedKm,
    elapsedSeconds,
    trailPosition,
  } = params;

  const posts = mountain.posts;
  const summitPost = posts.find((p) => p.isSummit) || posts[posts.length - 1];
  const refCoord = hikerCoords ?? posts[0].coordinates;
  const totalRouteKm = summitPost.cumulativeKm || 1;
  const progressRatio = Math.max(0, Math.min(1, trailPosition.trailProgressPercent / 100));
  const projectedKm = progressRatio * totalRouteKm;

  const remainingElevationToSummitM = Math.max(
    0,
    Math.round(summitPost.elevationM - hikerElevationM)
  );
  const remainingKmToSummit = Number(Math.max(0, totalRouteKm - projectedKm).toFixed(2));

  // Determine highest post index reached/passed along the route
  let currentPostIndex = 0;
  if (hikerCoords) {
    for (let i = 0; i < posts.length; i++) {
      if (posts[i].cumulativeKm <= projectedKm + 0.08) {
        currentPostIndex = i;
      }
    }
  }

  const passedPostIds = hikerCoords
    ? posts.slice(0, currentPostIndex + 1).map((p) => p.id)
    : [];

  let etaMinutesToNextPost: number | null = null;
  if (trailPosition.nextPost) {
    const distNext =
      trailPosition.distanceToNextKm ??
      haversineDistanceKm(refCoord, trailPosition.nextPost.coordinates);
    const ascentNext = Math.max(0, trailPosition.nextPost.elevationM - hikerElevationM);
    etaMinutesToNextPost = estimateNaismithMinutes(distNext, ascentNext);
  }

  const etaMinutesToSummit = estimateNaismithMinutes(
    remainingKmToSummit,
    remainingElevationToSummitM
  );

  // Locate next water source and next camp area ahead of current position
  let nextWaterPost: { post: HikingPost; distanceKm: number } | null = null;
  let nextCampPost: { post: HikingPost; distanceKm: number } | null = null;

  for (let i = currentPostIndex + 1; i < posts.length; i++) {
    const post = posts[i];
    const distAhead = Number(Math.max(0.05, post.cumulativeKm - projectedKm).toFixed(2));
    if (!nextWaterPost && post.facilities.includes('Air')) {
      nextWaterPost = { post, distanceKm: distAhead };
    }
    if (!nextCampPost && (post.isCampRecommended || post.facilities.includes('Camp'))) {
      nextCampPost = { post, distanceKm: distAhead };
    }
    if (nextWaterPost && nextCampPost) break;
  }

  const paceKmPerHour =
    elapsedSeconds >= 30 && distanceTrackedKm >= 0.02
      ? Number((distanceTrackedKm / (elapsedSeconds / 3600)).toFixed(1))
      : null;

  return {
    remainingElevationToSummitM,
    remainingKmToSummit,
    etaMinutesToNextPost,
    etaMinutesToSummit,
    currentPostIndex,
    passedPostIds,
    nextWaterPost,
    nextCampPost,
    paceKmPerHour,
    summitPost,
  };
}
