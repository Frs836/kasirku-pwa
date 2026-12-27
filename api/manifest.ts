import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

/**
 * Dynamic PWA Web App Manifest endpoint.
 * Serves the store's own uploaded logo, store name, and brand theme color
 * so installing the PWA to Home Screen uses the STORE's branding instead of generic Kasirku.
 */
export default async function handler(_req: VercelRequest, res: VercelResponse) {
  let storeName = 'Kasirku POS';
  let themeColor = '#7A1C2C';
  let logoUrl = '/icon.svg';
  let logoType = 'image/svg+xml';

  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;

  if (url && key) {
    try {
      const supabase = createClient(url, key);
      const { data } = await supabase
        .from('store_config')
        .select('store_name, brand_color_hex, logo_url')
        .limit(1)
        .maybeSingle();

      if (data) {
        if (data.store_name) storeName = String(data.store_name);
        if (data.brand_color_hex) themeColor = String(data.brand_color_hex);
        if (data.logo_url && /^https?:\/\//.test(String(data.logo_url))) {
          logoUrl = String(data.logo_url);
          logoType = logoUrl.endsWith('.png') ? 'image/png' : 'image/jpeg';
        }
      }
    } catch {
      // fall back gracefully to defaults
    }
  }

  const shortName = storeName.length > 12 ? storeName.slice(0, 12).trim() : storeName;
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, max-age=0, must-revalidate');
  res.status(200).json({
    name: storeName,
    short_name: shortName,
    description: `Aplikasi kasir, stok gudang, dan laporan keuangan ${storeName}.`,
    start_url: '/',
    display: 'standalone',
    background_color: '#F6F7F9',
    theme_color: themeColor,
    orientation: 'portrait-primary',
    icons: [
      {
        src: logoUrl,
        sizes: logoUrl.endsWith('.svg') ? 'any' : '192x192',
        type: logoType,
        purpose: 'any maskable',
      },
      {
        src: logoUrl,
        sizes: logoUrl.endsWith('.svg') ? 'any' : '512x512',
        type: logoType,
        purpose: 'any',
      },
    ],
  });
}
