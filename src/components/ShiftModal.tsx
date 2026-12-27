import { useState } from 'react';
import { KeyRound, Lock, Unlock, X } from 'lucide-react';
import { verifyUserPin } from '../lib/auth';
import { formatRupiah } from '../lib/math';
import type { AppUser, CashDrawerOp, ExpenseRecord, SaleRecord, ShiftRecord } from '../types';

interface OpenProps {
  currentUser: AppUser;
  onConfirm: (openingCash: number, openingNote: string) => void;
  onClose: () => void;
}

export function OpenShiftModal({ currentUser, onConfirm, onClose }: OpenProps) {
  const [openingCash, setOpeningCash] = useState('200000');
  const [openingNote, setOpeningNote] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(openingCash.replace(/[^0-9]/g, ''), 10);
    if (!Number.isFinite(val) || val < 0) {
      setError('Modal awal harus >= Rp0.');
      return;
    }
    const pinCheck = verifyUserPin(currentUser, pin);
    if (!pinCheck.ok) {
      setError(pinCheck.reason || 'PIN salah.');
      return;
    }
    onConfirm(val, openingNote.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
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
          Kasir bertugas: <strong className="text-[#141821]">{currentUser.displayName}</strong>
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

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3A4252]">
            Verifikasi PIN {currentUser.displayName} *
          </label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#646D7E]" />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Wajib masukkan PIN..."
              className="h-10 w-full rounded-md border border-[#C5CBD6] pl-9 pr-3 text-sm font-bold tracking-widest"
            />
          </div>
        </div>

        {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

        <button
          type="submit"
          className="h-10 w-full rounded-md text-sm font-bold"
          style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
        >
          Verifikasi & Buka Shift
        </button>
      </form>
    </div>
  );
}

interface CloseProps {
  shift: ShiftRecord;
  currentUser: AppUser;
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  cashDrawerOps: CashDrawerOp[];
  blindCashCount: boolean;
  onConfirm: (closingCash: number, expectedCash: number, closingNote: string) => void;
  onClose: () => void;
}

export function CloseShiftModal({
  shift,
  currentUser,
  sales,
  expenses,
  cashDrawerOps,
  blindCashCount,
  onConfirm,
  onClose,
}: CloseProps) {
  const shiftSales = sales.filter((s) => s.shiftId === shift.shiftId && s.status === 'PAID');
  const cashSales = shiftSales.reduce((sum, s) => {
    if (s.paymentMethod === 'CASH') return sum + s.netTotal;
    if (s.paymentMethod === 'SPLIT') return sum + (s.splitCashAmount || 0);
    return sum;
  }, 0);
  const qrisSales = shiftSales.reduce((sum, s) => {
    if (s.paymentMethod === 'QRIS') return sum + s.netTotal;
    if (s.paymentMethod === 'SPLIT') return sum + (s.splitQrisAmount || 0);
    return sum;
  }, 0);
  const drawerExpenses = expenses
    .filter((e) => e.shiftId === shift.shiftId && e.paidFromDrawer)
    .reduce((sum, e) => sum + e.amount, 0);
  const cashInOps = cashDrawerOps
    .filter((o) => o.shiftId === shift.shiftId && o.type === 'CASH_IN')
    .reduce((sum, o) => sum + o.amount, 0);
  const cashOutOps = cashDrawerOps
    .filter((o) => o.shiftId === shift.shiftId && o.type === 'CASH_OUT')
    .reduce((sum, o) => sum + o.amount, 0);

  const expectedCash = shift.openingCash + cashSales + cashInOps - cashOutOps - drawerExpenses;
  const [closingInput, setClosingInput] = useState(blindCashCount ? '' : String(expectedCash));
  const [closingNote, setClosingNote] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const closingNumeric = parseInt(closingInput.replace(/[^0-9]/g, ''), 10) || 0;
  const variance = closingNumeric - expectedCash;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (closingInput.trim() === '') {
      setError('Kas fisik wajib diisi.');
      return;
    }
    const pinCheck = verifyUserPin(currentUser, pin);
    if (!pinCheck.ok) {
      setError(pinCheck.reason || 'PIN salah.');
      return;
    }
    onConfirm(closingNumeric, expectedCash, closingNote.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={handleSubmit} className="max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-white p-5">
        <div className="flex items-center justify-between border-b border-[#E3E6EC] pb-2.5">
          <div className="flex items-center gap-2">
            <Lock className="h-4.5 w-4.5 text-[#B42318]" />
            <h3 className="text-base font-bold text-[#141821]">Tutup Kasir & Rekap Shift</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-[#F6F7F9]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {!blindCashCount ? (
          <div className="space-y-1.5 rounded-lg border border-[#E3E6EC] bg-[#F6F7F9] p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-[#646D7E]">Modal Awal</span>
              <span className="font-semibold tabular-nums">{formatRupiah(shift.openingCash)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#646D7E]">Penjualan Tunai</span>
              <span className="font-semibold tabular-nums">{formatRupiah(cashSales)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#646D7E]">Penjualan QRIS</span>
              <span className="font-semibold tabular-nums">{formatRupiah(qrisSales)}</span>
            </div>
            {(cashInOps > 0 || cashOutOps > 0) && (
              <div className="flex justify-between">
                <span className="text-[#646D7E]">Cash-In / Cash-Out Laci</span>
                <span className="font-semibold tabular-nums">
                  +{formatRupiah(cashInOps)} / -{formatRupiah(cashOutOps)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#646D7E]">Pengeluaran dari Laci</span>
              <span className="font-semibold text-[#B42318] tabular-nums">-{formatRupiah(drawerExpenses)}</span>
            </div>
            <div className="flex justify-between border-t border-[#E3E6EC] pt-1.5 font-bold text-[#141821]">
              <span>Kas Seharusnya (Expected)</span>
              <span className="tabular-nums">{formatRupiah(expectedCash)}</span>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-[#F3D9B1] bg-[#FEF5E7] p-3 text-xs text-[#A15C07]">
            Mode <strong>Blind Cash Count</strong> aktif — hitung uang fisik di laci apa adanya. Selisih akan dikirim ke Owner & Maintainer.
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3A4252]">Kas Fisik Dihitung (Rp) *</label>
          <input
            type="number"
            value={closingInput}
            onChange={(e) => setClosingInput(e.target.value)}
            className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm font-bold tabular-nums"
          />
        </div>

        {!blindCashCount && (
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
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3A4252]">Catatan Keuangan Penutup Shift</label>
          <textarea
            rows={2}
            value={closingNote}
            onChange={(e) => setClosingNote(e.target.value)}
            placeholder="Mis. Setoran tunai diserahkan ke owner..."
            className="w-full rounded-md border border-[#C5CBD6] p-2.5 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3A4252]">
            Verifikasi PIN {currentUser.displayName} *
          </label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#646D7E]" />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Wajib masukkan PIN..."
              className="h-10 w-full rounded-md border border-[#C5CBD6] pl-9 pr-3 text-sm font-bold tracking-widest"
            />
          </div>
        </div>

        {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

        <button
          type="submit"
          className="h-10 w-full rounded-md bg-[#B42318] text-sm font-bold text-white hover:opacity-95"
        >
          Verifikasi & Tutup Shift
        </button>
      </form>
    </div>
  );
}
