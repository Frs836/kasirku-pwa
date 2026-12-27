import { useCallback, useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Grid2x2,
  List,
  Lock,
  Minus,
  PauseCircle,
  Play,
  Plus,
  Printer,
  QrCode,
  ScanLine,
  Search,
  ShoppingBag,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ReceiptPreview } from '../components/ReceiptPreview';
import { useHidBarcodeScanner } from '../hooks/useHidBarcodeScanner';
import { playScanFeedback } from '../lib/feedback';
import { calculateMdrFee, computePaymentBreakdown, formatRupiah } from '../lib/math';
import type {
  AppData,
  AppUser,
  CartLine,
  HeldOrder,
  PaymentMethod,
  Product,
  ProductUnit,
  SaleRecord,
  ShiftRecord,
} from '../types';

interface Props {
  data: AppData;
  currentUser: AppUser;
  activeShift: ShiftRecord | null;
  onOpenShiftClick: () => void;
  onCloseShiftClick: () => void;
  onCompleteSale: (sale: SaleRecord) => void;
  onHoldOrder: (label: string, items: CartLine[]) => void;
  onDeleteHeldOrder: (holdId: string) => void;
}

export function KasirPage({
  data,
  currentUser,
  activeShift,
  onOpenShiftClick,
  onCloseShiftClick,
  onCompleteSale,
  onHoldOrder,
  onDeleteHeldOrder,
}: Props) {
  const [query, setQuery] = useState('');
  const [scanQty, setScanQty] = useState(1);
  const [mobileCartExpanded, setMobileCartExpanded] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [isGrid, setIsGrid] = useState(true);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountInput, setDiscountInput] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [showCartSheet, setShowCartSheet] = useState(false);
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [showHoldLabelModal, setShowHoldLabelModal] = useState(false);
  const [holdLabel, setHoldLabel] = useState('');
  const [showPayModal, setShowPayModal] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [cashInput, setCashInput] = useState('');
  const [splitCashInput, setSplitCashInput] = useState('');
  const [doneSale, setDoneSale] = useState<SaleRecord | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [scanToast, setScanToast] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = useCallback((ok: boolean, text: string) => {
    setScanToast({ ok, text });
    window.setTimeout(() => {
      setScanToast((cur) => (cur?.text === text ? null : cur));
    }, 2200);
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>(['Semua']);
    data.products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [data.products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.products.filter((p) => {
      const catMatch = selectedCategory === 'Semua' || p.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.units.some((u) => u.barcode.toLowerCase().includes(q));
    });
  }, [data.products, query, selectedCategory]);

  const cartCount = cart.reduce((s, l) => s + l.qtyUnit, 0);
  const cartGross = cart.reduce((s, l) => s + l.qtyUnit * l.sellPriceUnit, 0);
  const cartDiscount = Math.min(
    cartGross,
    Math.max(0, parseInt(discountInput.replace(/[^0-9]/g, ''), 10) || 0)
  );
  const cartTotal = Math.max(0, cartGross - cartDiscount);

  const shiftStats = useMemo(() => {
    if (!activeShift) return null;
    const shiftSales = data.sales.filter((s) => s.shiftId === activeShift.shiftId);
    return computePaymentBreakdown(shiftSales);
  }, [data.sales, activeShift]);

  const qtyForProduct = (productId: string) =>
    cart.filter((l) => l.productId === productId).reduce((s, l) => s + l.qtyUnit, 0);

  const addProduct = useCallback(
    (product: Product, unit?: ProductUnit, addQty = 1) => {
      if (!activeShift) {
        showToast(false, 'Buka shift kasir dulu sebelum menambahkan pesanan.');
        return;
      }
      const qtyToAdd = Math.max(1, Math.trunc(addQty));
      const chosen = unit || product.units.find((u) => u.isDefault) || product.units[0];
      if (!chosen) return;
      setCart((prev) => {
        const idx = prev.findIndex((l) => l.productId === product.productId && l.unitId === chosen.unitId);
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = { ...next[idx], qtyUnit: next[idx].qtyUnit + qtyToAdd };
          return next;
        }
        return [
          ...prev,
          {
            productId: product.productId,
            productName: product.name,
            unitId: chosen.unitId,
            unitName: chosen.unitName,
            conversionToBase: chosen.conversionToBase,
            sellPriceUnit: chosen.sellPrice,
            qtyUnit: qtyToAdd,
            wacSnapshotBase: product.wacCostBase,
          },
        ];
      });
    },
    [activeShift, showToast]
  );

  const handleBarcodeResolved = useCallback(
    (rawCode: string, cameraMultiplier?: number) => {
      var trimmed = rawCode.trim();
      if (!trimmed) return;
      var qty = cameraMultiplier ?? scanQty;

      // Support HID / manual shortcut like "3*089686010947"
      const starMatch = /^(\d+)\*(.+)$/.exec(trimmed);
      if (starMatch) {
        qty = Math.max(1, parseInt(starMatch[1], 10) || 1);
        trimmed = starMatch[2].trim();
      }

      for (const p of data.products) {
        const matchedUnit = p.units.find((u) => u.barcode && u.barcode === trimmed);
        if (matchedUnit) {
          addProduct(p, matchedUnit, qty);
          setScanQty(1);
          playScanFeedback(true);
          showToast(true, `Ditambahkan: ${qty}x ${p.name} (${matchedUnit.unitName})`);
          return;
        }
      }
      playScanFeedback(false);
      showToast(false, `Barcode "${trimmed}" tidak ditemukan.`);
    },
    [data.products, addProduct, showToast, scanQty]
  );

  useHidBarcodeScanner({
    enabled: !showScanner && !showPayModal && !doneSale && !showHoldLabelModal,
    onScan: handleBarcodeResolved,
  });

  const updateQty = (index: number, nextQty: number) => {
    setCart((prev) => {
      if (nextQty <= 0) return prev.filter((_, i) => i !== index);
      return prev.map((l, i) => (i === index ? { ...l, qtyUnit: nextQty } : l));
    });
  };

  const changeUnit = (index: number, unit: ProductUnit) => {
    setCart((prev) =>
      prev.map((l, i) =>
        i === index
          ? {
              ...l,
              unitId: unit.unitId,
              unitName: unit.unitName,
              conversionToBase: unit.conversionToBase,
              sellPriceUnit: unit.sellPrice,
            }
          : l
      )
    );
  };

  const handleConfirmHold = () => {
    if (cart.length === 0) return;
    onHoldOrder(holdLabel.trim() || `Pesanan #${data.heldOrders.length + 1}`, cart);
    setCart([]);
    setHoldLabel('');
    setShowHoldLabelModal(false);
    setShowCartSheet(false);
    showToast(true, 'Pesanan ditahan ke daftar antrean.');
  };

  const handleResumeHeld = (held: HeldOrder) => {
    if (cart.length > 0) {
      onHoldOrder(`Otomatis #${data.heldOrders.length + 1}`, cart);
    }
    setCart(held.items);
    onDeleteHeldOrder(held.holdId);
    setShowHeldModal(false);
    showToast(true, `Pesanan "${held.label}" dilanjutkan.`);
  };

  const openPayment = () => {
    if (!activeShift) {
      onOpenShiftClick();
      return;
    }
    setPayMethod('CASH');
    setCashInput(String(cartTotal));
    setSplitCashInput(String(Math.floor(cartTotal / 2)));
    setShowPayModal(true);
  };

  const confirmSale = () => {
    if (cart.length === 0 || !activeShift) return;
    const splitCash =
      payMethod === 'SPLIT'
        ? Math.min(cartTotal, Math.max(0, parseInt(splitCashInput.replace(/[^0-9]/g, ''), 10) || 0))
        : 0;
    const splitQris = payMethod === 'SPLIT' ? Math.max(0, cartTotal - splitCash) : 0;
    const cashVal =
      payMethod === 'CASH'
        ? parseInt(cashInput.replace(/[^0-9]/g, ''), 10) || cartTotal
        : payMethod === 'SPLIT'
          ? splitCash
          : cartTotal;
    const change = payMethod === 'CASH' ? Math.max(0, cashVal - cartTotal) : 0;
    const qrisBase = payMethod === 'QRIS' ? cartTotal : payMethod === 'SPLIT' ? splitQris : 0;
    const mdrFee = qrisBase > 0 ? calculateMdrFee(qrisBase, data.config.qrisMdrBps) : 0;
    const cogsTotal = cart.reduce((s, l) => s + l.qtyUnit * l.conversionToBase * l.wacSnapshotBase, 0);
    const uuid = crypto.randomUUID();
    const sale: SaleRecord = {
      clientUuid: uuid,
      saleId: `TRX-${uuid.slice(0, 6).toUpperCase()}`,
      shiftId: activeShift.shiftId,
      cashierUserId: currentUser.userId,
      cashierName: currentUser.displayName,
      customerName: customerName.trim() || undefined,
      orderNote: orderNote.trim() || undefined,
      paymentMethod: payMethod,
      splitCashAmount: payMethod === 'SPLIT' ? splitCash : undefined,
      splitQrisAmount: payMethod === 'SPLIT' ? splitQris : undefined,
      status: 'PAID',
      grossTotal: cartGross,
      discountTotal: cartDiscount,
      netTotal: cartTotal,
      mdrFee,
      cogsTotal,
      cashReceived: cashVal,
      changeGiven: change,
      items: cart,
      createdAt: new Date().toISOString(),
    };
    onCompleteSale(sale);
    setCart([]);
    setDiscountInput('');
    setCustomerName('');
    setOrderNote('');
    setShowPayModal(false);
    setShowCartSheet(false);
    setDoneSale(sale);
  };

  const cashNumeric = parseInt(cashInput.replace(/[^0-9]/g, ''), 10) || 0;
  const cashChange = Math.max(0, cashNumeric - cartTotal);

  const renderCartItems = () => (
    <div className="divide-y divide-[#E3E6EC]">
      {cart.map((line, i) => {
        const prod = data.products.find((p) => p.productId === line.productId);
        return (
          <div key={`${line.productId}-${line.unitId}`} className="flex items-center gap-2 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#141821]">{line.productName}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {prod?.units.map((u) => (
                  <button
                    key={u.unitId}
                    onClick={() => changeUnit(i, u)}
                    className="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                    style={
                      u.unitId === line.unitId
                        ? { borderColor: 'var(--brand)', backgroundColor: 'var(--brand-tint)', color: 'var(--brand)' }
                        : { borderColor: '#E3E6EC', color: '#646D7E' }
                    }
                  >
                    {u.unitName}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => updateQty(i, line.qtyUnit - 1)}
                className="flex h-7 w-7 items-center justify-center rounded border border-[#C5CBD6] bg-white"
              >
                <Minus className="h-3 w-3" />
              </button>
              <input
                type="number"
                min={1}
                value={line.qtyUnit}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (Number.isFinite(val) && val > 0) {
                    updateQty(i, val);
                  }
                }}
                aria-label={`Jumlah ${line.productName}`}
                className="h-7 w-10 rounded border border-[#E3E6EC] bg-white text-center text-xs font-bold tabular-nums outline-none focus:border-[var(--brand)]"
              />
              <button
                onClick={() => updateQty(i, line.qtyUnit + 1)}
                className="flex h-7 w-7 items-center justify-center rounded border border-[#C5CBD6] bg-white"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
            <p className="w-16 text-right text-xs font-bold text-[#141821] tabular-nums">
              {formatRupiah(line.qtyUnit * line.sellPriceUnit)}
            </p>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-full flex-col lg:flex-row">
      {/* LEFT / CENTER PANE: Catalog */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Shift Status Strip */}
        <div
          className={`flex items-center justify-between border-b px-3 py-1.5 text-xs ${
            activeShift ? 'border-[#E3E6EC] bg-white' : 'border-[#F3D9B1] bg-[#FEF5E7]'
          }`}
        >
          <div className="flex items-center gap-2">
            {activeShift ? (
              <>
                <span className="h-2 w-2 rounded-full bg-[#147D4B]" />
                <span className="font-medium text-[#3A4252]">
                  Shift: <strong>{activeShift.cashierName}</strong>
                </span>
              </>
            ) : (
              <span className="font-semibold text-[#A15C07]">Shift belum dibuka — wajib buka kasir sebelum jualan</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {data.heldOrders.length > 0 && (
              <button
                onClick={() => setShowHeldModal(true)}
                className="inline-flex items-center gap-1 rounded-md border border-[#C5CBD6] bg-white px-2 py-1 text-[11px] font-semibold text-[#141821]"
              >
                <PauseCircle className="h-3.5 w-3.5 text-[#A15C07]" />
                Tertahan ({data.heldOrders.length})
              </button>
            )}
            {activeShift ? (
              <button
                onClick={onCloseShiftClick}
                className="inline-flex items-center gap-1 rounded-md border border-[#B42318]/30 bg-white px-2 py-1 text-[11px] font-semibold text-[#B42318]"
              >
                <Lock className="h-3 w-3" /> Tutup Kasir
              </button>
            ) : (
              <button
                onClick={onOpenShiftClick}
                className="inline-flex items-center gap-1 rounded-md bg-[#147D4B] px-2.5 py-1 text-[11px] font-bold text-white"
              >
                <Unlock className="h-3 w-3" /> Buka Kasir
              </button>
            )}
          </div>
        </div>

        {/* Running Shift Omset Panel (Cash & QRIS Breakdown) */}
        {activeShift && shiftStats && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[#E3E6EC] bg-[#FAFBFD] px-3 py-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[#646D7E]">
                Omset Shift ({shiftStats.trxCount} trx):{' '}
                <strong className="text-xs text-[#141821] tabular-nums">{formatRupiah(shiftStats.totalOmset)}</strong>
              </span>
              <span className="text-[#646D7E]">
                Cash: <strong className="text-[#147D4B] tabular-nums">{formatRupiah(shiftStats.cashTotal)}</strong>
              </span>
              <span className="text-[#646D7E]">
                QRIS: <strong className="text-[#1E3A5F] tabular-nums">{formatRupiah(shiftStats.qrisTotal)}</strong>
              </span>
            </div>
            <span className="text-[#646D7E] tabular-nums">
              Modal: <strong className="text-[#3A4252]">{formatRupiah(activeShift.openingCash)}</strong>
            </span>
          </div>
        )}

        {/* Search, Category Pills & Layout Toggle */}
        <div className="space-y-2 border-b border-[#E3E6EC] bg-white px-3 py-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#646D7E]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && query.trim()) {
                    handleBarcodeResolved(query);
                    setQuery('');
                  }
                }}
                placeholder="Cari nama barang atau scan barcode..."
                className="h-9 w-full rounded-lg border border-[#E3E6EC] bg-[#F6F7F9] pl-8 pr-3 text-sm text-[#141821] outline-none focus:border-[var(--brand)] focus:bg-white"
              />
            </div>
            <button
              onClick={() => setShowScanner(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#C5CBD6] bg-white"
              style={{ color: 'var(--brand)' }}
              title="Scan Barcode Kamera"
              aria-label="Scan Barcode Kamera"
            >
              <ScanLine className="h-4 w-4" />
            </button>
            <button
              onClick={() => setIsGrid((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#C5CBD6] bg-white text-[#3A4252]"
              title={isGrid ? 'Tampilan List' : 'Tampilan Grid'}
            >
              {isGrid ? <List className="h-4 w-4" /> : <Grid2x2 className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
            <div className="flex gap-1.5">
              {categories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition"
                    style={
                      active
                        ? { backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }
                        : { backgroundColor: '#F6F7F9', color: '#3A4252' }
                    }
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
            <div className="flex shrink-0 items-center gap-1 rounded-md border border-[#E3E6EC] bg-[#FAFBFD] px-1.5 py-0.5">
              <span className="text-[10px] font-semibold text-[#646D7E]">Qty Scan:</span>
              {[1, 2, 3, 5, 10].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setScanQty(m)}
                  className="rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                  style={
                    scanQty === m
                      ? { backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }
                      : { color: '#3A4252' }
                  }
                >
                  &times;{m}
                </button>
              ))}
            </div>
          </div>
        </div>

        {scanToast && (
          <div
            className={`mx-3 mt-2 rounded-md px-3 py-1.5 text-xs font-medium ${
              scanToast.ok ? 'bg-[#EAF6F0] text-[#147D4B]' : 'bg-[#FDECEC] text-[#B42318]'
            }`}
          >
            {scanToast.text}
          </div>
        )}

        {/* Product Grid / List */}
        <div className="flex-1 overflow-y-auto p-2.5 pb-36 lg:pb-4">
          {isGrid ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {filtered.map((p) => {
                const unit = p.units.find((u) => u.isDefault) || p.units[0];
                const q = qtyForProduct(p.productId);
                const low = p.currentStockBase <= p.minStockBase;
                return (
                  <button
                    key={p.productId}
                    onClick={() => addProduct(p)}
                    className="relative flex h-[96px] flex-col justify-between rounded-xl border bg-white p-2.5 text-left transition hover:border-[#C5CBD6] active:scale-[0.99]"
                    style={{
                      backgroundColor: q > 0 ? 'var(--brand-tint)' : '#FFFFFF',
                      borderColor: q > 0 ? 'var(--brand)' : '#E3E6EC',
                    }}
                  >
                    <div className="flex items-start gap-2 pr-2">
                      {data.config.showProductThumbs && (
                        p.imageDataUrl ? (
                          <img
                            src={p.imageDataUrl}
                            alt={p.name}
                            className="h-9 w-9 shrink-0 rounded-lg border border-[#E3E6EC] object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E3E6EC] bg-[#F6F7F9] text-xs font-bold text-[#3A4252]">
                            {p.name.charAt(0).toUpperCase()}
                          </div>
                        )
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-semibold leading-snug text-[#141821]">{p.name}</p>
                        <p className={`mt-0.5 text-[10px] ${low ? 'text-[#A15C07]' : 'text-[#646D7E]'}`}>
                          Stok {p.currentStockBase} {p.baseUnit}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <p className="text-[13px] font-bold text-[#141821] tabular-nums">
                        {formatRupiah(unit?.sellPrice || 0)}
                      </p>
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F59E0B] text-white shadow-2xs">
                        {q > 0 ? <span className="text-[11px] font-bold tabular-nums">{q}</span> : <Plus className="h-4 w-4" />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-[#E3E6EC] overflow-hidden rounded-xl border border-[#E3E6EC] bg-white">
              {filtered.map((p) => {
                const unit = p.units.find((u) => u.isDefault) || p.units[0];
                const q = qtyForProduct(p.productId);
                const low = p.currentStockBase <= p.minStockBase;
                return (
                  <div
                    key={p.productId}
                    className="flex h-[54px] items-center gap-2.5 px-3"
                    style={{ backgroundColor: q > 0 ? 'var(--brand-tint)' : '#FFFFFF' }}
                  >
                    {data.config.showProductThumbs && (
                      p.imageDataUrl ? (
                        <img
                          src={p.imageDataUrl}
                          alt={p.name}
                          className="h-8 w-8 shrink-0 rounded-lg border border-[#E3E6EC] object-cover"
                        />
                      ) : (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E3E6EC] bg-[#F6F7F9] text-xs font-bold text-[#3A4252]">
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                      )
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#141821]">{p.name}</p>
                      <p className={`truncate text-[11px] ${low ? 'text-[#A15C07]' : 'text-[#646D7E]'}`}>
                        Stok {p.currentStockBase} {p.baseUnit} • {p.units.map((u) => u.unitName).join('/')}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-[#141821] tabular-nums">
                      {formatRupiah(unit?.sellPrice || 0)}
                    </p>
                    <button
                      onClick={() => addProduct(p)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F59E0B] font-bold text-white transition active:scale-95"
                    >
                      {q > 0 ? <span className="text-xs tabular-nums">{q}</span> : <Plus className="h-4.5 w-4.5" />}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Held Orders Quick Strip (Desktop/Tablet, Swagat "Running tables"-inspired) */}
        {data.heldOrders.length > 0 && (
          <div className="hidden items-center gap-2 border-t border-[#E3E6EC] bg-white px-3 py-2 lg:flex">
            <span className="text-[11px] font-semibold text-[#646D7E]">Pesanan Tertahan:</span>
            <div className="flex flex-1 gap-1.5 overflow-x-auto">
              {data.heldOrders.map((h) => (
                <button
                  key={h.holdId}
                  onClick={() => handleResumeHeld(h)}
                  className="shrink-0 rounded-md border border-[#F3D9B1] bg-[#FEF5E7] px-2.5 py-1 text-xs font-semibold text-[#A15C07] hover:bg-[#FDE8C8]"
                >
                  {h.label} ({h.items.length})
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT PANE: Persistent Desktop Live Order / Cart Panel */}
      <aside className="hidden w-80 shrink-0 flex-col border-l border-[#E3E6EC] bg-white lg:flex xl:w-96">
        <div className="flex items-center justify-between border-b border-[#E3E6EC] px-4 py-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4.5 w-4.5" style={{ color: 'var(--brand)' }} />
            <h2 className="text-sm font-bold text-[#141821]">Keranjang ({cartCount})</h2>
          </div>
          {cart.length > 0 && (
            <button
              onClick={() => setCart([])}
              className="text-xs font-semibold text-[#B42318] hover:underline"
            >
              Kosongkan
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[#646D7E]">
              <ShoppingBag className="mb-2 h-8 w-8 opacity-25" />
              <p>Pilih produk atau scan barcode untuk memulai transaksi.</p>
            </div>
          ) : (
            renderCartItems()
          )}
        </div>

        <div className="space-y-2 border-t border-[#E3E6EC] bg-[#FAFBFD] p-4">
          {cart.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5">
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Pelanggan (opsional)"
                className="h-8 rounded-md border border-[#E3E6EC] bg-white px-2 text-xs"
              />
              <input
                type="number"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                placeholder="Diskon (Rp)"
                className="h-8 rounded-md border border-[#E3E6EC] bg-white px-2 text-xs tabular-nums"
              />
              <input
                value={orderNote}
                onChange={(e) => setOrderNote(e.target.value)}
                placeholder="Catatan pesanan (opsional)"
                className="col-span-2 h-8 rounded-md border border-[#E3E6EC] bg-white px-2 text-xs"
              />
            </div>
          )}
          <div className="flex items-center justify-between text-xs text-[#646D7E]">
            <span>Subtotal ({cartCount} item)</span>
            <span className="font-semibold text-[#141821] tabular-nums">{formatRupiah(cartGross)}</span>
          </div>
          {cartDiscount > 0 && (
            <div className="flex items-center justify-between text-xs text-[#B42318]">
              <span>Diskon</span>
              <span className="font-semibold tabular-nums">-{formatRupiah(cartDiscount)}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-base font-extrabold text-[#141821]">
            <span>Total</span>
            <span className="tabular-nums">{formatRupiah(cartTotal)}</span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              disabled={cart.length === 0}
              onClick={() => setShowHoldLabelModal(true)}
              className="inline-flex h-11 items-center justify-center gap-1 rounded-lg border border-[#C5CBD6] bg-white text-xs font-bold text-[#3A4252] disabled:opacity-40"
            >
              <PauseCircle className="h-4 w-4 text-[#A15C07]" /> Tahan
            </button>
            <button
              disabled={cart.length === 0}
              onClick={openPayment}
              className="col-span-2 h-11 rounded-lg bg-[#F59E0B] text-sm font-bold text-[#141821] transition hover:brightness-95 disabled:opacity-40"
            >
              Bayar Sekarang
            </button>
          </div>
        </div>
      </aside>

      {/* MOBILE Always-Visible Active Cart + Sticky Bottom Cart Bar */}
      <div className="fixed bottom-16 left-0 right-0 z-20 border-t border-[#E3E6EC] bg-white shadow-[0_-4px_14px_rgba(0,0,0,0.08)] md:left-60 lg:hidden">
        {cart.length > 0 && mobileCartExpanded && (
          <div className="max-h-40 overflow-y-auto border-b border-[#E3E6EC] bg-[#FAFBFD] px-3 py-1">
            {renderCartItems()}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <button
            onClick={() =>
              cart.length > 0
                ? setMobileCartExpanded((v) => !v)
                : undefined
            }
            onDoubleClick={() => cart.length > 0 && setShowCartSheet(true)}
            className="min-w-0 flex-1 text-left"
          >
            <p className="text-[11px] text-[#646D7E]">
              {cart.length > 0
                ? `${cartCount} item • ${mobileCartExpanded ? 'ketuk sembunyikan' : 'ketuk lihat isi'}`
                : 'Keranjang kosong'}
            </p>
            <p className="text-lg font-bold leading-tight text-[#141821] tabular-nums">
              {formatRupiah(cartTotal)}
            </p>
          </button>
          {cart.length > 0 && (
            <>
              <button
                onClick={() => setShowCartSheet(true)}
                className="inline-flex h-10 items-center rounded-lg border border-[#E3E6EC] bg-[#F6F7F9] px-2.5 text-[11px] font-semibold text-[#3A4252]"
              >
                Diskon
              </button>
              <button
                onClick={() => setShowHoldLabelModal(true)}
                className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#C5CBD6] bg-white px-2.5 text-xs font-semibold text-[#3A4252]"
              >
                <PauseCircle className="h-4 w-4 text-[#A15C07]" />
                Tahan
              </button>
            </>
          )}
          <button
            disabled={cart.length === 0}
            onClick={openPayment}
            className="h-10 rounded-lg bg-[#F59E0B] px-5 text-sm font-bold text-[#141821] transition disabled:opacity-40"
          >
            Bayar
          </button>
        </div>
      </div>

      {/* Mobile Expandable Cart Sheet */}
      {showCartSheet && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/40 lg:hidden">
          <div className="w-full rounded-t-xl bg-white p-4">
            <div className="mb-3 flex items-center justify-between border-b border-[#E3E6EC] pb-2">
              <h3 className="text-base font-bold text-[#141821]">Detail Keranjang</h3>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowHoldLabelModal(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#A15C07]"
                >
                  <PauseCircle className="h-3.5 w-3.5" /> Tahan
                </button>
                <button
                  onClick={() => {
                    setCart([]);
                    setShowCartSheet(false);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B42318]"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Kosongkan
                </button>
                <button onClick={() => setShowCartSheet(false)} className="rounded p-1 hover:bg-[#F6F7F9]">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto">{renderCartItems()}</div>
          </div>
        </div>
      )}

      {/* Hold Label Modal */}
      {showHoldLabelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Tahan Pesanan</h3>
              <button onClick={() => setShowHoldLabelModal(false)}><X className="h-4 w-4" /></button>
            </div>
            <input
              value={holdLabel}
              onChange={(e) => setHoldLabel(e.target.value)}
              placeholder="Label / nama pembeli (mis. Ibu Rina / Meja 3)"
              className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm"
            />
            <button
              onClick={handleConfirmHold}
              className="h-10 w-full rounded-md text-sm font-bold"
              style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
            >
              Simpan ke Pesanan Tertahan
            </button>
          </div>
        </div>
      )}

      {/* Held Orders List Modal */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between border-b border-[#E3E6EC] pb-2">
              <h3 className="text-base font-bold">Pesanan Tertahan ({data.heldOrders.length})</h3>
              <button onClick={() => setShowHeldModal(false)}><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-80 divide-y divide-[#E3E6EC] overflow-y-auto">
              {data.heldOrders.map((h) => {
                const sum = h.items.reduce((s, it) => s + it.qtyUnit * it.sellPriceUnit, 0);
                return (
                  <div key={h.holdId} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#141821]">{h.label}</p>
                      <p className="text-[11px] text-[#646D7E] tabular-nums">
                        {h.items.length} baris • {formatRupiah(sum)} • {new Date(h.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <button
                      onClick={() => handleResumeHeld(h)}
                      className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-bold"
                      style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
                    >
                      <Play className="h-3.5 w-3.5" /> Lanjut
                    </button>
                    <button
                      onClick={() => onDeleteHeldOrder(h.holdId)}
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E3E6EC] text-[#B42318]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-xs text-[#646D7E]">Total Tagihan</p>
                <p className="text-2xl font-bold text-[#141821] tabular-nums">{formatRupiah(cartTotal)}</p>
              </div>
              <button onClick={() => setShowPayModal(false)} className="rounded p-1 hover:bg-[#F6F7F9]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 grid grid-cols-3 gap-1.5">
              <button
                onClick={() => setPayMethod('CASH')}
                className="flex items-center justify-center gap-1.5 rounded-md border py-2.5 text-xs font-semibold"
                style={
                  payMethod === 'CASH'
                    ? { borderColor: 'var(--brand)', backgroundColor: 'var(--brand-tint)', color: 'var(--brand)' }
                    : { borderColor: '#E3E6EC', color: '#3A4252' }
                }
              >
                <Banknote className="h-4 w-4" /> Tunai
              </button>
              <button
                onClick={() => setPayMethod('QRIS')}
                className="flex items-center justify-center gap-1.5 rounded-md border py-2.5 text-xs font-semibold"
                style={
                  payMethod === 'QRIS'
                    ? { borderColor: 'var(--brand)', backgroundColor: 'var(--brand-tint)', color: 'var(--brand)' }
                    : { borderColor: '#E3E6EC', color: '#3A4252' }
                }
              >
                <QrCode className="h-4 w-4" /> QRIS
              </button>
              <button
                onClick={() => setPayMethod('SPLIT')}
                className="flex items-center justify-center gap-1.5 rounded-md border py-2.5 text-xs font-semibold"
                style={
                  payMethod === 'SPLIT'
                    ? { borderColor: 'var(--brand)', backgroundColor: 'var(--brand-tint)', color: 'var(--brand)' }
                    : { borderColor: '#E3E6EC', color: '#3A4252' }
                }
              >
                Campur
              </button>
            </div>

            {payMethod === 'SPLIT' ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#3A4252]">Bagian Tunai (Rp)</label>
                  <input
                    type="number"
                    value={splitCashInput}
                    onChange={(e) => setSplitCashInput(e.target.value)}
                    className="h-11 w-full rounded-md border border-[#C5CBD6] px-3 text-base font-bold tabular-nums outline-none focus:border-[var(--brand)]"
                  />
                </div>
                <div className="flex items-center justify-between rounded-md bg-[#F6F7F9] px-3 py-2 text-sm">
                  <span className="text-[#646D7E]">Sisa QRIS</span>
                  <span className="font-bold text-[#141821] tabular-nums">
                    {formatRupiah(
                      Math.max(
                        0,
                        cartTotal - Math.min(cartTotal, Math.max(0, parseInt(splitCashInput.replace(/[^0-9]/g, ''), 10) || 0))
                      )
                    )}
                  </span>
                </div>
              </div>
            ) : payMethod === 'CASH' ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#3A4252]">Uang Diterima (Rp)</label>
                  <input
                    type="number"
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    className="h-11 w-full rounded-md border border-[#C5CBD6] px-3 text-base font-bold tabular-nums outline-none focus:border-[var(--brand)]"
                  />
                </div>
                <div className="flex gap-1.5">
                  {[cartTotal, 20000, 50000, 100000].map((preset) => (
                    <button
                      key={preset}
                      onClick={() => setCashInput(String(preset))}
                      className="flex-1 rounded border border-[#E3E6EC] bg-[#F6F7F9] py-1.5 text-[11px] font-semibold text-[#3A4252] tabular-nums"
                    >
                      {preset === cartTotal ? 'Pas' : formatRupiah(preset).replace('Rp', '')}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-md bg-[#F6F7F9] px-3 py-2 text-sm">
                  <span className="text-[#646D7E]">Kembalian</span>
                  <span className="font-bold text-[#147D4B] tabular-nums">{formatRupiah(cashChange)}</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-center">
                {data.config.qrisImagePublicUrl || data.config.qrisImageDataUrl ? (
                  <img
                    src={data.config.qrisImagePublicUrl || data.config.qrisImageDataUrl}
                    alt="QRIS Toko"
                    className="mx-auto max-h-56 rounded-lg border border-[#E3E6EC] object-contain"
                  />
                ) : (
                  <div className="rounded-lg border border-dashed border-[#C5CBD6] bg-[#F6F7F9] p-6 text-xs text-[#646D7E]">
                    Gambar QRIS toko belum diunggah.
                    <br />
                    Upload di tab <strong>Pengaturan</strong> agar tampil otomatis di sini.
                  </div>
                )}
                <p className="text-xs text-[#646D7E]">
                  Setelah pembeli bayar dan notif masuk di HP merchant, tekan tombol konfirmasi di bawah.
                </p>
              </div>
            )}

            <button
              onClick={confirmSale}
              className="mt-4 h-11 w-full rounded-md text-sm font-bold"
              style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
            >
              {payMethod === 'CASH' ? 'Selesaikan Pembayaran Tunai' : 'Konfirmasi QRIS Sudah Masuk'}
            </button>
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner Modal */}
      {showScanner && (
        <BarcodeScannerModal
          title="Scan Barcode Produk (Kasir)"
          consensusFrames={2}
          onDetected={handleBarcodeResolved}
          onClose={() => setShowScanner(false)}
        />
      )}

      {/* Done & Print Receipt Modal */}
      {doneSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center gap-2 text-[#147D4B]">
              <CheckCircle2 className="h-5 w-5" />
              <h3 className="text-base font-bold">Transaksi Berhasil!</h3>
            </div>
            <div id="receipt-print-area">
              <ReceiptPreview config={data.config} cashierName={currentUser.displayName} sale={doneSale} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => window.print()}
                className="flex h-10 items-center justify-center gap-1.5 rounded-md border border-[#C5CBD6] text-sm font-semibold text-[#141821]"
              >
                <Printer className="h-4 w-4" /> Cetak Struk
              </button>
              <button
                onClick={() => setDoneSale(null)}
                className="h-10 rounded-md text-sm font-bold"
                style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
              >
                Transaksi Baru
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
