import { useMemo, useState } from 'react';
import { ClipboardCheck, PackagePlus, Pencil, Plus, ScanLine, Search, Upload, X } from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { useHidBarcodeScanner } from '../hooks/useHidBarcodeScanner';
import { canViewHpp } from '../lib/auth';
import { compressImageToDataUrl } from '../lib/imageCompress';
import { calculateNextWacBase, formatRupiah } from '../lib/math';
import type { AppData, Product, ProductUnit, RoleId } from '../types';

interface Props {
  data: AppData;
  activeRole: RoleId;
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onRestock: (productId: string, qtyBaseDelta: number, unitCostBase: number, note: string) => void;
  onOpname: (productId: string, actualStockBase: number, note: string) => void;
}

export function StokPage({
  data,
  activeRole,
  onAddProduct,
  onUpdateProduct,
  onRestock,
  onOpname,
}: Props) {
  const [subTab, setSubTab] = useState<'produk' | 'mutasi'>('produk');
  const [search, setSearch] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);

  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [showAddOrEdit, setShowAddOrEdit] = useState(false);
  const [showScanForForm, setShowScanForForm] = useState(false);
  const [restockProd, setRestockProd] = useState<Product | null>(null);
  const [opnameProd, setOpnameProd] = useState<Product | null>(null);

  // Add / Edit product form
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Umum');
  const [sellPrice, setSellPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [initialStock, setInitialStock] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [barcode, setBarcode] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [extraUnits, setExtraUnits] = useState<ProductUnit[]>([]);
  const [formError, setFormError] = useState('');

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
    enabled: showAddOrEdit && !showScanForForm,
    onScan: (code) => setBarcode(code),
  });

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      if (onlyLow && p.currentStockBase > p.minStockBase) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.units.some((u) => u.barcode.toLowerCase().includes(q))
      );
    });
  }, [data.products, search, onlyLow]);

  const openAddModal = () => {
    setEditingProd(null);
    setName('');
    setCategory('Umum');
    setSellPrice('');
    setCostPrice('');
    setInitialStock('0');
    setMinStock('5');
    setBarcode('');
    setImageDataUrl('');
    setExtraUnits([]);
    setFormError('');
    setShowAddOrEdit(true);
  };

  const openEditModal = (p: Product) => {
    const def = p.units.find((u) => u.isDefault) || p.units[0];
    setEditingProd(p);
    setName(p.name);
    setCategory(p.category);
    setSellPrice(String(def?.sellPrice || 0));
    setCostPrice(String(p.wacCostBase));
    setInitialStock(String(p.currentStockBase));
    setMinStock(String(p.minStockBase));
    setBarcode(def?.barcode || '');
    setImageDataUrl(p.imageDataUrl || '');
    setExtraUnits(p.units.filter((u) => u.unitId !== def?.unitId));
    setFormError('');
    setShowAddOrEdit(true);
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setImageDataUrl(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memproses foto.');
    }
  };

  const handleSaveProduct = () => {
    const cleanName = name.trim();
    const sell = parseInt(sellPrice.replace(/[^0-9]/g, ''), 10) || 0;
    const cost = Math.max(0, parseInt(costPrice.replace(/[^0-9]/g, ''), 10) || 0);
    const stock = Math.max(0, parseInt(initialStock.replace(/[^0-9]/g, ''), 10) || 0);
    const minSt = Math.max(0, parseInt(minStock.replace(/[^0-9]/g, ''), 10) || 5);

    if (!cleanName) {
      setFormError('Nama barang wajib diisi.');
      return;
    }
    if (sell <= 0) {
      setFormError('Harga jual harus lebih dari Rp0.');
      return;
    }
    setFormError('');

    const pid = editingProd?.productId || `P-${Date.now()}`;
    const defUnitId = editingProd?.units.find((u) => u.isDefault)?.unitId || `${pid}-PCS`;
    const baseUnitObj: ProductUnit = {
      unitId: defUnitId,
      unitName: 'pcs',
      barcode: barcode.trim(),
      conversionToBase: 1,
      sellPrice: sell,
      isDefault: true,
    };
    const validExtras = extraUnits.filter(
      (u) => u.unitName.trim() && u.conversionToBase >= 1 && u.sellPrice > 0
    );

    const payload: Product = {
      productId: pid,
      name: cleanName,
      category: category.trim() || 'Umum',
      baseUnit: 'pcs',
      currentStockBase: editingProd ? editingProd.currentStockBase : stock,
      wacCostBase: editingProd ? editingProd.wacCostBase : cost,
      minStockBase: minSt,
      imageDataUrl: imageDataUrl || undefined,
      units: [baseUnitObj, ...validExtras],
    };

    if (editingProd) {
      onUpdateProduct(payload);
    } else {
      onAddProduct(payload);
    }
    setShowAddOrEdit(false);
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
            Foto produk (&lt; 40 KB), satuan bertingkat (pcs/pak/dus), restock WAC & opname.
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold"
          style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
        >
          <Plus className="h-4 w-4" /> Tambah Barang
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E6EC] pb-2">
        <div className="flex gap-1.5">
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
        {subTab === 'produk' && (
          <label className="flex items-center gap-1.5 text-xs font-medium text-[#3A4252]">
            <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
            Hanya stok menipis
          </label>
        )}
      </div>

      {subTab === 'produk' ? (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#646D7E]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama barang, kategori, atau barcode..."
              className="h-9 w-full rounded-lg border border-[#E3E6EC] bg-white pl-9 pr-3 text-sm outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-[#E3E6EC] bg-white">
            <div className="divide-y divide-[#E3E6EC]">
              {filteredProducts.map((p) => {
                const unit = p.units.find((u) => u.isDefault) || p.units[0];
                const low = p.currentStockBase <= p.minStockBase;
                return (
                  <div key={p.productId} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      {p.imageDataUrl ? (
                        <img
                          src={p.imageDataUrl}
                          alt={p.name}
                          className="h-9 w-9 shrink-0 rounded-lg border border-[#E3E6EC] object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E3E6EC] bg-[#F6F7F9] text-xs font-bold text-[#3A4252]">
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[#141821]">{p.name}</p>
                        <p className="text-[11px] text-[#646D7E] tabular-nums">
                          {p.category} • Jual {formatRupiah(unit?.sellPrice || 0)}
                          {showHpp ? ` • WAC ${formatRupiah(p.wacCostBase)}` : ''} •{' '}
                          {p.units.map((u) => u.unitName).join('/')}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-bold tabular-nums ${low ? 'text-[#A15C07]' : 'text-[#141821]'}`}>
                        {p.currentStockBase} {p.baseUnit}
                      </p>
                      {low && <p className="text-[10px] font-medium text-[#A15C07]">Menipis</p>}
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={() => openEditModal(p)}
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-[#C5CBD6] bg-white text-[#3A4252] hover:bg-[#F6F7F9]"
                        title="Edit Produk & Satuan"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          const def = p.units.find((u) => u.isDefault) || p.units[0];
                          setRestockProd(p);
                          setRestockUnitId(def.unitId);
                          setRestockQty('1');
                          setRestockTotalCost(String(p.wacCostBase * def.conversionToBase));
                          setRestockError('');
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#C5CBD6] bg-white px-2 text-xs font-semibold text-[#141821] hover:bg-[#F6F7F9]"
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
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#C5CBD6] bg-white px-2 text-xs font-semibold text-[#3A4252] hover:bg-[#F6F7F9]"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" /> Opname
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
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

      {/* Add / Edit Product Modal */}
      {showAddOrEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editingProd ? 'Edit Produk & Satuan' : 'Tambah Barang Baru'}</h3>
              <button onClick={() => setShowAddOrEdit(false)}><X className="h-5 w-5" /></button>
            </div>

            <div className="flex items-center gap-3">
              {imageDataUrl ? (
                <img src={imageDataUrl} alt="Preview" className="h-14 w-14 rounded-lg border border-[#E3E6EC] object-cover" />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-dashed border-[#C5CBD6] bg-[#F6F7F9] text-xs text-[#646D7E]">
                  Foto
                </div>
              )}
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-[#C5CBD6] bg-white px-3 text-xs font-semibold text-[#141821]">
                <Upload className="h-3.5 w-3.5" />
                {imageDataUrl ? 'Ganti Foto (<40KB)' : 'Upload Foto (<40KB)'}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => void handlePhotoUpload(e.target.files?.[0])} />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-medium text-[#3A4252]">Nama barang *</label>
                <input value={name} onChange={(e) => setName(e.target.value)} className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3A4252]">Kategori</label>
                <input value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3A4252]">Batas Stok Tipis</label>
                <input type="number" value={minStock} onChange={(e) => setMinStock(e.target.value)} className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3A4252]">Harga Jual /pcs (Rp) *</label>
                <input type="number" value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tabular-nums" />
              </div>
              {!editingProd && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#3A4252]">Modal Awal (Rp)</label>
                    <input type="number" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#3A4252]">Stok Awal (pcs)</label>
                    <input type="number" value={initialStock} onChange={(e) => setInitialStock(e.target.value)} className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tabular-nums" />
                  </div>
                </>
              )}
              <div className={editingProd ? 'col-span-1' : 'col-span-1'}>
                <label className="mb-1 block text-xs font-medium text-[#3A4252]">Barcode pcs</label>
                <div className="flex gap-1">
                  <input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="EAN/UPC" className="h-9 min-w-0 flex-1 rounded-md border border-[#C5CBD6] px-2 text-xs" />
                  <button
                    type="button"
                    onClick={() => setShowScanForForm(true)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#C5CBD6] bg-[#F6F7F9]"
                    style={{ color: 'var(--brand)' }}
                  >
                    <ScanLine className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Multi-tier Extra Units (pak / dus) */}
            <div className="space-y-2 rounded-lg border border-[#E3E6EC] bg-[#FAFBFD] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#3A4252]">Satuan Tambahan (pak / dus)</span>
                <button
                  type="button"
                  onClick={() =>
                    setExtraUnits((prev) => [
                      ...prev,
                      {
                        unitId: `U-${Date.now()}`,
                        unitName: 'dus',
                        barcode: '',
                        conversionToBase: 12,
                        sellPrice: 0,
                      },
                    ])
                  }
                  className="text-xs font-bold"
                  style={{ color: 'var(--brand)' }}
                >
                  + Tambah Satuan
                </button>
              </div>
              {extraUnits.map((u, idx) => (
                <div key={u.unitId} className="grid grid-cols-4 gap-1.5">
                  <input
                    value={u.unitName}
                    onChange={(e) =>
                      setExtraUnits((prev) => prev.map((x, i) => (i === idx ? { ...x, unitName: e.target.value } : x)))
                    }
                    placeholder="dus"
                    className="h-8 rounded border border-[#C5CBD6] bg-white px-2 text-xs"
                  />
                  <input
                    type="number"
                    value={u.conversionToBase}
                    onChange={(e) =>
                      setExtraUnits((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, conversionToBase: parseInt(e.target.value, 10) || 1 } : x))
                      )
                    }
                    placeholder="Isi pcs"
                    className="h-8 rounded border border-[#C5CBD6] bg-white px-2 text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    value={u.sellPrice || ''}
                    onChange={(e) =>
                      setExtraUnits((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, sellPrice: parseInt(e.target.value, 10) || 0 } : x))
                      )
                    }
                    placeholder="Harga Rp"
                    className="h-8 rounded border border-[#C5CBD6] bg-white px-2 text-xs tabular-nums"
                  />
                  <input
                    value={u.barcode}
                    onChange={(e) =>
                      setExtraUnits((prev) => prev.map((x, i) => (i === idx ? { ...x, barcode: e.target.value } : x)))
                    }
                    placeholder="Barcode"
                    className="h-8 rounded border border-[#C5CBD6] bg-white px-2 text-xs"
                  />
                </div>
              ))}
            </div>

            {formError && <p className="text-xs font-medium text-[#B42318]">{formError}</p>}
            <button onClick={handleSaveProduct} className="h-10 w-full rounded-md text-sm font-bold" style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}>
              {editingProd ? 'Simpan Perubahan' : 'Simpan Barang'}
            </button>
          </div>
        </div>
      )}

      {showScanForForm && (
        <BarcodeScannerModal
          title="Scan Barcode Produk"
          requireConfirm={true}
          consensusFrames={3}
          onDetected={(code) => setBarcode(code)}
          onClose={() => setShowScanForForm(false)}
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
