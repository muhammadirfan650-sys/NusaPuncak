import assert from 'node:assert/strict';
import test from 'node:test';
import { INDONESIAN_MOUNTAINS } from '../data/mountains';
import { SavedTrackSession, TrackPoint } from '../types/hiking';
import { interpolateTrailProgress, resolveMountainBasecamp } from './hikingMath';
import {
  buildSessionPosReport,
  formatPaceMinPerKm,
  formatSegmentDuration,
} from './hikingReport';

test('buildSessionPosReport computes measured Pos-by-Pos splits for full GPS track', () => {
  const lawuBase = INDONESIAN_MOUNTAINS.find((m) => m.id === 'lawu')!;
  const lawuCetho = resolveMountainBasecamp(lawuBase, 'lawu-cetho');
  const startMs = Date.parse('2026-06-15T05:00:00.000Z');
  const totalSec = 5 * 3600 + 20 * 60; // 5h 20m

  const points: TrackPoint[] = [];
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const interp = interpolateTrailProgress(lawuCetho.posts, frac);
    points.push({
      lat: interp.coordinates.lat,
      lng: interp.coordinates.lng,
      elevationM: interp.elevationM,
      timestamp: startMs + Math.round(frac * totalSec * 1000),
    });
  }

  const session: SavedTrackSession = {
    id: 'test-lawu-1',
    mountainId: 'lawu',
    basecampId: 'lawu-cetho',
    mountainName: lawuCetho.name,
    routeName: lawuCetho.mainRoute,
    startedAt: new Date(startMs).toISOString(),
    durationSec: totalSec,
    distanceKm: 9.8,
    elevationGainM: 1775,
    maxElevationM: 3265,
    points,
    source: 'live-gps',
    summitReached: true,
  };

  const report = buildSessionPosReport(session, INDONESIAN_MOUNTAINS);
  assert.equal(report.isEstimatedSplits, false);
  assert.equal(report.segments.length, lawuCetho.posts.length - 1);
  assert.equal(report.segments[0].fromPostName, 'Basecamp Candi Cetho');
  assert.equal(report.segments[report.segments.length - 1].isSummit, true);
  assert.ok(report.avgPaceMinPerKm !== null && report.avgPaceMinPerKm > 0);
  assert.ok(report.avgSpeedKmh !== null && report.avgSpeedKmh > 0);
  assert.ok(report.climbRateMPerHour !== null && report.climbRateMPerHour > 100);
  assert.ok(report.segments.every((s) => s.durationSec > 0 && s.distanceKm > 0));
});

test('buildSessionPosReport handles partial mid-trail GPS session accurately', () => {
  const prau = INDONESIAN_MOUNTAINS.find((m) => m.id === 'prau')!;
  const startMs = Date.parse('2026-06-16T04:00:00.000Z');
  const points: TrackPoint[] = [];
  for (let i = 0; i <= 25; i++) {
    const frac = (i / 25) * 0.58; // Stop clearly midway between Pos 2 (0.48) and Pos 3 (0.69)
    const interp = interpolateTrailProgress(prau.posts, frac);
    points.push({
      lat: interp.coordinates.lat,
      lng: interp.coordinates.lng,
      elevationM: interp.elevationM,
      timestamp: startMs + i * 120 * 1000,
    });
  }

  const session: SavedTrackSession = {
    id: 'test-prau-partial',
    mountainId: 'prau',
    mountainName: prau.name,
    routeName: prau.mainRoute,
    startedAt: new Date(startMs).toISOString(),
    durationSec: 25 * 120,
    distanceKm: 1.7,
    elevationGainM: 320,
    maxElevationM: 2210,
    points,
    source: 'live-gps',
    summitReached: false,
  };

  const report = buildSessionPosReport(session, INDONESIAN_MOUNTAINS);
  assert.ok(report.segments.length >= 1);
  assert.equal(report.isEstimatedSplits, false);
  assert.ok(report.segments.some((s) => s.toPostName.includes('Berhenti')));
});

test('buildSessionPosReport derives proportional Pos splits for manual logbook entries', () => {
  const merbabu = INDONESIAN_MOUNTAINS.find((m) => m.id === 'merbabu')!;
  const session: SavedTrackSession = {
    id: 'manual-1',
    mountainId: 'merbabu',
    basecampId: 'merbabu-suwanting',
    mountainName: merbabu.name,
    routeName: 'Jalur Suwanting',
    startedAt: '2026-06-10T06:00:00.000Z',
    durationSec: 6 * 3600,
    distanceKm: 12.8,
    elevationGainM: 1730,
    maxElevationM: 3145,
    points: [],
    source: 'manual',
    summitReached: true,
  };

  const report = buildSessionPosReport(session, INDONESIAN_MOUNTAINS);
  assert.equal(report.isEstimatedSplits, true);
  assert.ok(report.segments.length >= 4);
  assert.equal(report.segments[0].fromPostName, 'Basecamp Suwanting');
  assert.equal(report.segments[report.segments.length - 1].isSummit, true);
});

test('formatPaceMinPerKm and formatSegmentDuration produce clean Indonesian strings', () => {
  assert.equal(formatPaceMinPerKm(24.5), `24'30"/km`);
  assert.equal(formatPaceMinPerKm(null), '—');
  assert.equal(formatSegmentDuration(5400), '1j 30m');
  assert.equal(formatSegmentDuration(135), '2m 15d');
  assert.equal(formatSegmentDuration(45), '45 dtk');
});
