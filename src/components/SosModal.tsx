import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Flashlight,
  MessageSquare,
  PhoneCall,
  Radio,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Coordinates, EmergencyCondition, MountainInfo } from '../types/hiking';
import {
  buildCompactSmsCoordinates,
  buildSosMessage,
  evaluateTrailPosition,
  formatCoordinateDMS,
} from '../utils/hikingMath';

interface SosModalProps {
  isOpen: boolean;
  onClose: () => void;
  mountain: MountainInfo;
  currentCoords: Coordinates;
  currentElevationM: number;
  hikersCount: number;
}

const CONDITIONS: EmergencyCondition[] = [
  'Hipotermia',
  'Cedera / Patah Tulang',
  'Tersesat / Keluar Jalur',
  'Kehabisan Air & Logistik',
  'Cuaca Ekstrem / Badai',
];

// Morse SOS pattern timings (ms): ... --- ...
const MORSE_SEQUENCE = [
  { on: true, ms: 200 },
  { on: false, ms: 160 },
  { on: true, ms: 200 },
  { on: false, ms: 160 },
  { on: true, ms: 200 },
  { on: false, ms: 360 },
  { on: true, ms: 550 },
  { on: false, ms: 180 },
  { on: true, ms: 550 },
  { on: false, ms: 180 },
  { on: true, ms: 550 },
  { on: false, ms: 360 },
  { on: true, ms: 200 },
  { on: false, ms: 160 },
  { on: true, ms: 200 },
  { on: false, ms: 160 },
  { on: true, ms: 200 },
  { on: false, ms: 900 },
];

export const SosModal: React.FC<SosModalProps> = ({
  isOpen,
  onClose,
  mountain,
  currentCoords,
  currentElevationM,
  hikersCount,
}) => {
  const [condition, setCondition] = useState<EmergencyCondition>('Hipotermia');
  const [hikerName, setHikerName] = useState('');
  const [note, setNote] = useState('');
  const [sosActive, setSosActive] = useState(false);
  const [morseLit, setMorseLit] = useState(false);
  const [sirenEnabled, setSirenEnabled] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedSms, setCopiedSms] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);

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

  const nearestInfo = useMemo(
    () => evaluateTrailPosition(currentCoords, mountain.posts),
    [currentCoords, mountain.posts]
  );

  const compactSmsText = useMemo(
    () =>
      buildCompactSmsCoordinates({
        mountainName: mountain.name,
        routeName: mountain.activeBasecamp?.shortName || mountain.mainRoute,
        nearestPostName: nearestInfo.nearestPost.name,
        coordinates: currentCoords,
        elevationM: currentElevationM,
        condition,
      }),
    [mountain.name, mountain.activeBasecamp?.shortName, mountain.mainRoute, nearestInfo.nearestPost.name, currentCoords, currentElevationM, condition]
  );

  const sosMessage = useMemo(
    () =>
      buildSosMessage({
        mountain,
        condition,
        coordinates: currentCoords,
        elevationM: currentElevationM,
        nearestPostName: nearestInfo.nearestPost.name,
        hikerName,
        partySize: hikersCount,
        note,
      }),
    [mountain, condition, currentCoords, currentElevationM, nearestInfo.nearestPost.name, hikerName, hikersCount, note]
  );

  // Visual Morse SOS beacon & optional 3kHz rescue whistle pulse
  useEffect(() => {
    if (!isOpen || !sosActive) {
      setMorseLit(false);
      return;
    }

    let stepIdx = 0;
    let timerId: number | null = null;
    let cancelled = false;

    const triggerTone = (durationMs: number) => {
      if (!sirenEnabled) return;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 2850;
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + durationMs / 1000);
      } catch {
        // Ignore audio autoplay constraints
      }
    };

    const tick = () => {
      if (cancelled) return;
      const step = MORSE_SEQUENCE[stepIdx];
      setMorseLit(step.on);
      if (step.on) {
        triggerTone(step.ms);
      }
      stepIdx = (stepIdx + 1) % MORSE_SEQUENCE.length;
      timerId = window.setTimeout(tick, step.ms);
    };

    tick();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      setMorseLit(false);
    };
  }, [isOpen, sosActive, sirenEnabled]);

  useEffect(() => {
    if (!isOpen) {
      setSosActive(false);
      setSirenEnabled(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const copyToClipboard = async (text: string, onSuccess: () => void) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        onSuccess();
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) onSuccess();
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopy = () =>
    void copyToClipboard(sosMessage, () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });

  const handleCopyCompactSms = () =>
    void copyToClipboard(compactSmsText, () => {
      setCopiedSms(true);
      setTimeout(() => setCopiedSms(false), 2500);
    });

  const smsHref = `sms:115?body=${encodeURIComponent(compactSmsText)}`;

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6 overflow-hidden overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-dialog-title"
      data-testid="sos-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl border-t sm:border border-red-500/40 bg-white dark:bg-[#11161D] shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Header — Never scrolls away */}
        <div
          data-testid="sos-modal-header"
          className={`shrink-0 z-10 px-4 sm:px-6 pt-3 sm:py-4 pb-3.5 flex flex-col gap-2 border-b transition-colors ${
            sosActive && morseLit
              ? 'bg-red-600 text-white border-red-500'
              : 'bg-red-950/95 text-white border-red-800/60'
          }`}
        >
          {/* Mobile Bottom-Sheet Drag Handle Affordance */}
          <div className="sm:hidden w-10 h-1 bg-white/30 rounded-full mx-auto" aria-hidden="true" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <ShieldAlert className="w-6 h-6 text-red-200 shrink-0" />
              <div className="min-w-0">
                <h2 id="sos-dialog-title" className="text-base sm:text-lg font-bold tracking-tight truncate">
                  Sistem SOS Darurat Gunung
                </h2>
                <p className="text-xs text-red-100/90 truncate">
                  {mountain.name} ({mountain.mainRoute}) · {nearestInfo.nearestPost.name} ·{' '}
                  {Math.round(currentElevationM)} mdpl
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="close-sos-modal-btn"
              onClick={onClose}
              aria-label="Tutup panel SOS darurat"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/15 hover:bg-white/25 border border-white/15 flex items-center justify-center text-white transition-colors active:scale-95 touch-manipulation shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Independent Scrollable Content */}
        <div
          data-testid="sos-modal-scroll"
          className="flex-1 min-h-0 p-4 sm:p-6 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:pb-6 overflow-y-auto overscroll-contain space-y-5 sm:space-y-6"
        >
          {/* Active Beacon Status */}
          {sosActive ? (
            <div className="rounded-2xl border border-red-500/60 bg-red-500/10 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${
                      morseLit ? 'bg-red-500 text-white' : 'bg-red-950/60 text-red-300'
                    }`}
                  >
                    <Flashlight className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-red-600 dark:text-red-400">
                      SINYAL SOS AKTIF (MORSE ··· --- ···)
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Koordinat terkunci: {currentCoords.lat.toFixed(5)},{' '}
                      {currentCoords.lng.toFixed(5)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSirenEnabled((v) => !v)}
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-red-500/40 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-500/15 inline-flex items-center gap-1.5"
                  >
                    {sirenEnabled ? (
                      <>
                        <Volume2 className="w-4 h-4" /> Peluit Aktif
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-4 h-4" /> Aktifkan Peluit
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSosActive(false);
                      setSirenEnabled(false);
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700"
                  >
                    Matikan SOS
                  </button>
                </div>
              </div>

              {/* Pre-formatted SAR Message */}
              <div className="rounded-xl bg-slate-950 text-slate-100 p-4 font-mono text-xs whitespace-pre-wrap leading-relaxed border border-slate-800">
                {sosMessage}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'Pesan SOS Disalin' : 'Salin Laporan Koordinat SOS'}
                </button>
                <a
                  href={smsHref}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-red-500/50 bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  Kirim SMS Darurat (115)
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Super-light 1-click SMS copy for 2G cellular when internet is dead */}
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                    Format Teks SMS Ringan (Sinyal 2G / Tanpa Internet)
                  </span>
                  <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400">
                    {compactSmsText.length} karakter
                  </span>
                </div>
                <p
                  data-testid="sos-compact-sms-preview"
                  className="text-[11px] font-mono text-slate-800 dark:text-slate-100 bg-white/80 dark:bg-[#0B0F14] px-2.5 py-2 rounded-lg border border-amber-500/25 break-words"
                >
                  {compactSmsText}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="sos-copy-sms-btn"
                    onClick={handleCopyCompactSms}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedSms ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiedSms
                      ? 'Koordinat SMS Disalin!'
                      : 'Salin Koordinat Terakhir (Format Teks SMS)'}
                  </button>
                  <a
                    href={smsHref}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Buka Aplikasi SMS (115)
                  </a>
                </div>
              </div>

              {/* Coordinate Lock Box */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F14] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                <div>
                  <span className="font-sans text-slate-500 dark:text-slate-400">
                    Koordinat Desimal
                  </span>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {currentCoords.lat.toFixed(6)}, {currentCoords.lng.toFixed(6)}
                  </p>
                </div>
                <div>
                  <span className="font-sans text-slate-500 dark:text-slate-400">
                    Format Radio SAR (DMS)
                  </span>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatCoordinateDMS(currentCoords.lat, true)},{' '}
                    {formatCoordinateDMS(currentCoords.lng, false)}
                  </p>
                </div>
              </div>

              {/* Emergency Condition Selection */}
              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Pilih Jenis Kondisi Darurat
                </p>
                <div className="flex flex-wrap gap-2">
                  {CONDITIONS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCondition(c)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        condition === c
                          ? 'border-red-500 bg-red-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Reporter Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sos-hiker-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Nama Pelapor (Opsional)
                  </label>
                  <input
                    id="sos-hiker-name"
                    type="text"
                    value={hikerName}
                    onChange={(e) => setHikerName(e.target.value)}
                    placeholder="Nama ketua rombongan"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sos-note"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Catatan Tambahan
                  </label>
                  <input
                    id="sos-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: Warna tenda oranye di sisi timur"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSosActive(true)}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Radio className="w-5 h-5" />
                Aktifkan Sinyal SOS &amp; Siapkan Laporan SAR
              </button>
            </div>
          )}

          {/* Official Indonesian SAR Contacts */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-red-500" />
              Kontak Darurat Resmi ({mountain.name})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <a
                href="tel:115"
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-red-500/40 flex items-center justify-between transition-colors"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">BASARNAS Nasional</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">24 Jam Bebas Pulsa</p>
                </div>
                <span className="font-mono text-sm font-bold text-red-600 dark:text-red-400">115</span>
              </a>
              <a
                href="tel:112"
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-red-500/40 flex items-center justify-between transition-colors"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">Darurat Nasional</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Layanan Terpadu</p>
                </div>
                <span className="font-mono text-sm font-bold text-red-600 dark:text-red-400">112</span>
              </a>
              <a
                href={`tel:${mountain.basecampContact.sarPhone}`}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 flex items-center justify-between transition-colors"
              >
                <div className="min-w-0 pr-2">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {mountain.basecampContact.sarOffice}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Tim Evakuasi Lokal</p>
                </div>
                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                  {mountain.basecampContact.sarPhone}
                </span>
              </a>
              <a
                href={`tel:${mountain.basecampContact.phone}`}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500/40 flex items-center justify-between transition-colors"
              >
                <div className="min-w-0 pr-2">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {mountain.basecampContact.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Pos Registrasi Jalur</p>
                </div>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                  {mountain.basecampContact.phone}
                </span>
              </a>
            </div>
          </div>

          {/* Offline Field First-Aid Reference */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F14] p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Protokol Cepat Lapangan (Tersedia Offline)
            </p>
            <p>
              <strong className="text-slate-800 dark:text-slate-200">Hipotermia:</strong> Pindahkan
              ke tenda/shelter kering, ganti pakaian basah, masukkan ke sleeping bag + emergency
              blanket, beri minuman hangat manis jika sadar penuh.
            </p>
            <p>
              <strong className="text-slate-800 dark:text-slate-200">Tersesat (STOP):</strong>{' '}
              Stop (berhenti), Think (tenang), Observe (amati patok jalur &amp; elevasi), Plan
              (kembali ke pos terakhir atau tunggu tim SAR di titik terbuka).
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200 dark:border-slate-800 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
              Catatan keselamatan: Aplikasi peta dan GPS berfungsi sebagai alat bantu navigasi. Pada
              kondisi kritis, segera hubungi BASARNAS (115) atau petugas pos melalui jaringan seluler,
              HT, atau beacon satelit.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
