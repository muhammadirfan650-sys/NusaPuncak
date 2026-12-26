import React, { useMemo, useState } from 'react';
import {
  Backpack,
  Droplets,
  Flame,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { LogisticsCategory, LogisticsItem, MountainInfo } from '../types/hiking';
import { calculateLogisticsSummary } from '../utils/hikingMath';

interface LogisticsViewProps {
  mountain: MountainInfo;
  hikersCount: number;
  durationDays: number;
  onChangeHikersCount: (count: number) => void;
  onChangeDurationDays: (days: number) => void;
  items: LogisticsItem[];
  onToggleItem: (id: string) => void;
  onUpdateQuantity: (id: string, delta: number) => void;
  onAddItem: (item: Omit<LogisticsItem, 'id' | 'packed'>) => void;
  onDeleteItem: (id: string) => void;
  onResetPreset: () => void;
}

const CATEGORIES: Array<'Semua' | LogisticsCategory> = [
  'Semua',
  'Pribadi & Pakaian',
  'Shelter & Masak',
  'Konsumsi & Air',
  'Navigasi & P3K',
];

export const LogisticsView: React.FC<LogisticsViewProps> = ({
  mountain,
  hikersCount,
  durationDays,
  onChangeHikersCount,
  onChangeDurationDays,
  items,
  onToggleItem,
  onUpdateQuantity,
  onAddItem,
  onDeleteItem,
  onResetPreset,
}) => {
  const [activeCategory, setActiveCategory] = useState<'Semua' | LogisticsCategory>('Semua');
  const [onlyUnpacked, setOnlyUnpacked] = useState(false);

  // Add-item form state
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<LogisticsCategory>('Konsumsi & Air');
  const [newScope, setNewScope] = useState<'Pribadi' | 'Kelompok'>('Pribadi');
  const [newQuantity, setNewQuantity] = useState('1');
  const [newUnit, setNewUnit] = useState('pcs');
  const [newWeightGrams, setNewWeightGrams] = useState('200');
  const [formError, setFormError] = useState<string | null>(null);

  const summary = useMemo(
    () => calculateLogisticsSummary(items, hikersCount, durationDays, mountain.elevationM),
    [items, hikersCount, durationDays, mountain.elevationM]
  );

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (activeCategory !== 'Semua' && item.category !== activeCategory) return false;
      if (onlyUnpacked && item.packed) return false;
      return true;
    });
  }, [items, activeCategory, onlyUnpacked]);

  const handleCreateItem = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    const qty = Number(newQuantity);
    const weight = Number(newWeightGrams);

    if (!trimmed) {
      setFormError('Nama perlengkapan atau logistik wajib diisi.');
      return;
    }
    if (!Number.isFinite(qty) || qty < 1) {
      setFormError('Jumlah harus minimal 1.');
      return;
    }
    if (!Number.isFinite(weight) || weight <= 0) {
      setFormError('Berat satuan (gram) harus lebih dari 0.');
      return;
    }

    onAddItem({
      name: trimmed,
      category: newCategory,
      scope: newScope,
      quantity: Math.round(qty),
      unit: newUnit.trim() || 'pcs',
      weightGrams: Math.round(weight),
      essential: false,
    });
    setNewName('');
    setNewQuantity('1');
    setNewWeightGrams('200');
    setFormError(null);
  };

  const perHikerCarryKg = Number(
    (summary.personalWeightKg + summary.teamWeightPerHikerKg).toFixed(2)
  );
  const progressPct =
    summary.totalCount > 0 ? Math.round((summary.packedCount / summary.totalCount) * 100) : 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header & Expedition Sizing */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3.5 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Manajemen Logistik · {mountain.name}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {mountain.mainRoute} · Beban carrier, kebutuhan air &amp; kalori, serta checklist perlengkapan wajib
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
          <div className="flex items-center justify-between sm:justify-start gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821]">
            <span className="text-xs text-slate-500 dark:text-slate-400">Tim:</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeHikersCount(Math.max(1, hikersCount - 1))}
                aria-label="Kurangi jumlah pendaki"
                className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center justify-center text-slate-700 dark:text-slate-200 transition-all duration-150 active:scale-90 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-sm font-semibold tabular-nums w-6 text-center text-slate-900 dark:text-slate-100">
                {hikersCount}
              </span>
              <button
                type="button"
                onClick={() => onChangeHikersCount(Math.min(10, hikersCount + 1))}
                aria-label="Tambah jumlah pendaki"
                className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center justify-center text-slate-700 dark:text-slate-200 transition-all duration-150 active:scale-90 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-start gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821]">
            <span className="text-xs text-slate-500 dark:text-slate-400">Durasi:</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeDurationDays(Math.max(1, durationDays - 1))}
                aria-label="Kurangi durasi hari"
                className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center justify-center text-slate-700 dark:text-slate-200 transition-all duration-150 active:scale-90 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-sm font-semibold tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">
                {durationDays}H
              </span>
              <button
                type="button"
                onClick={() => onChangeDurationDays(Math.min(5, durationDays + 1))}
                aria-label="Tambah durasi hari"
                className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center justify-center text-slate-700 dark:text-slate-200 transition-all duration-150 active:scale-90 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetPreset}
            className="col-span-2 sm:col-span-1 min-h-[42px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-[#111821] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.98] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Preset
          </button>
        </div>
      </div>

      {/* 2x2 Mobile / 4-Column Desktop Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-3.5 sm:p-5">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 gap-1">
            <span className="truncate">Beban / Orang</span>
            <Backpack className="w-4 h-4 text-emerald-500 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5 sm:mt-2">
            {perHikerCarryKg} kg
          </p>
          <p
            className={`text-[11px] sm:text-xs font-medium mt-1 ${
              summary.loadStatus === 'Berat'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {summary.loadStatus} · Tim {summary.totalWeightKg} kg
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-3.5 sm:p-5">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 gap-1">
            <span className="truncate">Progres Kemas</span>
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
              {progressPct}%
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5 sm:mt-2">
            {summary.packedCount} / {summary.totalCount}
          </p>
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] mt-2 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1.5 truncate">
            {summary.essentialRemaining === 0
              ? 'Semua wajib siap'
              : `${summary.essentialRemaining} wajib belum siap`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-3.5 sm:p-5">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 gap-1">
            <span className="truncate">Target Air Tim</span>
            <Droplets className="w-4 h-4 text-sky-500 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5 sm:mt-2">
            {summary.recommendedWaterLitersTotal} L
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1">
            {hikersCount} pendaki · {durationDays} hari
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-3.5 sm:p-5">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 gap-1">
            <span className="truncate">Energi Harian</span>
            <Flame className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5 sm:mt-2">
            {summary.recommendedCaloriesPerHikerPerDay.toLocaleString('id-ID')} <span className="text-xs font-normal">kkal</span>
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            Per orang · {mountain.elevationM} mdpl
          </p>
        </div>
      </div>

      {/* Main Split: Checklist + Add Item Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Cols: Filterable Packing Checklist */}
        <section className="lg:col-span-8 rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-[#0B0F14] border border-slate-200/80 dark:border-white/[0.07] overflow-x-auto no-scrollbar">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all duration-150 cursor-pointer ${
                    activeCategory === cat
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={onlyUnpacked}
                onChange={(e) => setOnlyUnpacked(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-600"
              />
              Belum dikemas saja
            </label>
          </div>

          {visibleItems.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Tidak ada item pada kategori filter ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {visibleItems.map((item) => {
                const totalGrams = item.weightGrams * item.quantity;
                return (
                  <div
                    key={item.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <label className="flex items-start gap-3 cursor-pointer min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={item.packed}
                        onChange={() => onToggleItem(item.id)}
                        className="mt-1 w-4 h-4 rounded accent-emerald-600 shrink-0"
                      />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold transition-all duration-150 ${
                            item.packed
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {item.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.category} · {item.scope}
                          {item.essential ? ' · Wajib' : ''}
                        </p>
                      </div>
                    </label>

                    <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4 pl-7 sm:pl-0 shrink-0">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.id, -1)}
                          aria-label={`Kurangi jumlah ${item.name}`}
                          className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg border border-slate-200/90 dark:border-white/[0.1] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-all duration-150 active:scale-90 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono text-xs font-semibold tabular-nums min-w-[54px] text-center text-slate-800 dark:text-slate-200">
                          {item.quantity} {item.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.id, 1)}
                          aria-label={`Tambah jumlah ${item.name}`}
                          className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg border border-slate-200/90 dark:border-white/[0.1] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-all duration-150 active:scale-90 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300 w-16 text-right">
                        {totalGrams >= 1000
                          ? `${(totalGrams / 1000).toFixed(2)} kg`
                          : `${totalGrams} g`}
                      </span>

                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        aria-label={`Hapus ${item.name}`}
                        className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right 4 Cols: Add Custom Logistics Form */}
        <section className="lg:col-span-4 rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111821] p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Tambah Logistik / Perlengkapan
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Item tersimpan otomatis secara lokal untuk {mountain.name}
          </p>

          <form onSubmit={handleCreateItem} className="mt-4 space-y-3.5" noValidate>
            <div>
              <label
                htmlFor="logistics-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Nama Item
              </label>
              <input
                id="logistics-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Kopi Sachet, Gaiter, Matras Foil"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="logistics-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Kategori
                </label>
                <select
                  id="logistics-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as LogisticsCategory)}
                  className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {CATEGORIES.filter((c) => c !== 'Semua').map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="logistics-scope"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Tipe Beban
                </label>
                <select
                  id="logistics-scope"
                  value={newScope}
                  onChange={(e) => setNewScope(e.target.value as 'Pribadi' | 'Kelompok')}
                  className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="Pribadi">Pribadi</option>
                  <option value="Kelompok">Kelompok</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="logistics-qty"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Jumlah
                </label>
                <input
                  id="logistics-qty"
                  type="number"
                  min={1}
                  value={newQuantity}
                  onChange={(e) => setNewQuantity(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label
                  htmlFor="logistics-unit"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Satuan
                </label>
                <input
                  id="logistics-unit"
                  type="text"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label
                  htmlFor="logistics-weight"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Berat (g)
                </label>
                <input
                  id="logistics-weight"
                  type="number"
                  min={1}
                  value={newWeightGrams}
                  onChange={(e) => setNewWeightGrams(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
            >
              Tambahkan ke Daftar
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
