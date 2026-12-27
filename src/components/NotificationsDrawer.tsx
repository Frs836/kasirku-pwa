import { useState } from 'react';
import { AlertTriangle, Bell, CheckCheck, Clock, ShoppingCart, X } from 'lucide-react';
import type { NotificationItem } from '../types';

interface Props {
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onClose: () => void;
}

export function NotificationsDrawer({ notifications, onMarkAllRead, onClose }: Props) {
  const [filter, setFilter] = useState<'ALL' | 'SALE' | 'SHIFT' | 'STOCK'>('ALL');

  const filtered = notifications.filter((n) => {
    if (filter === 'ALL') return true;
    if (filter === 'SALE') return n.category === 'SALE' || n.category === 'DAILY_RECAP';
    if (filter === 'SHIFT') return n.category === 'SHIFT_OPEN' || n.category === 'SHIFT_CLOSE';
    return n.category === 'LOW_STOCK' || n.category === 'EXPIRY';
  });

  const iconFor = (cat: NotificationItem['category']) => {
    if (cat === 'SALE' || cat === 'DAILY_RECAP') return <ShoppingCart className="h-4 w-4 text-[#147D4B]" />;
    if (cat === 'SHIFT_OPEN' || cat === 'SHIFT_CLOSE') return <Clock className="h-4 w-4 text-[#1E3A5F]" />;
    return <AlertTriangle className="h-4 w-4 text-[#A15C07]" />;
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="flex h-full w-full max-w-sm flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E3E6EC] px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4.5 w-4.5" style={{ color: 'var(--brand)' }} />
            <h3 className="text-sm font-bold text-[#141821]">Notifikasi Toko</h3>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#3A4252] hover:bg-[#F6F7F9]"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Dibaca
            </button>
            <button onClick={onClose} className="rounded p-1 hover:bg-[#F6F7F9]">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex gap-1.5 border-b border-[#E3E6EC] px-4 py-2">
          {[
            { id: 'ALL' as const, label: 'Semua' },
            { id: 'SALE' as const, label: 'Transaksi' },
            { id: 'SHIFT' as const, label: 'Shift' },
            { id: 'STOCK' as const, label: 'Stok' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className="rounded-full px-2.5 py-1 text-[11px] font-semibold"
              style={
                filter === f.id
                  ? { backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }
                  : { backgroundColor: '#F6F7F9', color: '#3A4252' }
              }
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex-1 divide-y divide-[#E3E6EC] overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center px-6 text-center text-xs text-[#646D7E]">
              <Bell className="mb-2 h-7 w-7 opacity-25" />
              <p>Belum ada notifikasi pada kategori ini.</p>
            </div>
          ) : (
            filtered.map((n) => (
              <div
                key={n.id}
                className={`flex items-start gap-2.5 px-4 py-3 ${n.isRead ? 'bg-white' : 'bg-[#FAFBFD]'}`}
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F6F7F9]">
                  {iconFor(n.category)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-[#141821]">{n.title}</p>
                    {!n.isRead && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#3A4252]">{n.body}</p>
                  <p className="mt-1 text-[10px] text-[#646D7E]">
                    {new Date(n.createdAt).toLocaleString('id-ID')}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
