import { useState } from 'react';
import { Lock, Unlock, X } from 'lucide-react';
import { formatRupiah } from '../lib/math';
import type { ExpenseRecord, SaleRecord, ShiftRecord } from '../types';

interface OpenProps {
  cashierName: string;
  onConfirm: (openingCash: number, openingNote: string) => void;
  onClose: () => void;
}

export function OpenShiftModal({ cashierName, onConfirm, onClose }: OpenProps) {
  const [openingCash, setOpeningCash] = useState('200000');
  const [openingNote, setOpeningNote] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(openingCash.replace(/[^0-9]/g, ''), 10);
    if (!Number.isFinite(val) || val < 0) {
      setError('Modal awal harus >= Rp0.');
      return;
    }
    onConfirm(val, openingNote.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-3.5 rounded-xl bg-white p-5">
        <div className="flex items-center justify-between border-b border-[#E3E6EC] pb-2.5">
          <div className="flex items-center gap-2">
            <Unlock className="h-4.5 w-4.5 text-[#147D4B]" />
            <h3 className="text-base font-bold text-[#141821]">Buka Shift Kasir</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-[#F6F7F9]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-[#646D7E]">
          Kasir bertugas: <strong className="text-[#141821]">{cashierName}</strong>
        </p>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3A4252]">Modal Awal Laci (Rp) *</label>
          <input
            type="number"
            value={openingCash}
            onChange={(e) => setOpeningCash(e.target.value)}
            className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm font-bold tabular-nums"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3A4252]">Catatan Pembuka Kasir</label>
          <textarea
            rows={2}
            value={openingNote}
            onChange={(e) => setOpeningNote(e.target.value)}
            placeholder="Mis. Uang receh lengkap, kertas struk baru..."
            className="w-full rounded-md border border-[#C5CBD6] p-2.5 text-sm"
          />
        </div>

        {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

        <button
          type="submit"
          className="h-10 w-full rounded-md text-sm font-bold"
          style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
        >
          Mulai Shift Sekarang
        </button>
      </form>
    </div>
  );
}

interface CloseProps {
  shift: ShiftRecord;
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  onConfirm: (closingCash: number, expectedCash: number, closingNote: string) => void;
  onClose: () => void;
}

export function CloseShiftModal({ shift, sales, expenses, onConfirm, onClose }: CloseProps) {
  const shiftSales = sales.filter((s) => s.shiftId === shift.shiftId && s.status === 'PAID');
  const cashSales = shiftSales
    .filter((s) => s.paymentMethod === 'CASH')
    .reduce((sum, s) => sum + s.netTotal, 0);
  const qrisSales = shiftSales
    .filter((s) => s.paymentMethod === 'QRIS')
    .reduce((sum, s) => sum + s.netTotal, 0);
  const drawerExpenses = expenses
    .filter((e) => e.shiftId === shift.shiftId && e.paidFromDrawer)
    .reduce((sum, e) => sum + e.amount, 0);

  const expectedCash = shift.openingCash + cashSales - drawerExpenses;
  const [closingInput, setClosingInput] = useState(String(expectedCash));
  const [closingNote, setClosingNote] = useState('');

  const closingNumeric = parseInt(closingInput.replace(/[^0-9]/g, ''), 10) || 0;
  const variance = closingNumeric - expectedCash;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(closingNumeric, expectedCash, closingNote.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-3.5 rounded-xl bg-white p-5">
        <div className="flex items-center justify-between border-b border-[#E3E6EC] pb-2.5">
          <div className="flex items-center gap-2">
            <Lock className="h-4.5 w-4.5 text-[#B42318]" />
            <h3 className="text-base font-bold text-[#141821]">Tutup Kasir & Rekap Shift</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-[#F6F7F9]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1.5 rounded-lg border border-[#E3E6EC] bg-[#F6F7F9] p-3 text-xs">
          <div className="flex justify-between">
            <span className="text-[#646D7E]">Modal Awal</span>
            <span className="font-semibold tabular-nums">{formatRupiah(shift.openingCash)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#646D7E]">Penjualan Tunai ({shiftSales.filter((s) => s.paymentMethod === 'CASH').length} trx)</span>
            <span className="font-semibold tabular-nums">{formatRupiah(cashSales)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#646D7E]">Penjualan QRIS ({shiftSales.filter((s) => s.paymentMethod === 'QRIS').length} trx)</span>
            <span className="font-semibold tabular-nums">{formatRupiah(qrisSales)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#646D7E]">Pengeluaran dari Laci</span>
            <span className="font-semibold text-[#B42318] tabular-nums">-{formatRupiah(drawerExpenses)}</span>
          </div>
          <div className="flex justify-between border-t border-[#E3E6EC] pt-1.5 font-bold text-[#141821]">
            <span>Kas Seharusnya (Expected)</span>
            <span className="tabular-nums">{formatRupiah(expectedCash)}</span>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3A4252]">Kas Fisik Dihitung (Rp) *</label>
          <input
            type="number"
            value={closingInput}
            onChange={(e) => setClosingInput(e.target.value)}
            className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm font-bold tabular-nums"
          />
        </div>

        <div
          className={`flex items-center justify-between rounded-md px-3 py-2 text-xs font-bold ${
            variance === 0
              ? 'bg-[#EAF6F0] text-[#147D4B]'
              : variance < 0
                ? 'bg-[#FDECEC] text-[#B42318]'
                : 'bg-[#FEF5E7] text-[#A15C07]'
          }`}
        >
          <span>Selisih Kas (Variance)</span>
          <span className="tabular-nums">{formatRupiah(variance)}</span>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3A4252]">Catatan Keuangan Penutup Shift</label>
          <textarea
            rows={2}
            value={closingNote}
            onChange={(e) => setClosingNote(e.target.value)}
            placeholder="Mis. Setoran tunai diserahkan ke owner, alasan selisih jika ada..."
            className="w-full rounded-md border border-[#C5CBD6] p-2.5 text-sm"
          />
        </div>

        <button
          type="submit"
          className="h-10 w-full rounded-md bg-[#B42318] text-sm font-bold text-white hover:opacity-95"
        >
          Tutup Shift & Kunci Laporan
        </button>
      </form>
    </div>
  );
}
