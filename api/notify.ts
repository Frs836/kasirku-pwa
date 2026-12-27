import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Optional webhook dispatcher for Telegram / external notification channels.
 * Set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID in Vercel env vars to receive push alerts.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, message: 'Method not allowed' });
    return;
  }

  const { title, body } = (req.body || {}) as { title?: string; body?: string };
  if (!title || !body) {
    res.status(400).json({ ok: false, message: 'title and body are required' });
    return;
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) {
    res.status(200).json({ ok: true, skipped: true, reason: 'Telegram env not configured' });
    return;
  }

  try {
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: `*${title}*\n${body}`,
        parse_mode: 'Markdown',
      }),
    });
    res.status(resp.ok ? 200 : 502).json({ ok: resp.ok });
  } catch (err) {
    res.status(502).json({ ok: false, message: String(err) });
  }
}
