// Otomatisasi alur kerja FG yang berjalan di browser admin (saat web admin terbuka & Google terhubung):
// 1. Acara Google Calendar sesi foto (undangan ke email FG)
// 2. Tugas "Upload RAW" seharian yang digeser ke hari ini sampai RAW lengkap
// 3. Pencocokan isi subfolder RAW dengan list edit klien (per nama file)
// 4. Ulang penguncian izin folder Drive yang sebelumnya gagal

import type {
  AddOnItem,
  CalendarEventRef,
  ClientBooking,
  FgWorkflowState,
  PhotographerProfile,
  PhotographerProfiles,
  RawUploadState
} from '../types';
import {
  addDaysIso,
  buildFgClientWaLink,
  buildFgPortalUrl,
  formatSessionTimeLabel,
  matchRawFiles,
  normalizeIsoDate,
  parseSessionRange,
  STUDIO_TIME_ZONE,
  todayIsoInStudioZone
} from '../utils/fgMessages';
import { formatDayDateIndoLong } from '../utils/formatters';
import {
  getDriveAccessToken,
  GoogleApiError,
  listDriveFolderFileNames,
  lockClientGallerySubfoldersToViewer,
  resolveClientSubfolderId
} from './googleDriveAuth';
import {
  buildDeterministicEventId,
  deleteCalendarEvent,
  isAuthExpiredError,
  isMissingScopeError,
  patchCalendarEvent,
  upsertCalendarEvent,
  type CalendarEventBody,
  type SendUpdates
} from './googleCalendar';

/** Perbarui acara yang sudah tercatat; bila ternyata hilang, buat ulang dengan ID yang sama. */
async function syncCalendarEvent(
  existing: CalendarEventRef | undefined,
  eventId: string,
  body: CalendarEventBody,
  sendUpdates: SendUpdates
): Promise<void> {
  if (existing) {
    try {
      await patchCalendarEvent(eventId, { ...body, status: 'confirmed' }, sendUpdates);
      return;
    } catch (err) {
      if (!(err instanceof GoogleApiError) || (err.status !== 404 && err.status !== 410)) throw err;
    }
  }
  await upsertCalendarEvent(eventId, body, sendUpdates);
}

/** Pengecekan RAW otomatis paling sering tiap 10 menit per klien (kecuali dipaksa). */
export const RAW_RECHECK_MIN_MS = 10 * 60 * 1000;

const NO_FG_NAMES = new Set(['', 'unassigned', 'other (type manually)']);

export function isFgAssigned(name?: string): boolean {
  return !NO_FG_NAMES.has((name || '').trim().toLowerCase());
}

export function findPhotographerProfile(
  profiles: PhotographerProfiles,
  name?: string
): PhotographerProfile | undefined {
  const key = (name || '').trim();
  if (!key) return undefined;
  if (profiles[key]) return profiles[key];
  const lower = key.toLowerCase();
  const match = Object.keys(profiles).find(k => k.trim().toLowerCase() === lower);
  return match ? profiles[match] : undefined;
}

export function isValidEmail(email?: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim());
}

/** Email FG yang menerima undangan Calendar, atau null bila FG tidak memakai Calendar. */
export function calendarEmailFor(profiles: PhotographerProfiles, fgName?: string): string | null {
  if (!isFgAssigned(fgName)) return null;
  const profile = findPhotographerProfile(profiles, fgName);
  if (!profile?.calendar_enabled || !isValidEmail(profile.email)) return null;
  return profile.email!.trim().toLowerCase();
}

function simpleHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Hash stabil dari daftar kode foto pilihan klien (tidak bergantung urutan/spasi/kapital). */
export function buildPhotoListSig(codes?: string[]): string {
  if (!Array.isArray(codes) || codes.length === 0) return '';
  const normalized = Array.from(
    new Set(codes.map(code => String(code || '').trim().toLowerCase()).filter(Boolean))
  ).sort();
  return simpleHash(normalized.join('|'));
}

/** True bila hasil cek RAW sebelumnya dibuat untuk daftar foto yang berbeda dari daftar saat ini. */
export function isRawStateStaleForList(
  raw: RawUploadState | undefined,
  codes?: string[]
): boolean {
  if (!raw) return false;
  const list = Array.isArray(codes) ? codes : [];
  if (list.length === 0) return false;
  const currentSig = buildPhotoListSig(list);
  if (raw.list_sig) return raw.list_sig !== currentSig;
  return raw.expected !== list.length;
}

/** Tugas RAW aktif: klien sudah setor list edit, masih di tahap Editing, RAW belum lengkap (atau list baru berubah). */
export function isRawTaskActive(c: ClientBooking): boolean {
  if (c.status !== 'editing' && c.status !== 'selection_submitted') return false;
  if (!Array.isArray(c.selected_photo_ids) || c.selected_photo_ids.length === 0) return false;
  if (isRawStateStaleForList(c.fg_workflow?.raw, c.selected_photo_ids)) return true;
  return c.fg_workflow?.raw?.status !== 'complete';
}

function addonNames(c: ClientBooking, addons: AddOnItem[]): string[] {
  return (Array.isArray(c.selected_addons) ? c.selected_addons : []).map(
    id => addons.find(a => a.id === id)?.name || id
  );
}

export interface AutomationContext {
  origin: string;
  addons: AddOnItem[];
  profiles: PhotographerProfiles;
  today: string;
  fgH1Template?: string;
}

function resolveFgPortalPassword(profiles: PhotographerProfiles, fgName?: string): string {
  const profile = findPhotographerProfile(profiles, fgName) as
    | (PhotographerProfile & { password?: string; portal_password?: string; pin?: string })
    | undefined;
  // Password pribadi FG dibuat admin di Settings > Photographer Team. Tidak ada password bawaan.
  return (profile?.portal_password || profile?.password || profile?.pin || '').trim() || '(minta ke admin)';
}

export function buildSessionEventBody(
  c: ClientBooking,
  email: string,
  ctx: AutomationContext
): CalendarEventBody {
  const fgName = c.photographer?.trim() || 'Photographer Team';
  const fgPortalPassword = resolveFgPortalPassword(ctx.profiles, fgName);
  const waLink = buildFgClientWaLink(c, fgName, ctx.fgH1Template);
  const portalUrl = buildFgPortalUrl(ctx.origin, c.id);
  const addonsText = addonNames(c, ctx.addons).join(', ') || '-';
  const notesText = (c.notes?.trim() || '-').replace(/\r?\n/g, '\n');
  const escAttr = (u: string) => u.replace(/"/g, '&quot;');
  const escText = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const portalAnchor = `<a href="${escAttr(portalUrl)}">Buka Portal Tim FG</a>`;
  const waAnchor = waLink
    ? `<a href="${escAttr(waLink)}">Chat WhatsApp ${escText(c.client_name || 'Client')} (H-1)</a>`
    : '(nomor WhatsApp klien belum ada)';
  const driveAnchor = c.drive_folder_url
    ? `<a href="${escAttr(c.drive_folder_url)}">Buka Folder Google Drive Klien</a>`
    : '(folder Drive belum dibuat, hubungi admin)';

  const lines = [
    'ANALOGI PICT · JADWAL SESI FOTO',
    `Nama FG : ${fgName}`,
    `Password Portal FG : ${fgPortalPassword}`,
    `Link Portal FG : ${portalAnchor}`,
    '',
    '💬 Hubungi klien H-1 (sekali klik, pesan sudah terisi):',
    waAnchor,
    '',
    '📁 Folder utama klien (JPG ke subfolder JPG, RAW pilihan ke subfolder RAW):',
    driveAnchor,
    '',
    'DATA KLIEN',
    `Klien : ${c.client_name || '-'}`,
    `WhatsApp : ${c.phone || '-'}`,
    `Instagram : ${c.instagram || '-'}`,
    `Kampus : ${c.campus || '-'}`,
    `Lokasi / spot : ${c.photo_location || '-'}`,
    `Hari, tanggal : ${formatDayDateIndoLong(c.photo_date)}`,
    `Jam : ${formatSessionTimeLabel(c.session_time)}`,
    `Paket : ${c.package_name || '-'} (kuota ${c.edit_quota || 0} edit)`,
    `Add-on : ${addonsText}`,
    `Catatan konsep : ${notesText}`,
    `Order ID : ${c.order_id}`,
    '',
    'Setelah semua JPG terunggah, tekan "JPG Selesai Diunggah" di Portal Tim FG.'
  ];

  const range = parseSessionRange(c.photo_date, c.session_time);
  const date = normalizeIsoDate(c.photo_date) || ctx.today;
  return {
    summary: `📸 ANALOGI PICT: ${c.client_name} · ${c.campus || '-'}`,
    location: [c.photo_location, c.campus].filter(Boolean).join(', '),
    description: lines.join('\n'),
    start: range ? { dateTime: range.start, timeZone: STUDIO_TIME_ZONE } : { date },
    end: range ? { dateTime: range.end, timeZone: STUDIO_TIME_ZONE } : { date: addDaysIso(date, 1) },
    attendees: [{ email }],
    transparency: 'opaque',
    reminders: { useDefault: true },
    guestsCanModify: false,
    guestsCanInviteOthers: false
  };
}

export function buildRawEventBody(
  c: ClientBooking,
  email: string,
  ctx: AutomationContext
): CalendarEventBody {
  const fgName = c.photographer?.trim() || 'Photographer Team';
  const fgPortalPassword = resolveFgPortalPassword(ctx.profiles, fgName);
  const codes = c.selected_photo_ids || [];
  const rawState = c.fg_workflow?.raw;
  const raw = isRawStateStaleForList(rawState, codes) ? undefined : rawState;
  const isRevision = (c.fg_workflow?.selection_revision || 0) > 0;
  const missing = raw && raw.status !== 'waiting' ? raw.missing : codes;
  const expected = raw?.expected || codes.length;
  const remainingText =
    raw && raw.found > 0 ? `kurang ${missing.length} of ${expected}` : `${expected} file`;
  const rawFolderUrl = c.drive_raw_folder_url || c.drive_folder_url;
  const portalUrl = buildFgPortalUrl(ctx.origin, c.id);
  const escAttr = (u: string) => u.replace(/"/g, '&quot;');
  const rawFolderAnchor = rawFolderUrl
    ? `<a href="${escAttr(rawFolderUrl)}">Buka Folder RAW di Google Drive</a>`
    : '(folder belum tersedia, hubungi admin)';
  const portalAnchor = `<a href="${escAttr(portalUrl)}">Buka Portal Tim FG</a>`;
  const lines = [
    isRevision
      ? 'REVISI TUGAS UPLOAD RAW PILIHAN KLIEN · ANALOGI PICT'
      : 'TUGAS UPLOAD RAW PILIHAN KLIEN · ANALOGI PICT',
    '',
    '📁 Upload ke subfolder RAW:',
    rawFolderAnchor,
    '',
    '🔗 Portal Tim FG:',
    portalAnchor,
    `PIN / Password Portal FG : ${fgPortalPassword}`,
    '',
    `Klien : ${c.client_name} (${c.campus || '-'})`,
    `Klien setor list : ${c.selection_submitted_at || '-'}`,
    `Progres : ${raw ? `${raw.found}/${expected} file terdeteksi` : `0/${expected} file`}`,
    '',
    `Kode foto yang ${raw && raw.found > 0 ? 'belum ada' : 'perlu diunggah'}:`,
    missing.join(', ') || '-',
    '',
    'Nama file jangan diubah. Acara ini pindah ke hari ini setiap hari dan hilang otomatis setelah semua RAW terdeteksi.'
  ];
  return {
    summary: `⏳ ${isRevision ? '[REVISI] ' : ''}Upload RAW: ${c.client_name} · ${remainingText}`,
    description: lines.join('\n'),
    start: { date: ctx.today },
    end: { date: addDaysIso(ctx.today, 1) },
    attendees: [{ email }],
    transparency: 'transparent',
    reminders: { useDefault: true },
    guestsCanModify: false,
    guestsCanInviteOthers: false
  };
}
export interface ClientAutomationResult {
  clientId: string;
  workflowPatch?: Partial<FgWorkflowState>;
  /** Hapus field tertentu dari fg_workflow. */
  workflowRemove?: Array<keyof FgWorkflowState>;
  logs: Array<{ action: string; details: string }>;
}

export interface AutomationRunResult {
  results: ClientAutomationResult[];
  /** Token Google kedaluwarsa: admin perlu menghubungkan ulang Google. */
  authExpired: boolean;
  /** Token belum punya izin Calendar. */
  calendarScopeMissing: boolean;
  calendarError?: string;
  ranAt: string;
}

export interface AutomationOptions {
  /** Klien yang RAW-nya dicek sekarang tanpa menunggu jeda 10 menit. */
  forceRawCheckIds?: Set<string>;
  now?: Date;
}

function sessionShouldBeManaged(c: ClientBooking, today: string): boolean {
  const date = normalizeIsoDate(c.photo_date);
  if (!date || date < today) return false;
  return c.status === 'confirmed' || c.status === 'photo_session';
}

async function checkRawForClient(c: ClientBooking, nowIso: string): Promise<RawUploadState> {
  const codes = c.selected_photo_ids || [];
  const listSig = buildPhotoListSig(codes);
  const rawPrev = c.fg_workflow?.raw;
  const prev = isRawStateStaleForList(rawPrev, codes) ? undefined : rawPrev;
  const folderId = await resolveClientSubfolderId(
    { drive_folder_url: c.drive_folder_url, subfolderUrl: c.drive_raw_folder_url },
    ['raw']
  );
  if (!folderId) {
    return {
      status: prev?.status === 'partial' ? 'partial' : 'waiting',
      expected: codes.length,
      found: prev?.found || 0,
      missing: prev?.missing?.length ? prev.missing : codes.slice(0, 100),
      list_sig: listSig,
      checked_at: nowIso,
      fg_reported_at: prev?.fg_reported_at,
      fg_reported_by: prev?.fg_reported_by,
      error: 'The client\'s RAW subfolder was not found in Google Drive.'
    };
  }
  const names = await listDriveFolderFileNames(folderId);
  const match = matchRawFiles(codes, names);
  return {
    status: match.complete ? 'complete' : match.found > 0 ? 'partial' : 'waiting',
    expected: match.expected,
    found: match.found,
    missing: match.missing.slice(0, 100),
    list_sig: listSig,
    checked_at: nowIso,
    completed_at: match.complete ? nowIso : undefined,
    completed_by: match.complete ? 'auto' : undefined,
    fg_reported_at: prev?.fg_reported_at,
    fg_reported_by: prev?.fg_reported_by
  };
}

/**
 * Satu putaran otomatisasi untuk semua klien. Tidak mengubah state secara langsung:
 * hasilnya berupa patch fg_workflow per klien yang diterapkan oleh store.
 */
export async function runFgAutomation(
  clients: ClientBooking[],
  ctx: AutomationContext,
  options: AutomationOptions = {}
): Promise<AutomationRunResult> {
  const now = options.now || new Date();
  const nowIso = now.toISOString();
  const out: AutomationRunResult = {
    results: [],
    authExpired: false,
    calendarScopeMissing: false,
    ranAt: nowIso
  };
  if (!getDriveAccessToken()) return out;

  let calendarBlocked = false;

  const handleCalendarError = (err: unknown, res: ClientAutomationResult) => {
    if (isAuthExpiredError(err)) {
      out.authExpired = true;
      return;
    }
    if (isMissingScopeError(err)) {
      out.calendarScopeMissing = true;
      calendarBlocked = true;
      return;
    }
    const msg = err instanceof Error ? err.message : 'Kesalahan Google Calendar';
    if (err instanceof GoogleApiError && err.status === 403) {
      // Mis. Google Calendar API belum diaktifkan di Google Cloud: hentikan Calendar untuk putaran ini
      calendarBlocked = true;
      out.calendarError = msg;
    }
    res.workflowPatch = { ...(res.workflowPatch || {}), calendar_error: msg.slice(0, 200) };
  };

  for (const c of clients) {
    if (out.authExpired) break;
    const wf = c.fg_workflow || {};
    const res: ClientAutomationResult = { clientId: c.id, logs: [] };
    let rawState = wf.raw;

    // 1. Ulang penguncian folder Drive yang sebelumnya gagal
    if (wf.drive_lock_pending) {
      const lockRes = await lockClientGallerySubfoldersToViewer(c);
      if (lockRes.ok) {
        res.workflowPatch = { ...(res.workflowPatch || {}), drive_lock_pending: false };
        res.logs.push({
          action: 'Drive Folder Permissions Updated',
          details:
            'Retry succeeded: the JPG, Edited Photos, and Announcement subfolders are locked to Viewer; the RAW subfolder stays Editor.'
        });
      }
    }

    // 2. Cek isi folder RAW
    if (isRawTaskActive(c)) {
      const codes = c.selected_photo_ids || [];
      const staleRaw = isRawStateStaleForList(rawState, codes);
      const lastCheck = rawState?.checked_at ? Date.parse(rawState.checked_at) : 0;
      const forced = options.forceRawCheckIds?.has(c.id) || false;
      if (forced || staleRaw || !lastCheck || now.getTime() - lastCheck >= RAW_RECHECK_MIN_MS) {
        try {
          const next = await checkRawForClient(c, nowIso);
          rawState = next;
          res.workflowPatch = { ...(res.workflowPatch || {}), raw: next };
          if (next.status === 'complete') {
            res.logs.push({
              action: 'RAW Lengkap Terdeteksi',
              details: `All ${next.expected} chosen RAW files for ${c.client_name} are in the RAW subfolder (automatic check).`
            });
          }
        } catch (err) {
          if (err instanceof GoogleApiError && err.status === 401) {
            out.authExpired = true;
            break;
          }
          const msg = err instanceof Error ? err.message : 'Failed to read the RAW folder';
          rawState = {
            ...(!staleRaw && rawState
              ? rawState
              : {
                  status: 'waiting' as const,
                  expected: codes.length,
                  found: 0,
                  missing: codes.slice(0, 100),
                  list_sig: buildPhotoListSig(codes)
                }),
            checked_at: nowIso,
            error: msg.slice(0, 200)
          };
          res.workflowPatch = { ...(res.workflowPatch || {}), raw: rawState };
        }
      }
    }

    const effective: ClientBooking = { ...c, fg_workflow: { ...wf, raw: rawState } };

    const multiSessions = Array.isArray(c.sessions) && c.sessions.length > 1 ? c.sessions : null;
    // Fallback untuk klien lama dengan 2 FG gabungan di kolom photographer (mis. "Adil & Ivandra") tanpa array sessions
    const fallbackCombinedFgs =
      !multiSessions && /[&+]/.test(c.photographer || '')
        ? (c.photographer || '')
            .split(/\s*[&+]\s*/)
            .map(n => n.trim())
            .filter(isFgAssigned)
        : [];
    const effectiveMultiSessions =
      multiSessions ||
      (fallbackCombinedFgs.length > 1
        ? fallbackCombinedFgs.map((fgName, idx) => ({
            id: `fg${idx + 1}`,
            session_no: idx + 1,
            package_id: c.package_id,
            package_name: c.package_name,
            package_price: c.package_price,
            edit_quota: c.edit_quota,
            session_time: c.session_time,
            photo_location: c.photo_location,
            photographer: fgName,
            notes: c.notes,
            drive_jpg_subfolder_url: c.drive_jpg_folder_url,
            drive_raw_subfolder_url: c.drive_raw_folder_url
          }))
        : null);

    if (!calendarBlocked) {
      // 3. Acara sesi foto (per sesi bila multi-sesi, agar undangan hanya masuk ke masing-masing FG)
      try {
        if (effectiveMultiSessions) {
          const prevMap = { ...(wf.gcal_sessions || {}) };
          const nextMap: Record<string, CalendarEventRef> = { ...prevMap };
          let changed = false;

          if (sessionShouldBeManaged(c, ctx.today)) {
            for (const s of effectiveMultiSessions) {
              const email = calendarEmailFor(ctx.profiles, s.photographer);
              const existingRef = prevMap[s.id];
              if (email) {
                const sessionClient: ClientBooking = {
                  ...effective,
                  photographer: s.photographer,
                  session_time: s.session_time || c.session_time,
                  package_name: multiSessions
                    ? `${s.package_name} (Sesi ${s.session_no}/${effectiveMultiSessions.length})`
                    : s.package_name,
                  edit_quota: s.edit_quota || c.edit_quota,
                  photo_location: s.photo_location || c.photo_location,
                  notes: s.notes || c.notes,
                  drive_folder_url: s.drive_jpg_subfolder_url || c.drive_jpg_folder_url || c.drive_folder_url
                };
                const baseBody = buildSessionEventBody(sessionClient, email, ctx);
                const body: CalendarEventBody = {
                  ...baseBody,
                  summary: multiSessions
                    ? `📸 ANALOGI PICT (Sesi ${s.session_no}/${effectiveMultiSessions.length}): ${c.client_name} · ${c.campus || '-'}`
                    : `📸 ANALOGI PICT: ${c.client_name} · ${c.campus || '-'}`
                };
                const sig = `v3:${simpleHash(JSON.stringify(body))}`;
                const emailChanged = Boolean(existingRef && existingRef.email !== email);
                const isLegacyInvite = Boolean(existingRef && !existingRef.sig.startsWith('v3:'));
                if (!existingRef || emailChanged || (!isLegacyInvite && existingRef.sig !== sig)) {
                  // Sertakan hash email pada eventId agar saat ganti FG, Google Calendar selalu membuat undangan baru yang pasti terkirim
                  const eventId =
                    existingRef && !emailChanged
                      ? existingRef.event_id
                      : buildDeterministicEventId('aps', `${c.id}-${s.id}-${simpleHash(email)}`);
                  if (emailChanged && existingRef) {
                    await deleteCalendarEvent(existingRef.event_id, 'all').catch(() => {});
                  }
                  await syncCalendarEvent(
                    existingRef && !emailChanged ? existingRef : undefined,
                    eventId,
                    body,
                    'all'
                  );
                  nextMap[s.id] = { event_id: eventId, email, sig, synced_at: nowIso };
                  changed = true;
                  res.logs.push({
                    action: existingRef && !emailChanged ? 'Calendar Event Updated' : 'Calendar Invite Sent',
                    details: `Session event ${s.session_no} (${s.session_time}) ${c.client_name} ${
                      existingRef && !emailChanged ? 'updated' : 'sent'
                    } to ${s.photographer} (${email}).`
                  });
                }
              } else if (existingRef) {
                await deleteCalendarEvent(existingRef.event_id, 'all');
                delete nextMap[s.id];
                changed = true;
                res.logs.push({
                  action: 'Calendar Event Deleted',
                  details: `Session invite ${s.session_no} ${c.client_name} to ${existingRef.email} dibatalkan.`
                });
              }
            }
          } else if (c.status === 'cancelled') {
            for (const [sid, ref] of Object.entries(prevMap)) {
              await deleteCalendarEvent(ref.event_id, 'all');
              delete nextMap[sid];
              changed = true;
            }
          }

          // Bersihkan event legacy single-session bila sebelumnya klien 1 sesi lalu diubah jadi multi-sesi
          if (wf.gcal_session) {
            await deleteCalendarEvent(wf.gcal_session.event_id, 'all').catch(() => {});
            res.workflowRemove = [...(res.workflowRemove || []), 'gcal_session'];
          }

          if (changed) {
            res.workflowPatch = {
              ...(res.workflowPatch || {}),
              gcal_sessions: nextMap,
              calendar_error: undefined
            };
          }
        } else if (sessionShouldBeManaged(c, ctx.today)) {
          const email = calendarEmailFor(ctx.profiles, c.photographer);
          if (email) {
            const body = buildSessionEventBody(effective, email, ctx);
            const sig = `v3:${simpleHash(JSON.stringify(body))}`;
            const emailChanged = Boolean(wf.gcal_session && wf.gcal_session.email !== email);
            const isLegacyInvite = Boolean(wf.gcal_session && !wf.gcal_session.sig.startsWith('v3:'));
            if (!wf.gcal_session || emailChanged || (!isLegacyInvite && wf.gcal_session.sig !== sig)) {
              const eventId =
                wf.gcal_session && !emailChanged
                  ? wf.gcal_session.event_id
                  : buildDeterministicEventId('aps', `${c.id}-${simpleHash(email)}`);
              if (emailChanged && wf.gcal_session) {
                await deleteCalendarEvent(wf.gcal_session.event_id, 'all').catch(() => {});
              }
              await syncCalendarEvent(
                wf.gcal_session && !emailChanged ? wf.gcal_session : undefined,
                eventId,
                body,
                'all'
              );
              const ref: CalendarEventRef = { event_id: eventId, email, sig, synced_at: nowIso };
              res.workflowPatch = { ...(res.workflowPatch || {}), gcal_session: ref, calendar_error: undefined };
              res.logs.push({
                action: wf.gcal_session && !emailChanged ? 'Calendar Event Updated' : 'Calendar Invite Sent',
                details: `Photo session event ${c.client_name} ${
                  wf.gcal_session && !emailChanged ? 'updated' : 'sent'
                } to ${c.photographer} (${email}).`
              });
            }
          } else if (wf.gcal_session) {
            await deleteCalendarEvent(wf.gcal_session.event_id, 'all');
            res.workflowRemove = [...(res.workflowRemove || []), 'gcal_session'];
            res.logs.push({
              action: 'Calendar Event Deleted',
              details: `Photo session invite ${c.client_name} to ${wf.gcal_session.email} cancelled (photographer changed or not using Calendar).`
            });
          }
        } else if (c.status === 'cancelled' && wf.gcal_session) {
          await deleteCalendarEvent(wf.gcal_session.event_id, 'all');
          res.workflowRemove = [...(res.workflowRemove || []), 'gcal_session'];
        }
      } catch (err) {
        handleCalendarError(err, res);
        if (out.authExpired) break;
      }
    }

    if (!calendarBlocked) {
      // 4. Tugas RAW seharian (per sesi bila multi-sesi, hanya berisi kode foto milik masing-masing FG)
      try {
        const rev = wf.selection_revision || 0;
        if (multiSessions) {
          const active = isRawTaskActive(effective);
          const prevRawMap = { ...(wf.gcal_raw_sessions || {}) };
          const nextRawMap: Record<string, CalendarEventRef> = { ...prevRawMap };
          let rawCalChanged = false;
          const photoSessionMap = wf.selected_photo_sessions || {};
          const allSelectedCodes = c.selected_photo_ids || [];

          for (const s of multiSessions) {
            const existingRef = prevRawMap[s.id];
            // Ambil kode foto milik sesi ini (bila belum ada mapping sesi, kirim semua kode sebagai fallback)
            const hasSessionMap = Object.keys(photoSessionMap).length > 0;
            const sessionCodes = hasSessionMap
              ? allSelectedCodes.filter(code => photoSessionMap[code] === s.session_no)
              : allSelectedCodes;
            const email = active && sessionCodes.length > 0 ? calendarEmailFor(ctx.profiles, s.photographer) : null;

            if (active && email && sessionCodes.length > 0) {
              const sessionListSig = buildPhotoListSig(sessionCodes);
              const sessionClient: ClientBooking = {
                ...effective,
                photographer: s.photographer,
                selected_photo_ids: sessionCodes,
                drive_raw_folder_url: s.drive_raw_subfolder_url || c.drive_raw_folder_url || c.drive_folder_url,
                fg_workflow: {
                  ...wf,
                  raw: wf.raw_sessions?.[s.id]
                }
              };
              const baseBody = buildRawEventBody(sessionClient, email, ctx);
              const body: CalendarEventBody = {
                ...baseBody,
                summary: `⏳ ${rev > 0 ? '[REVISI] ' : ''}Upload RAW ${s.session_no}: ${c.client_name} · ${sessionCodes.length} file`
              };
              const sig = simpleHash(JSON.stringify(body));
              const emailChanged = Boolean(existingRef && existingRef.email !== email);
              const listChanged = Boolean(
                existingRef && existingRef.list_sig && existingRef.list_sig !== sessionListSig
              );
              const needsFreshEvent = !existingRef || emailChanged || listChanged;
              if (needsFreshEvent || existingRef.sig !== sig) {
                const eventId = needsFreshEvent
                  ? buildDeterministicEventId(
                      'apr',
                      `${c.id}-${s.id}-${simpleHash(`${email}|${sessionListSig}|r${rev}`)}`
                    )
                  : existingRef.event_id;
                if (existingRef && needsFreshEvent && existingRef.event_id !== eventId) {
                  await deleteCalendarEvent(existingRef.event_id, 'none').catch(() => {});
                }
                await syncCalendarEvent(
                  needsFreshEvent ? undefined : existingRef,
                  eventId,
                  body,
                  needsFreshEvent ? 'all' : 'none'
                );
                nextRawMap[s.id] = {
                  event_id: eventId,
                  email,
                  sig,
                  list_sig: sessionListSig,
                  date: ctx.today,
                  synced_at: nowIso
                };
                rawCalChanged = true;
                if (needsFreshEvent) {
                  const isRevision = rev > 0 || listChanged;
                  res.logs.push({
                    action: isRevision ? 'Revised RAW Task Sent to Calendar' : 'RAW Task Sent to Calendar',
                    details: `${isRevision ? 'Revisi tugas' : 'Tugas'} upload RAW ${s.session_no} ${c.client_name} (${sessionCodes.length} files) sent to ${s.photographer} (${email}).`
                  });
                }
              }
            } else if (existingRef) {
              await deleteCalendarEvent(existingRef.event_id, 'none');
              delete nextRawMap[s.id];
              rawCalChanged = true;
            }
          }

          if (rawCalChanged) {
            res.workflowPatch = {
              ...(res.workflowPatch || {}),
              gcal_raw_sessions: nextRawMap,
              calendar_error: undefined
            };
          }
        } else {
          const active = isRawTaskActive(effective);
          const email = active ? calendarEmailFor(ctx.profiles, c.photographer) : null;
            if (active && email) {
            const listSig = buildPhotoListSig(effective.selected_photo_ids);
            const body = buildRawEventBody(effective, email, ctx);
            const sig = simpleHash(JSON.stringify(body));
            const existingRaw = wf.gcal_raw;
            const emailChanged = Boolean(existingRaw && existingRaw.email !== email);
            const listChanged = Boolean(
              existingRaw && existingRaw.list_sig && existingRaw.list_sig !== listSig
            );
            const needsFreshEvent = !existingRaw || emailChanged || listChanged;
            if (needsFreshEvent || existingRaw.sig !== sig) {
              // ID menyertakan hash email + daftar foto + revisi agar revisi list membuat acara baru yang pasti muncul di kalender FG
              const eventId = needsFreshEvent || !existingRaw
                ? buildDeterministicEventId('apr', `${c.id}-${simpleHash(`${email}|${listSig}|r${rev}`)}`)
                : existingRaw.event_id;
              if (existingRaw && needsFreshEvent && existingRaw.event_id !== eventId) {
                await deleteCalendarEvent(existingRaw.event_id, 'none').catch(() => {});
              }
              // Undangan dikirim saat acara baru/revisi/ganti FG; pergeseran harian tanpa email agar tidak mengganggu
              await syncCalendarEvent(
                needsFreshEvent ? undefined : existingRaw,
                eventId,
                body,
                needsFreshEvent ? 'all' : 'none'
              );
              const ref: CalendarEventRef = {
                event_id: eventId,
                email,
                sig,
                list_sig: listSig,
                date: ctx.today,
                synced_at: nowIso
              };
              res.workflowPatch = { ...(res.workflowPatch || {}), gcal_raw: ref, calendar_error: undefined };
              if (needsFreshEvent) {
                const isRevision = rev > 0 || listChanged;
                res.logs.push({
                  action: isRevision ? 'Revised RAW Task Sent to Calendar' : 'RAW Task Sent to Calendar',
                  details: `${isRevision ? 'Revisi tugas' : 'Tugas'} upload RAW ${c.client_name} (${c.selected_photo_ids?.length || 0} files) sent to ${c.photographer} (${email}).`
                });
              }
            }
          } else if (wf.gcal_raw) {
            await deleteCalendarEvent(wf.gcal_raw.event_id, 'none');
            res.workflowRemove = [...(res.workflowRemove || []), 'gcal_raw'];
          }
        }
      } catch (err) {
        handleCalendarError(err, res);
        if (out.authExpired) break;
      }
    }

    if (res.workflowPatch || res.workflowRemove || res.logs.length > 0) {
      out.results.push(res);
    }
  }

  return out;
}

/** Hapus acara Calendar milik klien yang dihapus dari database. */
export async function deleteClientCalendarEvents(c: ClientBooking): Promise<boolean> {
  const sessionIds = Object.values(c.fg_workflow?.gcal_sessions || {}).map(r => r.event_id);
  const rawSessionIds = Object.values(c.fg_workflow?.gcal_raw_sessions || {}).map(r => r.event_id);
  const ids = [
    c.fg_workflow?.gcal_session?.event_id,
    c.fg_workflow?.gcal_raw?.event_id,
    ...sessionIds,
    ...rawSessionIds
  ].filter((id): id is string => Boolean(id));
  if (ids.length === 0) return true;
  try {
    for (const id of ids) await deleteCalendarEvent(id, 'all');
    return true;
  } catch {
    return false;
  }
}

export function mergeWorkflow(
  current: FgWorkflowState | undefined,
  patch?: Partial<FgWorkflowState>,
  remove?: Array<keyof FgWorkflowState>
): FgWorkflowState {
  const next: FgWorkflowState = { ...(current || {}), ...(patch || {}) };
  (remove || []).forEach(key => {
    delete next[key];
  });
  (Object.keys(next) as Array<keyof FgWorkflowState>).forEach(key => {
    if (next[key] === undefined) delete next[key];
  });
  return next;
}

export function todayForAutomation(now?: Date): string {
  return todayIsoInStudioZone(now);
}
