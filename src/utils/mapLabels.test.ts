import test from 'node:test';
import assert from 'node:assert/strict';
import { INDONESIAN_MOUNTAINS } from '../data/mountains';
import {
  computeCollisionFreeLabels,
  formatTrackMapLabel,
  getCampAreasForPosts,
  getPostMapRole,
} from './mapLabels';
import { HikingPost } from '../types/hiking';

function makePost(overrides: Partial<HikingPost>): HikingPost {
  return {
    id: 'p1',
    order: 1,
    name: 'Pos 1 Istana Katak',
    elevationM: 1616,
    distanceFromPrevKm: 1.0,
    cumulativeKm: 1.0,
    estimatedMinutesFromPrev: 45,
    coordinates: { lat: -7.32, lng: 109.97 },
    facilities: ['Shelter'],
    terrainNote: 'Jalur setapak',
    ...overrides,
  };
}

test('formatTrackMapLabel produces readable Pos, Basecamp, Camp, and Summit labels', () => {
  assert.equal(formatTrackMapLabel(makePost({ name: 'Basecamp Blembem' })), 'BC Blembem');
  assert.equal(
    formatTrackMapLabel(makePost({ name: 'Pos 1 Istana Katak' })),
    'Pos 1 · Istana Katak'
  );
  assert.equal(
    formatTrackMapLabel(makePost({ name: 'Pos 5 Samhyang Rangkah' })),
    'Pos 5 · Samhyang Rangkah'
  );
  assert.equal(
    formatTrackMapLabel(makePost({ name: 'Bongkeng Sunrise Camp (Camp Area)' })),
    'Bongkeng Sunrise Camp'
  );
  assert.equal(
    formatTrackMapLabel(makePost({ name: 'Puncak Surono (3.428 mdpl)' })),
    'Puncak Surono'
  );

  // Never degenerate into just "Pos"
  for (const m of INDONESIAN_MOUNTAINS) {
    for (const bc of m.basecamps) {
      for (const p of bc.posts) {
        const formatted = formatTrackMapLabel(p);
        assert.ok(formatted.length >= 3, `Too short label for ${p.name}: "${formatted}"`);
        assert.notEqual(formatted.toLowerCase(), 'pos', `Generic "Pos" label for ${p.name}`);
      }
    }
  }
});

test('getPostMapRole identifies basecamp, summit, camp, water, and regular pos', () => {
  assert.equal(getPostMapRole(makePost({ order: 0 }), 0), 'basecamp');
  assert.equal(getPostMapRole(makePost({ isSummit: true }), 5), 'summit');
  assert.equal(getPostMapRole(makePost({ isCampRecommended: true }), 4), 'camp');
  assert.equal(getPostMapRole(makePost({ facilities: ['Air', 'Shelter'] }), 2), 'water');
  assert.equal(getPostMapRole(makePost({ facilities: ['Shelter'] }), 1), 'pos');
});

test('computeCollisionFreeLabels keeps Basecamp, Camp Area, and Summit visible without overlapping boxes', () => {
  const posts: HikingPost[] = [
    makePost({ id: 'bc', order: 0, name: 'Basecamp Blembem', elevationM: 1344 }),
    makePost({ id: 'p1', order: 1, name: 'Pos 1 Liliput', elevationM: 1934 }),
    makePost({ id: 'p2', order: 2, name: 'Pos 2 Kandang Coki-Coki', elevationM: 2048 }),
    makePost({
      id: 'camp',
      order: 3,
      name: 'Bongkeng Sunrise Camp (Camp Area)',
      elevationM: 2288,
      facilities: ['Camp'],
      isCampRecommended: true,
    }),
    makePost({
      id: 'peak',
      order: 4,
      name: 'Puncak Gunung Kembang (2.340 mdpl)',
      elevationM: 2340,
      isSummit: true,
    }),
  ];

  const items = posts.map((post, idx) => ({
    id: post.id,
    post,
    idx,
    x: 110 + idx * 42,
    y: 340 - idx * 58,
  }));

  const placed = computeCollisionFreeLabels(items, 390, 440, { compact: true });
  const placedIds = new Set(placed.map((p) => p.id));

  assert.ok(placedIds.has('bc'), 'Basecamp label must be placed');
  assert.ok(placedIds.has('camp'), 'Camp Area label must be placed');
  assert.ok(placedIds.has('peak'), 'Summit label must be placed');

  // Verify no two placed labels overlap
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i];
      const b = placed[j];
      const overlaps = !(
        a.boxX + a.width < b.boxX ||
        a.boxX > b.boxX + b.width ||
        a.boxY + a.height < b.boxY ||
        a.boxY > b.boxY + b.height
      );
      assert.equal(overlaps, false, `Labels ${a.id} and ${b.id} overlap`);
    }
  }
});

test('getCampAreasForPosts returns official Camp Areas across all camping routes', () => {
  for (const m of INDONESIAN_MOUNTAINS) {
    for (const bc of m.basecamps) {
      if (bc.id === 'agung-pasar-agung') continue; // Tek-tok sacred crater route without camp
      const camps = getCampAreasForPosts(bc.posts);
      assert.ok(
        camps.length >= 1,
        `${m.id}/${bc.id} should have at least 1 official Camp Area post`
      );
    }
  }
});
