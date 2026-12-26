import { HikingPost } from '../types/hiking';

export type PostMapRole = 'basecamp' | 'summit' | 'camp' | 'water' | 'pos';

export interface LabelInputPoint {
  id: string;
  post: HikingPost;
  idx: number;
  x: number;
  y: number;
  isSelected?: boolean;
}

export type LabelAnchor = 'right' | 'left' | 'top' | 'bottom';

export interface PlacedMapLabel {
  id: string;
  post: HikingPost;
  idx: number;
  role: PostMapRole;
  label: string;
  elevationLabel: string;
  isCampArea: boolean;
  hasWater: boolean;
  anchor: LabelAnchor;
  boxX: number;
  boxY: number;
  width: number;
  height: number;
  x: number;
  y: number;
}

/**
 * Classifies a HikingPost into its visual track map role.
 */
export function getPostMapRole(post: HikingPost, idx: number): PostMapRole {
  if (idx === 0) return 'basecamp';
  if (post.isSummit) return 'summit';
  if (post.isCampRecommended) return 'camp';
  if (post.facilities.includes('Air')) return 'water';
  return 'pos';
}

/**
 * Returns true if the post is an official or designated Camp Area.
 */
export function isOfficialCampPost(post: HikingPost): boolean {
  return Boolean(
    post.isCampRecommended ||
      post.facilities.includes('Camp') ||
      /\b(camp|sabana|alun-alun|kalimati|kumbolo|pelawangan|kandang badak|kandang batu|shelter\s*[23]|hargo dalem|bulak|gupak|bongkeng|sri kumbang|sunrise camp|pestan|plawangan)\b/i.test(
        post.name
      )
  );
}

/**
 * Extracts official Camp Area posts for a basecamp, prioritizing recommended camp areas first.
 */
export function getCampAreasForPosts(posts: HikingPost[]): HikingPost[] {
  const recommended = posts.filter((p) => p.isCampRecommended);
  if (recommended.length > 0) {
    return recommended;
  }
  return posts.filter((p) => p.order > 0 && p.facilities.includes('Camp'));
}

/**
 * Produces a concise, readable track-map label for any HikingPost.
 * Never truncates to a meaningless single word like "Pos".
 */
export function formatTrackMapLabel(post: HikingPost): string {
  const raw = post.name.trim();
  // Remove elevation suffix like "(2.340 mdpl)" or "(3.428 mdpl)"
  let clean = raw
    .replace(/\s*\(\d[\d.,]*\s*mdpl\)/gi, '')
    .replace(/\s*\((Camp Area Utama|Camp Area|Camp Utama|Camp|Area Camp)\)/gi, '')
    .trim();

  // Basecamp shortening: "Basecamp Grasindo Kledung" -> "BC Kledung" or "BC Blembem"
  if (/^basecamp\b/i.test(clean)) {
    const rest = clean
      .replace(/^basecamp\s*/i, '')
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .trim();
    if (!rest) return 'Basecamp';
    const compact = rest.length > 18 ? `${rest.slice(0, 17).trim()}…` : rest;
    return `BC ${compact}`;
  }

  // Standardize "Pos N <Name>" -> "Pos N · <Name>"
  const posMatch = clean.match(/^Pos\s+(\d+[A-Za-z]?)\s*[:\-–—]?\s*(.+)$/i);
  if (posMatch) {
    const num = posMatch[1];
    let rest = posMatch[2]
      .replace(/\s*\/\s*.+$/, '') // keep primary landmark before slash
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/^&\s*/, '')
      .trim();
    if (!rest) return `Pos ${num}`;
    if (rest.length > 17) {
      rest = `${rest.slice(0, 16).trim()}…`;
    }
    return `Pos ${num} · ${rest}`;
  }

  // Keep primary name before slash or parenthetical detail for other landmarks
  clean = clean
    .replace(/\s*\/\s*.+$/, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length > 22) {
    return `${clean.slice(0, 21).trim()}…`;
  }
  return clean || raw;
}

function priorityScore(item: LabelInputPoint, role: PostMapRole): number {
  if (item.isSelected) return 1000;
  switch (role) {
    case 'summit':
      return 500;
    case 'basecamp':
      return 450;
    case 'camp':
      return 400;
    case 'water':
      return 260;
    default:
      return 200 - item.idx;
  }
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function boxesOverlap(a: Box, b: Box, padding = 4): boolean {
  return !(
    a.right + padding < b.left ||
    a.left - padding > b.right ||
    a.bottom + padding < b.top ||
    a.top - padding > b.bottom
  );
}

/**
 * Greedily places non-overlapping track labels around projected Pos markers.
 * Guarantees Basecamp, Summit, and Camp Areas get top priority so they stay visible
 * even when intermediate Pos markers sit close together on mobile screens.
 */
export function computeCollisionFreeLabels(
  items: LabelInputPoint[],
  viewportWidth: number,
  viewportHeight: number,
  options?: {
    marginTop?: number;
    marginBottom?: number;
    marginX?: number;
    marginRight?: number;
    compact?: boolean;
  }
): PlacedMapLabel[] {
  if (items.length === 0 || viewportWidth <= 0 || viewportHeight <= 0) return [];

  const marginTop = options?.marginTop ?? 54;
  const marginBottom = options?.marginBottom ?? 68;
  const marginX = options?.marginX ?? 8;
  const marginRight = options?.marginRight ?? marginX;
  const compact = options?.compact ?? viewportWidth < 460;

  const ranked = items
    .map((item) => {
      const role = getPostMapRole(item.post, item.idx);
      const isCampArea = Boolean(item.post.isCampRecommended);
      const hasWater = item.post.facilities.includes('Air');
      const label = formatTrackMapLabel(item.post);
      const elevationLabel = `${item.post.elevationM.toLocaleString('id-ID')}m`;

      const charW = compact ? 5.9 : 6.4;
      const badgeExtra = isCampArea ? (compact ? 46 : 52) : role === 'summit' ? 22 : 16;
      const elevExtra = isCampArea || role === 'summit' ? (compact ? 38 : 44) : 0;
      const width = Math.min(
        compact ? 172 : 212,
        Math.max(76, Math.round(label.length * charW + badgeExtra + elevExtra))
      );
      const height = isCampArea && !compact ? 26 : 23;

      return {
        item,
        role,
        isCampArea,
        hasWater,
        label,
        elevationLabel,
        width,
        height,
        score: priorityScore(item, role),
      };
    })
    .sort((a, b) => b.score - a.score);

  const placedBoxes: Box[] = [];
  const placedLabels: PlacedMapLabel[] = [];

  // Marker circles themselves occupy small obstacle zones so labels don't cover dots
  const markerRadius = 11;
  const markerBoxes: Array<{ id: string; box: Box }> = items.map((it) => ({
    id: it.id,
    box: {
      left: it.x - markerRadius,
      top: it.y - markerRadius,
      right: it.x + markerRadius,
      bottom: it.y + markerRadius,
    },
  }));

  const anchorOrder: LabelAnchor[] = ['right', 'left', 'top', 'bottom'];

  for (const entry of ranked) {
    const { item, role, isCampArea, hasWater, label, elevationLabel, width, height } = entry;
    // Skip points completely outside viewport
    if (
      item.x < -20 ||
      item.x > viewportWidth + 20 ||
      item.y < -20 ||
      item.y > viewportHeight + 20
    ) {
      continue;
    }

    const offset = 15;
    let chosen: { anchor: LabelAnchor; boxX: number; boxY: number; box: Box } | null = null;

    // Prefer side with more room away from viewport edge and right-side controls
    const usableRight = Math.max(marginX + width, viewportWidth - marginRight);
    const orderedAnchors: LabelAnchor[] =
      item.x > usableRight * 0.62
        ? ['left', 'top', 'bottom', 'right']
        : item.x < viewportWidth * 0.35
        ? ['right', 'top', 'bottom', 'left']
        : anchorOrder;

    for (const anchor of orderedAnchors) {
      let boxX = item.x + offset;
      let boxY = item.y - height / 2;

      if (anchor === 'left') {
        boxX = item.x - offset - width;
        boxY = item.y - height / 2;
      } else if (anchor === 'top') {
        boxX = item.x - width / 2;
        boxY = item.y - offset - height;
      } else if (anchor === 'bottom') {
        boxX = item.x - width / 2;
        boxY = item.y + offset;
      }

      // Clamp cleanly inside visible map bounds (keeping clear of right controls)
      boxX = Math.max(marginX, Math.min(viewportWidth - marginRight - width, boxX));
      boxY = Math.max(marginTop, Math.min(viewportHeight - marginBottom - height, boxY));

      const candidate: Box = {
        left: boxX,
        top: boxY,
        right: boxX + width,
        bottom: boxY + height,
      };

      const hitsLabel = placedBoxes.some((b) => boxesOverlap(candidate, b, 3));
      const hitsOtherMarker = markerBoxes.some(
        (m) => m.id !== item.id && boxesOverlap(candidate, m.box, 1)
      );

      if (!hitsLabel && !hitsOtherMarker) {
        chosen = { anchor, boxX, boxY, box: candidate };
        break;
      }
    }

    // Critical landmarks (selected, summit, basecamp, camp) retry ignoring marker-dot collision if needed
    if (!chosen && (item.isSelected || role === 'summit' || role === 'basecamp' || isCampArea)) {
      for (const anchor of orderedAnchors) {
        let boxX =
          anchor === 'left'
            ? item.x - offset - width
            : anchor === 'right'
            ? item.x + offset
            : item.x - width / 2;
        let boxY =
          anchor === 'top'
            ? item.y - offset - height
            : anchor === 'bottom'
            ? item.y + offset
            : item.y - height / 2;

        boxX = Math.max(marginX, Math.min(viewportWidth - marginRight - width, boxX));
        boxY = Math.max(marginTop, Math.min(viewportHeight - marginBottom - height, boxY));

        const candidate: Box = {
          left: boxX,
          top: boxY,
          right: boxX + width,
          bottom: boxY + height,
        };

        if (!placedBoxes.some((b) => boxesOverlap(candidate, b, 2))) {
          chosen = { anchor, boxX, boxY, box: candidate };
          break;
        }
      }
    }

    if (chosen) {
      placedBoxes.push(chosen.box);
      placedLabels.push({
        id: item.id,
        post: item.post,
        idx: item.idx,
        role,
        label,
        elevationLabel,
        isCampArea,
        hasWater,
        anchor: chosen.anchor,
        boxX: chosen.boxX,
        boxY: chosen.boxY,
        width,
        height,
        x: item.x,
        y: item.y,
      });
    }
  }

  return placedLabels;
}
