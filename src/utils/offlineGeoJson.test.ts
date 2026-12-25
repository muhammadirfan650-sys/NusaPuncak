import test from 'node:test';
import assert from 'node:assert/strict';
import { INDONESIAN_MOUNTAINS } from '../data/mountains';
import { GeoJsonContourFeature } from '../types/hiking';
import { resolveMountainBasecamp } from './hikingMath';
import { buildLocalTopoGeoJson } from './offlineGeoJson';

test('buildLocalTopoGeoJson generates valid RFC 7946 GeoJSON with real contour LineStrings, trail, and Pos points', () => {
  const merbabu = resolveMountainBasecamp(
    INDONESIAN_MOUNTAINS.find((m) => m.id === 'merbabu')!,
    'merbabu-suwanting'
  );

  const geojson = buildLocalTopoGeoJson({
    mountain: merbabu,
    basecampId: 'merbabu-suwanting',
    alignedPosts: merbabu.posts,
    trailCoords: merbabu.posts.map((p) => p.coordinates),
    trailSource: 'direct-guide',
    trailDistanceKm: 5.5,
  });

  assert.equal(geojson.type, 'FeatureCollection');
  assert.equal(geojson.properties.mountainId, 'merbabu');
  assert.equal(geojson.properties.basecampId, 'merbabu-suwanting');
  assert.ok(geojson.properties.contourIntervalM >= 50);

  const contours = geojson.features.filter(
    (f): f is GeoJsonContourFeature => f.properties.kind === 'contour'
  );
  const trails = geojson.features.filter((f) => f.properties.kind === 'trail');
  const posts = geojson.features.filter((f) => f.properties.kind === 'post');

  assert.ok(contours.length >= 8, `Expected >= 8 real contour LineStrings, got ${contours.length}`);
  assert.equal(trails.length, 1);
  assert.equal(posts.length, merbabu.posts.length);

  // Validate RFC 7946 [lng, lat] coordinates for every contour feature
  for (const c of contours) {
    assert.equal(c.geometry.type, 'LineString');
    assert.ok(c.geometry.coordinates.length >= 2);
    for (const [lng, lat] of c.geometry.coordinates) {
      assert.ok(lng > 95 && lng < 141, `Invalid Indonesia longitude: ${lng}`);
      assert.ok(lat > -11 && lat < 6, `Invalid Indonesia latitude: ${lat}`);
    }
    assert.equal(typeof c.properties.elevationM, 'number');
  }

  // Ensure JSON round-trip works cleanly for localStorage offline pack persistence
  const serialized = JSON.stringify(geojson);
  const parsed = JSON.parse(serialized);
  assert.equal(parsed.features.length, geojson.features.length);
});
