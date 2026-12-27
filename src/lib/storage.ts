import { createClient } from '@supabase/supabase-js';
import type { AppData, OutboxItem, StoreConfig, SupabaseSettings } from '../types';
import { createSeedData } from './seed';

const STORAGE_KEY = 'kasirku_pwa_data_v2';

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
        receipt_header: config.receiptHeader,
        receipt_footer: config.receiptFooter,
        paper_width: config.paperWidth,
        show_logo: config.showLogo,
        show_cashier_name: config.showCashierName,
        show_product_thumbs: config.showProductThumbs,
        brand_color_hex: config.brandColorHex,
        qris_mdr_bps: config.qrisMdrBps,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'outlet_id' }
    );
    if (error) {
      return { ok: false, message: `Cache lokal tersimpan, gagal sync Supabase: ${error.message}` };
    }
    return { ok: true, message: 'Profil toko tersimpan lokal & tersinkron ke Supabase.' };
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
            outlet_id: outletId,
            cashier_name: s.cashierName,
            payment_method: s.paymentMethod,
            status: s.status || 'PAID',
            gross_total: s.grossTotal,
            net_total: s.netTotal,
            mdr_fee: s.mdrFee,
            cogs_total: s.cogsTotal,
            cash_received: s.cashReceived,
            change_given: s.changeGiven,
            created_at_device: s.createdAt,
          },
          { onConflict: 'client_uuid' }
        );
        if (!error) syncedIds.push(item.clientUuid);
      } else if (item.entityType === 'shift') {
        const sh = item.payload;
        const { error } = await client.from('shifts').upsert(
          {
            client_uuid: item.clientUuid,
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
      // keep pending in outbox for next retry
    }
  }

  return {
    ok: syncedIds.length === pending.length,
    syncedIds,
    message: `Tersinkron ${syncedIds.length}/${pending.length} antrean ke Supabase.`,
  };
}
