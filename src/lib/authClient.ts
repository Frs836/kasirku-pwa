import { createAuthClient } from 'better-auth/react';

/**
 * Better Auth React client talking to `/api/auth/*` (Vercel Serverless Function).
 * Falls back cleanly to offline PIN verification when `/api/auth` is unreachable or unconfigured.
 */
export const authClient = createAuthClient({
  baseURL: typeof window !== 'undefined' ? window.location.origin : 'https://kasirku-pwa.vercel.app',
});
