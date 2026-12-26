import React, { useState } from 'react';
import { Download, Share, X, WifiOff } from 'lucide-react';
import { usePWAInstall, useOnlineStatus } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { canInstall, isIOS, isInstalled, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (canInstall ? void promptInstall() : setShowIOSGuide(true))}
        data-testid="pwa-install-btn"
        className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition-colors cursor-pointer"
        title="Pasang MountBlanc agar tetap bisa dibuka saat Mode Pesawat"
      >
        {canInstall ? <Download className="w-3.5 h-3.5" /> : <Share className="w-3.5 h-3.5" />}
        <span className="hidden xl:inline">Pasang App</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 h-[100dvh] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-hidden overscroll-none"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Pasang MountBlanc di iOS
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Tutup panduan pasang iOS"
                className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Agar MountBlanc dapat dibuka penuh saat HP dalam Mode Pesawat atau area blank spot:
            </p>
            <ol className="text-xs text-slate-700 dark:text-slate-200 space-y-2 list-decimal list-inside">
              <li>Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah Safari.</li>
              <li>Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</li>
              <li>Ketuk <strong>Tambah</strong> — ikon MountBlanc siap dipakai offline.</li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="pwa-offline-banner"
      className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-950/95 text-amber-200 border border-amber-500/40 shadow-xl text-xs font-medium backdrop-blur-md"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Mode Pesawat / Offline — Peta Topo Lokal & GPS Aktif</span>
    </div>
  );
};
