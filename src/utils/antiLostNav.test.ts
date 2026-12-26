import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackBackPath,
  createPersonalWaypoint,
  detectNearbyJunction,
  evaluateTrackBackStatus,
  formatDistanceCompact,
  getRelativeTurnGuidance,
  rotateScreenDelta,
  shortestAngleDeltaDeg,
  smoothCompassHeading,
} from './antiLostNav';
import { TrackPoint, TrailJunctionWarning } from '../types/hiking';

test('shortestAngleDeltaDeg handles 359° to 0° circular wrap-around accurately', () => {
  assert.equal(shortestAngleDeltaDeg(350, 10), 20);
  assert.equal(shortestAngleDeltaDeg(10, 350), -20);
  assert.equal(shortestAngleDeltaDeg(0, 180), 180);
  assert.equal(shortestAngleDeltaDeg(90, 90), 0);
});

test('smoothCompassHeading dampens jitter and wraps smoothly across North', () => {
  const stepped = smoothCompassHeading(355, 5, 0.5);
  assert.equal(Math.round(stepped), 0);
  // Micro-jitter under 1.2° is suppressed
  assert.equal(smoothCompassHeading(120, 120.8, 0.3), 120);
});

test('getRelativeTurnGuidance classifies straight, slight turns, sharp turns, and u-turn', () => {
  assert.equal(getRelativeTurnGuidance(100, 110).direction, 'straight');
  assert.equal(getRelativeTurnGuidance(100, 135).direction, 'slight-right');
  assert.equal(getRelativeTurnGuidance(100, 185).direction, 'right');
  assert.equal(getRelativeTurnGuidance(100, 65).direction, 'slight-left');
  assert.equal(getRelativeTurnGuidance(100, 15).direction, 'left');
  assert.equal(getRelativeTurnGuidance(10, 195).direction, 'u-turn');
});

test('rotateScreenDelta transforms drag deltas properly when map is rotated 90°', () => {
  // If map visual is rotated -90° (heading East = 90°), dragging right (+10, 0) in screen space
  // maps to world delta (0, +10) so panning moves naturally with the rotated canvas.
  const res = rotateScreenDelta(10, 0, -90);
  assert.ok(Math.abs(res.dx) < 0.001);
  assert.ok(Math.abs(res.dy - 10) < 0.001);
});

test('buildTrackBackPath reverses breadcrumbs and evaluateTrackBackStatus guides back to start', () => {
  const recorded: TrackPoint[] = [
    { lat: -7.5000, lng: 110.0000, elevationM: 1800, timestamp: 1000 },
    { lat: -7.4995, lng: 110.0000, elevationM: 1850, timestamp: 2000 },
    { lat: -7.4990, lng: 110.0000, elevationM: 1900, timestamp: 3000 },
    { lat: -7.4985, lng: 110.0000, elevationM: 1950, timestamp: 4000 },
  ];

  const path = buildTrackBackPath(recorded);
  assert.equal(path.length, 4);
  // First point of return path is where hiker currently is; last point is hike start
  assert.equal(path[0].lat, -7.4985);
  assert.equal(path[path.length - 1].lat, -7.5);

  const statusAtTop = evaluateTrackBackStatus({ lat: -7.4985, lng: 110.0 }, path);
  assert.equal(statusAtTop.active, true);
  assert.equal(statusAtTop.arrivedAtStart, false);
  // Walking back south toward -7.5000 => bearing ~180° (Selatan)
  assert.ok(statusAtTop.bearingToReturnDeg >= 170 && statusAtTop.bearingToReturnDeg <= 190);
  assert.equal(statusAtTop.compassToReturn, 'Selatan');
  assert.ok(statusAtTop.remainingDistanceKm > 0.1);

  const statusAtStart = evaluateTrackBackStatus({ lat: -7.5, lng: 110.0 }, path);
  assert.equal(statusAtStart.arrivedAtStart, true);
  assert.equal(statusAtStart.progressPercent, 100);
});

test('detectNearbyJunction triggers within 120m radius and ignores distant forks', () => {
  const junctions: TrailJunctionWarning[] = [
    {
      id: 'j-1',
      mountainId: 'gede',
      basecampIds: ['gede-gunungputri'],
      anchorPostId: 'gede-gp-p4',
      name: 'Simpang Maleber',
      riskLevel: 'tinggi',
      correctDirectionAscent: 'Ambil cabang kanan ke Surya Kencana',
      correctDirectionDescent: 'Ambil jalur turun ke Buntut Lutung',
      wrongTurnHazard: 'Cabang kiri mengarah ke jalur ilegal Maleber',
      coordinates: { lat: -6.7900, lng: 106.9900 },
      elevationM: 2737,
    },
  ];

  const near = detectNearbyJunction({ lat: -6.7905, lng: 106.9900 }, junctions, 120);
  assert.ok(near);
  assert.equal(near.isWithinAlertRadius, true);
  assert.ok(near.distanceMeters < 120);

  const far = detectNearbyJunction({ lat: -6.7950, lng: 106.9900 }, junctions, 120);
  assert.ok(far);
  assert.equal(far.isWithinAlertRadius, false);
});

test('createPersonalWaypoint validates label length and produces structured offline pin', () => {
  const bad = createPersonalWaypoint({
    mountainId: 'semeru',
    basecampId: 'semeru-ranupani',
    category: 'tenda',
    label: ' ',
    coordinates: { lat: -8.01, lng: 112.92 },
    elevationM: 2390,
  });
  assert.equal(bad.ok, false);

  const good = createPersonalWaypoint({
    mountainId: 'semeru',
    basecampId: 'semeru-ranupani',
    category: 'tenda',
    label: 'Tenda Ranu Kumbolo',
    note: 'Dekat shelter barat',
    coordinates: { lat: -8.0123456, lng: 112.9234567 },
    elevationM: 2390.4,
  });
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.waypoint.label, 'Tenda Ranu Kumbolo');
    assert.equal(good.waypoint.elevationM, 2390);
    assert.equal(good.waypoint.category, 'tenda');
  }
  assert.equal(formatDistanceCompact(85), '85 m');
  assert.equal(formatDistanceCompact(1450), '1.45 km');
});
