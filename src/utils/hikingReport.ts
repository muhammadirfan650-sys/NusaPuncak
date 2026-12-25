import {
  HikingPost,
  MountainInfo,
  PosSegmentReport,
  SavedTrackSession,
  TrackPoint,
} from '../types/hiking';
import { haversineDistanceKm, resolveMountainBasecamp } from './hikingMath';

export interface SessionDetailedReport {
  sessionId: string;
  totalDurationSec: number;
  totalDistanceKm: number;
  totalElevationGainM: number;
  totalElevationLossM: number;
  avgPaceMinPerKm: number | null;
  avgSpeedKmh: number | null;
  climbRateMPerHour: number | null;
  highestPostName: string;
  highestPostElevationM: number;
  postsPassedCount: number;
  totalRoutePostsCount: number;
  isEstimatedSplits: boolean;
  fastestSegment: PosSegmentReport | null;
  steepestSegment: PosSegmentReport | null;
  segments: PosSegmentReport[];
}

export function formatPaceMinPerKm(paceMinPerKm: number | null): string {
  if (paceMinPerKm === null || !Number.isFinite(paceMinPerKm) || paceMinPerKm <= 0) {
    return '—';
  }
  const clamped = Math.min(180, paceMinPerKm);
  const mins = Math.floor(clamped);
  const secs = Math.round((clamped - mins) * 60);
  if (secs === 60) {
    return `${mins + 1}'00"/km`;
  }
  return `${mins}'${String(secs).padStart(2, '0')}"/km`;
}

export function formatSegmentDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}j ${m}m`;
  if (m > 0) return s > 0 ? `${m}m ${s}d` : `${m} mnt`;
  return `${s} dtk`;
}

export function formatClockWib(iso: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function resolvePostsForSession(
  session: SavedTrackSession,
  mountains: MountainInfo[]
): HikingPost[] {
  const mountain = mountains.find((m) => m.id === session.mountainId);
  if (!mountain) return [];

  if (session.basecampId) {
    const resolved = resolveMountainBasecamp(mountain, session.basecampId);
    return resolved.posts;
  }

  // Match basecamp by routeName substring if available
  const lowerRoute = session.routeName.toLowerCase();
  const byName = mountain.basecamps.find(
    (bc) =>
      lowerRoute.includes(bc.shortName.toLowerCase()) ||
      lowerRoute.includes(bc.routeLabel.toLowerCase())
  );
  if (byName) return byName.posts;

  // Match basecamp by closest starting GPS point if available
  if (session.points.length > 0 && mountain.basecamps.length > 1) {
    let bestBc = mountain.basecamps[0];
    let bestDist = Infinity;
    for (const bc of mountain.basecamps) {
      const startPost = bc.posts[0];
      if (!startPost) continue;
      const d = haversineDistanceKm(session.points[0], startPost.coordinates);
      if (d < bestDist) {
        bestDist = d;
        bestBc = bc;
      }
    }
    return bestBc.posts;
  }

  return mountain.posts;
}

function computeSegmentMetrics(
  distKm: number,
  durationSec: number,
  elevGainM: number
): {
  paceMinPerKm: number | null;
  speedKmh: number | null;
  climbRateMPerHour: number | null;
} {
  const paceMinPerKm =
    distKm >= 0.02 && durationSec > 0 ? Number((durationSec / 60 / distKm).toFixed(2)) : null;
  const speedKmh =
    distKm >= 0.02 && durationSec > 0 ? Number((distKm / (durationSec / 3600)).toFixed(2)) : null;
  const climbRateMPerHour =
    elevGainM > 0 && durationSec >= 10 ? Math.round(elevGainM / (durationSec / 3600)) : null;
  return { paceMinPerKm, speedKmh, climbRateMPerHour };
}

/**
 * Computes detailed Pos-by-Pos splits from a live/GPX track's recorded points and timestamps.
 */
function buildMeasuredPosSplits(
  session: SavedTrackSession,
  posts: HikingPost[]
): PosSegmentReport[] {
  const points: TrackPoint[] = session.points;
  if (points.length < 2 || posts.length < 2) return [];

  // Precompute cumulative distance & elevation gain/loss along recorded points
  const cumDistKm: number[] = [0];
  const cumGainM: number[] = [0];
  const cumLossM: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const segKm = haversineDistanceKm(points[i - 1], points[i]);
    cumDistKm.push(cumDistKm[i - 1] + segKm);
    const dEle = points[i].elevationM - points[i - 1].elevationM;
    cumGainM.push(cumGainM[i - 1] + (dEle > 0 ? dEle : 0));
    cumLossM.push(cumLossM[i - 1] + (dEle < 0 ? Math.abs(dEle) : 0));
  }

  const totalTrackKm = Math.max(0.01, cumDistKm[cumDistKm.length - 1]);
  const totalCatalogKm = Math.max(0.01, posts[posts.length - 1].cumulativeKm);
  const startTs = points[0].timestamp;
  const lastTs = points[points.length - 1].timestamp;
  const rawSpanSec = Math.max(0, Math.round((lastTs - startTs) / 1000));
  const totalDurationSec = session.durationSec > 0 ? session.durationSec : rawSpanSec;
  const baseStartMs = Date.parse(session.startedAt) || startTs;

  const getElapsedAtIdx = (idx: number): number => {
    if (rawSpanSec > 0) {
      const frac = Math.max(0, Math.min(1, (points[idx].timestamp - startTs) / (lastTs - startTs)));
      return Math.round(frac * totalDurationSec);
    }
    const frac = cumDistKm[idx] / totalTrackKm;
    return Math.round(frac * totalDurationSec);
  };

  // Match each Pos to the monotonic point index where the hiker reached it
  const matchedIndices: Array<number | null> = [0];
  let cursor = 0;

  for (let pIdx = 1; pIdx < posts.length; pIdx++) {
    const post = posts[pIdx];
    const targetKm = (post.cumulativeKm / totalCatalogKm) * Math.max(totalCatalogKm, totalTrackKm);

    // First look for proximity to the Pos coordinate (tightened proportionally on short trails)
    const arrivalRadiusKm = Math.max(0.08, Math.min(0.28, (post.distanceFromPrevKm || 1) * 0.25));
    let bestGeoIdx = -1;
    let bestGeoDist = arrivalRadiusKm;
    for (let i = cursor + 1; i < points.length; i++) {
      const d = haversineDistanceKm(points[i], post.coordinates);
      if (d < bestGeoDist) {
        bestGeoDist = d;
        bestGeoIdx = i;
      }
    }

    if (bestGeoIdx > cursor) {
      matchedIndices.push(bestGeoIdx);
      cursor = bestGeoIdx;
      continue;
    }

    // Fallback: match by cumulative distance along recorded track (handles real OSM path offset cleanly)
    const targetDist = Math.min(post.cumulativeKm, targetKm);
    if (totalTrackKm >= targetDist * 0.94) {
      let distIdx = -1;
      for (let i = cursor + 1; i < points.length; i++) {
        if (cumDistKm[i] >= targetDist) {
          distIdx = i;
          break;
        }
      }
      if (distIdx === -1 && pIdx === posts.length - 1 && totalTrackKm >= totalCatalogKm * 0.92) {
        distIdx = points.length - 1;
      }
      if (distIdx > cursor) {
        matchedIndices.push(distIdx);
        cursor = distIdx;
        continue;
      }
    }

    matchedIndices.push(null);
  }

  const segments: PosSegmentReport[] = [];
  let prevPostIdx = 0;
  let prevPtIdx = 0;

  for (let pIdx = 1; pIdx < posts.length; pIdx++) {
    const ptIdx = matchedIndices[pIdx];
    if (ptIdx === null) break;

    const fromPost = posts[prevPostIdx];
    const toPost = posts[pIdx];
    const segDistKm = Number(Math.max(0.01, cumDistKm[ptIdx] - cumDistKm[prevPtIdx]).toFixed(2));
    const cumKm = Number(cumDistKm[ptIdx].toFixed(2));
    const prevElapsed = getElapsedAtIdx(prevPtIdx);
    const currElapsed = getElapsedAtIdx(ptIdx);
    const segDurSec = Math.max(1, currElapsed - prevElapsed);
    const segGainM = Math.max(
      0,
      Math.round(cumGainM[ptIdx] - cumGainM[prevPtIdx]) ||
        Math.max(0, toPost.elevationM - fromPost.elevationM)
    );
    const segLossM = Math.max(0, Math.round(cumLossM[ptIdx] - cumLossM[prevPtIdx]));
    const { paceMinPerKm, speedKmh, climbRateMPerHour } = computeSegmentMetrics(
      segDistKm,
      segDurSec,
      segGainM
    );

    segments.push({
      fromPostId: fromPost.id,
      fromPostName: fromPost.name,
      toPostId: toPost.id,
      toPostName: toPost.name,
      fromElevationM: Math.round(points[prevPtIdx].elevationM || fromPost.elevationM),
      toElevationM: Math.round(points[ptIdx].elevationM || toPost.elevationM),
      elevationGainM: segGainM,
      elevationLossM: segLossM,
      distanceKm: segDistKm,
      cumulativeDistanceKm: cumKm,
      durationSec: segDurSec,
      cumulativeDurationSec: currElapsed,
      paceMinPerKm,
      speedKmh,
      climbRateMPerHour,
      arrivalTimeIso: new Date(baseStartMs + currElapsed * 1000).toISOString(),
      isEstimated: false,
      reached: true,
      isSummit: toPost.isSummit,
    });

    prevPostIdx = pIdx;
    prevPtIdx = ptIdx;
  }

  // Include active/partial final segment if hiker saved between two Pos points
  const lastIdx = points.length - 1;
  if (lastIdx > prevPtIdx && cumDistKm[lastIdx] - cumDistKm[prevPtIdx] >= 0.02) {
    const fromPost = posts[prevPostIdx];
    const nextPost = posts[prevPostIdx + 1];
    const segDistKm = Number((cumDistKm[lastIdx] - cumDistKm[prevPtIdx]).toFixed(2));
    const cumKm = Number(cumDistKm[lastIdx].toFixed(2));
    const prevElapsed = getElapsedAtIdx(prevPtIdx);
    const currElapsed = getElapsedAtIdx(lastIdx);
    const segDurSec = Math.max(1, currElapsed - prevElapsed);
    const segGainM = Math.max(0, Math.round(cumGainM[lastIdx] - cumGainM[prevPtIdx]));
    const segLossM = Math.max(0, Math.round(cumLossM[lastIdx] - cumLossM[prevPtIdx]));
    const { paceMinPerKm, speedKmh, climbRateMPerHour } = computeSegmentMetrics(
      segDistKm,
      segDurSec,
      segGainM
    );

    segments.push({
      fromPostId: fromPost.id,
      fromPostName: fromPost.name,
      toPostId: nextPost ? `${nextPost.id}-partial` : 'track-end',
      toPostName: nextPost ? `Menuju ${nextPost.name} (Berhenti)` : 'Titik Akhir Rekaman',
      fromElevationM: Math.round(points[prevPtIdx].elevationM || fromPost.elevationM),
      toElevationM: Math.round(points[lastIdx].elevationM),
      elevationGainM: segGainM,
      elevationLossM: segLossM,
      distanceKm: segDistKm,
      cumulativeDistanceKm: cumKm,
      durationSec: segDurSec,
      cumulativeDurationSec: currElapsed,
      paceMinPerKm,
      speedKmh,
      climbRateMPerHour,
      arrivalTimeIso: new Date(baseStartMs + currElapsed * 1000).toISOString(),
      isEstimated: false,
      reached: false,
    });
  }

  return segments;
}

/**
 * Computes proportional Pos-by-Pos splits for manual logbook entries (or tracks without GPS points).
 */
function buildEstimatedPosSplits(
  session: SavedTrackSession,
  posts: HikingPost[]
): PosSegmentReport[] {
  if (posts.length < 2) return [];

  const reachedPosts =
    session.summitReached === false
      ? posts.slice(0, Math.max(2, Math.ceil(posts.length * 0.65)))
      : posts;

  const totalEstMin = Math.max(
    1,
    reachedPosts.reduce((sum, p, i) => (i === 0 ? sum : sum + Math.max(15, p.estimatedMinutesFromPrev)), 0)
  );
  const totalEstKm = Math.max(
    0.1,
    reachedPosts.reduce((sum, p, i) => (i === 0 ? sum : sum + Math.max(0.2, p.distanceFromPrevKm)), 0)
  );
  // If user entered round-trip distance (approx >= 1.6x one-way), allocate ascent distance cleanly
  const ascentDistTotal =
    session.distanceKm > totalEstKm * 1.5 ? Number((session.distanceKm / 2).toFixed(2)) : session.distanceKm;
  const ascentDurationTotal =
    session.distanceKm > totalEstKm * 1.5
      ? Math.round(session.durationSec * 0.6)
      : session.durationSec;

  const baseStartMs = Date.parse(session.startedAt) || Date.now();
  let cumDist = 0;
  let cumSec = 0;

  const segments: PosSegmentReport[] = [];
  for (let i = 1; i < reachedPosts.length; i++) {
    const fromPost = reachedPosts[i - 1];
    const toPost = reachedPosts[i];
    const weightTime = Math.max(15, toPost.estimatedMinutesFromPrev) / totalEstMin;
    const weightDist = Math.max(0.2, toPost.distanceFromPrevKm) / totalEstKm;

    const segDistKm = Number(Math.max(0.1, ascentDistTotal * weightDist).toFixed(2));
    const segDurSec = Math.max(60, Math.round(ascentDurationTotal * weightTime));
    cumDist = Number((cumDist + segDistKm).toFixed(2));
    cumSec += segDurSec;

    const dEle = toPost.elevationM - fromPost.elevationM;
    const elevGainM = dEle > 0 ? dEle : 0;
    const elevLossM = dEle < 0 ? Math.abs(dEle) : 0;
    const { paceMinPerKm, speedKmh, climbRateMPerHour } = computeSegmentMetrics(
      segDistKm,
      segDurSec,
      elevGainM
    );

    segments.push({
      fromPostId: fromPost.id,
      fromPostName: fromPost.name,
      toPostId: toPost.id,
      toPostName: toPost.name,
      fromElevationM: fromPost.elevationM,
      toElevationM: toPost.elevationM,
      elevationGainM: elevGainM,
      elevationLossM: elevLossM,
      distanceKm: segDistKm,
      cumulativeDistanceKm: cumDist,
      durationSec: segDurSec,
      cumulativeDurationSec: cumSec,
      paceMinPerKm,
      speedKmh,
      climbRateMPerHour,
      arrivalTimeIso: new Date(baseStartMs + cumSec * 1000).toISOString(),
      isEstimated: true,
      reached: true,
      isSummit: toPost.isSummit,
    });
  }

  return segments;
}

/**
 * Generates a complete detailed hiking report including Pos-by-Pos splits, pace, speed, climb rate,
 * and hardest/fastest segment highlights for any SavedTrackSession (live GPS, Garmin GPX, or manual).
 */
export function buildSessionPosReport(
  session: SavedTrackSession,
  mountains: MountainInfo[]
): SessionDetailedReport {
  const posts = resolvePostsForSession(session, mountains);

  let segments: PosSegmentReport[] = [];
  if (session.posSplits && session.posSplits.length > 0) {
    segments = session.posSplits;
  } else if (session.points.length >= 2 && posts.length >= 2) {
    segments = buildMeasuredPosSplits(session, posts);
  } else if (posts.length >= 2) {
    segments = buildEstimatedPosSplits(session, posts);
  }

  // Fallback for custom GPX outside Indonesia catalog: split track into 1 km stages
  if (segments.length === 0 && session.points.length >= 2) {
    const pts = session.points;
    const totalPts = pts.length;
    const stageCount = Math.min(5, Math.max(1, Math.round(session.distanceKm)));
    const startMs = Date.parse(session.startedAt) || pts[0].timestamp;
    let cumKm = 0;
    let cumSec = 0;

    for (let s = 0; s < stageCount; s++) {
      const iStart = Math.floor((s / stageCount) * (totalPts - 1));
      const iEnd = Math.floor(((s + 1) / stageCount) * (totalPts - 1));
      let segKm = 0;
      let segGain = 0;
      let segLoss = 0;
      for (let i = iStart + 1; i <= iEnd; i++) {
        segKm += haversineDistanceKm(pts[i - 1], pts[i]);
        const de = pts[i].elevationM - pts[i - 1].elevationM;
        if (de > 0) segGain += de;
        else segLoss += Math.abs(de);
      }
      const segDur = Math.max(1, Math.round(session.durationSec / stageCount));
      cumKm = Number((cumKm + segKm).toFixed(2));
      cumSec += segDur;
      const metrics = computeSegmentMetrics(segKm, segDur, segGain);

      segments.push({
        fromPostId: `stage-${s}`,
        fromPostName: s === 0 ? 'Start' : `Tahap ${s}`,
        toPostId: `stage-${s + 1}`,
        toPostName: s === stageCount - 1 ? 'Finis' : `Tahap ${s + 1}`,
        fromElevationM: Math.round(pts[iStart].elevationM),
        toElevationM: Math.round(pts[iEnd].elevationM),
        elevationGainM: Math.round(segGain),
        elevationLossM: Math.round(segLoss),
        distanceKm: Number(segKm.toFixed(2)),
        cumulativeDistanceKm: cumKm,
        durationSec: segDur,
        cumulativeDurationSec: cumSec,
        paceMinPerKm: metrics.paceMinPerKm,
        speedKmh: metrics.speedKmh,
        climbRateMPerHour: metrics.climbRateMPerHour,
        arrivalTimeIso: new Date(startMs + cumSec * 1000).toISOString(),
        isEstimated: false,
        reached: true,
        isSummit: s === stageCount - 1,
      });
    }
  }

  const totalElevationLossM = segments.reduce((sum, seg) => sum + seg.elevationLossM, 0);
  const overallMetrics = computeSegmentMetrics(
    session.distanceKm,
    session.durationSec,
    session.elevationGainM
  );

  const reachedSegments = segments.filter((s) => s.reached);
  const highestSeg =
    segments.reduce<PosSegmentReport | null>(
      (best, seg) => (!best || seg.toElevationM > best.toElevationM ? seg : best),
      null
    ) ?? null;

  const fastestSegment =
    segments
      .filter((s) => s.paceMinPerKm !== null && s.distanceKm >= 0.1)
      .sort((a, b) => (a.paceMinPerKm ?? Infinity) - (b.paceMinPerKm ?? Infinity))[0] ?? null;

  const steepestSegment =
    segments
      .filter((s) => s.elevationGainM > 0)
      .sort((a, b) => b.elevationGainM - a.elevationGainM)[0] ?? null;

  return {
    sessionId: session.id,
    totalDurationSec: session.durationSec,
    totalDistanceKm: Number(session.distanceKm.toFixed(2)),
    totalElevationGainM: Math.round(session.elevationGainM),
    totalElevationLossM: Math.round(totalElevationLossM),
    avgPaceMinPerKm: overallMetrics.paceMinPerKm,
    avgSpeedKmh: overallMetrics.speedKmh,
    climbRateMPerHour: overallMetrics.climbRateMPerHour,
    highestPostName: highestSeg?.toPostName ?? session.mountainName,
    highestPostElevationM: Math.round(
      Math.max(session.maxElevationM, highestSeg?.toElevationM ?? 0)
    ),
    postsPassedCount: reachedSegments.length > 0 ? reachedSegments.length + 1 : posts.length > 0 ? 1 : 0,
    totalRoutePostsCount: posts.length || segments.length + 1,
    isEstimatedSplits: segments.length > 0 && segments.every((s) => s.isEstimated),
    fastestSegment,
    steepestSegment,
    segments,
  };
}
