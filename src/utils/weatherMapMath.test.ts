import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEATHER_MAP_MAX_ZOOM,
  WEATHER_MAP_MIN_ZOOM,
  bearingToScreenVector,
  bilinearInterpolate3x3,
  bilinearInterpolateAngle3x3,
  buildOfflineWeatherMapGrid,
  clampWeatherZoom,
  computeCroppedTileDrawRect,
  computeZoomAnchoredPanOffset,
  degreesToIndonesianCompass,
  dopplerIntensityToRgba,
  estimateCloudBaseMeters,
  estimateDewPointC,
  evaluateLightningZones,
  evaluateSummitCloudPosition,
  formatRadarTimestampWib,
  getWeatherBasemapMaxNativeZoom,
  mercatorLatLngToWorldPx,
  mercatorWorldPxToLatLng,
  sampleOrganicDopplerNoise,
  sampleWeatherGridAtNormalized,
  summarizeDominantCloudSectors,
  windFromToDriftBearingDeg,
} from './weatherMapMath.ts';
import { INDONESIAN_MOUNTAINS } from '../data/mountains.ts';
import { MountainWeatherData } from '../types/hiking.ts';

test('windFromToDriftBearingDeg converts wind-from direction to cloud travel direction', () => {
  // Wind blowing FROM Southeast (135°) pushes clouds TOWARD Northwest (315°)
  assert.equal(windFromToDriftBearingDeg(135), 315);
  assert.equal(degreesToIndonesianCompass(135), 'Tenggara');
  assert.equal(degreesToIndonesianCompass(315), 'Barat Laut');

  // Wind blowing FROM North (0°) pushes clouds South (180°)
  assert.equal(windFromToDriftBearingDeg(0), 180);
  const southVec = bearingToScreenVector(180);
  assert.ok(Math.abs(southVec.vx) < 1e-6);
  assert.ok(Math.abs(southVec.vy - 1) < 1e-6);

  // Travel East (90°) => vx = +1, vy = 0
  const eastVec = bearingToScreenVector(90);
  assert.ok(Math.abs(eastVec.vx - 1) < 1e-6);
  assert.ok(Math.abs(eastVec.vy) < 1e-6);
});

test('estimateDewPointC and estimateCloudBaseMeters give realistic mountain LCL values', () => {
  // At 100% humidity, dew point equals temperature and cloud base sits right at basecamp elevation
  assert.equal(estimateDewPointC(15, 100), 15);
  assert.equal(estimateCloudBaseMeters(1800, 15, 100), 1800);

  // At 70% humidity and 18°C at 1500 mdpl, dew point ~12.4°C => cloud base ~2200 mdpl
  const baseM = estimateCloudBaseMeters(1500, 18, 70);
  assert.ok(baseM >= 2050 && baseM <= 2350, `Expected cloud base near 2200m, got ${baseM}`);
});

test('evaluateSummitCloudPosition distinguishes sea of clouds vs fogged summit vs clear sky', () => {
  const seaOfClouds = evaluateSummitCloudPosition({
    summitElevM: 3676,
    baseElevM: 2100,
    cloudBaseM: 2500,
    lowPercent: 72,
    midPercent: 18,
    totalCloudPercent: 60,
  });
  assert.equal(seaOfClouds.status, 'Di Atas Awan (Samudra Awan)');

  const inFog = evaluateSummitCloudPosition({
    summitElevM: 3145,
    baseElevM: 1800,
    cloudBaseM: 2300,
    lowPercent: 65,
    midPercent: 80,
    totalCloudPercent: 88,
  });
  assert.equal(inFog.status, 'Dalam Selimut Awan/Kabut');

  const clear = evaluateSummitCloudPosition({
    summitElevM: 2565,
    baseElevM: 1500,
    cloudBaseM: 2900,
    lowPercent: 10,
    midPercent: 8,
    totalCloudPercent: 14,
  });
  assert.equal(clear.status, 'Langit Relatif Cerah');
});

test('bilinearInterpolate3x3 and bilinearInterpolateAngle3x3 handle corners, center, and 350°/10° wraparound', () => {
  const grid = [
    10, 20, 30,
    40, 50, 60,
    70, 80, 90,
  ];
  assert.equal(bilinearInterpolate3x3(grid, 0, 0), 10);
  assert.equal(bilinearInterpolate3x3(grid, 0.5, 0.5), 50);
  assert.equal(bilinearInterpolate3x3(grid, 1, 1), 90);
  assert.equal(bilinearInterpolate3x3(grid, 0.25, 0.25), 30);

  // Circular wrap-around average between 350° and 10° must be ~0° (North), NOT 180° (South)
  const wrapAngles = [
    350, 0, 10,
    350, 0, 10,
    350, 0, 10,
  ];
  const mid = bilinearInterpolateAngle3x3(wrapAngles, 0.5, 0.5);
  assert.ok(mid <= 1 || mid >= 359, `Expected ~0° across North wrap-around, got ${mid}`);
});

test('buildOfflineWeatherMapGrid builds 9 valid spatial nodes and summarizes dominant cloud sectors', () => {
  const semeru = INDONESIAN_MOUNTAINS[0];
  const sampleWeather: MountainWeatherData = {
    mountainId: semeru.id,
    source: 'open-meteo',
    sourceLabel: 'Test',
    fetchedAt: new Date().toISOString(),
    basecampTempC: 16,
    summitTempC: 6,
    summitFeelsLikeC: 2,
    windSpeedKmh: 20,
    windGustKmh: 30,
    windDirection: 'Tenggara',
    windDirectionDeg: 135,
    cloudDriftDirection: 'Barat Laut',
    cloudDriftDirectionDeg: 315,
    cloudSpeedKmh: 24,
    cloudLayers: { lowPercent: 55, midPercent: 45, highPercent: 25, cloudBaseEstM: 2550 },
    humidityPercent: 78,
    precipChancePercent: 35,
    visibilityKm: 8,
    pressureHpa: 680,
    uvIndex: 6,
    cloudCoverPercent: 58,
    conditionCode: 'cloudy',
    conditionText: 'Berawan',
    hypothermiaRisk: 'Tinggi',
    summitWindowNote: 'Test note',
    severeAlert: null,
    hourly: Array.from({ length: 12 }, (_, i) => ({
      timeLabel: `${String(i).padStart(2, '0')}:00`,
      tempC: 6 + i * 0.2,
      feelsLikeC: 2,
      windKmh: 18 + (i % 4),
      windDirectionDeg: 135,
      precipChance: 30,
      humidity: 75,
      cloudCoverPercent: 55,
      conditionCode: 'cloudy',
      conditionText: 'Berawan',
    })),
  };

  const grid = buildOfflineWeatherMapGrid(semeru, sampleWeather);
  assert.equal(grid.nodes.length, 9);
  assert.equal(grid.timeLabels.length, 12);
  assert.equal(grid.nodes[4].sectorLabel, 'Puncak');

  const sampled = sampleWeatherGridAtNormalized(grid, 0, 0.5, 0.5);
  assert.ok(sampled.cloudCover >= 0 && sampled.cloudCover <= 100);
  assert.ok(sampled.windSpeedKmh > 0);
  assert.ok(sampled.cloudDriftLabel.length > 0);

  const summary = summarizeDominantCloudSectors(grid, 0);
  assert.ok(summary.densestCloudPercent >= summary.clearestCloudPercent);
  assert.ok(summary.movingTowardLabel.length > 0);
});

test('dopplerIntensityToRgba produces transparent low values and cyan->blue->green->yellow->red radar ramp', () => {
  const clear = dopplerIntensityToRgba(0.05);
  assert.equal(clear[3], 0);

  const cyan = dopplerIntensityToRgba(0.25);
  assert.ok(cyan[2] > cyan[0] && cyan[3] > 0, 'Light rain should be cyan/blue');

  const green = dopplerIntensityToRgba(0.62);
  assert.ok(green[1] > green[0] && green[1] > green[2], 'Moderate rain should be vivid green');

  const red = dopplerIntensityToRgba(0.98);
  assert.ok(red[0] > 220 && red[0] > red[1] && red[0] > red[2], 'Extreme storm core should be red');
});

test('formatRadarTimestampWib formats Unix seconds into exact WIB Indonesian radar clock', () => {
  // 2026-12-26T12:50:00Z === 19.50 WIB, 26 DES 2026
  const unixSec = Math.floor(Date.UTC(2026, 11, 26, 12, 50, 0) / 1000);
  const formatted = formatRadarTimestampWib(unixSec);
  assert.equal(formatted.timeWib, '19.50 WIB');
  assert.equal(formatted.dateWib, '26 DES 2026');
});

test('sampleOrganicDopplerNoise and evaluateLightningZones return bounded deterministic values', () => {
  const n1 = sampleOrganicDopplerNoise(1.2, 2.4, 0.3, -0.2);
  const n2 = sampleOrganicDopplerNoise(1.2, 2.4, 0.3, -0.2);
  assert.equal(n1, n2);
  assert.ok(n1 >= 0 && n1 <= 1);

  const semeru = INDONESIAN_MOUNTAINS[0];
  const grid = buildOfflineWeatherMapGrid(semeru, {
    mountainId: semeru.id,
    source: 'open-meteo',
    sourceLabel: 'Test',
    fetchedAt: new Date().toISOString(),
    basecampTempC: 16,
    summitTempC: 6,
    summitFeelsLikeC: 2,
    windSpeedKmh: 25,
    windGustKmh: 38,
    windDirection: 'Tenggara',
    humidityPercent: 88,
    precipChancePercent: 82,
    visibilityKm: 3,
    pressureHpa: 680,
    uvIndex: 3,
    cloudCoverPercent: 92,
    conditionCode: 'storm',
    conditionText: 'Badai Petir',
    hypothermiaRisk: 'Tinggi',
    summitWindowNote: 'Tunda summit',
    severeAlert: 'Badai',
    hourly: Array.from({ length: 12 }, (_, i) => ({
      timeLabel: `${String(i).padStart(2, '0')}:00`,
      tempC: 6,
      feelsLikeC: 2,
      windKmh: 25,
      precipChance: 82,
      precipMm: 3.2,
      humidity: 88,
      cloudCoverPercent: 92,
      conditionCode: 'storm',
      conditionText: 'Badai Petir',
    })),
  });
  const cells = evaluateLightningZones(grid, 0);
  assert.ok(cells.length > 0, 'High rain/cloud convective grid should flag lightning risk zones');
  assert.ok(
    cells.some((c) => c.severity === 'Tinggi'),
    'Windward/summit sectors should report Tinggi lightning severity'
  );
});

test('weather map full zoom range, native basemap ceilings, and cursor-anchored zoom preserve anchor coordinate', () => {
  assert.equal(WEATHER_MAP_MIN_ZOOM, 4);
  assert.equal(WEATHER_MAP_MAX_ZOOM, 18);
  assert.equal(clampWeatherZoom(2), 4);
  assert.equal(clampWeatherZoom(21), 18);
  assert.equal(clampWeatherZoom(15.25), 15.25);

  assert.equal(getWeatherBasemapMaxNativeZoom('radar-light'), 16);
  assert.equal(getWeatherBasemapMaxNativeZoom('topo'), 17);
  assert.equal(getWeatherBasemapMaxNativeZoom('satellite'), 18);

  // Zooming at an off-center cursor anchor keeps that exact geographic coordinate under the cursor
  const summitLat = -8.1077;
  const summitLng = 112.9224;
  const viewportW = 800;
  const viewportH = 500;
  const anchorX = 620;
  const anchorY = 140;
  const zOld = 8;
  const zNew = 13;

  const centerWorldOld = mercatorLatLngToWorldPx(summitLat, summitLng, zOld);
  const anchorGeoBefore = mercatorWorldPxToLatLng(
    centerWorldOld.x + (anchorX - viewportW / 2),
    centerWorldOld.y + (anchorY - viewportH / 2),
    zOld
  );

  const nextPan = computeZoomAnchoredPanOffset({
    summitLat,
    summitLng,
    panLat: 0,
    panLng: 0,
    currentZoom: zOld,
    nextZoom: zNew,
    anchorX,
    anchorY,
    viewportW,
    viewportH,
  });

  const centerWorldNew = mercatorLatLngToWorldPx(
    summitLat + nextPan.lat,
    summitLng + nextPan.lng,
    zNew
  );
  const anchorGeoAfter = mercatorWorldPxToLatLng(
    centerWorldNew.x + (anchorX - viewportW / 2),
    centerWorldNew.y + (anchorY - viewportH / 2),
    zNew
  );

  assert.ok(Math.abs(anchorGeoAfter.lat - anchorGeoBefore.lat) < 1e-4);
  assert.ok(Math.abs(anchorGeoAfter.lng - anchorGeoBefore.lng) < 1e-4);
});

test('computeCroppedTileDrawRect crops extreme zoom (z=18) radar tile cleanly into viewport bounds', () => {
  // At z=18 with native radar z=7: scaleFactor = 2048 -> tile size = 524,288px
  const rect = computeCroppedTileDrawRect(-260000, -260000, 524288, 700, 500, 256);
  assert.ok(rect !== null);
  assert.equal(rect.dx, 0);
  assert.equal(rect.dy, 0);
  assert.equal(rect.dw, 700);
  assert.equal(rect.dh, 500);
  assert.ok(rect.sx > 120 && rect.sx < 130);
  assert.ok(rect.sw > 0 && rect.sw < 1);

  // Completely off-screen tile returns null
  assert.equal(computeCroppedTileDrawRect(800, 100, 256, 700, 500), null);
});

