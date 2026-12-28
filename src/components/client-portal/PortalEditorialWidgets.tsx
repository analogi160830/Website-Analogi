import React from 'react';
import { Check, CalendarDays } from 'lucide-react';
import { BRAND } from '../../config/brand';

const ID_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ID_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

export function parseTicketDateParts(isoDate?: string): {
  dayNum: string;
  weekdayMonthYear: string;
} {
  if (!isoDate) return { dayNum: '-', weekdayMonthYear: 'Date not set' };
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) {
    return { dayNum: '-', weekdayMonthYear: isoDate };
  }
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) {
    return { dayNum: String(d).padStart(2, '0'), weekdayMonthYear: isoDate };
  }
  const dayName = ID_DAYS[dt.getDay()] || '';
  const monthName = ID_MONTHS[dt.getMonth()] || '';
  return {
    dayNum: String(d),
    weekdayMonthYear: `${dayName}, ${monthName} ${y}`
  };
}

export function formatShortClientName(fullName?: string): string {
  const parts = (fullName || 'Client').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || 'Client';
  return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
}

export function getFirstName(fullName?: string): string {
  const first = (fullName || 'Client').trim().split(/[\s,&]+/).filter(Boolean)[0];
  return first || 'Client';
}

interface FilmstripStepperProps {
  currentStep: number;
  steps: Array<{ step: number; shortLabel: string; label: string }>;
}


const STEP_DOT_LABELS = ['Booked', 'Session', 'Gallery', 'Selection', 'Editing', 'Results', 'Done'];

export const PortalFilmstripStepper: React.FC<FilmstripStepperProps> = ({
  currentStep,
  steps
}) => {
  const activeMeta = steps.find(s => s.step === currentStep) || steps[0];
  const total = steps.length;
  const progressPct = total > 1 ? ((Math.min(currentStep, total) - 1) / (total - 1)) * 100 : 0;

  return (
    <div aria-label={`Session progress, stage ${currentStep} of ${total}: ${activeMeta.shortLabel}`}>
      {/* HP: bar tipis 7 segmen + keterangan tahap */}
      <div className="sm:hidden">
        <div className="grid grid-cols-7 gap-[5px]" aria-hidden="true">
          {steps.map(s => (
            <span
              key={s.step}
              className={`h-1.5 rounded-full ${s.step <= currentStep ? 'bg-[#1C73E8]' : 'bg-[#CFE3FA]'}`}
            />
          ))}
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 text-[13px]">
          <span className="text-[#6C86A6]">
            Step {currentStep} of {total}
          </span>
          <span className="text-[#0E2440] font-semibold truncate">{activeMeta.shortLabel}</span>
        </div>
      </div>

      {/* Tablet & desktop: titik bernomor di atas garis progres, dengan label */}
      <div className="hidden sm:block relative">
        <div
          className="absolute top-4 h-[2px] bg-[#CFE3FA]"
          style={{ left: `${50 / total}%`, right: `${50 / total}%` }}
          aria-hidden="true"
        >
          <div className="h-full bg-[#1C73E8] transition-[width] duration-500" style={{ width: `${progressPct}%` }} />
        </div>
        <ol className="relative grid grid-cols-7">
          {steps.map((s, idx) => {
            const isCompleted = s.step < currentStep;
            const isActive = s.step === currentStep;
            return (
              <li key={s.step} className="flex flex-col items-center gap-2" title={s.label}>
                <span
                  aria-current={isActive ? 'step' : undefined}
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#1C73E8] text-white ring-[5px] ring-[#DCEBFA]'
                      : isCompleted
                      ? 'bg-[#EAF4FF] text-[#1C73E8] border-[1.5px] border-[#1C73E8]'
                      : 'bg-white text-[#6C86A6] border-[1.5px] border-[#CFE3FA]'
                  }`}
                >
                  {isCompleted ? <Check className="w-4 h-4" aria-hidden="true" /> : s.step}
                </span>
                <span
                  className={`text-[12.5px] ${
                    isActive ? 'text-[#0E2440] font-bold' : 'text-[#6C86A6] font-medium'
                  }`}
                >
                  {STEP_DOT_LABELS[idx] || s.shortLabel}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};

/** Selisih hari kalender dari hari ini ke tanggal sesi (YYYY-MM-DD). Null bila tanggal kosong/tidak valid. */
export function daysUntilSession(isoDate?: string): number | null {
  if (!isoDate) return null;
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

interface PortalSessionCountdownProps {
  photoDate?: string;
  sessionTime?: string;
}

/** Fokus utama tahap 01: hitung mundur ke sesi foto, tanggal & jam ditampilkan kecil di bawahnya. */
export const PortalSessionCountdown: React.FC<PortalSessionCountdownProps> = ({
  photoDate,
  sessionTime
}) => {
  const days = daysUntilSession(photoDate);
  const { weekdayMonthYear, dayNum } = parseTicketDateParts(photoDate);
  const fullDate =
    dayNum !== '-' ? weekdayMonthYear.replace(/^([^,]+),\s*/, `$1, ${dayNum} `) : weekdayMonthYear;
  const timeText = sessionTime
    ? sessionTime.toUpperCase().includes('WIB')
      ? sessionTime
      : `${sessionTime} WIB`
    : 'Time to be confirmed';

  let big = '';
  let unit = '';
  let sub = '';
  if (days === null) {
    big = '–';
    unit = 'date to be set';
    sub = 'The admin will confirm your session date soon.';
  } else if (days > 1) {
    big = String(days);
    unit = 'days to go';
    sub = 'until your graduation photo session.';
  } else if (days === 1) {
    big = '1';
    unit = 'day to go';
    sub = 'Your graduation photo session is tomorrow.';
  } else if (days === 0) {
    big = 'Today';
    unit = '';
    sub = "It's your graduation photo session day.";
  } else {
    big = String(Math.abs(days));
    unit = Math.abs(days) === 1 ? 'day ago' : 'days ago';
    sub = 'Your photos will appear here once the photographer uploads them.';
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-baseline gap-3 flex-wrap" aria-live="polite">
          <span className="font-['Playfair_Display'] font-bold text-[#0E2440] leading-[0.9] tracking-[-0.03em] text-[88px] sm:text-[108px] tabular-nums">
            {big}
          </span>
          {unit && (
            <span className="font-['Playfair_Display'] font-bold text-[#0E2440] text-[26px] sm:text-[32px] leading-tight">
              {unit}
            </span>
          )}
        </div>
        <p className="mt-2.5 text-[15px] sm:text-base text-[#435E7E]">{sub}</p>
      </div>

      <div className="flex items-center gap-3 px-4 py-3.5 rounded-[14px] bg-[#F4F9FF] border border-[#DCEBFA]">
        <span className="w-[38px] h-[38px] rounded-[10px] bg-white border border-[#CFE3FA] text-[#1C73E8] flex items-center justify-center shrink-0">
          <CalendarDays className="w-[18px] h-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="text-[15px] font-bold text-[#0E2440] leading-snug">{fullDate}</div>
          <div className="text-[13px] text-[#6C86A6] mt-0.5">{timeText}</div>
        </div>
      </div>
    </div>
  );
};

interface TicketRow {
  label: string;
  value: React.ReactNode;
}

interface PortalTicketCardProps {
  photoDate?: string;
  sessionTime?: string;
  rows: TicketRow[];
  /** Sembunyikan blok tanggal besar (dipakai bila tanggal sudah tampil di countdown) */
  hideDate?: boolean;
}

export const PortalTicketCard: React.FC<PortalTicketCardProps> = ({
  photoDate,
  sessionTime,
  rows,
  hideDate = false
}) => {
  const { dayNum, weekdayMonthYear } = parseTicketDateParts(photoDate);
  const timeText = sessionTime
    ? sessionTime.toUpperCase().includes('WIB')
      ? sessionTime
      : `${sessionTime} WIB`
    : 'Time to be confirmed';

  return (
    <div className="relative rounded-[20px] bg-[#F4F9FF] border border-[#CFE3FA] overflow-hidden">
      {!hideDate && (
      <>
      {/* Top Date Block */}
      <div className="px-4 sm:px-5 pt-4 sm:pt-5 pb-4 flex items-center gap-4">
        <div className="font-['Playfair_Display'] text-[44px] sm:text-[50px] font-bold leading-none text-[#1458BA] tracking-tight shrink-0 min-w-[48px] text-center">
          {dayNum}
        </div>
        <div className="min-w-0">
          <div className="text-[15px] sm:text-base font-bold text-[#0E2440] leading-snug">
            {weekdayMonthYear}
          </div>
          <div className="text-xs sm:text-[13px] text-[#6C86A6] mt-0.5">{timeText}</div>
        </div>
      </div>

      {/* Ticket Perforation with Side Notches */}
      <div className="relative flex items-center" aria-hidden="true">
        <span className="w-4 h-4 rounded-full bg-[#F4F9FF] border border-[#CFE3FA] -ml-2 shrink-0" />
        <div className="flex-1 border-t-2 border-dashed border-[#1C73E8] mx-1.5" />
        <span className="w-4 h-4 rounded-full bg-[#F4F9FF] border border-[#CFE3FA] -mr-2 shrink-0" />
      </div>
      </>
      )}

      {/* Bottom Details */}
      <div className={`px-4 sm:px-5 ${hideDate ? 'pt-4' : 'pt-3'} pb-4 divide-y divide-[#CFE3FA] text-[13px] sm:text-sm`}>
        {rows.map((row, idx) => (
          <div
            key={row.label}
            className={`flex items-center justify-between gap-3 ${
              idx === 0 ? 'pb-2.5' : idx === rows.length - 1 ? 'pt-2.5' : 'py-2.5'
            }`}
          >
            <span className="text-[#6C86A6] shrink-0">{row.label}</span>
            <div className="font-semibold text-[#0E2440] text-right min-w-0">{row.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface PortalDeliveryBoxCardProps {
  clientName: string;
  editedCount: number;
  previewPhotos?: string[];
}

const FALLBACK_BOX_PHOTOS = [
  BRAND.images.hero,
  BRAND.images.portal,
  BRAND.images.banner,
  BRAND.images.bannerSide1
];

export const PortalDeliveryBoxCard: React.FC<PortalDeliveryBoxCardProps> = ({
  clientName,
  editedCount,
  previewPhotos = []
}) => {
  const photos = [0, 1, 2, 3].map(
    idx => previewPhotos[idx] || FALLBACK_BOX_PHOTOS[idx % FALLBACK_BOX_PHOTOS.length]
  );
  const shortName = formatShortClientName(clientName);

  return (
    <div className="rounded-[20px] bg-[#F4F9FF] border border-[#CFE3FA] px-4 pt-6 pb-5 flex flex-col items-center justify-center overflow-hidden">
      <div className="relative w-full max-w-[300px] sm:max-w-[330px] pt-16 pb-1">
        {/* Fanned Printed Photos Peeking Out of Box */}
        <div className="absolute inset-x-4 top-0 h-[126px] pointer-events-none select-none">
          <div className="absolute left-[4%] top-4 w-[86px] sm:w-[96px] aspect-[3/4] bg-white p-1.5 rounded-[4px] shadow-md -rotate-[12deg] overflow-hidden">
            <img
              src={photos[0]}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="absolute left-[22%] top-1 w-[88px] sm:w-[98px] aspect-[3/4] bg-white p-1.5 rounded-[4px] shadow-md -rotate-[4deg] overflow-hidden">
            <img
              src={photos[2]}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="absolute right-[19%] top-1 w-[88px] sm:w-[98px] aspect-[3/4] bg-white p-1.5 rounded-[4px] shadow-md rotate-[5deg] overflow-hidden">
            <img
              src={photos[3]}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="absolute left-1/2 -translate-x-1/2 top-4 w-[94px] sm:w-[104px] aspect-[3/4] bg-white p-1.5 rounded-[4px] shadow-lg rotate-[1deg] overflow-hidden z-10">
            <img
              src={photos[1]}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* Open Kraft Cardboard Box */}
        <div className="relative z-20 mx-auto w-[86%] mt-10">
          {/* Left & Right Open Flaps */}
          <div
            className="absolute -left-[22px] top-0 w-[26px] h-[34px] bg-[#1C73E8] origin-top-right -skew-y-[18deg] rounded-tl-[4px]"
            aria-hidden="true"
          />
          <div
            className="absolute -right-[22px] top-0 w-[26px] h-[34px] bg-[#1C73E8] origin-top-left skew-y-[18deg] rounded-tr-[4px]"
            aria-hidden="true"
          />

          {/* Main Box Front */}
          <div className="relative rounded-b-[10px] rounded-t-[2px] bg-gradient-to-b from-[#4BA3F7] to-[#1C73E8] border-t-2 border-[#1C73E8] px-4 py-4 min-h-[120px] shadow-[0_10px_22px_rgba(48,34,20,0.16)] overflow-hidden">
            {/* Vertical Packing Tape */}
            <div
              className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-5 bg-[#1C73E8]/45"
              aria-hidden="true"
            />

            {/* White Shipping Label */}
            <div className="relative z-10 bg-[#F4F9FF] rounded-[8px] px-3 py-2.5 w-[74%] shadow-xs border border-black/[0.05]">
              <div className="text-[12px] font-bold text-[#0E2440] leading-tight">
                Edited Photos
              </div>
              <div className="text-[10.5px] text-[#6C86A6] mt-0.5 truncate">
                {shortName} · {editedCount} file
              </div>
              {/* Crisp Barcode SVG */}
              <svg
                viewBox="0 0 132 18"
                className="w-full h-[15px] mt-2 text-[#0E2440]"
                aria-hidden="true"
              >
                {[
                  [0, 2], [4, 1], [7, 3], [12, 1], [15, 2], [19, 1], [22, 2], [26, 3],
                  [31, 1], [34, 2], [38, 1], [41, 3], [46, 1], [49, 2], [53, 1], [56, 2],
                  [60, 3], [65, 1], [68, 2], [72, 1], [75, 2], [79, 3], [84, 1], [87, 2],
                  [91, 1], [94, 3], [99, 1], [102, 2], [106, 1], [109, 2], [113, 3], [118, 1],
                  [121, 2], [125, 1], [128, 3]
                ].map(([x, w]) => (
                  <rect key={x} x={x} y={0} width={w} height={18} fill="currentColor" />
                ))}
              </svg>
            </div>

            {/* Brand watermark */}
            <div className="relative z-10 text-right mt-1.5 font-['Playfair_Display'] italic font-semibold text-[13px] text-[#435E7E]/85">
              {BRAND.shortName}
            </div>
          </div>

          {/* Soft Ground Shadow */}
          <div
            className="mx-auto mt-1.5 h-2.5 w-[92%] rounded-full bg-white/12 blur-[3px]"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
};

interface PortalSlideToConfirmProps {
  label: string;
  loadingLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  icon?: 'arrow' | 'download';
  onConfirm: () => void;
}

export const PortalSlideToConfirm: React.FC<PortalSlideToConfirmProps> = ({
  label,
  loadingLabel = 'Processing...',
  disabled = false,
  loading = false,
  icon = 'arrow',
  onConfirm
}) => {
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const draggingRef = React.useRef(false);
  const startXRef = React.useRef(0);
  const maxDragRef = React.useRef(0);
  const [offsetX, setOffsetX] = React.useState(0);
  const [isDragging, setIsDragging] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState(false);

  const isLocked = disabled || loading;

  React.useEffect(() => {
    if (!loading && confirmed) {
      const timer = window.setTimeout(() => {
        setConfirmed(false);
        setOffsetX(0);
      }, 650);
      return () => window.clearTimeout(timer);
    }
  }, [loading, confirmed]);

  React.useEffect(() => {
    if (disabled) {
      draggingRef.current = false;
      setIsDragging(false);
      setConfirmed(false);
      setOffsetX(0);
    }
  }, [disabled]);

  const measureMaxDrag = () => {
    const track = trackRef.current;
    if (!track) return 220;
    const knobSize = 44;
    const horizontalPadding = 12;
    return Math.max(40, track.clientWidth - knobSize - horizontalPadding);
  };

  const triggerConfirm = (maxDrag: number) => {
    draggingRef.current = false;
    setIsDragging(false);
    setOffsetX(maxDrag);
    setConfirmed(true);
    onConfirm();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked || confirmed) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const maxDrag = measureMaxDrag();
    maxDragRef.current = maxDrag;
    startXRef.current = e.clientX - offsetX;
    draggingRef.current = true;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture failure on synthetic events
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || isLocked) return;
    const maxDrag = maxDragRef.current || measureMaxDrag();
    const next = Math.max(0, Math.min(maxDrag, e.clientX - startXRef.current));
    setOffsetX(next);
    if (next >= maxDrag * 0.92) {
      triggerConfirm(maxDrag);
    }
  };

  const handlePointerEnd = () => {
    if (!draggingRef.current) return;
    const maxDrag = maxDragRef.current || measureMaxDrag();
    draggingRef.current = false;
    setIsDragging(false);
    if (offsetX >= maxDrag * 0.78) {
      triggerConfirm(maxDrag);
    } else {
      setOffsetX(0);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isLocked || confirmed) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault();
      const maxDrag = measureMaxDrag();
      triggerConfirm(maxDrag);
    }
  };

  const maxDragForRatio = maxDragRef.current || 220;
  const progress = Math.min(1, Math.max(0, offsetX / maxDragForRatio));
  const trailWidth = confirmed || loading ? '100%' : `${Math.round(offsetX + 48)}px`;

  return (
    <div
      ref={trackRef}
      role="button"
      tabIndex={isLocked ? -1 : 0}
      aria-label={loading ? loadingLabel : label}
      aria-disabled={isLocked}
      data-no-scale="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={handleKeyDown}
      className={`relative w-full min-h-[56px] rounded-full p-1.5 flex items-center select-none touch-none overflow-hidden transition-colors focus-visible:outline-2 focus-visible:outline-[#1C73E8] focus-visible:outline-offset-2 ${
        disabled && !loading
          ? 'bg-[#EAF4FF] cursor-not-allowed'
          : 'bg-white shadow-[0_10px_24px_rgba(24,21,18,0.20)] cursor-grab active:cursor-grabbing'
      }`}
    >
      {/* Crimson Progress Trail */}
      {!disabled && (
        <div
          aria-hidden="true"
          className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#4BA3F7] via-[#4BA3F7]/85 to-[#1C73E8]/25 pointer-events-none ${
            isDragging ? '' : 'transition-[width,opacity] duration-300 ease-out'
          }`}
          style={{
            width: trailWidth,
            opacity: offsetX > 4 || confirmed || loading ? 1 : 0.72
          }}
        />
      )}

      {/* Centered Label */}
      <div
        className="relative z-10 w-full pl-14 pr-10 text-center text-[14px] sm:text-[14.5px] font-semibold text-[#0E2440] pointer-events-none truncate transition-opacity duration-200"
        style={{ opacity: confirmed || loading ? 1 : Math.max(0.25, 1 - progress * 0.9) }}
      >
        {loading ? loadingLabel : confirmed ? 'Done!' : label}
      </div>

      {/* Subtle Directional Chevrons on Right */}
      {!disabled && !loading && !confirmed && (
        <div
          aria-hidden="true"
          className="absolute right-4 z-10 flex items-center gap-0.5 text-[#6C86A6] text-xs font-semibold pointer-events-none transition-opacity duration-200"
          style={{ opacity: Math.max(0, 1 - progress * 1.8) }}
        >
          <span>›</span>
          <span className="opacity-70">›</span>
          <span className="opacity-40">›</span>
        </div>
      )}

      {/* Draggable Circular Knob (Starts on Left) */}
      <div
        aria-hidden="true"
        className={`absolute left-1.5 top-1.5 z-20 w-11 h-11 rounded-full bg-[#F4F9FF] text-[#0E2440] shadow-md flex items-center justify-center pointer-events-none ${
          isDragging ? '' : 'transition-transform duration-300 ease-out'
        }`}
        style={{ transform: `translate3d(${offsetX}px, 0, 0)` }}
      >
        {icon === 'download' ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
          >
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        )}
      </div>
    </div>
  );
};

