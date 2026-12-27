import type { VercelRequest, VercelResponse } from '@vercel/node';
import { betterAuth } from 'better-auth';
import { toNodeHandler } from 'better-auth/node';
import pg from 'pg';

const { Pool } = pg;

let authInstance: ReturnType<typeof betterAuth> | null = null;

function getAuth() {
  if (authInstance) return authInstance;
  const connectionString = process.env.DATABASE_URL;
  const secret = process.env.BETTER_AUTH_SECRET || 'change-me-in-vercel-env-min-32-chars';
  const baseURL = process.env.BETTER_AUTH_URL || 'https://kasirku-pwa.vercel.app';

  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not set.');
  }

  authInstance = betterAuth({
    database: new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
    }),
    secret,
    baseURL,
    emailAndPassword: {
      enabled: true,
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: false,
          defaultValue: 'kasir',
          input: false,
        },
      },
    },
    trustedOrigins: [
      'http://localhost:5173',
      'https://kasirku-pwa.vercel.app',
      baseURL,
    ],
  });
  return authInstance;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const auth = getAuth();
    const nodeHandler = toNodeHandler(auth);
    return await nodeHandler(req, res);
  } catch (err) {
    res.status(503).json({
      error: 'AUTH_NOT_CONFIGURED',
      message: err instanceof Error ? err.message : 'Better Auth server belum dikonfigurasi.',
    });
  }
}
