import React from 'react';
import { Edit3, Phone } from 'lucide-react';
import { ClientBooking } from '../../types';
import { formatDateIndo } from '../../utils/formatters';

/** Selisih hari kalender (WIB) dari hari ini ke tanggal sesi. */
function daysUntil(date: string): number | null {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const diff = (Date.parse(date) - Date.parse(today)) / 86400000;
  return Number.isFinite(diff) ? Math.round(diff) : null;
}

/** Bagian atas portal untuk tahap 01 dan 02: hitung mundur dan jadwal. */
export function EarlyStage({
  client,
  step,
  totalSteps,
  stepLabel,
  onRequestChange
}: {
  client: ClientBooking;
  step: number;
  totalSteps: number;
  stepLabel: string;
  onRequestChange: () => void;
}) {
  const days = daysUntil(client.photo_date);
  const [big, caption] =
    days === null
      ? ['-', 'session time not set yet']
      : days > 0
      ? [String(days), 'days until your photo session']
      : days === 0
      ? ['Today', 'is your photo session']
      : ['Done', 'waiting for photos from the photographer'];

  const rows = [
    ['Date', formatDateIndo(client.photo_date)],
    ['Time', (client.session_time || '-').split(' & ').map(t => `${t} WIB`).join('\n')],
    ['Campus', client.campus],
    ...(client.photo_location ? [['Location', client.photo_location]] : [])
  ];

  return (
    <>
      <div className="text-center px-3 py-[clamp(16px,5dvh,52px)]">
        <h1 className={`font-bold leading-none text-[#0E2440] ${big.length > 4 ? 'text-5xl' : 'text-[88px]'}`}>{big}</h1>
        <p className="mt-2 text-base text-[#6C86A6]">{caption}</p>
        <div className="mt-5 h-1.5 rounded-full bg-white/12 overflow-hidden" aria-hidden="true">
          <div className="h-full rounded-full bg-[#1C73E8]" style={{ width: `${(step / totalSteps) * 100}%` }} />
        </div>
        <p className="mt-2 text-xs text-[#6C86A6]">
          Stage {step} of {totalSteps} · {stepLabel.replace(/^\d+\s+/, '')}
        </p>
      </div>

      <div className="portal-ivory-card rounded-3xl p-5 space-y-3">
        <dl className="text-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 [&>dd]:text-right [&>dd]:text-[#0E2440]">
          {rows.map(([label, value]) => (
            <React.Fragment key={label}>
              <dt className="text-[#6C86A6]">{label}</dt>
              <dd className="whitespace-pre-line">{value}</dd>
            </React.Fragment>
          ))}
        </dl>
        <button
          type="button"
          onClick={onRequestChange}
          className="w-full min-h-[46px] rounded-full border border-[#1C73E8] text-sm font-semibold text-[#435E7E] inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Edit3 className="w-4 h-4" />
          <span>Request a change</span>
        </button>
      </div>
    </>
  );
}

export function ChatAdminButton({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="min-h-[52px] rounded-full bg-white text-[#0E2440] text-sm font-semibold flex items-center justify-center gap-2"
    >
      <Phone className="w-4 h-4" />
      <span>{label}</span>
    </a>
  );
}
