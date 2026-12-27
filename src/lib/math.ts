/** Pure integer Rupiah math & WCAG 2.1 auto-contrast helpers. */

export function formatRupiah(amount: number): string {
  const n = Math.trunc(Number.isFinite(amount) ? amount : 0);
  const sign = n < 0 ? '-' : '';
  const digits = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp${digits}`;
}

export function calculateNextWacBase(
  oldStockBase: number,
  oldWacBase: number,
  incomingQtyBase: number,
  incomingUnitCostBase: number
): number {
  if (incomingQtyBase <= 0) return Math.max(0, Math.trunc(oldWacBase));
  const safeNewCost = Math.max(0, Math.trunc(incomingUnitCostBase));
  if (oldStockBase <= 0) return safeNewCost;
  const safeOldWac = Math.max(0, Math.trunc(oldWacBase));
  return Math.round((oldStockBase * safeOldWac + incomingQtyBase * safeNewCost) / (oldStockBase + incomingQtyBase));
}

export function calculateMdrFee(netTotal: number, mdrBps: number): number {
  if (netTotal <= 0 || mdrBps <= 0) return 0;
  return Math.round((netTotal * mdrBps) / 10000);
}

/** Splits paid sales into integer Cash, QRIS, total omset, and count (handles SPLIT payments). */
export function computePaymentBreakdown(
  sales: { status: string; paymentMethod: string; netTotal: number; splitCashAmount?: number; splitQrisAmount?: number }[]
): { totalOmset: number; cashTotal: number; qrisTotal: number; trxCount: number } {
  let cashTotal = 0;
  let qrisTotal = 0;
  let totalOmset = 0;
  let trxCount = 0;
  for (const s of sales) {
    if (s.status !== 'PAID') continue;
    trxCount += 1;
    totalOmset += s.netTotal;
    if (s.paymentMethod === 'CASH') {
      cashTotal += s.netTotal;
    } else if (s.paymentMethod === 'QRIS') {
      qrisTotal += s.netTotal;
    } else if (s.paymentMethod === 'SPLIT') {
      const sc = s.splitCashAmount ?? 0;
      const sq = s.splitQrisAmount ?? Math.max(0, s.netTotal - sc);
      cashTotal += sc;
      qrisTotal += sq;
    }
  }
  return { totalOmset, cashTotal, qrisTotal, trxCount };
}

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return [122, 28, 44]; // default maroon #7A1C2C
  return [
    parseInt(cleaned.slice(0, 2), 16),
    parseInt(cleaned.slice(2, 4), 16),
    parseInt(cleaned.slice(4, 6), 16),
  ];
}

function channelToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function computeBrandTokens(hex: string) {
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(hex.trim()) ? hex.trim().toUpperCase() : '#7A1C2C';
  const [r, g, b] = hexToRgb(safeHex);
  const whiteRatio = contrastRatio(safeHex, '#FFFFFF');
  const darkRatio = contrastRatio(safeHex, '#141821');
  const onPrimary = whiteRatio >= 4.5 ? '#FFFFFF' : darkRatio >= 4.5 ? '#141821' : whiteRatio >= darkRatio ? '#FFFFFF' : '#141821';
  const ratio = contrastRatio(safeHex, onPrimary);

  const deepR = Math.max(0, Math.round(r * 0.72));
  const deepG = Math.max(0, Math.round(g * 0.72));
  const deepB = Math.max(0, Math.round(b * 0.72));
  const deepHex = `#${deepR.toString(16).padStart(2, '0')}${deepG.toString(16).padStart(2, '0')}${deepB.toString(16).padStart(2, '0')}`.toUpperCase();

  const darkR = Math.max(0, Math.round(r * 0.48));
  const darkG = Math.max(0, Math.round(g * 0.48));
  const darkB = Math.max(0, Math.round(b * 0.48));
  const darkHex = `#${darkR.toString(16).padStart(2, '0')}${darkG.toString(16).padStart(2, '0')}${darkB.toString(16).padStart(2, '0')}`.toUpperCase();

  const tintHex = `rgba(${r}, ${g}, ${b}, 0.09)`;
  return { primary: safeHex, deep: deepHex, dark: darkHex, tint: tintHex, onPrimary, ratio };
}
