import { MountainInfo, MountainWeatherData } from '../types/hiking';
import { assessHypothermiaRisk, estimateSummitTemperatureC } from '../utils/hikingMath';

const WEATHER_CACHE_PREFIX = 'nusapuncak_weather_v1_';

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
      precipChance: p,
      humidity: 72,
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
    windDirection: 'Tenggara',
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
    if (res.status === 429) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      return buildLocalOfflineWeather(mountain);
    }
    if (!res.ok) {
      return buildLocalOfflineWeather(mountain);
    }
    const payload = (await res.json()) as {
      quotaExceeded?: boolean;
      weather?: MountainWeatherData;
    };
    if (payload.quotaExceeded) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
    if (payload.weather) {
      saveCachedWeather(payload.weather);
      return payload.weather;
    }
    return buildLocalOfflineWeather(mountain);
  } catch {
    return buildLocalOfflineWeather(mountain);
  }
}
