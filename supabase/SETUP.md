# Setup Supabase untuk Kasirku PWA (Cuma 3 Langkah, ~2 Menit)

1. Buka [supabase.com](https://supabase.com) → **New Project** (gratis).
2. Masuk ke **SQL Editor → New Query**, paste seluruh isi [schema.sql](./schema.sql) → klik **Run**.
3. Masuk ke **Project Settings → API**, salin:
   - **Project URL** (`https://xxxxx.supabase.co`)
   - **anon public key**
4. Buka Kasirku PWA → tab **Pengaturan → Koneksi Supabase** → tempel URL & key tersebut → klik **Simpan & Hubungkan**.

*(Opsional)* Untuk hosting gratis agar bisa dibuka dari semua HP/iPhone/laptop lewat link `https://...` dan dipasang ke Home Screen:
- Push folder `web/` ke GitHub → sambungkan ke **Vercel** atau **Netlify** (`Build command: npm run build`, `Output directory: dist`).
- Tidak ada Play Protect, tidak ada APK 170 MB, dan setiap kali ada update otomatis langsung berubah di semua perangkat!
