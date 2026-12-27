import { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, Store } from 'lucide-react';
import { verifyUserPin } from '../lib/auth';
import { authClient } from '../lib/authClient';
import type { AppUser, RoleId, StoreConfig } from '../types';

interface Props {
  config: StoreConfig;
  users: AppUser[];
  onLoginSuccess: (user: AppUser, initialRole: RoleId) => void;
}

export function LoginPage({ config, users, onLoginSuccess }: Props) {
  const activeUsers = users.filter((u) => u.isActive);
  const [mode, setMode] = useState<'pin' | 'email'>('pin');
  const [selectedUserId, setSelectedUserId] = useState(activeUsers[0]?.userId || '');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const selectedUser = activeUsers.find((u) => u.userId === selectedUserId) || activeUsers[0];
  const logoSrc = config.logoPublicUrl || config.logoDataUrl;

  const pickDefaultRole = (user: AppUser): RoleId => {
    if (user.roles.includes('maintainer')) return 'maintainer';
    if (user.roles.includes('owner')) return 'owner';
    return user.roles[0] || 'kasir';
  };

  const handlePinSubmit = (e: React.FormEvent) => {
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
    onLoginSuccess(selectedUser, pickDefaultRole(selectedUser));
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Email dan password wajib diisi.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data, error: authErr } = await authClient.signIn.email({
        email: email.trim().toLowerCase(),
        password,
      });
      if (authErr || !data?.user) {
        setError(authErr?.message || 'Login Better Auth gagal. Pastikan server `/api/auth` sudah dikonfigurasi.');
        setLoading(false);
        return;
      }
      const matched =
        activeUsers.find((u) => u.email.toLowerCase() === data.user.email.toLowerCase()) ||
        activeUsers[0];
      onLoginSuccess(matched, pickDefaultRole(matched));
    } catch {
      setError('Server Better Auth belum aktif di environment ini — gunakan tab PIN Offline.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-[#F6F7F9] p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="rounded-2xl border border-[#E3E6EC] bg-white p-6 shadow-xs">
          {/* Dynamic Store Branding Header */}
          <div className="flex items-center gap-3 border-b border-[#E3E6EC] pb-4">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl"
              style={{ backgroundColor: logoSrc ? '#FFFFFF' : 'var(--brand)', color: 'var(--brand-on)' }}
            >
              {logoSrc ? (
                <img src={logoSrc} alt={config.storeName} className="h-full w-full object-contain" />
              ) : (
                <Store className="h-6 w-6" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold text-[#141821]">{config.storeName}</h1>
              <p className="text-xs text-[#646D7E]">Masuk sesuai akun & wewenang Anda</p>
            </div>
          </div>

          {/* Login Mode Switcher */}
          <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-lg bg-[#F6F7F9] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('pin');
                setError('');
              }}
              className={`rounded-md py-1.5 text-xs font-bold transition ${
                mode === 'pin' ? 'bg-white text-[#141821] shadow-2xs' : 'text-[#646D7E]'
              }`}
            >
              PIN Cepat (Offline)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('email');
                setError('');
              }}
              className={`rounded-md py-1.5 text-xs font-bold transition ${
                mode === 'email' ? 'bg-white text-[#141821] shadow-2xs' : 'text-[#646D7E]'
              }`}
            >
              Better Auth (Email)
            </button>
          </div>

          {mode === 'pin' ? (
            <form onSubmit={handlePinSubmit} className="mt-4 space-y-3.5">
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
                        <p className="text-[11px] text-[#646D7E]">{u.email}</p>
                      </div>
                      <span
                        className="rounded px-2 py-0.5 text-[10px] font-bold uppercase"
                        style={
                          selected
                            ? { backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }
                            : { backgroundColor: '#F6F7F9', color: '#3A4252' }
                        }
                      >
                        {pickDefaultRole(u)}
                      </span>
                    </button>
                  );
                })}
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
          ) : (
            <form onSubmit={handleEmailSubmit} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#3A4252]">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@toko.local"
                  className="h-10 w-full rounded-lg border border-[#C5CBD6] px-3 text-sm outline-none focus:border-[var(--brand)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#3A4252]">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password Better Auth"
                  className="h-10 w-full rounded-lg border border-[#C5CBD6] px-3 text-sm outline-none focus:border-[var(--brand)]"
                />
              </div>
              {error && (
                <div className="flex items-center gap-2 rounded-md bg-[#FDECEC] px-3 py-2 text-xs font-medium text-[#B42318]">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="h-11 w-full rounded-lg text-sm font-bold transition hover:opacity-95 disabled:opacity-50"
                style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
              >
                {loading ? 'Memverifikasi...' : 'Masuk dengan Better Auth'}
              </button>
            </form>
          )}
        </div>

        <div className="rounded-lg border border-[#E3E6EC] bg-white px-4 py-3 text-[11px] text-[#646D7E]">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#3A4252]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#147D4B]" />
            <span>Akun Awal (PIN dapat diubah Owner / Maintainer):</span>
          </div>
          <p>
            Wan Muzenah (Owner): <strong className="text-[#141821]">1234</strong> • Fulanah (Kasir):{' '}
            <strong className="text-[#141821]">1111</strong> • Faras (Maintainer):{' '}
            <strong className="text-[#141821]">2222</strong>
          </p>
        </div>
      </div>
    </div>
  );
}
