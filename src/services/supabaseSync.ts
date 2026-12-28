import type { User, RealtimeChannel } from '@supabase/supabase-js';
import { isTransactionOfClient } from '../utils/transactions';
import { ADMIN_EMAIL, sha256Hex, supabase } from '../lib/supabase';
import {
  GOOGLE_OAUTH_SCOPES,
  getDriveAccessToken,
  listDriveFolderImages,
  resolveClientSubfolderId
} from './googleDriveAuth';
import type {
  ActivityLogItem,
  AddOnItem,
  BookingRequest,
  ClientBooking,
  DriveConfigSettings,
  MessageTemplates,
  PackagePlan,
  PhotographerProfiles,
  RawUploadState,
  SystemNotification,
  Transaction
} from '../types';

export interface MirroredGalleryFile {
  id: string;
  name: string;
  folder?: 'jpg' | 'edited';
  sessionNo?: number;
  sessionLabel?: string;
}

export interface BestariSnapshotPayload {
  clients: ClientBooking[];
  requests: BookingRequest[];
  transactions: Transaction[];
  packages: PackagePlan[];
  addons: AddOnItem[];
  logs: ActivityLogItem[];
  notifications: SystemNotification[];
  selectedYear: number;
  photographers: string[];
  photographerProfiles: PhotographerProfiles;
  messageTemplates: MessageTemplates;
  driveConfig: DriveConfigSettings;
}

export interface PortalSubmissionDoc {
  id: string;
  card_hash: string;
  client_id: string;
  action:
    | 'start_selection'
    | 'submit_selection'
    | 'complete_final'
    | 'submit_feedback'
    | 'submit_fg_rating'
    | 'skip_feedback'
    | 'request_edit'
    | 'submit_payment_proof';
  selected_ids?: string[];
  rating?: number;
  comment?: string;
  created_at: string;
}

export interface FgFieldUpdateDoc {
  id: string;
  board_hash: string;
  client_id: string;
  action: FgFieldAction;
  fg_name: string;
  created_at: string;
}

export type FgFieldAction = 'mark_photo_session' | 'mark_jpg_uploaded' | 'mark_raw_uploaded';

/** Detail lengkap klien untuk Portal Tim FG (kolom jsonb fg_detail di tabel fg_sessions). */
export interface FgSessionDetail {
  phone?: string;
  instagram?: string;
  addons?: string[];
  drive_raw_folder_url?: string;
  selection_submitted_at?: string;
  selected_photos_count?: number;
  raw?: RawUploadState;
}

export interface PortalCardDoc {
  card_hash?: string;
  client_id: string;
  order_id: string;
  client_id_display: string;
  booking_year: number;
  client_name: string;
  campus: string;
  region_id: 'malang' | 'surabaya';
  photo_location: string;
  photo_date: string;
  session_time: string;
  package_name: string;
  package_price: number;
  total_price: number;
  selected_addons: string[];
  payment_status: ClientBooking['payment_status'];
  paid_amount: number;
  status: ClientBooking['status'];
  edit_quota: number;
  selected_photo_ids: string[];
  selection_deadline?: string;
  editing_deadline?: string;
  final_access_expires_at?: string;
  drive_folder_url?: string;
  drive_jpg_folder_url?: string;
  drive_edited_folder_url?: string;
  gallery_files?: MirroredGalleryFile[];
  feedback_rating?: number;
  feedback_comment?: string;
  feedback_skipped?: boolean;
  invoice_number?: string;
  invoice_issued_at?: string;
  updated_at: string;
  portal_transactions: Array<{
    id: string;
    date: string;
    type: Transaction['type'];
    amount: number;
    payment_method: string;
    status: Transaction['status'];
  }>;
}

export interface FgSessionCardDoc {
  id: string;
  board_hash?: string;
  order_id: string;
  client_name: string;
  booking_year: number;
  region_id: 'malang' | 'surabaya';
  campus: string;
  photo_location: string;
  photo_date: string;
  session_time: string;
  package_name: string;
  edit_quota: number;
  photographer: string;
  status: ClientBooking['status'];
  notes?: string;
  drive_folder_url?: string;
  drive_jpg_folder_url?: string;
  drive_edited_folder_url?: string;
  selected_photo_ids: string[];
  editing_deadline?: string;
  fg_detail?: FgSessionDetail;
}

// Cache in-memory agar pemindaian folder Drive tidak berulang terlalu sering
const GALLERY_CACHE_TTL_MS = 2 * 60 * 1000;
const galleryMirrorCache = new Map<string, { fetchedAt: number; files: MirroredGalleryFile[] }>();
const knownGalleryByClientId = new Map<string, MirroredGalleryFile[]>();

async function resolveGalleryFilesForPortal(c: ClientBooking): Promise<MirroredGalleryFile[]> {
  const existing = knownGalleryByClientId.get(c.id) || [];
  const existingJpg = existing.filter(f => f.folder !== 'edited');
  const existingEdited = existing.filter(f => f.folder === 'edited');
  const inGalleryStage = c.status === 'file_uploaded' || c.status === 'selection_pending';
  const inEditedStage = c.status === 'final_access' || c.status === 'completed';

  if ((!inGalleryStage && !inEditedStage) || !getDriveAccessToken()) {
    return existing;
  }

  let nextJpg = existingJpg;
  let nextEdited = existingEdited;

  if (inGalleryStage) {
    const multiSessions =
      Array.isArray(c.sessions) && c.sessions.length > 1
        ? c.sessions.filter(s => Boolean(s.drive_jpg_subfolder_url?.trim()))
        : [];
    const targetFolder = (c.drive_jpg_folder_url || c.drive_folder_url || '').trim();

    if (targetFolder || multiSessions.length > 0) {
      const cacheKey =
        multiSessions.length > 0
          ? `jpg:${multiSessions.map(s => `${s.session_no}:${s.drive_jpg_subfolder_url!.trim()}`).join('|')}`
          : `jpg:${targetFolder}`;

      const cached = galleryMirrorCache.get(cacheKey);
      if (cached && cached.files.length > 0 && Date.now() - cached.fetchedAt < GALLERY_CACHE_TTL_MS) {
        nextJpg = cached.files;
      } else {
        try {
          if (multiSessions.length > 0) {
            const merged: MirroredGalleryFile[] = [];
            for (const s of multiSessions) {
              const subListing = await listDriveFolderImages(s.drive_jpg_subfolder_url!.trim());
              if (subListing.ok && subListing.photos.length > 0) {
                for (const p of subListing.photos) {
                  if (merged.length >= 1200) break;
                  merged.push({
                    id: p.id,
                    name: p.name,
                    folder: 'jpg',
                    sessionNo: s.session_no,
                    sessionLabel: `Session ${s.session_no} · ${s.package_name}`
                  });
                }
              }
            }
            if (merged.length > 0) {
              galleryMirrorCache.set(cacheKey, { fetchedAt: Date.now(), files: merged });
              nextJpg = merged;
            }
          } else if (targetFolder) {
            const listing = await listDriveFolderImages(targetFolder);
            if (listing.ok && listing.photos.length > 0) {
              const mirrored: MirroredGalleryFile[] = listing.photos.slice(0, 1200).map(p => ({
                id: p.id,
                name: p.name,
                folder: 'jpg'
              }));
              galleryMirrorCache.set(cacheKey, { fetchedAt: Date.now(), files: mirrored });
              nextJpg = mirrored;
            }
          }
        } catch {
          // Keep previously mirrored gallery_files if reading Drive fails
        }
      }
    }
  }

  if (inEditedStage) {
    const editedUrl = (c.drive_edited_folder_url || '').trim();
    const cacheKey = `edited:${editedUrl || c.drive_folder_url || c.id}`;
    const cached = galleryMirrorCache.get(cacheKey);
    if (cached && cached.files.length > 0 && Date.now() - cached.fetchedAt < GALLERY_CACHE_TTL_MS) {
      nextEdited = cached.files;
    } else {
      try {
        const editedTarget =
          editedUrl ||
          (await resolveClientSubfolderId(
            { drive_folder_url: c.drive_folder_url, subfolderUrl: c.drive_edited_folder_url },
            ['edited photos', 'edited files', 'edited']
          )) ||
          '';
        if (editedTarget) {
          const listing = await listDriveFolderImages(editedTarget);
          if (listing.ok && listing.photos.length > 0) {
            const mirroredEdited: MirroredGalleryFile[] = listing.photos.slice(0, 300).map(p => ({
              id: p.id,
              name: p.name,
              folder: 'edited'
            }));
            galleryMirrorCache.set(cacheKey, { fetchedAt: Date.now(), files: mirroredEdited });
            nextEdited = mirroredEdited;
          }
        }
      } catch {
        // Keep previously mirrored edited files if reading Drive fails
      }
    }
  }

  const combined = [...nextJpg.slice(0, 1200), ...nextEdited.slice(0, 300)];
  if (combined.length > 0) {
    knownGalleryByClientId.set(c.id, combined);
  }
  return combined;
}

export function isSupabaseAdminUser(user: User | null | undefined): boolean {
  if (!user || !user.email) return false;
  return user.email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function sanitizeForDb<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter(item => item !== undefined)
      .map(item => sanitizeForDb(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForDb(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function signInAdminWithGoogleSupabase(): Promise<void> {
  if (!supabase) throw new Error('Supabase configuration is not set up yet.');
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      scopes: GOOGLE_OAUTH_SCOPES.join(' '),
      queryParams: {
        access_type: 'offline',
        prompt: 'consent'
      }
    }
  });
  if (error) throw error;
}

/**
 * Kunci papan Portal FG (hash kode akses tim yang diatur di server).
 * Mengembalikan '' bila server menolak: jangan pernah menebak kode bawaan, karena data jadwal
 * akan masuk ke papan yang tidak dibuka FG (Portal FG tampak kosong).
 */
export async function getFgBoardHashFromServer(): Promise<string> {
  try {
    const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
    const accessToken = data.session?.access_token;
    const res = await fetch('/api/fg/board-key', {
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined
    });
    if (res.ok) {
      const body = (await res.json()) as { boardHash?: string };
      if (body.boardHash && /^[a-f0-9]{64}$/.test(body.boardHash)) {
        return body.boardHash;
      }
    }
  } catch {
    // jaringan bermasalah: dicoba lagi pada sinkronisasi berikutnya
  }
  return '';
}

function buildPortalCardPayload(
  c: ClientBooking,
  transactions: Transaction[],
  galleryFiles: MirroredGalleryFile[]
): PortalCardDoc {
  const clientTxs = transactions
    .filter(t => isTransactionOfClient(t, c))
    .slice(0, 20)
    .map(t => ({
      id: t.id,
      date: t.date,
      type: t.type,
      amount: Number(t.amount || 0),
      payment_method: t.payment_method || 'Bank Transfer',
      status: t.status
    }));

  return sanitizeForDb({
    client_id: c.id,
    order_id: c.order_id,
    client_id_display: c.client_id_display,
    booking_year: Math.round(Number(c.booking_year || 2027)),
    client_name: c.client_name,
    campus: c.campus,
    region_id: c.region_id === 'surabaya' ? 'surabaya' : 'malang',
    photo_location: c.photo_location || '',
    photo_date: c.photo_date || '',
    session_time: c.session_time || '',
    package_name: c.package_name,
    package_price: Number(c.package_price || 0),
    total_price: Number(c.total_price || c.package_price || 0),
    selected_addons: Array.isArray(c.selected_addons) ? c.selected_addons.slice(0, 30) : [],
    payment_status: c.payment_status,
    paid_amount: Number(c.paid_amount || 0),
    status: c.status,
    edit_quota: Math.max(0, Math.round(Number(c.edit_quota || 0))),
    selected_photo_ids: Array.isArray(c.selected_photo_ids)
      ? c.selected_photo_ids.slice(0, 200)
      : [],
    selection_deadline: c.selection_deadline,
    editing_deadline: c.editing_deadline,
    final_access_expires_at: c.final_access_expires_at,
    drive_folder_url: c.drive_folder_url,
    drive_jpg_folder_url: c.drive_jpg_folder_url,
    drive_edited_folder_url: c.drive_edited_folder_url,
    gallery_files: galleryFiles.slice(0, 1500),
    feedback_rating: c.feedback_rating,
    feedback_comment: c.feedback_comment,
    feedback_skipped: c.feedback_skipped,
    invoice_number: c.invoice_number,
    invoice_issued_at: c.invoice_issued_at,
    updated_at: c.updated_at || new Date().toISOString(),
    portal_transactions: clientTxs
  });
}

function findPhotographerEmail(
  name: string,
  profiles?: PhotographerProfiles
): string {
  if (!profiles) return '';
  const direct = profiles[name]?.email?.trim();
  if (direct) return direct;
  const target = name.trim().toLowerCase();
  if (!target) return '';
  for (const [k, v] of Object.entries(profiles)) {
    if (k.trim().toLowerCase() === target && v?.email?.trim()) {
      return v.email.trim();
    }
  }
  return '';
}

function buildFgSessionPayloads(
  c: ClientBooking,
  boardHash: string,
  addons: AddOnItem[]
): FgSessionCardDoc[] {
  const resolveAddonNames = (ids?: string[]) =>
    (Array.isArray(ids) ? ids : [])
      .map(id => addons.find(a => a.id === id)?.name || id)
      .filter(Boolean)
      .slice(0, 30);

  const sessions = Array.isArray(c.sessions) && c.sessions.length > 1 ? c.sessions : null;
  if (sessions) {
    const allSelectedCodes = Array.isArray(c.selected_photo_ids) ? c.selected_photo_ids : [];
    const photoSessionMap = c.fg_workflow?.selected_photo_sessions || {};
    const hasSessionMap = Object.keys(photoSessionMap).length > 0;

    return sessions.map(sess => {
      const sessionCodes = hasSessionMap
        ? allSelectedCodes.filter(code => photoSessionMap[code] === sess.session_no)
        : allSelectedCodes;
      const sessionRawState =
        c.fg_workflow?.raw_sessions?.[sess.id] ||
        (sessionCodes.length > 0 ? c.fg_workflow?.raw : undefined);
      const combinedNotes = [sess.notes, c.notes]
        .map(n => (n || '').trim())
        .filter(Boolean)
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .join(' · ');

      return sanitizeForDb({
        id: `${c.id}::${sess.id}`,
        board_hash: boardHash,
        order_id: c.order_id,
        client_name: c.client_name,
        booking_year: Math.round(Number(c.booking_year || 2027)),
        region_id: c.region_id === 'surabaya' ? 'surabaya' : 'malang',
        campus: c.campus,
        photo_location: sess.photo_location || c.photo_location || '',
        photo_date: c.photo_date || '',
        session_time: sess.session_time || c.session_time || '',
        package_name: `${sess.package_name} (Sesi ${sess.session_no}/${sessions.length})`,
        edit_quota: Math.max(0, Math.round(Number(sess.edit_quota || 0))),
        photographer: (sess.photographer || '').trim() || 'Unassigned',
        status: c.status,
        notes: combinedNotes || undefined,
        drive_folder_url: c.drive_folder_url,
        drive_jpg_folder_url: sess.drive_jpg_subfolder_url || c.drive_jpg_folder_url,
        drive_edited_folder_url: c.drive_edited_folder_url,
        selected_photo_ids: sessionCodes.slice(0, 200),
        editing_deadline: c.editing_deadline,
        fg_detail: {
          phone: c.phone || undefined,
          instagram: c.instagram || undefined,
          addons: resolveAddonNames(
            Array.isArray(sess.selected_addons) && sess.selected_addons.length > 0
              ? sess.selected_addons
              : c.selected_addons
          ),
          drive_raw_folder_url: sess.drive_raw_subfolder_url || c.drive_raw_folder_url || undefined,
          selection_submitted_at: c.selection_submitted_at || undefined,
          selected_photos_count: sessionCodes.length,
          raw: sessionRawState
            ? { ...sessionRawState, missing: sessionRawState.missing.slice(0, 100) }
            : undefined
        }
      });
    });
  }

  const rawPhotographer = (c.photographer || '').trim();
  const splitCombinedFgs =
    rawPhotographer && /[&+]/.test(rawPhotographer)
      ? rawPhotographer
          .split(/\s*[&+]\s*/)
          .map(n => n.trim())
          .filter(Boolean)
      : [];

  if (splitCombinedFgs.length > 1) {
    return splitCombinedFgs.map((fgName, idx) =>
      sanitizeForDb({
        id: `${c.id}::fg${idx + 1}`,
        board_hash: boardHash,
        order_id: c.order_id,
        client_name: c.client_name,
        booking_year: Math.round(Number(c.booking_year || 2027)),
        region_id: c.region_id === 'surabaya' ? 'surabaya' : 'malang',
        campus: c.campus,
        photo_location: c.photo_location || '',
        photo_date: c.photo_date || '',
        session_time: c.session_time || '',
        package_name: c.package_name,
        edit_quota: Math.max(0, Math.round(Number(c.edit_quota || 0))),
        photographer: fgName,
        status: c.status,
        notes: c.notes,
        drive_folder_url: c.drive_folder_url,
        drive_jpg_folder_url: c.drive_jpg_folder_url,
        drive_edited_folder_url: c.drive_edited_folder_url,
        selected_photo_ids: Array.isArray(c.selected_photo_ids)
          ? c.selected_photo_ids.slice(0, 200)
          : [],
        editing_deadline: c.editing_deadline,
        fg_detail: {
          phone: c.phone || undefined,
          instagram: c.instagram || undefined,
          addons: resolveAddonNames(c.selected_addons),
          drive_raw_folder_url: c.drive_raw_folder_url || undefined,
          selection_submitted_at: c.selection_submitted_at || undefined,
          selected_photos_count: c.selected_photos_count,
          raw: c.fg_workflow?.raw
            ? { ...c.fg_workflow.raw, missing: c.fg_workflow.raw.missing.slice(0, 100) }
            : undefined
        }
      })
    );
  }

  return [
    sanitizeForDb({
      id: c.id,
      board_hash: boardHash,
      order_id: c.order_id,
      client_name: c.client_name,
      booking_year: Math.round(Number(c.booking_year || 2027)),
      region_id: c.region_id === 'surabaya' ? 'surabaya' : 'malang',
      campus: c.campus,
      photo_location: c.photo_location || '',
      photo_date: c.photo_date || '',
      session_time: c.session_time || '',
      package_name: c.package_name,
      edit_quota: Math.max(0, Math.round(Number(c.edit_quota || 0))),
      photographer: rawPhotographer || 'Unassigned',
      status: c.status,
      notes: c.notes,
      drive_folder_url: c.drive_folder_url,
      drive_jpg_folder_url: c.drive_jpg_folder_url,
      drive_edited_folder_url: c.drive_edited_folder_url,
      selected_photo_ids: Array.isArray(c.selected_photo_ids)
        ? c.selected_photo_ids.slice(0, 200)
        : [],
      editing_deadline: c.editing_deadline,
      fg_detail: {
        phone: c.phone || undefined,
        instagram: c.instagram || undefined,
        addons: resolveAddonNames(c.selected_addons),
        drive_raw_folder_url: c.drive_raw_folder_url || undefined,
        selection_submitted_at: c.selection_submitted_at || undefined,
        selected_photos_count: c.selected_photos_count,
        raw: c.fg_workflow?.raw
          ? { ...c.fg_workflow.raw, missing: c.fg_workflow.raw.missing.slice(0, 100) }
          : undefined
      }
    })
  ];
}

export interface KnownSupabaseIds {
  clients: Map<string, string>;
  requests: Map<string, string>;
  transactions: Map<string, string>;
  packages: Map<string, string>;
  addons: Map<string, string>;
  logs: Map<string, string>;
  notifications: Map<string, string>;
  portalCards: Map<string, string>;
  fgSessions: Map<string, string>;
  settingsSig: string;
  fgBoardSig: string;
}

export function createEmptyKnownIds(): KnownSupabaseIds {
  return {
    clients: new Map(),
    requests: new Map(),
    transactions: new Map(),
    packages: new Map(),
    addons: new Map(),
    logs: new Map(),
    notifications: new Map(),
    portalCards: new Map(),
    fgSessions: new Map(),
    settingsSig: '',
    fgBoardSig: ''
  };
}

const KNOWN_MAP_KEYS = [
  'clients',
  'requests',
  'transactions',
  'packages',
  'addons',
  'logs',
  'notifications',
  'portalCards',
  'fgSessions'
] as const;

async function upsertAndPruneTable<T extends Record<string, unknown>>(
  tableName: string,
  pkColumn: string,
  items: T[],
  knownMap: Map<string, string>
): Promise<void> {
  if (!supabase) return;
  const activeIds = new Set<string>();
  const dedupedByPk = new Map<string, T>();

  for (const item of items) {
    const rawPk = item[pkColumn];
    if (rawPk === undefined || rawPk === null || String(rawPk).trim() === '') continue;
    const id = String(rawPk);
    activeIds.add(id);
    dedupedByPk.set(id, item);
  }

  const toUpsert: T[] = [];
  for (const [id, item] of dedupedByPk.entries()) {
    const sig = JSON.stringify(item);
    if (knownMap.get(id) !== sig) {
      knownMap.set(id, sig);
      toUpsert.push(item);
    }
  }

  const toDelete: string[] = [];
  for (const oldId of Array.from(knownMap.keys())) {
    if (!activeIds.has(oldId)) {
      knownMap.delete(oldId);
      toDelete.push(oldId);
    }
  }

  if (toUpsert.length > 0) {
    const { error } = await supabase
      .from(tableName)
      .upsert(toUpsert as any, { onConflict: pkColumn });
    if (error) throw new Error(`[${tableName}] ${error.message}`);
  }

  if (toDelete.length > 0) {
    const { error } = await supabase
      .from(tableName)
      .delete()
      .in(pkColumn, toDelete);
    if (error) throw new Error(`[${tableName} delete] ${error.message}`);
  }
}

export async function syncSnapshotToSupabase(
  snapshot: BestariSnapshotPayload,
  known: KnownSupabaseIds,
  fgBoardHash: string
): Promise<void> {
  if (!supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!isSupabaseAdminUser(sessionData.session?.user)) return;

  // Kunci papan FG dibuat server (FG_ACCESS_PIN + SESSION_SECRET). Tanpa kunci, papan FG tidak disinkronkan.
  const effectiveFgBoardHash = fgBoardHash && /^[a-f0-9]{64}$/.test(fgBoardHash) ? fgBoardHash : '';

  const backup = {
    maps: KNOWN_MAP_KEYS.map(k => new Map(known[k])),
    settingsSig: known.settingsSig,
    fgBoardSig: known.fgBoardSig
  };

  try {
    const cleanClients: ClientBooking[] = [];
    const portalCardsByHash = new Map<string, PortalCardDoc>();
    const fgSessionsList: FgSessionCardDoc[] = [];

    for (const c of snapshot.clients) {
      const { sessions: clientSessions, email: clientEmail, ...restClient } = c;
      const trimmedEmail = (clientEmail || c.fg_workflow?._client_email || '').trim().toLowerCase();
      const baseWorkflow = c.fg_workflow ? { ...c.fg_workflow } : {};
      if (Array.isArray(clientSessions) && clientSessions.length > 0) {
        baseWorkflow._sessions = clientSessions;
      }
      if (trimmedEmail) {
        baseWorkflow._client_email = trimmedEmail;
      } else {
        delete baseWorkflow._client_email;
      }
      const mergedWorkflow = Object.keys(baseWorkflow).length > 0 ? baseWorkflow : undefined;
      const cleanClient = sanitizeForDb({
        ...restClient,
        fg_workflow: mergedWorkflow,
        booking_year: Math.round(Number(c.booking_year || 2027)),
        booking_sequence: Math.round(Number(c.booking_sequence || 0)),
        package_price: Number(c.package_price || 0),
        total_price: Number(c.total_price || c.package_price || 0),
        paid_amount: Number(c.paid_amount || 0),
        edit_quota: Math.max(0, Math.round(Number(c.edit_quota || 0))),
        selected_addons: Array.isArray(c.selected_addons) ? c.selected_addons.slice(0, 30) : [],
        selected_photo_ids: Array.isArray(c.selected_photo_ids)
          ? c.selected_photo_ids.slice(0, 200)
          : []
      }) as ClientBooking;
      cleanClients.push(cleanClient);

      const pin = (c.portal_pin_display || '').replace(/\D/g, '').trim();
      if (pin && c.status !== 'cancelled') {
        const galleryFiles = await resolveGalleryFilesForPortal(c);
        const cardData = buildPortalCardPayload(c, snapshot.transactions, galleryFiles);
        const idDisp = (c.client_id_display || '').trim().toLowerCase();
        const ordId = (c.order_id || '').trim().toLowerCase();
        const pinVariants = new Set<string>([pin]);
        if (pin.length === 4) {
          const yyFromBooking = (c.booking_date || '').trim().slice(2, 4);
          const yyFromOrder = (c.order_id || '').match(/-(\d{6})$/)?.[1]?.slice(4, 6) || '';
          const yy = /^\d{2}$/.test(yyFromBooking)
            ? yyFromBooking
            : /^\d{2}$/.test(yyFromOrder)
            ? yyFromOrder
            : String(c.booking_year || '').slice(-2);
          if (/^\d{2}$/.test(yy)) {
            pinVariants.add(`${pin}${yy}`);
          }
        } else if (pin.length === 6) {
          pinVariants.add(pin.slice(0, 4));
        }

        const rawCandidates: string[] = [];
        for (const pVar of pinVariants) {
          if (idDisp) rawCandidates.push(`${idDisp}:${pVar}`);
          if (ordId) rawCandidates.push(`${ordId}:${pVar}`);
        }

        for (const rawKey of Array.from(new Set(rawCandidates))) {
          const cardHash = await sha256Hex(rawKey);
          if (cardHash && !portalCardsByHash.has(cardHash)) {
            portalCardsByHash.set(cardHash, { ...cardData, card_hash: cardHash });
          }
        }
      }

      if (c.status !== 'cancelled' && fgBoardHash) {
        fgSessionsList.push(...buildFgSessionPayloads(c, fgBoardHash, snapshot.addons));
      }
    }

    const portalCardsList = Array.from(portalCardsByHash.values());

    await Promise.all([
      upsertAndPruneTable('clients', 'id', cleanClients as unknown as Record<string, unknown>[], known.clients),
      upsertAndPruneTable('portal_cards', 'card_hash', portalCardsList as unknown as Record<string, unknown>[], known.portalCards),
      // Tanpa kunci papan yang valid, jadwal FG tidak dikirim (data lama di Portal FG dibiarkan apa adanya)
      fgBoardHash
        ? upsertAndPruneTable('fg_sessions', 'id', fgSessionsList as unknown as Record<string, unknown>[], known.fgSessions)
        : Promise.resolve(),
      upsertAndPruneTable(
        'booking_requests',
        'id',
        snapshot.requests.map(r => {
          const { group_id: _g, session_no: _sn, session_total: _st, email: reqEmail, ...restReq } = r;
          const cleanNotesBase = (r.notes || '').replace(/^\[Email:\s*[^\]]+\]\s*/i, '').trim();
          const trimmedReqEmail = (reqEmail || '').trim().toLowerCase();
          const notesWithEmail = trimmedReqEmail
            ? `[Email: ${trimmedReqEmail}]${cleanNotesBase ? `\n${cleanNotesBase}` : ''}`
            : cleanNotesBase || undefined;
          return sanitizeForDb({
            ...restReq,
            notes: notesWithEmail,
            package_price: Number(r.package_price || 0),
            total_price: Number(r.total_price || r.package_price || 0),
            selected_addons: Array.isArray(r.selected_addons) ? r.selected_addons.slice(0, 20) : [],
            dp_verified: Boolean(r.dp_verified)
          });
        }) as unknown as Record<string, unknown>[],
        known.requests
      ),
      upsertAndPruneTable(
        'transactions',
        'id',
        snapshot.transactions.map(tx =>
          sanitizeForDb({ ...tx, amount: Number(tx.amount || 0) })
        ) as unknown as Record<string, unknown>[],
        known.transactions
      ),
      upsertAndPruneTable(
        'packages',
        'id',
        snapshot.packages.map((pkg, idx) =>
          sanitizeForDb({
            ...pkg,
            description: encodePackageOrderInDesc(pkg.description || '', idx),
            price: Number(pkg.price || 0),
            edit_quota: Math.max(0, Math.round(Number(pkg.edit_quota || 0))),
            is_active: Boolean(pkg.is_active)
          })
        ) as unknown as Record<string, unknown>[],
        known.packages
      ),
      upsertAndPruneTable(
        'addons',
        'id',
        snapshot.addons.map(addon =>
          sanitizeForDb({
            ...addon,
            price: Number(addon.price || 0),
            edit_quota_addition: Math.max(0, Math.round(Number(addon.edit_quota_addition || 0)))
          })
        ) as unknown as Record<string, unknown>[],
        known.addons
      ),
      upsertAndPruneTable(
        'activity_logs',
        'id',
        snapshot.logs.slice(0, 200).map(l => sanitizeForDb(l)) as unknown as Record<string, unknown>[],
        known.logs
      ),
      upsertAndPruneTable(
        'notifications',
        'id',
        snapshot.notifications.slice(0, 80).map(n => sanitizeForDb(n)) as unknown as Record<string, unknown>[],
        known.notifications
      )
    ]);

    const settingsRow = sanitizeForDb({
      id: 'studio',
      selected_year: Math.round(Number(snapshot.selectedYear || 2027)),
      photographers: snapshot.photographers.slice(0, 100),
      photographer_profiles: snapshot.photographerProfiles || {},
      message_templates: snapshot.messageTemplates,
      drive_config: snapshot.driveConfig,
      updated_at: new Date().toISOString()
    });
    const settingsSig = JSON.stringify({
      selected_year: settingsRow.selected_year,
      photographers: settingsRow.photographers,
      photographer_profiles: settingsRow.photographer_profiles,
      message_templates: settingsRow.message_templates,
      drive_config: settingsRow.drive_config
    });
    if (known.settingsSig !== settingsSig) {
      known.settingsSig = settingsSig;
      const { error } = await supabase.from('studio_settings').upsert(settingsRow, { onConflict: 'id' });
      if (error) throw new Error(`[studio_settings] ${error.message}`);
    }

    const photographersWithEmail = snapshot.photographers.slice(0, 100).map(fg => {
      const email = findPhotographerEmail(fg, snapshot.photographerProfiles);
      return email ? `${fg} (${email})` : fg;
    });
    const nowIso = new Date().toISOString();
    const selectedYearInt = Math.round(Number(snapshot.selectedYear || 2027));
    const fgBoardRow = sanitizeForDb({
      board_hash: effectiveFgBoardHash,
      selected_year: selectedYearInt,
      photographers: photographersWithEmail,
      updated_at: nowIso
    });

    // Publish one hashed lookup row per FG password (case-insensitive) into fg_boards
    const perFgBoardRows: Array<Record<string, unknown>> = [];
    const seenPassHashes = new Set<string>();
    const allFgNames = Array.from(
      new Set([
        ...snapshot.photographers,
        ...Object.keys(snapshot.photographerProfiles || {})
      ])
    );
    if (effectiveFgBoardHash) {
      for (const fgName of allFgNames) {
        const cleanFg = (fgName || '').trim();
        if (!cleanFg) continue;
        const prof = (snapshot.photographerProfiles || {})[fgName] as
          | (PhotographerProfiles[string] & { pin?: string })
          | undefined;
        const rawPass = (prof?.portal_password || prof?.password || prof?.pin || '').trim();
        if (!rawPass) continue;
        const passHash = await sha256Hex(`fgpass:${rawPass.toLowerCase()}`);
        if (!passHash || seenPassHashes.has(passHash)) continue;
        seenPassHashes.add(passHash);
        perFgBoardRows.push(
          sanitizeForDb({
            board_hash: passHash,
            selected_year: selectedYearInt,
            photographers: [`__fg_owner__:${cleanFg}`, `__fg_main_board__:${effectiveFgBoardHash}`],
            updated_at: nowIso
          })
        );
      }
    }

    const fgBoardSig = JSON.stringify({
      board_hash: effectiveFgBoardHash,
      selected_year: fgBoardRow.selected_year,
      photographers: fgBoardRow.photographers,
      per_fg: perFgBoardRows.map(r => [r.board_hash, r.photographers])
    });
    if (effectiveFgBoardHash && known.fgBoardSig !== fgBoardSig) {
      known.fgBoardSig = fgBoardSig;
      const rowsToUpsert = [fgBoardRow, ...perFgBoardRows];
      const { error } = await supabase.from('fg_boards').upsert(rowsToUpsert, { onConflict: 'board_hash' });
      if (error) throw new Error(`[fg_boards] ${error.message}`);
    }
  } catch (err) {
    KNOWN_MAP_KEYS.forEach((k, i) => {
      known[k].clear();
      backup.maps[i].forEach((v, id) => known[k].set(id, v));
    });
    known.settingsSig = backup.settingsSig;
    known.fgBoardSig = backup.fgBoardSig;
    throw err;
  }
}

export async function loadInitialSupabaseState(
  known: KnownSupabaseIds,
  fgBoardHash: string
): Promise<{ hasCloudData: boolean; partial: Partial<BestariSnapshotPayload> }> {
  if (!supabase) return { hasCloudData: false, partial: {} };
  const { data: sessionData } = await supabase.auth.getSession();
  if (!isSupabaseAdminUser(sessionData.session?.user)) {
    return { hasCloudData: false, partial: {} };
  }

  const [
    clientsRes,
    reqRes,
    txRes,
    pkgRes,
    addonRes,
    logRes,
    notifRes,
    settingsRes,
    portalRes,
    fgSessionsRes
  ] = await Promise.all([
    supabase.from('clients').select('*'),
    supabase.from('booking_requests').select('*'),
    supabase.from('transactions').select('*'),
    supabase.from('packages').select('*'),
    supabase.from('addons').select('*'),
    supabase.from('activity_logs').select('*'),
    supabase.from('notifications').select('*'),
    supabase.from('studio_settings').select('*').eq('id', 'studio').maybeSingle(),
    supabase.from('portal_cards').select('*'),
    fgBoardHash
      ? supabase.from('fg_sessions').select('*').eq('board_hash', fgBoardHash)
      : Promise.resolve({ data: [] as FgSessionCardDoc[] })
  ]);

  const rawClients = (clientsRes.data || []) as ClientBooking[];
  rawClients.forEach(c => known.clients.set(c.id, JSON.stringify(sanitizeForDb(c))));
  const clients = rawClients.map(c => {
    const hydratedSessions =
      !c.sessions && Array.isArray(c.fg_workflow?._sessions) && c.fg_workflow._sessions.length > 0
        ? c.fg_workflow._sessions
        : c.sessions;
    const hydratedEmail = (c.email || c.fg_workflow?._client_email || '').trim().toLowerCase();
    return {
      ...c,
      ...(hydratedSessions ? { sessions: hydratedSessions } : {}),
      ...(hydratedEmail ? { email: hydratedEmail } : {})
    };
  });

  const rawRequests = ((reqRes.data || []) as BookingRequest[]).sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
  rawRequests.forEach(r => known.requests.set(r.id, JSON.stringify(sanitizeForDb(r))));
  const requests = rawRequests.map(r => {
    const m = (r.notes || '').match(/^\[Email:\s*([^\]]+)\]\s*/i);
    if (!m) return r;
    const cleanedNotes = (r.notes || '').replace(/^\[Email:\s*[^\]]+\]\s*/i, '').trim();
    return {
      ...r,
      email: (r.email || m[1] || '').trim().toLowerCase(),
      notes: cleanedNotes || undefined
    };
  });

  const transactions = ((txRes.data || []) as Transaction[]).sort((a, b) =>
    (b.created_at || b.date || '').localeCompare(a.created_at || a.date || '')
  );
  transactions.forEach(t => known.transactions.set(t.id, JSON.stringify(sanitizeForDb(t))));

  const rawPackages = (pkgRes.data || []) as PackagePlan[];
  rawPackages.forEach(p => known.packages.set(p.id, JSON.stringify(sanitizeForDb(p))));
  const packages = sortAndCleanPackages(rawPackages);

  const addons = (addonRes.data || []) as AddOnItem[];
  addons.forEach(a => known.addons.set(a.id, JSON.stringify(sanitizeForDb(a))));

  const logs = ((logRes.data || []) as ActivityLogItem[]).sort((a, b) =>
    (b.timestamp || '').localeCompare(a.timestamp || '')
  );
  logs.forEach(l => known.logs.set(l.id, JSON.stringify(sanitizeForDb(l))));

  const notifications = ((notifRes.data || []) as SystemNotification[]).sort((a, b) =>
    (b.timestamp || '').localeCompare(a.timestamp || '')
  );
  notifications.forEach(n => known.notifications.set(n.id, JSON.stringify(sanitizeForDb(n))));

  (portalRes.data || []).forEach((pc: PortalCardDoc) => {
    if (pc.card_hash) known.portalCards.set(pc.card_hash, JSON.stringify(sanitizeForDb(pc)));
    if (pc.client_id && Array.isArray(pc.gallery_files) && pc.gallery_files.length > 0) {
      knownGalleryByClientId.set(pc.client_id, pc.gallery_files);
    }
  });

  (fgSessionsRes.data || []).forEach((fs: FgSessionCardDoc) => {
    known.fgSessions.set(fs.id, JSON.stringify(sanitizeForDb(fs)));
  });

  const partial: Partial<BestariSnapshotPayload> = {};
  if (clients.length > 0) partial.clients = clients;
  if (requests.length > 0 || clients.length > 0) partial.requests = requests;
  if (transactions.length > 0 || clients.length > 0) partial.transactions = transactions;
  if (packages.length > 0) partial.packages = packages;
  if (addons.length > 0) partial.addons = addons;
  if (logs.length > 0) partial.logs = logs;
  if (notifications.length > 0) partial.notifications = notifications;

  if (settingsRes.data) {
    const sData = settingsRes.data;
    known.settingsSig = JSON.stringify({
      selected_year: sData.selected_year,
      photographers: sData.photographers,
      photographer_profiles: sData.photographer_profiles || {},
      message_templates: sData.message_templates,
      drive_config: sData.drive_config
    });
    if (typeof sData.selected_year === 'number') partial.selectedYear = sData.selected_year;
    if (Array.isArray(sData.photographers)) partial.photographers = sData.photographers;
    if (sData.photographer_profiles && typeof sData.photographer_profiles === 'object') {
      partial.photographerProfiles = sData.photographer_profiles as PhotographerProfiles;
    }
    if (sData.message_templates) partial.messageTemplates = sData.message_templates;
    if (sData.drive_config) partial.driveConfig = sData.drive_config;
  }

  const hasCloudData =
    clients.length > 0 || packages.length > 0 || Boolean(settingsRes.data) || requests.length > 0;

  return { hasCloudData, partial };
}

export function subscribeAdminLiveQueues(callbacks: {
  onNewPublicRequest: (reqs: BookingRequest[]) => void;
  onPortalSubmissions: (items: PortalSubmissionDoc[]) => void;
  onFgUpdates: (items: FgFieldUpdateDoc[]) => void;
}): () => void {
  if (!supabase) return () => {};

  const fetchQueues = async () => {
    if (!supabase) return;
    const [reqRes, subRes, fgRes] = await Promise.all([
      supabase.from('booking_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('portal_submissions').select('*').order('created_at', { ascending: true }),
      supabase.from('fg_updates').select('*').order('created_at', { ascending: true })
    ]);
    if (reqRes.data) callbacks.onNewPublicRequest(reqRes.data as BookingRequest[]);
    if (subRes.data && subRes.data.length > 0) {
      callbacks.onPortalSubmissions(subRes.data as PortalSubmissionDoc[]);
    }
    if (fgRes.data && fgRes.data.length > 0) {
      callbacks.onFgUpdates(fgRes.data as FgFieldUpdateDoc[]);
    }
  };

  void fetchQueues();

  const channel: RealtimeChannel = supabase
    .channel('bestari-admin-queues')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'booking_requests' }, () => {
      void fetchQueues();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'portal_submissions' }, () => {
      void fetchQueues();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'fg_updates' }, () => {
      void fetchQueues();
    })
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

export async function deleteProcessedQueueDocs(
  tableName: 'booking_requests' | 'portal_submissions' | 'fg_updates',
  ids: string[]
): Promise<void> {
  if (!supabase || ids.length === 0) return;
  const { error } = await supabase.from(tableName).delete().in('id', ids);
  if (error) {
    console.warn(`[${tableName} delete]`, error.message);
    if (tableName === 'booking_requests') {
      await supabase
        .from('booking_requests')
        .update({ status: 'expired' })
        .in('id', ids);
    }
  }
}

const PKG_ORD_MARK = '\u2063';

function decodePackageOrderFromDesc(desc?: string): { text: string; order: number | null } {
  const raw = desc || '';
  const m = raw.match(/\u2063([\u200B\u200C]{8})\u2063$/);
  if (!m) return { text: raw, order: null };
  const bin = m[1].replace(/\u200B/g, '0').replace(/\u200C/g, '1');
  const order = parseInt(bin, 2);
  return { text: raw.slice(0, m.index), order: Number.isFinite(order) ? order : null };
}

function encodePackageOrderInDesc(desc: string, index: number): string {
  const clean = decodePackageOrderFromDesc(desc).text;
  const n = Math.max(0, Math.min(255, Math.floor(index)));
  const bits = n
    .toString(2)
    .padStart(8, '0')
    .replace(/0/g, '\u200B')
    .replace(/1/g, '\u200C');
  return `${clean}${PKG_ORD_MARK}${bits}${PKG_ORD_MARK}`;
}

function sortAndCleanPackages(rawList: PackagePlan[]): PackagePlan[] {
  return rawList
    .map((pkg, idx) => {
      const { text, order } = decodePackageOrderFromDesc(pkg.description);
      return {
        pkg: { ...pkg, description: text },
        order: order ?? 1000 + idx
      };
    })
    .sort((a, b) => a.order - b.order)
    .map(item => item.pkg);
}

export async function fetchPublicCatalogFromSupabase(): Promise<{
  packages: PackagePlan[];
  addons: AddOnItem[];
} | null> {
  if (!supabase) return null;
  try {
    const [pkgRes, addonRes] = await Promise.all([
      supabase.from('packages').select('*').eq('is_active', true),
      supabase.from('addons').select('*').gte('price', 0)
    ]);
    const packages = sortAndCleanPackages((pkgRes.data || []) as PackagePlan[]);
    const addons = (addonRes.data || []) as AddOnItem[];
    if (packages.length === 0) return null;
    return { packages, addons };
  } catch {
    return null;
  }
}

export async function submitPublicBookingToSupabase(reqData: BookingRequest): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  const cleanPayload = sanitizeForDb({
    id: reqData.id,
    client_name: reqData.client_name.slice(0, 120),
    phone: reqData.phone.slice(0, 32),
    instagram: reqData.instagram ? reqData.instagram.slice(0, 80) : undefined,
    campus: reqData.campus.slice(0, 120),
    region: reqData.region,
    package_id: reqData.package_id.slice(0, 64),
    package_name: reqData.package_name.slice(0, 120),
    package_price: Number(reqData.package_price || 0),
    total_price: Number(reqData.total_price || reqData.package_price || 0),
    selected_addons: Array.isArray(reqData.selected_addons) ? reqData.selected_addons.slice(0, 20) : [],
    photo_date: reqData.photo_date ? reqData.photo_date.slice(0, 32) : undefined,
    session_time: reqData.session_time ? reqData.session_time.slice(0, 64) : undefined,
    photo_location: reqData.photo_location ? reqData.photo_location.slice(0, 160) : undefined,
    // Tabel booking_requests tidak punya kolom email: simpan sebagai awalan "[Email: ...]"
    // di notes (format yang sama dengan sinkron admin, dibaca ulang saat memuat data)
    notes: (() => {
      const mail = (reqData.email || '').trim().toLowerCase().slice(0, 120);
      const base = (reqData.notes || '').replace(/^\[Email:\s*[^\]]+\]\s*/i, '').trim();
      const merged = mail ? `[Email: ${mail}]${base ? `\n${base}` : ''}` : base;
      return merged ? merged.slice(0, 500) : undefined;
    })(),
    status: 'new',
    created_at: reqData.created_at,
    expires_at: reqData.expires_at,
    dp_verified: false,
    warning_duplicate: Boolean(reqData.warning_duplicate),
    group_id: reqData.group_id,
    session_no: reqData.session_no,
    session_total: reqData.session_total
  });

  const { error } = await supabase.from('booking_requests').insert(cleanPayload);
  if (error) {
    if (/column|schema cache|group_id|session_no|session_total/i.test(error.message)) {
      const { group_id: _g, session_no: _sn, session_total: _st, ...fallbackPayload } = cleanPayload;
      const retry = await supabase.from('booking_requests').insert(fallbackPayload);
      if (retry.error) throw new Error(retry.error.message);
      return;
    }
    throw new Error(error.message);
  }
}

export async function fetchPortalCardByCredentials(
  clientIdQuery: string,
  pin: string
): Promise<{
  cardHash: string;
  card: PortalCardDoc;
  addons: AddOnItem[];
} | null> {
  if (!supabase) return null;
  const normalizedQuery = clientIdQuery.replace(/[\s\u200B-\u200D\uFEFF]/g, '').toLowerCase();
  const normalizedPin = pin.replace(/\D/g, '').trim();
  if (!normalizedQuery || !normalizedPin) return null;

  const idVariants = new Set<string>([normalizedQuery]);
  if (/^\d{1,3}$/.test(normalizedQuery)) {
    idVariants.add(normalizedQuery.padStart(3, '0'));
  }

  const pinVariants: string[] = [normalizedPin];
  if (normalizedPin.length === 6) {
    pinVariants.push(normalizedPin.slice(0, 4));
  }

  // Ordered by priority (exact PIN first, then 4-digit DDMM fallback for legacy cards)
  const orderedHashes: string[] = [];
  for (const pVar of pinVariants) {
    for (const idVar of idVariants) {
      const h = await sha256Hex(`${idVar}:${pVar}`);
      if (h && !orderedHashes.includes(h)) orderedHashes.push(h);
    }
  }
  if (orderedHashes.length === 0) return null;

  try {
    // Kartu portal hanya bisa dibaca lewat RPC get_portal_card (lihat supabase/schema.sql):
    // anon tidak bisa membaca seluruh tabel, dan percobaan salah dibatasi per IP.
    let matchedHash = '';
    let cardData: PortalCardDoc | null = null;
    for (const h of orderedHashes) {
      const { data, error } = await supabase.rpc('get_portal_card', { p_card_hash: h });
      if (!error && data) {
        matchedHash = h;
        cardData = data as PortalCardDoc;
        break;
      }
    }
    if (!matchedHash || !cardData) return null;

    const { data: addonData } = await supabase.from('addons').select('*').gte('price', 0);
    return {
      cardHash: matchedHash,
      card: cardData,
      addons: (addonData || []) as AddOnItem[]
    };
  } catch {
    return null;
  }
}

export async function submitPortalActionToSupabase(params: {
  id?: string;
  cardHash: string;
  clientId: string;
  action: PortalSubmissionDoc['action'];
  selectedIds?: string[];
  rating?: number;
  comment?: string;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  const id = params.id || `psub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const payload = sanitizeForDb({
    id,
    card_hash: params.cardHash,
    client_id: params.clientId,
    action: params.action,
    selected_ids: params.selectedIds ? params.selectedIds.slice(0, 200) : undefined,
    rating:
      typeof params.rating === 'number' && params.rating >= 1 && params.rating <= 5
        ? Math.round(params.rating)
        : undefined,
    comment: params.comment ? params.comment.slice(0, 2000) : undefined,
    created_at: new Date().toISOString()
  });

  const { error } = await supabase.from('portal_submissions').insert(payload);
  if (error) throw new Error(error.message);
}

export type PortalActionParams = Parameters<typeof submitPortalActionToSupabase>[0];
export type PortalSendStatus = 'sending' | 'retrying' | 'sent' | 'queued';

const PORTAL_PENDING_KEY = 'bestari_portal_pending_v1';
const PORTAL_RETRY_DELAYS_MS = [2000, 5000, 10000];
const PORTAL_ATTEMPT_TIMEOUT_MS = 15000;

function readPortalPending(): PortalActionParams[] {
  try {
    const raw = localStorage.getItem(PORTAL_PENDING_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writePortalPending(list: PortalActionParams[]): void {
  try {
    localStorage.setItem(PORTAL_PENDING_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

function removePortalPending(id: string): void {
  writePortalPending(readPortalPending().filter(item => item.id !== id));
}

async function attemptPortalSend(params: PortalActionParams): Promise<boolean> {
  try {
    await Promise.race([
      submitPortalActionToSupabase(params),
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error('timeout')), PORTAL_ATTEMPT_TIMEOUT_MS)
      )
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function submitPortalActionReliably(
  params: Omit<PortalActionParams, 'id'>,
  onStatus?: (status: PortalSendStatus) => void
): Promise<boolean> {
  const full: PortalActionParams = {
    ...params,
    id: `psub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  };
  writePortalPending([...readPortalPending(), full]);
  onStatus?.('sending');

  for (let attempt = 0; attempt <= PORTAL_RETRY_DELAYS_MS.length; attempt++) {
    if (await attemptPortalSend(full)) {
      removePortalPending(full.id as string);
      onStatus?.('sent');
      return true;
    }
    if (attempt < PORTAL_RETRY_DELAYS_MS.length) {
      onStatus?.('retrying');
      await new Promise(resolve => window.setTimeout(resolve, PORTAL_RETRY_DELAYS_MS[attempt]));
    }
  }
  onStatus?.('queued');
  return false;
}

export async function flushPendingPortalActions(
  onStatus?: (status: PortalSendStatus) => void
): Promise<void> {
  const pending = readPortalPending();
  if (pending.length === 0) return;
  onStatus?.('sending');
  let allSent = true;
  for (const item of pending) {
    if (await attemptPortalSend(item)) {
      removePortalPending(item.id as string);
    } else {
      allSent = false;
    }
  }
  onStatus?.(allSent ? 'sent' : 'queued');
}

export async function fetchFgBoardByPin(_pin: string): Promise<{
  boardHash: string;
  selectedYear: number;
  photographers: string[];
  sessions: FgSessionCardDoc[];
} | null> {
  // Kode akses tim dicek di server (/api/fg/login) karena kunci papannya dibuat dengan rahasia server.
  return null;
}

type FgBoardRpcPayload = {
  board?: { board_hash?: string; selected_year?: number; photographers?: string[] };
  sessions?: FgSessionCardDoc[];
} | null;

async function rpcFgBoard(boardHash: string): Promise<FgBoardRpcPayload> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_fg_board', { p_board_hash: boardHash });
  if (error || !data) return null;
  return data as FgBoardRpcPayload;
}

function sessionMatchesFgName(sessionFg: string | undefined, targetFg: string): boolean {
  const cleanTarget = targetFg.trim().toLowerCase();
  if (!cleanTarget) return false;
  const raw = (sessionFg || '').trim().toLowerCase();
  if (!raw) return false;
  if (raw === cleanTarget) return true;
  const parts = raw
    .split(/\s*[&+,/]\s*/)
    .map(p => p.trim())
    .filter(Boolean);
  return parts.includes(cleanTarget);
}

/** Muat papan FG dari hash kode akses yang tersimpan di perangkat FG (mendukung hash password per-FG). */
export async function fetchFgBoardByHash(boardHash: string): Promise<{
  boardHash: string;
  selectedYear: number;
  photographers: string[];
  sessions: FgSessionCardDoc[];
  fgName?: string;
  lockedFg?: boolean;
} | null> {
  if (!supabase || !/^[a-f0-9]{64}$/.test(boardHash)) return null;
  try {
    // Papan FG dibaca lewat RPC get_fg_board: hanya baris dengan hash yang cocok yang bisa diambil.
    const first = await rpcFgBoard(boardHash);
    if (!first?.board) return null;
    const rawPhotogs = Array.isArray(first.board.photographers) ? first.board.photographers : [];
    const selectedYear = typeof first.board.selected_year === 'number' ? first.board.selected_year : new Date().getFullYear();
    const ownerMarker = rawPhotogs.find(p => typeof p === 'string' && p.startsWith('__fg_owner__:'));
    const mainBoardMarker = rawPhotogs.find(p => typeof p === 'string' && p.startsWith('__fg_main_board__:'));

    if (ownerMarker && mainBoardMarker) {
      // Password pribadi FG: tampilkan hanya sesi milik FG tersebut.
      const ownerFg = ownerMarker.slice('__fg_owner__:'.length).trim();
      const mainBoardHash = mainBoardMarker.slice('__fg_main_board__:'.length).trim();
      if (!ownerFg || !/^[a-f0-9]{64}$/.test(mainBoardHash)) return null;
      const main = await rpcFgBoard(mainBoardHash);
      if (!main) return null;
      const allSessions = Array.isArray(main.sessions) ? main.sessions : [];
      return {
        boardHash: mainBoardHash,
        selectedYear,
        photographers: [ownerFg],
        sessions: allSessions.filter(sess => sessionMatchesFgName(sess.photographer, ownerFg)),
        fgName: ownerFg,
        lockedFg: true
      };
    }

    return {
      boardHash,
      selectedYear,
      photographers: rawPhotogs,
      sessions: Array.isArray(first.sessions) ? first.sessions : [],
      lockedFg: false
    };
  } catch {
    return null;
  }
}

export async function submitFgUpdateToSupabase(params: {
  boardHash: string;
  clientId: string;
  action: FgFieldAction;
  fgName: string;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  const id = `fgu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const { error } = await supabase.from('fg_updates').insert({
    id,
    board_hash: params.boardHash,
    client_id: params.clientId,
    action: params.action,
    fg_name: (params.fgName || 'Photographer Team').slice(0, 120),
    created_at: new Date().toISOString()
  });
  if (error) throw new Error(error.message);
}

export async function fetchAllFgSessionsAsAdmin(): Promise<{
  boardHash: string;
  selectedYear: number;
  photographers: string[];
  sessions: FgSessionCardDoc[];
} | null> {
  if (!supabase) return null;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!isSupabaseAdminUser(sessionData.session?.user)) return null;
    const [boardsRes, sessionsRes] = await Promise.all([
      supabase.from('fg_boards').select('*'),
      supabase.from('fg_sessions').select('*')
    ]);
    const boards = (boardsRes.data || []) as Array<{
      board_hash?: string;
      selected_year?: number;
      photographers?: string[];
    }>;
    const mainBoard =
      boards.find(
        b =>
          Array.isArray(b.photographers) &&
          !b.photographers.some(p => typeof p === 'string' && p.startsWith('__fg_owner__:'))
      ) || boards[0];
    return {
      boardHash: mainBoard?.board_hash || '',
      selectedYear:
        typeof mainBoard?.selected_year === 'number'
          ? mainBoard.selected_year
          : new Date().getFullYear(),
      photographers: Array.isArray(mainBoard?.photographers) ? mainBoard.photographers : [],
      sessions: (sessionsRes.data || []) as FgSessionCardDoc[]
    };
  } catch {
    return null;
  }
}

export async function fetchFgBoardByPassword(
  passwordOrFgName: string,
  maybePassword?: string
): Promise<{
  boardHash: string;
  passHash?: string;
  selectedYear: number;
  photographers: string[];
  sessions: FgSessionCardDoc[];
  fgName?: string;
  lockedFg?: boolean;
} | null> {
  if (!supabase) return null;
  const cleanPass = (maybePassword !== undefined ? maybePassword : passwordOrFgName).trim();
  const requestedFg = maybePassword !== undefined ? passwordOrFgName.trim() : '';
  if (!cleanPass) return null;

  // 1. Cek password pribadi per-FG (tidak sensitif huruf besar/kecil)
  const passHash = await sha256Hex(`fgpass:${cleanPass.toLowerCase()}`);
  if (passHash) {
    const byPersonal = await fetchFgBoardByHash(passHash);
    if (byPersonal) {
      return { ...byPersonal, passHash };
    }
  }

  // 2. Fallback ke PIN global tim (kompatibilitas)
  const byPin = await fetchFgBoardByPin(cleanPass);
  if (byPin) {
    return requestedFg ? { ...byPin, fgName: requestedFg } : byPin;
  }
  const directHash = await sha256Hex(cleanPass);
  const byDirect = await fetchFgBoardByHash(directHash);
  if (byDirect) {
    return requestedFg ? { ...byDirect, fgName: requestedFg } : byDirect;
  }
  return null;
}

export async function submitFgUpdateAsAdmin(params: {
  boardHash?: string;
  clientId: string;
  action: FgFieldAction;
  fgName: string;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  let boardHash = (params.boardHash || '').trim();
  if (!boardHash) {
    const { data } = await supabase.from('fg_boards').select('board_hash').limit(1).maybeSingle();
    boardHash = data?.board_hash || 'admin';
  }
  await submitFgUpdateToSupabase({
    boardHash,
    clientId: params.clientId,
    action: params.action,
    fgName: params.fgName
  });
}

export async function submitFgUpdateByPassword(params: {
  password?: string;
  boardHash?: string;
  clientId: string;
  action: FgFieldAction;
  fgName: string;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  let boardHash = (params.boardHash || '').trim();
  if (!boardHash && params.password) {
    const resolved = await fetchFgBoardByPassword(params.password);
    boardHash = resolved?.boardHash || (await sha256Hex(`fg:${params.password.trim()}`));
  }
  if (!boardHash) throw new Error('Invalid photographer access code.');
  await submitFgUpdateToSupabase({
    boardHash,
    clientId: params.clientId,
    action: params.action,
    fgName: params.fgName
  });
}

// ============================================================================
// ALIAS KOMPATIBILITAS (Untuk PublicBookingForm, ClientPortal, & FG Portal)
// ============================================================================
export type KnownFirestoreIds = KnownSupabaseIds;
export const isFirebaseAdminUser = isSupabaseAdminUser;
export const sanitizeForFirestore = sanitizeForDb;
export const syncSnapshotToFirestore = syncSnapshotToSupabase;
export const loadInitialFirestoreState = loadInitialSupabaseState;
export const fetchPublicCatalogFromFirestore = fetchPublicCatalogFromSupabase;
export const submitPublicBookingToFirestore = submitPublicBookingToSupabase;
export const submitPortalActionToFirestore = submitPortalActionToSupabase;
export const submitFgUpdateToFirestore = submitFgUpdateToSupabase;