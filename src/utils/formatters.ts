import { BRAND } from '../config/brand';
import { BookingStatus, PaymentStatus } from '../types';

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount).replace(/\s+/g, ' ');
}

function parseCalendarDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const d = new Date(year, month - 1, day);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

export function formatDateIndo(dateStr?: string): string {
  if (!dateStr) return '-';
  try {
    const d = parseCalendarDate(dateStr);
    if (!d) return dateStr;
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(d);
  } catch {
    return dateStr;
  }
}

export function formatDateIndoLong(dateStr?: string): string {
  if (!dateStr) return '-';
  try {
    const d = parseCalendarDate(dateStr);
    if (!d) return dateStr;
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(d);
  } catch {
    return dateStr;
  }
}

export function formatDayDateIndoLong(dateStr?: string): string {
  if (!dateStr) return '-';
  try {
    const d = parseCalendarDate(dateStr);
    if (!d) return dateStr;
    const dayName = new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(d);
    const fullDate = new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(d);
    return `${dayName}, ${fullDate}`;
  } catch {
    return dateStr;
  }
}

export function generateBookingId(sequence: number, bookingDate: string): string {
  // Format: AP###-ddmmyy (e.g. AP001-120127)
  const padSeq = String(sequence).padStart(3, '0');
  const d = new Date(bookingDate);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const yearTwoDigits = String(d.getFullYear()).slice(-2);
  return `${BRAND.orderPrefix}${padSeq}-${day}${month}${yearTwoDigits}`;
}

/**
 * PIN portal klien: 5 digit ACAK (00000–99999), dibuat dengan crypto.getRandomValues.
 * Tidak lagi diturunkan dari tanggal booking supaya tidak bisa ditebak.
 */
export function generateRandomPin(length = 5): string {
  const digits: string[] = [];
  const buf = new Uint32Array(length);
  const c: Crypto | undefined = (globalThis as any).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(buf);
  } else {
    for (let i = 0; i < length; i++) buf[i] = Math.floor(Math.random() * 0xffffffff);
  }
  for (let i = 0; i < length; i++) digits.push(String(buf[i] % 10));
  return digits.join('');
}

/** @deprecated dipertahankan agar import lama tidak rusak; sekarang menghasilkan PIN acak. */
export function generatePinFromDate(_bookingDate?: string): string {
  return generateRandomPin(5);
}

export function getStatusDetails(status: BookingStatus): {
  label: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
} {
  switch (status) {
    case 'confirmed':
      return {
        label: '01 Booking Confirmed',
        badgeBg: 'bg-sky-50',
        badgeText: 'text-sky-600',
        badgeBorder: 'border-sky-200'
      };
    case 'photo_session':
      return {
        label: '02 Photo Session',
        badgeBg: 'bg-blue-50',
        badgeText: 'text-blue-600',
        badgeBorder: 'border-blue-200'
      };
    case 'file_uploaded':
      return {
        label: '03 Photo Gallery',
        badgeBg: 'bg-indigo-50',
        badgeText: 'text-indigo-600',
        badgeBorder: 'border-indigo-200'
      };
    case 'selection_pending':
      return {
        label: '04 Photo Selection',
        badgeBg: 'bg-amber-50',
        badgeText: 'text-amber-600',
        badgeBorder: 'border-amber-200'
      };
    case 'selection_submitted':
      return {
        label: '04 Photo Selection',
        badgeBg: 'bg-purple-50',
        badgeText: 'text-purple-600',
        badgeBorder: 'border-purple-200'
      };
    case 'editing':
      return {
        label: '05 Editing',
        badgeBg: 'bg-amber-50',
        badgeText: 'text-amber-600',
        badgeBorder: 'border-amber-200'
      };
    case 'final_access':
      return {
        label: '06 Final Access',
        badgeBg: 'bg-yellow-50',
        badgeText: 'text-[#A8335A]',
        badgeBorder: 'border-[#D9577F]/60'
      };
    case 'completed':
      return {
        label: '07 Completed',
        badgeBg: 'bg-emerald-50',
        badgeText: 'text-emerald-600',
        badgeBorder: 'border-emerald-200'
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        badgeBg: 'bg-rose-50',
        badgeText: 'text-rose-600',
        badgeBorder: 'border-rose-200'
      };
    default:
      return {
        label: status,
        badgeBg: 'bg-[#FCEEF3]',
        badgeText: 'text-[#6F5A66]',
        badgeBorder: 'border-[#F1DDE5]'
      };
  }
}

export function getAuditStatusLabel(status?: string): string {
  switch (status) {
    case 'booking_request':
      return 'Booking Request';
    case 'confirmed':
      return 'Booking Confirmed';
    case 'photo_session':
      return 'Photo Session';
    case 'file_uploaded':
      return 'Photo Gallery';
    case 'selection_pending':
      return 'Photo Selection';
    case 'selection_submitted':
      return 'Selection Submitted';
    case 'editing':
      return 'Editing Process';
    case 'final_access':
      return 'Final Access';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status || '-';
  }
}

export function getPaymentBadge(status: PaymentStatus): {
  label: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
} {
  if (status === 'PAID') {
    return {
      label: 'PAID',
      badgeBg: 'bg-emerald-50',
      badgeText: 'text-emerald-600',
      badgeBorder: 'border-emerald-200'
    };
  }
  return {
    label: 'DP (Pending)',
    badgeBg: 'bg-amber-50',
    badgeText: 'text-amber-600',
    badgeBorder: 'border-amber-200'
  };
}

export function buildWhatsAppLink(phone: string, text: string): string {
  // Normalize phone number e.g. 08123... -> 628123...
  let cleanPhone = phone.replace(/[^0-9]/g, '');
  if (cleanPhone.startsWith('0')) {
    cleanPhone = '62' + cleanPhone.slice(1);
  } else if (!cleanPhone.startsWith('62')) {
    cleanPhone = '62' + cleanPhone;
  }
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

export function renderMessageTemplate(
  template: string,
  variables: Record<string, string>
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    return key in variables ? variables[key] : match;
  });
}

export function formatDayMonthIndo(dateStr?: string): string {
  if (!dateStr) return '-';
  try {
    const d = parseCalendarDate(dateStr);
    if (!d) return dateStr;
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short'
    }).format(d);
  } catch {
    return dateStr;
  }
}

export function extractLastThreeDigits(code: string): string {
  const digits = code.replace(/\D/g, '');
  if (!digits) return code.trim();
  return digits.length >= 3 ? digits.slice(-3) : digits.padStart(3, '0');
}

export function sortPhotoCodesAscending(codes: string[]): string[] {
  return [...codes].sort((a, b) => {
    const numA = parseInt(extractLastThreeDigits(a), 10);
    const numB = parseInt(extractLastThreeDigits(b), 10);
    if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
      return numA - numB;
    }
    return a.localeCompare(b);
  });
}
