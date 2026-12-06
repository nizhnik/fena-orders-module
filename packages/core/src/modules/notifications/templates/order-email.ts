import type { NotificationType, OrderDetailDto } from '@fena/contracts';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

interface Row { label: string; value: string }

/** Display-only conversion from minor units; the single place money is divided. */
function formatMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(minor / 100);
}

function summaryRows(order: OrderDetailDto): Row[] {
  const money = (minor: number) => formatMoney(minor, order.currency);
  const rows: Row[] = [{ label: 'Subtotal', value: money(order.subtotalMinor) }];
  if (order.discountMinor > 0) {
    rows.push({ label: `Discount${order.couponCode ? ` (${order.couponCode})` : ''}`, value: `-${money(order.discountMinor)}` });
  }
  rows.push(
    { label: `VAT (${order.vatRateBp / 100}%)`, value: money(order.vatMinor) },
    { label: 'Total', value: money(order.totalMinor) },
  );
  return rows;
}

const HEADLINES: Record<NotificationType, (reference: string) => { subject: string; intro: string }> = {
  order_confirmation: (ref) => ({ subject: `Order ${ref} confirmed`, intro: `Thank you, your order ${ref} is confirmed.` }),
  refund_confirmation: (ref) => ({ subject: `Refund for order ${ref} completed`, intro: `Your refund for order ${ref} has been completed.` }),
};

export function renderOrderEmail(
  order: OrderDetailDto,
  type: NotificationType,
  customerName: string,
): { subject: string; html: string; text: string } {
  const { subject, intro } = HEADLINES[type](order.reference);
  const lines = order.lines.map((l) => ({
    label: `${l.productName} × ${l.quantity}`,
    value: formatMoney(l.subtotalMinor, order.currency),
  }));
  const rows = summaryRows(order);
  const htmlRow = (r: Row) => `<tr><td>${escapeHtml(r.label)}</td><td align="right">${escapeHtml(r.value)}</td></tr>`;
  const html = [
    `<p>Hi ${escapeHtml(customerName)},</p>`,
    `<p>${escapeHtml(intro)}</p>`,
    `<table>${[...lines, ...rows].map(htmlRow).join('')}</table>`,
  ].join('\n');
  const textRow = (r: Row) => `${r.label}: ${r.value}`;
  const text = [`Hi ${customerName},`, '', intro, '', ...lines.map(textRow), '', ...rows.map(textRow)].join('\n');
  return { subject, html, text };
}
