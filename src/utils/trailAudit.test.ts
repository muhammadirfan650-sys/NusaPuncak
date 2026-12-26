import test from 'node:test';
import assert from 'node:assert/strict';
import { INDONESIAN_MOUNTAINS } from '../data/mountains';
import {
  alignPostsToTrail,
  buildRealisticTrailPath,
  calculateBearingDegrees,
  haversineDistanceKm,
  resolveMountainBasecamp,
} from './hikingMath';
import { generateOfficialRouteGpx, parseGpxXml } from './garminGpx';
import { buildLocalTopoGeoJson } from './offlineGeoJson';

function angularTurnDegrees(b1: number, b2: number): number {
  const diff = Math.abs(b1 - b2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

test('catalog contains all 16 mountains and 57 basecamps with valid trail topology', () => {
  assert.equal(INDONESIAN_MOUNTAINS.length, 16);

  let totalBasecamps = 0;
  const issues: string[] = [];

  for (const mountain of INDONESIAN_MOUNTAINS) {
    assert.ok(mountain.basecamps.length >= 1, `${mountain.id} must have >= 1 basecamp`);

    // Primary mountain round-trip distance must match basecamps[0]
    assert.ok(
      Math.abs(mountain.totalDistanceRoundTripKm - mountain.basecamps[0].totalDistanceRoundTripKm) <= 0.25,
      `${mountain.id} top-level totalDistanceRoundTripKm (${mountain.totalDistanceRoundTripKm}) != basecamps[0] (${mountain.basecamps[0].totalDistanceRoundTripKm})`
    );

    for (const bc of mountain.basecamps) {
      totalBasecamps++;
      const posts = bc.posts;
      assert.ok(posts.length >= 3, `${bc.id} must have at least 3 posts`);

      // Order & cumulative start at 0
      if (posts[0].order !== 0 || posts[0].cumulativeKm !== 0 || posts[0].distanceFromPrevKm !== 0) {
        issues.push(`${bc.id}: first post must have order=0, cumulativeKm=0, distanceFromPrevKm=0`);
      }

      // Check every consecutive segment
      let prevBearing: number | null = null;
      for (let i = 1; i < posts.length; i++) {
        const prev = posts[i - 1];
        const curr = posts[i];

        if (curr.order !== i) {
          issues.push(`${bc.id} [${i}]: order=${curr.order} expected ${i}`);
        }
        if (curr.cumulativeKm <= prev.cumulativeKm) {
          issues.push(`${bc.id} [${i}]: non-monotonic cumulativeKm (${prev.cumulativeKm} -> ${curr.cumulativeKm})`);
        }
        if (Math.abs(curr.cumulativeKm - (prev.cumulativeKm + curr.distanceFromPrevKm)) > 0.15) {
          issues.push(
            `${bc.id} [${i}]: cumulativeKm (${curr.cumulativeKm}) != prev (${prev.cumulativeKm}) + delta (${curr.distanceFromPrevKm})`
          );
        }

        const straightKm = haversineDistanceKm(prev.coordinates, curr.coordinates);
        if (straightKm < 0.04) {
          issues.push(`${bc.id} [${i}]: overlapping posts (${(straightKm * 1000).toFixed(0)}m apart)`);
        }
        if (curr.distanceFromPrevKm < straightKm * 0.92) {
          issues.push(
            `${bc.id} [${i}] ${curr.name}: distanceFromPrevKm (${curr.distanceFromPrevKm}km) < straightLine (${straightKm.toFixed(2)}km)`
          );
        }

        const bearing = calculateBearingDegrees(prev.coordinates, curr.coordinates);
        if (prevBearing !== null) {
          const turn = angularTurnDegrees(prevBearing, bearing);
          if (turn > 125) {
            issues.push(
              `${bc.id} [${i}] ${curr.name}: extreme backtrack turn (${turn.toFixed(1)} deg)`
            );
          }
        }
        prevBearing = bearing;
      }

      const lastPost = posts[posts.length - 1];
      if (Math.abs(bc.totalDistanceRoundTripKm / 2 - lastPost.cumulativeKm) > 0.3) {
        issues.push(
          `${bc.id}: roundTrip/2 (${(bc.totalDistanceRoundTripKm / 2).toFixed(2)}km) != lastPost.cumulativeKm (${lastPost.cumulativeKm}km)`
        );
      }
    }
  }

  assert.equal(totalBasecamps, 57, `Expected 57 basecamps, got ${totalBasecamps}`);
  assert.deepEqual(issues, [], `Trail integrity anomalies found:\n${issues.join('\n')}`);
});

test('Gunung Gede places Puncak Gede north of Alun-Alun Surya Kencana across all 3 basecamps', () => {
  const gede = INDONESIAN_MOUNTAINS.find((m) => m.id === 'gede');
  assert.ok(gede);
  for (const bc of gede.basecamps) {
    const surken = bc.posts.find((p) => /surya kencana/i.test(p.name));
    const summit = bc.posts.find((p) => p.isSummit);
    assert.ok(surken, `${bc.id} should include Alun-Alun Surya Kencana`);
    assert.ok(summit, `${bc.id} should include a summit post`);
    assert.ok(surken.elevationM < summit.elevationM, `${bc.id} Surya Kencana elev < summit elev`);
    // Puncak Gede true ridge sits north-west (~-6.78988, 106.98319) of Surya Kencana (~-6.7918..-6.7974)
    assert.ok(
      summit.coordinates.lat > surken.coordinates.lat,
      `${bc.id}: Puncak Gede (${summit.coordinates.lat}) must be north of Surya Kencana (${surken.coordinates.lat})`
    );
  }
});

test('single-source synchronization between alignPostsToTrail, GPX export, and Offline Topo GeoJSON', () => {
  const kembang = INDONESIAN_MOUNTAINS.find((m) => m.id === 'kembang');
  assert.ok(kembang);
  const resolved = resolveMountainBasecamp(kembang, 'kembang-blembem');

  // Simulated dense OSM footpath polyline along the verified Blembem ridge
  const osmCoords = [
    resolved.posts[0].coordinates,
    { lat: -7.3282, lng: 109.9852 },
    { lat: -7.3256, lng: 109.9839 },
    { lat: -7.3228, lng: 109.9825 },
    { lat: -7.3198, lng: 109.9814 },
    { lat: -7.31713, lng: 109.98059 },
    { lat: -7.3145, lng: 109.9794 },
    resolved.posts[resolved.posts.length - 1].coordinates,
  ];

  const syncedPosts = alignPostsToTrail(resolved.posts, osmCoords);
  const expectedPath = buildRealisticTrailPath(syncedPosts, osmCoords);

  // 1. GPX Export verification
  const gpxXml = generateOfficialRouteGpx(resolved, osmCoords);
  const parsedGpx = parseGpxXml(gpxXml);

  assert.equal(parsedGpx.waypoints.length, syncedPosts.length);
  for (let i = 0; i < syncedPosts.length; i++) {
    assert.ok(
      Math.abs(parsedGpx.waypoints[i].lat - syncedPosts[i].coordinates.lat) < 1e-5,
      `GPX wpt[${i}] lat mismatch`
    );
    assert.ok(
      Math.abs(parsedGpx.waypoints[i].lng - syncedPosts[i].coordinates.lng) < 1e-5,
      `GPX wpt[${i}] lng mismatch`
    );
  }
  assert.equal(parsedGpx.points.length, expectedPath.length);
  assert.ok(Math.abs(parsedGpx.points[0].lat - expectedPath[0].lat) < 1e-5);
  assert.ok(
    Math.abs(
      parsedGpx.points[parsedGpx.points.length - 1].lat -
        expectedPath[expectedPath.length - 1].lat
    ) < 1e-5
  );

  // 2. Offline Topo GeoJSON verification
  const geojson = buildLocalTopoGeoJson({
    mountain: resolved,
    basecampId: 'kembang-blembem',
    alignedPosts: syncedPosts,
    trailCoords: osmCoords,
    trailSource: 'osm-foot',
    trailDistanceKm: 4.6,
  });

  const trailFeature = geojson.features.find((f) => f.properties.kind === 'trail');
  assert.ok(trailFeature && trailFeature.geometry.type === 'LineString');
  const lineCoords = trailFeature.geometry.coordinates as number[][];
  assert.equal(lineCoords.length, expectedPath.length);
  for (let i = 0; i < expectedPath.length; i++) {
    assert.ok(Math.abs(lineCoords[i][1] - expectedPath[i].lat) < 1e-5);
    assert.ok(Math.abs(lineCoords[i][0] - expectedPath[i].lng) < 1e-5);
  }

  const postFeatures = geojson.features.filter((f) => f.properties.kind === 'post');
  assert.equal(postFeatures.length, syncedPosts.length);
  for (let i = 0; i < syncedPosts.length; i++) {
    const pt = postFeatures[i].geometry.coordinates as number[];
    assert.ok(Math.abs(pt[1] - syncedPosts[i].coordinates.lat) < 1e-5);
    assert.ok(Math.abs(pt[0] - syncedPosts[i].coordinates.lng) < 1e-5);
  }
});

test('key Indonesian trails include complete official Pos sequences and Camp Areas', () => {
  const findBc = (mId: string, bcId: string) => {
    const m = INDONESIAN_MOUNTAINS.find((x) => x.id === mId);
    assert.ok(m, `Missing mountain ${mId}`);
    const bc = m.basecamps.find((b) => b.id === bcId);
    assert.ok(bc, `Missing basecamp ${bcId}`);
    return bc;
  };

  // Slamet Bambangan must include full Pos 1 through Pos 9
  const slametBmb = findBc('slamet', 'slamet-bambangan');
  for (let posNum = 1; posNum <= 9; posNum++) {
    assert.ok(
      slametBmb.posts.some((p) => new RegExp(`Pos ${posNum}\\b`, 'i').test(p.name)),
      `slamet-bambangan missing Pos ${posNum}`
    );
  }

  // Kembang Blembem must include Istana Katak, Kandang Celeng, Pos 1-3, Bongkeng Sunrise Camp
  const kembangBlm = findBc('kembang', 'kembang-blembem');
  assert.ok(kembangBlm.posts.some((p) => /istana katak/i.test(p.name)));
  assert.ok(kembangBlm.posts.some((p) => /kandang celeng/i.test(p.name)));
  assert.ok(kembangBlm.posts.some((p) => /bongkeng/i.test(p.name) && p.isCampRecommended));

  // Kembang Lengkong must include Pos 1 Gerbang Ndeles through Pos 5 Sri Kumbang Camp
  const kembangLgk = findBc('kembang', 'kembang-lengkong');
  for (let posNum = 1; posNum <= 5; posNum++) {
    assert.ok(
      kembangLgk.posts.some((p) => new RegExp(`Pos ${posNum}\\b`, 'i').test(p.name)),
      `kembang-lengkong missing Pos ${posNum}`
    );
  }
  assert.ok(kembangLgk.posts.some((p) => /sri kumbang/i.test(p.name) && p.isCampRecommended));

  // Latimojong Karangan must include Pos 1 through Pos 7
  const latimojongKrg = findBc('latimojong', 'latimojong-karangan');
  for (let posNum = 1; posNum <= 7; posNum++) {
    assert.ok(
      latimojongKrg.posts.some((p) => new RegExp(`Pos ${posNum}\\b`, 'i').test(p.name)),
      `latimojong-karangan missing Pos ${posNum}`
    );
  }

  // Lawu Candi Cetho must include Pos 1-5 including Gupak Menjangan & Bulak Peperangan
  const lawuCetho = findBc('lawu', 'lawu-cetho');
  for (let posNum = 1; posNum <= 5; posNum++) {
    assert.ok(
      lawuCetho.posts.some((p) => new RegExp(`Pos ${posNum}\\b`, 'i').test(p.name)),
      `lawu-cetho missing Pos ${posNum}`
    );
  }
  assert.ok(lawuCetho.posts.some((p) => /gupak menjangan/i.test(p.name) && p.isCampRecommended));
  assert.ok(lawuCetho.posts.some((p) => /bulak peperangan/i.test(p.name) && p.isCampRecommended));

  // Gede Cibodas must include Kandang Batu, Kandang Badak, and Surya Kencana
  const gedeCbd = findBc('gede', 'gede-cibodas');
  assert.ok(gedeCbd.posts.some((p) => /kandang batu/i.test(p.name) && p.isCampRecommended));
  assert.ok(gedeCbd.posts.some((p) => /kandang badak/i.test(p.name) && p.isCampRecommended));
  assert.ok(gedeCbd.posts.some((p) => /surya kencana/i.test(p.name) && p.isCampRecommended));
});

