import { MountainInfo, MountainWeatherData, WeatherMapGridData } from '../types/hiking';
import { assessHypothermiaRisk, estimateSummitTemperatureC } from '../utils/hikingMath';
import {
  buildOfflineWeatherMapGrid,
  degreesToIndonesianCompass,
  estimateCloudBaseMeters,
  windFromToDriftBearingDeg,
} from '../utils/weatherMapMath';

const WEATHER_CACHE_PREFIX = 'mountblanc_weather_v3_';
const WEATHER_GRID_CACHE_PREFIX = 'mountblanc_weather_grid_v1_';

export function getCachedWeather(mountainId: string): MountainWeatherData | null {
  try {
    const raw = localStorage.getItem(`${WEATHER_CACHE_PREFIX}${mountainId}`);
    if (!raw) return null;
    return JSON.parse(raw) as MountainWeatherData;
  } catch {
    return null;
  }
}

export function saveCachedWeather(weather: MountainWeatherData): void {
  try {
    localStorage.setItem(`${WEATHER_CACHE_PREFIX}${weather.mountainId}`, JSON.stringify(weather));
  } catch {
    // Ignore storage quota issues
  }
}

export function getCachedWeatherMapGrid(mountainId: string): WeatherMapGridData | null {
  try {
    const raw = localStorage.getItem(`${WEATHER_GRID_CACHE_PREFIX}${mountainId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherMapGridData;
    if (!parsed || !Array.isArray(parsed.nodes) || parsed.nodes.length !== 9) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedWeatherMapGrid(grid: WeatherMapGridData): void {
  try {
    localStorage.setItem(`${WEATHER_GRID_CACHE_PREFIX}${grid.mountainId}`, JSON.stringify(grid));
  } catch {
    // Ignore storage quota issues
  }
}

export function buildLocalOfflineWeather(mountain: MountainInfo): MountainWeatherData {
  const cached = getCachedWeather(mountain.id);
  if (cached) {
    return {
      ...cached,
      source: 'offline-cache',
      sourceLabel: 'Cache Offline Tersimpan',
    };
  }

  const baseElev = mountain.posts[0]?.elevationM ?? 1500;
  const baseTemp = Number((22 - (baseElev / 1000) * 4.2).toFixed(1));
  const summitTemp = estimateSummitTemperatureC(baseTemp, baseElev, mountain.elevationM);
  const wind = mountain.elevationM >= 3400 ? 22 : 14;
  const { feelsLikeC, risk } = assessHypothermiaRisk(summitTemp, wind, 25);
  const now = new Date();
  const windDirectionDeg = 135;
  const cloudDriftDirectionDeg = windFromToDriftBearingDeg(windDirectionDeg);

  const hourly = Array.from({ length: 12 }, (_, idx) => {
    const hr = (now.getHours() + idx) % 24;
    const offset = Math.sin(((hr - 5) / 24) * Math.PI * 2) * 3;
    const t = Number((summitTemp + offset).toFixed(1));
    const p = hr >= 13 && hr <= 17 ? 40 : 15;
    return {
      timeLabel: `${String(hr).padStart(2, '0')}:00`,
      tempC: t,
      feelsLikeC: assessHypothermiaRisk(t, wind, p).feelsLikeC,
      windKmh: wind,
      windDirectionDeg: (windDirectionDeg + idx * 4) % 360,
      precipChance: p,
      precipMm: p >= 40 ? 0.6 : 0,
      humidity: 72,
      cloudCoverPercent: p >= 40 ? 64 : 35,
      cloudCoverLowPercent: p >= 40 ? 48 : 28,
      cloudCoverMidPercent: p >= 40 ? 45 : 22,
      cloudCoverHighPercent: 20,
      conditionCode: p >= 40 ? ('cloudy' as const) : ('partly-cloudy' as const),
      conditionText: p >= 40 ? 'Berawan' : 'Cerah Berawan',
    };
  });

  return {
    mountainId: mountain.id,
    source: 'offline-cache',
    sourceLabel: 'Estimasi Elevasi Offline',
    fetchedAt: now.toISOString(),
    basecampTempC: baseTemp,
    summitTempC: summitTemp,
    summitFeelsLikeC: feelsLikeC,
    windSpeedKmh: wind,
    windGustKmh: wind + 9,
    windDirection: degreesToIndonesianCompass(windDirectionDeg),
    windDirectionDeg,
    cloudDriftDirection: degreesToIndonesianCompass(cloudDriftDirectionDeg),
    cloudDriftDirectionDeg,
    cloudSpeedKmh: Math.round(wind * 1.25),
    cloudLayers: {
      lowPercent: 32,
      midPercent: 28,
      highPercent: 20,
      cloudBaseEstM: estimateCloudBaseMeters(baseElev, baseTemp, 72),
    },
    humidityPercent: 72,
    precipChancePercent: 25,
    visibilityKm: 9,
    pressureHpa: Math.round(1013 * Math.pow(1 - 0.0000225577 * mountain.elevationM, 5.25588)),
    uvIndex: 6,
    cloudCoverPercent: 35,
    conditionCode: 'partly-cloudy',
    conditionText: 'Cerah Berawan',
    hypothermiaRisk: risk,
    summitWindowNote: 'Mode offline aktif: gunakan perhitungan suhu puncak dan pantau perubahan awan secara visual.',
    severeAlert:
      feelsLikeC <= 3
        ? `Suhu terasa puncak diperkirakan ${feelsLikeC}°C. Siapkan lapisan insulasi hangat.`
        : null,
    hourly,
  };
}

export async function fetchMountainWeather(
  mountain: MountainInfo,
  isOfflineMode: boolean
): Promise<MountainWeatherData> {
  if (isOfflineMode || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return buildLocalOfflineWeather(mountain);
  }

  const baseElev = mountain.posts[0]?.elevationM ?? 1500;
  const summitCoord = mountain.posts[mountain.posts.length - 1]?.coordinates ?? mountain.center;

  try {
    const params = new URLSearchParams({
      lat: String(summitCoord.lat),
      lng: String(summitCoord.lng),
      baseElev: String(baseElev),
      summitElev: String(mountain.elevationM),
      mountainId: mountain.id,
    });
    const res = await fetch(`/api/weather?${params.toString()}`);
    if (!res.ok) {
      return buildLocalOfflineWeather(mountain);
    }
    const payload = (await res.json()) as {
      weather?: MountainWeatherData;
    };
    if (payload.weather) {
      saveCachedWeather(payload.weather);
      return payload.weather;
    }
    return buildLocalOfflineWeather(mountain);
  } catch {
    return buildLocalOfflineWeather(mountain);
  }
}

export async function fetchMountainWeatherMapGrid(
  mountain: MountainInfo,
  weather: MountainWeatherData,
  isOfflineMode: boolean
): Promise<WeatherMapGridData> {
  if (isOfflineMode || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    const cached = getCachedWeatherMapGrid(mountain.id);
    if (cached) {
      return {
        ...cached,
        source: 'offline-model',
        sourceLabel: 'Cache Grid Atmosfer Offline',
      };
    }
    return buildOfflineWeatherMapGrid(mountain, weather);
  }

  const summitCoord = mountain.posts[mountain.posts.length - 1]?.coordinates ?? mountain.center;
  try {
    const params = new URLSearchParams({
      lat: String(summitCoord.lat),
      lng: String(summitCoord.lng),
      mountainId: mountain.id,
    });
    const res = await fetch(`/api/weather-map?${params.toString()}`);
    if (res.ok) {
      const payload = (await res.json()) as { grid?: WeatherMapGridData | null };
      if (payload.grid && Array.isArray(payload.grid.nodes) && payload.grid.nodes.length === 9) {
        saveCachedWeatherMapGrid(payload.grid);
        return payload.grid;
      }
    }
  } catch {
    // Fall back below
  }

  const cached = getCachedWeatherMapGrid(mountain.id);
  if (cached) return cached;
  return buildOfflineWeatherMapGrid(mountain, weather);
}

export async function fetchWeatherRadarManifest(
  isOfflineMode: boolean
): Promise<import('../types/hiking').WeatherRadarManifest | null> {
  if (isOfflineMode || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return null;
  }
  try {
    const res = await fetch('/api/weather-radar');
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      radar?: import('../types/hiking').WeatherRadarManifest | null;
    };
    if (payload.radar && Array.isArray(payload.radar.frames) && payload.radar.frames.length > 0) {
      return payload.radar;
    }
  } catch {
    // Graceful fallback to procedural Doppler layer
  }
  return null;
}
