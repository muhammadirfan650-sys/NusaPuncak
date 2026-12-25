import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Backpack,
  CloudSun,
  Compass,
  History,
  Moon,
  Mountain,
  ShieldAlert,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { INDONESIAN_MOUNTAINS } from './data/mountains';
import {
  AppTab,
  Coordinates,
  HikingPost,
  LogisticsItem,
  MountainInfo,
  MountainWeatherData,
  OfflinePackRecord,
  SavedTrackSession,
  TrackPoint,
} from './types/hiking';
import {
  buildDefaultLogistics,
  calculateBearingDegrees,
  evaluateTrailPosition,
  haversineDistanceKm,
  interpolateTrailProgress,
  resolveMountainBasecamp,
} from './utils/hikingMath';
import { computeActiveClimbSnapshot } from './utils/activeClimb';
import { fetchMountainWeather } from './services/weatherService';
import { MountainExplorer } from './components/MountainExplorer';
import { MapTrackingView } from './components/MapTrackingView';
import { WeatherView } from './components/WeatherView';
import { LogisticsView } from './components/LogisticsView';
import { HikingHistoryView } from './components/HikingHistoryView';
import { ActiveClimbBar, ActiveClimbCockpitModal } from './components/ActiveClimbPanel';
import { SosModal } from './components/SosModal';

const STORAGE_KEYS = {
  theme: 'nusapuncak_theme_v1',
  mountainId: 'nusapuncak_mountain_v1',
  basecamps: 'nusapuncak_basecamps_v1',
  offlineMode: 'nusapuncak_offline_mode_v1',
  offlinePacks: 'nusapuncak_offline_packs_v1',
  logistics: 'nusapuncak_logistics_v2',
  savedTracks: 'nusapuncak_tracks_v1',
  activeClimb: 'nusapuncak_active_climb_v1',
};

interface PersistedActiveClimb {
  mountainId: string;
  basecampId?: string;
  trackingSource: 'gps' | 'simulasi';
  simProgress: number;
  hikerCoords: Coordinates | null;
  hikerElevationM: number;
  distanceTrackedKm: number;
  elevationGainM: number;
  elapsedSeconds: number;
  recordedPoints: TrackPoint[];
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  // Theme (Default: Dark Mode for night-hiking comfort)
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    return saved ? saved === 'dark' : true;
  });

  // Navigation & Active Mountain
  const [activeTab, setActiveTab] = useState<AppTab>('gunung');
  const [selectedMountainId, setSelectedMountainId] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.mountainId);
    return INDONESIAN_MOUNTAINS.some((m) => m.id === saved) ? saved! : 'semeru';
  });
  const [basecampByMountain, setBasecampByMountain] = useState<Record<string, string>>(() =>
    loadJson<Record<string, string>>(STORAGE_KEYS.basecamps, {})
  );
  const [selectedPost, setSelectedPost] = useState<HikingPost | null>(null);
  const [sosOpen, setSosOpen] = useState(false);
  const [focusCockpitOpen, setFocusCockpitOpen] = useState(false);

  // Restore any interrupted active climb session safely
  const initialActiveClimb = useMemo(
    () => loadJson<PersistedActiveClimb | null>(STORAGE_KEYS.activeClimb, null),
    []
  );

  // Google Maps Platform Demo Key Quota Banner State (Section 8 Case A)
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // Offline Mode & Offline Packs
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(() =>
    loadJson<boolean>(STORAGE_KEYS.offlineMode, false)
  );
  const [mapEngine, setMapEngine] = useState<'google-terrain' | 'google-satellite' | 'offline-topo'>(
    'google-terrain'
  );
  const [offlinePacks, setOfflinePacks] = useState<Record<string, OfflinePackRecord>>(() =>
    loadJson<Record<string, OfflinePackRecord>>(STORAGE_KEYS.offlinePacks, {})
  );

  // Weather State
  const [weatherByMountain, setWeatherByMountain] = useState<
    Record<string, MountainWeatherData>
  >({});
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Logistics State (per mountain)
  const [hikersCount, setHikersCount] = useState(2);
  const [durationDays, setDurationDays] = useState(3);
  const [logisticsByMountain, setLogisticsByMountain] = useState<
    Record<string, LogisticsItem[]>
  >(() => loadJson<Record<string, LogisticsItem[]>>(STORAGE_KEYS.logistics, {}));

  // Live GPS Tracking State (restored from localStorage if a climb was in progress)
  const [isTracking, setIsTracking] = useState(false);
  const [trackingSource, setTrackingSource] = useState<'gps' | 'simulasi'>(
    () => initialActiveClimb?.trackingSource ?? 'simulasi'
  );
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [simProgress, setSimProgress] = useState(() => initialActiveClimb?.simProgress ?? 0);
  const [hikerCoords, setHikerCoords] = useState<Coordinates | null>(
    () => initialActiveClimb?.hikerCoords ?? null
  );
  const [hikerElevationM, setHikerElevationM] = useState<number>(
    () => initialActiveClimb?.hikerElevationM ?? 2114
  );
  const [distanceTrackedKm, setDistanceTrackedKm] = useState(
    () => initialActiveClimb?.distanceTrackedKm ?? 0
  );
  const [elevationGainM, setElevationGainM] = useState(
    () => initialActiveClimb?.elevationGainM ?? 0
  );
  const [elapsedSeconds, setElapsedSeconds] = useState(
    () => initialActiveClimb?.elapsedSeconds ?? 0
  );
  const [recordedPoints, setRecordedPoints] = useState<TrackPoint[]>(
    () => initialActiveClimb?.recordedPoints ?? []
  );
  const [savedSessions, setSavedSessions] = useState<SavedTrackSession[]>(() =>
    loadJson<SavedTrackSession[]>(STORAGE_KEYS.savedTracks, [])
  );
  const [liveHeartRateBpm, setLiveHeartRateBpm] = useState<number | null>(null);
  const [hrDeviceName, setHrDeviceName] = useState<string | null>(null);

  const geoWatchIdRef = useRef<number | null>(null);
  const hrSamplesRef = useRef<number[]>([]);
  const skipNextMountainResetRef = useRef(Boolean(initialActiveClimb && initialActiveClimb.recordedPoints.length > 0));

  const selectedMountain = useMemo<MountainInfo>(() => {
    const base =
      INDONESIAN_MOUNTAINS.find((m) => m.id === selectedMountainId) ||
      INDONESIAN_MOUNTAINS[0];
    return resolveMountainBasecamp(base, basecampByMountain[base.id]);
  }, [selectedMountainId, basecampByMountain]);

  const activeBasecampId =
    selectedMountain.activeBasecamp?.id ?? selectedMountain.basecamps[0]?.id ?? 'default';
  const logisticsKey = `${selectedMountain.id}:${activeBasecampId}`;

  // Sync HTML .dark class and persist theme
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
  }, [isDark]);

  // Listen for GMP Demo Key quota event
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Persist user preferences & data
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.mountainId, selectedMountainId);
  }, [selectedMountainId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.basecamps, JSON.stringify(basecampByMountain));
  }, [basecampByMountain]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.offlineMode, JSON.stringify(isOfflineMode));
  }, [isOfflineMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.offlinePacks, JSON.stringify(offlinePacks));
  }, [offlinePacks]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.logistics, JSON.stringify(logisticsByMountain));
  }, [logisticsByMountain]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.savedTracks, JSON.stringify(savedSessions));
  }, [savedSessions]);

  // Persist active climb progress automatically so accidental browser reloads never lose live tracking
  useEffect(() => {
    try {
      if (recordedPoints.length > 0 || elapsedSeconds > 0) {
        const snapshot: PersistedActiveClimb = {
          mountainId: selectedMountain.id,
          basecampId: activeBasecampId,
          trackingSource,
          simProgress,
          hikerCoords,
          hikerElevationM,
          distanceTrackedKm,
          elevationGainM,
          elapsedSeconds,
          recordedPoints: recordedPoints.slice(-1500),
        };
        localStorage.setItem(STORAGE_KEYS.activeClimb, JSON.stringify(snapshot));
      } else {
        localStorage.removeItem(STORAGE_KEYS.activeClimb);
      }
    } catch {
      // Ignore storage quota issues
    }
  }, [
    selectedMountain.id,
    activeBasecampId,
    trackingSource,
    simProgress,
    hikerCoords,
    hikerElevationM,
    distanceTrackedKm,
    elevationGainM,
    elapsedSeconds,
    recordedPoints,
  ]);

  // Reset post selection & initial elevation when mountain or basecamp changes
  useEffect(() => {
    setSelectedPost(selectedMountain.posts[0] ?? null);
    setDurationDays(selectedMountain.recommendedDays);
    if (skipNextMountainResetRef.current) {
      skipNextMountainResetRef.current = false;
      return;
    }
    if (!isTracking) {
      setHikerCoords(null);
      setHikerElevationM(selectedMountain.posts[0]?.elevationM ?? 1500);
      setSimProgress(0);
      setDistanceTrackedKm(0);
      setElevationGainM(0);
      setElapsedSeconds(0);
      setRecordedPoints([]);
    }
  }, [selectedMountain.id, activeBasecampId]);

  // Ensure default logistics exist for active mountain + basecamp
  const activeLogistics = useMemo(() => {
    return (
      logisticsByMountain[logisticsKey] ||
      buildDefaultLogistics(selectedMountain, hikersCount, durationDays)
    );
  }, [logisticsByMountain, logisticsKey, selectedMountain, hikersCount, durationDays]);

  // Fetch real-time mountain weather when mountain, basecamp, or offline mode toggles
  const refreshWeather = async (mountain: MountainInfo, offline: boolean) => {
    setWeatherLoading(true);
    const data = await fetchMountainWeather(mountain, offline);
    setWeatherByMountain((prev) => ({ ...prev, [mountain.id]: data }));
    setWeatherLoading(false);
  };

  useEffect(() => {
    refreshWeather(selectedMountain, isOfflineMode);
  }, [selectedMountain.id, activeBasecampId, isOfflineMode]);

  // Live Tracking Timer + Simulation / Geolocation Engine
  useEffect(() => {
    if (!isTracking) {
      if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
      return;
    }

    const secTimer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);

    let simTimer: number | null = null;

    if (trackingSource === 'simulasi') {
      setTrackingError(null);
      simTimer = window.setInterval(() => {
        setSimProgress((prev) => {
          const next = Math.min(1, Number((prev + 0.015).toFixed(4)));
          const interp = interpolateTrailProgress(selectedMountain.posts, next);
          setHikerCoords(interp.coordinates);
          setHikerElevationM((prevElev) => {
            if (interp.elevationM > prevElev) {
              setElevationGainM((g) => g + (interp.elevationM - prevElev));
            }
            return interp.elevationM;
          });
          setDistanceTrackedKm(interp.cumulativeKm);
          setRecordedPoints((pts) => [
            ...pts,
            {
              lat: interp.coordinates.lat,
              lng: interp.coordinates.lng,
              elevationM: interp.elevationM,
              timestamp: Date.now(),
            },
          ]);
          if (next >= 1) {
            setIsTracking(false);
          }
          return next;
        });
      }, 1200);
    } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
      setTrackingError(null);
      geoWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const coord: Coordinates = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          const elev = pos.coords.altitude ?? selectedMountain.posts[0].elevationM;
          setHikerCoords(coord);
          setHikerElevationM(elev);
          setRecordedPoints((pts) => {
            const last = pts[pts.length - 1];
            if (last) {
              const segKm = haversineDistanceKm(last, coord);
              if (segKm >= 0.005) {
                setDistanceTrackedKm((d) => d + segKm);
                if (elev > last.elevationM) {
                  setElevationGainM((g) => g + (elev - last.elevationM));
                }
              }
            }
            return [
              ...pts,
              { lat: coord.lat, lng: coord.lng, elevationM: elev, timestamp: Date.now() },
            ];
          });
        },
        () => {
          setTrackingError(
            'Akses GPS perangkat tidak tersedia atau ditolak. Beralih ke Simulasi Jalur GPS untuk uji pelacakan.'
          );
          setIsTracking(false);
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
      );
    } else {
      setTrackingError('Perangkat ini tidak mendukung Geolocation. Gunakan Simulasi Jalur GPS.');
      setIsTracking(false);
    }

    return () => {
      window.clearInterval(secTimer);
      if (simTimer !== null) window.clearInterval(simTimer);
      if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
    };
  }, [isTracking, trackingSource, selectedMountain]);

  const handleStartTracking = () => {
    setTrackingError(null);
    if (recordedPoints.length === 0 && trackingSource === 'simulasi') {
      const startPost = selectedMountain.posts[0];
      setHikerCoords(startPost.coordinates);
      setHikerElevationM(startPost.elevationM);
      setRecordedPoints([
        {
          lat: startPost.coordinates.lat,
          lng: startPost.coordinates.lng,
          elevationM: startPost.elevationM,
          timestamp: Date.now(),
        },
      ]);
    }
    setIsTracking(true);
  };

  const handleResetTracking = () => {
    setIsTracking(false);
    setSimProgress(0);
    setHikerCoords(null);
    setHikerElevationM(selectedMountain.posts[0].elevationM);
    setDistanceTrackedKm(0);
    setElevationGainM(0);
    setElapsedSeconds(0);
    setRecordedPoints([]);
    hrSamplesRef.current = [];
    setTrackingError(null);
  };

  const handleSaveTrack = () => {
    if (recordedPoints.length < 2) return;
    const maxElev = Math.max(...recordedPoints.map((p) => p.elevationM));
    const avgHr =
      hrSamplesRef.current.length > 0
        ? Math.round(
            hrSamplesRef.current.reduce((sum, v) => sum + v, 0) / hrSamplesRef.current.length
          )
        : undefined;
    const session: SavedTrackSession = {
      id: `trk-${Date.now()}`,
      mountainId: selectedMountain.id,
      mountainName: selectedMountain.name,
      routeName: selectedMountain.mainRoute,
      startedAt: new Date().toISOString(),
      durationSec: elapsedSeconds,
      distanceKm: distanceTrackedKm,
      elevationGainM: Math.round(elevationGainM),
      maxElevationM: Math.round(maxElev),
      points: recordedPoints,
      source: 'live-gps',
      summitReached: maxElev >= selectedMountain.elevationM - 150,
      partySize: hikersCount,
      avgHeartRateBpm: avgHr,
    };
    setSavedSessions((prev) => [session, ...prev]);
    setIsTracking(false);
  };

  const handleUpdateHeartRate = (bpm: number | null, deviceName: string | null) => {
    setLiveHeartRateBpm(bpm);
    setHrDeviceName(deviceName);
    if (bpm !== null && isTracking) {
      hrSamplesRef.current.push(bpm);
    }
  };

  const handleInspectTrackOnMap = (session: SavedTrackSession) => {
    setIsTracking(false);
    const matchingMountain = INDONESIAN_MOUNTAINS.find((m) => m.id === session.mountainId);
    if (matchingMountain && matchingMountain.id !== selectedMountainId) {
      skipNextMountainResetRef.current = true;
      setSelectedMountainId(matchingMountain.id);
    }
    if (session.points.length >= 2) {
      const lastPt = session.points[session.points.length - 1];
      setRecordedPoints(session.points);
      setHikerCoords({ lat: lastPt.lat, lng: lastPt.lng });
      setHikerElevationM(lastPt.elevationM || session.maxElevationM);
      setDistanceTrackedKm(session.distanceKm);
      setElevationGainM(session.elevationGainM);
      setElapsedSeconds(session.durationSec);
    }
    setActiveTab('peta');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleImportGpxSession = (session: SavedTrackSession, openOnMap: boolean) => {
    setSavedSessions((prev) => [session, ...prev]);
    if (openOnMap) {
      handleInspectTrackOnMap(session);
    }
  };

  const handleDownloadOfflinePack = (mountain: MountainInfo) => {
    setOfflinePacks((prev) => ({
      ...prev,
      [mountain.id]: {
        mountainId: mountain.id,
        downloadedAt: new Date().toISOString(),
        sizeMb: mountain.offlinePackSizeMb,
        postCount: mountain.posts.length,
        cachedWeather: weatherByMountain[mountain.id],
      },
    }));
  };

  const handleDeleteOfflinePack = (mountainId: string) => {
    setOfflinePacks((prev) => {
      const next = { ...prev };
      delete next[mountainId];
      return next;
    });
  };

  // Logistics Handlers
  const updateMountainLogistics = (updater: (current: LogisticsItem[]) => LogisticsItem[]) => {
    setLogisticsByMountain((prev) => {
      const base =
        prev[logisticsKey] ||
        buildDefaultLogistics(selectedMountain, hikersCount, durationDays);
      return {
        ...prev,
        [logisticsKey]: updater(base),
      };
    });
  };

  const handleSelectBasecamp = (basecampId: string) => {
    setBasecampByMountain((prev) => ({
      ...prev,
      [selectedMountain.id]: basecampId,
    }));
  };

  const handleOpenPostOnMap = (mountain: MountainInfo, post: HikingPost) => {
    setSelectedMountainId(mountain.id);
    if (mountain.activeBasecamp) {
      setBasecampByMountain((prev) => ({
        ...prev,
        [mountain.id]: mountain.activeBasecamp!.id,
      }));
    }
    setSelectedPost(post);
    setActiveTab('peta');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'gunung', label: 'Gunung', icon: <Mountain className="w-5 h-5" /> },
    { id: 'peta', label: 'Peta & GPS', icon: <Compass className="w-5 h-5" /> },
    { id: 'cuaca', label: 'Cuaca', icon: <CloudSun className="w-5 h-5" /> },
    { id: 'logistik', label: 'Logistik', icon: <Backpack className="w-5 h-5" /> },
    { id: 'riwayat', label: 'Riwayat', icon: <History className="w-5 h-5" /> },
  ];

  const activeWeather = weatherByMountain[selectedMountain.id] ?? null;

  const activeTrailPosition = useMemo(() => {
    const refCoord = hikerCoords ?? selectedMountain.posts[0].coordinates;
    return evaluateTrailPosition(refCoord, selectedMountain.posts);
  }, [hikerCoords, selectedMountain.posts]);

  const activeClimbSnapshot = useMemo(
    () =>
      computeActiveClimbSnapshot({
        mountain: selectedMountain,
        hikerCoords,
        hikerElevationM,
        distanceTrackedKm,
        elapsedSeconds,
        trailPosition: activeTrailPosition,
      }),
    [
      selectedMountain,
      hikerCoords,
      hikerElevationM,
      distanceTrackedKm,
      elapsedSeconds,
      activeTrailPosition,
    ]
  );

  const hasSessionProgress = Boolean(hikerCoords) || elapsedSeconds > 0 || recordedPoints.length > 0;

  const activeHikerHeadingDeg = useMemo(() => {
    if (recordedPoints.length >= 2) {
      const prev = recordedPoints[recordedPoints.length - 2];
      const curr = recordedPoints[recordedPoints.length - 1];
      if (prev.lat !== curr.lat || prev.lng !== curr.lng) {
        return calculateBearingDegrees(prev, curr);
      }
    }
    return activeTrailPosition.bearingToNextPostDeg;
  }, [recordedPoints, activeTrailPosition.bearingToNextPostDeg]);

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100 flex flex-col">
      {/* Required Google Maps Platform Demo Key Quota Banner */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-[52px] md:h-16 bg-white/92 dark:bg-[#0B0F14]/92 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/90">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('gunung')}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            NusaPuncak
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links (Desktop) */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action (SOS Darurat) */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setSosOpen(true)}
              className="min-h-[38px] px-3.5 sm:px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <ShieldAlert className="w-4 h-4" />
              SOS Darurat
            </button>
          </div>
        </div>
      </header>

      {/* Responsive Workspace Context Bar (Mountain + Basecamp Switcher, Offline Toggle, Dark/Light Mode) */}
      <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#10161E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-4">
          {/* Mountain & Basecamp Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-center gap-2 sm:gap-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="active-mountain-select"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 w-16 sm:w-auto"
              >
                Gunung
              </label>
              <select
                id="active-mountain-select"
                value={selectedMountain.id}
                onChange={(e) => setSelectedMountainId(e.target.value)}
                className="w-full lg:w-auto min-w-0 min-h-[42px] lg:min-h-[36px] px-3 py-1.5 rounded-xl lg:rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#17202B] text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 truncate"
              >
                {INDONESIAN_MOUNTAINS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.elevationM.toLocaleString('id-ID')} mdpl)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="active-basecamp-select"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 w-16 sm:w-auto"
              >
                Basecamp
              </label>
              <select
                id="active-basecamp-select"
                value={activeBasecampId}
                onChange={(e) => handleSelectBasecamp(e.target.value)}
                className="w-full lg:w-auto min-w-0 min-h-[42px] lg:min-h-[36px] px-3 py-1.5 rounded-xl lg:rounded-lg border border-emerald-500/40 dark:border-emerald-500/40 bg-emerald-500/5 dark:bg-[#17202B] text-sm font-semibold text-slate-900 dark:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 truncate"
              >
                {selectedMountain.basecamps.map((bc) => (
                  <option key={bc.id} value={bc.id}>
                    {bc.shortName} · {bc.totalDistanceRoundTripKm} km ({bc.posts.length} pos)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Offline & Theme Controls */}
          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsOfflineMode((v) => !v)}
              className={`min-h-[40px] lg:min-h-[36px] px-3 py-1.5 rounded-xl lg:rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                isOfflineMode
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isOfflineMode ? (
                <WifiOff className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Wifi className="w-3.5 h-3.5 text-emerald-500" />
              )}
              {isOfflineMode ? 'Offline' : 'Online'}
            </button>

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
              className="min-h-[40px] lg:min-h-[36px] px-3 py-1.5 rounded-xl lg:rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-600" />}
              {isDark ? 'Mode Terang' : 'Mode Gelap'}
            </button>
          </div>
        </div>
      </div>

      {/* Glanceable Active Climb Status Bar (visible across all tabs for quick field reading) */}
      <ActiveClimbBar
        mountain={selectedMountain}
        isTracking={isTracking}
        hasSessionProgress={hasSessionProgress}
        hikerElevationM={hikerElevationM}
        elapsedSeconds={elapsedSeconds}
        trailPosition={activeTrailPosition}
        snapshot={activeClimbSnapshot}
        liveHeartRateBpm={liveHeartRateBpm}
        onStartOrResume={handleStartTracking}
        onPause={() => setIsTracking(false)}
        onOpenFocusCockpit={() => setFocusCockpitOpen(true)}
        onOpenMapTab={() => {
          setActiveTab('peta');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        isOnMapTab={activeTab === 'peta'}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-8 pb-24 md:pb-12">
        {activeTab === 'gunung' && (
          <MountainExplorer
            mountains={INDONESIAN_MOUNTAINS}
            selectedMountain={selectedMountain}
            onSelectMountain={(m) => setSelectedMountainId(m.id)}
            onSelectBasecamp={handleSelectBasecamp}
            selectedPost={selectedPost}
            onSelectPost={(p) => setSelectedPost(p)}
            onOpenPostOnMap={handleOpenPostOnMap}
            offlinePacks={offlinePacks}
            onDownloadOfflinePack={handleDownloadOfflinePack}
          />
        )}

        {activeTab === 'peta' && (
          <MapTrackingView
            mountains={INDONESIAN_MOUNTAINS}
            selectedMountain={selectedMountain}
            onSelectMountain={(m) => setSelectedMountainId(m.id)}
            onSelectBasecamp={handleSelectBasecamp}
            selectedPost={selectedPost}
            onSelectPost={setSelectedPost}
            mapEngine={mapEngine}
            onChangeMapEngine={setMapEngine}
            isOfflineMode={isOfflineMode}
            onToggleOfflineMode={() => setIsOfflineMode((v) => !v)}
            offlinePacks={offlinePacks}
            onDownloadOfflinePack={handleDownloadOfflinePack}
            onDeleteOfflinePack={handleDeleteOfflinePack}
            isDark={isDark}
            isTracking={isTracking}
            trackingSource={trackingSource}
            onChangeTrackingSource={setTrackingSource}
            onStartTracking={handleStartTracking}
            onPauseTracking={() => setIsTracking(false)}
            onResetTracking={handleResetTracking}
            onSaveTrack={handleSaveTrack}
            trackingError={trackingError}
            hikerCoords={hikerCoords}
            hikerElevationM={hikerElevationM}
            distanceTrackedKm={distanceTrackedKm}
            elevationGainM={elevationGainM}
            elapsedSeconds={elapsedSeconds}
            recordedPoints={recordedPoints}
            savedSessions={savedSessions}
            onDeleteSavedSession={(id) =>
              setSavedSessions((prev) => prev.filter((s) => s.id !== id))
            }
            liveHeartRateBpm={liveHeartRateBpm}
            hrDeviceName={hrDeviceName}
            onUpdateHeartRate={handleUpdateHeartRate}
            onImportGpxSession={handleImportGpxSession}
            onOpenHistoryTab={() => {
              setActiveTab('riwayat');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeTab === 'cuaca' && (
          <WeatherView
            mountain={selectedMountain}
            weather={activeWeather}
            loading={weatherLoading}
            onRefresh={() => refreshWeather(selectedMountain, isOfflineMode)}
            isOfflineMode={isOfflineMode}
          />
        )}

        {activeTab === 'logistik' && (
          <LogisticsView
            mountain={selectedMountain}
            hikersCount={hikersCount}
            durationDays={durationDays}
            onChangeHikersCount={setHikersCount}
            onChangeDurationDays={setDurationDays}
            items={activeLogistics}
            onToggleItem={(id) =>
              updateMountainLogistics((list) =>
                list.map((it) => (it.id === id ? { ...it, packed: !it.packed } : it))
              )
            }
            onUpdateQuantity={(id, delta) =>
              updateMountainLogistics((list) =>
                list.map((it) =>
                  it.id === id ? { ...it, quantity: Math.max(1, it.quantity + delta) } : it
                )
              )
            }
            onAddItem={(item) =>
              updateMountainLogistics((list) => [
                {
                  ...item,
                  id: `custom-${Date.now()}`,
                  packed: false,
                },
                ...list,
              ])
            }
            onDeleteItem={(id) =>
              updateMountainLogistics((list) => list.filter((it) => it.id !== id))
            }
            onResetPreset={() =>
              updateMountainLogistics(() =>
                buildDefaultLogistics(selectedMountain, hikersCount, durationDays)
              )
            }
          />
        )}
        {activeTab === 'riwayat' && (
          <HikingHistoryView
            mountains={INDONESIAN_MOUNTAINS}
            sessions={savedSessions}
            onAddSession={(session) => setSavedSessions((prev) => [session, ...prev])}
            onDeleteSession={(id) =>
              setSavedSessions((prev) => prev.filter((s) => s.id !== id))
            }
            onInspectTrackOnMap={handleInspectTrackOnMap}
            onGoToMapTab={() => {
              setActiveTab('peta');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}
      </main>

      {/* Quiet Footer (Desktop) */}
      <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800/80 py-5 px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <span>NusaPuncak · Panduan &amp; Navigasi Pendakian Gunung Indonesia</span>
          <span>
            Patuhi aturan Taman Nasional &amp; bawa turun kembali seluruh sampah pendakian.
          </span>
        </div>
      </footer>

      {/* Compact Mobile Bottom Navigation Bar (56px + 52px top = 108px <= 15% of 844px) */}
      <nav
        aria-label="Navigasi seluler"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[56px] pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-[#0B0F14]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="text-[10px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Full-Readability Mode Fokus Mendaki Cockpit */}
      <ActiveClimbCockpitModal
        isOpen={focusCockpitOpen}
        onClose={() => setFocusCockpitOpen(false)}
        mountain={selectedMountain}
        weather={activeWeather}
        isTracking={isTracking}
        trackingSource={trackingSource}
        onChangeTrackingSource={setTrackingSource}
        hikerCoords={hikerCoords}
        hikerElevationM={hikerElevationM}
        distanceTrackedKm={distanceTrackedKm}
        elevationGainM={elevationGainM}
        elapsedSeconds={elapsedSeconds}
        recordedPoints={recordedPoints}
        hikerHeadingDeg={activeHikerHeadingDeg}
        selectedPost={selectedPost}
        onSelectPost={setSelectedPost}
        mapEngine={mapEngine}
        onChangeMapEngine={setMapEngine}
        isOfflineMode={isOfflineMode}
        onToggleOfflineMode={() => setIsOfflineMode((v) => !v)}
        canSaveTrack={recordedPoints.length >= 2}
        trailPosition={activeTrailPosition}
        snapshot={activeClimbSnapshot}
        liveHeartRateBpm={liveHeartRateBpm}
        onStartOrResume={handleStartTracking}
        onPause={() => setIsTracking(false)}
        onSaveTrack={handleSaveTrack}
        onOpenMap={() => {
          setActiveTab('peta');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenSos={() => setSosOpen(true)}
      />

      {/* Global Emergency SOS Modal */}
      <SosModal
        isOpen={sosOpen}
        onClose={() => setSosOpen(false)}
        mountain={selectedMountain}
        currentCoords={hikerCoords ?? selectedMountain.posts[0].coordinates}
        currentElevationM={hikerElevationM}
        hikersCount={hikersCount}
      />
    </div>
  );
}
