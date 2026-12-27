import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock,
  Lock,
  Package,
  PauseCircle,
  Settings,
  ShoppingCart,
  TrendingUp,
  Unlock,
} from 'lucide-react';
import { canAccessTab, canViewFinance } from '../lib/auth';
import { formatRupiah } from '../lib/math';
import type { AppData, AppUser, RoleId, ShiftRecord, TabId } from '../types';

interface Props {
  data: AppData;
  currentUser: AppUser;
  activeRole: RoleId;
  activeShift: ShiftRecord | null;
  onNavigate: (tab: TabId) => void;
  onOpenShiftClick: () => void;
  onCloseShiftClick: () => void;
}

export function BerandaPage({
  data,
  currentUser,
  activeRole,
  activeShift,
  onNavigate,
  onOpenShiftClick,
  onCloseShiftClick,
}: Props) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const paidSales = data.sales.filter((s) => s.status === 'PAID');
  const todaySales = paidSales.filter((s) => s.createdAt.startsWith(todayStr));
  const todayOmzet = todaySales.reduce((sum, s) => sum + s.netTotal, 0);
  const todayProfit = todaySales.reduce((sum, s) => sum + (s.netTotal - s.cogsTotal - s.mdrFee), 0);
  const avgBill = todaySales.length > 0 ? Math.round(todayOmzet / todaySales.length) : 0;
  const lowStockProducts = data.products.filter((p) => p.currentStockBase <= p.minStockBase);
  const pendingOutbox = data.outbox.filter((o) => !o.synced).length;

  // Real 7-day trend bars
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('id-ID', { weekday: 'short' });
    const omzet = paidSales
      .filter((s) => s.createdAt.startsWith(key))
      .reduce((sum, s) => sum + s.netTotal, 0);
    return { key, label, omzet };
  });
  const max7Day = Math.max(1, ...last7Days.map((d) => d.omzet));

  // Top 5 products by revenue
  const topProductsMap = new Map<string, { name: string; qty: number; rev: number }>();
  for (const s of paidSales) {
    for (const it of s.items) {
      const prev = topProductsMap.get(it.productId) || { name: it.productName, qty: 0, rev: 0 };
      prev.qty += it.qtyUnit * it.conversionToBase;
      prev.rev += it.qtyUnit * it.sellPriceUnit;
      topProductsMap.set(it.productId, prev);
    }
  }
  const topProducts = Array.from(topProductsMap.values())
    .sort((a, b) => b.rev - a.rev)
    .slice(0, 5);

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 pb-24 md:pb-8">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-[#646D7E]">
            Halo, <strong className="text-[#141821]">{currentUser.displayName}</strong> ({activeRole.toUpperCase()})
          </p>
          <h1 className="text-lg font-bold tracking-tight text-[#141821]">{data.config.storeName}</h1>
        </div>
        <div className="flex items-center gap-2">
          {pendingOutbox > 0 && (
            <span className="rounded-full bg-[#FEF5E7] px-2.5 py-1 text-[11px] font-semibold text-[#A15C07]">
              {pendingOutbox} antrean sync
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              data.supabase.url ? 'bg-[#EAF6F0] text-[#147D4B]' : 'border border-[#E3E6EC] bg-white text-[#3A4252]'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${data.supabase.url ? 'bg-[#147D4B]' : 'bg-[#646D7E]'}`} />
            {data.supabase.url ? 'Supabase Terhubung' : 'Mode Lokal'}
          </span>
        </div>
      </div>

      {/* Hero Omzet Card + Real 7-Day Mini Bar Chart */}
      <div
        className="relative overflow-hidden rounded-2xl p-5 text-white shadow-sm"
        style={{ background: 'linear-gradient(135deg, var(--brand) 0%, var(--brand-dark) 100%)' }}
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-white/80">Penjualan Hari Ini</p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums">
              {formatRupiah(todayOmzet)}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF6F0] px-2.5 py-1 text-xs font-bold text-[#147D4B]">
            <TrendingUp className="h-3.5 w-3.5" />
            {todaySales.length} order
          </span>
        </div>

        {/* Real 7-day bar chart */}
        <div className="mt-4 grid grid-cols-7 items-end gap-2">
          {last7Days.map((d) => {
            const pct = Math.max(8, Math.round((d.omzet / max7Day) * 100));
            return (
              <div key={d.key} className="flex flex-col items-center gap-1">
                <div className="flex h-12 w-full items-end">
                  <div
                    className="w-full rounded-t bg-[#F59E0B] transition-all"
                    style={{ height: `${d.omzet > 0 ? pct : 10}%`, opacity: d.omzet > 0 ? 1 : 0.3 }}
                    title={`${d.label}: ${formatRupiah(d.omzet)}`}
                  />
                </div>
                <span className="text-[10px] text-white/75">{d.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2x2 KPI Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E3E6EC] bg-white p-3.5">
          <div className="flex items-center gap-2 text-xs text-[#646D7E]">
            <ShoppingCart className="h-3.5 w-3.5 text-[#7A1C2C]" />
            <span>Transaksi</span>
          </div>
          <p className="mt-1.5 text-lg font-bold text-[#141821] tabular-nums">{todaySales.length}</p>
        </div>

        <div className="rounded-xl border border-[#E3E6EC] bg-white p-3.5">
          <div className="flex items-center gap-2 text-xs text-[#646D7E]">
            <BarChart3 className="h-3.5 w-3.5 text-[#147D4B]" />
            <span>{canViewFinance(activeRole) ? 'Est. Laba' : 'Rata-rata'}</span>
          </div>
          <p className="mt-1.5 text-lg font-bold text-[#141821] tabular-nums">
            {formatRupiah(canViewFinance(activeRole) ? todayProfit : avgBill)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E3E6EC] bg-white p-3.5">
          <div className="flex items-center gap-2 text-xs text-[#646D7E]">
            <PauseCircle className="h-3.5 w-3.5 text-[#A15C07]" />
            <span>Tertahan</span>
          </div>
          <p className="mt-1.5 text-lg font-bold text-[#141821] tabular-nums">{data.heldOrders.length}</p>
        </div>

        <div className="rounded-xl border border-[#E3E6EC] bg-white p-3.5">
          <div className="flex items-center gap-2 text-xs text-[#646D7E]">
            <Package className="h-3.5 w-3.5 text-[#3A4252]" />
            <span>Stok Tipis</span>
          </div>
          <p className={`mt-1.5 text-lg font-bold tabular-nums ${lowStockProducts.length > 0 ? 'text-[#A15C07]' : 'text-[#141821]'}`}>
            {lowStockProducts.length} item
          </p>
        </div>
      </div>

      {/* Banner Status Shift Aktif */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${
          activeShift ? 'border-[#BCE3CE] bg-[#EAF6F0]' : 'border-[#F3D9B1] bg-[#FEF5E7]'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              activeShift ? 'bg-[#147D4B] text-white' : 'bg-[#A15C07] text-white'
            }`}
          >
            {activeShift ? <Unlock className="h-4.5 w-4.5" /> : <Clock className="h-4.5 w-4.5" />}
          </div>
          <div>
            <p className="text-sm font-bold text-[#141821]">
              {activeShift ? `Shift Aktif: ${activeShift.cashierName}` : 'Belum Ada Shift Kasir Dibuka'}
            </p>
            {activeShift ? (
              <p className="text-xs text-[#3A4252]">
                Buka {new Date(activeShift.openedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} • Modal{' '}
                <strong className="tabular-nums">{formatRupiah(activeShift.openingCash)}</strong>
                {activeShift.openingNote ? ` • "${activeShift.openingNote}"` : ''}
              </p>
            ) : (
              <p className="text-xs text-[#A15C07]">Buka shift kasir terlebih dahulu sebelum melayani transaksi.</p>
            )}
          </div>
        </div>
        {canAccessTab(activeRole, 'kasir') && (
          activeShift ? (
            <button
              onClick={onCloseShiftClick}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#B42318]/30 bg-white px-3 text-xs font-bold text-[#B42318] hover:bg-[#FDECEC]"
            >
              <Lock className="h-3.5 w-3.5" /> Tutup Shift
            </button>
          ) : (
            <button
              onClick={onOpenShiftClick}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#147D4B] px-3.5 text-xs font-bold text-white hover:opacity-95"
            >
              <Unlock className="h-3.5 w-3.5" /> Buka Shift
            </button>
          )
        )}
      </div>

      {/* Primary CTA */}
      {canAccessTab(activeRole, 'kasir') && (
        <button
          onClick={() => onNavigate('kasir')}
          className="flex w-full items-center justify-between rounded-xl bg-[#F59E0B] px-4 py-3.5 text-left font-bold text-[#141821] shadow-xs transition hover:brightness-95 active:scale-[0.99]"
        >
          <div className="flex items-center gap-3">
            <ShoppingCart className="h-5 w-5" />
            <div>
              <p className="text-sm font-bold">Mulai Transaksi Kasir</p>
              <p className="text-xs opacity-80">Input belanjaan, diskon, tahan pesanan, atau scan barcode</p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5" />
        </button>
      )}

      {/* Top Produk Terlaris & Quick Links */}
      {topProducts.length > 0 && (
        <div className="rounded-xl border border-[#E3E6EC] bg-white p-4">
          <p className="mb-2.5 text-sm font-bold text-[#141821]">Produk Terlaris</p>
          <div className="divide-y divide-[#E3E6EC]">
            {topProducts.map((tp, idx) => (
              <div key={tp.name} className="flex items-center justify-between py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#F6F7F9] font-bold text-[#3A4252]">
                    {idx + 1}
                  </span>
                  <span className="font-semibold text-[#141821]">{tp.name}</span>
                </div>
                <span className="text-[#3A4252] tabular-nums">
                  {tp.qty} pcs • <strong>{formatRupiah(tp.rev)}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {canAccessTab(activeRole, 'stok') && (
          <button
            onClick={() => onNavigate('stok')}
            className="flex items-center gap-3 rounded-xl border border-[#E3E6EC] bg-white p-3.5 text-left transition hover:border-[#C5CBD6]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F6F7F9] text-[#3A4252]">
              <Package className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#141821]">Stok & Mutasi</p>
              <p className="text-xs text-[#646D7E]">{data.products.length} produk • opname & restock</p>
            </div>
          </button>
        )}

        {canAccessTab(activeRole, 'laporan') && (
          <button
            onClick={() => onNavigate('laporan')}
            className="flex items-center gap-3 rounded-xl border border-[#E3E6EC] bg-white p-3.5 text-left transition hover:border-[#C5CBD6]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F6F7F9] text-[#3A4252]">
              <BarChart3 className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#141821]">Laporan & Detail Order</p>
              <p className="text-xs text-[#646D7E]">Filter periode, CSV & void order</p>
            </div>
          </button>
        )}

        {canAccessTab(activeRole, 'pengaturan') && (
          <button
            onClick={() => onNavigate('pengaturan')}
            className="flex items-center gap-3 rounded-xl border border-[#E3E6EC] bg-white p-3.5 text-left transition hover:border-[#C5CBD6]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F6F7F9] text-[#3A4252]">
              <Settings className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#141821]">Pengaturan & Akun</p>
              <p className="text-xs text-[#646D7E]">Profil toko, user role & Supabase</p>
            </div>
          </button>
        )}
      </div>

      {/* Low Stock Alert */}
      {lowStockProducts.length > 0 && (
        <div className="rounded-xl border border-[#F3D9B1] bg-[#FEF5E7] p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#A15C07]">
            <AlertTriangle className="h-4 w-4" />
            <span>{lowStockProducts.length} produk stok menipis</span>
          </div>
          <div className="mt-2 space-y-1">
            {lowStockProducts.slice(0, 4).map((p) => (
              <div key={p.productId} className="flex items-center justify-between text-xs text-[#3A4252]">
                <span>{p.name}</span>
                <span className="font-semibold tabular-nums">
                  Sisa {p.currentStockBase} {p.baseUnit}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
