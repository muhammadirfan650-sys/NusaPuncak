import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  FileDown,
  Flag,
  Gauge,
  Heart,
  MapPin,
  Mountain,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { MountainInfo, SavedTrackSession, TrackSourceType } from '../types/hiking';
import { calculateHistoryStats, matchMountainAndBasecampByGpx, parseGpxXml } from '../utils/garminGpx';
import { formatStopwatch, generateGpxXml } from '../utils/hikingMath';
import {
  buildSessionPosReport,
  formatClockWib,
  formatPaceMinPerKm,
  formatSegmentDuration,
} from '../utils/hikingReport';

interface HikingHistoryViewProps {
  mountains: MountainInfo[];
  sessions: SavedTrackSession[];
  onAddSession: (session: SavedTrackSession) => void;
  onDeleteSession: (id: string) => void;
  onInspectTrackOnMap: (session: SavedTrackSession) => void;
  onGoToMapTab: () => void;
}

const SOURCE_LABELS: Record<TrackSourceType, string> = {
  'live-gps': 'Live GPS',
  'garmin-gpx': 'Impor GPX',
  manual: 'Catatan Manual',
};

export const HikingHistoryView: React.FC<HikingHistoryViewProps> = ({
  mountains,
  sessions,
  onAddSession,
  onDeleteSession,
  onInspectTrackOnMap,
  onGoToMapTab,
}) => {
  const [filterSource, setFilterSource] = useState<'all' | TrackSourceType>('all');
  const [query, setQuery] = useState('');
  const [showManualForm, setShowManualForm] = useState(false);
  const [expandedReportIds, setExpandedReportIds] = useState<Record<string, boolean>>({});
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const toggleReportExpand = (sessionId: string) => {
    setExpandedReportIds((prev) => ({ ...prev, [sessionId]: !prev[sessionId] }));
  };

  // Manual entry form state
  const [formMountainId, setFormMountainId] = useState(mountains[0]?.id ?? 'semeru');
  const selectedFormMountain = useMemo(
    () => mountains.find((m) => m.id === formMountainId) || mountains[0],
    [mountains, formMountainId]
  );
  const [formBasecampId, setFormBasecampId] = useState(
    selectedFormMountain?.basecamps[0]?.id ?? ''
  );
  const [formDate, setFormDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formHours, setFormHours] = useState('6');
  const [formMinutes, setFormMinutes] = useState('30');
  const [formDistanceKm, setFormDistanceKm] = useState('');
  const [formPartySize, setFormPartySize] = useState('2');
  const [formAvgHr, setFormAvgHr] = useState('');
  const [formSummitReached, setFormSummitReached] = useState(true);
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const gpxInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => calculateHistoryStats(sessions), [sessions]);

  const filteredSessions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter((s) => {
      const source: TrackSourceType = s.source ?? 'live-gps';
      if (filterSource !== 'all' && source !== filterSource) return false;
      if (!q) return true;
      return (
        s.mountainName.toLowerCase().includes(q) ||
        s.routeName.toLowerCase().includes(q) ||
        (s.notes || '').toLowerCase().includes(q)
      );
    });
  }, [sessions, filterSource, query]);

  const handleMountainChange = (newId: string) => {
    setFormMountainId(newId);
    const m = mountains.find((item) => item.id === newId);
    if (m?.basecamps[0]) {
      setFormBasecampId(m.basecamps[0].id);
      setFormDistanceKm(String(m.basecamps[0].totalDistanceRoundTripKm));
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formDate) {
      setFormError('Pilih tanggal pendakian terlebih dahulu.');
      return;
    }

    const hrs = Math.max(0, Number(formHours) || 0);
    const mins = Math.max(0, Math.min(59, Number(formMinutes) || 0));
    const durationSec = hrs * 3600 + mins * 60;
    if (durationSec <= 0) {
      setFormError('Durasi pendakian harus lebih dari 0 menit.');
      return;
    }

    const bc =
      selectedFormMountain.basecamps.find((b) => b.id === formBasecampId) ||
      selectedFormMountain.basecamps[0];
    const parsedDist = Number(formDistanceKm);
    const distanceKm =
      Number.isFinite(parsedDist) && parsedDist > 0
        ? Number(parsedDist.toFixed(2))
        : bc?.totalDistanceRoundTripKm ?? selectedFormMountain.totalDistanceRoundTripKm;

    const startElev = bc?.posts[0]?.elevationM ?? 1400;
    const maxElev = formSummitReached
      ? selectedFormMountain.elevationM
      : Math.round((startElev + selectedFormMountain.elevationM) / 2);
    const elevationGainM = Math.max(100, maxElev - startElev);
    const avgHrNum = Number(formAvgHr);

    const baseSession: SavedTrackSession = {
      id: `log-${Date.now()}`,
      mountainId: selectedFormMountain.id,
      basecampId: bc?.id,
      mountainName: selectedFormMountain.name,
      routeName: bc?.routeLabel ?? selectedFormMountain.mainRoute,
      startedAt: new Date(`${formDate}T06:00:00`).toISOString(),
      durationSec,
      distanceKm,
      elevationGainM,
      maxElevationM: maxElev,
      points: [],
      source: 'manual',
      summitReached: formSummitReached,
      partySize: Math.max(1, Number(formPartySize) || 1),
      avgHeartRateBpm:
        Number.isFinite(avgHrNum) && avgHrNum >= 40 && avgHrNum <= 220
          ? Math.round(avgHrNum)
          : undefined,
      notes: formNotes.trim() || undefined,
    };

    const computedReport = buildSessionPosReport(baseSession, mountains);
    const newSession: SavedTrackSession = {
      ...baseSession,
      posSplits: computedReport.segments,
    };

    onAddSession(newSession);
    setExpandedReportIds((prev) => ({ ...prev, [newSession.id]: true }));
    setShowManualForm(false);
    setFormNotes('');
    setFormAvgHr('');
    setImportFeedback({
      type: 'success',
      message: `Catatan pendakian ${selectedFormMountain.name} berhasil disimpan ke riwayat.`,
    });
  };

  const handleGpxFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const xmlText = await file.text();
      const parsed = parseGpxXml(xmlText);
      const matched = matchMountainAndBasecampByGpx(parsed.points, mountains);

      const baseSession: SavedTrackSession = {
        id: `gpx-${Date.now()}`,
        mountainId: matched?.mountain.id ?? 'custom-gpx',
        basecampId: matched?.basecamp.id,
        mountainName: matched?.mountain.name ?? parsed.name,
        routeName: matched
          ? `${matched.basecamp.routeLabel} (GPX: ${file.name.replace(/\.gpx$/i, '')})`
          : `${file.name.replace(/\.gpx$/i, '')} · GPX Kustom`,
        startedAt: parsed.startedAt,
        durationSec: parsed.durationSec,
        distanceKm: parsed.distanceKm,
        elevationGainM: parsed.elevationGainM,
        maxElevationM: parsed.maxElevationM,
        points: parsed.points,
        waypoints: parsed.waypoints,
        source: 'garmin-gpx',
        summitReached: matched
          ? parsed.maxElevationM >= matched.mountain.elevationM - 150
          : true,
        avgHeartRateBpm: parsed.avgHeartRateBpm,
        notes: `Diimpor dari ${file.name} (${parsed.points.length} titik GPS${
          parsed.waypoints.length > 0 ? `, ${parsed.waypoints.length} waypoint` : ''
        }).`,
      };

      const computedReport = buildSessionPosReport(baseSession, mountains);
      const session: SavedTrackSession = {
        ...baseSession,
        posSplits: computedReport.segments,
      };

      onAddSession(session);
      setExpandedReportIds((prev) => ({ ...prev, [session.id]: true }));
      setImportFeedback({
        type: 'success',
        message: `File GPX "${file.name}" berhasil diimpor (${parsed.distanceKm} km, +${parsed.elevationGainM}m). Klik "Lihat di Peta" untuk melihat jalur akurat.`,
      });
    } catch (err) {
      setImportFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membaca file GPX.',
      });
    }
  };

  const handleExportGpx = (session: SavedTrackSession) => {
    if (session.points.length < 2) return;
    const xml = generateGpxXml(session.mountainName, session.routeName, session.points);
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mountblanc-${session.mountainId}-${session.id.slice(-4)}.gpx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header + Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Riwayat Pendakian
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            Rekap perjalanan gunung Anda dari Live GPS, file GPX / jam GPS, maupun catatan manual
            yang tersimpan offline di perangkat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={gpxInputRef}
            type="file"
            accept=".gpx,application/gpx+xml,text/xml,application/xml"
            onChange={handleGpxFileChange}
            className="sr-only"
            id="history-gpx-upload"
            aria-label="Impor file GPX ke riwayat pendakian"
          />
          <button
            type="button"
            onClick={() => gpxInputRef.current?.click()}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-[#111821] hover:bg-slate-50 dark:hover:bg-white/[0.05] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-all duration-150 active:scale-[0.98] cursor-pointer"
          >
            <Upload className="w-4 h-4 text-sky-500" />
            Impor GPX
          </button>

          <button
            type="button"
            onClick={() => {
              setShowManualForm((v) => !v);
              if (!formDistanceKm && selectedFormMountain?.basecamps[0]) {
                setFormDistanceKm(
                  String(selectedFormMountain.basecamps[0].totalDistanceRoundTripKm)
                );
              }
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-all duration-150 active:scale-[0.98] shadow-xs shadow-emerald-600/20 cursor-pointer"
          >
            {showManualForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {showManualForm ? 'Tutup Form' : 'Catat Pendakian'}
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {importFeedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 ${
            importFeedback.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{importFeedback.message}</span>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            aria-label="Tutup notifikasi"
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Lifetime Hiker Stats Strip */}
      <dl
        data-testid="history-stats-grid"
        className="grid grid-cols-2 lg:grid-cols-5 gap-3 font-mono tabular-nums"
      >
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-4">
          <dt className="text-xs font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-emerald-500" />
            Total Pendakian
          </dt>
          <dd className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
            {stats.totalHikes}
          </dd>
          <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5">
            {stats.summitReachedCount} mencapai puncak
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-4">
          <dt className="text-xs font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Mountain className="w-3.5 h-3.5 text-amber-500" />
            Gunung Didaki
          </dt>
          <dd className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
            {stats.uniqueMountainsCount}
            <span className="text-sm font-normal text-slate-400"> / {mountains.length}</span>
          </dd>
          <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5">
            Puncak Nusantara
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-4">
          <dt className="text-xs font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-sky-500" />
            Total Jarak
          </dt>
          <dd className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
            {stats.totalDistanceKm.toFixed(1)} <span className="text-sm font-normal">km</span>
          </dd>
          <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5">
            Akumulasi langkah
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-4">
          <dt className="text-xs font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
            Elevasi Naik
          </dt>
          <dd className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1.5">
            +{stats.totalElevationGainM.toLocaleString('id-ID')}{' '}
            <span className="text-sm font-normal">m</span>
          </dd>
          <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5">
            Total tanjakan
          </p>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-4">
          <dt className="text-xs font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-amber-400" />
            Puncak Tertinggi
          </dt>
          <dd className="text-xl font-bold text-slate-900 dark:text-white mt-1.5 truncate">
            {stats.highestElevationM > 0
              ? `${stats.highestElevationM.toLocaleString('id-ID')} mdpl`
              : '—'}
          </dd>
          <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {stats.highestMountainName ?? 'Belum ada catatan'}
          </p>
        </div>
      </dl>

      {/* Manual Hiking Log Form */}
      {showManualForm && (
        <form
          onSubmit={handleManualSubmit}
          className="mb-tab-enter rounded-2xl border border-emerald-500/35 bg-white dark:bg-[#111821] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Catat Riwayat Pendakian Baru
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Simpan dokumentasi pendakian sebelumnya ke logbook pribadi Anda
              </p>
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-600 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="log-mountain"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Gunung
              </label>
              <select
                id="log-mountain"
                value={formMountainId}
                onChange={(e) => handleMountainChange(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-slate-100"
              >
                {mountains.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.elevationM.toLocaleString('id-ID')} mdpl)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="log-basecamp"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Jalur Basecamp
              </label>
              <select
                id="log-basecamp"
                value={formBasecampId}
                onChange={(e) => {
                  setFormBasecampId(e.target.value);
                  const found = selectedFormMountain.basecamps.find(
                    (b) => b.id === e.target.value
                  );
                  if (found) setFormDistanceKm(String(found.totalDistanceRoundTripKm));
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-slate-100"
              >
                {selectedFormMountain.basecamps.map((bc) => (
                  <option key={bc.id} value={bc.id}>
                    {bc.routeLabel} ({bc.totalDistanceRoundTripKm} km)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="log-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Tanggal Pendakian
              </label>
              <input
                id="log-date"
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                required
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="log-hours"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Durasi (Jam)
                </label>
                <input
                  id="log-hours"
                  type="number"
                  min={0}
                  max={120}
                  value={formHours}
                  onChange={(e) => setFormHours(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="log-minutes"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Menit
                </label>
                <input
                  id="log-minutes"
                  type="number"
                  min={0}
                  max={59}
                  value={formMinutes}
                  onChange={(e) => setFormMinutes(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="log-distance"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Jarak (km)
                </label>
                <input
                  id="log-distance"
                  type="number"
                  step="0.1"
                  min={0.1}
                  placeholder={String(selectedFormMountain.totalDistanceRoundTripKm)}
                  value={formDistanceKm}
                  onChange={(e) => setFormDistanceKm(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="log-party"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Jumlah Tim
                </label>
                <input
                  id="log-party"
                  type="number"
                  min={1}
                  max={50}
                  value={formPartySize}
                  onChange={(e) => setFormPartySize(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="log-hr"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Rata-rata HR Garmin (bpm, opsional)
              </label>
              <input
                id="log-hr"
                type="number"
                min={40}
                max={220}
                placeholder="Contoh: 142"
                value={formAvgHr}
                onChange={(e) => setFormAvgHr(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={formSummitReached}
                onChange={(e) => setFormSummitReached(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Berhasil mencapai puncak ({selectedFormMountain.peakName})
            </label>
          </div>

          <div>
            <label
              htmlFor="log-notes"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Catatan Kondisi Jalur / Cuaca / Pengalaman
            </label>
            <textarea
              id="log-notes"
              rows={2}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Contoh: Sunrise cerah di puncak, jalur Pos 2–3 agak licin setelah gerimis malam."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
            >
              Simpan ke Riwayat
            </button>
          </div>
        </form>
      )}

      {/* Search + Source Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter sumber riwayat pendakian"
          className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-[#111821] border border-slate-200/80 dark:border-white/[0.08] overflow-x-auto no-scrollbar"
        >
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'live-gps', label: 'Live GPS' },
              { id: 'garmin-gpx', label: 'Impor GPX' },
              { id: 'manual', label: 'Manual' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterSource(tab.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer ${
                filterSource === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari gunung, jalur, atau catatan..."
            aria-label="Cari riwayat pendakian"
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {/* History Timeline / Cards */}
      {filteredSessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] bg-white/80 dark:bg-[#111821]/70 p-8 sm:p-10 text-center space-y-3">
          <Mountain className="w-9 h-9 text-emerald-500/80 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {sessions.length === 0
              ? 'Belum Ada Riwayat Pendakian'
              : 'Tidak Ada Riwayat yang Cocok'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {sessions.length === 0
              ? 'Mulai rekam perjalanan lewat Live GPS, impor file GPX dari jam GPS, atau catat pendakian terakhir Anda secara manual.'
              : 'Coba ubah filter sumber atau kata kunci pencarian Anda.'}
          </p>
          {sessions.length === 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowManualForm(true)}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-150 active:scale-[0.98] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Catat Pendakian Pertama
              </button>
              <button
                type="button"
                onClick={onGoToMapTab}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200/90 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-150 active:scale-[0.98] cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                Buka Peta &amp; Live GPS
              </button>
            </div>
          )}
        </div>
      ) : (
        <div data-testid="history-entries-list" className="space-y-3">
          {filteredSessions.map((session, idx) => {
            const source: TrackSourceType = session.source ?? 'live-gps';
            const dateStr = new Date(session.startedAt).toLocaleDateString('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            });
            const hasTrack = session.points.length >= 2;
            const report = buildSessionPosReport(session, mountains);
            const isExpanded =
              expandedReportIds[session.id] !== undefined
                ? expandedReportIds[session.id]
                : idx === 0;

            return (
              <article
                key={session.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span
                        className={`px-2 py-0.5 rounded-md font-semibold ${
                          source === 'garmin-gpx'
                            ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : source === 'manual'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {SOURCE_LABELS[source]}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <Calendar className="w-3 h-3" />
                        {dateStr}
                      </span>
                      {session.summitReached !== false && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          Puncak Tercapai
                        </span>
                      )}
                    </div>

                    <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-1.5 truncate">
                      {session.mountainName}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {session.routeName}
                    </p>
                  </div>

                  {/* Per-Session Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasTrack && (
                      <button
                        type="button"
                        onClick={() => onInspectTrackOnMap(session)}
                        className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        Lihat di Peta
                      </button>
                    )}
                    {hasTrack && (
                      <button
                        type="button"
                        onClick={() => handleExportGpx(session)}
                        aria-label={`Ekspor GPX ${session.mountainName}`}
                        className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        GPX
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteSession(session.id)}
                      aria-label={`Hapus riwayat ${session.mountainName}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 hover:border-red-500/40 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Primary Metrics Strip */}
                <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/80 font-mono tabular-nums text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D131A]">
                    <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                      Jarak Tempuh
                    </dt>
                    <dd className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {session.distanceKm.toFixed(2)} km
                    </dd>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D131A]">
                    <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                      Elevasi Naik
                    </dt>
                    <dd className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                      +{session.elevationGainM.toLocaleString('id-ID')} m
                    </dd>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D131A]">
                    <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                      Elevasi Maks
                    </dt>
                    <dd className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {session.maxElevationM.toLocaleString('id-ID')} mdpl
                    </dd>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D131A]">
                    <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Durasi
                    </dt>
                    <dd className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatStopwatch(session.durationSec)}
                    </dd>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D131A]">
                    <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Gauge className="w-3 h-3 text-sky-500" />
                      Pace / Kec.
                    </dt>
                    <dd className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {report.avgSpeedKmh !== null ? `${report.avgSpeedKmh} km/j` : '—'}
                    </dd>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D131A]">
                    <dt className="text-[11px] font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      {session.avgHeartRateBpm ? (
                        <>
                          <Heart className="w-3 h-3 text-rose-500" />
                          Rata-rata HR
                        </>
                      ) : report.climbRateMPerHour !== null ? (
                        <>
                          <TrendingUp className="w-3 h-3 text-emerald-500" />
                          Laju Tanjakan
                        </>
                      ) : (
                        <>
                          <Users className="w-3 h-3" />
                          Tim Pendaki
                        </>
                      )}
                    </dt>
                    <dd className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {session.avgHeartRateBpm
                        ? `${session.avgHeartRateBpm} bpm`
                        : report.climbRateMPerHour !== null
                        ? `${report.climbRateMPerHour} m/j`
                        : `${session.partySize ?? 1} org`}
                    </dd>
                  </div>
                </dl>

                {session.notes && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50/80 dark:bg-[#0D131A] px-3 py-2 rounded-xl border border-slate-100 dark:border-slate-800/70">
                    {session.notes}
                  </p>
                )}

                {/* Expandable Detailed Pos-by-Pos Split Report */}
                {report.segments.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => toggleReportExpand(session.id)}
                      aria-expanded={isExpanded}
                      data-testid={`toggle-pos-report-${session.id}`}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D131A] hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Flag className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="truncate">
                          Laporan Detail Per Pos ({report.segments.length} segmen ·{' '}
                          {report.postsPassedCount}/{report.totalRoutePostsCount} pos)
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <span className="hidden sm:inline">
                          {isExpanded ? 'Sembunyikan' : 'Lihat Rincian'}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </span>
                    </button>

                    {isExpanded && (
                      <div
                        data-testid={`pos-report-panel-${session.id}`}
                        className="mt-3 space-y-3"
                      >
                        {/* Performance Highlights */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
                          <div className="px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1016]">
                            <span className="font-sans text-slate-500 dark:text-slate-400 block">
                              Pace Rata-rata
                            </span>
                            <strong className="text-xs sm:text-sm text-slate-900 dark:text-white">
                              {formatPaceMinPerKm(report.avgPaceMinPerKm)}
                            </strong>
                          </div>
                          <div className="px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1016]">
                            <span className="font-sans text-slate-500 dark:text-slate-400 block">
                              Laju Tanjakan
                            </span>
                            <strong className="text-xs sm:text-sm text-emerald-600 dark:text-emerald-400">
                              {report.climbRateMPerHour !== null
                                ? `${report.climbRateMPerHour} m/jam`
                                : '—'}
                            </strong>
                          </div>
                          <div className="px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1016]">
                            <span className="font-sans text-slate-500 dark:text-slate-400 block">
                              Pos Tertinggi
                            </span>
                            <strong className="font-sans text-xs text-slate-900 dark:text-white block truncate">
                              {report.highestPostName}
                            </strong>
                          </div>
                          <div className="px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1016]">
                            <span className="font-sans text-slate-500 dark:text-slate-400 block">
                              Tanjakan Terberat
                            </span>
                            <strong className="font-sans text-xs text-amber-600 dark:text-amber-300 block truncate">
                              {report.steepestSegment
                                ? `${report.steepestSegment.toPostName} (+${report.steepestSegment.elevationGainM}m)`
                                : '—'}
                            </strong>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>Rincian perjalanan tiap segmen antar pos</span>
                          <span className="font-mono">
                            {report.isEstimatedSplits
                              ? 'Estimasi proporsional jalur'
                              : 'Terekam GPS / timestamp'}
                          </span>
                        </div>

                        {/* Desktop Table View */}
                        <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 dark:bg-[#0D131A] border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                                <th className="py-2.5 px-3 font-semibold">Segmen Pos</th>
                                <th className="py-2.5 px-2.5 font-semibold text-right">Jam Tiba</th>
                                <th className="py-2.5 px-2.5 font-semibold text-right">Waktu</th>
                                <th className="py-2.5 px-2.5 font-semibold text-right">Jarak</th>
                                <th className="py-2.5 px-2.5 font-semibold text-right">Elevasi</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Pace / Kec.</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                              {report.segments.map((seg, sIdx) => (
                                <tr
                                  key={`${seg.fromPostId}-${seg.toPostId}-${sIdx}`}
                                  className={
                                    seg.isSummit
                                      ? 'bg-amber-500/8 dark:bg-amber-500/10'
                                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                                  }
                                >
                                  <td className="py-2.5 px-3 font-sans">
                                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                                      {seg.fromPostName} → {seg.toPostName}
                                    </p>
                                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                      {seg.fromElevationM.toLocaleString('id-ID')}m →{' '}
                                      {seg.toElevationM.toLocaleString('id-ID')} mdpl
                                      {seg.isSummit ? ' · ▲ Puncak' : ''}
                                    </p>
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right text-slate-700 dark:text-slate-300">
                                    {formatClockWib(seg.arrivalTimeIso)}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right">
                                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                                      {formatSegmentDuration(seg.durationSec)}
                                    </p>
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                      Σ {formatStopwatch(seg.cumulativeDurationSec)}
                                    </p>
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right">
                                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                                      {seg.distanceKm.toFixed(2)} km
                                    </p>
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                      Σ {seg.cumulativeDistanceKm.toFixed(2)} km
                                    </p>
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right">
                                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                      +{seg.elevationGainM} m
                                    </span>
                                    {seg.elevationLossM > 0 && (
                                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                                        -{seg.elevationLossM} m
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                                      {formatPaceMinPerKm(seg.paceMinPerKm)}
                                    </p>
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                      {seg.speedKmh !== null ? `${seg.speedKmh} km/j` : '—'}
                                    </p>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Mobile Stacked Segment Cards */}
                        <div className="sm:hidden space-y-2">
                          {report.segments.map((seg, sIdx) => (
                            <div
                              key={`mob-${seg.fromPostId}-${seg.toPostId}-${sIdx}`}
                              className={`p-3 rounded-xl border text-xs space-y-2 ${
                                seg.isSummit
                                  ? 'border-amber-500/40 bg-amber-500/10'
                                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0D131A]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 dark:text-white leading-snug">
                                    {seg.fromPostName} → {seg.toPostName}
                                  </p>
                                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                    {seg.fromElevationM.toLocaleString('id-ID')}m →{' '}
                                    {seg.toElevationM.toLocaleString('id-ID')} mdpl
                                  </p>
                                </div>
                                <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                                  {formatClockWib(seg.arrivalTimeIso)}
                                </span>
                              </div>
                              <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800 font-mono tabular-nums text-[11px]">
                                <div>
                                  <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">
                                    Waktu
                                  </span>
                                  <strong className="text-slate-900 dark:text-white">
                                    {formatSegmentDuration(seg.durationSec)}
                                  </strong>
                                </div>
                                <div>
                                  <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">
                                    Jarak
                                  </span>
                                  <strong className="text-slate-900 dark:text-white">
                                    {seg.distanceKm.toFixed(2)} km
                                  </strong>
                                </div>
                                <div>
                                  <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">
                                    Naik
                                  </span>
                                  <strong className="text-emerald-600 dark:text-emerald-400">
                                    +{seg.elevationGainM}m
                                  </strong>
                                </div>
                                <div>
                                  <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">
                                    Pace
                                  </span>
                                  <strong className="text-slate-900 dark:text-white">
                                    {seg.speedKmh !== null ? `${seg.speedKmh}k/j` : '—'}
                                  </strong>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
