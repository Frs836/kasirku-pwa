import { useState } from 'react';
import { ClipboardCheck, PackagePlus, Plus, ScanLine, X } from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { useHidBarcodeScanner } from '../hooks/useHidBarcodeScanner';
import { canViewHpp } from '../lib/auth';
import { calculateNextWacBase, formatRupiah } from '../lib/math';
import type { AppData, Product, RoleId } from '../types';

interface Props {
  data: AppData;
  activeRole: RoleId;
  onAddProduct: (product: Product) => void;
  onRestock: (productId: string, qtyBaseDelta: number, unitCostBase: number, note: string) => void;
  onOpname: (productId: string, actualStockBase: number, note: string) => void;
}

export function StokPage({ data, activeRole, onAddProduct, onRestock, onOpname }: Props) {
  const [subTab, setSubTab] = useState<'produk' | 'mutasi'>('produk');
  const [showAdd, setShowAdd] = useState(false);
  const [showScanForAdd, setShowScanForAdd] = useState(false);
  const [restockProd, setRestockProd] = useState<Product | null>(null);
  const [opnameProd, setOpnameProd] = useState<Product | null>(null);

  // Add product form
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Umum');
  const [sellPrice, setSellPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [initialStock, setInitialStock] = useState('0');
  const [barcode, setBarcode] = useState('');
  const [addError, setAddError] = useState('');

  // Restock form
  const [restockUnitId, setRestockUnitId] = useState('');
  const [restockQty, setRestockQty] = useState('1');
  const [restockTotalCost, setRestockTotalCost] = useState('');
  const [restockError, setRestockError] = useState('');

  // Opname form
  const [opnameActual, setOpnameActual] = useState('');
  const [opnameNote, setOpnameNote] = useState('');
  const [opnameError, setOpnameError] = useState('');

  const showHpp = canViewHpp(activeRole);

  useHidBarcodeScanner({
    enabled: showAdd && !showScanForAdd,
    onScan: (code) => setBarcode(code),
  });

  const handleSaveNew = () => {
    const cleanName = name.trim();
    const sell = parseInt(sellPrice.replace(/[^0-9]/g, ''), 10) || 0;
    const cost = Math.max(0, parseInt(costPrice.replace(/[^0-9]/g, ''), 10) || 0);
    const stock = Math.max(0, parseInt(initialStock.replace(/[^0-9]/g, ''), 10) || 0);

    if (!cleanName) {
      setAddError('Nama barang wajib diisi.');
      return;
    }
    if (sell <= 0) {
      setAddError('Harga jual harus lebih dari Rp0.');
      return;
    }
    setAddError('');

    const pid = `P-${Date.now()}`;
    onAddProduct({
      productId: pid,
      name: cleanName,
      category: category.trim() || 'Umum',
      baseUnit: 'pcs',
      currentStockBase: stock,
      wacCostBase: cost,
      minStockBase: 5,
      units: [
        {
          unitId: `${pid}-PCS`,
          unitName: 'pcs',
          barcode: barcode.trim(),
          conversionToBase: 1,
          sellPrice: sell,
          isDefault: true,
        },
      ],
    });
    setName('');
    setSellPrice('');
    setCostPrice('');
    setInitialStock('0');
    setBarcode('');
    setShowAdd(false);
  };

  const selectedUnit = restockProd
    ? restockProd.units.find((u) => u.unitId === restockUnitId) ||
      restockProd.units.find((u) => u.isDefault) ||
      restockProd.units[0]
    : null;

  const qtyUnitNum = parseInt(restockQty.replace(/[^0-9]/g, ''), 10) || 0;
  const totalCostNum = Math.max(0, parseInt(restockTotalCost.replace(/[^0-9]/g, ''), 10) || 0);
  const conversion = selectedUnit?.conversionToBase || 1;
  const qtyBaseDelta = qtyUnitNum * conversion;
  const unitCostBase = qtyBaseDelta > 0 ? Math.round(totalCostNum / qtyBaseDelta) : 0;

  const previewWac =
    restockProd && qtyBaseDelta > 0
      ? calculateNextWacBase(
          restockProd.currentStockBase,
          restockProd.wacCostBase,
          qtyBaseDelta,
          unitCostBase
        )
      : restockProd?.wacCostBase ?? 0;

  const handleConfirmRestock = () => {
    if (!restockProd || !selectedUnit) return;
    if (qtyUnitNum <= 0) {
      setRestockError('Jumlah beli harus lebih dari 0.');
      return;
    }
    setRestockError('');
    onRestock(
      restockProd.productId,
      qtyBaseDelta,
      unitCostBase,
      `Restock ${qtyUnitNum} ${selectedUnit.unitName} (+${qtyBaseDelta} ${restockProd.baseUnit})`
    );
    setRestockProd(null);
    setRestockQty('1');
    setRestockTotalCost('');
  };

  const handleConfirmOpname = () => {
    if (!opnameProd) return;
    const actual = parseInt(opnameActual.replace(/[^0-9]/g, ''), 10);
    if (!Number.isFinite(actual) || actual < 0) {
      setOpnameError('Stok fisik wajib angka >= 0.');
      return;
    }
    if (!opnameNote.trim()) {
      setOpnameError('Alasan penyesuaian stok wajib diisi.');
      return;
    }
    onOpname(opnameProd.productId, actual, opnameNote.trim());
    setOpnameProd(null);
    setOpnameActual('');
    setOpnameNote('');
    setOpnameError('');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 pb-24 md:pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-[#141821]">Stok & Mutasi Gudang</h1>
          <p className="text-xs text-[#646D7E]">
            Restock multi-satuan, opname, dan ledger mutasi stok masuk/keluar.
          </p>
        </div>
        <button
          onClick={() => {
            setAddError('');
            setShowAdd(true);
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-bold"
          style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
        >
          <Plus className="h-4 w-4" /> Tambah Barang
        </button>
      </div>

      {/* Sub-tabs: Daftar Produk | Riwayat Mutasi */}
      <div className="flex gap-1.5 border-b border-[#E3E6EC] pb-2">
        {[
          { id: 'produk' as const, label: `Daftar Produk (${data.products.length})` },
          { id: 'mutasi' as const, label: `Riwayat Mutasi (${data.stockMovements.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className="rounded-md px-3 py-1.5 text-xs font-semibold transition"
            style={
              subTab === t.id
                ? { backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }
                : { backgroundColor: '#FFFFFF', color: '#3A4252', border: '1px solid #E3E6EC' }
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'produk' ? (
        <div className="overflow-hidden rounded-xl border border-[#E3E6EC] bg-white">
          <div className="divide-y divide-[#E3E6EC]">
            {data.products.map((p) => {
              const unit = p.units.find((u) => u.isDefault) || p.units[0];
              const low = p.currentStockBase <= p.minStockBase;
              return (
                <div key={p.productId} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#141821]">{p.name}</p>
                    <p className="text-[11px] text-[#646D7E] tabular-nums">
                      Jual {formatRupiah(unit?.sellPrice || 0)}
                      {showHpp ? ` • WAC ${formatRupiah(p.wacCostBase)}/${p.baseUnit}` : ''} •{' '}
                      {p.units.map((u) => u.unitName).join('/')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-bold tabular-nums ${low ? 'text-[#A15C07]' : 'text-[#141821]'}`}>
                      {p.currentStockBase} {p.baseUnit}
                    </p>
                    {low && <p className="text-[10px] font-medium text-[#A15C07]">Menipis</p>}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => {
                        const def = p.units.find((u) => u.isDefault) || p.units[0];
                        setRestockProd(p);
                        setRestockUnitId(def.unitId);
                        setRestockQty('1');
                        setRestockTotalCost(String(p.wacCostBase * def.conversionToBase));
                        setRestockError('');
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-[#C5CBD6] bg-white px-2.5 text-xs font-semibold text-[#141821] hover:bg-[#F6F7F9]"
                    >
                      <PackagePlus className="h-3.5 w-3.5" /> Restock
                    </button>
                    <button
                      onClick={() => {
                        setOpnameProd(p);
                        setOpnameActual(String(p.currentStockBase));
                        setOpnameNote('');
                        setOpnameError('');
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-[#C5CBD6] bg-white px-2.5 text-xs font-semibold text-[#3A4252] hover:bg-[#F6F7F9]"
                      title="Stock Opname"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" /> Opname
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E3E6EC] bg-white">
          {data.stockMovements.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#646D7E]">
              Belum ada mutasi stok. Penjualan, restock, void, dan opname akan tercatat otomatis di sini.
            </p>
          ) : (
            <div className="divide-y divide-[#E3E6EC]">
              {data.stockMovements.slice(0, 60).map((m) => {
                const isIn = m.qtyBaseDelta >= 0;
                return (
                  <div key={m.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            m.type === 'SALE'
                              ? 'bg-[#FDECEC] text-[#B42318]'
                              : m.type === 'PURCHASE' || m.type === 'VOID_IN'
                                ? 'bg-[#EAF6F0] text-[#147D4B]'
                                : 'bg-[#FEF5E7] text-[#A15C07]'
                          }`}
                        >
                          {m.type}
                        </span>
                        <p className="truncate text-sm font-semibold text-[#141821]">{m.productName}</p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#646D7E]">
                        {new Date(m.createdAt).toLocaleString('id-ID')} • {m.actorName}
                        {m.note ? ` • ${m.note}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className={`text-sm font-bold tabular-nums ${
                          isIn ? 'text-[#147D4B]' : 'text-[#B42318]'
                        }`}
                      >
                        {isIn ? `+${m.qtyBaseDelta}` : m.qtyBaseDelta} pcs
                      </p>
                      <p className="text-[11px] text-[#646D7E] tabular-nums">
                        Sisa: {m.stockAfterBase} {showHpp ? `• WAC ${formatRupiah(m.wacAfterBase)}` : ''}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Add Product Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Tambah Barang Baru</h3>
              <button onClick={() => setShowAdd(false)}><X className="h-5 w-5" /></button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#3A4252]">Nama barang *</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Mis. Mie Sedaap Goreng" className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#3A4252]">Kategori</label>
              <input value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3A4252]">Harga jual (Rp) *</label>
                <input type="number" value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} placeholder="3500" className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3A4252]">Modal / HPP (Rp)</label>
                <input type="number" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} placeholder="2700" className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tabular-nums" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3A4252]">Stok awal (pcs)</label>
                <input type="number" value={initialStock} onChange={(e) => setInitialStock(e.target.value)} className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3A4252]">Barcode (opsional)</label>
                <div className="flex gap-1">
                  <input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="EAN/UPC" className="h-10 min-w-0 flex-1 rounded-md border border-[#C5CBD6] px-2.5 text-sm" />
                  <button
                    type="button"
                    onClick={() => setShowScanForAdd(true)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#C5CBD6] bg-[#F6F7F9]"
                    style={{ color: 'var(--brand)' }}
                    title="Scan Barcode"
                  >
                    <ScanLine className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
            {addError && <p className="text-xs font-medium text-[#B42318]">{addError}</p>}
            <button onClick={handleSaveNew} className="h-10 w-full rounded-md text-sm font-bold" style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}>
              Simpan Barang
            </button>
          </div>
        </div>
      )}

      {showScanForAdd && (
        <BarcodeScannerModal
          title="Scan Barcode untuk Produk Baru"
          onDetected={(code) => setBarcode(code)}
          onClose={() => setShowScanForAdd(false)}
        />
      )}

      {/* Multi-Tier Restock Modal */}
      {restockProd && selectedUnit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Restock: {restockProd.name}</h3>
              <button onClick={() => setRestockProd(null)}><X className="h-5 w-5" /></button>
            </div>
            <p className="text-xs text-[#646D7E]">
              Stok saat ini: <strong>{restockProd.currentStockBase} {restockProd.baseUnit}</strong>
              {showHpp ? ` • HPP WAC: ${formatRupiah(restockProd.wacCostBase)}` : ''}
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium">Satuan Pembelian</label>
              <select
                value={selectedUnit.unitId}
                onChange={(e) => {
                  const next = restockProd.units.find((u) => u.unitId === e.target.value);
                  setRestockUnitId(e.target.value);
                  if (next) {
                    setRestockTotalCost(String(restockProd.wacCostBase * next.conversionToBase * Math.max(1, qtyUnitNum)));
                  }
                }}
                className="h-10 w-full rounded-md border border-[#C5CBD6] bg-white px-3 text-sm"
              >
                {restockProd.units.map((u) => (
                  <option key={u.unitId} value={u.unitId}>
                    {u.unitName} (isi {u.conversionToBase} {restockProd.baseUnit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Jumlah Masuk ({selectedUnit.unitName})</label>
              <input type="number" value={restockQty} onChange={(e) => setRestockQty(e.target.value)} className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm font-semibold tabular-nums" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Total Harga Beli Semua (Rp)</label>
              <input type="number" value={restockTotalCost} onChange={(e) => setRestockTotalCost(e.target.value)} className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm font-semibold tabular-nums" />
            </div>
            <div className="space-y-0.5 rounded-md bg-[#F6F7F9] px-3 py-2 text-xs text-[#3A4252]">
              <p>
                Konversi: <strong className="tabular-nums">+{qtyBaseDelta} {restockProd.baseUnit}</strong> ({formatRupiah(unitCostBase)}/{restockProd.baseUnit})
              </p>
              {showHpp && (
                <p>
                  HPP WAC baru: <strong className="tabular-nums">{formatRupiah(previewWac)}/{restockProd.baseUnit}</strong>
                  {restockProd.currentStockBase <= 0 && <span className="ml-1 text-[#147D4B]">(reset)</span>}
                </p>
              )}
            </div>
            {restockError && <p className="text-xs font-medium text-[#B42318]">{restockError}</p>}
            <button onClick={handleConfirmRestock} className="h-10 w-full rounded-md text-sm font-bold" style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}>
              Simpan Stok Masuk
            </button>
          </div>
        </div>
      )}

      {/* Stock Opname Modal */}
      {opnameProd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Stock Opname: {opnameProd.name}</h3>
              <button onClick={() => setOpnameProd(null)}><X className="h-5 w-5" /></button>
            </div>
            <p className="text-xs text-[#646D7E]">
              Stok tercatat sistem: <strong>{opnameProd.currentStockBase} {opnameProd.baseUnit}</strong>
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium">Stok Fisik Terhitung ({opnameProd.baseUnit}) *</label>
              <input type="number" value={opnameActual} onChange={(e) => setOpnameActual(e.target.value)} className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm font-bold tabular-nums" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Alasan Penyesuaian *</label>
              <input value={opnameNote} onChange={(e) => setOpnameNote(e.target.value)} placeholder="Mis. Barang rusak / selisih hitung" className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm" />
            </div>
            {opnameError && <p className="text-xs font-medium text-[#B42318]">{opnameError}</p>}
            <button onClick={handleConfirmOpname} className="h-10 w-full rounded-md text-sm font-bold" style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}>
              Simpan Penyesuaian Stok
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
