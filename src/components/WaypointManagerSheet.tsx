import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  Droplets,
  GitFork,
  MapPin,
  Radio,
  Tent,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClimbDirection,
  Coordinates,
  PersonalWaypoint,
  PersonalWaypointCategory,
  TrailJunctionWarning,
} from '../types/hiking';
import {
  createPersonalWaypoint,
  formatDistanceCompact,
  NearbyJunctionAlert,
  WAYPOINT_CATEGORY_META,
} from '../utils/antiLostNav';
import { calculateBearingDegrees, haversineDistanceKm } from '../utils/hikingMath';

const CATEGORY_ORDER: PersonalWaypointCategory[] = [
  'tenda',
  'air',
  'sinyal',
  'persimpangan',
  'bahaya',
];

export function renderWaypointCategoryIcon(
  category: PersonalWaypointCategory,
  className = 'w-3.5 h-3.5'
) {
  switch (category) {
    case 'tenda':
      return <Tent className={className} />;
    case 'air':
      return <Droplets className={className} />;
    case 'sinyal':
      return <Radio className={className} />;
    case 'persimpangan':
      return <GitFork className={className} />;
    case 'bahaya':
      return <AlertTriangle className={className} />;
  }
}

interface QuickPinModalProps {
  isOpen: boolean;
  onClose: () => void;
  mountainId: string;
  mountainName: string;
  basecampId: string;
  coordinates: Coordinates;
  elevationM: number;
  isLiveGps: boolean;
  onSaveWaypoint: (wp: PersonalWaypoint) => void;
}

export const QuickPinModal: React.FC<QuickPinModalProps> = ({
  isOpen,
  onClose,
  mountainId,
  mountainName,
  basecampId,
  coordinates,
  elevationM,
  isLiveGps,
  onSaveWaypoint,
}) => {
  const [category, setCategory] = useState<PersonalWaypointCategory>('tenda');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCategory('tenda');
      setLabel(`${WAYPOINT_CATEGORY_META.tenda.defaultPrefix} · ${Math.round(elevationM)}m`);
      setNote('');
      setError(null);
    }
  }, [isOpen, elevationM]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSelectCategory = (cat: PersonalWaypointCategory) => {
    setCategory(cat);
    const meta = WAYPOINT_CATEGORY_META[cat];
    setLabel(`${meta.defaultPrefix} · ${Math.round(elevationM)}m`);
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = createPersonalWaypoint({
      mountainId,
      basecampId,
      category,
      label,
      note,
      coordinates,
      elevationM,
    });
    if (result.ok === false) {
      setError(result.error);
      return;
    }
    onSaveWaypoint(result.waypoint);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-pin-modal-title"
      data-testid="quick-pin-modal"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#121A24] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          data-testid="quick-pin-header"
          className="shrink-0 z-10 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121A24]"
        >
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-2.5 sm:hidden" />

          <div className="flex items-center justify-between gap-2 px-4 sm:px-5 pt-3 pb-3">
            <div className="min-w-0">
              <h2
                id="quick-pin-modal-title"
                className="font-display text-base font-bold text-slate-900 dark:text-white truncate"
              >
                Tandai Titik Pribadi (Offline)
              </h2>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {mountainName} · {coordinates.lat.toFixed(5)}, {coordinates.lng.toFixed(5)} ·{' '}
                {Math.round(elevationM)} mdpl ({isLiveGps ? 'GPS Live' : 'Posisi Jalur'})
              </p>
            </div>
            <button
              type="button"
              data-testid="close-quick-pin-btn"
              onClick={onClose}
              aria-label="Tutup form tandai titik"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100/80 dark:bg-white/[0.06] hover:bg-slate-200/80 dark:hover:bg-white/[0.12] text-slate-600 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors active:scale-95 touch-manipulation cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4"
        >
          {/* Category Selector */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Pilih Kategori Pin
            </span>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {CATEGORY_ORDER.map((cat) => {
                const meta = WAYPOINT_CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    data-testid={`pin-category-${cat}`}
                    aria-pressed={active}
                    onClick={() => handleSelectCategory(cat)}
                    className={`min-h-[44px] px-2 py-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {renderWaypointCategoryIcon(cat, 'w-4 h-4')}
                    <span className="truncate max-w-full">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Label Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="waypoint-label-input"
              className="text-xs font-semibold text-slate-700 dark:text-slate-200 block"
            >
              Nama Pin
            </label>
            <input
              id="waypoint-label-input"
              type="text"
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Contoh: Tenda Pos 3 dekat pohon cemara"
              maxLength={48}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Optional Short Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="waypoint-note-input"
              className="text-xs font-semibold text-slate-700 dark:text-slate-200 block"
            >
              Catatan Singkat <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <input
              id="waypoint-note-input"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Mis. Sinyal Telkomsel 4G 2 bar di batu besar"
              maxLength={120}
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-red-500 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              data-testid="save-personal-pin-btn"
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
            >
              Simpan Pin Offline
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface JunctionProximityBannerProps {
  nearbyAlert: NearbyJunctionAlert | null;
  climbDirection: ClimbDirection;
  onInspectJunction?: (junction: TrailJunctionWarning) => void;
  compact?: boolean;
}

export const JunctionProximityBanner: React.FC<JunctionProximityBannerProps> = ({
  nearbyAlert,
  climbDirection,
  onInspectJunction,
  compact = false,
}) => {
  if (!nearbyAlert || !nearbyAlert.isWithinAlertRadius) return null;
  const { junction, distanceMeters, compass, bearingDeg } = nearbyAlert;
  const instruction =
    climbDirection === 'turun'
      ? junction.correctDirectionDescent
      : junction.correctDirectionAscent;

  return (
    <div
      role="alert"
      data-testid={compact ? 'focus-junction-alert' : 'junction-proximity-alert'}
      className="rounded-2xl border-2 border-amber-500 bg-amber-500/15 dark:bg-amber-950/65 p-3.5 sm:p-4 space-y-2"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 mt-0.5">
            <GitFork className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-200">
                PERINGATAN PERSIMPANGAN RAWAN · {distanceMeters} m ({compass} {bearingDeg}°)
              </p>
            </div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
              {junction.name} ({junction.elevationM.toLocaleString('id-ID')} mdpl)
            </p>
            <p className="text-xs text-slate-800 dark:text-amber-100 mt-1 leading-relaxed">
              <strong>Arah Benar ({climbDirection === 'turun' ? 'Turun' : 'Naik'}):</strong>{' '}
              {instruction}
            </p>
            <p className="text-[11px] text-amber-900 dark:text-amber-300/90 mt-1">
              <strong>Waspada:</strong> {junction.wrongTurnHazard}
            </p>
          </div>
        </div>
        {onInspectJunction && (
          <button
            type="button"
            onClick={() => onInspectJunction(junction)}
            className="min-h-[36px] px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0 cursor-pointer"
          >
            Lihat
          </button>
        )}
      </div>
    </div>
  );
};

interface PersonalWaypointsCardProps {
  waypoints: PersonalWaypoint[];
  junctions: TrailJunctionWarning[];
  referenceCoords: Coordinates;
  activeTargetWaypointId: string | null;
  climbDirection: ClimbDirection;
  onTargetWaypoint: (wp: PersonalWaypoint) => void;
  onDeleteWaypoint: (id: string) => void;
  onOpenAddWaypoint: () => void;
  onSelectJunction: (junction: TrailJunctionWarning) => void;
}

export const PersonalWaypointsAndJunctionsCard: React.FC<PersonalWaypointsCardProps> = ({
  waypoints,
  junctions,
  referenceCoords,
  activeTargetWaypointId,
  climbDirection,
  onTargetWaypoint,
  onDeleteWaypoint,
  onOpenAddWaypoint,
  onSelectJunction,
}) => {
  return (
    <section
      data-testid="waypoints-junctions-card"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-4 sm:p-5 space-y-4"
    >
      {/* Curated Trail Junction Warnings Section */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitFork className="w-4 h-4 text-amber-500 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Persimpangan Rawan Jalur Ini
            </h2>
          </div>
          <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400 tabular-nums">
            {junctions.length} Titik
          </span>
        </div>

        {junctions.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tidak ada titik percabangan rawan khusus yang tercatat di jalur ini. Tetap ikuti jalur resmi.
          </p>
        ) : (
          <div className="space-y-2">
            {junctions.map((j) => {
              const distM = Math.round(haversineDistanceKm(referenceCoords, j.coordinates) * 1000);
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => onSelectJunction(j)}
                  className="w-full text-left p-3 rounded-xl border border-amber-500/35 bg-amber-500/[0.07] hover:bg-amber-500/15 transition-colors space-y-1 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-amber-200 truncate">
                      {j.name}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-amber-700 dark:text-amber-300 shrink-0">
                      {formatDistanceCompact(distM)} · {j.elevationM}m
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {climbDirection === 'turun'
                      ? j.correctDirectionDescent
                      : j.correctDirectionAscent}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Personal Offline Waypoint Pins Section */}
      <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-500 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pin Waypoint Pribadi ({waypoints.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenAddWaypoint}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
          >
            + Tandai Titik
          </button>
        </div>

        {waypoints.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Belum ada pin pribadi di gunung ini. Tandai lokasi <strong>Tenda</strong>,{' '}
            <strong>Sumber Air</strong>, atau <strong>Titik Sinyal</strong> secara offline agar mudah
            kembali lewat panah kompas.
          </p>
        ) : (
          <div className="space-y-2">
            {waypoints.map((wp) => {
              const isTargeted = activeTargetWaypointId === wp.id;
              const distM = Math.round(haversineDistanceKm(referenceCoords, wp.coordinates) * 1000);
              const bearing = calculateBearingDegrees(referenceCoords, wp.coordinates);
              const meta = WAYPOINT_CATEGORY_META[wp.category];
              return (
                <div
                  key={wp.id}
                  data-testid="personal-waypoint-item"
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 ${
                    isTargeted
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131A]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-slate-950 mt-0.5"
                      style={{ backgroundColor: meta.hex }}
                    >
                      {renderWaypointCategoryIcon(wp.category, 'w-3.5 h-3.5')}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {wp.label}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {meta.label} · {wp.elevationM}m · {formatDistanceCompact(distM)} ({bearing}°)
                      </p>
                      {wp.note && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                          {wp.note}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTargetWaypoint(wp)}
                      aria-label={`Arahkan kompas ke ${wp.label}`}
                      title="Arahkan panah kompas ke pin ini"
                      className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        isTargeted
                          ? 'bg-amber-500 text-slate-950 font-bold'
                          : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Compass className="w-3.5 h-3.5" />
                      {isTargeted ? 'Aktif' : 'Kompas'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteWaypoint(wp.id)}
                      aria-label={`Hapus pin ${wp.label}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 hover:border-red-500/40 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
