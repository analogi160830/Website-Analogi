import { getDriveAccessToken } from './googleDriveAuth';

/**
 * Folder backup dibuat otomatis di My Drive akun Google admin dengan nama di bawah
 * (dicari dulu; bila belum ada, dibuat). ID-nya disimpan di browser ini.
 */
export const BACKUP_FOLDER_NAME = 'Analogi Pict Backups';
const FOLDER_KEY = 'analogi_backup_folder_id';

export const getBackupFolderUrl = (): string => {
  try {
    const id = localStorage.getItem(FOLDER_KEY);
    if (id) return `https://drive.google.com/drive/folders/${id}`;
  } catch {
    /* abaikan */
  }
  return 'https://drive.google.com/drive/my-drive';
};

const ensureBackupFolder = async (token: string): Promise<string> => {
  try {
    const cached = localStorage.getItem(FOLDER_KEY);
    if (cached) return cached;
  } catch {
    /* abaikan */
  }
  const q = encodeURIComponent(
    `name='${BACKUP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false and 'root' in parents`
  );
  const found = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&pageSize=1`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (found.ok) {
    const data = (await found.json()) as { files?: Array<{ id: string }> };
    const id = data.files?.[0]?.id;
    if (id) {
      try { localStorage.setItem(FOLDER_KEY, id); } catch { /* abaikan */ }
      return id;
    }
  }
  const created = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: BACKUP_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' })
  });
  if (!created.ok) throw new Error(`Could not create the backup folder (HTTP ${created.status}).`);
  const { id } = (await created.json()) as { id: string };
  try { localStorage.setItem(FOLDER_KEY, id); } catch { /* abaikan */ }
  return id;
};

const LAST_KEY = 'analogi_last_drive_backup';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface BackupResult {
  ok: boolean;
  message: string;
  skipped?: boolean;
}

export const getLastBackupAt = (): Date | null => {
  try {
    const raw = localStorage.getItem(LAST_KEY);
    if (!raw) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
};

export const isWeeklyBackupDue = (): boolean => {
  const last = getLastBackupAt();
  return !last || Date.now() - last.getTime() >= WEEK_MS;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Contoh: Backup-AnalogiPict_23-Dec-2026_09.05 */
export const buildBackupFileBase = (d: Date = new Date()): string =>
  `Backup-AnalogiPict_${pad(d.getDate())}-${BULAN[d.getMonth()]}-${d.getFullYear()}_${pad(d.getHours())}.${pad(d.getMinutes())}`;

const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export const buildClientsCsv = (clients: any[]): string => {
  const headers = [
    'Order ID', 'ID Portal', 'PIN Portal', 'Year', 'Status', 'Booking Date', 'Photo Session Date', 'Session Time',
    'Region', 'Package', 'Edit Quota', 'Total Bill', 'Paid', 'Payment Status', 'Client Name',
    'Campus', 'Photographer', 'WhatsApp', 'Instagram', 'Link Drive', 'Add-on', 'Photos Selected', 'Notes'
  ];
  const sorted = [...clients].sort(
    (a, b) =>
      (a.booking_year || 0) - (b.booking_year || 0) ||
      String(a.photo_date || '').localeCompare(String(b.photo_date || ''))
  );
  const rows = sorted.map(c => [
    c.order_id, c.client_id_display, c.portal_pin_display || '', c.booking_year, c.status, c.booking_date,
    c.photo_date, c.session_time, String(c.region_id || '').toUpperCase(), c.package_name, c.edit_quota,
    c.total_price || c.package_price, c.paid_amount, c.payment_status, c.client_name, c.campus,
    c.photographer, c.phone, c.instagram || '', c.drive_folder_url || '',
    (c.selected_addons || []).join('; '), (c.selected_photo_ids || []).join('; '), c.notes || ''
  ]);
  return '﻿' + [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\n');
};

const uploadTextFile = async (
  token: string,
  folderId: string,
  fileName: string,
  mimeType: string,
  content: string
): Promise<{ ok: boolean; error?: string }> => {
  const boundary = `bestari_backup_${Date.now()}`;
  const meta = JSON.stringify({ name: fileName, mimeType, parents: [folderId] });
  const body = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`,
      `--${boundary}\r\nContent-Type: ${mimeType}; charset=UTF-8\r\n\r\n`,
      content,
      `\r\n--${boundary}--`
    ],
    { type: `multipart/related; boundary=${boundary}` }
  );
  try {
    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id&supportsAllDrives=true',
      { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.error?.message || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network problem' };
  }
};

let running = false;

/** Mengunggah CSV + JSON ke folder backup Google Drive. Nama file memuat tanggal backup. */
export const runDriveBackup = async (payload: any): Promise<BackupResult> => {
  if (running) return { ok: false, skipped: true, message: 'Backup is in progress.' };
  const token = getDriveAccessToken();
  if (!token) {
    return { ok: false, message: 'Google Drive is not connected. Click “Sign in with Google” first, then try again.' };
  }
  running = true;
  try {
    const now = new Date();
    const base = buildBackupFileBase(now);
    const csv = buildClientsCsv(payload?.clients || []);
    const json = JSON.stringify(
      {
        export_version: '2027.1',
        generated_at: now.toISOString(),
        business: 'ANALOGI PICT (#YouDidItLetsFrameIt)',
        data: payload
      },
      null,
      2
    );
    let folderId: string;
    try {
      folderId = await ensureBackupFolder(token);
    } catch (e) {
      return { ok: false, message: `Backup failed: ${e instanceof Error ? e.message : 'folder error'}` };
    }
    const r1 = await uploadTextFile(token, folderId, `${base}.csv`, 'text/csv', csv);
    if (!r1.ok) return { ok: false, message: `Backup failed: ${r1.error}` };
    const r2 = await uploadTextFile(token, folderId, `${base}.json`, 'application/json', json);
    if (!r2.ok) return { ok: false, message: `CSV uploaded, JSON failed: ${r2.error}` };
    try {
      localStorage.setItem(LAST_KEY, now.toISOString());
    } catch {
      /* abaikan */
    }
    return { ok: true, message: `Backup saved to Google Drive: ${base} (.csv & .json)` };
  } finally {
    running = false;
  }
};
