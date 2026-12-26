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
  campNote?: string;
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
  windDirectionDeg?: number;
  precipChance: number;
  precipMm?: number;
  humidity: number;
  cloudCoverPercent?: number;
  cloudCoverLowPercent?: number;
  cloudCoverMidPercent?: number;
  cloudCoverHighPercent?: number;
  conditionCode: 'clear' | 'partly-cloudy' | 'cloudy' | 'fog' | 'rain' | 'storm';
  conditionText: string;
}

export interface WeatherCloudLayers {
  lowPercent: number;
  midPercent: number;
  highPercent: number;
  cloudBaseEstM: number;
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
  windDirectionDeg?: number;
  cloudDriftDirection?: string;
  cloudDriftDirectionDeg?: number;
  cloudSpeedKmh?: number;
  cloudLayers?: WeatherCloudLayers;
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

export interface WeatherMapHourFrame {
  timeLabel: string;
  cloudCover: number;
  cloudLow: number;
  cloudMid: number;
  cloudHigh: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
  cloudDriftDeg: number;
  cloudSpeedKmh: number;
  precipChance: number;
  precipMm: number;
  tempC: number;
  weatherCode?: number;
  cape?: number;
}

export interface WeatherRadarFrame {
  time: number; // Unix seconds
  path: string;
  kind: 'past' | 'nowcast';
}

export interface WeatherRadarManifest {
  host: string;
  generated: number;
  frames: WeatherRadarFrame[];
}

export interface WeatherMapGridNode {
  row: number; // 0 = Utara, 1 = Tengah, 2 = Selatan
  col: number; // 0 = Barat, 1 = Tengah, 2 = Timur
  sectorLabel: string;
  lat: number;
  lng: number;
  hourly: WeatherMapHourFrame[];
}

export interface WeatherMapGridData {
  mountainId: string;
  source: 'open-meteo-grid' | 'offline-model';
  sourceLabel: string;
  fetchedAt: string;
  centerLat: number;
  centerLng: number;
  spanDeg: number;
  timeLabels: string[];
  nodes: WeatherMapGridNode[]; // 9 nodes (3x3) in row-major order
}

export type TrailGeometrySource = 'osm-foot' | 'custom-gpx' | 'direct-guide';

export type MapEngineType = 'osm-terrain' | 'esri-satellite' | 'offline-topo';
export type ClimbDirection = 'naik' | 'turun';

export interface GpxWaypoint {
  name: string;
  lat: number;
  lng: number;
  elevationM: number;
}

export interface ResolvedTrailRoute {
  routeKey: string;
  source: TrailGeometrySource;
  sourceLabel: string;
  distanceKm: number;
  trailNames: string[];
  coordinates: Coordinates[];
  waypoints?: GpxWaypoint[];
  fetchedAt: string;
}

export interface GeoJsonContourProperties {
  kind: 'contour';
  elevationM: number;
  isIndex: boolean;
}

export interface GeoJsonTrailProperties {
  kind: 'trail';
  source: TrailGeometrySource;
  distanceKm: number;
}

export interface GeoJsonPostProperties {
  kind: 'post';
  id: string;
  name: string;
  order: number;
  elevationM: number;
  isSummit?: boolean;
  isCampRecommended?: boolean;
}

export interface GeoJsonContourFeature {
  type: 'Feature';
  geometry: { type: 'LineString'; coordinates: Array<[number, number]> };
  properties: GeoJsonContourProperties;
}

export interface GeoJsonFeature {
  type: 'Feature';
  geometry:
    | { type: 'LineString'; coordinates: Array<[number, number]> }
    | { type: 'Point'; coordinates: [number, number] };
  properties: GeoJsonContourProperties | GeoJsonTrailProperties | GeoJsonPostProperties;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  properties: {
    mountainId: string;
    basecampId: string;
    minElevationM: number;
    maxElevationM: number;
    contourIntervalM: number;
    generatedAt: string;
  };
  features: GeoJsonFeature[];
}

export interface TrackPoint {
  lat: number;
  lng: number;
  elevationM: number;
  timestamp: number;
}

export type TrackSourceType = 'live-gps' | 'garmin-gpx' | 'manual';

export interface PosSegmentReport {
  fromPostId: string;
  fromPostName: string;
  toPostId: string;
  toPostName: string;
  fromElevationM: number;
  toElevationM: number;
  elevationGainM: number;
  elevationLossM: number;
  distanceKm: number;
  cumulativeDistanceKm: number;
  durationSec: number;
  cumulativeDurationSec: number;
  paceMinPerKm: number | null;
  speedKmh: number | null;
  climbRateMPerHour: number | null;
  arrivalTimeIso: string | null;
  isEstimated: boolean;
  reached: boolean;
  isSummit?: boolean;
}

export interface SavedTrackSession {
  id: string;
  mountainId: string;
  basecampId?: string;
  mountainName: string;
  routeName: string;
  startedAt: string;
  durationSec: number;
  distanceKm: number;
  elevationGainM: number;
  maxElevationM: number;
  points: TrackPoint[];
  waypoints?: GpxWaypoint[];
  source?: TrackSourceType;
  summitReached?: boolean;
  partySize?: number;
  avgHeartRateBpm?: number;
  notes?: string;
  posSplits?: PosSegmentReport[];
}

export interface OfflinePackRecord {
  mountainId: string;
  downloadedAt: string;
  sizeMb: number;
  postCount: number;
  cachedWeather?: MountainWeatherData;
  cachedTrails?: Record<string, ResolvedTrailRoute>;
  topoGeoJson?: Record<string, GeoJsonFeatureCollection>;
}

export type EmergencyCondition =
  | 'Hipotermia'
  | 'Cedera / Patah Tulang'
  | 'Tersesat / Keluar Jalur'
  | 'Kehabisan Air & Logistik'
  | 'Cuaca Ekstrem / Badai';

export type MapOrientationMode = 'north-up' | 'heading-up';

export type CompassSource = 'magnetometer' | 'gps-course' | 'simulasi';

export type PersonalWaypointCategory =
  | 'tenda'
  | 'air'
  | 'sinyal'
  | 'persimpangan'
  | 'bahaya';

export interface PersonalWaypoint {
  id: string;
  mountainId: string;
  basecampId: string;
  category: PersonalWaypointCategory;
  label: string;
  note?: string;
  coordinates: Coordinates;
  elevationM: number;
  createdAt: string;
}

export type TrailJunctionRiskLevel = 'tinggi' | 'sedang';

export interface TrailJunctionWarning {
  id: string;
  mountainId: string;
  basecampIds: string[];
  anchorPostId: string;
  name: string;
  riskLevel: TrailJunctionRiskLevel;
  correctDirectionAscent: string;
  correctDirectionDescent: string;
  wrongTurnHazard: string;
  coordinates: Coordinates;
  elevationM: number;
}

export type ActiveCompassTarget =
  | { type: 'trail' }
  | { type: 'trackback' }
  | { type: 'waypoint'; waypointId: string };

export type AppTab = 'gunung' | 'peta' | 'cuaca' | 'logistik' | 'riwayat';

