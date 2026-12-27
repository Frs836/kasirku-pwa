import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { BarChart3, Bell, ChevronDown, Home, LogOut, Package, Settings, ShoppingCart } from 'lucide-react';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { CloseShiftModal, OpenShiftModal } from './components/ShiftModal';
import { canAccessTab } from './lib/auth';
import { computeBrandTokens, formatRupiah } from './lib/math';
import { fetchUsersFromSupabase, loadAppData, pullAllFromSupabase, pushOutboxToSupabase, resetAllOrdersInSupabase, saveAppData, upsertUserToSupabase } from './lib/storage';
import { BerandaPage } from './pages/BerandaPage';
import { KasirPage } from './pages/KasirPage';
import { LaporanPage } from './pages/LaporanPage';
import { LoginPage } from './pages/LoginPage';
import { PengaturanPage } from './pages/PengaturanPage';
import { StokPage } from './pages/StokPage';
import type {
  AppData,
  AppUser,
  CartLine,
  ExpenseRecord,
  NotificationItem,
  Product,
  RoleId,
  SaleRecord,
  ShiftRecord,
  StoreConfig,
  SupabaseSettings,
  TabId,
} from './types';

const ALL_NAV_ITEMS: { id: TabId; label: string; icon: typeof Home }[] = [
  { id: 'beranda', label: 'Beranda', icon: Home },
  { id: 'kasir', label: 'Kasir', icon: ShoppingCart },
  { id: 'stok', label: 'Stok', icon: Package },
  { id: 'laporan', label: 'Laporan', icon: BarChart3 },
  { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
];

export function App() {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<TabId>('beranda');
  const [showOpenShift, setShowOpenShift] = useState(false);
  const [showCloseShift, setShowCloseShift] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showRoleMenu, setShowRoleMenu] = useState(false);

  useEffect(() => {
    saveAppData(data);
  }, [data]);

  // Dynamic white-label branding: theme colors, page title, favicon, and apple-touch-icon
  useEffect(() => {
    const tokens = computeBrandTokens(data.config.brandColorHex);
    const root = document.documentElement;
    root.style.setProperty('--brand', tokens.primary);
    root.style.setProperty('--brand-deep', tokens.deep);
    root.style.setProperty('--brand-dark', tokens.dark);
    root.style.setProperty('--brand-tint', tokens.tint);
    root.style.setProperty('--brand-on', tokens.onPrimary);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', tokens.primary);

    document.title = data.config.storeName || 'POS & Laporan Toko';
    const logoSrc = data.config.logoPublicUrl || data.config.logoDataUrl;
    if (logoSrc) {
      const favicon = document.getElementById('app-favicon') as HTMLLinkElement | null;
      const appleIcon = document.getElementById('app-apple-icon') as HTMLLinkElement | null;
      if (favicon) favicon.href = logoSrc;
      if (appleIcon) appleIcon.href = logoSrc;
    }
  }, [data.config.brandColorHex, data.config.storeName, data.config.logoPublicUrl, data.config.logoDataUrl]);

  const pushingRef = useRef(false);

  const syncFromCloud = useCallback(async (url: string, anonKey: string, outletId: string) => {
    if (!url.trim() || !anonKey.trim()) return;
    const [remoteUsers, snapshot] = await Promise.all([
      fetchUsersFromSupabase({ url, anonKey }),
      pullAllFromSupabase({ url, anonKey }, outletId),
    ]);
    setData((prev) => {
      const nextSales = snapshot ? snapshot.sales : prev.sales;
      // Deduplicate shifts by shiftId (prefer CLOSED over OPEN in case older rows used `-CLOSED` suffix)
      const shiftMap = new Map<string, ShiftRecord>();
      for (const sh of snapshot ? snapshot.shifts : prev.shifts) {
        const existing = shiftMap.get(sh.shiftId);
        if (!existing || (existing.status === 'OPEN' && sh.status === 'CLOSED')) {
          shiftMap.set(sh.shiftId, sh);
        }
      }
      // Also preserve local CLOSED status if a close-shift outbox item is still pending sync
      const pendingClosedShiftIds = new Set(
        prev.outbox
          .filter((o) => !o.synced && o.entityType === 'shift' && o.payload.status === 'CLOSED')
          .map((o) => String(o.payload.shiftId || ''))
      );
      const nextShifts = Array.from(shiftMap.values()).map((sh) => {
        if (pendingClosedShiftIds.has(sh.shiftId) && sh.status === 'OPEN') {
          const localClosed = prev.shifts.find((ls) => ls.shiftId === sh.shiftId && ls.status === 'CLOSED');
          return localClosed || sh;
        }
        return sh;
      });
      const nextExpenses = snapshot ? snapshot.expenses : prev.expenses;
      const nextNotifs = snapshot ? snapshot.notifications : prev.notifications;

      // Preserve only local sales that are still pending in outbox (unsynced)
      const pendingSaleUuids = new Set(
        prev.outbox.filter((o) => !o.synced && o.entityType === 'sale').map((o) => o.clientUuid)
      );
      const remoteUuids = new Set(nextSales.map((s) => s.clientUuid));
      const localPendingSales = prev.sales.filter(
        (s) => pendingSaleUuids.has(s.clientUuid) && !remoteUuids.has(s.clientUuid)
      );

      // Preserve existing local/public logo & QRIS URLs if cloud response returned empty values
      const mergedConfig = snapshot?.configPatch
        ? {
            ...prev.config,
            ...snapshot.configPatch,
            logoPublicUrl: snapshot.configPatch.logoPublicUrl || prev.config.logoPublicUrl,
            qrisImagePublicUrl: snapshot.configPatch.qrisImagePublicUrl || prev.config.qrisImagePublicUrl,
            logoDataUrl: prev.config.logoDataUrl,
            qrisImageDataUrl: prev.config.qrisImageDataUrl,
          }
        : prev.config;

      return {
        ...prev,
        users: remoteUsers && remoteUsers.length > 0 ? remoteUsers : prev.users,
        sales: [...localPendingSales, ...nextSales],
        shifts: nextShifts,
        expenses: nextExpenses,
        notifications: nextNotifs,
        config: mergedConfig,
      };
    });
  }, []);

  // Initial pull on startup / Supabase config change
  useEffect(() => {
    void syncFromCloud(data.supabase.url, data.supabase.anonKey, data.config.outletId);
  }, [data.supabase.url, data.supabase.anonKey, data.config.outletId, syncFromCloud]);

  // Auto-push outbox whenever there are unsynced items
  useEffect(() => {
    const hasPending = data.outbox.some((o) => !o.synced);
    if (!hasPending || !data.supabase.url.trim() || !data.supabase.anonKey.trim() || pushingRef.current) {
      return;
    }
    const timer = window.setTimeout(async () => {
      pushingRef.current = true;
      try {
        const res = await pushOutboxToSupabase(data.supabase, data.config.outletId, data.outbox);
        if (res.syncedIds.length > 0) {
          setData((prev) => ({
            ...prev,
            outbox: prev.outbox.map((o) =>
              res.syncedIds.includes(o.clientUuid) ? { ...o, synced: true } : o
            ),
          }));
        }
      } finally {
        pushingRef.current = false;
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [data.outbox, data.supabase, data.config.outletId]);

  // Supabase Realtime subscription for live cross-device sync (sales, shifts, expenses, config, notifications)
  useEffect(() => {
    if (!data.supabase.url.trim() || !data.supabase.anonKey.trim()) return;
    const client = createClient(data.supabase.url.trim(), data.supabase.anonKey.trim());
    const triggerPull = () => {
      void syncFromCloud(data.supabase.url, data.supabase.anonKey, data.config.outletId);
    };
    const channel = client
      .channel('kasirku-live-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, triggerPull)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shifts' }, triggerPull)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, triggerPull)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_config' }, triggerPull)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, triggerPull)
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [data.supabase.url, data.supabase.anonKey, data.config.outletId, syncFromCloud]);

  const currentUser = data.users.find((u) => u.userId === data.activeUserId && u.isActive) || null;
  const activeRole: RoleId | null =
    currentUser && data.activeRole && currentUser.roles.includes(data.activeRole)
      ? data.activeRole
      : currentUser?.roles[0] || null;

  const activeShift = data.shifts.find((s) => s.status === 'OPEN') || null;
  const unreadNotifCount = data.notifications.filter((n) => !n.isRead).length;
  const logoSrc = data.config.logoPublicUrl || data.config.logoDataUrl;

  const pushLocalNotification = (notif: Omit<NotificationItem, 'id' | 'isRead' | 'createdAt'>): NotificationItem => ({
    ...notif,
    id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    isRead: false,
    createdAt: new Date().toISOString(),
  });

  const handleLoginSuccess = (user: AppUser, initialRole: RoleId) => {
    setData((prev) => ({
      ...prev,
      activeUserId: user.userId,
      activeRole: initialRole,
    }));
    setActiveTab('beranda');
  };

  const handleLogout = () => {
    setData((prev) => ({ ...prev, activeUserId: null, activeRole: null }));
    setShowRoleMenu(false);
  };

  const handleSwitchRole = (role: RoleId) => {
    setData((prev) => ({ ...prev, activeRole: role }));
    setShowRoleMenu(false);
    if (!canAccessTab(role, activeTab)) {
      setActiveTab('beranda');
    }
  };

  const handleOpenShift = (openingCash: number, openingNote: string) => {
    if (!currentUser) return;
    const shift: ShiftRecord = {
      shiftId: `SHIFT-${Date.now()}`,
      cashierUserId: currentUser.userId,
      cashierName: currentUser.displayName,
      openingCash,
      openingNote,
      expectedCash: openingCash,
      closingCash: null,
      variance: null,
      closingNote: '',
      status: 'OPEN',
      openedAt: new Date().toISOString(),
      closedAt: null,
    };
    const notif = pushLocalNotification({
      category: 'SHIFT_OPEN',
      title: `Shift Dibuka — ${currentUser.displayName}`,
      body: `Modal awal: ${formatRupiah(openingCash)}${openingNote ? ` • "${openingNote}"` : ''}`,
    });
    setData((prev) => ({
      ...prev,
      shifts: [shift, ...prev.shifts],
      notifications: [notif, ...prev.notifications].slice(0, 100),
      outbox: [
        {
          clientUuid: shift.shiftId,
          entityType: 'shift',
          payload: shift as unknown as Record<string, unknown>,
          createdAt: shift.openedAt,
        },
        ...prev.outbox,
      ],
    }));
    setShowOpenShift(false);
  };

  const handleCloseShift = (closingCash: number, expectedCash: number, closingNote: string) => {
    if (!activeShift || !currentUser) return;
    const closedAt = new Date().toISOString();
    const variance = closingCash - expectedCash;
    const updatedShift: ShiftRecord = {
      ...activeShift,
      expectedCash,
      closingCash,
      variance,
      closingNote,
      status: 'CLOSED',
      closedAt,
    };
    const notif = pushLocalNotification({
      category: 'SHIFT_CLOSE',
      title: `Shift Ditutup — ${currentUser.displayName}`,
      body: `Expected: ${formatRupiah(expectedCash)} • Fisik: ${formatRupiah(closingCash)} • Selisih: ${formatRupiah(variance)}${closingNote ? ` • "${closingNote}"` : ''}`,
    });
    setData((prev) => ({
      ...prev,
      shifts: prev.shifts.map((s) => (s.shiftId === activeShift.shiftId ? updatedShift : s)),
      notifications: [notif, ...prev.notifications].slice(0, 100),
      auditLogs: [
        {
          id: `LOG-${Date.now()}`,
          actorUserId: currentUser.userId,
          actorName: currentUser.displayName,
          action: 'CLOSE_SHIFT',
          entityType: 'shift',
          entityId: activeShift.shiftId,
          detail: `Variance ${variance} • ${closingNote}`,
          createdAt: closedAt,
        },
        ...prev.auditLogs,
      ],
      outbox: [
        {
          clientUuid: `${activeShift.shiftId}-CLOSED`,
          entityType: 'shift',
          payload: updatedShift as unknown as Record<string, unknown>,
          createdAt: closedAt,
        },
        ...prev.outbox.filter(
          (o) => !(o.entityType === 'shift' && String(o.payload.shiftId || '') === activeShift.shiftId)
        ),
      ],
    }));
    setShowCloseShift(false);
  };

  const handleCompleteSale = (sale: SaleRecord) => {
    if (!currentUser) return;
    const itemSummary = sale.items.map((it) => `${it.qtyUnit}x ${it.productName}`).slice(0, 3).join(', ');
    const notif = pushLocalNotification({
      category: 'SALE',
      title: `Transaksi Baru — ${formatRupiah(sale.netTotal)}`,
      body: `Metode: ${sale.paymentMethod} • Kasir: ${sale.cashierName} • ${itemSummary}`,
    });
    setData((prev) => {
      const newMovements = [...prev.stockMovements];
      const nextProducts = prev.products.map((p) => {
        const usedBase = sale.items
          .filter((it) => it.productId === p.productId)
          .reduce((sum, it) => sum + it.qtyUnit * it.conversionToBase, 0);
        if (usedBase <= 0) return p;
        const after = p.currentStockBase - usedBase;
        newMovements.unshift({
          id: `MOV-${Date.now()}-${p.productId}`,
          productId: p.productId,
          productName: p.name,
          type: 'SALE',
          qtyBaseDelta: -usedBase,
          stockAfterBase: after,
          unitCostBase: p.wacCostBase,
          wacAfterBase: p.wacCostBase,
          actorName: currentUser.displayName,
          note: `Penjualan ${sale.saleId}`,
          createdAt: sale.createdAt,
        });
        return { ...p, currentStockBase: after };
      });
      return {
        ...prev,
        products: nextProducts,
        sales: [sale, ...prev.sales],
        stockMovements: newMovements,
        notifications: [notif, ...prev.notifications].slice(0, 100),
        outbox: [
          {
            clientUuid: sale.clientUuid,
            entityType: 'sale',
            payload: sale as unknown as Record<string, unknown>,
            createdAt: sale.createdAt,
          },
          ...prev.outbox,
        ],
      };
    });
  };

  const handleVoidSale = (saleId: string, reason: string, approverName: string) => {
    if (!currentUser) return;
    const now = new Date().toISOString();
    setData((prev) => {
      const target = prev.sales.find((s) => s.saleId === saleId);
      if (!target || target.status === 'VOID') return prev;
      const newMovements = [...prev.stockMovements];
      const nextProducts = prev.products.map((p) => {
        const retBase = target.items
          .filter((it) => it.productId === p.productId)
          .reduce((sum, it) => sum + it.qtyUnit * it.conversionToBase, 0);
        if (retBase <= 0) return p;
        const after = p.currentStockBase + retBase;
        newMovements.unshift({
          id: `MOV-${Date.now()}-${p.productId}`,
          productId: p.productId,
          productName: p.name,
          type: 'VOID_IN',
          qtyBaseDelta: retBase,
          stockAfterBase: after,
          unitCostBase: p.wacCostBase,
          wacAfterBase: p.wacCostBase,
          actorName: approverName,
          note: `Void ${saleId}: ${reason}`,
          createdAt: now,
        });
        return { ...p, currentStockBase: after };
      });
      return {
        ...prev,
        products: nextProducts,
        stockMovements: newMovements,
        sales: prev.sales.map((s) =>
          s.saleId === saleId
            ? { ...s, status: 'VOID', voidReason: reason, voidedBy: approverName }
            : s
        ),
        auditLogs: [
          {
            id: `LOG-${Date.now()}`,
            actorUserId: currentUser.userId,
            actorName: approverName,
            action: 'VOID_SALE',
            entityType: 'sale',
            entityId: saleId,
            detail: reason,
            createdAt: now,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const handleHoldOrder = (label: string, items: CartLine[]) => {
    if (!currentUser) return;
    setData((prev) => ({
      ...prev,
      heldOrders: [
        {
          holdId: `HOLD-${Date.now()}`,
          label,
          cashierName: currentUser.displayName,
          items,
          createdAt: new Date().toISOString(),
        },
        ...prev.heldOrders,
      ],
    }));
  };

  const handleDeleteHeldOrder = (holdId: string) => {
    setData((prev) => ({
      ...prev,
      heldOrders: prev.heldOrders.filter((h) => h.holdId !== holdId),
    }));
  };

  const handleAddProduct = (product: Product) => {
    setData((prev) => ({ ...prev, products: [product, ...prev.products] }));
  };

  const handleUpdateProduct = (product: Product) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.productId === product.productId ? product : p)),
    }));
  };

  const handleRestock = (productId: string, qtyBaseDelta: number, unitCostBase: number, note: string) => {
    if (!currentUser) return;
    setData((prev) => {
      const nextProducts = prev.products.map((p) => {
        if (p.productId !== productId) return p;
        const oldStock = p.currentStockBase;
        const newWac =
          oldStock <= 0
            ? unitCostBase
            : Math.round((oldStock * p.wacCostBase + qtyBaseDelta * unitCostBase) / (oldStock + qtyBaseDelta));
        return {
          ...p,
          currentStockBase: oldStock + qtyBaseDelta,
          wacCostBase: newWac,
        };
      });
      const target = nextProducts.find((p) => p.productId === productId);
      return {
        ...prev,
        products: nextProducts,
        stockMovements: [
          {
            id: `MOV-${Date.now()}`,
            productId,
            productName: target?.name || '',
            type: 'PURCHASE',
            qtyBaseDelta,
            stockAfterBase: target?.currentStockBase ?? 0,
            unitCostBase,
            wacAfterBase: target?.wacCostBase || unitCostBase,
            actorName: currentUser.displayName,
            note,
            createdAt: new Date().toISOString(),
          },
          ...prev.stockMovements,
        ],
      };
    });
  };

  const handleOpname = (productId: string, actualStockBase: number, note: string) => {
    if (!currentUser) return;
    const now = new Date().toISOString();
    setData((prev) => {
      const target = prev.products.find((p) => p.productId === productId);
      if (!target) return prev;
      const delta = actualStockBase - target.currentStockBase;
      const nextProducts = prev.products.map((p) =>
        p.productId === productId ? { ...p, currentStockBase: actualStockBase } : p
      );
      return {
        ...prev,
        products: nextProducts,
        stockMovements: [
          {
            id: `MOV-${Date.now()}`,
            productId,
            productName: target.name,
            type: 'OPNAME_ADJ',
            qtyBaseDelta: delta,
            stockAfterBase: actualStockBase,
            unitCostBase: target.wacCostBase,
            wacAfterBase: target.wacCostBase,
            actorName: currentUser.displayName,
            note,
            createdAt: now,
          },
          ...prev.stockMovements,
        ],
        auditLogs: [
          {
            id: `LOG-${Date.now()}`,
            actorUserId: currentUser.userId,
            actorName: currentUser.displayName,
            action: 'STOCK_OPNAME',
            entityType: 'product',
            entityId: productId,
            detail: `${target.name}: ${target.currentStockBase} -> ${actualStockBase} (${note})`,
            createdAt: now,
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const handleAddExpense = (expense: ExpenseRecord) => {
    setData((prev) => ({
      ...prev,
      expenses: [expense, ...prev.expenses],
      outbox: [
        {
          clientUuid: expense.id,
          entityType: 'expense',
          payload: expense as unknown as Record<string, unknown>,
          createdAt: expense.createdAt,
        },
        ...prev.outbox,
      ],
    }));
  };

  const handleSaveUser = (savedUser: AppUser) => {
    if (!currentUser) return;
    void upsertUserToSupabase(data.supabase, data.config.outletId, savedUser);
    setData((prev) => {
      const exists = prev.users.some((u) => u.userId === savedUser.userId);
      const nextUsers = exists
        ? prev.users.map((u) => (u.userId === savedUser.userId ? savedUser : u))
        : [...prev.users, savedUser];
      return {
        ...prev,
        users: nextUsers,
        auditLogs: [
          {
            id: `LOG-${Date.now()}`,
            actorUserId: currentUser.userId,
            actorName: currentUser.displayName,
            action: exists ? 'UPDATE_USER' : 'CREATE_USER',
            entityType: 'user',
            entityId: savedUser.userId,
            detail: `@${savedUser.username} [${savedUser.roles.join(',')}]`,
            createdAt: new Date().toISOString(),
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const handleResetAllOrders = async (): Promise<{ ok: boolean; message: string }> => {
    if (!currentUser) return { ok: false, message: 'Sesi pengguna tidak aktif.' };
    const res = await resetAllOrdersInSupabase(data.supabase, data.config.outletId);
    const now = new Date().toISOString();
    setData((prev) => ({
      ...prev,
      sales: [],
      shifts: [],
      expenses: [],
      stockMovements: [],
      cashDrawerOps: [],
      notifications: [],
      heldOrders: [],
      outbox: [],
      auditLogs: [
        {
          id: `LOG-${Date.now()}`,
          actorUserId: currentUser.userId,
          actorName: currentUser.displayName,
          action: 'RESET_ALL_ORDERS',
          entityType: 'outlet',
          entityId: prev.config.outletId,
          detail: res.ok ? 'Reset data testing (Supabase + lokal)' : `Reset lokal; Supabase: ${res.message}`,
          createdAt: now,
        },
        ...prev.auditLogs,
      ],
    }));
    return res;
  };

  if (!currentUser || !activeRole) {
    return (
      <LoginPage
        config={data.config}
        users={data.users}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  const visibleNav = ALL_NAV_ITEMS.filter((item) => canAccessTab(activeRole, item.id));
  const effectiveTab = canAccessTab(activeRole, activeTab) ? activeTab : 'beranda';

  return (
    <div className="flex h-full flex-col md:flex-row">
      {/* Desktop Dark Brand Sidebar */}
      <aside
        className="hidden w-60 shrink-0 flex-col text-white md:flex"
        style={{ background: 'linear-gradient(180deg, var(--brand) 0%, var(--brand-dark) 100%)' }}
      >
        <div className="flex items-center gap-3 border-b border-white/15 px-4 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/15 text-sm font-bold text-white">
            {logoSrc ? (
              <img src={logoSrc} alt={data.config.storeName} className="h-full w-full object-contain bg-white" />
            ) : (
              data.config.storeName.charAt(0).toUpperCase()
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-white">{data.config.storeName}</p>
            <p className="truncate text-[11px] text-white/70">{currentUser.displayName}</p>
          </div>
          <button
            onClick={() => setShowNotifications(true)}
            className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
            title="Notifikasi"
          >
            <Bell className="h-4 w-4" />
            {unreadNotifCount > 0 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-[#F59E0B] px-1 text-[9px] font-extrabold text-[#141821]">
                {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
              </span>
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {visibleNav.map(({ id, label, icon: Icon }) => {
            const active = effectiveTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                  active
                    ? 'bg-[#F59E0B] text-[#141821] shadow-xs'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2.5 border-t border-white/15 p-3">
          {currentUser.roles.length > 1 && (
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/60">Workspace</p>
              <div className="flex flex-wrap gap-1">
                {currentUser.roles.map((r) => (
                  <button
                    key={r}
                    onClick={() => handleSwitchRole(r)}
                    className={`rounded-md px-2 py-1 text-[11px] font-bold uppercase transition ${
                      r === activeRole
                        ? 'bg-white text-[#141821]'
                        : 'bg-white/10 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-white/10 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
          >
            <LogOut className="h-3.5 w-3.5" /> Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="flex items-center justify-between border-b border-[#E3E6EC] bg-white px-3 py-2 md:hidden">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-bold"
            style={{ backgroundColor: logoSrc ? '#FFFFFF' : 'var(--brand)', color: 'var(--brand-on)' }}
          >
            {logoSrc ? (
              <img src={logoSrc} alt={data.config.storeName} className="h-full w-full object-contain" />
            ) : (
              data.config.storeName.charAt(0).toUpperCase()
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#141821]">{data.config.storeName}</p>
            <p className="truncate text-[11px] text-[#646D7E]">{currentUser.displayName}</p>
          </div>
        </div>
        <div className="relative flex items-center gap-1.5">
          <button
            onClick={() => setShowNotifications(true)}
            className="relative flex h-8 w-8 items-center justify-center rounded-md border border-[#E3E6EC] text-[#3A4252]"
            title="Notifikasi"
          >
            <Bell className="h-4 w-4" />
            {unreadNotifCount > 0 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-[#F59E0B] px-1 text-[9px] font-extrabold text-[#141821]">
                {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
              </span>
            )}
          </button>
          {currentUser.roles.length > 1 ? (
            <button
              onClick={() => setShowRoleMenu((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold uppercase"
              style={{ backgroundColor: 'var(--brand-tint)', color: 'var(--brand)' }}
            >
              {activeRole} <ChevronDown className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span
              className="rounded-md px-2 py-1 text-[11px] font-bold uppercase"
              style={{ backgroundColor: 'var(--brand-tint)', color: 'var(--brand)' }}
            >
              {activeRole}
            </span>
          )}
          <button
            onClick={handleLogout}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E3E6EC] text-[#B42318]"
            title="Keluar"
          >
            <LogOut className="h-4 w-4" />
          </button>
          {showRoleMenu && (
            <div className="absolute right-0 top-10 z-50 w-36 rounded-lg border border-[#E3E6EC] bg-white p-1 shadow-md">
              {currentUser.roles.map((r) => (
                <button
                  key={r}
                  onClick={() => handleSwitchRole(r)}
                  className="block w-full rounded px-3 py-1.5 text-left text-xs font-semibold uppercase hover:bg-[#F6F7F9]"
                  style={r === activeRole ? { color: 'var(--brand)' } : undefined}
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto bg-[#F6F7F9]">
        {effectiveTab === 'beranda' && (
          <BerandaPage
            data={data}
            currentUser={currentUser}
            activeRole={activeRole}
            activeShift={activeShift}
            onNavigate={setActiveTab}
            onOpenShiftClick={() => setShowOpenShift(true)}
            onCloseShiftClick={() => setShowCloseShift(true)}
          />
        )}
        {effectiveTab === 'kasir' && (
          <KasirPage
            data={data}
            currentUser={currentUser}
            activeShift={activeShift}
            onOpenShiftClick={() => setShowOpenShift(true)}
            onCloseShiftClick={() => setShowCloseShift(true)}
            onCompleteSale={handleCompleteSale}
            onHoldOrder={handleHoldOrder}
            onDeleteHeldOrder={handleDeleteHeldOrder}
          />
        )}
        {effectiveTab === 'stok' && (
          <StokPage
            data={data}
            activeRole={activeRole}
            onAddProduct={handleAddProduct}
            onUpdateProduct={handleUpdateProduct}
            onRestock={handleRestock}
            onOpname={handleOpname}
          />
        )}
        {effectiveTab === 'laporan' && (
          <LaporanPage
            data={data}
            onAddExpense={handleAddExpense}
            onToggleUmkmTax={(v) => setData((p) => ({ ...p, showUmkmTaxEstimate: v }))}
            onVoidSale={handleVoidSale}
          />
        )}
        {effectiveTab === 'pengaturan' && (
          <PengaturanPage
            data={data}
            activeRole={activeRole}
            currentUser={currentUser}
            onUpdateConfig={(config: StoreConfig) => setData((p) => ({ ...p, config }))}
            onUpdateSupabase={(supabase: SupabaseSettings) => setData((p) => ({ ...p, supabase }))}
            onSaveUser={handleSaveUser}
            onMarkOutboxSynced={(syncedIds) =>
              setData((p) => ({
                ...p,
                outbox: p.outbox.map((o) =>
                  syncedIds.includes(o.clientUuid) ? { ...o, synced: true } : o
                ),
              }))
            }
            onResetAllOrders={handleResetAllOrders}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 grid h-16 border-t border-[#E3E6EC] bg-white md:hidden"
        style={{ gridTemplateColumns: `repeat(${visibleNav.length}, minmax(0, 1fr))` }}
      >
        {visibleNav.map(({ id, label, icon: Icon }) => {
          const active = effectiveTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium"
              style={{ color: active ? 'var(--brand)' : '#646D7E' }}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Notifications Drawer */}
      {showNotifications && (
        <NotificationsDrawer
          notifications={data.notifications}
          onMarkAllRead={() =>
            setData((prev) => ({
              ...prev,
              notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
            }))
          }
          onClose={() => setShowNotifications(false)}
        />
      )}

      {/* PIN-Gated Shift Modals */}
      {showOpenShift && (
        <OpenShiftModal
          currentUser={currentUser}
          onConfirm={handleOpenShift}
          onClose={() => setShowOpenShift(false)}
        />
      )}
      {showCloseShift && activeShift && (
        <CloseShiftModal
          shift={activeShift}
          currentUser={currentUser}
          sales={data.sales}
          expenses={data.expenses}
          cashDrawerOps={data.cashDrawerOps}
          blindCashCount={data.config.blindCashCount}
          onConfirm={handleCloseShift}
          onClose={() => setShowCloseShift(false)}
        />
      )}
    </div>
  );
}
