import {
  MountainInfo,
  MountainWeatherData,
  WeatherMapGridData,
  WeatherMapGridNode,
  WeatherMapHourFrame,
} from '../types/hiking';

export const INDONESIAN_COMPASS_8 = [
  'Utara',
  'Timur Laut',
  'Timur',
  'Tenggara',
  'Selatan',
  'Barat Daya',
  'Barat',
  'Barat Laut',
] as const;

export const SECTOR_LABELS_3X3: readonly string[] = [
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

export function normalizeDegrees(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

export function degreesToIndonesianCompass(deg: number): string {
  const norm = normalizeDegrees(deg);
  return INDONESIAN_COMPASS_8[Math.round(norm / 45) % 8];
}

export function indonesianCompassToDegrees(label: string): number {
  const normalized = label.trim().toLowerCase();
  const idx = INDONESIAN_COMPASS_8.findIndex((d) => d.toLowerCase() === normalized);
  return idx >= 0 ? idx * 45 : 135;
}

/**
 * Meteorological wind direction indicates where the wind blows FROM (0° = North).
 * The movement / drift bearing (where air & clouds travel TOWARD) is +180°.
 */
export function windFromToDriftBearingDeg(fromDeg: number): number {
  return normalizeDegrees(fromDeg + 180);
}

/**
 * Converts a compass travel bearing (0° = North/up, 90° = East/right, 180° = South/down)
 * into a 2D screen-space unit vector (vx right, vy down).
 */
export function bearingToScreenVector(travelBearingDeg: number): { vx: number; vy: number } {
  const rad = (normalizeDegrees(travelBearingDeg) * Math.PI) / 180;
  return {
    vx: Math.sin(rad),
    vy: -Math.cos(rad),
  };
}

/**
 * Magnus-Tetens dew point estimate (°C) from temperature (°C) and relative humidity (%).
 */
export function estimateDewPointC(tempC: number, humidityPercent: number): number {
  const rh = Math.max(5, Math.min(100, humidityPercent));
  const a = 17.27;
  const b = 237.7;
  const gamma = (a * tempC) / (b + tempC) + Math.log(rh / 100);
  const dew = (b * gamma) / (a - gamma);
  return Number(dew.toFixed(1));
}

/**
 * Espy's Lifted Condensation Level (LCL) approximation for mountain cloud base altitude (mdpl):
 * cloudBaseM = baseElevM + 125 * (T_base - Td_base).
 */
export function estimateCloudBaseMeters(
  baseElevM: number,
  baseTempC: number,
  humidityPercent: number
): number {
  const dewC = estimateDewPointC(baseTempC, humidityPercent);
  const spread = Math.max(0, baseTempC - dewC);
  return Math.round(baseElevM + 125 * spread);
}

export interface SummitCloudPositionAssessment {
  status: 'Di Atas Awan (Samudra Awan)' | 'Dalam Selimut Awan/Kabut' | 'Awan di Atas Puncak' | 'Langit Relatif Cerah';
  tone: 'emerald' | 'amber' | 'sky' | 'slate';
  summary: string;
}

export function evaluateSummitCloudPosition(params: {
  summitElevM: number;
  baseElevM: number;
  cloudBaseM: number;
  lowPercent: number;
  midPercent: number;
  totalCloudPercent: number;
}): SummitCloudPositionAssessment {
  const { summitElevM, cloudBaseM, lowPercent, midPercent, totalCloudPercent } = params;

  if (totalCloudPercent < 22 && lowPercent < 20 && midPercent < 20) {
    return {
      status: 'Langit Relatif Cerah',
      tone: 'emerald',
      summary: `Tutupan awan minim (${totalCloudPercent}%). Jarak pandang punggungan dan puncak cenderung terbuka.`,
    };
  }

  // Summit well above low cloud deck with low mid-level cloud cover => sea of clouds!
  if (lowPercent >= 40 && midPercent < 35 && summitElevM >= cloudBaseM + 350) {
    return {
      status: 'Di Atas Awan (Samudra Awan)',
      tone: 'emerald',
      summary: `Awan rendah berkumpul di sekitar ${cloudBaseM.toLocaleString('id-ID')} mdpl, sementara puncak (${summitElevM.toLocaleString('id-ID')} mdpl) berpeluang berada di atas lautan awan.`,
    };
  }

  // Summit inside cloud/fog envelope
  if ((midPercent >= 45 || totalCloudPercent >= 65) && cloudBaseM <= summitElevM + 180) {
    return {
      status: 'Dalam Selimut Awan/Kabut',
      tone: 'amber',
      summary: `Dasar awan diperkirakan di ~${cloudBaseM.toLocaleString('id-ID')} mdpl. Area punggungan atas hingga puncak berpotensi tertutup kabut tebal.`,
    };
  }

  return {
    status: 'Awan di Atas Puncak',
    tone: 'sky',
    summary: `Lapisan awan utama berada di atas ${Math.max(cloudBaseM, summitElevM + 200).toLocaleString('id-ID')} mdpl dengan tutupan total ${totalCloudPercent}%.`,
  };
}

/**
 * Smooth bilinear interpolation across a 3x3 row-major numeric grid.
 * normX in [0, 1] (West -> East), normY in [0, 1] (North -> South).
 */
export function bilinearInterpolate3x3(grid9: readonly number[], normX: number, normY: number): number {
  if (grid9.length < 9) return grid9[0] ?? 0;
  const cx = Math.max(0, Math.min(1, normX)) * 2;
  const cy = Math.max(0, Math.min(1, normY)) * 2;

  const x0 = Math.min(1, Math.floor(cx));
  const y0 = Math.min(1, Math.floor(cy));
  const x1 = x0 + 1;
  const y1 = y0 + 1;

  const fx = cx - x0;
  const fy = cy - y0;

  const v00 = grid9[y0 * 3 + x0];
  const v10 = grid9[y0 * 3 + x1];
  const v01 = grid9[y1 * 3 + x0];
  const v11 = grid9[y1 * 3 + x1];

  const top = v00 * (1 - fx) + v10 * fx;
  const bot = v01 * (1 - fx) + v11 * fx;
  return top * (1 - fy) + bot * fy;
}

/**
 * Bilinear interpolation for circular angles (degrees 0-359) using sin/cos vector averaging.
 */
export function bilinearInterpolateAngle3x3(
  angles9: readonly number[],
  normX: number,
  normY: number
): number {
  if (angles9.length < 9) return normalizeDegrees(angles9[0] ?? 0);
  const sins = angles9.map((a) => Math.sin((normalizeDegrees(a) * Math.PI) / 180));
  const coss = angles9.map((a) => Math.cos((normalizeDegrees(a) * Math.PI) / 180));
  const s = bilinearInterpolate3x3(sins, normX, normY);
  const c = bilinearInterpolate3x3(coss, normX, normY);
  const deg = (Math.atan2(s, c) * 180) / Math.PI;
  return normalizeDegrees(deg);
}

export interface SampledWeatherPoint {
  cloudCover: number;
  cloudLow: number;
  cloudMid: number;
  cloudHigh: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
  windDirectionLabel: string;
  cloudDriftDeg: number;
  cloudDriftLabel: string;
  cloudSpeedKmh: number;
  precipChance: number;
  precipMm: number;
  tempC: number;
}

export function sampleWeatherGridAtNormalized(
  grid: WeatherMapGridData,
  hourIndex: number,
  normX: number,
  normY: number
): SampledWeatherPoint {
  const safeHour = Math.max(0, Math.min(hourIndex, Math.max(0, grid.timeLabels.length - 1)));
  const frames = grid.nodes.map((node) => node.hourly[safeHour] ?? node.hourly[0]);

  const cloudCover = Math.round(
    bilinearInterpolate3x3(frames.map((f) => f.cloudCover), normX, normY)
  );
  const cloudLow = Math.round(
    bilinearInterpolate3x3(frames.map((f) => f.cloudLow), normX, normY)
  );
  const cloudMid = Math.round(
    bilinearInterpolate3x3(frames.map((f) => f.cloudMid), normX, normY)
  );
  const cloudHigh = Math.round(
    bilinearInterpolate3x3(frames.map((f) => f.cloudHigh), normX, normY)
  );
  const windSpeedKmh = Math.round(
    bilinearInterpolate3x3(frames.map((f) => f.windSpeedKmh), normX, normY)
  );
  const windDirectionDeg = Math.round(
    bilinearInterpolateAngle3x3(frames.map((f) => f.windDirectionDeg), normX, normY)
  );
  const cloudDriftDeg = Math.round(
    bilinearInterpolateAngle3x3(frames.map((f) => f.cloudDriftDeg), normX, normY)
  );
  const cloudSpeedKmh = Math.round(
    bilinearInterpolate3x3(frames.map((f) => f.cloudSpeedKmh), normX, normY)
  );
  const precipChance = Math.round(
    bilinearInterpolate3x3(frames.map((f) => f.precipChance), normX, normY)
  );
  const precipMm = Number(
    bilinearInterpolate3x3(frames.map((f) => f.precipMm), normX, normY).toFixed(1)
  );
  const tempC = Number(
    bilinearInterpolate3x3(frames.map((f) => f.tempC), normX, normY).toFixed(1)
  );

  return {
    cloudCover: Math.max(0, Math.min(100, cloudCover)),
    cloudLow: Math.max(0, Math.min(100, cloudLow)),
    cloudMid: Math.max(0, Math.min(100, cloudMid)),
    cloudHigh: Math.max(0, Math.min(100, cloudHigh)),
    windSpeedKmh: Math.max(0, windSpeedKmh),
    windDirectionDeg: normalizeDegrees(windDirectionDeg),
    windDirectionLabel: degreesToIndonesianCompass(windDirectionDeg),
    cloudDriftDeg: normalizeDegrees(cloudDriftDeg),
    cloudDriftLabel: degreesToIndonesianCompass(cloudDriftDeg),
    cloudSpeedKmh: Math.max(0, cloudSpeedKmh),
    precipChance: Math.max(0, Math.min(100, precipChance)),
    precipMm: Math.max(0, precipMm),
    tempC,
  };
}

export interface DominantCloudSummary {
  densestSector: string;
  densestCloudPercent: number;
  clearestSector: string;
  clearestCloudPercent: number;
  movingTowardLabel: string;
  movingTowardDeg: number;
  avgCloudCover: number;
  maxPrecipChance: number;
}

export function summarizeDominantCloudSectors(
  grid: WeatherMapGridData,
  hourIndex: number
): DominantCloudSummary {
  const safeHour = Math.max(0, Math.min(hourIndex, Math.max(0, grid.timeLabels.length - 1)));
  let densest = { label: 'Puncak', pct: -1 };
  let clearest = { label: 'Puncak', pct: 101 };
  let sumCloud = 0;
  let maxPrecip = 0;

  for (const node of grid.nodes) {
    const f = node.hourly[safeHour] ?? node.hourly[0];
    if (!f) continue;
    sumCloud += f.cloudCover;
    if (f.precipChance > maxPrecip) maxPrecip = f.precipChance;
    if (f.cloudCover > densest.pct) {
      densest = { label: node.sectorLabel, pct: f.cloudCover };
    }
    if (f.cloudCover < clearest.pct) {
      clearest = { label: node.sectorLabel, pct: f.cloudCover };
    }
  }

  const centerNode = grid.nodes[4] ?? grid.nodes[0];
  const centerFrame = centerNode?.hourly[safeHour] ?? centerNode?.hourly[0];
  const driftDeg = normalizeDegrees(centerFrame?.cloudDriftDeg ?? 315);

  return {
    densestSector: densest.label,
    densestCloudPercent: Math.max(0, Math.round(densest.pct)),
    clearestSector: clearest.label,
    clearestCloudPercent: Math.min(100, Math.round(clearest.pct)),
    movingTowardLabel: degreesToIndonesianCompass(driftDeg),
    movingTowardDeg: Math.round(driftDeg),
    avgCloudCover: grid.nodes.length > 0 ? Math.round(sumCloud / grid.nodes.length) : 0,
    maxPrecipChance: Math.round(maxPrecip),
  };
}

/**
 * Deterministic physically-consistent offline 3x3 atmospheric grid around a mountain peak
 * using orographic windward condensation (windward flanks collect thicker clouds).
 */
export function buildOfflineWeatherMapGrid(
  mountain: MountainInfo,
  weather: MountainWeatherData
): WeatherMapGridData {
  const summitCoord = mountain.posts[mountain.posts.length - 1]?.coordinates ?? mountain.center;
  const spanDeg = 0.16; // ~17.8 km radius around peak
  const baseWindFromDeg =
    weather.windDirectionDeg ?? indonesianCompassToDegrees(weather.windDirection);
  const timeLabels =
    weather.hourly.length > 0
      ? weather.hourly.map((h) => h.timeLabel)
      : Array.from({ length: 12 }, (_, i) => `${String((new Date().getHours() + i) % 24).padStart(2, '0')}:00`);

  const nodes: WeatherMapGridNode[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const idx = row * 3 + col;
      // row 0 = North (+lat), row 2 = South (-lat); col 0 = West (-lng), col 2 = East (+lng)
      const dLat = (1 - row) * spanDeg;
      const dLng = (col - 1) * spanDeg;
      const lat = Number((summitCoord.lat + dLat).toFixed(5));
      const lng = Number((summitCoord.lng + dLng).toFixed(5));

      // Sector unit direction from peak (east = +x, north = +y)
      const sx = col - 1;
      const sy = 1 - row;

      const hourly: WeatherMapHourFrame[] = timeLabels.map((timeLabel, hIdx) => {
        const h = weather.hourly[hIdx];
        // Slight realistic diurnal wind veering (+4° per hour oscillation)
        const windFromDeg = normalizeDegrees(
          (h?.windDirectionDeg ?? baseWindFromDeg) + Math.round(Math.sin(hIdx * 0.55) * 14) + (col - 1) * 5
        );
        const cloudDriftDeg = windFromToDriftBearingDeg(normalizeDegrees(windFromDeg + 12));

        // Windward sector receives +16% orographic cloud build-up; leeward receives -12% rain shadow
        const fromRad = (windFromDeg * Math.PI) / 180;
        const windwardX = Math.sin(fromRad);
        const windwardY = Math.cos(fromRad);
        const dot = sx * windwardX + sy * windwardY; // >0 means windward side

        const baseCloud = h?.cloudCoverPercent ?? weather.cloudCoverPercent;
        const hourWave = Math.sin((hIdx + col * 0.7 - row * 0.5) * 0.75) * 10;
        const centerOrographicBoost = row === 1 && col === 1 ? 8 : 0;
        const cloudCover = Math.max(
          5,
          Math.min(100, Math.round(baseCloud + dot * 15 + centerOrographicBoost + hourWave))
        );
        const cloudLow = Math.max(
          0,
          Math.min(100, Math.round((h?.cloudCoverLowPercent ?? weather.cloudLayers?.lowPercent ?? cloudCover * 0.7) + dot * 14))
        );
        const cloudMid = Math.max(
          0,
          Math.min(100, Math.round((h?.cloudCoverMidPercent ?? weather.cloudLayers?.midPercent ?? cloudCover * 0.65) + centerOrographicBoost))
        );
        const cloudHigh = Math.max(
          0,
          Math.min(100, Math.round((h?.cloudCoverHighPercent ?? weather.cloudLayers?.highPercent ?? cloudCover * 0.45) + hourWave * 0.5))
        );

        const baseWind = h?.windKmh ?? weather.windSpeedKmh;
        const windSpeedKmh = Math.max(
          4,
          Math.round(baseWind + (row === 1 && col === 1 ? 5 : 0) + dot * 3)
        );
        const cloudSpeedKmh = Math.max(6, Math.round(windSpeedKmh * 1.25));
        const basePrecip = h?.precipChance ?? weather.precipChancePercent;
        const precipChance = Math.max(
          0,
          Math.min(100, Math.round(basePrecip + dot * 12 + centerOrographicBoost * 0.5))
        );
        const precipMm =
          h?.precipMm ?? Number((precipChance >= 50 ? ((precipChance - 40) / 20) * 1.4 : 0).toFixed(1));
        const tempC = Number(
          ((h?.tempC ?? weather.summitTempC) + (row === 1 && col === 1 ? 0 : 2.8)).toFixed(1)
        );

        return {
          timeLabel,
          cloudCover,
          cloudLow,
          cloudMid,
          cloudHigh,
          windSpeedKmh,
          windDirectionDeg: windFromDeg,
          cloudDriftDeg,
          cloudSpeedKmh,
          precipChance,
          precipMm,
          tempC,
        };
      });

      nodes.push({
        row,
        col,
        sectorLabel: SECTOR_LABELS_3X3[idx],
        lat,
        lng,
        hourly,
      });
    }
  }

  return {
    mountainId: mountain.id,
    source: 'offline-model',
    sourceLabel: 'Model Orografis Lokal (Offline)',
    fetchedAt: weather.fetchedAt,
    centerLat: summitCoord.lat,
    centerLng: summitCoord.lng,
    spanDeg,
    timeLabels,
    nodes,
  };
}

/**
 * Exact meteorological Doppler Radar color ramp matching BMKG / RainViewer style:
 * <0.16 transparent -> cyan/aqua (light clouds/drizzle) -> cobalt blue (light rain)
 * -> vivid green (moderate rain) -> yellow (heavy rain) -> orange/crimson (storm core).
 */
export function dopplerIntensityToRgba(
  intensity01: number,
  maxAlpha = 215
): [number, number, number, number] {
  const v = Math.max(0, Math.min(1, intensity01));
  if (v < 0.16) return [0, 0, 0, 0];

  const stops: Array<{ t: number; r: number; g: number; b: number; a: number }> = [
    { t: 0.16, r: 103, g: 232, b: 249, a: 0.42 }, // light cyan mist
    { t: 0.32, r: 34, g: 211, b: 238, a: 0.68 },  // bright cyan
    { t: 0.48, r: 59, g: 130, b: 246, a: 0.78 },  // cobalt blue
    { t: 0.62, r: 34, g: 197, b: 94, a: 0.86 },   // vivid radar green
    { t: 0.78, r: 234, g: 179, b: 8, a: 0.92 },   // heavy yellow
    { t: 0.90, r: 249, g: 115, b: 22, a: 0.96 },  // storm orange
    { t: 1.00, r: 239, g: 68, b: 68, a: 1.00 },   // extreme red core
  ];

  for (let i = 1; i < stops.length; i++) {
    const prev = stops[i - 1];
    const next = stops[i];
    if (v <= next.t) {
      const f = (v - prev.t) / Math.max(1e-5, next.t - prev.t);
      return [
        Math.round(prev.r + (next.r - prev.r) * f),
        Math.round(prev.g + (next.g - prev.g) * f),
        Math.round(prev.b + (next.b - prev.b) * f),
        Math.round((prev.a + (next.a - prev.a) * f) * maxAlpha),
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last.r, last.g, last.b, Math.round(last.a * maxAlpha)];
}

/**
 * Deterministic 2D value noise + 3-octave fBm for realistic organic Doppler cloud/rain cells
 * during 12-hour forecast playback or offline mode.
 */
function hash2D(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function sampleOrganicDopplerNoise(x: number, y: number, driftX = 0, driftY = 0): number {
  const sx = x + driftX;
  const sy = y + driftY;
  const o1 = valueNoise2D(sx * 1.0, sy * 1.0) * 0.56;
  const o2 = valueNoise2D(sx * 2.3 + 11.4, sy * 2.3 + 5.7) * 0.29;
  const o3 = valueNoise2D(sx * 5.1 + 27.9, sy * 5.1 + 19.3) * 0.15;
  return Math.max(0, Math.min(1, o1 + o2 + o3));
}

const ID_MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'] as const;

export function formatRadarTimestampWib(unixSec: number): { timeWib: string; dateWib: string } {
  // Convert to UTC+7 (WIB) deterministically independent of host timezone
  const wibMs = unixSec * 1000 + 7 * 3600 * 1000;
  const d = new Date(wibMs);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const mon = ID_MONTHS_SHORT[d.getUTCMonth()] ?? 'JAN';
  const year = d.getUTCFullYear();
  return {
    timeWib: `${hh}.${mm} WIB`,
    dateWib: `${day} ${mon} ${year}`,
  };
}

export interface LightningRiskCell {
  sectorLabel: string;
  lat: number;
  lng: number;
  severity: 'Tinggi' | 'Waspada';
  cape: number;
  precipChance: number;
}

export function evaluateLightningZones(
  grid: WeatherMapGridData,
  hourIndex: number
): LightningRiskCell[] {
  const safeHour = Math.max(0, Math.min(hourIndex, Math.max(0, grid.timeLabels.length - 1)));
  const cells: LightningRiskCell[] = [];
  for (const node of grid.nodes) {
    const f = node.hourly[safeHour] ?? node.hourly[0];
    if (!f) continue;
    const isStormCode = (f.weatherCode ?? 0) >= 95;
    const highCape = (f.cape ?? 0) >= 900;
    const intenseConvectiveRain = f.precipChance >= 65 && (f.precipMm >= 1.0 || f.cloudCover >= 85);
    if (isStormCode || highCape || intenseConvectiveRain) {
      cells.push({
        sectorLabel: node.sectorLabel,
        lat: node.lat,
        lng: node.lng,
        severity: isStormCode || (f.cape ?? 0) >= 1400 || f.precipChance >= 80 ? 'Tinggi' : 'Waspada',
        cape: f.cape ?? 0,
        precipChance: f.precipChance,
      });
    }
  }
  return cells;
}

export const WEATHER_MAP_MIN_ZOOM = 4;
export const WEATHER_MAP_MAX_ZOOM = 18;
export const WEATHER_MAP_DEFAULT_ZOOM = 7.8;

/**
 * Maximum native zoom level supported by each basemap provider in Indonesia
 * before returning placeholder "Map data not yet available" tiles.
 * Zooming above these values upscales cleanly from the native ceiling.
 */
export function getWeatherBasemapMaxNativeZoom(
  baseStyle: 'radar-light' | 'topo' | 'satellite'
): number {
  if (baseStyle === 'satellite') return 18;
  if (baseStyle === 'topo') return 17;
  return 16; // Esri World_Light_Gray_Base & Reference
}

export function clampWeatherZoom(zoom: number): number {
  return Number(Math.max(WEATHER_MAP_MIN_ZOOM, Math.min(WEATHER_MAP_MAX_ZOOM, zoom)).toFixed(2));
}

export function clampWeatherPanOffset(
  summitLat: number,
  summitLng: number,
  rawPanLat: number,
  rawPanLng: number
): { lat: number; lng: number } {
  const targetLat = Math.max(-25, Math.min(25, summitLat + rawPanLat));
  const targetLng = Math.max(75, Math.min(165, summitLng + rawPanLng));
  return {
    lat: targetLat - summitLat,
    lng: targetLng - summitLng,
  };
}

function clampMercatorLat(lat: number): number {
  return Math.max(-85.05112878, Math.min(85.05112878, lat));
}

export function mercatorLatLngToWorldPx(
  lat: number,
  lng: number,
  zoom: number,
  tileSize = 256
): { x: number; y: number } {
  const scale = tileSize * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const latRad = (clampMercatorLat(lat) * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * scale;
  return { x, y };
}

export function mercatorWorldPxToLatLng(
  wx: number,
  wy: number,
  zoom: number,
  tileSize = 256
): { lat: number; lng: number } {
  const scale = tileSize * Math.pow(2, zoom);
  const lng = (wx / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * wy) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat: clampMercatorLat(lat), lng };
}

/**
 * Computes the updated panOffset when zooming from `currentZoom` to `nextZoom`
 * so that the geographic point under `(anchorX, anchorY)` stays locked on screen.
 */
export function computeZoomAnchoredPanOffset(params: {
  summitLat: number;
  summitLng: number;
  panLat: number;
  panLng: number;
  currentZoom: number;
  nextZoom: number;
  anchorX: number;
  anchorY: number;
  viewportW: number;
  viewportH: number;
}): { lat: number; lng: number } {
  const {
    summitLat,
    summitLng,
    panLat,
    panLng,
    currentZoom,
    nextZoom,
    anchorX,
    anchorY,
    viewportW,
    viewportH,
  } = params;

  const viewCenterLat = clampMercatorLat(summitLat + panLat);
  const viewCenterLng = summitLng + panLng;
  const centerWorldOld = mercatorLatLngToWorldPx(viewCenterLat, viewCenterLng, currentZoom);

  const offsetX = anchorX - viewportW / 2;
  const offsetY = anchorY - viewportH / 2;
  const anchorGeo = mercatorWorldPxToLatLng(
    centerWorldOld.x + offsetX,
    centerWorldOld.y + offsetY,
    currentZoom
  );

  const anchorWorldNew = mercatorLatLngToWorldPx(anchorGeo.lat, anchorGeo.lng, nextZoom);
  const nextCenterGeo = mercatorWorldPxToLatLng(
    anchorWorldNew.x - offsetX,
    anchorWorldNew.y - offsetY,
    nextZoom
  );

  return clampWeatherPanOffset(
    summitLat,
    summitLng,
    nextCenterGeo.lat - summitLat,
    nextCenterGeo.lng - summitLng
  );
}

export interface CroppedTileDrawRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/**
 * Crops an upscaled tile rectangle to the visible viewport so low-zoom Doppler radar tiles
 * (z <= 7) render cleanly on canvas even at extreme zoom levels (z = 18) without exceeding
 * GPU/DOM image texture limits.
 */
export function computeCroppedTileDrawRect(
  tileLeft: number,
  tileTop: number,
  tileSizePx: number,
  viewportW: number,
  viewportH: number,
  sourceTilePx = 256
): CroppedTileDrawRect | null {
  if (tileSizePx <= 0 || viewportW <= 0 || viewportH <= 0) return null;
  const dx = Math.max(0, tileLeft);
  const dy = Math.max(0, tileTop);
  const dx2 = Math.min(viewportW, tileLeft + tileSizePx);
  const dy2 = Math.min(viewportH, tileTop + tileSizePx);
  const dw = dx2 - dx;
  const dh = dy2 - dy;
  if (dw <= 0 || dh <= 0) return null;

  const sx = ((dx - tileLeft) / tileSizePx) * sourceTilePx;
  const sy = ((dy - tileTop) / tileSizePx) * sourceTilePx;
  const sw = (dw / tileSizePx) * sourceTilePx;
  const sh = (dh / tileSizePx) * sourceTilePx;
  return { sx, sy, sw, sh, dx, dy, dw, dh };
}

