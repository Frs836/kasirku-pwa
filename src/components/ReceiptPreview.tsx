import { formatRupiah } from '../lib/math';
import type { SaleRecord, StoreConfig } from '../types';

interface Props {
  config: StoreConfig;
  cashierName: string;
  sale?: SaleRecord;
}

export function ReceiptPreview({ config, cashierName, sale }: Props) {
  const cols = config.paperWidth === '80mm' ? 42 : 30;
  const sep = '-'.repeat(cols);

  const lr = (left: string, right: string) => {
    const gap = cols - left.length - right.length;
    if (gap <= 1) return `${left} ${right}`;
    return `${left}${' '.repeat(gap)}${right}`;
  };

  const center = (text: string) => {
    const t = text.length > cols ? text.slice(0, cols) : text;
    const pad = Math.max(0, Math.floor((cols - t.length) / 2));
    return `${' '.repeat(pad)}${t}`;
  };

  const lines: string[] = [
    center(config.storeName.toUpperCase()),
    ...(config.address ? [center(config.address)] : []),
    ...(config.phone ? [center(config.phone)] : []),
    ...(config.receiptHeader ? [center(config.receiptHeader)] : []),
    sep,
    lr(`No: ${sale?.saleId || 'TRX-CONTOH'}`, sale ? new Date(sale.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '09:42'),
    ...(config.showCashierName ? [`Kasir: ${sale?.cashierName || cashierName}`] : []),
    sep,
  ];

  if (sale && sale.items.length > 0) {
    if (sale.customerName) {
      lines.push(`Pelanggan: ${sale.customerName.slice(0, cols - 11)}`);
    }
    for (const it of sale.items) {
      lines.push(it.productName.slice(0, cols));
      lines.push(lr(`  ${it.qtyUnit} ${it.unitName} x ${formatRupiah(it.sellPriceUnit)}`, formatRupiah(it.qtyUnit * it.sellPriceUnit)));
    }
    lines.push(sep);
    if ((sale.discountTotal ?? 0) > 0) {
      lines.push(lr('SUBTOTAL', formatRupiah(sale.grossTotal)));
      lines.push(lr('DISKON', `-${formatRupiah(sale.discountTotal ?? 0)}`));
    }
    lines.push(lr('TOTAL', formatRupiah(sale.netTotal)));
    if (sale.paymentMethod === 'CASH') {
      lines.push(lr('TUNAI', formatRupiah(sale.cashReceived)));
      lines.push(lr('KEMBALI', formatRupiah(sale.changeGiven)));
    } else {
      lines.push(lr('QRIS', formatRupiah(sale.netTotal)));
    }
    if (sale.orderNote) {
      lines.push(`Cat: ${sale.orderNote.slice(0, cols - 5)}`);
    }
  } else {
    lines.push(lr('Indomie Goreng 2 pcs', formatRupiah(7000)));
    lines.push(lr('Aqua 600ml 1 pcs', formatRupiah(3500)));
    lines.push(sep);
    lines.push(lr('TOTAL', formatRupiah(10500)));
    lines.push(lr('TUNAI', formatRupiah(20000)));
    lines.push(lr('KEMBALI', formatRupiah(9500)));
  }

  lines.push(sep);
  if (config.receiptFooter) {
    lines.push(center(config.receiptFooter));
  }

  return (
    <div className="rounded-lg border border-[#C5CBD6] bg-[#FAF9F6] p-3">
      {config.showLogo && config.logoDataUrl && (
        <div className="mb-2 flex justify-center">
          <img src={config.logoDataUrl} alt="Logo" className="h-10 w-10 rounded object-contain grayscale" />
        </div>
      )}
      <pre className="overflow-x-auto text-center font-mono text-[11px] leading-[1.4] text-[#141821]">
        {lines.join('\n')}
      </pre>
    </div>
  );
}
