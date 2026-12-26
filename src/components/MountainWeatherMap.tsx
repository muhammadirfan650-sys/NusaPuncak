import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudRain,
  Compass,
  Crosshair,
  Layers,
  LocateFixed,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  Wind,
  Zap,
} from 'lucide-react';
import {
  MountainInfo,
  MountainWeatherData,
  WeatherMapGridData,
  WeatherRadarManifest,
} from '../types/hiking';
import { fetchWeatherRadarManifest } from '../services/weatherService';
import {
  WEATHER_MAP_DEFAULT_ZOOM,
  WEATHER_MAP_MAX_ZOOM,
  WEATHER_MAP_MIN_ZOOM,
  bearingToScreenVector,
  clampWeatherPanOffset,
  clampWeatherZoom,
  computeCroppedTileDrawRect,
  computeZoomAnchoredPanOffset,
  degreesToIndonesianCompass,
  dopplerIntensityToRgba,
  estimateCloudBaseMeters,
  evaluateLightningZones,
  evaluateSummitCloudPosition,
  formatRadarTimestampWib,
  getWeatherBasemapMaxNativeZoom,
  mercatorLatLngToWorldPx,
  mercatorWorldPxToLatLng,
  normalizeDegrees,
  sampleOrganicDopplerNoise,
  sampleWeatherGridAtNormalized,
  summarizeDominantCloudSectors,
  windFromToDriftBearingDeg,
} from '../utils/weatherMapMath';
import { haversineDistanceKm } from '../utils/hikingMath';

export type WeatherMapLayerMode = 'all' | 'radar' | 'wind' | 'clouds';
export type WeatherBaseMapStyle = 'radar-light' | 'topo' | 'satellite';
export type WeatherTimelineMode = 'radar-live' | 'forecast-12h';

interface MountainWeatherMapProps {
  mountain: MountainInfo;
  weather: MountainWeatherData;
  grid: WeatherMapGridData;
  gridLoading: boolean;
  isOfflineMode: boolean;
}

interface ProbePoint {
  normX: number;
  normY: number;
  lat: number;
  lng: number;
}

interface WindParticle {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  px: number;
  py: number;
}

const TILE_SIZE = 256;

function clampLat(lat: number): number {
  return Math.max(-85.05112878, Math.min(85.05112878, lat));
}

function latLngToWorldPx(lat: number, lng: number, zoom: number): { x: number; y: number } {
  return mercatorLatLngToWorldPx(lat, lng, zoom, TILE_SIZE);
}

function worldPxToLatLng(wx: number, wy: number, zoom: number): { lat: number; lng: number } {
  return mercatorWorldPxToLatLng(wx, wy, zoom, TILE_SIZE);
}

function windSpeedColor(speedKmh: number, alpha = 0.9, onLightMap = false): string {
  if (speedKmh >= 40) return `rgba(225, 29, 72, ${alpha})`; // rose-600
  if (speedKmh >= 28) return `rgba(217, 119, 6, ${alpha})`; // amber-600
  if (speedKmh >= 15) {
    return onLightMap ? `rgba(2, 132, 199, ${alpha})` : `rgba(56, 189, 248, ${alpha})`;
  }
  return onLightMap ? `rgba(5, 150, 105, ${alpha})` : `rgba(52, 211, 153, ${alpha})`;
}

export const MountainWeatherMap: React.FC<MountainWeatherMapProps> = ({
  mountain,
  weather,
  grid,
  gridLoading,
  isOfflineMode,
}) => {
  const [layerMode, setLayerMode] = useState<WeatherMapLayerMode>('all');
  const [baseStyle, setBaseStyle] = useState<WeatherBaseMapStyle>('radar-light');
  const [timelineMode, setTimelineMode] = useState<WeatherTimelineMode>('radar-live');
  const [showLightning, setShowLightning] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(WEATHER_MAP_DEFAULT_ZOOM);
  const [panOffset, setPanOffset] = useState<{ lat: number; lng: number }>({ lat: 0, lng: 0 });

  // Live RainViewer Doppler radar frames
  const [radarManifest, setRadarManifest] = useState<WeatherRadarManifest | null>(null);
  const [radarFrameIndex, setRadarFrameIndex] = useState<number>(0);

  // 12-hour forecast hour index
  const [hourIndex, setHourIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [probe, setProbe] = useState<ProbePoint | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 680, h: 440 });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const radarImgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const dopplerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<WindParticle[]>([]);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    panLat: number;
    panLng: number;
    anchorX: number;
    anchorY: number;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const zoomRef = useRef(zoom);
  const panRef = useRef(panOffset);
  const viewportRef = useRef(viewportSize);
  zoomRef.current = zoom;
  panRef.current = panOffset;
  viewportRef.current = viewportSize;
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startPanLat: number;
    startPanLng: number;
    moved: boolean;
  }>({ active: false, startX: 0, startY: 0, startPanLat: 0, startPanLng: 0, moved: false });

  // Fetch live RainViewer Doppler radar manifest when online
  useEffect(() => {
    if (isOfflineMode) {
      setRadarManifest(null);
      setTimelineMode('forecast-12h');
      return;
    }
    let cancelled = false;
    void fetchWeatherRadarManifest(false).then((manifest) => {
      if (cancelled) return;
      if (manifest && manifest.frames.length > 0) {
        setRadarManifest(manifest);
        // Start at the latest live radar frame (like BMKG / RainViewer)
        setRadarFrameIndex(manifest.frames.length - 1);
      } else {
        setRadarManifest(null);
        setTimelineMode('forecast-12h');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOfflineMode]);

  // Reset pan, probe, and hour when switching mountains
  useEffect(() => {
    setProbe(null);
    setPanOffset({ lat: 0, lng: 0 });
    setZoom(WEATHER_MAP_DEFAULT_ZOOM);
    setHourIndex(0);
    setIsPlaying(false);
  }, [mountain.id]);

  // Close fullscreen on Escape & lock background scroll when fullscreen
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  // Measure map stage size responsively (re-binds cleanly when toggling fullscreen portal)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [isFullscreen]);

  const hasLiveRadar = !isOfflineMode && Boolean(radarManifest && radarManifest.frames.length > 0);
  const activeTimelineMode: WeatherTimelineMode =
    hasLiveRadar && timelineMode === 'radar-live' ? 'radar-live' : 'forecast-12h';

  const totalFrames =
    activeTimelineMode === 'radar-live' && radarManifest
      ? radarManifest.frames.length
      : Math.max(1, grid.timeLabels.length);
  const activeFrameIdx =
    activeTimelineMode === 'radar-live'
      ? Math.max(0, Math.min(radarFrameIndex, totalFrames - 1))
      : Math.max(0, Math.min(hourIndex, totalFrames - 1));

  // Playback timer
  useEffect(() => {
    if (!isPlaying || totalFrames <= 1) return;
    const intervalMs = activeTimelineMode === 'radar-live' ? 750 : 1050;
    const id = window.setInterval(() => {
      if (activeTimelineMode === 'radar-live') {
        setRadarFrameIndex((prev) => (prev + 1) % totalFrames);
      } else {
        setHourIndex((prev) => (prev + 1) % totalFrames);
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isPlaying, activeTimelineMode, totalFrames]);

  const summitCoord = useMemo(
    () => mountain.posts[mountain.posts.length - 1]?.coordinates ?? mountain.center,
    [mountain]
  );
  const basecampCoord = useMemo(
    () => mountain.posts[0]?.coordinates ?? mountain.center,
    [mountain]
  );
  const baseElev = mountain.posts[0]?.elevationM ?? 1500;

  const viewCenterLat = clampLat(summitCoord.lat + panOffset.lat);
  const viewCenterLng = summitCoord.lng + panOffset.lng;

  const centerWorld = useMemo(
    () => latLngToWorldPx(viewCenterLat, viewCenterLng, zoom),
    [viewCenterLat, viewCenterLng, zoom]
  );

  const project = useMemo(() => {
    return (lat: number, lng: number) => {
      const pt = latLngToWorldPx(lat, lng, zoom);
      return {
        x: viewportSize.w / 2 + (pt.x - centerWorld.x),
        y: viewportSize.h / 2 + (pt.y - centerWorld.y),
      };
    };
  }, [zoom, viewportSize.w, viewportSize.h, centerWorld.x, centerWorld.y]);

  const pixelToGridNorm = useMemo(() => {
    const minLat = grid.centerLat - grid.spanDeg;
    const maxLat = grid.centerLat + grid.spanDeg;
    const minLng = grid.centerLng - grid.spanDeg;
    const maxLng = grid.centerLng + grid.spanDeg;
    return (px: number, py: number) => {
      const wx = centerWorld.x + (px - viewportSize.w / 2);
      const wy = centerWorld.y + (py - viewportSize.h / 2);
      const { lat, lng } = worldPxToLatLng(wx, wy, zoom);
      const normX = (lng - minLng) / Math.max(1e-5, maxLng - minLng);
      const normY = (maxLat - lat) / Math.max(1e-5, maxLat - minLat);
      return {
        lat,
        lng,
        normX: Math.max(0, Math.min(1, normX)),
        normY: Math.max(0, Math.min(1, normY)),
      };
    };
  }, [
    grid.centerLat,
    grid.centerLng,
    grid.spanDeg,
    centerWorld.x,
    centerWorld.y,
    viewportSize.w,
    viewportSize.h,
    zoom,
  ]);

  // Base map tiles (Esri Light Gray Radar, OpenTopoMap, or Esri Satellite)
  // Clamped to each provider's max native zoom so z=17..18 upscale cleanly with zero placeholder tiles
  const baseTiles = useMemo(() => {
    if (isOfflineMode) return [];
    const maxNativeZ = getWeatherBasemapMaxNativeZoom(baseStyle);
    const tileZ = Math.max(WEATHER_MAP_MIN_ZOOM, Math.min(maxNativeZ, Math.round(zoom)));
    const scaleFactor = Math.pow(2, zoom - tileZ);
    const scaledTile = TILE_SIZE * scaleFactor;
    const cwTile = latLngToWorldPx(viewCenterLat, viewCenterLng, tileZ);

    const halfW = viewportSize.w / 2 / scaleFactor;
    const halfH = viewportSize.h / 2 / scaleFactor;

    const minTx = Math.floor((cwTile.x - halfW) / TILE_SIZE);
    const maxTx = Math.floor((cwTile.x + halfW) / TILE_SIZE);
    const minTy = Math.floor((cwTile.y - halfH) / TILE_SIZE);
    const maxTy = Math.floor((cwTile.y + halfH) / TILE_SIZE);
    const maxIndex = Math.pow(2, tileZ);

    const list: Array<{
      key: string;
      url: string;
      labelUrl?: string;
      left: number;
      top: number;
      size: number;
    }> = [];
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty <= maxTy; ty++) {
        if (ty < 0 || ty >= maxIndex) continue;
        const wrappedX = ((tx % maxIndex) + maxIndex) % maxIndex;
        const left = viewportSize.w / 2 + (tx * TILE_SIZE - cwTile.x) * scaleFactor;
        const top = viewportSize.h / 2 + (ty * TILE_SIZE - cwTile.y) * scaleFactor;
        let url: string;
        let labelUrl: string | undefined;
        if (baseStyle === 'radar-light') {
          url = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/${tileZ}/${ty}/${wrappedX}`;
          labelUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/${tileZ}/${ty}/${wrappedX}`;
        } else if (baseStyle === 'satellite') {
          url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${tileZ}/${ty}/${wrappedX}`;
        } else {
          url = `https://tile.opentopomap.org/${tileZ}/${wrappedX}/${ty}.png`;
        }
        list.push({
          key: `${baseStyle}-${tileZ}-${wrappedX}-${ty}`,
          url,
          labelUrl,
          left,
          top,
          size: scaledTile + 0.8,
        });
      }
    }
    return list;
  }, [isOfflineMode, zoom, viewCenterLat, viewCenterLng, viewportSize.w, viewportSize.h, baseStyle]);

  // Live RainViewer Doppler Radar Tiles (clamped cleanly to maxZoom 7 and smoothly upscaled)
  const activeRadarFrame =
    activeTimelineMode === 'radar-live' && radarManifest
      ? radarManifest.frames[activeFrameIdx] ?? radarManifest.frames[radarManifest.frames.length - 1]
      : null;

  const radarTiles = useMemo(() => {
    if (
      !activeRadarFrame ||
      !radarManifest ||
      isOfflineMode ||
      layerMode === 'wind' ||
      layerMode === 'clouds'
    ) {
      return [];
    }
    // RainViewer public API serves radar tiles up to z=7; cropped-canvas renderer upscales seamlessly to Z18
    const tileZ = Math.max(3, Math.min(7, Math.floor(zoom)));
    const scaleFactor = Math.pow(2, zoom - tileZ);
    const scaledTile = TILE_SIZE * scaleFactor;
    const cwTile = latLngToWorldPx(viewCenterLat, viewCenterLng, tileZ);

    const halfW = viewportSize.w / 2 / scaleFactor;
    const halfH = viewportSize.h / 2 / scaleFactor;

    const minTx = Math.floor((cwTile.x - halfW) / TILE_SIZE);
    const maxTx = Math.floor((cwTile.x + halfW) / TILE_SIZE);
    const minTy = Math.floor((cwTile.y - halfH) / TILE_SIZE);
    const maxTy = Math.floor((cwTile.y + halfH) / TILE_SIZE);
    const maxIndex = Math.pow(2, tileZ);

    const list: Array<{ key: string; url: string; left: number; top: number; size: number }> = [];
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty <= maxTy; ty++) {
        if (ty < 0 || ty >= maxIndex) continue;
        const wrappedX = ((tx % maxIndex) + maxIndex) % maxIndex;
        const left = viewportSize.w / 2 + (tx * TILE_SIZE - cwTile.x) * scaleFactor;
        const top = viewportSize.h / 2 + (ty * TILE_SIZE - cwTile.y) * scaleFactor;
        // Color scheme 4 (TWC): vivid cyan -> cobalt blue -> bright green -> yellow -> orange -> red
        const url = `${radarManifest.host}${activeRadarFrame.path}/256/${tileZ}/${wrappedX}/${ty}/4/1_1.png`;
        list.push({
          key: `rv-${activeRadarFrame.time}-${tileZ}-${wrappedX}-${ty}`,
          url,
          left,
          top,
          size: scaledTile,
        });
      }
    }
    return list;
  }, [
    activeRadarFrame,
    radarManifest,
    isOfflineMode,
    layerMode,
    zoom,
    viewCenterLat,
    viewCenterLng,
    viewportSize.w,
    viewportSize.h,
  ]);

  // Draw live RainViewer Doppler tiles onto viewport-cropped canvas so z=4..18 never exceeds GPU texture limits
  useEffect(() => {
    const canvas = radarCanvasRef.current;
    if (!canvas) return;
    const { w, h } = viewportSize;
    if (w <= 0 || h <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const paint = () => {
      if (cancelled) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (radarTiles.length === 0) {
        ctx.restore();
        return;
      }
      ctx.globalAlpha = 0.84;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const cache = radarImgCacheRef.current;
      for (const rt of radarTiles) {
        const img = cache.get(rt.url);
        if (!img || !img.complete || img.naturalWidth === 0) continue;
        const rect = computeCroppedTileDrawRect(rt.left, rt.top, rt.size, w, h, img.naturalWidth);
        if (!rect) continue;
        ctx.drawImage(
          img,
          rect.sx,
          rect.sy,
          rect.sw,
          rect.sh,
          rect.dx,
          rect.dy,
          rect.dw,
          rect.dh
        );
      }
      ctx.restore();
    };

    const cache = radarImgCacheRef.current;
    // Keep cache bounded cleanly across long playback sessions
    if (cache.size > 260) {
      const activeUrls = new Set(radarTiles.map((rt) => rt.url));
      for (const k of cache.keys()) {
        if (!activeUrls.has(k) && cache.size > 160) {
          cache.delete(k);
        }
      }
    }

    for (const rt of radarTiles) {
      if (!cache.has(rt.url)) {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.onload = () => paint();
        img.src = rt.url;
        cache.set(rt.url, img);
      }
    }

    paint();
    return () => {
      cancelled = true;
    };
  }, [radarTiles, viewportSize, isFullscreen]);

  // Effective hourly index for Open-Meteo telemetry (0 during Radar Live, hourIndex during 12h Forecast)
  const effectiveHourIdx = activeTimelineMode === 'radar-live' ? 0 : hourIndex;

  const summitSample = useMemo(
    () => sampleWeatherGridAtNormalized(grid, effectiveHourIdx, 0.5, 0.5),
    [grid, effectiveHourIdx]
  );

  const activeProbeSample = useMemo(() => {
    if (!probe) return null;
    return sampleWeatherGridAtNormalized(grid, effectiveHourIdx, probe.normX, probe.normY);
  }, [grid, effectiveHourIdx, probe]);

  const dominantSectors = useMemo(
    () => summarizeDominantCloudSectors(grid, effectiveHourIdx),
    [grid, effectiveHourIdx]
  );

  const lightningCells = useMemo(
    () => evaluateLightningZones(grid, effectiveHourIdx),
    [grid, effectiveHourIdx]
  );

  // Cloud altitude profile & summit cloud verdict
  const cloudBaseEstM = useMemo(() => {
    if (effectiveHourIdx === 0 && weather.cloudLayers?.cloudBaseEstM) {
      return weather.cloudLayers.cloudBaseEstM;
    }
    const hr = weather.hourly[effectiveHourIdx];
    const humidity = hr?.humidity ?? weather.humidityPercent;
    return estimateCloudBaseMeters(baseElev, weather.basecampTempC, humidity);
  }, [effectiveHourIdx, weather, baseElev]);

  const cloudPositionVerdict = useMemo(
    () =>
      evaluateSummitCloudPosition({
        summitElevM: mountain.elevationM,
        baseElevM: baseElev,
        cloudBaseM: cloudBaseEstM,
        lowPercent: summitSample.cloudLow,
        midPercent: summitSample.cloudMid,
        totalCloudPercent: summitSample.cloudCover,
      }),
    [mountain.elevationM, baseElev, cloudBaseEstM, summitSample]
  );

  // Wind & cloud drift vectors for compass dial
  const dialWindFromDeg =
    effectiveHourIdx === 0 && weather.windDirectionDeg !== undefined
      ? normalizeDegrees(weather.windDirectionDeg)
      : summitSample.windDirectionDeg;
  const dialCloudDriftDeg =
    effectiveHourIdx === 0 && weather.cloudDriftDirectionDeg !== undefined
      ? normalizeDegrees(weather.cloudDriftDirectionDeg)
      : summitSample.cloudDriftDeg;
  const dialWindLabel = degreesToIndonesianCompass(dialWindFromDeg);
  const dialCloudDriftLabel = degreesToIndonesianCompass(dialCloudDriftDeg);
  const dialWindKmh = effectiveHourIdx === 0 ? weather.windSpeedKmh : summitSample.windSpeedKmh;
  const dialCloudKmh =
    effectiveHourIdx === 0 && weather.cloudSpeedKmh !== undefined
      ? weather.cloudSpeedKmh
      : summitSample.cloudSpeedKmh;

  const isLightBasemap = !isOfflineMode && baseStyle === 'radar-light';

  // Procedural Organic Doppler Cloud/Rain Canvas (used in Forecast 12h, Awan layer, or Offline Mode)
  useEffect(() => {
    const canvas = dopplerCanvasRef.current;
    if (!canvas) return;
    const { w, h } = viewportSize;
    if (w <= 0 || h <= 0) return;

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    // If live RainViewer radar tiles are already painting in 'radar' or 'all' mode, skip procedural overlay
    const shouldRenderProcedural =
      layerMode === 'clouds' ||
      (layerMode !== 'wind' && (activeTimelineMode === 'forecast-12h' || !hasLiveRadar));

    if (!shouldRenderProcedural) return;

    const scale = 4;
    const bw = Math.max(16, Math.ceil(w / scale));
    const bh = Math.max(16, Math.ceil(h / scale));
    const offscreen = document.createElement('canvas');
    offscreen.width = bw;
    offscreen.height = bh;
    const octx = offscreen.getContext('2d');
    if (!octx) return;

    const img = octx.createImageData(bw, bh);
    const data = img.data;

    // Drift offset proportional to forecast hour along cloud drift direction
    const driftVec = bearingToScreenVector(dialCloudDriftDeg);
    const driftX = -driftVec.vx * effectiveHourIdx * 0.42;
    const driftY = -driftVec.vy * effectiveHourIdx * 0.42;

    for (let y = 0; y < bh; y++) {
      const py = (y + 0.5) * scale;
      for (let x = 0; x < bw; x++) {
        const px = (x + 0.5) * scale;
        const { lat, lng, normX, normY } = pixelToGridNorm(px, py);
        const s = sampleWeatherGridAtNormalized(grid, effectiveHourIdx, normX, normY);

        // Geographic-locked multi-octave noise so clouds move realistically & never stretch on zoom
        const noise = sampleOrganicDopplerNoise(lng * 6.2, lat * 6.2, driftX, driftY);

        let baseField: number;
        if (layerMode === 'clouds') {
          baseField = (s.cloudCover / 100) * 0.72 + (s.precipChance / 100) * 0.28;
        } else {
          // Radar-like rain + dense cloud intensity
          baseField = Math.max(
            (s.precipChance / 100) * 0.82 + Math.min(0.28, s.precipMm * 0.08),
            (s.cloudCover / 100) * 0.58
          );
        }

        // Modulate field with organic fBm cloud cellular structure (sharp Doppler edges)
        const shaped = baseField * (0.45 + noise * 0.92) - 0.14;
        const [r, g, b, a] = dopplerIntensityToRgba(shaped, layerMode === 'clouds' ? 180 : 205);
        const idx = (y * bw + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = a;
      }
    }

    octx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(offscreen, 0, 0, w, h);
    ctx.restore();
  }, [
    grid,
    effectiveHourIdx,
    viewportSize,
    pixelToGridNorm,
    layerMode,
    activeTimelineMode,
    hasLiveRadar,
    dialCloudDriftDeg,
    isFullscreen,
  ]);

  // Animated Wind Streamlines & Cloud Drift Vectors Canvas
  useEffect(() => {
    const canvas = animCanvasRef.current;
    if (!canvas) return;
    const { w, h } = viewportSize;
    if (w <= 0 || h <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Pure 'radar' layer keeps map completely clean like BMKG/RainViewer screenshot
    if (layerMode === 'radar') {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const particleCount = w < 480 ? 48 : 78;
    particlesRef.current = Array.from({ length: particleCount }, () => {
      const x = Math.random() * w;
      const y = Math.random() * h;
      return {
        x,
        y,
        px: x,
        py: y,
        age: Math.floor(Math.random() * 65),
        maxAge: 55 + Math.floor(Math.random() * 45),
      };
    });

    let rafId = 0;
    let tick = 0;

    const drawCloudDriftArrows = (phaseOffset: number) => {
      if (layerMode !== 'all' && layerMode !== 'clouds') return;
      ctx.save();
      ctx.scale(dpr, dpr);
      const cols = w < 480 ? 3 : 4;
      const rows = 3;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = ((c + 0.5) / cols) * w;
          const cy = ((r + 0.5) / rows) * h;
          const { normX, normY } = pixelToGridNorm(cx, cy);
          const s = sampleWeatherGridAtNormalized(grid, effectiveHourIdx, normX, normY);
          if (s.cloudCover < 18 && layerMode !== 'clouds') continue;

          const vec = bearingToScreenVector(s.cloudDriftDeg);
          const driftSlide = reducedMotion ? 0 : ((phaseOffset * 0.42) % 18) - 9;
          const ax = cx + vec.vx * driftSlide;
          const ay = cy + vec.vy * driftSlide;
          const len = 18 + Math.min(13, s.cloudSpeedKmh * 0.32);
          const ex = ax + vec.vx * len;
          const ey = ay + vec.vy * len;

          // Subtle halo so arrows are readable over both light CARTO map & colorful Doppler cells
          ctx.strokeStyle = isLightBasemap
            ? 'rgba(15, 23, 42, 0.72)'
            : 'rgba(241, 245, 249, 0.82)';
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ax - vec.vx * (len * 0.35), ay - vec.vy * (len * 0.35));
          ctx.lineTo(ex, ey);
          ctx.stroke();

          const angle = Math.atan2(vec.vy, vec.vx);
          const head = 6;
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(
            ex - head * Math.cos(angle - Math.PI / 6),
            ey - head * Math.sin(angle - Math.PI / 6)
          );
          ctx.moveTo(ex, ey);
          ctx.lineTo(
            ex - head * Math.cos(angle + Math.PI / 6),
            ey - head * Math.sin(angle + Math.PI / 6)
          );
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    if (reducedMotion) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawCloudDriftArrows(0);
      return;
    }

    const renderFrame = () => {
      tick++;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();

      if (layerMode === 'all' || layerMode === 'wind') {
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        const particles = particlesRef.current;

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const { normX, normY } = pixelToGridNorm(p.x, p.y);
          const s = sampleWeatherGridAtNormalized(grid, effectiveHourIdx, normX, normY);
          const travelDeg = windFromToDriftBearingDeg(s.windDirectionDeg);
          const v = bearingToScreenVector(travelDeg);
          const step = Math.max(0.7, Math.min(3.2, s.windSpeedKmh * 0.085));

          p.px = p.x;
          p.py = p.y;
          p.x += v.vx * step;
          p.y += v.vy * step;
          p.age++;

          const lifeRatio = 1 - Math.abs((p.age / p.maxAge) * 2 - 1);
          ctx.strokeStyle = windSpeedColor(
            s.windSpeedKmh,
            Math.max(0.22, lifeRatio * 0.9),
            isLightBasemap
          );
          ctx.lineWidth = s.windSpeedKmh >= 28 ? 2.1 : 1.6;
          ctx.beginPath();
          ctx.moveTo(p.px, p.py);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();

          if (p.age >= p.maxAge || p.x < -10 || p.x > w + 10 || p.y < -10 || p.y > h + 10) {
            const nx = Math.random() * w;
            const ny = Math.random() * h;
            p.x = nx;
            p.y = ny;
            p.px = nx;
            p.py = ny;
            p.age = 0;
            p.maxAge = 55 + Math.floor(Math.random() * 45);
          }
        }
        ctx.restore();
      }

      drawCloudDriftArrows(tick);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [grid, effectiveHourIdx, viewportSize, pixelToGridNorm, layerMode, isLightBasemap, isFullscreen]);

  // Cursor-anchored smooth zoom helper (works for buttons, wheel, double-tap, and pinch)
  const applyAnchoredZoom = useCallback(
    (rawNextZoom: number, anchorX?: number, anchorY?: number) => {
      const currZoom = zoomRef.current;
      const nextZoom = clampWeatherZoom(rawNextZoom);
      if (Math.abs(nextZoom - currZoom) < 1e-4) return;
      const vp = viewportRef.current;
      const ax = anchorX ?? vp.w / 2;
      const ay = anchorY ?? vp.h / 2;
      const currPan = panRef.current;
      const nextPan = computeZoomAnchoredPanOffset({
        summitLat: summitCoord.lat,
        summitLng: summitCoord.lng,
        panLat: currPan.lat,
        panLng: currPan.lng,
        currentZoom: currZoom,
        nextZoom,
        anchorX: ax,
        anchorY: ay,
        viewportW: vp.w,
        viewportH: vp.h,
      });
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPanOffset(nextPan);
    },
    [summitCoord.lat, summitCoord.lng]
  );

  // Non-passive mouse wheel zoom so scrolling over the radar map zooms smoothly instead of scrolling the page
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const ax = e.clientX - rect.left;
      const ay = e.clientY - rect.top;
      const step = e.deltaY < 0 ? 0.85 : -0.85;
      applyAnchoredZoom(zoomRef.current + step, ax, ay);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyAnchoredZoom, isFullscreen]);

  // Pointer drag-to-pan, two-finger pinch-to-zoom, double-tap zoom, and tap-to-probe handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = stageRef.current?.getBoundingClientRect();
      const midX = rect ? (pts[0].x + pts[1].x) / 2 - rect.left : viewportRef.current.w / 2;
      const midY = rect ? (pts[0].y + pts[1].y) / 2 - rect.top : viewportRef.current.h / 2;
      pinchStartRef.current = {
        dist: Math.max(12, dist),
        zoom: zoomRef.current,
        panLat: panRef.current.lat,
        panLng: panRef.current.lng,
        anchorX: midX,
        anchorY: midY,
      };
      dragRef.current.active = false;
      dragRef.current.moved = true;
      return;
    }

    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startPanLat: panRef.current.lat,
      startPanLng: panRef.current.lng,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / pinchStartRef.current.dist;
      const nextZ = clampWeatherZoom(pinchStartRef.current.zoom + Math.log2(Math.max(0.2, ratio)));
      const vp = viewportRef.current;
      const nextPan = computeZoomAnchoredPanOffset({
        summitLat: summitCoord.lat,
        summitLng: summitCoord.lng,
        panLat: pinchStartRef.current.panLat,
        panLng: pinchStartRef.current.panLng,
        currentZoom: pinchStartRef.current.zoom,
        nextZoom: nextZ,
        anchorX: pinchStartRef.current.anchorX,
        anchorY: pinchStartRef.current.anchorY,
        viewportW: vp.w,
        viewportH: vp.h,
      });
      zoomRef.current = nextZ;
      panRef.current = nextPan;
      setZoom(nextZ);
      setPanOffset(nextPan);
      return;
    }

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
    }
    if (!dragRef.current.moved) return;

    const currZoom = zoomRef.current;
    const startWorld = latLngToWorldPx(
      clampLat(summitCoord.lat + dragRef.current.startPanLat),
      summitCoord.lng + dragRef.current.startPanLng,
      currZoom
    );
    const nextCoord = worldPxToLatLng(startWorld.x - dx, startWorld.y - dy, currZoom);
    const clamped = clampWeatherPanOffset(
      summitCoord.lat,
      summitCoord.lng,
      nextCoord.lat - summitCoord.lat,
      nextCoord.lng - summitCoord.lng
    );
    panRef.current = clamped;
    setPanOffset(clamped);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasMoved && activePointersRef.current.size === 0) {
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const now = Date.now();
      const isDoubleTap =
        now - lastTapRef.current.time < 300 &&
        Math.hypot(px - lastTapRef.current.x, py - lastTapRef.current.y) < 32;
      if (isDoubleTap) {
        lastTapRef.current = { time: 0, x: 0, y: 0 };
        applyAnchoredZoom(zoomRef.current + 1.5, px, py);
        return;
      }
      lastTapRef.current = { time: now, x: px, y: py };
      const { lat, lng, normX, normY } = pixelToGridNorm(px, py);
      setProbe({ lat, lng, normX, normY });
    }
  };

  // Projected trail, peak, basecamp & probe points
  const trailSvgPoints = useMemo(() => {
    return mountain.posts
      .map((post) => {
        const p = project(post.coordinates.lat, post.coordinates.lng);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');
  }, [mountain.posts, project]);

  const summitPt = project(summitCoord.lat, summitCoord.lng);
  const basecampPt = project(basecampCoord.lat, basecampCoord.lng);
  const probePt = probe ? project(probe.lat, probe.lng) : null;
  const probeDistFromSummitKm = probe
    ? haversineDistanceKm(summitCoord, { lat: probe.lat, lng: probe.lng })
    : 0;

  // Altitude scale markers
  const maxAltScale = Math.max(mountain.elevationM + 800, cloudBaseEstM + 500, 4200);
  const basePctAlt = Math.max(4, Math.min(92, (baseElev / maxAltScale) * 100));
  const cloudPctAlt = Math.max(4, Math.min(94, (cloudBaseEstM / maxAltScale) * 100));
  const summitPctAlt = Math.max(8, Math.min(96, (mountain.elevationM / maxAltScale) * 100));

  // Clock readout for floating playback pill (matching 19.50 WIB / 26 DES 2026 style)
  const playbackClock = useMemo(() => {
    if (activeTimelineMode === 'radar-live' && activeRadarFrame) {
      return formatRadarTimestampWib(activeRadarFrame.time);
    }
    const label = grid.timeLabels[hourIndex] ?? weather.hourly[hourIndex]?.timeLabel ?? '00:00';
    const nowUnix = Math.floor(Date.now() / 1000) + hourIndex * 3600;
    const fmt = formatRadarTimestampWib(nowUnix);
    return {
      timeWib: `${label.replace(':', '.')} WIB`,
      dateWib: hourIndex === 0 ? `SEKARANG · ${fmt.dateWib}` : `+${hourIndex} JAM · ${fmt.dateWib}`,
    };
  }, [activeTimelineMode, activeRadarFrame, grid.timeLabels, hourIndex, weather.hourly]);

  const handleStepFrame = (delta: number) => {
    setIsPlaying(false);
    if (activeTimelineMode === 'radar-live') {
      setRadarFrameIndex((prev) => (prev + delta + totalFrames) % totalFrames);
    } else {
      setHourIndex((prev) => (prev + delta + totalFrames) % totalFrames);
    }
  };

  return (
    <section
      data-testid="mountain-weather-map-section"
      aria-label="Peta radar cuaca, arah angin, dan posisi awan gunung"
      className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] overflow-hidden"
    >
      {/* Top Toolbar */}
      <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-white/[0.07] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Peta Radar Cuaca, Arah Angin &amp; Posisi Awan
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {activeTimelineMode === 'radar-live'
              ? 'Radar Doppler Real-Time + Grid Atmosfer Open-Meteo'
              : gridLoading
              ? 'Memuat grid atmosfer 9 sektor…'
              : grid.sourceLabel}{' '}
            · Geser atau ketuk peta
          </p>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Radar Live vs 12h Forecast Switch */}
          {hasLiveRadar && (
            <div
              role="group"
              aria-label="Mode waktu radar cuaca"
              className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F14] border border-slate-200/80 dark:border-white/[0.08]"
            >
              <button
                type="button"
                data-testid="weather-mode-radar-live"
                aria-pressed={activeTimelineMode === 'radar-live'}
                onClick={() => {
                  setIsPlaying(false);
                  setTimelineMode('radar-live');
                }}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTimelineMode === 'radar-live'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Radar Live
              </button>
              <button
                type="button"
                data-testid="weather-mode-forecast-12h"
                aria-pressed={activeTimelineMode === 'forecast-12h'}
                onClick={() => {
                  setIsPlaying(false);
                  setTimelineMode('forecast-12h');
                }}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  activeTimelineMode === 'forecast-12h'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Prakiraan 12j
              </button>
            </div>
          )}

          {/* Layer Segmented Control */}
          <div
            role="group"
            aria-label="Lapisan peta cuaca"
            className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F14] border border-slate-200/80 dark:border-white/[0.08]"
          >
            {(
              [
                { id: 'all', label: 'Semua', icon: <Layers className="w-3.5 h-3.5" /> },
                { id: 'radar', label: 'Hujan', icon: <CloudRain className="w-3.5 h-3.5" /> },
                { id: 'clouds', label: 'Awan', icon: <Cloud className="w-3.5 h-3.5" /> },
                { id: 'wind', label: 'Angin', icon: <Wind className="w-3.5 h-3.5" /> },
              ] as const
            ).map((tab) => {
              const active = layerMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`weather-layer-${tab.id}`}
                  aria-pressed={active}
                  onClick={() => setLayerMode(tab.id)}
                  className={`min-h-[34px] px-2 sm:px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#192330] text-emerald-700 dark:text-emerald-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Basemap Switch (Online only) */}
          {!isOfflineMode && (
            <div
              role="group"
              aria-label="Gaya peta dasar cuaca"
              className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F14] border border-slate-200/80 dark:border-white/[0.08]"
            >
              {(
                [
                  { id: 'radar-light', label: 'Radar' },
                  { id: 'topo', label: 'Topo' },
                  { id: 'satellite', label: 'Satelit' },
                ] as const
              ).map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  data-testid={`weather-basemap-${bm.id}`}
                  aria-pressed={baseStyle === bm.id}
                  onClick={() => setBaseStyle(bm.id)}
                  className={`min-h-[34px] px-2 sm:px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    baseStyle === bm.id
                      ? 'bg-white dark:bg-[#192330] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {bm.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Asymmetric Split: Interactive Radar Map (8 cols) + Precision Atmospheric Column (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12">
        {/* Interactive Doppler Radar Map Stage */}
        <div className="xl:col-span-8 flex flex-col border-b xl:border-b-0 xl:border-r border-slate-200/80 dark:border-white/[0.07]">
          {(() => {
            const stageEl = (
              <div
                ref={stageRef}
                data-testid="weather-map-stage"
                data-zoom={zoom.toFixed(1)}
                data-fullscreen={isFullscreen ? 'true' : 'false'}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={(e) => {
                  activePointersRef.current.delete(e.pointerId);
                  pinchStartRef.current = null;
                  dragRef.current.active = false;
                }}
                className={`${
                  isFullscreen
                    ? 'fixed inset-0 z-[999] w-full h-[100dvh]'
                    : 'relative w-full h-[390px] sm:h-[460px] xl:h-auto xl:flex-1 xl:min-h-[500px]'
                } overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing ${
                  isLightBasemap ? 'bg-[#DCE3EA]' : 'bg-[#0B1420]'
                }`}
              >
            {/* Base Layer: CARTO Radar Light / OpenTopoMap / Esri Satellite / Offline Vector Grid */}
            {!isOfflineMode ? (
              <div className="absolute inset-0 pointer-events-none">
                {baseTiles.map((t) => (
                  <img
                    key={t.key}
                    src={t.url}
                    alt=""
                    draggable={false}
                    referrerPolicy="no-referrer"
                    style={{
                      position: 'absolute',
                      left: `${t.left}px`,
                      top: `${t.top}px`,
                      width: `${t.size}px`,
                      height: `${t.size}px`,
                      maxWidth: 'none',
                    }}
                    className={
                      baseStyle === 'radar-light'
                        ? 'contrast-[1.03]'
                        : 'brightness-[0.82] contrast-[1.06] saturate-[0.9]'
                    }
                  />
                ))}
                {!isLightBasemap && <div className="absolute inset-0 bg-slate-950/20" />}
              </div>
            ) : (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox={`0 0 ${viewportSize.w} ${viewportSize.h}`}
              >
                <defs>
                  <radialGradient id="offline-radar-bg" cx="50%" cy="50%" r="65%">
                    <stop offset="0%" stopColor="#132235" />
                    <stop offset="100%" stopColor="#08101A" />
                  </radialGradient>
                </defs>
                <rect width={viewportSize.w} height={viewportSize.h} fill="url(#offline-radar-bg)" />
                {[0.18, 0.34, 0.5].map((ratio, i) => (
                  <circle
                    key={ratio}
                    cx={summitPt.x}
                    cy={summitPt.y}
                    r={Math.min(viewportSize.w, viewportSize.h) * ratio}
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.18)"
                    strokeDasharray={i === 1 ? '4 4' : undefined}
                  />
                ))}
                <line
                  x1={0}
                  y1={summitPt.y}
                  x2={viewportSize.w}
                  y2={summitPt.y}
                  stroke="rgba(148, 163, 184, 0.12)"
                />
                <line
                  x1={summitPt.x}
                  y1={0}
                  x2={summitPt.x}
                  y2={viewportSize.h}
                  stroke="rgba(148, 163, 184, 0.12)"
                />
              </svg>
            )}

            {/* Live RainViewer Doppler Radar Canvas (viewport-cropped so Z4..Z18 stays crisp with zero texture limit clipping) */}
            <canvas
              ref={radarCanvasRef}
              data-testid="rainviewer-radar-layer"
              data-radar-tiles={radarTiles.length}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />

            {/* Canvas Layer 1: Organic Multi-Octave Doppler Cloud/Rain Field (12h Forecast / Awan / Offline) */}
            <canvas
              ref={dopplerCanvasRef}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />

            {/* Crisp City & Region Reference Labels overlaid ABOVE radar colors for Esri Light Gray Radar map */}
            {!isOfflineMode && baseStyle === 'radar-light' && (
              <div className="absolute inset-0 pointer-events-none">
                {baseTiles.map((t) =>
                  t.labelUrl ? (
                    <img
                      key={`${t.key}-lbl`}
                      src={t.labelUrl}
                      alt=""
                      draggable={false}
                      referrerPolicy="no-referrer"
                      style={{
                        position: 'absolute',
                        left: `${t.left}px`,
                        top: `${t.top}px`,
                        width: `${t.size}px`,
                        height: `${t.size}px`,
                        maxWidth: 'none',
                      }}
                    />
                  ) : null
                )}
              </div>
            )}

            {/* Canvas Layer 2: Animated Wind Streamlines & Cloud Drift Vectors */}
            <canvas
              ref={animCanvasRef}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />

            {/* SVG Geographic Overlay: Trail, Mountain Pin (like screenshot), Lightning Markers, Probe */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox={`0 0 ${viewportSize.w} ${viewportSize.h}`}
            >
              {/* Hiking Trail Polyline (visible clearly as user zooms in) */}
              {trailSvgPoints && (
                <>
                  <polyline
                    points={trailSvgPoints}
                    fill="none"
                    stroke="rgba(15, 23, 42, 0.85)"
                    strokeWidth={zoom >= 10 ? 4.2 : 3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={trailSvgPoints}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth={zoom >= 10 ? 2.2 : 1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}

              {/* Basecamp & Pos Markers when zoomed in into mountain trail detail */}
              {zoom >= 9.5 && (
                <g transform={`translate(${basecampPt.x}, ${basecampPt.y})`}>
                  <circle r={zoom >= 13 ? 5.5 : 4} fill="#0EA5E9" stroke="#FFFFFF" strokeWidth={1.6} />
                  {zoom >= 12 && (
                    <text
                      x={8}
                      y={3.5}
                      fontSize={10}
                      fontWeight={700}
                      fill={isLightBasemap ? '#0F172A' : '#FFFFFF'}
                      stroke={isLightBasemap ? 'rgba(255,255,255,0.9)' : 'rgba(15,23,42,0.9)'}
                      strokeWidth={2.5}
                      paintOrder="stroke"
                    >
                      Basecamp
                    </text>
                  )}
                </g>
              )}

              {zoom >= 11.5 &&
                mountain.posts.slice(1, -1).map((post) => {
                  const pt = project(post.coordinates.lat, post.coordinates.lng);
                  if (pt.x < -30 || pt.x > viewportSize.w + 30 || pt.y < -30 || pt.y > viewportSize.h + 30) {
                    return null;
                  }
                  return (
                    <g key={post.id} transform={`translate(${pt.x}, ${pt.y})`}>
                      <circle
                        r={post.isCampRecommended ? 4.8 : 3.6}
                        fill={post.isCampRecommended ? '#10B981' : '#334155'}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                      {zoom >= 13 && (
                        <text
                          x={8}
                          y={3.5}
                          fontSize={10}
                          fontWeight={600}
                          fill={isLightBasemap ? '#0F172A' : '#F8FAFC'}
                          stroke={isLightBasemap ? 'rgba(255,255,255,0.9)' : 'rgba(15,23,42,0.9)'}
                          strokeWidth={2.5}
                          paintOrder="stroke"
                        >
                          {post.name}
                        </text>
                      )}
                    </g>
                  );
                })}

              {/* Convective Lightning Risk Markers when Petir toggle is ON (collision-filtered so never crowded) */}
              {showLightning &&
                (() => {
                  const placed: Array<{ x: number; y: number }> = [
                    { x: summitPt.x, y: summitPt.y - 16 },
                  ];
                  const minDistPx = zoom < 9.2 ? 34 : 26;
                  return lightningCells.map((cell) => {
                    const p = project(cell.lat, cell.lng);
                    if (
                      p.x < 24 ||
                      p.x > viewportSize.w - 24 ||
                      p.y < 24 ||
                      p.y > viewportSize.h - 24
                    ) {
                      return null;
                    }
                    const tooClose = placed.some(
                      (o) => Math.hypot(o.x - p.x, o.y - p.y) < minDistPx
                    );
                    if (tooClose) return null;
                    placed.push(p);
                    const isHigh = cell.severity === 'Tinggi';
                    return (
                      <g key={`bolt-${cell.sectorLabel}`} transform={`translate(${p.x}, ${p.y})`}>
                        <circle
                          r={12}
                          fill={isHigh ? 'rgba(239, 68, 68, 0.24)' : 'rgba(245, 158, 11, 0.22)'}
                          stroke={isHigh ? '#EF4444' : '#F59E0B'}
                          strokeWidth={1.4}
                        />
                        <path
                          d="M1,-6.5 L-4.5,1 L0,1 L-1,6.5 L4.5,-1 L0,-1 Z"
                          fill={isHigh ? '#FEF08A' : '#FDE047'}
                          stroke="#991B1B"
                          strokeWidth={0.9}
                          strokeLinejoin="round"
                        />
                      </g>
                    );
                  });
                })()}

              {/* Signature Teal Mountain Location Pin (matching reference screenshot pin style) */}
              <g transform={`translate(${summitPt.x}, ${summitPt.y})`}>
                <ellipse cx={0} cy={2} rx={7} ry={3} fill="rgba(15, 23, 42, 0.28)" />
                <path
                  d="M0,0 C-7,-9 -12,-14 -12,-21 C-12,-27.6 -6.6,-33 0,-33 C6.6,-33 12,-27.6 12,-21 C12,-14 7,-9 0,0 Z"
                  fill="#06B6D4"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
                <circle cx={0} cy={-21} r={4.5} fill="#FFFFFF" />
              </g>

              {/* Interactive Crosshair Probe */}
              {probePt && (
                <g transform={`translate(${probePt.x}, ${probePt.y})`}>
                  <circle r={12} fill="none" stroke="#F59E0B" strokeWidth={1.8} strokeDasharray="3 3" />
                  <line x1={-16} y1={0} x2={-5} y2={0} stroke="#F59E0B" strokeWidth={1.8} />
                  <line x1={5} y1={0} x2={16} y2={0} stroke="#F59E0B" strokeWidth={1.8} />
                  <line x1={0} y1={-16} x2={0} y2={-5} stroke="#F59E0B" strokeWidth={1.8} />
                  <line x1={0} y1={5} x2={0} y2={16} stroke="#F59E0B" strokeWidth={1.8} />
                  <circle r={2.5} fill="#F59E0B" />
                </g>
              )}
            </svg>

            {/* Top-Left Crisp Zoom + Center + Fullscreen Stack (Z4–Z18 full range) */}
            <div
              className="absolute top-3 left-3 z-20 flex flex-col rounded-xl bg-white/95 dark:bg-[#111821]/95 border border-slate-200/90 dark:border-white/[0.12] shadow-md overflow-hidden divide-y divide-slate-200/80 dark:divide-white/[0.1]"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                data-testid="weather-zoom-in-btn"
                aria-label="Perbesar peta radar cuaca"
                title="Perbesar peta (maksimal Z18)"
                disabled={zoom >= WEATHER_MAP_MAX_ZOOM}
                onClick={() => applyAnchoredZoom(zoomRef.current + 1)}
                className="w-9 h-9 flex items-center justify-center text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <div
                data-testid="weather-zoom-level"
                aria-label={`Tingkat zoom ${Math.round(zoom)}`}
                className="w-9 py-1 text-center text-[10px] font-mono font-bold tabular-nums text-slate-600 dark:text-slate-300 bg-slate-50/90 dark:bg-[#0B0F14]/90 select-none"
              >
                Z{Math.round(zoom)}
              </div>
              <button
                type="button"
                data-testid="weather-zoom-out-btn"
                aria-label="Perkecil peta radar cuaca"
                title="Perkecil peta (minimal Z4)"
                disabled={zoom <= WEATHER_MAP_MIN_ZOOM}
                onClick={() => applyAnchoredZoom(zoomRef.current - 1)}
                className="w-9 h-9 flex items-center justify-center text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="weather-zoom-reset-btn"
                aria-label="Pusatkan kembali ke puncak gunung"
                title={`Pusatkan ke ${mountain.peakName}`}
                onClick={() => {
                  zoomRef.current = WEATHER_MAP_DEFAULT_ZOOM;
                  panRef.current = { lat: 0, lng: 0 };
                  setZoom(WEATHER_MAP_DEFAULT_ZOOM);
                  setPanOffset({ lat: 0, lng: 0 });
                  setProbe(null);
                }}
                className="w-9 h-9 flex items-center justify-center text-cyan-600 dark:text-cyan-400 hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <LocateFixed className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="weather-fullscreen-btn"
                aria-pressed={isFullscreen}
                aria-label={isFullscreen ? 'Keluar layar penuh peta radar' : 'Perbesar peta radar layar penuh'}
                title={isFullscreen ? 'Keluar Layar Penuh (Esc)' : 'Layar Penuh'}
                onClick={() => setIsFullscreen((v) => !v)}
                className={`w-9 h-9 flex items-center justify-center cursor-pointer ${
                  isFullscreen
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                }`}
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>

            {/* Top-Right Petir (Lightning) Toggle Pill (matching reference screenshot) */}
            <div
              className="absolute top-3 right-3 z-10 flex flex-col items-end gap-1.5"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                role="switch"
                aria-checked={showLightning}
                data-testid="weather-lightning-toggle"
                onClick={() => setShowLightning((v) => !v)}
                className="min-h-[38px] pl-3 pr-2.5 py-1.5 rounded-full bg-white/95 dark:bg-[#111821]/95 border border-slate-200/90 dark:border-white/[0.12] shadow-md inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
              >
                <Zap
                  className={`w-3.5 h-3.5 ${
                    showLightning ? 'text-amber-500 fill-amber-400' : 'text-rose-500'
                  }`}
                />
                <span>Petir</span>
                <span
                  aria-hidden="true"
                  className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                    showLightning ? 'bg-amber-500 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                </span>
              </button>

              {showLightning && (
                <div className="px-2.5 py-1 rounded-lg bg-[#070B10]/85 text-[11px] font-mono text-amber-200 border border-amber-500/35 shadow-sm">
                  {lightningCells.length > 0
                    ? `${lightningCells.length} sektor potensi petir`
                    : 'Tidak ada sel petir aktif'}
                </div>
              )}
            </div>

            {/* Doppler Color Scale Legend (top-center subtle ribbon, never blocks playback pill) */}
            {layerMode !== 'wind' && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/92 dark:bg-[#0B1017]/88 border border-slate-200/80 dark:border-white/[0.1] shadow-sm text-[10px] font-medium text-slate-700 dark:text-slate-200">
                <span>Ringan</span>
                <span
                  aria-hidden="true"
                  className="w-24 h-2 rounded-full"
                  style={{
                    background:
                      'linear-gradient(90deg, #67E8F9 0%, #3B82F6 28%, #22C55E 54%, #EAB308 76%, #F97316 90%, #EF4444 100%)',
                  }}
                />
                <span>Lebat / Badai</span>
              </div>
            )}

            {/* Crosshair Probe Readout (sits cleanly above floating playback pill when active) */}
            {probe && activeProbeSample && (
              <div
                data-testid="weather-map-probe-card"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-[74px] inset-x-3 sm:inset-x-auto sm:right-3 sm:w-[248px] z-20 px-3 py-2.5 rounded-xl bg-[#070B10]/94 backdrop-blur-md border border-amber-400/45 text-white shadow-xl"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-amber-300">
                  <span className="inline-flex items-center gap-1">
                    <Crosshair className="w-3.5 h-3.5" />
                    Titik Pantau · {probeDistFromSummitKm.toFixed(1)} km
                  </span>
                  <button
                    type="button"
                    onClick={() => setProbe(null)}
                    className="text-[11px] text-slate-300 hover:text-white underline cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-1.5 text-[11px] font-mono tabular-nums">
                  <span className="text-slate-400">Awan:</span>
                  <span className="text-right text-white font-semibold">
                    {activeProbeSample.cloudCover}%
                  </span>
                  <span className="text-slate-400">Angin:</span>
                  <span className="text-right text-sky-300 font-semibold">
                    {activeProbeSample.windSpeedKmh} km/j {activeProbeSample.windDirectionLabel}
                  </span>
                  <span className="text-slate-400">Gerak Awan:</span>
                  <span className="text-right text-emerald-300 font-semibold">
                    → {activeProbeSample.cloudDriftLabel}
                  </span>
                  <span className="text-slate-400">Hujan:</span>
                  <span className="text-right text-white font-semibold">
                    {activeProbeSample.precipChance}%
                  </span>
                </div>
              </div>
            )}

            {/* Floating Bottom Radar Playback Bar (matching reference screenshot!) */}
            <div
              data-testid="weather-radar-playback-bar"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-24px)] max-w-[440px] px-2.5 sm:px-3.5 py-2 rounded-2xl bg-white/96 dark:bg-[#111821]/95 backdrop-blur-md border border-slate-200/90 dark:border-white/[0.12] shadow-lg flex items-center gap-2 sm:gap-2.5"
            >
              <button
                type="button"
                aria-label="Frame radar sebelumnya"
                onClick={() => handleStepFrame(-1)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                data-testid="weather-timeline-play-btn"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Jeda animasi radar' : 'Putar animasi radar'}
                className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/[0.1] hover:bg-slate-200 dark:hover:bg-white/[0.16] border border-slate-200/80 dark:border-white/[0.12] text-slate-900 dark:text-white flex items-center justify-center shrink-0 shadow-xs transition-transform active:scale-95 cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>

              <div className="shrink-0 leading-tight min-w-[76px]">
                <p className="text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                  {playbackClock.timeWib}
                </p>
                <p className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {playbackClock.dateWib}
                </p>
              </div>

              <input
                type="range"
                data-testid="weather-timeline-slider"
                aria-label="Geser waktu radar cuaca"
                min={0}
                max={Math.max(0, totalFrames - 1)}
                step={1}
                value={activeFrameIdx}
                onChange={(e) => {
                  setIsPlaying(false);
                  const val = Number(e.target.value);
                  if (activeTimelineMode === 'radar-live') {
                    setRadarFrameIndex(val);
                  } else {
                    setHourIndex(val);
                  }
                }}
                className="flex-1 min-w-[60px] accent-sky-500 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg"
              />

              <button
                type="button"
                aria-label="Frame radar berikutnya"
                onClick={() => handleStepFrame(1)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Subtle Attribution Footer (bottom-right on desktop) */}
            {!isOfflineMode && (
              <div className="hidden md:block absolute bottom-1 right-2 z-10 pointer-events-none px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-950/75 text-[9px] text-slate-600 dark:text-slate-400">
                {baseStyle === 'radar-light'
                  ? '© Esri · Radar RainViewer'
                  : baseStyle === 'topo'
                  ? '© OpenTopoMap · Radar RainViewer'
                  : '© Esri Satellite · Radar RainViewer'}
              </div>
            )}
              </div>
            );

            if (isFullscreen && typeof document !== 'undefined') {
              return (
                <>
                  <div className="relative w-full h-[390px] sm:h-[460px] xl:h-auto xl:flex-1 xl:min-h-[500px] bg-slate-100/40 dark:bg-[#0B0F14]/40" />
                  {createPortal(stageEl, document.body)}
                </>
              );
            }
            return stageEl;
          })()}
        </div>

        {/* Right Telemetry Column: Wind/Cloud Compass Dial + Cloud Altitude Profile + Cloud Sectors */}
        <div className="xl:col-span-4 divide-y divide-slate-200/80 dark:divide-white/[0.07] flex flex-col justify-between">
          {/* 1. Dual-Vector Wind & Cloud Drift Compass Dial */}
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-emerald-500" />
                Kompas Angin &amp; Arah Awan
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {playbackClock.timeWib}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <svg
                viewBox="0 0 120 120"
                className="w-24 h-24 shrink-0"
                role="img"
                aria-label={`Angin dari ${dialWindLabel} ${dialWindFromDeg} derajat, awan bergerak menuju ${dialCloudDriftLabel} ${dialCloudDriftDeg} derajat`}
              >
                <circle
                  cx={60}
                  cy={60}
                  r={50}
                  className="fill-slate-100 dark:fill-[#0B1017] stroke-slate-300 dark:stroke-slate-700"
                  strokeWidth={1.5}
                />
                <circle
                  cx={60}
                  cy={60}
                  r={32}
                  fill="none"
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeDasharray="2 3"
                />
                <text
                  x={60}
                  y={19}
                  textAnchor="middle"
                  className="fill-emerald-600 dark:fill-emerald-400 text-[9px] font-mono font-bold"
                >
                  U
                </text>
                <text
                  x={102}
                  y={63}
                  textAnchor="middle"
                  className="fill-slate-500 text-[8.5px] font-mono font-semibold"
                >
                  T
                </text>
                <text
                  x={60}
                  y={108}
                  textAnchor="middle"
                  className="fill-slate-500 text-[8.5px] font-mono font-semibold"
                >
                  S
                </text>
                <text
                  x={18}
                  y={63}
                  textAnchor="middle"
                  className="fill-slate-500 text-[8.5px] font-mono font-semibold"
                >
                  B
                </text>

                {/* Wind Origin Vector (Amber) */}
                <g transform={`rotate(${dialWindFromDeg} 60 60)`}>
                  <line
                    x1={60}
                    y1={24}
                    x2={60}
                    y2={58}
                    stroke="#F59E0B"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                  />
                  <circle cx={60} cy={24} r={3.5} fill="#F59E0B" />
                </g>

                {/* Cloud Drift Vector (Sky Cyan) */}
                <g transform={`rotate(${dialCloudDriftDeg} 60 60)`}>
                  <line
                    x1={60}
                    y1={60}
                    x2={60}
                    y2={23}
                    stroke="#38BDF8"
                    strokeWidth={2.8}
                    strokeLinecap="round"
                  />
                  <polygon points="60,16 65,26 55,26" fill="#38BDF8" />
                </g>

                <circle cx={60} cy={60} r={4} className="fill-slate-900 dark:fill-white" />
              </svg>

              <div className="min-w-0 flex-1 space-y-2.5 text-xs">
                <div>
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                    Angin Datang Dari
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                    {dialWindLabel} ({dialWindFromDeg}°) · {dialWindKmh} km/j
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold">
                    Arah Gerak Awan Menuju
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                    → {dialCloudDriftLabel} ({dialCloudDriftDeg}°) · {dialCloudKmh} km/j
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Cloud Altitude Layers vs Summit Elevation */}
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Posisi Ketinggian Awan vs Puncak
                </h3>
                <p
                  data-testid="cloud-position-verdict"
                  className={`text-sm font-bold mt-0.5 ${
                    cloudPositionVerdict.tone === 'emerald'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : cloudPositionVerdict.tone === 'amber'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-sky-600 dark:text-sky-400'
                  }`}
                >
                  {cloudPositionVerdict.status}
                </p>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 text-right shrink-0">
                Dasar awan ~{cloudBaseEstM.toLocaleString('id-ID')} m
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {cloudPositionVerdict.summary}
            </p>

            {/* Compact Altitude Comparison Strip */}
            <div className="rounded-xl bg-slate-50 dark:bg-[#0B1017] border border-slate-200/80 dark:border-white/[0.06] p-3 space-y-2.5">
              <div className="relative h-2 rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-sky-500 ring-2 ring-white dark:ring-[#0B1017]"
                  style={{ left: `calc(${basePctAlt}% - 5px)` }}
                  title={`Basecamp ${baseElev} mdpl`}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-sm bg-amber-400 ring-2 ring-white dark:ring-[#0B1017]"
                  style={{ left: `calc(${cloudPctAlt}% - 6px)` }}
                  title={`Estimasi Dasar Awan ${cloudBaseEstM} mdpl`}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B1017]"
                  style={{ left: `calc(${summitPctAlt}% - 5px)` }}
                  title={`Puncak ${mountain.elevationM} mdpl`}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>BC {baseElev.toLocaleString('id-ID')}m</span>
                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                  Awan ~{cloudBaseEstM.toLocaleString('id-ID')}m
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Puncak {mountain.elevationM.toLocaleString('id-ID')}m
                </span>
              </div>

              {/* 3 Cloud Layer Density Bars */}
              <div className="space-y-1.5 pt-1 border-t border-slate-200/70 dark:border-white/[0.06]">
                {[
                  {
                    label: 'Awan Rendah (< 2.000m · Kabut)',
                    pct: summitSample.cloudLow,
                    bar: 'bg-cyan-400',
                  },
                  {
                    label: 'Awan Menengah (2–6 km · Puncak)',
                    pct: summitSample.cloudMid,
                    bar: 'bg-blue-500',
                  },
                  {
                    label: 'Awan Tinggi (> 6 km · Sirus)',
                    pct: summitSample.cloudHigh,
                    bar: 'bg-emerald-500',
                  },
                ].map((layer) => (
                  <div key={layer.label} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600 dark:text-slate-300">{layer.label}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                        {layer.pct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${layer.bar} transition-all duration-300`}
                        style={{ width: `${Math.max(2, layer.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Sector Cloud Concentration Summary */}
          <div className="p-4 sm:p-5 grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Awan Terpadat</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                Sisi {dominantSectors.densestSector}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-400">
                Tutupan {dominantSectors.densestCloudPercent}%
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Sisi Paling Terbuka</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                Sisi {dominantSectors.clearestSector}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                Tutupan {dominantSectors.clearestCloudPercent}%
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
