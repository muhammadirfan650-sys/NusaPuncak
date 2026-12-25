import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ConditionCode = 'clear' | 'partly-cloudy' | 'cloudy' | 'fog' | 'rain' | 'storm';

function mapGoogleCondition(type?: string): { code: ConditionCode; text: string } {
  const t = (type || '').toUpperCase();
  if (t.includes('THUNDER') || t.includes('STORM')) return { code: 'storm', text: 'Badai Petir' };
  if (t.includes('RAIN') || t.includes('DRIZZLE') || t.includes('SHOWER'))
    return { code: 'rain', text: 'Hujan Pegunungan' };
  if (t.includes('FOG') || t.includes('MIST') || t.includes('HAZE'))
    return { code: 'fog', text: 'Berkabut Tebal' };
  if (t.includes('PARTLY') || t.includes('MOSTLY_CLEAR'))
    return { code: 'partly-cloudy', text: 'Cerah Berawan' };
  if (t.includes('CLOUD') || t.includes('OVERCAST')) return { code: 'cloudy', text: 'Berawan' };
  return { code: 'clear', text: 'Cerah' };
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

function buildFallbackWeather(
  mountainId: string,
  baseElev: number,
  summitElev: number,
  quotaExceeded = false
) {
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
      precipChance: p,
      humidity: hr >= 13 && hr <= 20 ? 78 : 64,
      conditionCode: cond.code,
      conditionText: cond.text,
    };
  });

  return {
    quotaExceeded,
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
      windDirection: 'Tenggara',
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

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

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

    const gmpKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    let quotaExceeded = false;

    // 1. Primary: Google Maps Platform Weather API
    if (gmpKey) {
      try {
        const currentUrl = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
        currentUrl.searchParams.set('key', gmpKey);
        currentUrl.searchParams.set('location.latitude', String(lat));
        currentUrl.searchParams.set('location.longitude', String(lng));
        currentUrl.searchParams.set('unitsSystem', 'METRIC');

        const hourlyUrl = new URL('https://weather.googleapis.com/v1/forecast/hours:lookup');
        hourlyUrl.searchParams.set('key', gmpKey);
        hourlyUrl.searchParams.set('location.latitude', String(lat));
        hourlyUrl.searchParams.set('location.longitude', String(lng));
        hourlyUrl.searchParams.set('hours', '12');
        hourlyUrl.searchParams.set('pageSize', '12');

        const headers = {
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        };

        const [curRes, hrRes] = await Promise.all([
          fetch(currentUrl.toString(), { headers, signal: AbortSignal.timeout(4500) }),
          fetch(hourlyUrl.toString(), { headers, signal: AbortSignal.timeout(4500) }),
        ]);

        if (curRes.status === 429 || hrRes.status === 429) {
          quotaExceeded = true;
        }

        if (curRes.ok) {
          const curData: any = await curRes.json();
          if (curData?.error?.status === 'RESOURCE_EXHAUSTED') {
            quotaExceeded = true;
          } else if (curData?.temperature?.degrees !== undefined) {
            const baseTemp = Number(curData.temperature.degrees);
            const summitTemp = estimateSummitTemp(baseTemp, baseElev, summitElev);
            const windSpeedKmh = Math.round(curData.wind?.speed?.value ?? 14);
            const windGustKmh = Math.round(curData.wind?.gust?.value ?? windSpeedKmh + 8);
            const windDeg = curData.wind?.direction?.degrees ?? 135;
            const precipChance = Math.round(curData.precipitation?.probability?.percent ?? 20);
            const mapped = mapGoogleCondition(curData.weatherCondition?.type);
            const { feelsLikeC, risk } = computeRisk(summitTemp, windSpeedKmh, precipChance);
            const { severeAlert, summitWindowNote } = buildSafetyAdvisories(
              feelsLikeC,
              windSpeedKmh,
              precipChance,
              mapped.code
            );

            let hourly: any[] = [];
            if (hrRes.ok) {
              const hrData: any = await hrRes.json();
              hourly = (hrData.forecastHours || []).slice(0, 12).map((h: any) => {
                const hh = h.displayDateTime?.hours ?? 0;
                const hBase = h.temperature?.degrees ?? baseTemp;
                const hSummit = estimateSummitTemp(hBase, baseElev, summitElev);
                const hWind = Math.round(h.wind?.speed?.value ?? windSpeedKmh);
                const hPrecip = Math.round(h.precipitation?.probability?.percent ?? precipChance);
                const hCond = mapGoogleCondition(h.weatherCondition?.type);
                return {
                  timeLabel: `${String(hh).padStart(2, '0')}:00`,
                  tempC: hSummit,
                  feelsLikeC: computeRisk(hSummit, hWind, hPrecip).feelsLikeC,
                  windKmh: hWind,
                  precipChance: hPrecip,
                  humidity: Math.round(h.relativeHumidity ?? 70),
                  conditionCode: hCond.code,
                  conditionText: hCond.text,
                };
              });
            }

            res.json({
              quotaExceeded: false,
              weather: {
                mountainId,
                source: 'google-weather',
                sourceLabel: 'Google Maps Weather API (Real-Time)',
                fetchedAt: curData.currentTime || new Date().toISOString(),
                basecampTempC: Number(baseTemp.toFixed(1)),
                summitTempC: summitTemp,
                summitFeelsLikeC: feelsLikeC,
                windSpeedKmh,
                windGustKmh,
                windDirection: degreesToIndonesianCardinal(windDeg),
                humidityPercent: Math.round(curData.relativeHumidity ?? 70),
                precipChancePercent: precipChance,
                visibilityKm: Number((curData.visibility?.distance ?? 10).toFixed(1)),
                pressureHpa: Math.round(curData.airPressure?.meanSeaLevelMillibars ?? 1012),
                uvIndex: Math.round(curData.uvIndex ?? 5),
                cloudCoverPercent: Math.round(curData.cloudCover ?? 40),
                conditionCode: mapped.code,
                conditionText: mapped.text,
                hypothermiaRisk: risk,
                summitWindowNote,
                severeAlert,
                hourly:
                  hourly.length > 0
                    ? hourly
                    : buildFallbackWeather(mountainId, baseElev, summitElev).weather.hourly,
              },
            });
            return;
          }
        }
      } catch {
        // Proceed to Open-Meteo real-time fallback
      }
    }

    // 2. Secondary Real-Time Meteorological Source: Open-Meteo (no key required)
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
        'temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m'
      );
      omUrl.searchParams.set('forecast_hours', '12');
      omUrl.searchParams.set('timezone', 'Asia/Jakarta');

      const omRes = await fetch(omUrl.toString(), { signal: AbortSignal.timeout(4500) });
      if (omRes.ok) {
        const om: any = await omRes.json();
        const cur = om.current || {};
        const modelElev = Number(om.elevation ?? baseElev);
        const rawTemp = Number(cur.temperature_2m ?? 16);
        // Normalize basecamp & summit temperatures from model grid elevation
        const basecampTempC = Number((rawTemp - ((baseElev - modelElev) / 100) * 0.65).toFixed(1));
        const summitTempC = estimateSummitTemp(basecampTempC, baseElev, summitElev);
        const windSpeedKmh = Math.round(cur.wind_speed_10m ?? 14);
        const windGustKmh = Math.round(cur.wind_gusts_10m ?? windSpeedKmh + 8);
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
          const hPrecip = Math.round(om.hourly?.precipitation_probability?.[idx] ?? precipChance);
          const hCond = mapWmoCondition(Number(om.hourly?.weather_code?.[idx] ?? 2));
          return {
            timeLabel: hh,
            tempC: hSummit,
            feelsLikeC: computeRisk(hSummit, hWind, hPrecip).feelsLikeC,
            windKmh: hWind,
            precipChance: hPrecip,
            humidity: Math.round(om.hourly?.relative_humidity_2m?.[idx] ?? 72),
            conditionCode: hCond.code,
            conditionText: hCond.text,
          };
        });

        res.json({
          quotaExceeded,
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
            windDirection: degreesToIndonesianCardinal(Number(cur.wind_direction_10m ?? 135)),
            humidityPercent: Math.round(cur.relative_humidity_2m ?? 75),
            precipChancePercent: precipChance,
            visibilityKm: mapped.code === 'fog' ? 1.5 : mapped.code === 'rain' ? 4.5 : 12,
            pressureHpa: Math.round(cur.surface_pressure ?? 820),
            uvIndex: mapped.code === 'clear' ? 8 : 4,
            cloudCoverPercent: Math.round(cur.cloud_cover ?? 45),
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

    res.json(buildFallbackWeather(mountainId, baseElev, summitElev, quotaExceeded));
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`NusaPuncak server listening on http://localhost:${port}`);
  });
}

startServer();
