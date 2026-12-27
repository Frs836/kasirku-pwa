import type { AppUser, RoleId } from '../types';

const MAX_PIN_FAILS = 5;
const LOCKOUT_MS = 5 * 60 * 1000;

const failedAttempts = new Map<string, number>();
const lockedUntil = new Map<string, number>();

/**
 * Deterministic salted hash for offline PIN verification (FNV-1a 64-bit hex pair).
 */
export function hashPin(salt: string, pin: string): string {
  const input = `${salt}:${pin.trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function verifyUserPin(
  user: AppUser,
  inputPin: string
): { ok: boolean; locked?: boolean; reason?: string } {
  const now = Date.now();
  const until = lockedUntil.get(user.userId);
  if (until && now < until) {
    const mins = Math.ceil((until - now) / 60000);
    return { ok: false, locked: true, reason: `Akun terkunci sementara. Coba lagi ${mins} menit lagi.` };
  }
  if (!user.isActive) {
    return { ok: false, reason: 'Akun dinonaktifkan.' };
  }
  const expected = hashPin(user.pinSalt, inputPin);
  if (expected === user.pinHash) {
    failedAttempts.delete(user.userId);
    lockedUntil.delete(user.userId);
    return { ok: true };
  }
  const next = (failedAttempts.get(user.userId) ?? 0) + 1;
  failedAttempts.set(user.userId, next);
  if (next >= MAX_PIN_FAILS) {
    lockedUntil.set(user.userId, now + LOCKOUT_MS);
    return { ok: false, locked: true, reason: 'Salah PIN 5x. Dikunci 5 menit.' };
  }
  return { ok: false, reason: `PIN salah. Sisa percobaan: ${MAX_PIN_FAILS - next}.` };
}

// ---- RBAC Matrix (3 roles: kasir, owner, maintainer) ----
// - maintainer (Faras): ALL features (owner + kasir + system/DB/cron/audit)
// - owner (Wan Muzenah): ALL business features EXCEPT maintainer-only controls
// - kasir (Fulanah): Beranda (dashboard), Kasir (POS), and Stok (without HPP/WAC)

export function canAccessTab(role: RoleId, tab: string): boolean {
  switch (role) {
    case 'maintainer':
      return true;
    case 'owner':
      return true;
    case 'kasir':
      return tab === 'beranda' || tab === 'kasir' || tab === 'stok';
  }
}

export function canViewHpp(role: RoleId): boolean {
  return role === 'owner' || role === 'maintainer';
}

export function canViewFinance(role: RoleId): boolean {
  return role === 'owner' || role === 'maintainer';
}

export function canEditStoreProfile(role: RoleId): boolean {
  return role === 'owner' || role === 'maintainer';
}

/** Owner & Maintainer can manage accounts, but ONLY maintainer can edit/create maintainer role. */
export function canManageAccounts(role: RoleId): boolean {
  return role === 'owner' || role === 'maintainer';
}

export function canManageMaintainerOnly(role: RoleId): boolean {
  return role === 'maintainer';
}

export function canManageSupabase(role: RoleId): boolean {
  return role === 'maintainer';
}

export function canRemoveOwnerRole(users: AppUser[], targetUserId: string): boolean {
  const activeOwners = users.filter((u) => u.isActive && u.roles.includes('owner'));
  const targetIsActiveOwner = activeOwners.some((u) => u.userId === targetUserId);
  if (targetIsActiveOwner && activeOwners.length <= 1) {
    return false;
  }
  return true;
}
