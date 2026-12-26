import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Compass,
  Droplets,
  Eye,
  Gauge,
  RefreshCw,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import { MountainInfo, MountainWeatherData, WeatherMapGridData } from '../types/hiking';
import { fetchMountainWeatherMapGrid } from '../services/weatherService';
import { buildOfflineWeatherMapGrid } from '../utils/weatherMapMath';
import { MountainWeatherMap } from './MountainWeatherMap';

interface WeatherViewProps {
  mountain: MountainInfo;
  weather: MountainWeatherData | null;
  loading: boolean;
  onRefresh: () => void;
  isOfflineMode: boolean;
}

function WeatherConditionIcon({
  code,
  className = 'w-6 h-6',
}: {
  code: MountainWeatherData['conditionCode'];
  className?: string;
}) {
  switch (code) {
    case 'clear':
      return <Sun className={`${className} text-amber-400`} />;
    case 'partly-cloudy':
      return <CloudSun className={`${className} text-amber-400`} />;
    case 'cloudy':
      return <Cloud className={`${className} text-slate-400`} />;
    case 'fog':
      return <CloudFog className={`${className} text-slate-400`} />;
    case 'rain':
      return <CloudRain className={`${className} text-sky-400`} />;
    case 'storm':
      return <CloudLightning className={`${className} text-amber-500`} />;
  }
}

export const WeatherView: React.FC<WeatherViewProps> = ({
  mountain,
  weather,
  loading,
  onRefresh,
  isOfflineMode,
}) => {
  const basecampElev = mountain.posts[0]?.elevationM ?? 1500;
  const [liveGrid, setLiveGrid] = useState<WeatherMapGridData | null>(null);
  const [gridLoading, setGridLoading] = useState(false);

  const fallbackGrid = useMemo(() => {
    if (!weather) return null;
    return buildOfflineWeatherMapGrid(mountain, weather);
  }, [mountain, weather]);

  useEffect(() => {
    if (!weather) {
      setLiveGrid(null);
      return;
    }
    let cancelled = false;
    setGridLoading(true);
    void fetchMountainWeatherMapGrid(mountain, weather, isOfflineMode)
      .then((grid) => {
        if (!cancelled) {
          setLiveGrid(grid);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setGridLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [mountain, weather, isOfflineMode]);

  const activeWeatherGrid =
    liveGrid && liveGrid.mountainId === mountain.id ? liveGrid : fallbackGrid;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Cuaca Real-Time · {mountain.name}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Puncak ({mountain.elevationM.toLocaleString('id-ID')} mdpl) &amp;{' '}
            {mountain.posts[0].name} ({basecampElev.toLocaleString('id-ID')} mdpl) · {mountain.mainRoute}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          {weather && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Sumber: {weather.sourceLabel}
            </span>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-[#111821] text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-150 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Perbarui Cuaca
          </button>
        </div>
      </div>

      {/* Severe Alert Banner */}
      {weather?.severeAlert && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-sm text-amber-800 dark:text-amber-200"
        >
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Peringatan Kondisi Gunung</p>
            <p className="text-xs sm:text-sm mt-0.5 leading-relaxed">{weather.severeAlert}</p>
          </div>
        </div>
      )}

      {loading && !weather ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-6 h-60 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
          <div className="lg:col-span-6 h-60 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
        </div>
      ) : weather ? (
        <>
          {/* Primary Summit vs Basecamp Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
            {/* Summit Conditions */}
            <section className="lg:col-span-6 rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-5 sm:p-6 flex flex-col justify-between gap-5 sm:gap-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {mountain.peakName} · {mountain.elevationM.toLocaleString('id-ID')} mdpl
                  </p>
                  <div className="flex items-baseline gap-2.5 sm:gap-3 mt-2">
                    <span className="text-4xl sm:text-5xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-white">
                      {weather.summitTempC}°C
                    </span>
                    <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Terasa {weather.summitFeelsLikeC}°C
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 mt-1.5">
                    {weather.conditionText} · Tutupan awan {weather.cloudCoverPercent}%
                  </p>
                </div>
                <WeatherConditionIcon code={weather.conditionCode} className="w-11 h-11 sm:w-12 sm:h-12 shrink-0" />
              </div>

              <div className="grid grid-cols-3 gap-3 sm:gap-4 pt-4 sm:pt-5 border-t border-slate-100 dark:border-white/[0.07]">
                <div>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Hipotermia</p>
                  <p
                    className={`text-sm font-semibold mt-1 ${
                      weather.hypothermiaRisk === 'Ekstrem'
                        ? 'text-red-600 dark:text-red-400'
                        : weather.hypothermiaRisk === 'Tinggi'
                        ? 'text-amber-600 dark:text-amber-400'
                        : weather.hypothermiaRisk === 'Sedang'
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {weather.hypothermiaRisk}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Basecamp</p>
                  <p className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                    {weather.basecampTempC}°C
                  </p>
                </div>
                <div>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Hujan</p>
                  <p className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                    {weather.precipChancePercent}%
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] p-3.5 sm:p-4 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Rekomendasi Summit Attack:{' '}
                </span>
                {weather.summitWindowNote}
              </div>
            </section>

            {/* Detailed Alpine Atmospheric Metrics — Flattened Single-Elevation Hairline Bento Grid */}
            <section
              aria-label="Metrik atmosfer puncak"
              className="lg:col-span-6 rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-200/70 dark:bg-white/[0.07] overflow-hidden grid grid-cols-2 sm:grid-cols-3 gap-px"
            >
              <div className="p-4 sm:p-5 bg-white dark:bg-[#111821] flex flex-col justify-between">
                <Wind className="w-4 h-4 text-sky-500" />
                <div className="mt-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Kecepatan Angin</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {weather.windSpeedKmh} <span className="text-xs font-normal text-slate-500">km/j</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                    Hembusan {weather.windGustKmh} km/j
                  </p>
                </div>
              </div>

              <div className="p-4 sm:p-5 bg-white dark:bg-[#111821] flex flex-col justify-between">
                <Compass className="w-4 h-4 text-emerald-500" />
                <div className="mt-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Arah Angin</p>
                  <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {weather.windDirection}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 truncate">
                    {weather.windDirectionDeg !== undefined ? `${weather.windDirectionDeg}°` : 'Punggungan'}
                    {weather.cloudDriftDirection ? ` · Awan → ${weather.cloudDriftDirection}` : ''}
                  </p>
                </div>
              </div>

              <div className="p-4 sm:p-5 bg-white dark:bg-[#111821] flex flex-col justify-between">
                <Droplets className="w-4 h-4 text-sky-500" />
                <div className="mt-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Kelembapan</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {weather.humidityPercent}%
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {weather.humidityPercent >= 80 ? 'Potensi embun/kabut' : 'Relatif kering'}
                  </p>
                </div>
              </div>

              <div className="p-4 sm:p-5 bg-white dark:bg-[#111821] flex flex-col justify-between">
                <Eye className="w-4 h-4 text-emerald-500" />
                <div className="mt-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Jarak Pandang</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {weather.visibilityKm} <span className="text-xs font-normal text-slate-500">km</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {weather.visibilityKm < 3 ? 'Waspada kabut' : 'Pandangan jelas'}
                  </p>
                </div>
              </div>

              <div className="p-4 sm:p-5 bg-white dark:bg-[#111821] flex flex-col justify-between">
                <Gauge className="w-4 h-4 text-amber-500" />
                <div className="mt-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Tekanan Udara</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {weather.pressureHpa} <span className="text-xs font-normal text-slate-500">hPa</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Barometrik</p>
                </div>
              </div>

              <div className="p-4 sm:p-5 bg-white dark:bg-[#111821] flex flex-col justify-between">
                <Thermometer className="w-4 h-4 text-amber-500" />
                <div className="mt-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Indeks UV</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {weather.uvIndex}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {weather.uvIndex >= 7 ? 'Gunakan sunblock' : 'Sedang'}
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* Interactive Mountain Weather Map: Wind Streamlines, Cloud Position, Cloud Drift & Altitude Layers */}
          {activeWeatherGrid && (
            <MountainWeatherMap
              mountain={mountain}
              weather={weather}
              grid={activeWeatherGrid}
              gridLoading={gridLoading}
              isOfflineMode={isOfflineMode}
            />
          )}

          {/* 12-Hour Forecast Strip (Horizontal Swipe on Mobile, Grid on Tablet/Desktop) */}
          <section className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-4 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 mb-3.5 sm:mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Prakiraan Per Jam Puncak (12 Jam)
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {isOfflineMode
                  ? 'Data tersimpan offline'
                  : `Diperbarui ${new Date(weather.fetchedAt).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })} WIB`}
              </span>
            </div>

            <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-1 no-scrollbar sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 sm:gap-3 sm:overflow-visible">
              {weather.hourly.map((hr, idx) => (
                <div
                  key={`${hr.timeLabel}-${idx}`}
                  className="min-w-[132px] snap-start shrink-0 sm:min-w-0 p-3.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] hover:border-emerald-500/35 transition-colors flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {hr.timeLabel}
                    </span>
                    <WeatherConditionIcon code={hr.conditionCode} className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {hr.tempC}°C
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {hr.conditionText}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.07] text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>{hr.windKmh} km/j</span>
                    <span>{hr.precipChance}%</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
};
