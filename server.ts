import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ConditionCode = 'clear' | 'partly-cloudy' | 'cloudy' | 'fog' | 'rain' | 'storm';

interface Coord {
  lat: number;
  lng: number;
}

function mapWmoCondition(wmo: number): { code: ConditionCode; text: string } {
  if (wmo >= 95) return { code: 'storm', text: 'Badai Petir' };
  if (wmo >= 61 && wmo <= 82) return { code: 'rain', text: 'Hujan Pegunungan' };
  if (wmo >= 51 && wmo <= 57) return { code: 'rain', text: 'Gerimis' };
  if (wmo === 45 || wmo === 48) return { code: 'fog', text: 'Berkabut Tebal' };
  if (wmo === 3) return { code: 'cloudy', text: 'Berawan Tebal' };
  if (wmo === 1 || wmo === 2) return { code: 'partly-cloudy', text: 'Cerah Berawan' };
  return { code: 'clear', text: 'Cerah' };
}

function degreesToIndonesianCardinal(deg: number): string {
  const dirs = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function estimateCloudBaseM(baseElev: number, baseTempC: number, humidityPercent: number): number {
  const rh = Math.max(5, Math.min(100, humidityPercent));
  const a = 17.27;
  const b = 237.7;
  const gamma = (a * baseTempC) / (b + baseTempC) + Math.log(rh / 100);
  const dewC = (b * gamma) / (a - gamma);
  return Math.round(baseElev + 125 * Math.max(0, baseTempC - dewC));
}

function estimateSummitTemp(baseTemp: number, baseElev: number, summitElev: number): number {
  const delta = Math.max(0, summitElev - baseElev);
  return Number((baseTemp - (delta / 100) * 0.65).toFixed(1));
}

function computeRisk(tempC: number, windKmh: number, precipChance: number) {
  let feelsLikeC = tempC;
  if (tempC <= 12 && windKmh >= 4.8) {
    feelsLikeC =
      13.12 +
      0.6215 * tempC -
      11.37 * Math.pow(windKmh, 0.16) +
      0.3965 * tempC * Math.pow(windKmh, 0.16);
  }
  const wetPenalty = precipChance >= 60 ? 2.5 : precipChance >= 35 ? 1.0 : 0;
  const eff = feelsLikeC - wetPenalty;
  let risk: 'Rendah' | 'Sedang' | 'Tinggi' | 'Ekstrem' = 'Rendah';
  if (eff <= 0) risk = 'Ekstrem';
  else if (eff <= 5) risk = 'Tinggi';
  else if (eff <= 10) risk = 'Sedang';
  return { feelsLikeC: Number(feelsLikeC.toFixed(1)), risk };
}

function buildSafetyAdvisories(
  summitFeelsLikeC: number,
  windKmh: number,
  precipChance: number,
  conditionCode: ConditionCode
) {
  let severeAlert: string | null = null;
  if (conditionCode === 'storm') {
    severeAlert = 'Peringatan badai petir terdeteksi di punggungan gunung. Tunda pendakian puncak dan berlindung di area camp terlindung.';
  } else if (windKmh >= 38) {
    severeAlert = `Hembusan angin kencang (${Math.round(windKmh)} km/j) berisiko di jalur terbuka dan punggungan puncak.`;
  } else if (precipChance >= 70) {
    severeAlert = 'Peluang hujan tinggi. Waspadai jalur licin, kabut jarak pandang rendah, dan risiko hipotermia.';
  } else if (summitFeelsLikeC <= 2) {
    severeAlert = `Suhu terasa puncak sangat dingin (${summitFeelsLikeC}°C). Wajib jaket insulasi, sarung tangan, dan lapisan kering.`;
  }

  const summitWindowNote =
    severeAlert
      ? 'Kondisi puncak kurang ideal. Evaluasi ulang jadwal summit attack bersama petugas basecamp.'
      : windKmh <= 22 && precipChance <= 35
      ? 'Jendela summit attack ideal pukul 02.00 – 06.30 WIB dengan angin stabil dan visibilitas baik.'
      : 'Summit attack masih memungkinkan dengan perlengkapan windproof penuh; pantau kabut setelah pukul 08.00 WIB.';

  return { severeAlert, summitWindowNote };
}

function buildFallbackWeather(mountainId: string, baseElev: number, summitElev: number) {
  const now = new Date();
  const baseTemp = Number((22.5 - (baseElev / 1000) * 4.2).toFixed(1));
  const summitTemp = estimateSummitTemp(baseTemp, baseElev, summitElev);
  const windSpeedKmh = summitElev >= 3500 ? 21 : 15;
  const windGustKmh = windSpeedKmh + 10;
  const precipChance = 25;
  const { feelsLikeC, risk } = computeRisk(summitTemp, windSpeedKmh, precipChance);
  const { severeAlert, summitWindowNote } = buildSafetyAdvisories(
    feelsLikeC,
    windSpeedKmh,
    precipChance,
    'partly-cloudy'
  );

  const hourly = Array.from({ length: 12 }, (_, idx) => {
    const dt = new Date(now.getTime() + idx * 3600 * 1000);
    const hr = dt.getHours();
    const diurnalOffset = Math.sin(((hr - 5) / 24) * Math.PI * 2) * 3.2;
    const t = Number((summitTemp + diurnalOffset).toFixed(1));
    const w = Math.max(8, Math.round(windSpeedKmh + (hr >= 12 && hr <= 17 ? 5 : -2)));
    const p = hr >= 13 && hr <= 18 ? 40 : 15;
    const cond: { code: ConditionCode; text: string } =
      p >= 40
        ? { code: 'cloudy', text: 'Berawan Sore' }
        : hr >= 5 && hr <= 10
        ? { code: 'clear', text: 'Cerah Pagi' }
        : { code: 'partly-cloudy', text: 'Cerah Berawan' };
    return {
      timeLabel: `${String(hr).padStart(2, '0')}:00`,
      tempC: t,
      feelsLikeC: computeRisk(t, w, p).feelsLikeC,
      windKmh: w,
      windDirectionDeg: 135,
      precipChance: p,
      precipMm: p >= 40 ? 0.6 : 0,
      humidity: hr >= 13 && hr <= 20 ? 78 : 64,
      cloudCoverPercent: p >= 40 ? 68 : 35,
      cloudCoverLowPercent: p >= 40 ? 52 : 28,
      cloudCoverMidPercent: p >= 40 ? 48 : 22,
      cloudCoverHighPercent: 25,
      conditionCode: cond.code,
      conditionText: cond.text,
    };
  });

  const windDirDeg = 135;
  const cloudDriftDeg = (windDirDeg + 180) % 360;
  return {
    weather: {
      mountainId,
      source: 'offline-cache' as const,
      sourceLabel: 'Estimasi Elevasi & Cache Lokal',
      fetchedAt: now.toISOString(),
      basecampTempC: baseTemp,
      summitTempC: summitTemp,
      summitFeelsLikeC: feelsLikeC,
      windSpeedKmh,
      windGustKmh,
      windDirection: degreesToIndonesianCardinal(windDirDeg),
      windDirectionDeg: windDirDeg,
      cloudDriftDirection: degreesToIndonesianCardinal(cloudDriftDeg),
      cloudDriftDirectionDeg: cloudDriftDeg,
      cloudSpeedKmh: Math.round(windSpeedKmh * 1.25),
      cloudLayers: {
        lowPercent: 32,
        midPercent: 28,
        highPercent: 20,
        cloudBaseEstM: estimateCloudBaseM(baseElev, baseTemp, 72),
      },
      humidityPercent: 72,
      precipChancePercent: precipChance,
      visibilityKm: 10,
      pressureHpa: Math.round(1013 * Math.pow(1 - 0.0000225577 * summitElev, 5.25588)),
      uvIndex: 6,
      cloudCoverPercent: 35,
      conditionCode: 'partly-cloudy' as const,
      conditionText: 'Cerah Berawan',
      hypothermiaRisk: risk,
      summitWindowNote,
      severeAlert,
      hourly,
    },
  };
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
  return Array.from({ length: maxPoints }, (_, idx) =>
    coords[
      idx === maxPoints - 1
        ? coords.length - 1
        : Math.round((idx * (coords.length - 1)) / (maxPoints - 1))
    ]
  );
}

function parseWaypointsParam(raw: unknown): Coord[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const parts = raw.split(';').slice(0, 20);
  const coords: Coord[] = [];
  for (const part of parts) {
    const [latStr, lngStr] = part.split(',');
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      coords.push({ lat, lng });
    }
  }
  return coords;
}

function polylineDirectKm(waypoints: Coord[]): number {
  let sum = 0;
  for (let i = 1; i < waypoints.length; i++) {
    sum += haversineMeters(waypoints[i - 1], waypoints[i]) / 1000;
  }
  return sum;
}

async function fetchValidatedOsrmRoute(
  waypoints: Coord[],
  expectedKm: number,
  directKm: number,
  maxSnapStartM = 650,
  maxSnapEndM = 750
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
  if (rawCoords.length < 2 || osmDistKm <= 0.08) return null;

  const first = waypoints[0];
  const last = waypoints[waypoints.length - 1];
  const routeStart: Coord = { lat: rawCoords[0][1], lng: rawCoords[0][0] };
  const routeEnd: Coord = {
    lat: rawCoords[rawCoords.length - 1][1],
    lng: rawCoords[rawCoords.length - 1][0],
  };

  const snapStartM = haversineMeters(first, routeStart);
  const snapEndM = haversineMeters(last, routeEnd);

  // Reject routes whose OSRM snapped start/end drifted far onto village highways
  if (snapStartM > maxSnapStartM || snapEndM > maxSnapEndM) {
    return null;
  }

  // Also reject if any intermediate waypoint snapped > 550m away from the mountain ridge
  if (Array.isArray(data?.waypoints) && data.waypoints.length === waypoints.length) {
    for (let i = 1; i < waypoints.length - 1; i++) {
      const wpDist = Number(data.waypoints[i]?.distance ?? 0);
      if (Number.isFinite(wpDist) && wpDist > 550) {
        return null;
      }
    }
  }

  // Reject unrealistic highway loops/detours that exceed genuine mountain switchback ratio
  const minReasonableKm = Math.max(0.08, directKm * 0.82);
  const maxByExpected = expectedKm > 0 ? expectedKm * 1.85 : directKm * 2.8 + 1.5;
  const maxByDirect = Math.max(directKm * 2.9 + 1.5, 4.5);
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

/**
 * Validated leg-by-leg OSRM stitching fallback for trails where OSM covers most
 * Pos-to-Pos segments (>= 60%) but has an unmapped summit/caldera gap.
 * Never fabricates synthetic zig-zags for unmapped segments.
 */
async function fetchStitchedOsrmRoute(
  waypoints: Coord[]
): Promise<{
  distanceKm: number;
  trailNames: string[];
  coordinates: Coord[];
  isPartial: boolean;
} | null> {
  if (waypoints.length < 3) return null;

  const totalLegs = waypoints.length - 1;
  const stitchedCoords: Coord[] = [];
  const allTrailNames: string[] = [];
  let totalKm = 0;
  let osmLegCount = 0;

  for (let i = 0; i < totalLegs; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const legDirectKm = haversineMeters(a, b) / 1000;
    const maxLegKm = Math.max(legDirectKm * 2.9 + 1.0, 4.0);

    let legResult: {
      distanceKm: number;
      trailNames: string[];
      coordinates: Coord[];
    } | null = null;

    try {
      legResult = await fetchValidatedOsrmRoute(
        [a, b],
        maxLegKm,
        legDirectKm,
        450,
        450
      );
    } catch {
      legResult = null;
    }

    if (legResult && legResult.coordinates.length >= 2 && legResult.distanceKm <= maxLegKm) {
      osmLegCount++;
      totalKm += legResult.distanceKm;
      allTrailNames.push(...legResult.trailNames);
      const toAdd =
        stitchedCoords.length > 0 ? legResult.coordinates.slice(1) : legResult.coordinates;
      stitchedCoords.push(...toAdd);
    } else {
      // Honest straight segment between Pos endpoints for unmapped OSM gap
      totalKm += legDirectKm;
      if (stitchedCoords.length === 0) {
        stitchedCoords.push(a);
      }
      stitchedCoords.push(b);
    }
  }

  if (osmLegCount / totalLegs < 0.6 || stitchedCoords.length < 4) {
    return null;
  }

  return {
    distanceKm: Number(totalKm.toFixed(2)),
    trailNames: Array.from(new Set(allTrailNames)).slice(0, 6),
    coordinates: downsampleCoords(stitchedCoords, 900),
    isPartial: osmLegCount < totalLegs,
  };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  // Primary real-time mountain meteorology via Open-Meteo (zero quota lock / zero key required)
  app.get('/api/weather', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const rawBaseElev = Number(req.query.baseElev);
    const rawSummitElev = Number(req.query.summitElev);
    const baseElev = Number.isFinite(rawBaseElev)
      ? Math.max(0, Math.min(9000, rawBaseElev))
      : 1500;
    const summitElev = Number.isFinite(rawSummitElev)
      ? Math.max(baseElev, Math.min(9000, rawSummitElev))
      : Math.max(baseElev, 3000);
    const mountainId =
      String(req.query.mountainId || 'unknown')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64) || 'unknown';

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      res.status(400).json({ error: 'Koordinat lintang/bujur tidak valid.' });
      return;
    }

    try {
      const omUrl = new URL('https://api.open-meteo.com/v1/forecast');
      omUrl.searchParams.set('latitude', String(lat));
      omUrl.searchParams.set('longitude', String(lng));
      omUrl.searchParams.set(
        'current',
        'temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
      );
      omUrl.searchParams.set(
        'hourly',
        'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_speed_80m,wind_direction_80m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high'
      );
      omUrl.searchParams.set('forecast_hours', '12');
      omUrl.searchParams.set('timezone', 'Asia/Jakarta');

      const omRes = await fetch(omUrl.toString(), { signal: AbortSignal.timeout(4500) });
      if (omRes.ok) {
        const om: any = await omRes.json();
        const cur = om.current || {};
        const modelElev = Number(om.elevation ?? baseElev);
        const rawTemp = Number(cur.temperature_2m ?? 16);
        const basecampTempC = Number((rawTemp - ((baseElev - modelElev) / 100) * 0.65).toFixed(1));
        const summitTempC = estimateSummitTemp(basecampTempC, baseElev, summitElev);
        const windSpeedKmh = Math.round(cur.wind_speed_10m ?? 14);
        const windGustKmh = Math.round(cur.wind_gusts_10m ?? windSpeedKmh + 8);
        const windDirectionDeg = Math.round(((Number(cur.wind_direction_10m ?? 135) % 360) + 360) % 360);
        const upperWindFromDeg = Math.round(
          ((Number(om.hourly?.wind_direction_80m?.[0] ?? windDirectionDeg) % 360) + 360) % 360
        );
        const cloudDriftDirectionDeg = (upperWindFromDeg + 180) % 360;
        const cloudSpeedKmh = Math.round(
          Number(om.hourly?.wind_speed_80m?.[0] ?? Math.round(windSpeedKmh * 1.25))
        );
        const humidityPercent = Math.round(cur.relative_humidity_2m ?? 75);
        const cloudCoverPercent = Math.round(cur.cloud_cover ?? 45);
        const lowPercent = Math.round(om.hourly?.cloud_cover_low?.[0] ?? cloudCoverPercent * 0.6);
        const midPercent = Math.round(om.hourly?.cloud_cover_mid?.[0] ?? cloudCoverPercent * 0.55);
        const highPercent = Math.round(om.hourly?.cloud_cover_high?.[0] ?? cloudCoverPercent * 0.35);
        const cloudBaseEstM = estimateCloudBaseM(baseElev, basecampTempC, humidityPercent);

        const precipChance = Math.round(om.hourly?.precipitation_probability?.[0] ?? 20);
        const mapped = mapWmoCondition(Number(cur.weather_code ?? 2));
        const { feelsLikeC, risk } = computeRisk(summitTempC, windSpeedKmh, precipChance);
        const { severeAlert, summitWindowNote } = buildSafetyAdvisories(
          feelsLikeC,
          windSpeedKmh,
          precipChance,
          mapped.code
        );

        const times: string[] = om.hourly?.time || [];
        const hourly = times.slice(0, 12).map((iso: string, idx: number) => {
          const hh = iso.slice(11, 16) || `${String(idx).padStart(2, '0')}:00`;
          const rawH = Number(om.hourly?.temperature_2m?.[idx] ?? rawTemp);
          const hBase = rawH - ((baseElev - modelElev) / 100) * 0.65;
          const hSummit = estimateSummitTemp(hBase, baseElev, summitElev);
          const hWind = Math.round(om.hourly?.wind_speed_10m?.[idx] ?? windSpeedKmh);
          const hWindDir = Math.round(
            ((Number(om.hourly?.wind_direction_10m?.[idx] ?? windDirectionDeg) % 360) + 360) % 360
          );
          const hPrecip = Math.round(om.hourly?.precipitation_probability?.[idx] ?? precipChance);
          const hPrecipMm = Number(Number(om.hourly?.precipitation?.[idx] ?? 0).toFixed(1));
          const hCond = mapWmoCondition(Number(om.hourly?.weather_code?.[idx] ?? 2));
          return {
            timeLabel: hh,
            tempC: hSummit,
            feelsLikeC: computeRisk(hSummit, hWind, hPrecip).feelsLikeC,
            windKmh: hWind,
            windDirectionDeg: hWindDir,
            precipChance: hPrecip,
            precipMm: hPrecipMm,
            humidity: Math.round(om.hourly?.relative_humidity_2m?.[idx] ?? 72),
            cloudCoverPercent: Math.round(om.hourly?.cloud_cover?.[idx] ?? cloudCoverPercent),
            cloudCoverLowPercent: Math.round(om.hourly?.cloud_cover_low?.[idx] ?? lowPercent),
            cloudCoverMidPercent: Math.round(om.hourly?.cloud_cover_mid?.[idx] ?? midPercent),
            cloudCoverHighPercent: Math.round(om.hourly?.cloud_cover_high?.[idx] ?? highPercent),
            conditionCode: hCond.code,
            conditionText: hCond.text,
          };
        });

        res.json({
          weather: {
            mountainId,
            source: 'open-meteo',
            sourceLabel: 'Open-Meteo Real-Time + Koreksi Elevasi Puncak',
            fetchedAt: new Date().toISOString(),
            basecampTempC,
            summitTempC,
            summitFeelsLikeC: feelsLikeC,
            windSpeedKmh,
            windGustKmh,
            windDirection: degreesToIndonesianCardinal(windDirectionDeg),
            windDirectionDeg,
            cloudDriftDirection: degreesToIndonesianCardinal(cloudDriftDirectionDeg),
            cloudDriftDirectionDeg,
            cloudSpeedKmh,
            cloudLayers: {
              lowPercent,
              midPercent,
              highPercent,
              cloudBaseEstM,
            },
            humidityPercent,
            precipChancePercent: precipChance,
            visibilityKm: mapped.code === 'fog' ? 1.5 : mapped.code === 'rain' ? 4.5 : 12,
            pressureHpa: Math.round(cur.surface_pressure ?? 820),
            uvIndex: mapped.code === 'clear' ? 8 : 4,
            cloudCoverPercent,
            conditionCode: mapped.code,
            conditionText: mapped.text,
            hypothermiaRisk: risk,
            summitWindowNote,
            severeAlert,
            hourly,
          },
        });
        return;
      }
    } catch {
      // Fall through to local altitude estimation
    }

    res.json(buildFallbackWeather(mountainId, baseElev, summitElev));
  });

  // Real 3x3 Spatial Atmospheric Grid around Mountain Peak via Open-Meteo Multi-Point Query
  const weatherGridCache = new Map<string, { payload: unknown; expiresAt: number }>();
  const GRID_SECTORS = [
    'Barat Laut',
    'Utara',
    'Timur Laut',
    'Barat',
    'Puncak',
    'Timur',
    'Barat Daya',
    'Selatan',
    'Tenggara',
  ];

  app.get('/api/weather-map', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const mountainId =
      String(req.query.mountainId || 'unknown')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64) || 'unknown';

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      res.status(400).json({ error: 'Koordinat peta cuaca tidak valid.' });
      return;
    }

    const spanDeg = 0.16; // ~17.8 km radius around mountain summit (~35x35 km field)
    const cacheKey = `${mountainId}:${lat.toFixed(3)},${lng.toFixed(3)}`;
    const cached = weatherGridCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    const gridPoints: Array<{ row: number; col: number; sectorLabel: string; lat: number; lng: number }> = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const idx = row * 3 + col;
        gridPoints.push({
          row,
          col,
          sectorLabel: GRID_SECTORS[idx],
          lat: Number((lat + (1 - row) * spanDeg).toFixed(4)),
          lng: Number((lng + (col - 1) * spanDeg).toFixed(4)),
        });
      }
    }

    try {
      const omUrl = new URL('https://api.open-meteo.com/v1/forecast');
      omUrl.searchParams.set('latitude', gridPoints.map((p) => p.lat).join(','));
      omUrl.searchParams.set('longitude', gridPoints.map((p) => p.lng).join(','));
      omUrl.searchParams.set(
        'hourly',
        'temperature_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_speed_80m,wind_direction_80m,precipitation_probability,precipitation,weather_code,cape'
      );
      omUrl.searchParams.set('forecast_hours', '12');
      omUrl.searchParams.set('timezone', 'Asia/Jakarta');

      const omRes = await fetch(omUrl.toString(), { signal: AbortSignal.timeout(5500) });
      if (omRes.ok) {
        const raw: any = await omRes.json();
        const items: any[] = Array.isArray(raw) ? raw : [raw];
        if (items.length === 9) {
          const firstTimes: string[] = items[4]?.hourly?.time || items[0]?.hourly?.time || [];
          const timeLabels = firstTimes.slice(0, 12).map((iso, idx) =>
            iso.slice(11, 16) || `${String(idx).padStart(2, '0')}:00`
          );

          const nodes = gridPoints.map((pt, idx) => {
            const loc = items[idx]?.hourly || {};
            const hourly = timeLabels.map((timeLabel, hIdx) => {
              const windFromDeg = Math.round(
                ((Number(loc.wind_direction_10m?.[hIdx] ?? 135) % 360) + 360) % 360
              );
              const upperFromDeg = Math.round(
                ((Number(loc.wind_direction_80m?.[hIdx] ?? windFromDeg) % 360) + 360) % 360
              );
              const windSpeedKmh = Math.round(Number(loc.wind_speed_10m?.[hIdx] ?? 12));
              const cloudSpeedKmh = Math.round(
                Number(loc.wind_speed_80m?.[hIdx] ?? Math.round(windSpeedKmh * 1.25))
              );
              return {
                timeLabel,
                cloudCover: Math.round(Number(loc.cloud_cover?.[hIdx] ?? 40)),
                cloudLow: Math.round(Number(loc.cloud_cover_low?.[hIdx] ?? 30)),
                cloudMid: Math.round(Number(loc.cloud_cover_mid?.[hIdx] ?? 25)),
                cloudHigh: Math.round(Number(loc.cloud_cover_high?.[hIdx] ?? 20)),
                windSpeedKmh,
                windDirectionDeg: windFromDeg,
                cloudDriftDeg: (upperFromDeg + 180) % 360,
                cloudSpeedKmh,
                precipChance: Math.round(Number(loc.precipitation_probability?.[hIdx] ?? 15)),
                precipMm: Number(Number(loc.precipitation?.[hIdx] ?? 0).toFixed(1)),
                tempC: Number(Number(loc.temperature_2m?.[hIdx] ?? 16).toFixed(1)),
                weatherCode: Math.round(Number(loc.weather_code?.[hIdx] ?? 2)),
                cape: Math.round(Number(loc.cape?.[hIdx] ?? 0)),
              };
            });

            return {
              row: pt.row,
              col: pt.col,
              sectorLabel: pt.sectorLabel,
              lat: pt.lat,
              lng: pt.lng,
              hourly,
            };
          });

          const payload = {
            grid: {
              mountainId,
              source: 'open-meteo-grid',
              sourceLabel: 'Grid Atmosfer Open-Meteo (9 Sektor · 35 km)',
              fetchedAt: new Date().toISOString(),
              centerLat: lat,
              centerLng: lng,
              spanDeg,
              timeLabels,
              nodes,
            },
          };

          weatherGridCache.set(cacheKey, {
            payload,
            expiresAt: Date.now() + 10 * 60 * 1000,
          });
          res.json(payload);
          return;
        }
      }
    } catch {
      // Gracefully fall back on client to cached / offline orographic grid
    }

    res.json({ grid: null });
  });

  // Live Doppler Weather Radar Manifest via RainViewer (free global/Indonesia composite tiles, 5-min cache)
  let radarManifestCache: { payload: unknown; expiresAt: number } | null = null;
  app.get('/api/weather-radar', async (_req, res) => {
    if (radarManifestCache && radarManifestCache.expiresAt > Date.now()) {
      res.json(radarManifestCache.payload);
      return;
    }
    try {
      const rvRes = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
        signal: AbortSignal.timeout(5000),
      });
      if (rvRes.ok) {
        const rv: any = await rvRes.json();
        const host =
          typeof rv?.host === 'string' && rv.host.startsWith('https://')
            ? rv.host
            : 'https://tilecache.rainviewer.com';
        const past = Array.isArray(rv?.radar?.past)
          ? rv.radar.past
              .filter((f: any) => f && typeof f.path === 'string' && Number.isFinite(Number(f.time)))
              .map((f: any) => ({
                time: Number(f.time),
                path: String(f.path),
                kind: 'past' as const,
              }))
          : [];
        const nowcast = Array.isArray(rv?.radar?.nowcast)
          ? rv.radar.nowcast
              .filter((f: any) => f && typeof f.path === 'string' && Number.isFinite(Number(f.time)))
              .map((f: any) => ({
                time: Number(f.time),
                path: String(f.path),
                kind: 'nowcast' as const,
              }))
          : [];
        const frames = [...past, ...nowcast];
        if (frames.length > 0) {
          const payload = {
            radar: {
              host,
              generated: Number(rv?.generated ?? Math.floor(Date.now() / 1000)),
              frames,
            },
          };
          radarManifestCache = {
            payload,
            expiresAt: Date.now() + 5 * 60 * 1000,
          };
          res.json(payload);
          return;
        }
      }
    } catch {
      // Fall back cleanly if RainViewer is unreachable
    }
    res.json({ radar: null });
  });

  // Real OpenStreetMap hiking footpath geometry proxy with strict snap & detour validation
  const trailRouteCache = new Map<string, { payload: unknown; expiresAt: number }>();

  app.get('/api/trail-route', async (req, res) => {
    const parsedWaypoints = parseWaypointsParam(req.query.waypoints);
    const startLat = Number(req.query.startLat);
    const startLng = Number(req.query.startLng);
    const endLat = Number(req.query.endLat);
    const endLng = Number(req.query.endLng);
    const midLat = req.query.midLat !== undefined ? Number(req.query.midLat) : NaN;
    const midLng = req.query.midLng !== undefined ? Number(req.query.midLng) : NaN;
    const expectedKm = Number(req.query.expectedKm) || 0;

    let waypoints: Coord[] = parsedWaypoints;
    if (waypoints.length < 2) {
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
      waypoints = hasMid
        ? [
            { lat: startLat, lng: startLng },
            { lat: midLat, lng: midLng },
            { lat: endLat, lng: endLng },
          ]
        : [
            { lat: startLat, lng: startLng },
            { lat: endLat, lng: endLng },
          ];
    }

    const cacheKey = `v5:${waypoints
      .map((pt) => `${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`)
      .join(';')}`;
    const cached = trailRouteCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    const start = waypoints[0];
    const end = waypoints[waypoints.length - 1];
    const directKm = Math.max(haversineMeters(start, end) / 1000, polylineDirectKm(waypoints));

    try {
      // 1. Try full multi-Pos OSRM ridge routing first so path honors every verified Pos
      let validated: {
        distanceKm: number;
        trailNames: string[];
        coordinates: Coord[];
        isPartial?: boolean;
      } | null = await fetchValidatedOsrmRoute(waypoints, expectedKm, directKm);

      // 2. Fallback to start -> mid -> end if an intermediate Pos has a minor OSM gap
      if (!validated && waypoints.length > 3) {
        const mid = waypoints[Math.floor(waypoints.length / 2)];
        validated = await fetchValidatedOsrmRoute([start, mid, end], expectedKm, directKm);
      }

      // 3. Fallback to start -> end direct OSM footpath
      if (!validated && waypoints.length > 2) {
        validated = await fetchValidatedOsrmRoute(
          [start, end],
          expectedKm,
          haversineMeters(start, end) / 1000
        );
      }

      // 4. Validated leg-by-leg stitching when >=60% of Pos-to-Pos legs exist on OSM
      if (!validated && waypoints.length >= 3) {
        validated = await fetchStitchedOsrmRoute(waypoints);
      }

      if (validated) {
        const payload = {
          source: 'osm-foot',
          sourceLabel: validated.isPartial
            ? 'Jalur Asli OpenStreetMap (Sebagian Segmen Panduan Langsung)'
            : 'Jalur Asli OpenStreetMap',
          distanceKm: validated.distanceKm,
          trailNames: validated.trailNames,
          coordinates: validated.coordinates,
          fetchedAt: new Date().toISOString(),
        };
        trailRouteCache.set(cacheKey, {
          payload,
          expiresAt: Date.now() + 24 * 3600 * 1000,
        });
        res.json(payload);
        return;
      }
    } catch {
      // Fall back honestly without fabricating zig-zags
    }

    res.json({
      source: 'direct-guide',
      sourceLabel: 'Garis Panduan Antar Pos',
      distanceKm: Number(directKm.toFixed(2)),
      trailNames: [],
      coordinates: [],
      fetchedAt: new Date().toISOString(),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    // Serve a WebSocket-free /@vite/client module when HMR is disabled in
    // Express middleware mode so remote HTTPS previews never throw
    // "WebSocket closed without opened." errors while preserving CSS injection.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`).forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay extends HTMLElement {
  constructor(err) {
    super();
    this.err = err;
  }
  close() {
    this.remove();
  }
}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MountBlanc server listening on http://localhost:${port}`);
  });
}

startServer();
