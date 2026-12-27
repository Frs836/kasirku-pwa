import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Plus, Printer, RotateCcw, X } from 'lucide-react';
import { ReceiptPreview } from '../components/ReceiptPreview';
import { verifyUserPin } from '../lib/auth';
import { calculateMdrFee, computePaymentBreakdown, formatRupiah } from '../lib/math';
import type { AppData, ExpenseRecord, SaleRecord } from '../types';

interface Props {
  data: AppData;
  onAddExpense: (expense: ExpenseRecord) => void;
  onToggleUmkmTax: (enabled: boolean) => void;
  onVoidSale: (saleId: string, reason: string, approverName: string) => void;
}

const EXPENSE_CATEGORIES = [
  'Operasional Toko',
  'Listrik & Air',
  'Perlengkapan & Kemasan',
  'Gaji Karyawan',
  'Sewa Tempat',
  'Transportasi / Ongkir',
  'Lain-lain',
];

export function LaporanPage({ data, onAddExpense, onToggleUmkmTax, onVoidSale }: Props) {
  const [period, setPeriod] = useState<'today' | '7d' | '30d' | 'all'>('all');
  const [expCategory, setExpCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expNote, setExpNote] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDrawer, setExpDrawer] = useState(true);
  const [expError, setExpError] = useState('');

  const [expandedSaleId, setExpandedSaleId] = useState<string | null>(null);
  const [reprintSale, setReprintSale] = useState<SaleRecord | null>(null);
  const [voidTarget, setVoidTarget] = useState<SaleRecord | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [ownerPin, setOwnerPin] = useState('');
  const [voidError, setVoidError] = useState('');

  const periodFilteredSales = useMemo(() => {
    if (period === 'all') return data.sales;
    const now = Date.now();
    const todayKey = new Date().toISOString().slice(0, 10);
    return data.sales.filter((s) => {
      if (period === 'today') return s.createdAt.startsWith(todayKey);
      const ageDays = (now - new Date(s.createdAt).getTime()) / (1000 * 60 * 60 * 24);
      return period === '7d' ? ageDays <= 7 : ageDays <= 30;
    });
  }, [data.sales, period]);

  const paidSales = periodFilteredSales.filter((s) => s.status === 'PAID');
  const grossSales = paidSales.reduce((s, x) => s + x.grossTotal, 0);
  const netSales = paidSales.reduce((s, x) => s + x.netTotal, 0);
  const { cashTotal, qrisTotal } = computePaymentBreakdown(paidSales);
  const totalCogs = paidSales.reduce((s, x) => s + x.cogsTotal, 0);
  const totalMdr = paidSales.reduce((s, x) => s + x.mdrFee, 0);
  const totalExpense = data.expenses.reduce((s, x) => s + x.amount, 0);
  const grossProfit = netSales - totalCogs;
  const umkmTax = data.showUmkmTaxEstimate ? calculateMdrFee(grossSales, 50) : 0;
  const netProfit = grossProfit - totalMdr - totalExpense - umkmTax;

  const shiftBreakdownMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computePaymentBreakdown>>();
    for (const sh of data.shifts) {
      map.set(
        sh.shiftId,
        computePaymentBreakdown(data.sales.filter((s) => s.shiftId === sh.shiftId))
      );
    }
    return map;
  }, [data.shifts, data.sales]);

  const exportCsv = () => {
    const rows = [
      ['Sale ID', 'Tanggal', 'Kasir', 'Pelanggan', 'Metode', 'Status', 'Omzet Kotor', 'Diskon', 'Omzet Bersih', 'HPP', 'MDR QRIS'],
      ...periodFilteredSales.map((s) => [
        s.saleId,
        s.createdAt,
        s.cashierName,
        s.customerName || '',
        s.paymentMethod,
        s.status,
        String(s.grossTotal),
        String(s.discountTotal ?? 0),
        String(s.netTotal),
        String(s.cogsTotal),
        String(s.mdrFee),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-kasirku-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxBar = Math.max(1, grossSales);

  const activeShift = data.shifts.find((s) => s.status === 'OPEN') || null;
  const submitExpense = () => {
    const amount = parseInt(expAmount.replace(/[^0-9]/g, ''), 10) || 0;
    if (amount <= 0) {
      setExpError('Nominal beban harus lebih dari Rp0.');
      return;
    }
    setExpError('');
    onAddExpense({
      id: `EXP-${Date.now()}`,
      shiftId: activeShift?.shiftId || '',
      category: expCategory,
      amount,
      paidFromDrawer: expDrawer,
      note: expNote.trim(),
      actorName: data.users.find((u) => u.userId === data.activeUserId)?.displayName || 'Owner',
      createdAt: new Date().toISOString(),
    });
    setExpNote('');
    setExpAmount('');
  };

  const handleConfirmVoid = () => {
    if (!voidTarget) return;
    if (!voidReason.trim()) {
      setVoidError('Alasan void/retur wajib diisi.');
      return;
    }
    const owners = data.users.filter((u) => u.isActive && u.roles.includes('owner'));
    const matchedOwner = owners.find((o) => verifyUserPin(o, ownerPin).ok);
    if (!matchedOwner) {
      setVoidError('PIN Owner salah.');
      return;
    }
    onVoidSale(voidTarget.saleId, voidReason.trim(), matchedOwner.displayName);
    setVoidTarget(null);
    setVoidReason('');
    setOwnerPin('');
    setVoidError('');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 pb-24 md:pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-[#141821]">Laporan Keuangan & Detail Order</h1>
          <p className="text-xs text-[#646D7E]">Laba rugi berbasis HPP snapshot, detail stok keluar per order, dan rekonsiliasi shift.</p>
        </div>
        <button
          onClick={exportCsv}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#C5CBD6] bg-white px-3 text-xs font-semibold text-[#141821] hover:bg-[#F6F7F9]"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>

      {/* Filter Periode */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'today' as const, label: 'Hari Ini' },
          { id: '7d' as const, label: '7 Hari' },
          { id: '30d' as const, label: '30 Hari' },
          { id: 'all' as const, label: 'Semua' },
        ].map((p) => (
          <button
            key={p.id}
            onClick={() => setPeriod(p.id)}
            className="rounded-full px-3 py-1 text-xs font-semibold transition"
            style={
              period === p.id
                ? { backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }
                : { backgroundColor: '#FFFFFF', color: '#3A4252', border: '1px solid #E3E6EC' }
            }
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Metode Pembayaran Breakdown */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-[#E3E6EC] bg-white p-3.5">
          <p className="text-xs text-[#646D7E]">Pembayaran Tunai</p>
          <p className="mt-1 text-lg font-bold text-[#141821] tabular-nums">{formatRupiah(cashTotal)}</p>
        </div>
        <div className="rounded-xl border border-[#E3E6EC] bg-white p-3.5">
          <p className="text-xs text-[#646D7E]">Pembayaran QRIS</p>
          <p className="mt-1 text-lg font-bold text-[#141821] tabular-nums">{formatRupiah(qrisTotal)}</p>
        </div>
      </div>

      {/* Panel Total Omset Berjalan per Shift */}
      <div className="rounded-xl border border-[#E3E6EC] bg-white p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-[#141821]">Omset Berjalan Shift Aktif</p>
          {activeShift ? (
            <span className="rounded bg-[#EAF6F0] px-2 py-0.5 text-[10px] font-bold text-[#147D4B]">
              OPEN • {activeShift.cashierName}
            </span>
          ) : (
            <span className="rounded bg-[#F6F7F9] px-2 py-0.5 text-[10px] font-semibold text-[#646D7E]">
              Tidak ada shift aktif
            </span>
          )}
        </div>
        {activeShift ? (
          (() => {
            const st = shiftBreakdownMap.get(activeShift.shiftId) || {
              totalOmset: 0,
              cashTotal: 0,
              qrisTotal: 0,
              trxCount: 0,
            };
            return (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-[#E3E6EC] bg-[#FAFBFD] p-2.5">
                  <p className="text-[11px] text-[#646D7E]">Total Omset ({st.trxCount} trx)</p>
                  <p className="mt-0.5 text-base font-bold text-[#141821] tabular-nums">
                    {formatRupiah(st.totalOmset)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E3E6EC] bg-[#FAFBFD] p-2.5">
                  <p className="text-[11px] text-[#646D7E]">Cash</p>
                  <p className="mt-0.5 text-base font-bold text-[#147D4B] tabular-nums">
                    {formatRupiah(st.cashTotal)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E3E6EC] bg-[#FAFBFD] p-2.5">
                  <p className="text-[11px] text-[#646D7E]">QRIS</p>
                  <p className="mt-0.5 text-base font-bold text-[#1E3A5F] tabular-nums">
                    {formatRupiah(st.qrisTotal)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E3E6EC] bg-[#FAFBFD] p-2.5">
                  <p className="text-[11px] text-[#646D7E]">Modal Awal</p>
                  <p className="mt-0.5 text-base font-bold text-[#3A4252] tabular-nums">
                    {formatRupiah(activeShift.openingCash)}
                  </p>
                </div>
              </div>
            );
          })()
        ) : (
          <p className="text-xs text-[#646D7E]">
            Buka shift kasir di menu Kasir / Beranda untuk melihat total omset berjalan secara langsung.
          </p>
        )}
      </div>

      {/* Bar Chart Proporsi Keuangan */}
      <div className="rounded-xl border border-[#E3E6EC] bg-white p-3.5">
        <p className="mb-2.5 text-xs font-semibold text-[#3A4252]">Proporsi Keuangan</p>
        <div className="space-y-2">
          {[
            { label: 'Omzet', value: netSales, color: '#141821' },
            { label: 'HPP', value: totalCogs, color: '#A15C07' },
            { label: 'Laba', value: Math.max(0, netProfit), color: netProfit >= 0 ? '#147D4B' : '#B42318', display: netProfit },
          ].map((bar) => (
            <div key={bar.label} className="flex items-center gap-2.5 text-xs">
              <span className="w-12 text-[#646D7E]">{bar.label}</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded bg-[#F6F7F9]">
                <div
                  className="h-full rounded transition-all"
                  style={{
                    width: `${Math.min(100, Math.round((bar.value / maxBar) * 100))}%`,
                    backgroundColor: bar.color,
                  }}
                />
              </div>
              <span className="w-24 text-right font-semibold text-[#141821] tabular-nums">
                {formatRupiah(bar.display ?? bar.value)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Tabel Laba Rugi */}
      <div className="overflow-hidden rounded-xl border border-[#E3E6EC] bg-white">
        {[
          { label: 'Omzet Kotor', value: formatRupiah(grossSales), bold: false },
          { label: 'Omzet Bersih', value: formatRupiah(netSales), bold: false },
          { label: 'HPP (Modal WAC)', value: `-${formatRupiah(totalCogs)}`, bold: false },
          { label: 'Laba Kotor', value: formatRupiah(grossProfit), bold: true },
          { label: 'Fee / MDR QRIS', value: `-${formatRupiah(totalMdr)}`, bold: false },
          { label: 'Beban Operasional', value: `-${formatRupiah(totalExpense)}`, bold: false },
          ...(data.showUmkmTaxEstimate
            ? [{ label: 'Est. PPh Final UMKM (0,5%)', value: `-${formatRupiah(umkmTax)}`, bold: false }]
            : []),
          { label: 'Laba Bersih', value: formatRupiah(netProfit), bold: true },
        ].map((row, i, arr) => (
          <div
            key={row.label}
            className={`flex items-center justify-between px-4 py-2.5 text-sm ${
              row.bold ? 'bg-[#F6F7F9] font-bold text-[#141821]' : 'text-[#3A4252]'
            } ${i < arr.length - 1 ? 'border-b border-[#E3E6EC]' : ''}`}
          >
            <span>{row.label}</span>
            <span className="tabular-nums">{row.value}</span>
          </div>
        ))}
      </div>

      <label className="flex items-center gap-2 text-xs text-[#3A4252]">
        <input
          type="checkbox"
          checked={data.showUmkmTaxEstimate}
          onChange={(e) => onToggleUmkmTax(e.target.checked)}
        />
        <span>Hitung estimasi PPh Final UMKM 0,5% dari omzet bruto (Indonesia)</span>
      </label>

      {/* Catat Pengeluaran */}
      <div className="rounded-xl border border-[#E3E6EC] bg-white p-3.5">
        <p className="mb-2 text-sm font-semibold text-[#141821]">Catat Beban Operasional</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <select
            value={expCategory}
            onChange={(e) => setExpCategory(e.target.value)}
            className="h-10 rounded-md border border-[#C5CBD6] bg-white px-2.5 text-xs"
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            value={expNote}
            onChange={(e) => setExpNote(e.target.value)}
            placeholder="Catatan (mis. token listrik)"
            className="h-10 rounded-md border border-[#C5CBD6] px-3 text-sm"
          />
          <input
            type="number"
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value)}
            placeholder="Nominal (Rp)"
            className="h-10 rounded-md border border-[#C5CBD6] px-3 text-sm tabular-nums"
          />
          <button
            onClick={submitExpense}
            className="inline-flex h-10 items-center justify-center gap-1 rounded-md px-4 text-sm font-bold"
            style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
          >
            <Plus className="h-4 w-4" /> Catat
          </button>
        </div>
        <label className="mt-2 flex items-center gap-2 text-xs text-[#646D7E]">
          <input type="checkbox" checked={expDrawer} onChange={(e) => setExpDrawer(e.target.checked)} />
          <span>Diambil dari laci kasir shift berjalan</span>
        </label>
        {expError && <p className="mt-1.5 text-xs font-medium text-[#B42318]">{expError}</p>}
      </div>

      {/* Riwayat Shift Kasir (Catatan Buka & Tutup) */}
      <div>
        <h2 className="mb-2 text-sm font-bold text-[#141821]">Riwayat Shift Kasir ({data.shifts.length})</h2>
        <div className="overflow-hidden rounded-xl border border-[#E3E6EC] bg-white">
          {data.shifts.length === 0 ? (
            <p className="p-4 text-xs text-[#646D7E]">Belum ada catatan shift kasir.</p>
          ) : (
            <div className="divide-y divide-[#E3E6EC]">
              {data.shifts.slice(0, 15).map((sh) => {
                const st = shiftBreakdownMap.get(sh.shiftId) || {
                  totalOmset: 0,
                  cashTotal: 0,
                  qrisTotal: 0,
                  trxCount: 0,
                };
                return (
                <div key={sh.shiftId} className="space-y-1.5 px-4 py-3 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          sh.status === 'OPEN' ? 'bg-[#EAF6F0] text-[#147D4B]' : 'bg-[#F6F7F9] text-[#3A4252]'
                        }`}
                      >
                        {sh.status}
                      </span>
                      <span className="font-bold text-[#141821]">{sh.cashierName}</span>
                    </div>
                    <span className="text-[#646D7E]">
                      {new Date(sh.openedAt).toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-md bg-[#FAFBFD] px-2.5 py-1.5 text-[#3A4252] tabular-nums">
                    <span>Omset ({st.trxCount} trx): <strong className="text-[#141821]">{formatRupiah(st.totalOmset)}</strong></span>
                    <span>Cash: <strong className="text-[#147D4B]">{formatRupiah(st.cashTotal)}</strong></span>
                    <span>QRIS: <strong className="text-[#1E3A5F]">{formatRupiah(st.qrisTotal)}</strong></span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#3A4252] tabular-nums">
                    <span>Modal: <strong>{formatRupiah(sh.openingCash)}</strong></span>
                    {sh.status === 'CLOSED' && (
                      <>
                        <span>Expected: <strong>{formatRupiah(sh.expectedCash)}</strong></span>
                        <span>Fisik: <strong>{formatRupiah(sh.closingCash ?? 0)}</strong></span>
                        <span className={(sh.variance ?? 0) < 0 ? 'font-bold text-[#B42318]' : 'font-bold text-[#147D4B]'}>
                          Selisih: {formatRupiah(sh.variance ?? 0)}
                        </span>
                      </>
                    )}
                  </div>
                  {sh.openingNote && (
                    <p className="text-[11px] text-[#646D7E]">Catatan buka: &ldquo;{sh.openingNote}&rdquo;</p>
                  )}
                  {sh.closingNote && (
                    <p className="text-[11px] text-[#646D7E]">Catatan tutup: &ldquo;{sh.closingNote}&rdquo;</p>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Riwayat Transaksi dengan Detail Order Dropdown */}
      <div>
        <h2 className="mb-2 text-sm font-bold text-[#141821]">
          Riwayat Transaksi & Detail Order ({periodFilteredSales.length})
        </h2>
        <div className="overflow-hidden rounded-xl border border-[#E3E6EC] bg-white">
          {periodFilteredSales.length === 0 ? (
            <p className="p-4 text-xs text-[#646D7E]">Belum ada transaksi pada periode ini.</p>
          ) : (
            <div className="divide-y divide-[#E3E6EC]">
              {periodFilteredSales.slice(0, 40).map((s) => {
                const isOpen = expandedSaleId === s.saleId;
                const totalItemsBase = s.items.reduce((sum, it) => sum + it.qtyUnit * it.conversionToBase, 0);
                return (
                  <div key={s.clientUuid}>
                    <button
                      onClick={() => setExpandedSaleId(isOpen ? null : s.saleId)}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left transition hover:bg-[#FAFBFD]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-[#141821]">{s.saleId}</span>
                          <span className="rounded bg-[#F6F7F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#3A4252]">
                            {s.paymentMethod}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              s.status === 'VOID' ? 'bg-[#FDECEC] text-[#B42318]' : 'bg-[#EAF6F0] text-[#147D4B]'
                            }`}
                          >
                            {s.status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#646D7E]">
                          {new Date(s.createdAt).toLocaleString('id-ID')} • Kasir {s.cashierName} • Keluar {totalItemsBase} pcs
                        </p>
                      </div>
                      <div className="text-right">
                        <p
                          className={`text-sm font-bold tabular-nums ${
                            s.status === 'VOID' ? 'text-[#646D7E] line-through' : 'text-[#141821]'
                          }`}
                        >
                          {formatRupiah(s.netTotal)}
                        </p>
                        <p className="text-[11px] text-[#646D7E] tabular-nums">HPP {formatRupiah(s.cogsTotal)}</p>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0 text-[#646D7E]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#646D7E]" />
                      )}
                    </button>

                    {/* Dropdown Detail Order & Stok Keluar */}
                    {isOpen && (
                      <div className="border-t border-[#E3E6EC] bg-[#FAFBFD] px-4 py-3 text-xs">
                        <p className="mb-2 font-semibold text-[#3A4252]">Rincian Barang & Stok Keluar:</p>
                        <div className="space-y-1.5">
                          {s.items.map((it, idx) => {
                            const qtyBase = it.qtyUnit * it.conversionToBase;
                            const lineCogs = qtyBase * it.wacSnapshotBase;
                            return (
                              <div key={idx} className="flex items-center justify-between gap-2 border-b border-[#E3E6EC] pb-1.5">
                                <div>
                                  <p className="font-semibold text-[#141821]">{it.productName}</p>
                                  <p className="text-[11px] text-[#646D7E] tabular-nums">
                                    {it.qtyUnit} {it.unitName} &times; {formatRupiah(it.sellPriceUnit)} • Stok keluar:{' '}
                                    <strong>-{qtyBase} pcs</strong> • HPP snapshot: {formatRupiah(lineCogs)}
                                  </p>
                                </div>
                                <p className="font-bold text-[#141821] tabular-nums">
                                  {formatRupiah(it.qtyUnit * it.sellPriceUnit)}
                                </p>
                              </div>
                            );
                          })}
                        </div>

                        {s.status === 'VOID' && s.voidReason && (
                          <p className="mt-2 rounded bg-[#FDECEC] px-2.5 py-1.5 text-[11px] font-medium text-[#B42318]">
                            Dibatalkan oleh {s.voidedBy}: &ldquo;{s.voidReason}&rdquo; (stok dikembalikan)
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            onClick={() => setReprintSale(s)}
                            className="inline-flex h-8 items-center gap-1 rounded border border-[#C5CBD6] bg-white px-2.5 text-xs font-semibold text-[#141821]"
                          >
                            <Printer className="h-3.5 w-3.5" /> Cetak Ulang Struk
                          </button>
                          {s.status === 'PAID' && (
                            <button
                              onClick={() => {
                                setVoidTarget(s);
                                setVoidReason('');
                                setOwnerPin('');
                                setVoidError('');
                              }}
                              className="inline-flex h-8 items-center gap-1 rounded border border-[#B42318]/40 bg-white px-2.5 text-xs font-semibold text-[#B42318]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Void / Retur (PIN Owner)
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Reprint Modal */}
      {reprintSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Cetak Ulang {reprintSale.saleId}</h3>
              <button onClick={() => setReprintSale(null)}><X className="h-4 w-4" /></button>
            </div>
            <div id="receipt-print-area">
              <ReceiptPreview config={data.config} cashierName={reprintSale.cashierName} sale={reprintSale} />
            </div>
            <button
              onClick={() => window.print()}
              className="h-10 w-full rounded-md text-sm font-bold"
              style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
            >
              Print Sekarang
            </button>
          </div>
        </div>
      )}

      {/* Void Approval PIN Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#B42318]">Void Order {voidTarget.saleId}</h3>
              <button onClick={() => setVoidTarget(null)}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-[#646D7E]">
              Stok akan otomatis dikembalikan (<code className="font-mono">VOID_IN</code>) dan dicatat di audit log.
            </p>
            <input
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Alasan pembatalan / retur *"
              className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={ownerPin}
              onChange={(e) => setOwnerPin(e.target.value)}
              placeholder="PIN Approval Owner *"
              className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tracking-widest"
            />
            {voidError && <p className="text-xs font-medium text-[#B42318]">{voidError}</p>}
            <button
              onClick={handleConfirmVoid}
              className="h-10 w-full rounded-md bg-[#B42318] text-sm font-bold text-white"
            >
              Konfirmasi Void & Kembalikan Stok
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
