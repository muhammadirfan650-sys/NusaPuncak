interface ApiRequest {
  query?: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

interface Coord {
  lat: number;
  lng: number;
}

const trailCache = new Map<string, { payload: unknown; expiresAt: number }>();

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function haversineMeters(a: Coord, b: Coord): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function downsampleCoords(coords: Coord[], maxPoints: number): Coord[] {
  if (coords.length <= maxPoints) return coords;
  const result: Coord[] = [coords[0]];
  const step = (coords.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    result.push(coords[Math.round(i * step)]);
  }
  result.push(coords[coords.length - 1]);
  return result;
}

async function fetchValidatedOsrmRoute(
  waypoints: Coord[],
  expectedKm: number,
  directKm: number
): Promise<{
  distanceKm: number;
  trailNames: string[];
  coordinates: Coord[];
} | null> {
  const coordStr = waypoints.map((pt) => `${pt.lng},${pt.lat}`).join(';');
  const osrmUrl = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coordStr}?overview=full&geometries=geojson&steps=true`;
  const osrmRes = await fetch(osrmUrl, {
    headers: {
      'User-Agent': 'MountBlanc/1.0 (Indonesian Hiking Navigation)',
    },
    signal: AbortSignal.timeout(7500),
  });

  if (!osrmRes.ok) return null;
  const data: any = await osrmRes.json();
  const route = data?.routes?.[0];
  const rawCoords: Array<[number, number]> = route?.geometry?.coordinates || [];
  const osmDistKm = Number(((route?.distance || 0) / 1000).toFixed(2));
  if (rawCoords.length < 4 || osmDistKm <= 0.25) return null;

  const first = waypoints[0];
  const last = waypoints[waypoints.length - 1];
  const routeStart: Coord = { lat: rawCoords[0][1], lng: rawCoords[0][0] };
  const routeEnd: Coord = {
    lat: rawCoords[rawCoords.length - 1][1],
    lng: rawCoords[rawCoords.length - 1][0],
  };

  if (haversineMeters(first, routeStart) > 650 || haversineMeters(last, routeEnd) > 750) {
    return null;
  }

  const minReasonableKm = Math.max(0.3, directKm * 0.85);
  const maxByExpected = expectedKm > 0 ? expectedKm * 1.75 : directKm * 2.5;
  const maxByDirect = Math.max(directKm * 2.65 + 1.5, 4.5);
  const maxReasonableKm = Math.min(maxByExpected, maxByDirect);

  if (osmDistKm < minReasonableKm || osmDistKm > maxReasonableKm) {
    return null;
  }

  const mapped: Coord[] = rawCoords.map(([lng, lat]) => ({
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  }));
  const stepNames: string[] = (route?.legs || [])
    .flatMap((leg: any) => leg?.steps || [])
    .map((st: any) => (typeof st?.name === 'string' ? st.name.trim() : ''))
    .filter((name: string) => name.length > 0);

  return {
    distanceKm: osmDistKm,
    trailNames: Array.from(new Set(stepNames)).slice(0, 6),
    coordinates: downsampleCoords(mapped, 900),
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const startLat = Number(firstParam(req.query?.startLat));
  const startLng = Number(firstParam(req.query?.startLng));
  const endLat = Number(firstParam(req.query?.endLat));
  const endLng = Number(firstParam(req.query?.endLng));
  const rawMidLat = firstParam(req.query?.midLat);
  const rawMidLng = firstParam(req.query?.midLng);
  const midLat = rawMidLat ? Number(rawMidLat) : NaN;
  const midLng = rawMidLng ? Number(rawMidLng) : NaN;
  const expectedKm = Number(firstParam(req.query?.expectedKm)) || 0;

  if (
    !Number.isFinite(startLat) ||
    !Number.isFinite(startLng) ||
    !Number.isFinite(endLat) ||
    !Number.isFinite(endLng) ||
    Math.abs(startLat) > 90 ||
    Math.abs(endLat) > 90 ||
    Math.abs(startLng) > 180 ||
    Math.abs(endLng) > 180
  ) {
    res.status(400).json({ error: 'Koordinat jalur tidak valid.' });
    return;
  }

  const hasMid =
    Number.isFinite(midLat) &&
    Number.isFinite(midLng) &&
    Math.abs(midLat) <= 90 &&
    Math.abs(midLng) <= 180;

  const cacheKey = `v2:${startLat.toFixed(4)},${startLng.toFixed(4)}->${endLat.toFixed(4)},${endLng.toFixed(4)}${hasMid ? `|${midLat.toFixed(4)},${midLng.toFixed(4)}` : ''}`;
  const cached = trailCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json(cached.payload);
    return;
  }

  const start: Coord = { lat: startLat, lng: startLng };
  const end: Coord = { lat: endLat, lng: endLng };
  const directKm = haversineMeters(start, end) / 1000;

  try {
    let validated = await fetchValidatedOsrmRoute([start, end], expectedKm, directKm);
    if (!validated && hasMid) {
      validated = await fetchValidatedOsrmRoute(
        [start, { lat: midLat, lng: midLng }, end],
        expectedKm,
        directKm
      );
    }

    if (validated) {
      const payload = {
        source: 'osm-foot',
        sourceLabel: 'Jalur Asli OpenStreetMap',
        distanceKm: validated.distanceKm,
        trailNames: validated.trailNames,
        coordinates: validated.coordinates,
        fetchedAt: new Date().toISOString(),
      };

      trailCache.set(cacheKey, { payload, expiresAt: Date.now() + 24 * 3600 * 1000 });
      res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
      res.status(200).json(payload);
      return;
    }
  } catch {
    // Fall back honestly to direct guide without fabricating fake zig-zags
  }

  const fallback = {
    source: 'direct-guide',
    sourceLabel: 'Garis Panduan Antar Pos',
    distanceKm: Number(directKm.toFixed(2)),
    trailNames: [],
    coordinates: [],
    fetchedAt: new Date().toISOString(),
  };

  res.setHeader('Cache-Control', 'public, s-maxage=1800');
  res.status(200).json(fallback);
}
