import test from 'node:test';
import assert from 'node:assert/strict';
import { INDONESIAN_MOUNTAINS } from '../data/mountains';
import {
  assessHypothermiaRisk,
  bearingToCompassLabel,
  buildDefaultLogistics,
  buildSosMessage,
  calculateBearingDegrees,
  calculateElevationProfileStats,
  calculateLogisticsSummary,
  estimateSummitTemperatureC,
  evaluateTrailPosition,
  formatCoordinateDMS,
  generateGpxXml,
  haversineDistanceKm,
  interpolateTrailProgress,
  resolveMountainBasecamp,
} from './hikingMath';

test('INDONESIAN_MOUNTAINS covers 16 mountains including complete Jateng & Wonosobo catalog and basecamps', () => {
  assert.equal(INDONESIAN_MOUNTAINS.length, 16);
  const islands = new Set(INDONESIAN_MOUNTAINS.map((m) => m.island));
  assert.ok(islands.has('Jawa'));
  assert.ok(islands.has('Sumatera'));
  assert.ok(islands.has('Bali'));
  assert.ok(islands.has('Nusa Tenggara'));
  assert.ok(islands.has('Sulawesi'));

  // Verify all 6 famous Wonosobo mountains + Andong exist
  const ids = new Set(INDONESIAN_MOUNTAINS.map((m) => m.id));
  for (const requiredId of ['prau', 'sindoro', 'sumbing', 'kembang', 'bismo', 'pakuwaja', 'andong', 'slamet', 'merbabu', 'lawu']) {
    assert.ok(ids.has(requiredId), `Missing required mountain: ${requiredId}`);
  }

  // Verify specific user-requested basecamp expansions
  const slamet = INDONESIAN_MOUNTAINS.find((m) => m.id === 'slamet')!;
  assert.equal(slamet.elevationM, 3432);
  assert.ok(slamet.basecamps.some((b) => b.id === 'slamet-kaligua'));

  const sumbing = INDONESIAN_MOUNTAINS.find((m) => m.id === 'sumbing')!;
  assert.equal(sumbing.basecamps.length, 9);

  const merbabu = INDONESIAN_MOUNTAINS.find((m) => m.id === 'merbabu')!;
  assert.equal(merbabu.basecamps.length, 5);
  assert.ok(merbabu.basecamps.some((b) => b.id === 'merbabu-cuntel'));

  const sindoro = INDONESIAN_MOUNTAINS.find((m) => m.id === 'sindoro')!;
  assert.equal(sindoro.basecamps.length, 4);
  assert.ok(sindoro.basecamps.some((b) => b.id === 'sindoro-bansari'));

  const prau = INDONESIAN_MOUNTAINS.find((m) => m.id === 'prau')!;
  assert.equal(prau.basecamps.length, 7);
  assert.ok(prau.basecamps.some((b) => b.id === 'prau-pranten'));

  for (const m of INDONESIAN_MOUNTAINS) {
    assert.ok(m.basecamps.length >= 2, `${m.name} must have at least 2 basecamps`);
    for (const bc of m.basecamps) {
      assert.ok(bc.posts.length >= 4, `${m.name} (${bc.name}) must have at least 4 posts`);
      assert.ok(bc.basecampContact.phone.length > 0);
      assert.ok(bc.totalDistanceRoundTripKm > 0);
    }
  }
});

test('resolveMountainBasecamp switches posts, route metadata, and water-aware logistics cleanly', () => {
  const merbabu = INDONESIAN_MOUNTAINS.find((m) => m.id === 'merbabu')!;
  const selo = resolveMountainBasecamp(merbabu, 'merbabu-selo');
  const wekas = resolveMountainBasecamp(merbabu, 'merbabu-wekas');

  assert.equal(selo.mainRoute, 'Jalur Genting / Selo');
  assert.equal(selo.hasWaterOnTrail, false);
  assert.equal(wekas.mainRoute, 'Jalur Wekas');
  assert.equal(wekas.hasWaterOnTrail, true);
  assert.notEqual(selo.posts[0].name, wekas.posts[0].name);

  const seloLogistics = buildDefaultLogistics(selo, 2, 2);
  const wekasLogistics = buildDefaultLogistics(wekas, 2, 2);
  const seloWater = seloLogistics.find((i) => i.id === 'item-air')!;
  const wekasWater = wekasLogistics.find((i) => i.id === 'item-air')!;
  assert.equal(seloWater.quantity, 4);
  assert.equal(wekasWater.quantity, 3);

  // Unknown basecamp ID falls back safely to first basecamp
  const fallback = resolveMountainBasecamp(merbabu, 'non-existent');
  assert.equal(fallback.activeBasecamp?.id, merbabu.basecamps[0].id);
});

test('haversineDistanceKm returns zero for identical coordinates and accurate km for Semeru span', () => {
  const p = { lat: -8.0155, lng: 112.9468 };
  assert.equal(haversineDistanceKm(p, p), 0);

  const summit = { lat: -8.1077, lng: 112.9224 };
  const dist = haversineDistanceKm(p, summit);
  assert.ok(dist > 10 && dist < 12, `Expected ~10.6km straight-line distance, got ${dist}`);
});

test('calculateElevationProfileStats computes ascent, min/max elevation, and total time', () => {
  const merbabu = INDONESIAN_MOUNTAINS.find((m) => m.id === 'merbabu')!;
  const stats = calculateElevationProfileStats(merbabu.posts);
  assert.equal(stats.minElevationM, 1800);
  assert.equal(stats.maxElevationM, 3145);
  assert.equal(stats.totalAscentM, 1345);
  assert.equal(stats.totalDescentM, 0);
  assert.ok(stats.totalEstimatedMinutes > 200);
});

test('evaluateTrailPosition identifies nearest post, deviation meters, compass bearing, and off-track guidance', () => {
  const prau = INDONESIAN_MOUNTAINS.find((m) => m.id === 'prau')!;
  const onTrack = evaluateTrailPosition(prau.posts[2].coordinates, prau.posts);
  assert.equal(onTrack.nearestPost.id, prau.posts[2].id);
  assert.equal(onTrack.nextPost?.id, prau.posts[3].id);
  assert.equal(onTrack.isOffTrack, false);
  assert.equal(onTrack.deviationMeters, 0);
  assert.ok(onTrack.trailProgressPercent > 20 && onTrack.trailProgressPercent < 80);
  assert.ok(onTrack.compassToNextPost !== null);

  const farAway = evaluateTrailPosition(
    { lat: prau.posts[2].coordinates.lat + 0.02, lng: prau.posts[2].coordinates.lng + 0.02 },
    prau.posts,
    0.25
  );
  assert.equal(farAway.isOffTrack, true);
  assert.ok(farAway.deviationMeters > 1000);
  assert.equal(farAway.compassToTrail, 'Barat');

  // Verify bearing helper directly
  assert.equal(
    bearingToCompassLabel(calculateBearingDegrees({ lat: -7.2, lng: 109.9 }, { lat: -7.1, lng: 109.9 })),
    'Utara'
  );
  assert.equal(
    bearingToCompassLabel(calculateBearingDegrees({ lat: -7.2, lng: 109.9 }, { lat: -7.2, lng: 110.0 })),
    'Timur'
  );
});

test('interpolateTrailProgress walks smoothly from basecamp to summit', () => {
  const rinjani = INDONESIAN_MOUNTAINS.find((m) => m.id === 'rinjani')!;
  const start = interpolateTrailProgress(rinjani.posts, 0);
  const mid = interpolateTrailProgress(rinjani.posts, 0.5);
  const end = interpolateTrailProgress(rinjani.posts, 1);

  assert.equal(start.elevationM, rinjani.posts[0].elevationM);
  assert.equal(end.elevationM, rinjani.posts[rinjani.posts.length - 1].elevationM);
  assert.ok(mid.elevationM > start.elevationM && mid.elevationM < end.elevationM);
});

test('estimateSummitTemperatureC and assessHypothermiaRisk calculate lapse rate and cold risk', () => {
  const summitTemp = estimateSummitTemperatureC(18, 1800, 3676);
  assert.ok(summitTemp < 7 && summitTemp > 5, `Expected ~5.8C, got ${summitTemp}`);

  const extreme = assessHypothermiaRisk(1, 35, 70);
  assert.equal(extreme.risk, 'Ekstrem');

  const mild = assessHypothermiaRisk(16, 8, 10);
  assert.equal(mild.risk, 'Rendah');
});

test('calculateLogisticsSummary aggregates weights and per-hiker recommendations', () => {
  const semeru = INDONESIAN_MOUNTAINS.find((m) => m.id === 'semeru')!;
  const items = buildDefaultLogistics(semeru, 2, 3);
  const summary = calculateLogisticsSummary(items, 2, 3, semeru.elevationM);

  assert.equal(summary.totalCount, items.length);
  assert.ok(summary.totalWeightKg > 8);
  assert.equal(summary.recommendedWaterLitersTotal, 21);
  assert.equal(summary.recommendedCaloriesPerHikerPerDay, 3400);
});

test('formatCoordinateDMS, buildSosMessage, and generateGpxXml produce valid field formats', () => {
  assert.match(formatCoordinateDMS(-8.1077, true), /8°06'.*LS/);
  assert.match(formatCoordinateDMS(112.9224, false), /112°55'.*BT/);

  const semeru = INDONESIAN_MOUNTAINS[0];
  const sos = buildSosMessage({
    mountain: semeru,
    condition: 'Hipotermia',
    coordinates: { lat: -8.0812, lng: 112.9212 },
    elevationM: 2700,
    nearestPostName: 'Kalimati',
    hikerName: 'Raka',
    partySize: 3,
    note: 'Membutuhkan selimut termal di tenda barat',
  });
  assert.ok(sos.includes('Hipotermia'));
  assert.ok(sos.includes('Gunung Semeru'));
  assert.ok(sos.includes('2700 mdpl'));

  const gpx = generateGpxXml(semeru.name, semeru.mainRoute, [
    { lat: -8.0155, lng: 112.9468, elevationM: 2114, timestamp: 1700000000000 },
  ]);
  assert.ok(gpx.includes('<gpx version="1.1"'));
  assert.ok(gpx.includes('<ele>2114</ele>'));
});
