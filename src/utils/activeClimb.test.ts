import test from 'node:test';
import assert from 'node:assert/strict';
import { INDONESIAN_MOUNTAINS } from '../data/mountains';
import { computeActiveClimbSnapshot, estimateNaismithMinutes } from './activeClimb';
import { evaluateTrailPosition, interpolateTrailProgress, resolveMountainBasecamp } from './hikingMath';

test('estimateNaismithMinutes computes realistic alpine walking time', () => {
  assert.equal(estimateNaismithMinutes(0, 0), 0);
  // 1.6 km horizontal (~30 min) + 250m ascent (~30 min) = ~60 min
  const est = estimateNaismithMinutes(1.6, 250);
  assert.ok(est >= 55 && est <= 65, `Expected ~60 min, got ${est}`);
});

test('computeActiveClimbSnapshot tracks remaining summit elevation, passed posts, and upcoming water/camp', () => {
  const semeru = resolveMountainBasecamp(
    INDONESIAN_MOUNTAINS.find((m) => m.id === 'semeru')!,
    'semeru-ranupani'
  );
  const mid = interpolateTrailProgress(semeru.posts, 0.35);
  const trailPos = evaluateTrailPosition(mid.coordinates, semeru.posts);

  const snapshot = computeActiveClimbSnapshot({
    mountain: semeru,
    hikerCoords: mid.coordinates,
    hikerElevationM: mid.elevationM,
    distanceTrackedKm: mid.cumulativeKm,
    elapsedSeconds: 7200,
    trailPosition: trailPos,
  });

  assert.ok(snapshot.remainingElevationToSummitM > 1000);
  assert.ok(snapshot.remainingKmToSummit > 8);
  assert.ok(snapshot.passedPostIds.length >= 2);
  assert.ok(snapshot.etaMinutesToNextPost !== null && snapshot.etaMinutesToNextPost > 0);
  assert.ok(snapshot.etaMinutesToSummit > 120);
  // Ranu Kumbolo or Kalimati has water & camp ahead of 35% progress
  assert.ok(snapshot.nextWaterPost !== null);
  assert.ok(snapshot.nextCampPost !== null);
  assert.ok(snapshot.paceKmPerHour !== null && snapshot.paceKmPerHour > 0);
});

test('computeActiveClimbSnapshot reports zero remaining elevation at summit', () => {
  const prau = resolveMountainBasecamp(
    INDONESIAN_MOUNTAINS.find((m) => m.id === 'prau')!,
    'prau-patakbanteng'
  );
  const summit = prau.posts[prau.posts.length - 1];
  const trailPos = evaluateTrailPosition(summit.coordinates, prau.posts);

  const snapshot = computeActiveClimbSnapshot({
    mountain: prau,
    hikerCoords: summit.coordinates,
    hikerElevationM: summit.elevationM,
    distanceTrackedKm: summit.cumulativeKm,
    elapsedSeconds: 9000,
    trailPosition: trailPos,
  });

  assert.equal(snapshot.remainingElevationToSummitM, 0);
  assert.equal(snapshot.remainingKmToSummit, 0);
  assert.equal(snapshot.nextWaterPost, null);
  assert.equal(snapshot.passedPostIds.length, prau.posts.length);
});

test('computeActiveClimbSnapshot reverses target, post order, and ETA in Mode Turun (descent)', () => {
  const merbabu = resolveMountainBasecamp(
    INDONESIAN_MOUNTAINS.find((m) => m.id === 'merbabu')!,
    'merbabu-suwanting'
  );
  const summit = merbabu.posts[merbabu.posts.length - 1];
  const basecamp = merbabu.posts[0];
  const trailPos = evaluateTrailPosition(summit.coordinates, merbabu.posts, 0.06, null, 'turun');

  const snapshot = computeActiveClimbSnapshot({
    mountain: merbabu,
    hikerCoords: summit.coordinates,
    hikerElevationM: summit.elevationM,
    distanceTrackedKm: 0.2,
    elapsedSeconds: 300,
    trailPosition: trailPos,
    direction: 'turun',
  });

  assert.equal(snapshot.direction, 'turun');
  assert.equal(snapshot.destinationLabel, 'Basecamp');
  assert.equal(snapshot.targetPost.id, basecamp.id);
  assert.equal(snapshot.orderedPosts[0].id, summit.id);
  assert.equal(snapshot.orderedPosts[snapshot.orderedPosts.length - 1].id, basecamp.id);
  assert.ok(snapshot.remainingElevationToTargetM > 1000);
  assert.ok(snapshot.remainingKmToTarget > 3);
  assert.ok(snapshot.etaMinutesToTarget > 60);
  assert.equal(trailPos.nextPost?.id, merbabu.posts[merbabu.posts.length - 2].id);
});

