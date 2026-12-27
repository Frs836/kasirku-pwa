import { useState } from 'react';
import { KeyRound, Lock, Mail, Store } from 'lucide-react';
import { verifyUserPin } from '../lib/auth';
import type { AppUser, RoleId, StoreConfig } from '../types';

interface Props {
  config: StoreConfig;
  users: AppUser[];
  onLoginSuccess: (user: AppUser, initialRole: RoleId) => void;
}

/**
 * Clean, single-mode integrated login screen:
 * - No offline/local toggle confusion
 * - No hardcoded PIN previews on screen
 * - Accepts Email or Username + PIN (6 digit) verified against synced Supabase `app_users`
 */
export function LoginPage({ config, users, onLoginSuccess }: Props) {
  const activeUsers = users.filter((u) => u.isActive);
  const [identifier, setIdentifier] = useState(activeUsers[0]?.email || '');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const logoSrc = config.logoPublicUrl || config.logoDataUrl;

  const pickDefaultRole = (user: AppUser): RoleId => {
    if (user.roles.includes('maintainer')) return 'maintainer';
    if (user.roles.includes('owner')) return 'owner';
    return user.roles[0] || 'kasir';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const idClean = identifier.trim().toLowerCase();
    if (!idClean || !pin.trim()) {
      setError('Email/username dan PIN wajib diisi.');
      return;
    }

    const user = activeUsers.find(
      (u) => u.email.toLowerCase() === idClean || u.username.toLowerCase() === idClean
    );
    if (!user) {
      setError('Akun tidak ditemukan atau tidak aktif.');
      return;
    }

    const res = verifyUserPin(user, pin);
    if (!res.ok) {
      setError(res.reason || 'PIN salah.');
      return;
    }

    setError('');
    onLoginSuccess(user, pickDefaultRole(user));
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-[#F6F7F9] p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#E3E6EC] bg-white p-6 shadow-xs">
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
            <p className="text-xs text-[#646D7E]">Masuk ke sistem kasir & manajemen toko</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3A4252]">
              Email atau Username
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#646D7E]" />
              <input
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setError('');
                }}
                placeholder="nama@email.com atau username"
                className="h-10 w-full rounded-lg border border-[#C5CBD6] pl-9 pr-3 text-sm outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3A4252]">
              PIN Akses
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#646D7E]" />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoComplete="current-password"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  setError('');
                }}
                placeholder="Masukkan 6 digit PIN"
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
            Masuk
          </button>
        </form>
      </div>
    </div>
  );
}
