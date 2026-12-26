import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Backpack,
  CloudSun,
  Compass,
  History,
  Maximize2,
  Moon,
  Mountain,
  ShieldAlert,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { INDONESIAN_MOUNTAINS } from './data/mountains';
import { resolveMountainJunctions } from './data/trailJunctions';
import {
  ActiveCompassTarget,
  AppTab,
  ClimbDirection,
  Coordinates,
  GeoJsonFeatureCollection,
  HikingPost,
  LogisticsItem,
  MapEngineType,
  MapOrientationMode,
  MountainInfo,
  MountainWeatherData,
  OfflinePackRecord,
  PersonalWaypoint,
  ResolvedTrailRoute,
  SavedTrackSession,
  TrackPoint,
  TrailJunctionWarning,
} from './types/hiking';
import {
  alignPostsToTrail,
  buildDefaultLogistics,
  calculateBearingDegrees,
  evaluateTrailPosition,
  haversineDistanceKm,
  interpolateTrailProgress,
  resolveMountainBasecamp,
} from './utils/hikingMath';
import {
  buildTrackBackPath,
  detectNearbyJunction,
  evaluateTrackBackStatus,
  resolveCompassTargetSummary,
} from './utils/antiLostNav';
import { computeActiveClimbSnapshot } from './utils/activeClimb';
import { buildSessionPosReport } from './utils/hikingReport';
import { buildLocalTopoGeoJson } from './utils/offlineGeoJson';
import {
  evaluateOffTrackAlertState,
  triggerOffTrackHapticAndBeep,
} from './utils/offTrackAlert';
import { useLiveCompass } from './hooks/useLiveCompass';
import { fetchMountainWeather } from './services/weatherService';
import {
  buildTrailRouteKey,
  fetchOfficialTrailRoute,
  getCachedTrailRoute,
} from './services/trailRouteService';
import { MountainExplorer } from './components/MountainExplorer';
import { MapTrackingView } from './components/MapTrackingView';
import { WeatherView } from './components/WeatherView';
import { LogisticsView } from './components/LogisticsView';
import { HikingHistoryView } from './components/HikingHistoryView';
import {
  ActiveClimbBar,
  ActiveClimbCockpitModal,
  OffTrackAlarmUiState,
} from './components/ActiveClimbPanel';
import { SosModal } from './components/SosModal';
import { QuickPinModal } from './components/WaypointManagerSheet';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

const STORAGE_KEYS = {
  theme: 'nusapuncak_theme_v1',
  mountainId: 'nusapuncak_mountain_v1',
  basecamps: 'nusapuncak_basecamps_v1',
  offlineMode: 'nusapuncak_offline_mode_v1',
  offlinePacks: 'nusapuncak_offline_packs_v3',
  logistics: 'nusapuncak_logistics_v2',
  savedTracks: 'nusapuncak_tracks_v1',
  activeClimb: 'nusapuncak_active_climb_v1',
  batterySaver: 'mountblanc_battery_saver_v1',
  mapOrientation: 'mountblanc_map_orientation_v1',
  personalWaypoints: 'mountblanc_personal_waypoints_v1',
};

interface PersistedActiveClimb {
  mountainId: string;
  basecampId?: string;
  trackingSource: 'gps' | 'simulasi';
  climbDirection?: ClimbDirection;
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

  // Offline Mode & Offline Packs (100% OpenStreetMap / Esri / Local GeoJSON Topo)
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(() =>
    loadJson<boolean>(STORAGE_KEYS.offlineMode, false)
  );
  const [mapEngine, setMapEngine] = useState<MapEngineType>('osm-terrain');
  const [offlinePacks, setOfflinePacks] = useState<Record<string, OfflinePackRecord>>(() =>
    loadJson<Record<string, OfflinePackRecord>>(STORAGE_KEYS.offlinePacks, {})
  );

  // Weather State
  const [weatherByMountain, setWeatherByMountain] = useState<
    Record<string, MountainWeatherData>
  >({});
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Real OpenStreetMap / Custom GPX Trail Geometry State (keyed by mountainId:basecampId)
  const [trailRoutesByKey, setTrailRoutesByKey] = useState<Record<string, ResolvedTrailRoute>>({});
  const [customGpxRoute, setCustomGpxRoute] = useState<ResolvedTrailRoute | null>(null);
  const [trailLoading, setTrailLoading] = useState(false);

  // Logistics State (per mountain)
  const [hikersCount, setHikersCount] = useState(2);
  const [durationDays, setDurationDays] = useState(3);
  const [logisticsByMountain, setLogisticsByMountain] = useState<
    Record<string, LogisticsItem[]>
  >(() => loadJson<Record<string, LogisticsItem[]>>(STORAGE_KEYS.logistics, {}));

  // Mode Naik / Turun & Mode Hemat Baterai
  const [climbDirection, setClimbDirection] = useState<ClimbDirection>(
    () => initialActiveClimb?.climbDirection ?? 'naik'
  );
  const [batterySaverMode, setBatterySaverMode] = useState<boolean>(() =>
    loadJson<boolean>(STORAGE_KEYS.batterySaver, false)
  );

  // Anti-Lost Navigation State: Orientation, TrackBack, Personal Waypoints & Junctions
  const [mapOrientation, setMapOrientation] = useState<MapOrientationMode>(() => {
    const saved = loadJson<string>(STORAGE_KEYS.mapOrientation, 'north-up');
    return saved === 'heading-up' ? 'heading-up' : 'north-up';
  });
  const [personalWaypoints, setPersonalWaypoints] = useState<PersonalWaypoint[]>(() =>
    loadJson<PersonalWaypoint[]>(STORAGE_KEYS.personalWaypoints, [])
  );
  const [trackBackActive, setTrackBackActive] = useState(false);
  const [trackBackPath, setTrackBackPath] = useState<Coordinates[] | null>(null);
  const [activeCompassTarget, setActiveCompassTarget] = useState<ActiveCompassTarget>({
    type: 'trail',
  });
  const [selectedJunctionId, setSelectedJunctionId] = useState<string | null>(null);
  const [quickPinOpen, setQuickPinOpen] = useState(false);
  const [navToast, setNavToast] = useState<string | null>(null);
  const navToastTimerRef = useRef<number | null>(null);

  const showNavToast = (msg: string) => {
    setNavToast(msg);
    if (navToastTimerRef.current !== null) {
      window.clearTimeout(navToastTimerRef.current);
    }
    navToastTimerRef.current = window.setTimeout(() => {
      setNavToast(null);
      navToastTimerRef.current = null;
    }, 3200);
  };

  // Off-Track Sustained Haptic & Beep Alarm State
  const [offTrackAlarm, setOffTrackAlarm] = useState<OffTrackAlarmUiState>({
    isOffTrack: false,
    elapsedSec: 0,
    alarmActive: false,
    secondsUntilAlarm: 30,
    isMuted: false,
  });
  const offTrackElapsedRef = useRef(0);
  const offTrackLastAlertRef = useRef<number | null>(null);
  const offTrackMutedRef = useRef(false);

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
  const skipNextMountainResetRef = useRef(
    Boolean(initialActiveClimb && initialActiveClimb.recordedPoints.length > 0)
  );

  const selectedMountain = useMemo<MountainInfo>(() => {
    const base =
      INDONESIAN_MOUNTAINS.find((m) => m.id === selectedMountainId) ||
      INDONESIAN_MOUNTAINS[0];
    return resolveMountainBasecamp(base, basecampByMountain[base.id]);
  }, [selectedMountainId, basecampByMountain]);

  const activeBasecampId =
    selectedMountain.activeBasecamp?.id ?? selectedMountain.basecamps[0]?.id ?? 'default';
  const logisticsKey = `${selectedMountain.id}:${activeBasecampId}`;
  const activeTrailKey = buildTrailRouteKey(selectedMountain.id, activeBasecampId);
  const activeTrailRoute =
    trailRoutesByKey[activeTrailKey] ??
    getCachedTrailRoute(activeTrailKey, offlinePacks[selectedMountain.id]) ??
    null;
  const activeRealTrailCoords =
    activeTrailRoute && activeTrailRoute.coordinates.length >= 4
      ? activeTrailRoute.coordinates
      : null;
  const effectiveTrailCoords =
    customGpxRoute && customGpxRoute.coordinates.length >= 4
      ? customGpxRoute.coordinates
      : activeRealTrailCoords;
  const activeStoredGeoJson: GeoJsonFeatureCollection | null =
    offlinePacks[selectedMountain.id]?.topoGeoJson?.[activeTrailKey] ?? null;

  // Switching to Medan (OSM) or Satelit (Esri) exits Offline mode so buttons respond immediately on mobile
  const handleChangeMapEngine = (engine: MapEngineType) => {
    if (engine !== 'offline-topo' && isOfflineMode) {
      setIsOfflineMode(false);
    }
    setMapEngine(engine);
  };

  const handleSelectMountain = (mountainId: string) => {
    setCustomGpxRoute(null);
    setSelectedMountainId(mountainId);
  };

  // Sync HTML .dark class and persist theme
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
  }, [isDark]);

  // Persist Battery Saver, Map Orientation & Offline Personal Waypoints
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.batterySaver, JSON.stringify(batterySaverMode));
  }, [batterySaverMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.mapOrientation, JSON.stringify(mapOrientation));
  }, [mapOrientation]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.personalWaypoints, JSON.stringify(personalWaypoints));
  }, [personalWaypoints]);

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
          climbDirection,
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
    climbDirection,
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
    setSelectedJunctionId(null);
    setDurationDays(selectedMountain.recommendedDays);
    if (skipNextMountainResetRef.current) {
      skipNextMountainResetRef.current = false;
      return;
    }
    setTrackBackActive(false);
    setTrackBackPath(null);
    setActiveCompassTarget({ type: 'trail' });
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

  // Fetch real mapped OpenStreetMap hiking footpath for active mountain + basecamp
  useEffect(() => {
    let cancelled = false;
    const cached = getCachedTrailRoute(activeTrailKey, offlinePacks[selectedMountain.id]);
    if (cached && cached.coordinates.length >= 4) {
      setTrailRoutesByKey((prev) =>
        prev[activeTrailKey] ? prev : { ...prev, [activeTrailKey]: cached }
      );
      setTrailLoading(false);
      return;
    }

    setTrailLoading(true);
    fetchOfficialTrailRoute(selectedMountain, isOfflineMode, offlinePacks[selectedMountain.id])
      .then((resolved) => {
        if (!cancelled) {
          setTrailRoutesByKey((prev) => ({ ...prev, [activeTrailKey]: resolved }));
          setTrailLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setTrailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedMountain.id, activeBasecampId, activeTrailKey, isOfflineMode]);

  // Live Tracking Timer + Simulation / Geolocation Engine (with Mode Hemat Baterai & Mode Turun)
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
    let pollTimeout: number | null = null;
    let cancelled = false;

    const handleGpsPosition = (pos: GeolocationPosition) => {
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
    };

    const handleGpsError = () => {
      setTrackingError(
        'Akses GPS perangkat tidak tersedia atau ditolak. Beralih ke Simulasi Jalur GPS untuk uji pelacakan.'
      );
      setIsTracking(false);
    };

    if (trackingSource === 'simulasi') {
      setTrackingError(null);
      const stepIntervalMs = batterySaverMode ? 3000 : 1200;
      simTimer = window.setInterval(() => {
        setSimProgress((prev) => {
          const next =
            climbDirection === 'turun'
              ? Math.max(0, Number((prev - 0.015).toFixed(4)))
              : Math.min(1, Number((prev + 0.015).toFixed(4)));
          const interp = interpolateTrailProgress(
            selectedMountain.posts,
            next,
            effectiveTrailCoords
          );
          setHikerCoords(interp.coordinates);
          setHikerElevationM((prevElev) => {
            if (interp.elevationM > prevElev) {
              setElevationGainM((g) => g + (interp.elevationM - prevElev));
            }
            return interp.elevationM;
          });
          setDistanceTrackedKm((prevKm) => {
            if (climbDirection === 'turun') {
              return Math.max(prevKm, Number(((1 - next) * (selectedMountain.posts[selectedMountain.posts.length - 1]?.cumulativeKm ?? 5)).toFixed(2)));
            }
            return interp.cumulativeKm;
          });
          setRecordedPoints((pts) => [
            ...pts,
            {
              lat: interp.coordinates.lat,
              lng: interp.coordinates.lng,
              elevationM: interp.elevationM,
              timestamp: Date.now(),
            },
          ]);
          if ((climbDirection === 'naik' && next >= 1) || (climbDirection === 'turun' && next <= 0)) {
            setIsTracking(false);
          }
          return next;
        });
      }, stepIntervalMs);
    } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
      setTrackingError(null);
      if (batterySaverMode) {
        // Mode Hemat Baterai: poll GPS every 20s (30s when screen/tab hidden) instead of continuous watchPosition
        const schedulePoll = () => {
          if (cancelled) return;
          const intervalMs = typeof document !== 'undefined' && document.hidden ? 30_000 : 20_000;
          pollTimeout = window.setTimeout(() => {
            if (cancelled) return;
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                handleGpsPosition(pos);
                schedulePoll();
              },
              () => {
                handleGpsError();
              },
              { enableHighAccuracy: false, maximumAge: 15_000, timeout: 12_000 }
            );
          }, intervalMs);
        };

        navigator.geolocation.getCurrentPosition(
          (pos) => {
            handleGpsPosition(pos);
            schedulePoll();
          },
          () => {
            handleGpsError();
          },
          { enableHighAccuracy: true, maximumAge: 5_000, timeout: 12_000 }
        );

        const handleVisibility = () => {
          if (pollTimeout !== null) {
            window.clearTimeout(pollTimeout);
            pollTimeout = null;
          }
          schedulePoll();
        };
        document.addEventListener('visibilitychange', handleVisibility);

        return () => {
          cancelled = true;
          document.removeEventListener('visibilitychange', handleVisibility);
          window.clearInterval(secTimer);
          if (pollTimeout !== null) window.clearTimeout(pollTimeout);
        };
      } else {
        geoWatchIdRef.current = navigator.geolocation.watchPosition(
          handleGpsPosition,
          handleGpsError,
          { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
        );
      }
    } else {
      setTrackingError('Perangkat ini tidak mendukung Geolocation. Gunakan Simulasi Jalur GPS.');
      setIsTracking(false);
    }

    return () => {
      cancelled = true;
      window.clearInterval(secTimer);
      if (simTimer !== null) window.clearInterval(simTimer);
      if (pollTimeout !== null) window.clearTimeout(pollTimeout);
      if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
    };
  }, [isTracking, trackingSource, selectedMountain, effectiveTrailCoords, batterySaverMode, climbDirection]);

  const handleChangeClimbDirection = (dir: ClimbDirection) => {
    setClimbDirection(dir);
    if (dir === 'turun' && (!hikerCoords || simProgress <= 0.02)) {
      const summitPost = selectedMountain.posts[selectedMountain.posts.length - 1];
      if (summitPost) {
        setSimProgress(1);
        setHikerCoords(summitPost.coordinates);
        setHikerElevationM(summitPost.elevationM);
      }
    } else if (dir === 'naik' && (!hikerCoords || simProgress >= 0.98)) {
      const startPost = selectedMountain.posts[0];
      if (startPost) {
        setSimProgress(0);
        setHikerCoords(startPost.coordinates);
        setHikerElevationM(startPost.elevationM);
      }
    }
  };

  const handleStartTracking = () => {
    setTrackingError(null);
    if (recordedPoints.length === 0 && trackingSource === 'simulasi') {
      const startPost =
        climbDirection === 'turun'
          ? selectedMountain.posts[selectedMountain.posts.length - 1]
          : selectedMountain.posts[0];
      setSimProgress(climbDirection === 'turun' ? 1 : 0);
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
    setSimProgress(climbDirection === 'turun' ? 1 : 0);
    setHikerCoords(null);
    setHikerElevationM(
      climbDirection === 'turun'
        ? selectedMountain.posts[selectedMountain.posts.length - 1]?.elevationM ?? selectedMountain.elevationM
        : selectedMountain.posts[0].elevationM
    );
    setDistanceTrackedKm(0);
    setElevationGainM(0);
    setElapsedSeconds(0);
    setRecordedPoints([]);
    setTrackBackActive(false);
    setTrackBackPath(null);
    setActiveCompassTarget((prev) => (prev.type === 'trackback' ? { type: 'trail' } : prev));
    hrSamplesRef.current = [];
    offTrackElapsedRef.current = 0;
    offTrackLastAlertRef.current = null;
    setOffTrackAlarm((prev) => ({
      ...prev,
      isOffTrack: false,
      elapsedSec: 0,
      alarmActive: false,
      secondsUntilAlarm: 30,
    }));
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
    const baseSession: SavedTrackSession = {
      id: `trk-${Date.now()}`,
      mountainId: selectedMountain.id,
      basecampId: activeBasecampId,
      mountainName: selectedMountain.name,
      routeName: selectedMountain.mainRoute,
      startedAt: recordedPoints[0]?.timestamp
        ? new Date(recordedPoints[0].timestamp).toISOString()
        : new Date().toISOString(),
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
    const report = buildSessionPosReport(baseSession, INDONESIAN_MOUNTAINS);
    const session: SavedTrackSession = {
      ...baseSession,
      posSplits: report.segments,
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
    if (matchingMountain) {
      const switchingMountain = matchingMountain.id !== selectedMountainId;
      const targetBcId =
        session.basecampId &&
        matchingMountain.basecamps.some((b) => b.id === session.basecampId)
          ? session.basecampId
          : undefined;
      const switchingBasecamp = Boolean(targetBcId && targetBcId !== basecampByMountain[matchingMountain.id]);

      if (switchingMountain || switchingBasecamp) {
        skipNextMountainResetRef.current = true;
      }
      if (switchingMountain) {
        setSelectedMountainId(matchingMountain.id);
      }
      if (targetBcId) {
        setBasecampByMountain((prev) => ({
          ...prev,
          [matchingMountain.id]: targetBcId,
        }));
      }
    }

    if (session.points.length >= 2) {
      const lastPt = session.points[session.points.length - 1];
      setRecordedPoints(session.points);
      setHikerCoords({ lat: lastPt.lat, lng: lastPt.lng });
      setHikerElevationM(lastPt.elevationM || session.maxElevationM);
      setDistanceTrackedKm(session.distanceKm);
      setElevationGainM(session.elevationGainM);
      setElapsedSeconds(session.durationSec);

      // Install the exact uploaded/recorded GPX track directly onto the map (online + offline)
      const gpxTrail: ResolvedTrailRoute = {
        routeKey: `custom-gpx:${session.id}`,
        source: 'custom-gpx',
        sourceLabel: session.routeName || `Jalur GPX ${session.mountainName}`,
        distanceKm: session.distanceKm,
        trailNames: [session.mountainName],
        coordinates: session.points.map((p) => ({ lat: p.lat, lng: p.lng })),
        waypoints: session.waypoints,
        fetchedAt: session.startedAt,
      };
      setCustomGpxRoute(gpxTrail);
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
    const mountainTrails: Record<string, ResolvedTrailRoute> = {};
    const topoGeoJsonMap: Record<string, GeoJsonFeatureCollection> = {
      ...(offlinePacks[mountain.id]?.topoGeoJson ?? {}),
    };

    for (const bc of mountain.basecamps) {
      const k = buildTrailRouteKey(mountain.id, bc.id);
      const existing = trailRoutesByKey[k] ?? getCachedTrailRoute(k);
      if (existing && existing.coordinates.length >= 4) {
        mountainTrails[k] = existing;
      }
      const resolvedBcMountain = resolveMountainBasecamp(mountain, bc.id);
      const rawTrailCoords =
        existing && existing.coordinates.length >= 4 ? existing.coordinates : null;
      const syncedPosts = alignPostsToTrail(resolvedBcMountain.posts, rawTrailCoords);
      const trailCoords = rawTrailCoords ?? syncedPosts.map((p) => p.coordinates);
      topoGeoJsonMap[k] = buildLocalTopoGeoJson({
        mountain: resolvedBcMountain,
        basecampId: bc.id,
        alignedPosts: syncedPosts,
        trailCoords,
        trailSource: existing?.source ?? 'direct-guide',
        trailDistanceKm: existing?.distanceKm ?? bc.totalDistanceRoundTripKm / 2,
      });
    }

    setOfflinePacks((prev) => ({
      ...prev,
      [mountain.id]: {
        mountainId: mountain.id,
        downloadedAt: new Date().toISOString(),
        sizeMb: mountain.offlinePackSizeMb,
        postCount: mountain.posts.length,
        cachedWeather: weatherByMountain[mountain.id],
        cachedTrails:
          Object.keys(mountainTrails).length > 0 ? mountainTrails : prev[mountain.id]?.cachedTrails,
        topoGeoJson: topoGeoJsonMap,
      },
    }));

    // Also prefetch active basecamp's real OSM trail and regenerate its local GeoJSON contours
    const currentBcId = mountain.activeBasecamp?.id ?? mountain.basecamps[0]?.id ?? 'default';
    const currentKey = buildTrailRouteKey(mountain.id, currentBcId);
    if (!mountainTrails[currentKey] && !isOfflineMode) {
      fetchOfficialTrailRoute(mountain, false).then((resolved) => {
        if (resolved.coordinates.length >= 4) {
          setTrailRoutesByKey((prev) => ({ ...prev, [currentKey]: resolved }));
          const freshGeoJson = buildLocalTopoGeoJson({
            mountain,
            basecampId: currentBcId,
            alignedPosts: alignPostsToTrail(mountain.posts, resolved.coordinates),
            trailCoords: resolved.coordinates,
            trailSource: resolved.source,
            trailDistanceKm: resolved.distanceKm,
          });
          setOfflinePacks((prev) => {
            const pack = prev[mountain.id];
            if (!pack) return prev;
            return {
              ...prev,
              [mountain.id]: {
                ...pack,
                cachedTrails: { ...(pack.cachedTrails ?? {}), [currentKey]: resolved },
                topoGeoJson: { ...(pack.topoGeoJson ?? {}), [currentKey]: freshGeoJson },
              },
            };
          });
        }
      });
    }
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
    setCustomGpxRoute(null);
    setBasecampByMountain((prev) => ({
      ...prev,
      [selectedMountain.id]: basecampId,
    }));
  };

  const handleOpenPostOnMap = (mountain: MountainInfo, post: HikingPost) => {
    setCustomGpxRoute(null);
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

  // Evaluate trail position with 60m safety deviation threshold + active climbDirection (Naik/Turun)
  const activeTrailPosition = useMemo(() => {
    const refCoord = hikerCoords ?? selectedMountain.posts[0].coordinates;
    return evaluateTrailPosition(
      refCoord,
      selectedMountain.posts,
      0.06,
      effectiveTrailCoords,
      climbDirection
    );
  }, [hikerCoords, selectedMountain.posts, effectiveTrailCoords, climbDirection]);

  // Sustained Off-Track Haptic Vibration & Audible Beep Alert (deviation > 60m for >= 30s)
  useEffect(() => {
    if (!hikerCoords) {
      offTrackElapsedRef.current = 0;
      offTrackLastAlertRef.current = null;
      setOffTrackAlarm((prev) =>
        prev.isOffTrack || prev.alarmActive || prev.elapsedSec > 0
          ? { ...prev, isOffTrack: false, elapsedSec: 0, alarmActive: false, secondsUntilAlarm: 30 }
          : prev
      );
      return;
    }

    const tick = () => {
      const next = evaluateOffTrackAlertState({
        deviationMeters: activeTrailPosition.deviationMeters,
        thresholdMeters: 60,
        triggerAfterSec: 30,
        repeatIntervalSec: 15,
        elapsedOffTrackSec: offTrackElapsedRef.current,
        lastAlertAtSec: offTrackLastAlertRef.current,
        deltaSec: 1,
        isMuted: offTrackMutedRef.current,
      });

      offTrackElapsedRef.current = next.nextElapsedOffTrackSec;
      offTrackLastAlertRef.current = next.nextLastAlertAtSec;

      if (next.shouldTriggerAlarm) {
        triggerOffTrackHapticAndBeep();
      }

      setOffTrackAlarm({
        isOffTrack: next.isOffTrack,
        elapsedSec: next.nextElapsedOffTrackSec,
        alarmActive: next.alarmActive,
        secondsUntilAlarm: next.secondsUntilAlarm,
        isMuted: offTrackMutedRef.current,
      });
    };

    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [hikerCoords, activeTrailPosition.deviationMeters]);

  const handleToggleMuteOffTrackAlarm = () => {
    const nextMuted = !offTrackMutedRef.current;
    offTrackMutedRef.current = nextMuted;
    setOffTrackAlarm((prev) => ({ ...prev, isMuted: nextMuted }));
  };

  const handleTestOffTrackAlarm = () => {
    triggerOffTrackHapticAndBeep();
  };

  const activeClimbSnapshot = useMemo(
    () =>
      computeActiveClimbSnapshot({
        mountain: selectedMountain,
        hikerCoords,
        hikerElevationM,
        distanceTrackedKm,
        elapsedSeconds,
        trailPosition: activeTrailPosition,
        direction: climbDirection,
      }),
    [
      selectedMountain,
      hikerCoords,
      hikerElevationM,
      distanceTrackedKm,
      elapsedSeconds,
      activeTrailPosition,
      climbDirection,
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

  // Live Compass Hook (Hardware magnetometer with GPS bearing fallback + manual calibration)
  const liveCompass = useLiveCompass(activeHikerHeadingDeg, true, batterySaverMode);

  // Align posts to active trail so curated trail junctions sit exactly on verified trail geometry
  const alignedPostsForActiveMountain = useMemo(
    () => alignPostsToTrail(selectedMountain.posts, effectiveTrailCoords),
    [selectedMountain.posts, effectiveTrailCoords]
  );

  const activeJunctionWarnings = useMemo(
    () => resolveMountainJunctions(selectedMountain, alignedPostsForActiveMountain),
    [selectedMountain, alignedPostsForActiveMountain]
  );

  const activeMountainWaypoints = useMemo(
    () => personalWaypoints.filter((wp) => wp.mountainId === selectedMountain.id),
    [personalWaypoints, selectedMountain.id]
  );

  const nearbyJunctionAlert = useMemo(
    () => detectNearbyJunction(hikerCoords, activeJunctionWarnings, 120),
    [hikerCoords, activeJunctionWarnings]
  );

  const trackBackStatus = useMemo(
    () =>
      trackBackActive && trackBackPath && trackBackPath.length >= 2
        ? evaluateTrackBackStatus(
            hikerCoords ?? selectedMountain.posts[0].coordinates,
            trackBackPath
          )
        : null,
    [trackBackActive, trackBackPath, hikerCoords, selectedMountain.posts]
  );

  const compassTargetSummary = useMemo(
    () =>
      resolveCompassTargetSummary({
        activeTarget: activeCompassTarget,
        hikerCoords,
        referenceCoords: selectedMountain.posts[0].coordinates,
        trailPosition: activeTrailPosition,
        trackBackStatus,
        personalWaypoints: activeMountainWaypoints,
        climbDirection,
      }),
    [
      activeCompassTarget,
      hikerCoords,
      selectedMountain.posts,
      activeTrailPosition,
      trackBackStatus,
      activeMountainWaypoints,
      climbDirection,
    ]
  );

  const handleToggleMapOrientation = () => {
    const next: MapOrientationMode =
      mapOrientation === 'north-up' ? 'heading-up' : 'north-up';
    if (next === 'heading-up') {
      void liveCompass.requestCompassPermission();
    }
    setMapOrientation(next);
    showNavToast(
      next === 'heading-up'
        ? 'Orientasi peta: Ikuti Arah Hadap (Heading-Up)'
        : 'Orientasi peta: Utara di Atas (North-Up)'
    );
  };

  const handleToggleTrackBack = () => {
    if (trackBackActive) {
      setTrackBackActive(false);
      setTrackBackPath(null);
      setActiveCompassTarget((prev) => (prev.type === 'trackback' ? { type: 'trail' } : prev));
      showNavToast('TrackBack dinonaktifkan — kembali ke panduan jalur resmi.');
      return;
    }
    if (recordedPoints.length < 2) {
      showNavToast('Mulai pelacakan GPS terlebih dahulu untuk mengaktifkan TrackBack.');
      return;
    }
    const reversed = buildTrackBackPath(recordedPoints);
    if (reversed.length < 2) {
      showNavToast('Jejak GPS belum cukup panjang untuk TrackBack.');
      return;
    }
    setTrackBackPath(reversed);
    setTrackBackActive(true);
    setActiveCompassTarget({ type: 'trackback' });
    showNavToast('TrackBack aktif — ikuti garis oranye & panah kompas kembali ke awal jejak.');
  };

  const handleSavePersonalWaypoint = (wp: PersonalWaypoint) => {
    setPersonalWaypoints((prev) => [wp, ...prev]);
    showNavToast(`Pin "${wp.label}" tersimpan offline di peta.`);
  };

  const handleDeletePersonalWaypoint = (id: string) => {
    setPersonalWaypoints((prev) => prev.filter((wp) => wp.id !== id));
    setActiveCompassTarget((prev) =>
      prev.type === 'waypoint' && prev.waypointId === id ? { type: 'trail' } : prev
    );
    showNavToast('Pin pribadi dihapus.');
  };

  const handleTargetWaypoint = (wp: PersonalWaypoint) => {
    setActiveCompassTarget({ type: 'waypoint', waypointId: wp.id });
    showNavToast(`Kompas diarahkan ke pin "${wp.label}".`);
  };

  const handleSelectJunction = (junction: TrailJunctionWarning | null) => {
    setSelectedJunctionId(junction ? junction.id : null);
  };

  return (
    <div className="min-h-screen pt-[calc(52px+env(safe-area-inset-top))] md:pt-16 bg-[#F6F8FA] text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract — Fixed so MountBlanc, Quick Mode Icons & SOS Darurat stay permanently pinned */}
      <header
        data-testid="app-header"
        className="fixed top-0 left-0 right-0 z-40 h-[calc(52px+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] md:h-16 md:pt-0 bg-white/92 dark:bg-[#0B0F14]/92 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08] transform-gpu"
      >
        <div className="max-w-7xl mx-auto h-full px-3.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 md:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            data-testid="brand-wordmark"
            onClick={() => setActiveTab('gunung')}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer transition-opacity hover:opacity-85 active:scale-[0.98]"
          >
            MountBlanc
          </button>

          {/* Zone 2: Clean Single-Line Nav Links (Desktop) */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-1 lg:gap-2 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative px-3.5 py-2 rounded-xl whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                    active
                      ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Quick Icon Controls (Online/Offline & Theme) + Primary Action (SOS Darurat) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              data-testid="header-offline-toggle"
              aria-pressed={isOfflineMode}
              aria-label={
                isOfflineMode
                  ? 'Mode Offline aktif — ketuk untuk kembali Online'
                  : 'Mode Online aktif — ketuk untuk pindah ke Mode Offline'
              }
              title={isOfflineMode ? 'Mode Offline (ketuk untuk Online)' : 'Mode Online (ketuk untuk Offline)'}
              onClick={() => setIsOfflineMode((v) => !v)}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center shrink-0 transition-all duration-150 active:scale-95 touch-manipulation cursor-pointer ${
                isOfflineMode
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20'
                  : 'border-slate-200/90 dark:border-white/[0.1] bg-slate-50/90 dark:bg-[#151D27] text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-[#1C2633]'
              }`}
            >
              {isOfflineMode ? (
                <WifiOff className="w-4 h-4" />
              ) : (
                <Wifi className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              data-testid="header-theme-toggle"
              aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
              title={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
              onClick={() => setIsDark((d) => !d)}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200/90 dark:border-white/[0.1] bg-slate-50/90 dark:bg-[#151D27] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C2633] flex items-center justify-center shrink-0 transition-all duration-150 active:scale-95 touch-manipulation cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            <button
              type="button"
              data-testid="header-sos-btn"
              onClick={() => setSosOpen(true)}
              className="min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.97] shadow-xs shadow-red-600/20 touch-manipulation cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>SOS Darurat</span>
            </button>
          </div>
        </div>
      </header>

      {/* Compact Single-Row Workspace Context Bar (Mountain + Basecamp + Quick Mode Fokus) */}
      <div className="border-b border-slate-200/80 dark:border-white/[0.07] bg-white/95 dark:bg-[#0F151D]">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-2 flex items-center justify-between gap-2 sm:gap-3">
          {/* Mountain & Basecamp Selectors — 1 compact row on mobile & desktop */}
          <div className="grid grid-cols-2 lg:flex lg:items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="active-mountain-select"
                className="sr-only lg:not-sr-only text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
              >
                Gunung
              </label>
              <select
                id="active-mountain-select"
                aria-label="Pilih Gunung"
                value={selectedMountain.id}
                onChange={(e) => handleSelectMountain(e.target.value)}
                className="w-full lg:w-auto min-w-0 min-h-[38px] lg:min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl lg:rounded-lg border border-slate-200/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#161F2A] text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-colors truncate cursor-pointer"
              >
                {INDONESIAN_MOUNTAINS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.elevationM.toLocaleString('id-ID')}m)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="active-basecamp-select"
                className="sr-only lg:not-sr-only text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
              >
                Basecamp
              </label>
              <select
                id="active-basecamp-select"
                aria-label="Pilih Basecamp"
                value={activeBasecampId}
                onChange={(e) => handleSelectBasecamp(e.target.value)}
                className="w-full lg:w-auto min-w-0 min-h-[38px] lg:min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl lg:rounded-lg border border-emerald-500/35 bg-emerald-500/[0.06] dark:bg-[#161F2A] text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-colors truncate cursor-pointer"
              >
                {selectedMountain.basecamps.map((bc) => (
                  <option key={bc.id} value={bc.id}>
                    {bc.shortName} · {bc.totalDistanceRoundTripKm} km ({bc.posts.length} pos)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!(isTracking || hasSessionProgress) && (
              <button
                type="button"
                data-testid="open-focus-mode-btn"
                onClick={() => setFocusCockpitOpen(true)}
                title="Buka Mode Fokus Mendaki"
                className="min-h-[38px] lg:min-h-[36px] px-2.5 sm:px-3 rounded-xl lg:rounded-lg border border-slate-200/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#161F2A] hover:bg-emerald-500/10 hover:border-emerald-500/40 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.97] cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="hidden sm:inline">Mode Fokus</span>
                <span className="sm:hidden">Fokus</span>
              </button>
            )}
            <PWAInstallButton />
          </div>
        </div>
      </div>

      {/* Glanceable Active Climb Status Bar — shown automatically when a climb is active or paused */}
      {(isTracking || hasSessionProgress) && (
        <ActiveClimbBar
          mountain={selectedMountain}
          isTracking={isTracking}
          hasSessionProgress={hasSessionProgress}
          hikerElevationM={hikerElevationM}
          elapsedSeconds={elapsedSeconds}
          trailPosition={activeTrailPosition}
          snapshot={activeClimbSnapshot}
          climbDirection={climbDirection}
          onChangeClimbDirection={handleChangeClimbDirection}
          batterySaverMode={batterySaverMode}
          offTrackAlarm={offTrackAlarm}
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
      )}

      {/* Main Content Area with smooth compositor-only tab transitions */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-7 pb-24 md:pb-12">
        <div key={activeTab} className="mb-tab-enter">
        {activeTab === 'gunung' && (
          <MountainExplorer
            mountains={INDONESIAN_MOUNTAINS}
            selectedMountain={selectedMountain}
            onSelectMountain={(m) => handleSelectMountain(m.id)}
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
            onSelectMountain={(m) => handleSelectMountain(m.id)}
            onSelectBasecamp={handleSelectBasecamp}
            selectedPost={selectedPost}
            onSelectPost={setSelectedPost}
            mapEngine={mapEngine}
            onChangeMapEngine={handleChangeMapEngine}
            isOfflineMode={isOfflineMode}
            onToggleOfflineMode={() => setIsOfflineMode((v) => !v)}
            offlinePacks={offlinePacks}
            onDownloadOfflinePack={handleDownloadOfflinePack}
            onDeleteOfflinePack={handleDeleteOfflinePack}
            isDark={isDark}
            isTracking={isTracking}
            trackingSource={trackingSource}
            onChangeTrackingSource={setTrackingSource}
            climbDirection={climbDirection}
            onChangeClimbDirection={handleChangeClimbDirection}
            batterySaverMode={batterySaverMode}
            offTrackAlarm={offTrackAlarm}
            onToggleMuteOffTrackAlarm={handleToggleMuteOffTrackAlarm}
            onTestOffTrackAlarm={handleTestOffTrackAlarm}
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
            trailRoute={activeTrailRoute}
            customGpxRoute={customGpxRoute}
            onClearCustomGpx={() => setCustomGpxRoute(null)}
            storedGeoJson={activeStoredGeoJson}
            trailLoading={trailLoading}
            mapOrientation={mapOrientation}
            onToggleMapOrientation={handleToggleMapOrientation}
            compassHeadingDeg={liveCompass.headingDeg}
            compassSource={liveCompass.source}
            compassPermissionState={liveCompass.permissionState}
            onRequestCompassPermission={() => void liveCompass.requestCompassPermission()}
            manualHeadingDeg={liveCompass.manualHeadingDeg}
            onChangeManualHeading={liveCompass.setManualHeadingDeg}
            compassTargetSummary={compassTargetSummary}
            activeCompassTarget={activeCompassTarget}
            onResetTargetToTrail={() => setActiveCompassTarget({ type: 'trail' })}
            trackBackActive={trackBackActive}
            trackBackPath={trackBackPath}
            canActivateTrackBack={recordedPoints.length >= 2}
            onToggleTrackBack={handleToggleTrackBack}
            junctionWarnings={activeJunctionWarnings}
            nearbyJunctionAlert={nearbyJunctionAlert}
            selectedJunctionId={selectedJunctionId}
            onSelectJunction={handleSelectJunction}
            personalWaypoints={activeMountainWaypoints}
            onTargetWaypoint={handleTargetWaypoint}
            onDeleteWaypoint={handleDeletePersonalWaypoint}
            onOpenAddWaypoint={() => setQuickPinOpen(true)}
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
        </div>
      </main>

      {/* Quiet Footer (Desktop) */}
      <footer className="hidden md:block border-t border-slate-200/80 dark:border-white/[0.07] py-5 px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <span>MountBlanc · Panduan &amp; Navigasi Pendakian Gunung Indonesia</span>
          <span>
            Patuhi aturan Taman Nasional &amp; bawa turun kembali seluruh sampah pendakian.
          </span>
        </div>
      </footer>

      {/* Modern Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi seluler"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[60px] h-[calc(60px+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] bg-white/92 dark:bg-[#0B0F14]/92 backdrop-blur-xl border-t border-slate-200/80 dark:border-white/[0.08] grid grid-cols-5 transform-gpu"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-95 cursor-pointer ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-emerald-500"
                />
              )}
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
        climbDirection={climbDirection}
        onChangeClimbDirection={handleChangeClimbDirection}
        batterySaverMode={batterySaverMode}
        onToggleBatterySaver={() => setBatterySaverMode((v) => !v)}
        offTrackAlarm={offTrackAlarm}
        onToggleMuteOffTrackAlarm={handleToggleMuteOffTrackAlarm}
        onTestOffTrackAlarm={handleTestOffTrackAlarm}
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
        onChangeMapEngine={handleChangeMapEngine}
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
        trailRoute={activeTrailRoute}
        customGpxRoute={customGpxRoute}
        storedGeoJson={activeStoredGeoJson}
        trailLoading={trailLoading}
        mapOrientation={mapOrientation}
        onToggleMapOrientation={handleToggleMapOrientation}
        compassHeadingDeg={liveCompass.headingDeg}
        compassSource={liveCompass.source}
        compassPermissionState={liveCompass.permissionState}
        onRequestCompassPermission={() => void liveCompass.requestCompassPermission()}
        manualHeadingDeg={liveCompass.manualHeadingDeg}
        onChangeManualHeading={liveCompass.setManualHeadingDeg}
        compassTargetSummary={compassTargetSummary}
        activeCompassTarget={activeCompassTarget}
        onResetTargetToTrail={() => setActiveCompassTarget({ type: 'trail' })}
        trackBackActive={trackBackActive}
        trackBackPath={trackBackPath}
        canActivateTrackBack={recordedPoints.length >= 2}
        onToggleTrackBack={handleToggleTrackBack}
        junctionWarnings={activeJunctionWarnings}
        nearbyJunctionAlert={nearbyJunctionAlert}
        selectedJunctionId={selectedJunctionId}
        onSelectJunction={handleSelectJunction}
        personalWaypoints={activeMountainWaypoints}
        onTargetWaypoint={handleTargetWaypoint}
        onDeleteWaypoint={handleDeletePersonalWaypoint}
        onOpenAddWaypoint={() => setQuickPinOpen(true)}
      />

      {/* Global Offline Quick Personal Waypoint Pin Modal */}
      <QuickPinModal
        isOpen={quickPinOpen}
        onClose={() => setQuickPinOpen(false)}
        mountainId={selectedMountain.id}
        mountainName={selectedMountain.name}
        basecampId={activeBasecampId}
        coordinates={hikerCoords ?? selectedMountain.posts[0].coordinates}
        elevationM={hikerElevationM}
        isLiveGps={Boolean(hikerCoords)}
        onSaveWaypoint={handleSavePersonalWaypoint}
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

      {/* Lightweight Navigation Action Feedback Toast */}
      {navToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="nav-feedback-toast"
          className="mb-toast-in fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[65] max-w-[92vw] px-4 py-2.5 rounded-xl bg-slate-900/95 dark:bg-[#141D28]/95 backdrop-blur-md border border-emerald-500/40 text-white text-xs font-medium shadow-xl text-center"
        >
          {navToast}
        </div>
      )}

      {/* PWA Airplane-Mode / Offline Status Indicator */}
      <OfflineIndicator />
    </div>
  );
}
