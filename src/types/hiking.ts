export type IslandRegion = 'Jawa' | 'Sumatera' | 'Bali' | 'Nusa Tenggara' | 'Sulawesi';
export type DifficultyLevel = 'Pemula' | 'Menengah' | 'Berat';
export type TrailStatus = 'Buka' | 'Kuota Terbatas' | 'Waspada';

export type PostFacility = 'Air' | 'Camp' | 'Shelter' | 'Sinyal' | 'Warung' | 'Pos SAR';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface HikingPost {
  id: string;
  order: number;
  name: string;
  elevationM: number;
  distanceFromPrevKm: number;
  cumulativeKm: number;
  estimatedMinutesFromPrev: number;
  coordinates: Coordinates;
  facilities: PostFacility[];
  terrainNote: string;
  isCampRecommended?: boolean;
  isSummit?: boolean;
}

export interface BasecampContact {
  name: string;
  phone: string;
  sarOffice: string;
  sarPhone: string;
}

export interface BasecampRoute {
  id: string;
  name: string;
  shortName: string;
  routeLabel: string;
  regency: string;
  difficulty: DifficultyLevel;
  status: TrailStatus;
  totalDistanceRoundTripKm: number;
  estimatedDuration: string;
  recommendedDays: number;
  simaksiFeeIdr: string;
  waterAvailability: string;
  hasWaterOnTrail: boolean;
  highlight: string;
  basecampContact: BasecampContact;
  center: Coordinates;
  posts: HikingPost[];
}

export interface MountainInfo {
  id: string;
  name: string;
  peakName: string;
  elevationM: number;
  province: string;
  regency: string;
  island: IslandRegion;
  nationalPark: string;
  mainRoute: string;
  alternativeRoutes: string[];
  difficulty: DifficultyLevel;
  status: TrailStatus;
  statusNote: string;
  totalDistanceRoundTripKm: number;
  estimatedDuration: string;
  recommendedDays: number;
  bestSeason: string;
  simaksiFeeIdr: string;
  simaksiInfo: string;
  waterAvailability: string;
  hasWaterOnTrail?: boolean;
  summitTempRangeC: string;
  summary: string;
  safetyRules: string[];
  basecampContact: BasecampContact;
  imageUrl: string;
  offlinePackSizeMb: number;
  center: Coordinates;
  posts: HikingPost[];
  basecamps: BasecampRoute[];
  activeBasecamp?: BasecampRoute;
}

export type LogisticsCategory = 'Pribadi & Pakaian' | 'Shelter & Masak' | 'Konsumsi & Air' | 'Navigasi & P3K';

export interface LogisticsItem {
  id: string;
  name: string;
  category: LogisticsCategory;
  quantity: number;
  unit: string;
  weightGrams: number;
  packed: boolean;
  essential: boolean;
  scope: 'Pribadi' | 'Kelompok';
}

export interface WeatherHourForecast {
  timeLabel: string;
  tempC: number;
  feelsLikeC: number;
  windKmh: number;
  precipChance: number;
  humidity: number;
  conditionCode: 'clear' | 'partly-cloudy' | 'cloudy' | 'fog' | 'rain' | 'storm';
  conditionText: string;
}

export interface MountainWeatherData {
  mountainId: string;
  source: 'google-weather' | 'open-meteo' | 'offline-cache';
  sourceLabel: string;
  fetchedAt: string;
  basecampTempC: number;
  summitTempC: number;
  summitFeelsLikeC: number;
  windSpeedKmh: number;
  windGustKmh: number;
  windDirection: string;
  humidityPercent: number;
  precipChancePercent: number;
  visibilityKm: number;
  pressureHpa: number;
  uvIndex: number;
  cloudCoverPercent: number;
  conditionCode: 'clear' | 'partly-cloudy' | 'cloudy' | 'fog' | 'rain' | 'storm';
  conditionText: string;
  hypothermiaRisk: 'Rendah' | 'Sedang' | 'Tinggi' | 'Ekstrem';
  summitWindowNote: string;
  severeAlert: string | null;
  hourly: WeatherHourForecast[];
}

export interface TrackPoint {
  lat: number;
  lng: number;
  elevationM: number;
  timestamp: number;
}

export type TrackSourceType = 'live-gps' | 'garmin-gpx' | 'manual';

export interface SavedTrackSession {
  id: string;
  mountainId: string;
  mountainName: string;
  routeName: string;
  startedAt: string;
  durationSec: number;
  distanceKm: number;
  elevationGainM: number;
  maxElevationM: number;
  points: TrackPoint[];
  source?: TrackSourceType;
  summitReached?: boolean;
  partySize?: number;
  avgHeartRateBpm?: number;
  notes?: string;
}

export interface OfflinePackRecord {
  mountainId: string;
  downloadedAt: string;
  sizeMb: number;
  postCount: number;
  cachedWeather?: MountainWeatherData;
}

export type EmergencyCondition =
  | 'Hipotermia'
  | 'Cedera / Patah Tulang'
  | 'Tersesat / Keluar Jalur'
  | 'Kehabisan Air & Logistik'
  | 'Cuaca Ekstrem / Badai';

export type AppTab = 'gunung' | 'peta' | 'cuaca' | 'logistik' | 'riwayat';
