import { createClient } from '@supabase/supabase-js';
import type {
  AppData,
  AppUser,
  CartLine,
  ExpenseRecord,
  NotificationItem,
  OutboxItem,
  RoleId,
  SaleRecord,
  ShiftRecord,
  StoreConfig,
  SupabaseSettings,
} from '../types';
import { createSeedData } from './seed';

const STORAGE_KEY = 'kasirku_pwa_data_v4';

export function hasEnvSupabase(): boolean {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedData();
    const parsed = JSON.parse(raw) as Partial<AppData>;
    const seed = createSeedData();
    const envLocked = hasEnvSupabase();
    return {
      ...seed,
      ...parsed,
      config: { ...seed.config, ...(parsed.config || {}) },
      supabase: envLocked ? seed.supabase : { ...seed.supabase, ...(parsed.supabase || {}) },
      users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : seed.users,
      products: Array.isArray(parsed.products) ? parsed.products : seed.products,
      heldOrders: Array.isArray(parsed.heldOrders) ? parsed.heldOrders : [],
      shifts: Array.isArray(parsed.shifts) ? parsed.shifts : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      cashDrawerOps: Array.isArray(parsed.cashDrawerOps) ? parsed.cashDrawerOps : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      outbox: Array.isArray(parsed.outbox) ? parsed.outbox : [],
    };
  } catch {
    return createSeedData();
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchUsersFromSupabase(
  settings: SupabaseSettings
): Promise<AppUser[] | null> {
  if (!settings.url.trim() || !settings.anonKey.trim()) return null;
  try {
    const client = createClient(settings.url.trim(), settings.anonKey.trim());
    const { data, error } = await client
      .from('app_users')
      .select('user_id, username, email, display_name, pin_salt, pin_hash, roles, is_active')
      .order('display_name', { ascending: true });
    if (error || !data || data.length === 0) return null;
    return data.map((r) => ({
      userId: String(r.user_id),
      username: String(r.username),
      email: String(r.email),
      displayName: String(r.display_name),
      pinSalt: String(r.pin_salt),
      pinHash: String(r.pin_hash),
      roles: Array.isArray(r.roles) ? (r.roles as RoleId[]) : ['kasir'],
      isActive: Boolean(r.is_active),
    }));
  } catch {
    return null;
  }
}

export async function upsertUserToSupabase(
  settings: SupabaseSettings,
  outletId: string,
  user: AppUser
): Promise<{ ok: boolean; message: string }> {
  if (!settings.url.trim() || !settings.anonKey.trim()) {
    return { ok: false, message: 'Tersimpan lokal.' };
  }
  try {
    const client = createClient(settings.url.trim(), settings.anonKey.trim());
    const { error } = await client.from('app_users').upsert(
      {
        user_id: user.userId,
        outlet_id: outletId,
        username: user.username,
        email: user.email,
        display_name: user.displayName,
        pin_salt: user.pinSalt,
        pin_hash: user.pinHash,
        roles: user.roles,
        is_active: user.isActive,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: 'Tersimpan ke Supabase.' };
  } catch (err) {
    return { ok: false, message: String(err) };
  }
}

export async function testSupabaseConnection(
  settings: SupabaseSettings
): Promise<{ ok: boolean; message: string }> {
  if (!settings.url.trim() || !settings.anonKey.trim()) {
    return { ok: false, message: 'URL dan Anon Key Supabase wajib diisi.' };
  }
  try {
    const client = createClient(settings.url.trim(), settings.anonKey.trim());
    const { error } = await client.from('store_config').select('outlet_id').limit(1);
    if (error) {
      return { ok: false, message: `Terhubung, tapi tabel belum siap: ${error.message}` };
    }
    return { ok: true, message: 'Berhasil terhubung ke Supabase!' };
  } catch (err) {
    return { ok: false, message: `Gagal terhubung: ${String(err)}` };
  }
}

/** Uploads a store asset (`logo` or `qris`) to Supabase Storage (`store-assets`) so it persists across devices & PWA manifest. */
export async function uploadAssetToSupabaseStorage(
  settings: SupabaseSettings,
  file: File,
  outletId: string,
  kind: 'logo' | 'qris'
): Promise<{ url: string | null; error?: string }> {
  if (!settings.url.trim() || !settings.anonKey.trim()) {
    return { url: null, error: 'Supabase belum dikonfigurasi.' };
  }
  try {
    const client = createClient(settings.url.trim(), settings.anonKey.trim());
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${outletId}/${kind}-${Date.now()}.${ext}`;
    const { error } = await client.storage.from('store-assets').upload(path, file, {
      upsert: true,
      contentType: file.type || 'image/jpeg',
    });
    if (error) return { url: null, error: error.message };
    const { data } = client.storage.from('store-assets').getPublicUrl(path);
    if (!data?.publicUrl) return { url: null, error: 'URL publik tidak tersedia.' };
    return { url: data.publicUrl };
  } catch (err) {
    return { url: null, error: String(err) };
  }
}

export async function syncStoreConfigToSupabase(
  settings: SupabaseSettings,
  config: StoreConfig
): Promise<{ ok: boolean; message: string }> {
  if (!settings.url.trim() || !settings.anonKey.trim()) {
    return { ok: false, message: 'Tersimpan lokal (Supabase belum dikonfigurasi).' };
  }
  try {
    const client = createClient(settings.url.trim(), settings.anonKey.trim());
    const { error } = await client.from('store_config').upsert(
      {
        outlet_id: config.outletId,
        store_name: config.storeName,
        address: config.address,
        phone: config.phone,
        logo_url: config.logoPublicUrl || '',
        qris_image_url: config.qrisImagePublicUrl || '',
        receipt_header: config.receiptHeader,
        receipt_footer: config.receiptFooter,
        paper_width: config.paperWidth,
        show_logo: config.showLogo,
        show_cashier_name: config.showCashierName,
        show_product_thumbs: config.showProductThumbs,
        blind_cash_count: config.blindCashCount,
        brand_color_hex: config.brandColorHex,
        qris_mdr_bps: config.qrisMdrBps,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'outlet_id' }
    );
    if (error) {
      return { ok: false, message: `Cache lokal tersimpan, gagal sync Supabase: ${error.message}` };
    }
    return { ok: true, message: 'Profil toko, logo & QRIS tersimpan ke Supabase.' };
  } catch (err) {
    return { ok: false, message: `Cache lokal tersimpan (offline): ${String(err)}` };
  }
}

export async function pushOutboxToSupabase(
  settings: SupabaseSettings,
  outletId: string,
  outbox: OutboxItem[]
): Promise<{ ok: boolean; syncedIds: string[]; message: string }> {
  const pending = outbox.filter((o) => !o.synced);
  if (pending.length === 0) {
    return { ok: true, syncedIds: [], message: 'Semua data sudah tersinkron.' };
  }
  if (!settings.url.trim() || !settings.anonKey.trim()) {
    return { ok: false, syncedIds: [], message: 'Supabase belum dikonfigurasi.' };
  }

  const client = createClient(settings.url.trim(), settings.anonKey.trim());
  const syncedIds: string[] = [];

  for (const item of pending) {
    try {
      if (item.entityType === 'sale') {
        const s = item.payload;
        const { error } = await client.from('sales').upsert(
          {
            client_uuid: item.clientUuid,
            sale_code: s.saleId || '',
            shift_id: s.shiftId || '',
            outlet_id: outletId,
            cashier_name: s.cashierName || '',
            customer_name: s.customerName || '',
            order_note: s.orderNote || '',
            payment_method: s.paymentMethod,
            split_cash_amount: s.splitCashAmount || 0,
            split_qris_amount: s.splitQrisAmount || 0,
            status: s.status || 'PAID',
            gross_total: s.grossTotal,
            discount_total: s.discountTotal || 0,
            net_total: s.netTotal,
            mdr_fee: s.mdrFee,
            cogs_total: s.cogsTotal,
            cash_received: s.cashReceived,
            change_given: s.changeGiven,
            items_json: Array.isArray(s.items) ? s.items : [],
            created_at_device: s.createdAt,
          },
          { onConflict: 'client_uuid' }
        );
        if (!error) syncedIds.push(item.clientUuid);
      } else if (item.entityType === 'shift') {
        const sh = item.payload;
        const shiftKey = String(sh.shiftId || item.clientUuid).replace(/-CLOSED$/, '');
        const { error } = await client.from('shifts').upsert(
          {
            client_uuid: shiftKey,
            shift_code: shiftKey,
            outlet_id: outletId,
            cashier_name: sh.cashierName,
            opening_cash: sh.openingCash,
            opening_note: sh.openingNote || '',
            expected_cash: sh.expectedCash || 0,
            closing_cash: sh.closingCash,
            variance: sh.variance,
            closing_note: sh.closingNote || '',
            status: sh.status,
            opened_at: sh.openedAt,
            closed_at: sh.closedAt,
          },
          { onConflict: 'client_uuid' }
        );
        if (!error) syncedIds.push(item.clientUuid);
      } else if (item.entityType === 'expense') {
        const ex = item.payload;
        const { error } = await client.from('expenses').upsert(
          {
            client_uuid: item.clientUuid,
            outlet_id: outletId,
            category: ex.category,
            amount: ex.amount,
            note: ex.note || '',
            created_at_device: ex.createdAt,
          },
          { onConflict: 'client_uuid' }
        );
        if (!error) syncedIds.push(item.clientUuid);
      } else if (item.entityType === 'cash_drawer_op') {
        const op = item.payload;
        const { error } = await client.from('cash_drawer_ops').upsert(
          {
            client_uuid: item.clientUuid,
            outlet_id: outletId,
            shift_id: op.shiftId || '',
            op_type: op.type,
            amount: op.amount,
            note: op.note || '',
            actor_name: op.actorName || '',
          },
          { onConflict: 'client_uuid' }
        );
        if (!error) syncedIds.push(item.clientUuid);
      } else if (item.entityType === 'audit_log') {
        const lg = item.payload;
        const { error } = await client.from('audit_logs').insert({
          outlet_id: outletId,
          action: lg.action,
          entity_type: lg.entityType,
          entity_id: lg.entityId,
          detail: { detail: lg.detail, actor: lg.actorName },
        });
        if (!error) syncedIds.push(item.clientUuid);
      }
    } catch {
      // keep pending in outbox for retry
    }
  }

  return {
    ok: syncedIds.length === pending.length,
    syncedIds,
    message: `Tersinkron ${syncedIds.length}/${pending.length} antrean ke Supabase.`,
  };
}

export interface PulledCloudSnapshot {
  sales: SaleRecord[];
  shifts: ShiftRecord[];
  expenses: ExpenseRecord[];
  notifications: NotificationItem[];
  configPatch?: Partial<StoreConfig>;
}

export async function pullAllFromSupabase(
  settings: SupabaseSettings,
  outletId: string
): Promise<PulledCloudSnapshot | null> {
  if (!settings.url.trim() || !settings.anonKey.trim()) return null;
  try {
    const client = createClient(settings.url.trim(), settings.anonKey.trim());
    const [salesRes, shiftsRes, expRes, notifRes, cfgRes] = await Promise.all([
      client
        .from('sales')
        .select('*')
        .eq('outlet_id', outletId)
        .order('created_at_device', { ascending: false })
        .limit(100),
      client
        .from('shifts')
        .select('*')
        .eq('outlet_id', outletId)
        .order('opened_at', { ascending: false })
        .limit(50),
      client
        .from('expenses')
        .select('*')
        .eq('outlet_id', outletId)
        .order('created_at_device', { ascending: false })
        .limit(100),
      client
        .from('notifications')
        .select('*')
        .eq('outlet_id', outletId)
        .order('created_at', { ascending: false })
        .limit(60),
      client
        .from('store_config')
        .select('*')
        .eq('outlet_id', outletId)
        .maybeSingle(),
    ]);

    const sales: SaleRecord[] = (salesRes.data || []).map((r) => ({
      clientUuid: String(r.client_uuid),
      saleId: String(r.sale_code || r.sale_id || String(r.client_uuid).slice(0, 8)),
      shiftId: String(r.shift_id || ''),
      cashierUserId: String(r.cashier_user_id || ''),
      cashierName: String(r.cashier_name || ''),
      customerName: r.customer_name ? String(r.customer_name) : undefined,
      orderNote: r.order_note ? String(r.order_note) : undefined,
      paymentMethod: r.payment_method as SaleRecord['paymentMethod'],
      splitCashAmount: Number(r.split_cash_amount || 0) || undefined,
      splitQrisAmount: Number(r.split_qris_amount || 0) || undefined,
      status: r.status === 'VOID' ? 'VOID' : 'PAID',
      grossTotal: Number(r.gross_total || 0),
      discountTotal: Number(r.discount_total || 0),
      netTotal: Number(r.net_total || 0),
      mdrFee: Number(r.mdr_fee || 0),
      cogsTotal: Number(r.cogs_total || 0),
      cashReceived: Number(r.cash_received || 0),
      changeGiven: Number(r.change_given || 0),
      items: Array.isArray(r.items_json) ? (r.items_json as CartLine[]) : [],
      createdAt: String(r.created_at_device || new Date().toISOString()),
    }));

    const shifts: ShiftRecord[] = (shiftsRes.data || []).map((r) => ({
      shiftId: String(r.shift_code || r.client_uuid || r.shift_id),
      cashierUserId: String(r.cashier_user_id || ''),
      cashierName: String(r.cashier_name || ''),
      openingCash: Number(r.opening_cash || 0),
      openingNote: String(r.opening_note || ''),
      expectedCash: Number(r.expected_cash || 0),
      closingCash: r.closing_cash !== null && r.closing_cash !== undefined ? Number(r.closing_cash) : null,
      variance: r.variance !== null && r.variance !== undefined ? Number(r.variance) : null,
      closingNote: String(r.closing_note || ''),
      status: r.status === 'CLOSED' ? 'CLOSED' : 'OPEN',
      openedAt: String(r.opened_at || new Date().toISOString()),
      closedAt: r.closed_at ? String(r.closed_at) : null,
    }));

    const expenses: ExpenseRecord[] = (expRes.data || []).map((r) => ({
      id: String(r.client_uuid || r.expense_id),
      shiftId: '',
      category: String(r.category || 'Operasional'),
      amount: Number(r.amount || 0),
      paidFromDrawer: false,
      note: String(r.note || ''),
      actorName: 'Cloud',
      createdAt: String(r.created_at_device || new Date().toISOString()),
    }));

    const notifications: NotificationItem[] = (notifRes.data || []).map((r) => ({
      id: String(r.id),
      category: r.category as NotificationItem['category'],
      title: String(r.title || ''),
      body: String(r.body || ''),
      isRead: Boolean(r.is_read),
      createdAt: String(r.created_at || new Date().toISOString()),
    }));

    const cfg = cfgRes.data;
    const configPatch: Partial<StoreConfig> | undefined = cfg
      ? {
          storeName: String(cfg.store_name || ''),
          address: String(cfg.address || ''),
          phone: String(cfg.phone || ''),
          receiptHeader: String(cfg.receipt_header || ''),
          receiptFooter: String(cfg.receipt_footer || ''),
          paperWidth: cfg.paper_width === '80mm' ? '80mm' : '58mm',
          brandColorHex: String(cfg.brand_color_hex || '#7A1C2C'),
          showLogo: Boolean(cfg.show_logo),
          showCashierName: Boolean(cfg.show_cashier_name),
          showProductThumbs: Boolean(cfg.show_product_thumbs),
          blindCashCount: Boolean(cfg.blind_cash_count),
          logoPublicUrl: cfg.logo_url ? String(cfg.logo_url) : undefined,
          qrisImagePublicUrl: cfg.qris_image_url ? String(cfg.qris_image_url) : undefined,
        }
      : undefined;

    return { sales, shifts, expenses, notifications, configPatch };
  } catch {
    return null;
  }
}

/** Clears test transaction/shift data for an outlet in Supabase (maintainer testing tool). Keeps config, products, and users intact. */
export async function resetAllOrdersInSupabase(
  settings: SupabaseSettings,
  outletId: string
): Promise<{ ok: boolean; message: string }> {
  if (!settings.url.trim() || !settings.anonKey.trim()) {
    return { ok: false, message: 'Data lokal direset (Supabase belum dikonfigurasi).' };
  }
  try {
    const client = createClient(settings.url.trim(), settings.anonKey.trim());
    const tables = ['sales', 'shifts', 'expenses', 'stock_movements', 'cash_drawer_ops', 'notifications'];
    const errors: string[] = [];
    for (const table of tables) {
      const { error } = await client.from(table).delete().eq('outlet_id', outletId);
      if (error) errors.push(`${table}: ${error.message}`);
    }
    if (errors.length > 0) {
      return { ok: false, message: `Sebagian tabel gagal direset: ${errors.join('; ')}` };
    }
    return { ok: true, message: 'Semua order, shift, pengeluaran & notifikasi berhasil direset di Supabase & lokal.' };
  } catch (err) {
    return { ok: false, message: `Gagal mereset Supabase: ${String(err)}` };
  }
}
