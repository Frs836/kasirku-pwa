export type TabId = 'beranda' | 'kasir' | 'stok' | 'laporan' | 'pengaturan';

export type RoleId = 'kasir' | 'owner' | 'maintainer';

export type PaymentMethod = 'CASH' | 'QRIS';

export interface AppUser {
  userId: string;
  username: string;
  displayName: string;
  pinSalt: string;
  pinHash: string;
  roles: RoleId[];
  isActive: boolean;
}

export interface StoreConfig {
  outletId: string;
  storeName: string;
  address: string;
  phone: string;
  receiptHeader: string;
  receiptFooter: string;
  paperWidth: '58mm' | '80mm';
  showLogo: boolean;
  showCashierName: boolean;
  showProductThumbs: boolean;
  brandColorHex: string;
  qrisMdrBps: number;
  qrisImageDataUrl: string;
  logoDataUrl: string;
}

export interface ProductUnit {
  unitId: string;
  unitName: string; // 'pcs' | 'pak' | 'dus'
  barcode: string;
  conversionToBase: number;
  sellPrice: number; // integer Rupiah
  isDefault?: boolean;
}

export interface Product {
  productId: string;
  name: string;
  category: string;
  baseUnit: string;
  currentStockBase: number;
  wacCostBase: number; // integer Rupiah per base_unit
  minStockBase: number;
  imageDataUrl?: string;
  units: ProductUnit[];
}

export interface CartLine {
  productId: string;
  productName: string;
  unitId: string;
  unitName: string;
  conversionToBase: number;
  sellPriceUnit: number;
  qtyUnit: number;
  wacSnapshotBase: number;
}

export interface HeldOrder {
  holdId: string;
  label: string;
  cashierName: string;
  items: CartLine[];
  createdAt: string;
}

export interface ShiftRecord {
  shiftId: string;
  cashierUserId: string;
  cashierName: string;
  openingCash: number;
  openingNote: string;
  expectedCash: number;
  closingCash: number | null;
  variance: number | null;
  closingNote: string;
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  closedAt: string | null;
}

export interface SaleRecord {
  clientUuid: string;
  saleId: string;
  shiftId: string;
  cashierUserId: string;
  cashierName: string;
  customerName?: string;
  orderNote?: string;
  paymentMethod: PaymentMethod;
  status: 'PAID' | 'VOID';
  grossTotal: number;
  discountTotal?: number;
  netTotal: number;
  mdrFee: number;
  cogsTotal: number;
  cashReceived: number;
  changeGiven: number;
  items: CartLine[];
  voidReason?: string;
  voidedBy?: string;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'PURCHASE' | 'SALE' | 'OPNAME_ADJ' | 'VOID_IN';
  qtyBaseDelta: number;
  stockAfterBase: number;
  unitCostBase: number;
  wacAfterBase: number;
  actorName: string;
  note: string;
  createdAt: string;
}

export interface ExpenseRecord {
  id: string;
  shiftId: string;
  category: string;
  amount: number;
  paidFromDrawer: boolean;
  note: string;
  actorName: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  detail: string;
  createdAt: string;
}

export interface SupabaseSettings {
  url: string;
  anonKey: string;
}

export interface OutboxItem {
  clientUuid: string;
  entityType: 'sale' | 'stock_movement' | 'expense' | 'store_config' | 'shift' | 'audit_log';
  payload: Record<string, unknown>;
  createdAt: string;
  synced?: boolean;
}

export interface AppData {
  config: StoreConfig;
  users: AppUser[];
  activeUserId: string | null;
  activeRole: RoleId | null;
  showUmkmTaxEstimate: boolean;
  products: Product[];
  heldOrders: HeldOrder[];
  shifts: ShiftRecord[];
  sales: SaleRecord[];
  stockMovements: StockMovement[];
  expenses: ExpenseRecord[];
  auditLogs: AuditLogEntry[];
  outbox: OutboxItem[];
  supabase: SupabaseSettings;
}
