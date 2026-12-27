import { useState } from 'react';
import { Check, Database, Lock, Plus, RefreshCw, Save, Trash2, Upload, UserCog, X } from 'lucide-react';
import { ReceiptPreview } from '../components/ReceiptPreview';
import { canEditStoreProfile, canManageAccounts, canManageMaintainerOnly, canManageSupabase, canRemoveOwnerRole, hashPin, verifyUserPin } from '../lib/auth';
import { computeBrandTokens } from '../lib/math';
import { hasEnvSupabase, pushOutboxToSupabase, syncStoreConfigToSupabase, testSupabaseConnection, uploadAssetToSupabaseStorage } from '../lib/storage';
import type { AppData, AppUser, RoleId, StoreConfig, SupabaseSettings } from '../types';

interface Props {
  data: AppData;
  activeRole: RoleId;
  currentUser: AppUser;
  onUpdateConfig: (next: StoreConfig) => void;
  onUpdateSupabase: (settings: SupabaseSettings) => void;
  onSaveUser: (user: AppUser) => void;
  onMarkOutboxSynced: (syncedIds: string[]) => void;
  onResetAllOrders: () => Promise<{ ok: boolean; message: string }>;
}

const PRESET_COLORS = ['#7A1C2C', '#1F4E3D', '#1E3A5F', '#9A3412', '#334155', '#F59E0B', '#EAB308'];
const ALL_ROLES: RoleId[] = ['kasir', 'owner', 'maintainer'];

export function PengaturanPage({
  data,
  activeRole,
  currentUser,
  onUpdateConfig,
  onUpdateSupabase,
  onSaveUser,
  onMarkOutboxSynced,
  onResetAllOrders,
}: Props) {
  const [supaUrl, setSupaUrl] = useState(data.supabase.url);
  const [supaKey, setSupaKey] = useState(data.supabase.anonKey);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [syncingOutbox, setSyncingOutbox] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [saveProfileMsg, setSaveProfileMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'qris' | null>(null);
  const [assetMsg, setAssetMsg] = useState<{ ok: boolean; message: string } | null>(null);

  // Maintainer-only Reset All Orders state
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetPin, setResetPin] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState<{ ok: boolean; message: string } | null>(null);

  // Account Editor Modal (Owner & Maintainer)
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [isNewUser, setIsNewUser] = useState(false);
  const [uUsername, setUUsername] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uDisplayName, setUDisplayName] = useState('');
  const [uPin, setUPin] = useState('');
  const [uRoles, setURoles] = useState<RoleId[]>(['kasir']);
  const [uActive, setUActive] = useState(true);
  const [uError, setUError] = useState('');

  // Self PIN change
  const [myNewPin, setMyNewPin] = useState('');
  const [myPinMsg, setMyPinMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const envLocked = hasEnvSupabase();
  const canEditProfile = canEditStoreProfile(activeRole);
  const canManageUsers = canManageAccounts(activeRole);
  const isMaintainer = canManageMaintainerOnly(activeRole);
  const canTouchSupabase = canManageSupabase(activeRole);
  const tokens = computeBrandTokens(data.config.brandColorHex);
  const pendingCount = data.outbox.filter((o) => !o.synced).length;

  const handleImageUpload = async (file: File | undefined, field: 'logoDataUrl' | 'qrisImageDataUrl') => {
    if (!file || !canEditProfile) return;
    const kind: 'logo' | 'qris' = field === 'logoDataUrl' ? 'logo' : 'qris';
    setUploadingAsset(kind);
    setAssetMsg(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        if (typeof reader.result !== 'string') return;
        const next: StoreConfig = { ...data.config, [field]: reader.result };
        onUpdateConfig(next);
        if (data.supabase.url.trim() && data.supabase.anonKey.trim()) {
          const uploaded = await uploadAssetToSupabaseStorage(data.supabase, file, data.config.outletId, kind);
          if (uploaded.url) {
            const withUrl: StoreConfig =
              kind === 'logo'
                ? { ...next, logoPublicUrl: uploaded.url }
                : { ...next, qrisImagePublicUrl: uploaded.url };
            onUpdateConfig(withUrl);
            const syncRes = await syncStoreConfigToSupabase(data.supabase, withUrl);
            setAssetMsg({
              ok: syncRes.ok,
              message: syncRes.ok
                ? `${kind === 'logo' ? 'Logo toko' : 'Gambar QRIS'} berhasil diunggah & tersimpan ke Supabase.`
                : `Upload berhasil, tapi gagal simpan config: ${syncRes.message}`,
            });
          } else {
            setAssetMsg({
              ok: false,
              message: `Tersimpan lokal, tapi gagal upload ${kind === 'logo' ? 'logo' : 'QRIS'} ke Supabase: ${uploaded.error || 'unknown error'}`,
            });
          }
        } else {
          setAssetMsg({ ok: true, message: `${kind === 'logo' ? 'Logo toko' : 'Gambar QRIS'} tersimpan lokal.` });
        }
      } finally {
        setUploadingAsset(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmResetOrders = async () => {
    if (!isMaintainer) return;
    const check = verifyUserPin(currentUser, resetPin.trim());
    if (!check.ok) {
      setResetMsg({ ok: false, message: check.reason || 'PIN Maintainer tidak cocok.' });
      return;
    }
    setResetBusy(true);
    setResetMsg(null);
    const res = await onResetAllOrders();
    setResetBusy(false);
    setResetPin('');
    setResetMsg(res);
    if (res.ok) {
      setShowResetModal(false);
    }
  };

  const handleTestSupabase = async () => {
    setTesting(true);
    const next = { url: supaUrl.trim(), anonKey: supaKey.trim() };
    if (!envLocked) onUpdateSupabase(next);
    const res = await testSupabaseConnection(envLocked ? data.supabase : next);
    setTestResult(res);
    setTesting(false);
  };

  const handleSyncOutbox = async () => {
    setSyncingOutbox(true);
    const res = await pushOutboxToSupabase(data.supabase, data.config.outletId, data.outbox);
    if (res.syncedIds.length > 0) {
      onMarkOutboxSynced(res.syncedIds);
    }
    setSyncMsg(res.message);
    setSyncingOutbox(false);
  };

  const handleSaveProfileCloud = async () => {
    setSavingProfile(true);
    const res = await syncStoreConfigToSupabase(data.supabase, data.config);
    setSaveProfileMsg(res);
    setSavingProfile(false);
  };

  const openCreateUser = () => {
    setIsNewUser(true);
    setEditingUser({
      userId: `USR-${Date.now()}`,
      username: '',
      email: '',
      displayName: '',
      pinSalt: `salt-${Date.now()}`,
      pinHash: '',
      roles: ['kasir'],
      isActive: true,
    });
    setUUsername('');
    setUEmail('');
    setUDisplayName('');
    setUPin('');
    setURoles(['kasir']);
    setUActive(true);
    setUError('');
  };

  const openEditUser = (u: AppUser) => {
    setIsNewUser(false);
    setEditingUser(u);
    setUUsername(u.username);
    setUEmail(u.email || '');
    setUDisplayName(u.displayName);
    setUPin('');
    setURoles([...u.roles]);
    setUActive(u.isActive);
    setUError('');
  };

  const handleSaveUserForm = () => {
    if (!editingUser) return;
    const uname = uUsername.trim().toLowerCase();
    const dname = uDisplayName.trim();
    if (!uname || !dname) {
      setUError('Username dan nama tampilan wajib diisi.');
      return;
    }
    if (uRoles.length === 0) {
      setUError('Pilih minimal 1 role.');
      return;
    }
    if (!isMaintainer && (uRoles.includes('maintainer') || editingUser.roles.includes('maintainer'))) {
      setUError('Hanya Maintainer yang boleh membuat atau mengubah role Maintainer.');
      return;
    }
    if (isNewUser && uPin.trim().length < 4) {
      setUError('PIN minimal 4 digit untuk akun baru.');
      return;
    }
    if (!isNewUser && uPin.trim().length > 0 && uPin.trim().length < 4) {
      setUError('Jika diubah, PIN minimal 4 digit.');
      return;
    }

    // Invariant: at least 1 active owner must remain
    const removingOwner =
      editingUser.roles.includes('owner') && (!uRoles.includes('owner') || !uActive);
    if (!isNewUser && removingOwner && !canRemoveOwnerRole(data.users, editingUser.userId)) {
      setUError('Minimal 1 Owner aktif wajib dipertahankan.');
      return;
    }

    const nextPinHash =
      uPin.trim().length >= 4
        ? hashPin(editingUser.pinSalt, uPin.trim())
        : editingUser.pinHash;

    onSaveUser({
      ...editingUser,
      username: uname,
      email: uEmail.trim().toLowerCase() || `${uname}@toko.local`,
      displayName: dname,
      pinHash: nextPinHash,
      roles: uRoles,
      isActive: uActive,
    });
    setEditingUser(null);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 pb-24 md:pb-8">
      <div>
        <h1 className="text-lg font-bold text-[#141821]">Pengaturan & Administrasi</h1>
        <p className="text-xs text-[#646D7E]">
          Login sebagai <strong className="text-[#141821]">{currentUser.displayName}</strong> ({activeRole.toUpperCase()})
        </p>
      </div>

      {/* Ganti PIN Saya (Semua Role) */}
      <section className="space-y-2.5 rounded-xl border border-[#E3E6EC] bg-white p-4">
        <h2 className="text-sm font-bold text-[#141821]">Ganti PIN Akun Saya</h2>
        <div className="flex flex-wrap gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={myNewPin}
            onChange={(e) => {
              setMyNewPin(e.target.value);
              setMyPinMsg(null);
            }}
            placeholder="Masukkan PIN baru (4-6 digit)"
            className="h-9 min-w-[200px] flex-1 rounded-md border border-[#C5CBD6] px-3 text-sm tracking-widest"
          />
          <button
            onClick={() => {
              const cleaned = myNewPin.trim();
              if (!/^\d{4,6}$/.test(cleaned)) {
                setMyPinMsg({ ok: false, text: 'PIN harus 4-6 digit angka.' });
                return;
              }
              onSaveUser({
                ...currentUser,
                pinHash: hashPin(currentUser.pinSalt, cleaned),
              });
              setMyNewPin('');
              setMyPinMsg({ ok: true, text: 'PIN berhasil diperbarui & disinkronkan.' });
            }}
            className="h-9 rounded-md px-4 text-xs font-bold"
            style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
          >
            Simpan PIN Baru
          </button>
        </div>
        {myPinMsg && (
          <p className={`text-xs font-medium ${myPinMsg.ok ? 'text-[#147D4B]' : 'text-[#B42318]'}`}>
            {myPinMsg.text}
          </p>
        )}
      </section>

      {/* Kelola Akun & Role (Owner & Maintainer) */}
      {canManageUsers && (
        <section className="space-y-3 rounded-xl border border-[#E3E6EC] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCog className="h-4.5 w-4.5 text-[#3A4252]" />
              <div>
                <h2 className="text-sm font-bold text-[#141821]">Kelola Akun & Role Pengguna</h2>
                <p className="text-[11px] text-[#646D7E]">Owner & Maintainer dapat membuat dan mengedit akun setiap role.</p>
              </div>
            </div>
            <button
              onClick={openCreateUser}
              className="inline-flex h-8 items-center gap-1 rounded-md px-3 text-xs font-bold"
              style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
            >
              <Plus className="h-3.5 w-3.5" /> Buat Akun
            </button>
          </div>
          <div className="divide-y divide-[#E3E6EC] rounded-lg border border-[#E3E6EC]">
            {data.users.map((u) => (
              <div key={u.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-[#141821]">
                    {u.displayName}{' '}
                    {!u.isActive && <span className="text-[11px] text-[#B42318]">(Nonaktif)</span>}
                  </p>
                  <p className="text-[11px] text-[#646D7E]">
                    {u.email} • @{u.username} • Role: {u.roles.join(', ')}
                  </p>
                </div>
                <button
                  onClick={() => openEditUser(u)}
                  className="h-8 rounded-md border border-[#C5CBD6] bg-white px-2.5 text-xs font-semibold text-[#141821] hover:bg-[#F6F7F9]"
                >
                  Edit Akun
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          {/* Profil Toko (Owner Only) */}
          {canEditProfile && (
            <>
              <section className="space-y-3 rounded-xl border border-[#E3E6EC] bg-white p-4">
                <h2 className="text-sm font-bold text-[#141821]">Identitas Toko & Struk</h2>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#3A4252]">Nama Toko</label>
                    <input
                      value={data.config.storeName}
                      onChange={(e) => onUpdateConfig({ ...data.config, storeName: e.target.value })}
                      className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#3A4252]">Nomor Telepon</label>
                    <input
                      value={data.config.phone}
                      onChange={(e) => onUpdateConfig({ ...data.config, phone: e.target.value })}
                      className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#3A4252]">Alamat Toko</label>
                  <input
                    value={data.config.address}
                    onChange={(e) => onUpdateConfig({ ...data.config, address: e.target.value })}
                    className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#3A4252]">Header Struk</label>
                    <input
                      value={data.config.receiptHeader}
                      onChange={(e) => onUpdateConfig({ ...data.config, receiptHeader: e.target.value })}
                      className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#3A4252]">Footer Struk</label>
                    <input
                      value={data.config.receiptFooter}
                      onChange={(e) => onUpdateConfig({ ...data.config, receiptFooter: e.target.value })}
                      className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 pt-1 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={data.config.showLogo} onChange={(e) => onUpdateConfig({ ...data.config, showLogo: e.target.checked })} />
                    Tampilkan logo di struk
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={data.config.showCashierName} onChange={(e) => onUpdateConfig({ ...data.config, showCashierName: e.target.checked })} />
                    Tampilkan nama kasir
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={data.config.showProductThumbs} onChange={(e) => onUpdateConfig({ ...data.config, showProductThumbs: e.target.checked })} />
                    Thumbnail di list kasir
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={data.config.blindCashCount} onChange={(e) => onUpdateConfig({ ...data.config, blindCashCount: e.target.checked })} />
                    Blind Cash Count saat tutup shift
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    onClick={handleSaveProfileCloud}
                    disabled={savingProfile}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-bold"
                    style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingProfile ? 'Menyimpan...' : 'Simpan Profil ke Cloud / Lokal'}
                  </button>
                  {saveProfileMsg && (
                    <span className={`text-xs font-medium ${saveProfileMsg.ok ? 'text-[#147D4B]' : 'text-[#646D7E]'}`}>
                      {saveProfileMsg.message}
                    </span>
                  )}
                </div>
              </section>

              <section className="space-y-3 rounded-xl border border-[#E3E6EC] bg-white p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#141821]">Warna Ciri Khas Toko</h2>
                  <span
                    className="rounded px-2 py-0.5 text-[11px] font-bold"
                    style={{ backgroundColor: tokens.primary, color: tokens.onPrimary }}
                  >
                    WCAG {tokens.ratio.toFixed(1)}:1
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {PRESET_COLORS.map((hex) => {
                    const t = computeBrandTokens(hex);
                    const selected = data.config.brandColorHex.toUpperCase() === hex;
                    return (
                      <button
                        key={hex}
                        onClick={() => onUpdateConfig({ ...data.config, brandColorHex: hex })}
                        className="flex h-9 w-9 items-center justify-center rounded-md border"
                        style={{
                          backgroundColor: hex,
                          borderColor: selected ? '#141821' : '#E3E6EC',
                          borderWidth: selected ? 2 : 1,
                        }}
                      >
                        {selected && <Check className="h-4 w-4" style={{ color: t.onPrimary }} />}
                      </button>
                    );
                  })}
                  <input
                    type="color"
                    value={tokens.primary}
                    onChange={(e) => onUpdateConfig({ ...data.config, brandColorHex: e.target.value })}
                    className="h-9 w-12 cursor-pointer rounded border border-[#C5CBD6] p-0.5"
                  />
                </div>
              </section>

              <section className="space-y-3 rounded-xl border border-[#E3E6EC] bg-white p-4">
                <h2 className="text-sm font-bold text-[#141821]">Logo Toko & Gambar QRIS</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-[#C5CBD6] bg-[#F6F7F9] p-4 text-center text-xs text-[#3A4252] hover:bg-[#ECEFF4]">
                    {data.config.logoPublicUrl || data.config.logoDataUrl ? (
                      <img
                        src={data.config.logoPublicUrl || data.config.logoDataUrl}
                        alt="Logo Toko"
                        className="h-14 w-14 rounded-md border border-[#E3E6EC] bg-white object-contain p-1"
                      />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    <span>
                      {uploadingAsset === 'logo'
                        ? 'Mengunggah Logo...'
                        : data.config.logoPublicUrl || data.config.logoDataUrl
                          ? 'Ganti Logo Toko'
                          : 'Upload Logo Toko'}
                    </span>
                    <input type="file" accept="image/*" className="hidden" disabled={uploadingAsset !== null} onChange={(e) => handleImageUpload(e.target.files?.[0], 'logoDataUrl')} />
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-[#C5CBD6] bg-[#F6F7F9] p-4 text-center text-xs text-[#3A4252] hover:bg-[#ECEFF4]">
                    {data.config.qrisImagePublicUrl || data.config.qrisImageDataUrl ? (
                      <img
                        src={data.config.qrisImagePublicUrl || data.config.qrisImageDataUrl}
                        alt="Gambar QRIS"
                        className="h-14 w-14 rounded-md border border-[#E3E6EC] bg-white object-contain p-1"
                      />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    <span>
                      {uploadingAsset === 'qris'
                        ? 'Mengunggah QRIS...'
                        : data.config.qrisImagePublicUrl || data.config.qrisImageDataUrl
                          ? 'Ganti Gambar QRIS'
                          : 'Upload Gambar QRIS'}
                    </span>
                    <input type="file" accept="image/*" className="hidden" disabled={uploadingAsset !== null} onChange={(e) => handleImageUpload(e.target.files?.[0], 'qrisImageDataUrl')} />
                  </label>
                </div>
                {assetMsg && (
                  <p className={`text-xs font-medium ${assetMsg.ok ? 'text-[#147D4B]' : 'text-[#B42318]'}`}>
                    {assetMsg.message}
                  </p>
                )}
              </section>
            </>
          )}

          {/* Koneksi Supabase & Sync Outbox (Hanya Owner & Maintainer) */}
          {canTouchSupabase && (
            <section className="space-y-3 rounded-xl border border-[#E3E6EC] bg-white p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-[#3A4252]" />
                  <h2 className="text-sm font-bold text-[#141821]">Koneksi Supabase & Sync Outbox</h2>
                </div>
                {envLocked && (
                  <span className="inline-flex items-center gap-1 rounded bg-[#EAF6F0] px-2 py-0.5 text-[10px] font-bold text-[#147D4B]">
                    <Lock className="h-3 w-3" /> Dikunci ENV
                  </span>
                )}
              </div>

              {!envLocked && (
                <>
                  <input
                    value={supaUrl}
                    onChange={(e) => setSupaUrl(e.target.value)}
                    placeholder="Supabase Project URL (https://xxxx.supabase.co)"
                    className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm"
                  />
                  <input
                    value={supaKey}
                    onChange={(e) => setSupaKey(e.target.value)}
                    placeholder="Supabase Anon Public Key"
                    className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm"
                  />
                </>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleTestSupabase}
                  disabled={testing}
                  className="h-9 rounded-md border border-[#C5CBD6] bg-white px-3 text-xs font-semibold text-[#141821]"
                >
                  {testing ? 'Menguji...' : 'Tes Koneksi Supabase'}
                </button>
                <button
                  onClick={handleSyncOutbox}
                  disabled={syncingOutbox}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-bold"
                  style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingOutbox ? 'animate-spin' : ''}`} />
                  Sync Outbox ({pendingCount} antrean)
                </button>
              </div>
              {testResult && (
                <p className={`text-xs font-medium ${testResult.ok ? 'text-[#147D4B]' : 'text-[#B42318]'}`}>
                  {testResult.message}
                </p>
              )}
              {syncMsg && <p className="text-xs font-medium text-[#3A4252]">{syncMsg}</p>}
            </section>
          )}
        </div>

        {/* Live Preview Struk Kanan (Owner) */}
        {canEditProfile && (
          <div className="space-y-2 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#141821]">Live Preview Struk</h2>
              <div className="flex gap-1">
                {(['58mm', '80mm'] as const).map((w) => (
                  <button
                    key={w}
                    onClick={() => onUpdateConfig({ ...data.config, paperWidth: w })}
                    className="rounded border px-2 py-0.5 text-xs font-medium"
                    style={
                      data.config.paperWidth === w
                        ? { borderColor: 'var(--brand)', backgroundColor: 'var(--brand-tint)', color: 'var(--brand)' }
                        : { borderColor: '#E3E6EC', color: '#646D7E' }
                    }
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>
            <ReceiptPreview config={data.config} cashierName={currentUser.displayName} />
          </div>
        )}
      </div>

      {/* Audit Logs Append-Only (Owner & Maintainer) */}
      {canTouchSupabase && (
        <section className="space-y-2 rounded-xl border border-[#E3E6EC] bg-white p-4">
          <h2 className="text-sm font-bold text-[#141821]">
            Audit Logs ({data.auditLogs.length}) — Append-Only
          </h2>
          {data.auditLogs.length === 0 ? (
            <p className="text-xs text-[#646D7E]">Belum ada catatan audit.</p>
          ) : (
            <div className="max-h-56 divide-y divide-[#E3E6EC] overflow-y-auto font-mono text-[11px]">
              {data.auditLogs.slice(0, 30).map((l) => (
                <div key={l.id} className="py-1.5 text-[#3A4252]">
                  <strong>{l.action}</strong> • {l.entityId} • {l.actorName} • {l.detail}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Zona Testing — Reset Semua Order & Shift (Khusus Maintainer) */}
      {isMaintainer && (
        <section className="space-y-2.5 rounded-xl border border-[#B42318]/30 bg-[#FDECEC]/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#B42318]">Zona Testing — Reset Semua Order & Shift</h2>
              <p className="text-[11px] text-[#646D7E]">
                Khusus Maintainer. Menghapus semua transaksi, shift, pengeluaran, mutasi stok, operasi laci & notifikasi di Supabase dan lokal. Produk, akun & profil toko tetap aman.
              </p>
            </div>
            <button
              onClick={() => {
                setResetPin('');
                setResetMsg(null);
                setShowResetModal(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#B42318] px-3.5 text-xs font-bold text-white hover:bg-[#911B13]"
            >
              <Trash2 className="h-3.5 w-3.5" /> Reset All Orders
            </button>
          </div>
          {resetMsg && !showResetModal && (
            <p className={`text-xs font-medium ${resetMsg.ok ? 'text-[#147D4B]' : 'text-[#B42318]'}`}>
              {resetMsg.message}
            </p>
          )}
        </section>
      )}

      {/* Modal Konfirmasi Reset All Orders */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#B42318]">Konfirmasi Reset All Orders</h3>
              <button onClick={() => setShowResetModal(false)}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-[#3A4252]">
              Tindakan ini akan menghapus <strong>semua transaksi ({data.sales.length})</strong>, <strong>shift ({data.shifts.length})</strong>, pengeluaran, mutasi stok, dan notifikasi untuk outlet <strong>{data.config.outletId}</strong> di Supabase maupun lokal.
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#3A4252]">Masukkan PIN Maintainer</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={resetPin}
                onChange={(e) => {
                  setResetPin(e.target.value);
                  setResetMsg(null);
                }}
                placeholder="PIN 4-6 digit"
                className="h-10 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tracking-widest"
              />
            </div>
            {resetMsg && (
              <p className={`text-xs font-medium ${resetMsg.ok ? 'text-[#147D4B]' : 'text-[#B42318]'}`}>
                {resetMsg.message}
              </p>
            )}
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setShowResetModal(false)}
                disabled={resetBusy}
                className="h-10 flex-1 rounded-md border border-[#C5CBD6] bg-white text-xs font-semibold text-[#3A4252]"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmResetOrders}
                disabled={resetBusy || resetPin.trim().length < 4}
                className="h-10 flex-1 rounded-md bg-[#B42318] text-xs font-bold text-white disabled:opacity-40"
              >
                {resetBusy ? 'Mereset...' : 'Hapus Semua Data Test'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Buat / Edit Akun */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{isNewUser ? 'Buat Akun Baru' : `Edit ${editingUser.displayName}`}</h3>
              <button onClick={() => setEditingUser(null)}><X className="h-4 w-4" /></button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Email *</label>
              <input type="email" value={uEmail} onChange={(e) => setUEmail(e.target.value)} placeholder="nama@email.com" className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Username *</label>
              <input value={uUsername} onChange={(e) => setUUsername(e.target.value)} className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Nama Tampilan *</label>
              <input value={uDisplayName} onChange={(e) => setUDisplayName(e.target.value)} className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                {isNewUser ? 'PIN Akses (4-6 digit) *' : 'PIN Baru (kosongkan jika tidak diubah)'}
              </label>
              <input type="password" inputMode="numeric" maxLength={6} value={uPin} onChange={(e) => setUPin(e.target.value)} className="h-9 w-full rounded-md border border-[#C5CBD6] px-3 text-sm tracking-widest" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Role (Many-to-Many) *</label>
              <div className="flex flex-wrap gap-2">
                {ALL_ROLES.map((r) => {
                  const checked = uRoles.includes(r);
                  return (
                    <button
                      type="button"
                      key={r}
                      onClick={() =>
                        setURoles((prev) =>
                          prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]
                        )
                      }
                      className="rounded-md border px-2.5 py-1 text-xs font-semibold uppercase"
                      style={
                        checked
                          ? { borderColor: 'var(--brand)', backgroundColor: 'var(--brand-tint)', color: 'var(--brand)' }
                          : { borderColor: '#E3E6EC', color: '#646D7E' }
                      }
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={uActive} onChange={(e) => setUActive(e.target.checked)} />
              <span>Akun aktif</span>
            </label>
            {uError && <p className="text-xs font-medium text-[#B42318]">{uError}</p>}
            <button
              onClick={handleSaveUserForm}
              className="h-10 w-full rounded-md text-sm font-bold"
              style={{ backgroundColor: 'var(--brand)', color: 'var(--brand-on)' }}
            >
              Simpan Akun
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
