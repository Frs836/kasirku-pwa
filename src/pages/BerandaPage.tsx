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
  const todaySales = data.sales.filter((s) => s.status === 'PAID' && s.createdAt.startsWith(todayStr));
  const todayOmzet = todaySales.reduce((sum, s) => sum + s.netTotal, 0);
  const todayProfit = todaySales.reduce((sum, s) => sum + (s.netTotal - s.cogsTotal - s.mdrFee), 0);
  const avgBill = todaySales.length > 0 ? Math.round(todayOmzet / todaySales.length) : 0;
  const lowStockProducts = data.products.filter((p) => p.currentStockBase <= p.minStockBase);
  const pendingOutbox = data.outbox.filter((o) => !o.synced).length;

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
              data.supabase.url ? 'bg-[#EAF6F0] text-[#147D4B]' : 'bg-white text-[#3A4252] border border-[#E3E6EC]'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${data.supabase.url ? 'bg-[#147D4B]' : 'bg-[#646D7E]'}`} />
            {data.supabase.url ? 'Supabase Terhubung' : 'Mode Lokal'}
          </span>
        </div>
      </div>

      {/* Hero Omzet Card (Swagat Mobile-Inspired Gradient + Sparkline) */}
      <div
        className="relative overflow-hidden rounded-2xl p-5 text-white shadow-sm"
        style={{ background: 'linear-gradient(135deg, var(--brand) 0%, var(--brand-dark) 100%)' }}
      >
        <div className="relative z-10 flex items-start justify-between">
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

        {/* Subtle Decorative Sparkline Wave */}
        <svg viewBox="0 0 320 48" className="mt-3 h-10 w-full opacity-80" preserveAspectRatio="none">
          <defs>
            <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0 38 Q 45 28, 85 32 T 165 20 T 245 24 T 320 6 L 320 48 L 0 48 Z"
            fill="url(#sparkFill)"
          />
          <path
            d="M0 38 Q 45 28, 85 32 T 165 20 T 245 24 T 320 6"
            fill="none"
            stroke="#F59E0B"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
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
              <p className="text-xs opacity-80">Input belanjaan, tahan pesanan, atau scan barcode</p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5" />
        </button>
      )}

      {/* Role-Aware Quick Links */}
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
              <p className="text-xs text-[#646D7E]">Laba rugi, shift & dropdown order</p>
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
