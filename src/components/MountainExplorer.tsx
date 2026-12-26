import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Download,
  Droplets,
  MapPin,
  Mountain,
  Phone,
  Route,
  Search,
  ShieldAlert,
  Tent,
} from 'lucide-react';
import {
  DifficultyLevel,
  HikingPost,
  IslandRegion,
  MountainInfo,
  OfflinePackRecord,
} from '../types/hiking';
import {
  calculateElevationProfileStats,
  formatDurationCompact,
} from '../utils/hikingMath';
import { getCampAreasForPosts } from '../utils/mapLabels';
import { ElevationProfile } from './ElevationProfile';

interface MountainExplorerProps {
  mountains: MountainInfo[];
  selectedMountain: MountainInfo;
  onSelectMountain: (mountain: MountainInfo) => void;
  onSelectBasecamp: (basecampId: string) => void;
  selectedPost: HikingPost | null;
  onSelectPost: (post: HikingPost) => void;
  onOpenPostOnMap: (mountain: MountainInfo, post: HikingPost) => void;
  offlinePacks: Record<string, OfflinePackRecord>;
  onDownloadOfflinePack: (mountain: MountainInfo) => void;
}

const ISLAND_FILTERS: Array<'Semua' | IslandRegion> = [
  'Semua',
  'Jawa',
  'Sumatera',
  'Bali',
  'Nusa Tenggara',
  'Sulawesi',
];
const DIFFICULTY_FILTERS: Array<'Semua' | DifficultyLevel> = [
  'Semua',
  'Pemula',
  'Menengah',
  'Berat',
];

export const MountainExplorer: React.FC<MountainExplorerProps> = ({
  mountains,
  selectedMountain,
  onSelectMountain,
  onSelectBasecamp,
  selectedPost,
  onSelectPost,
  onOpenPostOnMap,
  offlinePacks,
  onDownloadOfflinePack,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [islandFilter, setIslandFilter] = useState<'Semua' | IslandRegion>('Semua');
  const [difficultyFilter, setDifficultyFilter] = useState<'Semua' | DifficultyLevel>('Semua');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const filteredMountains = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mountains.filter((m) => {
      if (islandFilter !== 'Semua' && m.island !== islandFilter) return false;
      if (
        difficultyFilter !== 'Semua' &&
        !m.basecamps.some((b) => b.difficulty === difficultyFilter) &&
        m.difficulty !== difficultyFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.province.toLowerCase().includes(q) ||
        m.island.toLowerCase().includes(q) ||
        m.mainRoute.toLowerCase().includes(q) ||
        m.basecamps.some(
          (b) =>
            b.name.toLowerCase().includes(q) ||
            b.shortName.toLowerCase().includes(q) ||
            b.regency.toLowerCase().includes(q) ||
            b.posts.some((p) => p.name.toLowerCase().includes(q))
        )
      );
    });
  }, [mountains, searchQuery, islandFilter, difficultyFilter]);

  const elevStats = useMemo(
    () => calculateElevationProfileStats(selectedMountain.posts),
    [selectedMountain]
  );

  const isPackSaved = Boolean(offlinePacks[selectedMountain.id]);
  const activeBasecamp = selectedMountain.activeBasecamp ?? selectedMountain.basecamps[0];
  const campAreas = useMemo(
    () => getCampAreasForPosts(selectedMountain.posts),
    [selectedMountain.posts]
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Selected Mountain Editorial Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Hero Image Panel */}
        <div className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-slate-200/90 dark:border-white/[0.08] bg-slate-900 min-h-[270px] sm:min-h-[350px] shadow-xs">
          {!failedImages[selectedMountain.id] ? (
            <img
              src={selectedMountain.imageUrl}
              alt={`Pemandangan ${selectedMountain.name} di ${selectedMountain.province}`}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedImages((prev) => ({ ...prev, [selectedMountain.id]: true }))
              }
              className="w-full h-full object-cover absolute inset-0"
            />
          ) : (
            <div className="w-full h-full absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-emerald-950 flex items-center justify-center">
              <Mountain className="w-16 h-16 text-emerald-500/50" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#06090D] via-[#06090D]/65 to-[#06090D]/20" />
          <div className="relative z-10 h-full flex flex-col justify-end pt-14 sm:pt-24 p-4 sm:p-6 lg:p-8 text-white">
            <p className="text-xs sm:text-sm text-emerald-300 font-medium drop-shadow-sm">
              {selectedMountain.province} · {selectedMountain.island} · {selectedMountain.nationalPark}
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight mt-1 text-white">
              {selectedMountain.name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-200/95 mt-2 max-w-2xl leading-relaxed">
              {selectedMountain.summary}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-1.5 mt-4 pt-3.5 border-t border-white/15 text-xs sm:text-sm text-slate-200 font-mono tabular-nums">
              <span>{selectedMountain.elevationM.toLocaleString('id-ID')} mdpl</span>
              <span aria-hidden="true" className="text-white/35">·</span>
              <span>{selectedMountain.mainRoute}</span>
              <span aria-hidden="true" className="text-white/35">·</span>
              <span>{selectedMountain.totalDistanceRoundTripKm} km PP</span>
              <span aria-hidden="true" className="text-white/35">·</span>
              <span>{selectedMountain.estimatedDuration}</span>
            </div>
          </div>
        </div>

        {/* Key Expedition Information Card */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-4 sm:p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Informasi Pendakian
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedMountain.peakName} · Tingkat {selectedMountain.difficulty}
                </p>
              </div>
              <span
                className={`text-xs font-semibold shrink-0 whitespace-nowrap ${
                  selectedMountain.status === 'Buka'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : selectedMountain.status === 'Waspada'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-sky-600 dark:text-sky-400'
                }`}
              >
                Status: {selectedMountain.status}
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
              {selectedMountain.statusNote}
            </p>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm border-t border-slate-100 dark:border-slate-800 pt-4">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Elevasi Naik Total</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  +{elevStats.totalAscentM.toLocaleString('id-ID')} m
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Estimasi Naik</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {formatDurationCompact(elevStats.totalEstimatedMinutes)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Suhu Puncak</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {selectedMountain.summitTempRangeC}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Musim Terbaik</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedMountain.bestSeason}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Biaya &amp; SIMAKSI</dt>
                <dd className="text-xs text-slate-800 dark:text-slate-200 mt-0.5 leading-relaxed">
                  <span className="font-semibold">{selectedMountain.simaksiFeeIdr}.</span>{' '}
                  {selectedMountain.simaksiInfo}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Sumber Air ({activeBasecamp?.shortName})
                </dt>
                <dd className="text-xs text-slate-800 dark:text-slate-200 mt-0.5 leading-relaxed">
                  {selectedMountain.waterAvailability}
                </dd>
              </div>
            </dl>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-4 border-t border-slate-100 dark:border-white/[0.07]">
            <button
              type="button"
              onClick={() => onOpenPostOnMap(selectedMountain, selectedMountain.posts[0])}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all duration-150 active:scale-[0.98] shadow-xs shadow-emerald-600/20 whitespace-nowrap cursor-pointer"
            >
              <Compass className="w-4 h-4 shrink-0" />
              Buka Peta &amp; GPS
            </button>
            <button
              type="button"
              onClick={() => onDownloadOfflinePack(selectedMountain)}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all duration-150 active:scale-[0.98] whitespace-nowrap cursor-pointer ${
                isPackSaved
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-white/[0.12] text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
              }`}
            >
              {isPackSaved ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Tersimpan Offline
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 shrink-0" />
                  Unduh Offline ({selectedMountain.offlinePackSizeMb} MB)
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Pilihan Basecamp / Jalur Pendakian */}
      <section
        aria-labelledby="basecamp-selector-heading"
        className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-4 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2
              id="basecamp-selector-heading"
              className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <Route className="w-5 h-5 text-emerald-500 shrink-0" />
              Pilihan Basecamp · {selectedMountain.name}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Pilih basecamp keberangkatan untuk melihat daftar pos, elevasi, rute peta, dan ketersediaan air masing-masing jalur
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            {selectedMountain.basecamps.length} Basecamp Resmi
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {selectedMountain.basecamps.map((bc) => {
            const isActive = activeBasecamp?.id === bc.id;
            const startElev = bc.posts[0]?.elevationM ?? 1500;
            return (
              <button
                key={bc.id}
                type="button"
                onClick={() => onSelectBasecamp(bc.id)}
                aria-pressed={isActive}
                className={`text-left p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 min-h-[44px] ${
                  isActive
                    ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131A] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {bc.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {bc.regency} · Start {startElev.toLocaleString('id-ID')} mdpl
                      </p>
                    </div>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 whitespace-nowrap">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Aktif
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    {bc.highlight}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-slate-200">
                    {bc.totalDistanceRoundTripKm} km PP
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{bc.posts.length} Pos</span>
                  <span aria-hidden="true">·</span>
                  <span>{bc.difficulty}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      bc.hasWaterOnTrail
                        ? 'text-sky-600 dark:text-sky-400 font-sans font-medium'
                        : 'text-amber-600 dark:text-amber-400 font-sans font-medium'
                    }
                  >
                    {bc.hasWaterOnTrail ? 'Ada Sumber Air' : 'Tanpa Sumber Air'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Pos-Pos Pendakian & Profil Elevasi */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4 pb-4 sm:pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100">
              Pos-Pos Pendakian · {activeBasecamp?.shortName ?? selectedMountain.mainRoute}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {selectedMountain.mainRoute} · {selectedMountain.posts.length} titik pos dari{' '}
              {selectedMountain.posts[0].elevationM.toLocaleString('id-ID')} mdpl hingga{' '}
              {selectedMountain.posts[selectedMountain.posts.length - 1].elevationM.toLocaleString('id-ID')} mdpl
            </p>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ketuk pos untuk menyorot elevasi atau buka langsung di peta
          </p>
        </div>

        {/* Informasi Camp Area Resmi Panel */}
        {campAreas.length > 0 && (
          <div
            data-testid="explorer-camp-area-panel"
            className="mt-4 sm:mt-5 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] dark:bg-emerald-950/25 p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Tent className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                Informasi Camp Area Resmi ({campAreas.length} Lokasi)
              </h3>
              <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                Ketuk untuk melihat titik camp di peta track
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {campAreas.map((camp) => {
                const hasWater = camp.facilities.includes('Air');
                return (
                  <div
                    key={camp.id}
                    className="rounded-xl border border-emerald-500/25 bg-white dark:bg-[#0D131A] p-3 flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {camp.name}
                        </p>
                        <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                          {camp.elevationM.toLocaleString('id-ID')} mdpl
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                        {camp.campNote || camp.terrainNote}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {camp.cumulativeKm} km dari BC
                        </span>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span
                          className={
                            hasWater
                              ? 'text-sky-600 dark:text-sky-400 font-semibold inline-flex items-center gap-1'
                              : 'text-amber-600 dark:text-amber-400 font-medium'
                          }
                        >
                          {hasWater ? (
                            <>
                              <Droplets className="w-3 h-3" /> Ada Sumber Air
                            </>
                          ) : (
                            'Tanpa Air — Bawa dari Bawah'
                          )}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenPostOnMap(selectedMountain, camp)}
                        className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <MapPin className="w-3 h-3" />
                        Peta Camp
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Elevation Profile Chart */}
        <div className="mt-4 sm:mt-5">
          <ElevationProfile
            posts={selectedMountain.posts}
            selectedPostId={selectedPost?.id ?? null}
            onSelectPost={onSelectPost}
          />
        </div>

        {/* Structured Posts List (Mobile-First Card Rows -> Desktop Table Rows) */}
        <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800/80">
          {selectedMountain.posts.map((post, idx) => {
            const isSelected = selectedPost?.id === post.id;
            return (
              <div
                key={post.id}
                className={`py-4 px-2.5 sm:px-3 -mx-2.5 sm:-mx-3 rounded-xl transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3.5 md:gap-4 ${
                  isSelected
                    ? 'bg-emerald-500/10'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5 ${
                      post.isSummit
                        ? 'bg-amber-400 text-slate-950'
                        : post.isCampRecommended
                        ? 'bg-emerald-600 text-white'
                        : idx === 0
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {post.isSummit ? '▲' : idx}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => onSelectPost(post)}
                        className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-400 text-left transition-colors"
                      >
                        {post.name}
                      </button>
                      {post.isCampRecommended && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                          <Tent className="w-3 h-3" /> Camp Area Resmi
                        </span>
                      )}
                      {post.facilities.includes('Air') && (
                        <span className="text-[11px] font-medium text-sky-600 dark:text-sky-400 inline-flex items-center gap-0.5">
                          <Droplets className="w-3 h-3" /> Sumber Air
                        </span>
                      )}
                      {post.isSummit && (
                        <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          Titik Puncak
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {post.terrainNote}
                    </p>
                    {post.campNote && (
                      <p className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-800 dark:text-emerald-200 leading-relaxed">
                        <strong className="font-semibold">Info Camp:</strong> {post.campNote}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {post.coordinates.lat.toFixed(4)}, {post.coordinates.lng.toFixed(4)}
                      </span>
                      {post.facilities.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-700 dark:text-slate-300">
                            Fasilitas: {post.facilities.join(', ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Mobile Metrics Bar + Action */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between md:justify-end gap-3 sm:gap-5 pl-0 sm:pl-11 md:pl-0 shrink-0">
                  <div className="grid grid-cols-3 gap-2 sm:gap-4 rounded-xl bg-slate-50 dark:bg-[#0D131A] md:bg-transparent md:dark:bg-transparent p-2.5 sm:p-0 text-center sm:text-right font-mono tabular-nums">
                    <div>
                      <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400">Elevasi</p>
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {post.elevationM.toLocaleString('id-ID')}m
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400">Jarak</p>
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {post.cumulativeKm} km
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400">Segmen</p>
                      <p className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300">
                        {post.estimatedMinutesFromPrev === 0
                          ? 'Mulai'
                          : formatDurationCompact(post.estimatedMinutesFromPrev)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenPostOnMap(selectedMountain, post)}
                    aria-label={`Lihat ${post.name} di peta`}
                    className="w-full sm:w-auto min-h-[42px] md:min-h-[40px] px-3.5 py-2 rounded-xl md:rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                    Lihat di Peta
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Safety Rules & Basecamp SAR Contacts */}
        <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          <div className="lg:col-span-7">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
              Aturan Wajib &amp; Catatan Keselamatan Jalur
            </h3>
            <ul className="mt-3 space-y-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
              {selectedMountain.safetyRules.map((rule, i) => (
                <li key={i} className="leading-relaxed">
                  {rule}
                </li>
              ))}
            </ul>
            {selectedMountain.alternativeRoutes.length > 0 && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Basecamp alternatif lainnya: {selectedMountain.alternativeRoutes.join(' · ')}
              </p>
            )}
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Phone className="w-4 h-4 text-emerald-500 shrink-0" />
              Kontak {activeBasecamp?.shortName ?? 'Basecamp'} &amp; SAR Lokal
            </h3>
            <div className="text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {selectedMountain.basecampContact.name}
                </span>
                <a
                  href={`tel:${selectedMountain.basecampContact.phone}`}
                  className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0 hover:text-emerald-500"
                >
                  {selectedMountain.basecampContact.phone}
                </a>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {selectedMountain.basecampContact.sarOffice}
                </span>
                <a
                  href={`tel:${selectedMountain.basecampContact.sarPhone}`}
                  className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums shrink-0 hover:underline"
                >
                  {selectedMountain.basecampContact.sarPhone}
                </a>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">BASARNAS Nasional</span>
                <a href="tel:115" className="font-mono font-semibold text-red-600 dark:text-red-400">
                  115
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Catalog of Indonesian Mountains (12 Gunung, 5 Wilayah) */}
      <section className="space-y-4 sm:space-y-5">
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100">
                Direktori Gunung Indonesia ({mountains.length} Gunung)
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Cari gunung, provinsi, basecamp, atau nama pos dari Sumatera hingga Sulawesi
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              Menampilkan {filteredMountains.length} dari {mountains.length} gunung
            </span>
          </div>

          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5 sm:gap-3">
            <div className="relative flex-1 lg:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari gunung, basecamp, atau pos…"
                aria-label="Cari gunung Indonesia"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#131A22] border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
              {ISLAND_FILTERS.map((island) => (
                <button
                  key={island}
                  type="button"
                  onClick={() => setIslandFilter(island)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    islandFilter === island
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {island}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#131A22] border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
              {DIFFICULTY_FILTERS.map((diff) => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setDifficultyFilter(diff)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    difficultyFilter === diff
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {diff}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredMountains.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-8 sm:p-10 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Tidak ditemukan gunung atau basecamp yang cocok dengan filter saat ini.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setIslandFilter('Semua');
                setDifficultyFilter('Semua');
              }}
              className="mt-3 min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 transition-colors"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {filteredMountains.map((m) => {
              const active = m.id === selectedMountain.id;
              const saved = Boolean(offlinePacks[m.id]);
              return (
                <article
                  key={m.id}
                  className={`group rounded-2xl overflow-hidden border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md bg-white dark:bg-[#111821] flex flex-col ${
                    active
                      ? 'border-emerald-500 ring-1 ring-emerald-500/35'
                      : 'border-slate-200/90 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16]'
                  }`}
                >
                  <div className="relative aspect-[16/9] bg-slate-900 overflow-hidden">
                    {!failedImages[m.id] ? (
                      <img
                        src={m.imageUrl}
                        alt={m.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [m.id]: true }))
                        }
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-800 to-emerald-950 flex items-center justify-center">
                        <Mountain className="w-10 h-10 text-emerald-500/50" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2 text-white">
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-200 truncate">
                          {m.province} · {m.island}
                        </p>
                        <h3 className="text-lg font-bold leading-tight truncate">{m.name}</h3>
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums shrink-0">
                        {m.elevationM.toLocaleString('id-ID')} mdpl
                      </span>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {m.basecamps.length} Basecamp
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{m.difficulty}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            m.status === 'Buka'
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : m.status === 'Waspada'
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : 'text-sky-600 dark:text-sky-400 font-medium'
                          }
                        >
                          {m.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                        Basecamp: {m.basecamps.map((b) => b.shortName).join(', ')}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                        {m.summary}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <Droplets className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        {saved ? 'Peta Offline Siap' : `${m.estimatedDuration}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectMountain(m);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-xl sm:rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-900 dark:bg-slate-800 text-white hover:bg-emerald-600'
                        }`}
                      >
                        {active ? 'Sedang Dipilih' : 'Pilih Gunung & Basecamp'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
