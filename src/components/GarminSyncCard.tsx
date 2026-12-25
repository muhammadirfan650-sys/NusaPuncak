import React, { useRef, useState } from 'react';
import { Bluetooth, BluetoothOff, FileDown, Heart, Upload, Watch } from 'lucide-react';
import { MountainInfo, ResolvedTrailRoute, SavedTrackSession } from '../types/hiking';
import {
  classifyHeartRateZone,
  connectGarminHeartRate,
  GarminHrConnection,
  isWebBluetoothSupported,
} from '../utils/bluetoothHr';
import {
  generateOfficialRouteGpx,
  matchMountainAndBasecampByGpx,
  parseGpxXml,
} from '../utils/garminGpx';

interface GarminSyncCardProps {
  mountain: MountainInfo;
  allMountains: MountainInfo[];
  liveHeartRateBpm: number | null;
  hrDeviceName: string | null;
  onUpdateHeartRate: (bpm: number | null, deviceName: string | null) => void;
  onImportGpxSession: (session: SavedTrackSession, openOnMap: boolean) => void;
  trailRoute?: ResolvedTrailRoute | null;
}

export const GarminSyncCard: React.FC<GarminSyncCardProps> = ({
  mountain,
  allMountains,
  liveHeartRateBpm,
  hrDeviceName,
  onUpdateHeartRate,
  onImportGpxSession,
  trailRoute = null,
}) => {
  const [statusMessage, setStatusMessage] = useState<{
    type: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);
  const [connectingHr, setConnectingHr] = useState(false);
  const hrConnRef = useRef<GarminHrConnection | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleDownloadOfficialGpx = () => {
    const xml = generateOfficialRouteGpx(
      mountain,
      trailRoute && trailRoute.coordinates.length >= 4 ? trailRoute.coordinates : null
    );
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const routeSlug = (mountain.activeBasecamp?.id || mountain.id).replace(/[^a-z0-9-]/gi, '-');
    a.href = url;
    a.download = `mountblanc-garmin-${routeSlug}.gpx`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage({
      type: 'success',
      text: `GPX jalur resmi ${mountain.name} (${mountain.posts.length} pos) diunduh. Impor di Garmin Connect → Courses → Kirim ke Forerunner 165.`,
    });
  };

  const handleImportGpx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const xmlText = await file.text();
      const parsed = parseGpxXml(xmlText);
      const matched = matchMountainAndBasecampByGpx(parsed.points, allMountains);

      const session: SavedTrackSession = {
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

      onImportGpxSession(session, true);
      setStatusMessage({
        type: 'success',
        text: `GPX "${file.name}" dipasang tepat di peta (${parsed.distanceKm} km, +${parsed.elevationGainM}m, ${parsed.points.length} titik).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'File GPX tidak dapat dibaca.',
      });
    }
  };

  const handleToggleGarminHr = async () => {
    if (hrConnRef.current || hrDeviceName) {
      hrConnRef.current?.disconnect();
      hrConnRef.current = null;
      onUpdateHeartRate(null, null);
      setStatusMessage({
        type: 'info',
        text: 'Koneksi Broadcast Detak Jantung Garmin diputuskan.',
      });
      return;
    }

    if (!isWebBluetoothSupported()) {
      setStatusMessage({
        type: 'error',
        text: 'Browser ini belum mendukung Web Bluetooth. Gunakan Chrome/Edge (Android/Desktop) untuk menerima Broadcast HR dari Garmin Forerunner 165.',
      });
      return;
    }

    setConnectingHr(true);
    setStatusMessage(null);
    try {
      let connectedName = 'Garmin Forerunner 165';
      const conn = await connectGarminHeartRate(
        (bpm) => onUpdateHeartRate(bpm, connectedName),
        () => {
          hrConnRef.current = null;
          onUpdateHeartRate(null, null);
        }
      );
      connectedName = conn.deviceName;
      hrConnRef.current = conn;
      onUpdateHeartRate(liveHeartRateBpm, conn.deviceName);
      setStatusMessage({
        type: 'success',
        text: `Terhubung ke ${conn.deviceName}. Menunggu pembacaan detak jantung...`,
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotFoundError'
          ? 'Pemilihan perangkat dibatalkan. Pastikan "Siarkan Detak Jantung" aktif di Garmin 165.'
          : err instanceof Error
          ? err.message
          : 'Gagal terhubung ke sensor Bluetooth Garmin.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setConnectingHr(false);
    }
  };

  const hrZone = liveHeartRateBpm !== null ? classifyHeartRateZone(liveHeartRateBpm) : null;

  return (
    <section
      data-testid="garmin-sync-card"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A22] p-5 space-y-3.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Watch className="w-4 h-4 text-sky-500 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Garmin Forerunner 165 &amp; GPX
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Kirim rute pos ke jam, impor rekaman GPX, atau pantau detak jantung via Bluetooth
            </p>
          </div>
        </div>
      </div>

      {/* GPX Course Export & Garmin GPX Import */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleDownloadOfficialGpx}
          className="min-h-[40px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <FileDown className="w-3.5 h-3.5 shrink-0" />
          Unduh GPX Jalur
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".gpx,application/gpx+xml,text/xml,application/xml"
          onChange={handleImportGpx}
          className="sr-only"
          id="map-garmin-gpx-upload"
          aria-label="Impor file GPX Garmin ke peta"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Upload className="w-3.5 h-3.5 shrink-0" />
          Impor GPX Garmin
        </button>
      </div>

      {/* BLE Heart Rate Broadcast Connector */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5 text-rose-500" />
            Broadcast Detak Jantung (BLE)
          </span>
          <button
            type="button"
            disabled={connectingHr}
            onClick={handleToggleGarminHr}
            className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
              hrDeviceName
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {hrDeviceName ? (
              <>
                <BluetoothOff className="w-3.5 h-3.5" />
                Putuskan
              </>
            ) : (
              <>
                <Bluetooth className="w-3.5 h-3.5 text-sky-500" />
                {connectingHr ? 'Menghubungkan...' : 'Hubungkan HR'}
              </>
            )}
          </button>
        </div>

        {liveHeartRateBpm !== null && hrZone ? (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                {hrDeviceName || 'Garmin 165'} · {hrZone.label}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                {hrZone.advice}
              </p>
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <p className="text-xl font-bold text-rose-600 dark:text-rose-400">
                {liveHeartRateBpm}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">BPM</p>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Di Garmin 165: buka{' '}
            <span className="text-slate-700 dark:text-slate-300 font-medium">
              Pengaturan → Sensor → Detak Jantung Pergelangan → Siarkan Detak Jantung
            </span>
            , lalu tekan Hubungkan HR (Chrome Android/Desktop).
          </p>
        )}
      </div>

      {statusMessage && (
        <div
          role="status"
          className={`p-2.5 rounded-xl border text-[11px] leading-relaxed ${
            statusMessage.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : statusMessage.type === 'error'
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-slate-600 dark:text-slate-300'
          }`}
        >
          {statusMessage.text}
        </div>
      )}
    </section>
  );
};
