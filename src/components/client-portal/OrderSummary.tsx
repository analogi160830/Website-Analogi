import React from 'react';
import { ChevronDown, FileText } from 'lucide-react';
import { ClientBooking } from '../../types';
import { BRAND } from '../../config/brand';
import { formatRupiah } from '../../utils/formatters';

/**
 * Rincian pesanan klien, tertutup secara default. Data portal tidak membawa array sesi, jadi sesi
 * dibaca dari gabungan nama paket (" + ") dan jam (" & ") yang urutannya sama.
 */
export function OrderSummary({
  client,
  photographer,
  onDownloadInvoice
}: {
  client: ClientBooking;
  photographer: string;
  onDownloadInvoice?: () => void;
}) {
  const names = (client.package_name || '').split(' + ');
  const times = (client.session_time || '').split(' & ');
  const sessions =
    names.length === times.length
      ? names.map((name, i) => ({ name, time: times[i] }))
      : [{ name: client.package_name, time: client.session_time }];

  const counts = new Map<string, number>();
  (client.selected_addons || []).forEach(n => counts.set(n, (counts.get(n) || 0) + 1));

  const total = client.total_price || client.package_price || 0;
  const lunas = client.payment_status === 'PAID';
  const paid = lunas ? total : Math.min(total, client.paid_amount || 0);
  const remaining = Math.max(0, total - paid);

  const row = 'flex items-start justify-between gap-3 py-2.5';

  return (
    <details className="group portal-ivory-card rounded-3xl px-5">
      <summary className="min-h-[68px] flex items-center justify-between gap-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-sm font-bold text-[#0E2440]">Order Details</span>
          <span className={`block text-xs ${remaining > 0 ? 'text-[#1458BA]' : 'text-emerald-800'}`}>
            {remaining > 0 ? `${formatRupiah(remaining)}` : 'PAID'}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className="w-5 h-5 shrink-0 text-[#6C86A6] group-open:rotate-180" />
      </summary>

      <div className="border-t border-[#CFE3FA] pt-1 pb-5 space-y-3 text-xs">
        <ul className="divide-y divide-[#CFE3FA]">
          {sessions.map((s, i) => (
            <li key={i} className={row}>
              <span className="min-w-0 font-semibold text-[#0E2440]">
                {sessions.length > 1 ? `Session ${i + 1}: ` : ''}
                {s.name}
              </span>
              <span className="shrink-0 font-mono text-[#435E7E]">{s.time} WIB</span>
            </li>
          ))}
          {Array.from(counts).map(([name, qty]) => (
            <li key={name} className={row}>
              <span className="text-[#0E2440]">{qty > 1 ? `${name} (x${qty})` : name}</span>
              <span className="shrink-0 text-[#6C86A6]">Add-On</span>
            </li>
          ))}
          <li className={row}>
            <span className="text-[#6C86A6]">Photographer</span>
            <span className="text-right text-[#0E2440]">{photographer}</span>
          </li>
        </ul>

        <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 [&>dd]:text-right [&>dd]:font-mono border-t border-[#CFE3FA] pt-3">
          <dt className="text-[#6C86A6]">Total bill</dt>
          <dd className="text-[#0E2440]">{formatRupiah(total)}</dd>
          <dt className="text-[#6C86A6]">Paid</dt>
          <dd className="text-[#0E2440]">{formatRupiah(paid)}</dd>
          <dt className="font-semibold text-[#0E2440]">{remaining > 0 ? 'Balance due' : 'Status'}</dt>
          <dd className={`font-bold ${remaining > 0 ? 'text-[#1458BA]' : 'text-emerald-800'}`}>
            {remaining > 0 ? formatRupiah(remaining) : 'PAID'}
          </dd>
        </dl>

        {remaining > 0 && (
          <p className="text-[#435E7E]">
            Pay the balance to {BRAND.bank.name}{' '}
            <span className="font-mono font-bold text-[#0E2440]">{BRAND.bank.accountNumber}</span> a/n{' '}
            {BRAND.bank.accountHolder}.
          </p>
        )}

        {onDownloadInvoice && (
          <button
            type="button"
            onClick={onDownloadInvoice}
            className="w-full min-h-[46px] rounded-full border border-[#1C73E8] bg-[#F4F9FF] font-semibold text-[#435E7E] inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>{lunas ? 'Download paid invoice' : 'Download deposit receipt'}</span>
          </button>
        )}
      </div>
    </details>
  );
}
