import test from 'node:test';
import assert from 'node:assert/strict';
import { INDONESIAN_MOUNTAINS } from '../data/mountains';
import {
  calculateHistoryStats,
  generateOfficialRouteGpx,
  matchMountainByCoordinates,
  parseGpxXml,
} from './garminGpx';
import { classifyHeartRateZone, parseHeartRateMeasurement } from './bluetoothHr';

test('generateOfficialRouteGpx outputs valid Garmin GPX 1.1 with waypoints and interpolated track', () => {
  const prau = INDONESIAN_MOUNTAINS.find((m) => m.id === 'prau')!;
  const xml = generateOfficialRouteGpx(prau);

  assert.ok(xml.includes('xmlns="http://www.topografix.com/GPX/1/1"'));
  assert.ok(xml.includes('<sym>Trail Head</sym>'));
  assert.ok(xml.includes('<sym>Summit</sym>'));
  for (const post of prau.posts) {
    assert.ok(xml.includes(post.name), `Missing waypoint for ${post.name}`);
  }
  const parsedBack = parseGpxXml(xml);
  assert.ok(parsedBack.points.length >= prau.posts.length);
  assert.ok(parsedBack.distanceKm > 0);
});

test('parseGpxXml extracts Garmin track distance, elevation gain, duration, and average HR', () => {
  const sampleGarminGpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Garmin Forerunner 165" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>Gunung Prau Morning Summit</name>
    <trkseg>
      <trkpt lat="-7.206500" lon="109.914200">
        <ele>1950</ele>
        <time>2026-08-17T03:00:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>128</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
      <trkpt lat="-7.197000" lon="109.918000">
        <ele>2280</ele>
        <time>2026-08-17T04:00:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>152</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
      <trkpt lat="-7.187500" lon="109.922500">
        <ele>2565</ele>
        <time>2026-08-17T05:00:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>146</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
    </trkseg>
  </trk>
</gpx>`;

  const parsed = parseGpxXml(sampleGarminGpx);
  assert.equal(parsed.name, 'Gunung Prau Morning Summit');
  assert.equal(parsed.points.length, 3);
  assert.equal(parsed.durationSec, 7200);
  assert.equal(parsed.elevationGainM, 615);
  assert.equal(parsed.maxElevationM, 2565);
  assert.equal(parsed.avgHeartRateBpm, 142);
  assert.ok(parsed.distanceKm > 2.0 && parsed.distanceKm < 3.5);

  const matched = matchMountainByCoordinates(parsed.points[0], INDONESIAN_MOUNTAINS);
  assert.equal(matched?.id, 'prau');
});

test('parseGpxXml rejects invalid XML cleanly', () => {
  assert.throws(() => parseGpxXml('<html>not a gpx</html>'), /bukan format GPX/);
  assert.throws(() => parseGpxXml('<gpx><trk><trkseg></trkseg></trk></gpx>'), /minimal 2 titik/);
});

test('parseHeartRateMeasurement handles 8-bit and 16-bit BLE GATT payloads and classifies HR zones', () => {
  const buf8 = new ArrayBuffer(2);
  const view8 = new DataView(buf8);
  view8.setUint8(0, 0x00); // 8-bit format
  view8.setUint8(1, 138);
  assert.equal(parseHeartRateMeasurement(view8), 138);

  const buf16 = new ArrayBuffer(3);
  const view16 = new DataView(buf16);
  view16.setUint8(0, 0x01); // 16-bit format
  view16.setUint16(1, 174, true);
  assert.equal(parseHeartRateMeasurement(view16), 174);

  assert.equal(classifyHeartRateZone(105).zone, 1);
  assert.equal(classifyHeartRateZone(125).zone, 2);
  assert.equal(classifyHeartRateZone(145).zone, 3);
  assert.equal(classifyHeartRateZone(165).zone, 4);
  assert.equal(classifyHeartRateZone(180).zone, 5);
});

test('calculateHistoryStats aggregates trips, unique summits, distance, elevation gain, and highest peak', () => {
  const stats = calculateHistoryStats([
    {
      id: '1',
      mountainId: 'prau',
      mountainName: 'Gunung Prau',
      routeName: 'Via Patak Banteng',
      startedAt: '2026-06-01T05:00:00Z',
      durationSec: 18000,
      distanceKm: 7.4,
      elevationGainM: 820,
      maxElevationM: 2565,
      points: [],
      source: 'manual',
      summitReached: true,
    },
    {
      id: '2',
      mountainId: 'sumbing',
      mountainName: 'Gunung Sumbing',
      routeName: 'Via Garung',
      startedAt: '2026-07-12T05:00:00Z',
      durationSec: 36000,
      distanceKm: 13.6,
      elevationGainM: 1890,
      maxElevationM: 3371,
      points: [],
      source: 'garmin-gpx',
      summitReached: true,
    },
    {
      id: '3',
      mountainId: 'prau',
      mountainName: 'Gunung Prau',
      routeName: 'Via Dieng Kulon',
      startedAt: '2026-08-01T05:00:00Z',
      durationSec: 14400,
      distanceKm: 6.2,
      elevationGainM: 610,
      maxElevationM: 2400,
      points: [],
      source: 'live-gps',
      summitReached: false,
    },
  ]);

  assert.equal(stats.totalHikes, 3);
  assert.equal(stats.uniqueMountainsCount, 2);
  assert.equal(stats.summitReachedCount, 2);
  assert.equal(stats.totalDistanceKm, 27.2);
  assert.equal(stats.totalElevationGainM, 3320);
  assert.equal(stats.highestElevationM, 3371);
  assert.equal(stats.highestMountainName, 'Gunung Sumbing');
});

test('parseGpxXml extracts <wpt> waypoints and matchMountainAndBasecampByGpx matches exact basecamp', async () => {
  const { matchMountainAndBasecampByGpx } = await import('./garminGpx');
  const gpxWithWaypoints = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MountBlanc" xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="-7.484100" lon="110.405500"><ele>1370</ele><name>Basecamp Suwanting</name></wpt>
  <wpt lat="-7.454900" lon="110.440400"><ele>3145</ele><name>Puncak Kenteng Songo</name></wpt>
  <trk><name>Merbabu Suwanting Test</name><trkseg>
    <trkpt lat="-7.484100" lon="110.405500"><ele>1370</ele><time>2026-08-17T01:00:00Z</time></trkpt>
    <trkpt lat="-7.469000" lon="110.422000"><ele>2350</ele><time>2026-08-17T03:00:00Z</time></trkpt>
    <trkpt lat="-7.454900" lon="110.440400"><ele>3145</ele><time>2026-08-17T05:00:00Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

  const parsed = parseGpxXml(gpxWithWaypoints);
  assert.equal(parsed.waypoints.length, 2);
  assert.equal(parsed.waypoints[0].name, 'Basecamp Suwanting');

  const match = matchMountainAndBasecampByGpx(parsed.points, INDONESIAN_MOUNTAINS);
  assert.equal(match?.mountain.id, 'merbabu');
  assert.equal(match?.basecamp.id, 'merbabu-suwanting');
});

