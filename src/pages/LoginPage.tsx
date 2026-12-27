import { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, Store } from 'lucide-react';
import { verifyUserPin } from '../lib/auth';
import type { AppUser, RoleId, StoreConfig } from '../types';

interface Props {
  config: StoreConfig;
  users: AppUser[];
  onLoginSuccess: (user: AppUser, initialRole: RoleId) => void;
}

export function LoginPage({ config, users, onLoginSuccess }: Props) {
  const activeUsers = users.filter((u) => u.isActive);
  const [selectedUserId, setSelectedUserId] = useState(activeUsers[0]?.userId || '');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const selectedUser = activeUsers.find((u) => u.userId === selectedUserId) || activeUsers[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) {
      setError('Belum ada akun aktif.');
      return;
    }
    const res = verifyUserPin(selectedUser, pin);
    if (!res.ok) {
      setError(res.reason || 'PIN salah.');
      return;
    }
    setError('');
    const defaultRole: RoleId = selectedUser.roles.includes('kasir')
      ? 'kasir'
      : selectedUser.roles[0] || 'kasir';
    onLoginSuccess(selectedUser, defaultRole);
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-[#F6F7F9] p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="rounded-xl border border-[#E3E6EC] bg-white p-6 shadow-xs">
          {/* Header Toko */}
          <div className="flex items-center gap-3 border-b border-[#E3E6EC] pb-4">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
            >
              {config.logoDataUrl ? (
                <img src={config.logoDataUrl} alt="Logo" className="h-9 w-9 rounded object-contain" />
              ) : (
                <Store className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-[#141821]">{config.storeName}</h1>
              <p className="text-xs text-[#646D7E]">Masuk sesuai akun & wewenang Anda</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3A4252]">Pilih Akun Pengguna</label>
              <div className="grid grid-cols-1 gap-1.5">
                {activeUsers.map((u) => {
                  const selected = u.userId === selectedUser?.userId;
                  return (
                    <button
                      type="button"
                      key={u.userId}
                      onClick={() => {
                        setSelectedUserId(u.userId);
                        setError('');
                      }}
                      className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition"
                      style={
                        selected
                          ? { borderColor: 'var(--brand)', backgroundColor: 'var(--brand-tint)' }
                          : { borderColor: '#E3E6EC', backgroundColor: '#FFFFFF' }
                      }
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#141821]">{u.displayName}</p>
                        <p className="text-[11px] text-[#646D7E]">@{u.username}</p>
                      </div>
                      <div className="flex flex-wrap justify-end gap-1">
                        {u.roles.map((r) => (
                          <span
                            key={r}
                            className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase"
                            style={
                              selected
                                ? { backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }
                                : { backgroundColor: '#F6F7F9', color: '#3A4252' }
                            }
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#3A4252]">PIN Akses (4-6 digit)</label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#646D7E]" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Masukkan PIN..."
                  className="h-10 w-full rounded-lg border border-[#C5CBD6] pl-9 pr-3 text-sm font-semibold tracking-widest outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-md bg-[#FDECEC] px-3 py-2 text-xs font-medium text-[#B42318]">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="h-11 w-full rounded-lg text-sm font-bold transition hover:opacity-95"
              style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
            >
              Masuk ke Workspace
            </button>
          </form>
        </div>

        {/* Info PIN Demo untuk Pengujian */}
        <div className="rounded-lg border border-[#E3E6EC] bg-white px-4 py-3 text-[11px] text-[#646D7E]">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#3A4252]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#147D4B]" />
            <span>PIN Akun Demo (bisa diubah/tambah oleh Owner & Maintainer):</span>
          </div>
          <p>
            Owner: <strong className="text-[#141821]">1234</strong> • Kasir:{' '}
            <strong className="text-[#141821]">1111</strong> • Maintainer:{' '}
            <strong className="text-[#141821]">2222</strong>
          </p>
        </div>
      </div>
    </div>
  );
}
