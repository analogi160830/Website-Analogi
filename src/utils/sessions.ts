import { AddOnItem, ClientBooking, ClientSessionItem, PackagePlan, Region } from '../types';

/**
 * Extra Time tetap dikelola (nama & harga) di Settings > Add-on, tetapi diperlakukan sebagai
 * sesi tersendiri agar jam dan FG-nya bisa berbeda dari sesi utama.
 */
export const isExtraTime = (name: string) => /extra\s*time/i.test(name || '');

/**
 * Ensure Extra Time packages for Malang & Surabaya live in the main packages list
 * and are no longer duplicated inside add-ons.
 */
export function promoteExtraTimeToPackages(
  packages: PackagePlan[],
  addons: AddOnItem[]
): { packages: PackagePlan[]; addons: AddOnItem[] } {
  const nextPackages = [...packages];
  const mlgAddon = addons.find(a => isExtraTime(a.name) && /malang/i.test(a.name));
  const sbyAddon = addons.find(a => isExtraTime(a.name) && /surabaya/i.test(a.name));

  const hasMlgExtra = nextPackages.some(p => p.region === 'malang' && isExtraTime(p.name));
  if (!hasMlgExtra) {
    nextPackages.push({
      id: 'mlg-extratime',
      region: 'malang',
      year: nextPackages.find(p => p.region === 'malang')?.year || new Date().getFullYear(),
      name: mlgAddon?.name || 'Extra Time 30 Minutes Malang',
      price: mlgAddon?.price ?? 150000,
      edit_quota: mlgAddon?.edit_quota_addition ?? 0,
      description:
        mlgAddon?.description ||
        '30-minute photo session extension (subject to photographer availability).',
      is_active: true
    });
  }

  const hasSbyExtra = nextPackages.some(p => p.region === 'surabaya' && isExtraTime(p.name));
  if (!hasSbyExtra) {
    nextPackages.push({
      id: 'sby-extratime',
      region: 'surabaya',
      year: nextPackages.find(p => p.region === 'surabaya')?.year || new Date().getFullYear(),
      name: sbyAddon?.name || 'Extra Time 30 Minutes Surabaya',
      price: sbyAddon?.price ?? 175000,
      edit_quota: sbyAddon?.edit_quota_addition ?? 0,
      description:
        sbyAddon?.description ||
        '30-minute photo session extension (subject to photographer availability).',
      is_active: true
    });
  }

  const nextAddons = addons.filter(a => !isExtraTime(a.name));
  return { packages: nextPackages, addons: nextAddons };
}

export interface SessionOption {
  id: string;
  name: string;
  price: number;
  quota: number;
}

export function getSessionOptions(
  packages: PackagePlan[],
  addons: AddOnItem[],
  region: Region
): SessionOption[] {
  const otherRegion = region === 'malang' ? /surabaya/i : /malang/i;
  const fromPackages = packages
    .filter(p => p.region === region)
    .map(p => ({ id: p.id, name: p.name, price: p.price, quota: p.edit_quota }));
  const hasExtraInPackages = fromPackages.some(o => isExtraTime(o.name));
  const fromAddons = hasExtraInPackages
    ? []
    : addons
        .filter(a => isExtraTime(a.name) && !otherRegion.test(a.name))
        .map(a => ({ id: a.id, name: a.name, price: a.price, quota: a.edit_quota_addition || 0 }));
  return [...fromPackages, ...fromAddons];
}

/** Combine primary session time with legacy Extra Time add-ons if stored outside `sessions`. */
export function getEffectiveSessionTime(client: ClientBooking): string {
  const baseTime = (client.session_time || '').trim();
  const multi = Array.isArray(client.sessions) && client.sessions.length > 1 ? client.sessions : null;
  const hasExtraSession = multi ? multi.some(s => isExtraTime(s.package_name)) : false;
  const legacyExtras = (client.selected_addons || []).filter(isExtraTime);
  if (hasExtraSession || legacyExtras.length === 0) return baseTime;

  const parts = baseTime ? [baseTime] : [];
  let prev = baseTime || '09:00 - 10:00';
  for (const name of legacyExtras) {
    const nextSlot = timeAfter(prev, extraMinutes(name));
    parts.push(nextSlot);
    prev = nextSlot;
  }
  return parts.join(' & ');
}

/** Selalu mengembalikan minimal 1 sesi, termasuk untuk klien tanpa data multi-sesi. */
export function getSessions(client: ClientBooking): ClientSessionItem[] {
  if (Array.isArray(client.sessions) && client.sessions.length > 1) return client.sessions;
  return [
    {
      id: 's1',
      session_no: 1,
      package_id: client.package_id,
      package_name: client.package_name,
      package_price: client.package_price || 0,
      edit_quota: client.edit_quota,
      session_time: client.session_time,
      photo_location: client.photo_location || '',
      photographer: client.photographer || '',
      notes: client.notes || '',
      file_uploaded: client.file_uploaded,
      drive_jpg_subfolder_url: client.sessions?.[0]?.drive_jpg_subfolder_url,
      drive_raw_subfolder_url: client.sessions?.[0]?.drive_raw_subfolder_url
    }
  ];
}

const addonPrice = (names: string[], catalog: AddOnItem[]) =>
  names.reduce((sum, n) => sum + (catalog.find(a => a.name === n)?.price ?? 0), 0);

const sumSessions = (sessions: ClientSessionItem[]) =>
  sessions.reduce((sum, s) => sum + (s.package_price || 0), 0);

/** Total tagihan dihitung dari selisih, sehingga penyesuaian lama pada tagihan tidak hilang. */
export function computeTotal(
  client: ClientBooking,
  sessions: ClientSessionItem[],
  selectedAddons: string[],
  catalog: AddOnItem[]
): number {
  const before = client.total_price || client.package_price || 0;
  const delta =
    sumSessions(sessions) -
    sumSessions(getSessions(client)) +
    addonPrice(selectedAddons, catalog) -
    addonPrice(client.selected_addons || [], catalog);
  return Math.max(0, before + delta);
}

export function newSessionFrom(
  option: SessionOption,
  existing: ClientSessionItem[],
  minutes: number,
  location: string
): ClientSessionItem {
  const nextId = Math.max(0, ...existing.map(s => Number(s.id.replace(/\D/g, '')) || 0)) + 1;
  return {
    id: `s${nextId}`,
    session_no: existing.length + 1,
    package_id: option.id,
    package_name: option.name,
    package_price: option.price,
    edit_quota: option.quota,
    session_time: timeAfter(existing[existing.length - 1]?.session_time, minutes),
    photo_location: location,
    photographer: 'Unassigned',
    notes: '',
    file_uploaded: false
  };
}

export const extraMinutes = (name: string) =>
  Number(/(\d+)\s*(minutes?|mins?|menit|mnt)/i.exec(name)?.[1]) || 30;

/** "05:30 - 06:00" menjadi "06:00 - 06:30". */
export function timeAfter(previous: string | undefined, minutes: number): string {
  const times = String(previous || '').match(/\d{1,2}[:.]\d{2}/g);
  const last = times ? times[times.length - 1] : '09:00';
  const [h, m] = last.split(/[:.]/).map(Number);
  const fmt = (t: number) =>
    `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  const start = h * 60 + m;
  return `${fmt(start)} - ${fmt(start + minutes)}`;
}

/** Kolom klien yang harus ikut berubah setiap kali susunan sesi / add-on berubah. */
export function buildSessionPatch(
  client: ClientBooking,
  sessions: ClientSessionItem[],
  selectedAddons: string[],
  catalog: AddOnItem[]
): Partial<ClientBooking> {
  const list = sessions.map((s, i) => ({ ...s, session_no: i + 1 }));
  const multi = list.length > 1;
  const fgs = Array.from(
    new Set(
      list
        .map(s => (s.photographer || '').trim())
        .filter(fg => fg && fg !== 'Unassigned')
    )
  );
  const total = computeTotal(client, list, selectedAddons, catalog);

  return {
    sessions: multi ? list : undefined,
    // Salinan sesi di fg_workflow harus ikut dikosongkan, jika tidak sesi lama muncul lagi saat dimuat ulang.
    ...(!multi && client.fg_workflow?._sessions
      ? { fg_workflow: { ...client.fg_workflow, _sessions: undefined } }
      : {}),
    photographer: fgs.length ? fgs.join(' & ') : multi ? 'Unassigned' : '',
    session_time: list.map(s => s.session_time).filter(Boolean).join(' & '),
    package_id: list[0].package_id,
    package_name: list.map(s => s.package_name).join(' + '),
    package_price: sumSessions(list),
    selected_addons: selectedAddons,
    total_price: total,
    payment_status: total > 0 && client.paid_amount >= total ? 'PAID' : 'DP'
  };
}

/** Pindahkan Extra Time yang dipilih di formulir booking menjadi sesi tersendiri. */
export function splitExtraTime(
  sessions: ClientSessionItem[],
  catalog: AddOnItem[]
): ClientSessionItem[] {
  const result: ClientSessionItem[] = [];
  let nextId = sessions.length;
  for (const session of sessions) {
    const chosen = session.selected_addons || [];
    const extras = chosen.filter(isExtraTime);
    const quotaOf = (name: string) => catalog.find(a => a.name === name)?.edit_quota_addition || 0;
    result.push({
      ...session,
      selected_addons: chosen.filter(n => !isExtraTime(n)),
      edit_quota: session.edit_quota - extras.reduce((sum, n) => sum + quotaOf(n), 0)
    });
    let previous = session.session_time;
    for (const name of extras) {
      const item = catalog.find(a => a.name === name);
      previous = timeAfter(previous, extraMinutes(name));
      nextId += 1;
      result.push({
        id: `s${nextId}`,
        session_no: 0,
        package_id: item?.id || name,
        package_name: name,
        package_price: item?.price ?? 0,
        edit_quota: quotaOf(name),
        selected_addons: [],
        session_time: previous,
        photo_location: session.photo_location,
        photographer: 'Unassigned',
        notes: '',
        file_uploaded: false
      });
    }
  }
  return result.map((s, i) => ({ ...s, session_no: i + 1 }));
}

export interface InvoiceLine {
  title: string;
  detail: string;
  amount: number;
}

/** Satu sumber baris invoice untuk PDF dan pratinjau di layar. */
export function buildInvoiceLines(client: ClientBooking, catalog: AddOnItem[]): InvoiceLine[] {
  const total = client.total_price || client.package_price || 0;
  const lines: InvoiceLine[] = getSessions(client).map(s => ({
    title: s.package_name,
    detail: s.session_time ? `${s.session_time} WIB` : '',
    amount: s.package_price || 0
  }));

  const counts = new Map<string, number>();
  (client.selected_addons || []).forEach(n => counts.set(n, (counts.get(n) || 0) + 1));
  counts.forEach((qty, name) => {
    lines.push({
      title: qty > 1 ? `${name} (x${qty})` : name,
      detail: '',
      amount: (catalog.find(a => a.name === name)?.price ?? 0) * qty
    });
  });

  // Klien lama tanpa harga paket: seluruh sisa dianggap harga paket.
  const sum = () => lines.reduce((s, l) => s + l.amount, 0);
  if (lines[0].amount === 0 && total > sum()) lines[0].amount = total - sum();
  const diff = total - sum();
  if (diff !== 0) lines.push({ title: 'Penyesuaian', detail: '', amount: diff });
  return lines;
}
