import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { ClientBooking } from '../types';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive'];
/** Izin Google Calendar untuk membuat acara sesi foto & tugas RAW lalu mengundang FG. */
export const CALENDAR_SCOPES = ['https://www.googleapis.com/auth/calendar.events'];
export const GOOGLE_OAUTH_SCOPES = [...DRIVE_SCOPES, ...CALENDAR_SCOPES];

export const DEFAULT_MAIN_DRIVE_URL =
  '';
export const DEFAULT_ANNOUNCEMENT_TEMPLATE_URL =
  '';

const INDO_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

// Access token disimpan di memori; refresh token disimpan lokal untuk perpanjangan otomatis diam-diam
const REFRESH_TOKEN_KEY = 'bestari_google_refresh_token_v1';
const REFRESH_INTERVAL_MS = 45 * 60 * 1000; // Perpanjang otomatis tiap 45 menit (sebelum batas 60 menit Google)
const REFRESH_LEAD_MS = 10 * 60 * 1000;

let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;
let inflightRefresh: Promise<string | null> | null = null;

function readSavedRefreshToken(): string | null {
  try {
    const t = localStorage.getItem(REFRESH_TOKEN_KEY);
    return t && t.trim() ? t.trim() : null;
  } catch {
    return null;
  }
}

function saveRefreshToken(token?: string | null): void {
  if (!token || !token.trim()) return;
  try {
    localStorage.setItem(REFRESH_TOKEN_KEY, token.trim());
  } catch {
    /* ignore storage error */
  }
}

function clearSavedRefreshToken(): void {
  try {
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/** Perpanjang access_token Google secara diam-diam via /api/google/refresh tanpa perlu login ulang. */
export const refreshGoogleDriveToken = async (): Promise<string | null> => {
  if (!supabase) return null;
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    try {
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      if (!session?.user) return null;

      if (session.provider_refresh_token) {
        saveRefreshToken(session.provider_refresh_token);
      }
      const refreshToken = session.provider_refresh_token || readSavedRefreshToken();
      if (!refreshToken) return null;

      const res = await fetch('/api/google/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session.access_token ? { Authorization: `Bearer ${session.access_token}` } : {})
        },
        credentials: 'include',
        body: JSON.stringify({ refresh_token: refreshToken })
      }).catch(() => null);

      if (!res || !res.ok) return null;
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        access_token?: string;
        expires_in?: number;
      } | null;
      if (!body?.ok || !body.access_token) return null;

      cachedAccessToken = body.access_token;
      cachedTokenExpiresAt = Date.now() + Math.max(600, Number(body.expires_in) || 3600) * 1000;
      return cachedAccessToken;
    } catch {
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
};

export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  if (!supabase) {
    onAuthFailure?.();
    return () => {};
  }

  let activeUser: User | null = null;

  const ensureFreshToken = async (user: User) => {
    const fresh = await refreshGoogleDriveToken();
    if (fresh) {
      onAuthSuccess?.(user, fresh);
    } else if (!cachedAccessToken) {
      onAuthFailure?.();
    }
  };

  void supabase.auth.getSession().then(async ({ data }) => {
    const session = data.session;
    if (session?.provider_refresh_token) {
      saveRefreshToken(session.provider_refresh_token);
    }
    if (session?.user) {
      activeUser = session.user;
      if (session.provider_token) {
        cachedAccessToken = session.provider_token;
        cachedTokenExpiresAt = Date.now() + 55 * 60 * 1000;
        onAuthSuccess?.(session.user, session.provider_token);
      } else if (cachedAccessToken && Date.now() < cachedTokenExpiresAt - REFRESH_LEAD_MS) {
        onAuthSuccess?.(session.user, cachedAccessToken);
      } else {
        await ensureFreshToken(session.user);
      }
    } else {
      onAuthFailure?.();
    }
  });

  const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.provider_refresh_token) {
      saveRefreshToken(session.provider_refresh_token);
    }
    if (session?.user) {
      activeUser = session.user;
      if (session.provider_token) {
        cachedAccessToken = session.provider_token;
        cachedTokenExpiresAt = Date.now() + 55 * 60 * 1000;
        onAuthSuccess?.(session.user, session.provider_token);
      } else if (!cachedAccessToken || Date.now() >= cachedTokenExpiresAt - REFRESH_LEAD_MS) {
        void ensureFreshToken(session.user);
      }
    } else {
      activeUser = null;
      cachedAccessToken = null;
      cachedTokenExpiresAt = 0;
      clearSavedRefreshToken();
      onAuthFailure?.();
    }
  });

  // Perpanjang otomatis di background tiap 45 menit + saat tab aktif kembali (misal setelah laptop sleep)
  const intervalId = window.setInterval(() => {
    if (activeUser) {
      void ensureFreshToken(activeUser);
    }
  }, REFRESH_INTERVAL_MS);

  const onVisibility = () => {
    if (
      document.visibilityState === 'visible' &&
      activeUser &&
      (!cachedAccessToken || Date.now() >= cachedTokenExpiresAt - REFRESH_LEAD_MS)
    ) {
      void ensureFreshToken(activeUser);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    listener.subscription.unsubscribe();
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', onVisibility);
  };
};

export const googleDriveSignIn = async (
  options: { force?: boolean } = {}
): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  if (!supabase) {
    throw new Error('Supabase configuration is not set up yet.');
  }

  const { data: currentData } = await supabase.auth.getSession();
  if (currentData.session?.provider_refresh_token) {
    saveRefreshToken(currentData.session.provider_refresh_token);
  }
  // force: minta login ulang ke Google (token kedaluwarsa atau perlu izin Calendar baru)
  if (!options.force && currentData.session?.user) {
    if (currentData.session.provider_token) {
      cachedAccessToken = currentData.session.provider_token;
      cachedTokenExpiresAt = Date.now() + 55 * 60 * 1000;
      return {
        user: currentData.session.user,
        accessToken: cachedAccessToken
      };
    }
    const refreshed = await refreshGoogleDriveToken();
    if (refreshed) {
      return {
        user: currentData.session.user,
        accessToken: refreshed
      };
    }
  }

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

  if (error) {
    throw new Error(error.message || 'Failed to connect the Google Drive account.');
  }

  return null;
};

export const googleDriveSignOut = async () => {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  clearSavedRefreshToken();
};

export const getDriveAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const extractDriveFolderId = (folderUrl?: string): string | null => {
  if (!folderUrl) return null;
  const trimmed = folderUrl.trim();
  if (!trimmed) return null;

  const foldersMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (foldersMatch?.[1]) {
    return foldersMatch[1];
  }

  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) {
    return idParamMatch[1];
  }

  if (/^[a-zA-Z0-9_-]{18,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
};

export const isPlaceholderDriveFolder = (folderUrl?: string): boolean => {
  const folderId = extractDriveFolderId(folderUrl);
  if (!folderId) return true;
  return (
    folderId.startsWith('sample-') ||
    folderId.startsWith('analogi-placeholder-') ||
    folderId.startsWith('folder_')
  );
};

export interface ClientDrivePathParts {
  yearFolder: string;
  monthFolder: string;
  dateFolder: string;
  dateAlternates: string[];
  clientFolder: string;
  clientAlternates: string[];
  fullPath: string;
}

export function buildClientDrivePathParts(
  client: Pick<ClientBooking, 'client_name' | 'campus' | 'photo_date' | 'booking_date' | 'booking_year'>
): ClientDrivePathParts {
  const rawDate = (client.photo_date || client.booking_date || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(rawDate);

  let yearNum = client.booking_year || new Date().getFullYear();
  let monthNum = 1;
  let dayNum = 1;
  let hasExactDate = false;

  if (match) {
    yearNum = Number(match[1]);
    monthNum = Math.min(12, Math.max(1, Number(match[2])));
    dayNum = Math.min(31, Math.max(1, Number(match[3])));
    hasExactDate = true;
  }

  const monthName = INDO_MONTHS[monthNum - 1] || 'January';
  const yearFolder = String(yearNum);
  const monthFolder = `${monthNum}. ${monthName}`;
  const dayPadded = String(dayNum).padStart(2, '0');
  const dateFolder = hasExactDate ? `${dayPadded} ${monthName}` : 'Not Scheduled';
  const dateAlternates = hasExactDate
    ? [`${dayNum} ${monthName}`, `${dayPadded} ${monthName} ${yearFolder}`, dayPadded, String(dayNum)]
    : [];

  const rawName = (client.client_name || 'Client').trim();
  const nameWithGraduation = /graduation/i.test(rawName) ? rawName : `${rawName} Graduation`;
  const cleanCampus = (client.campus || 'Campus').trim();

  const clientFolder = `${nameWithGraduation} // ${cleanCampus}`;
  const clientAlternates = [`${rawName} // ${cleanCampus}`];

  return {
    yearFolder,
    monthFolder,
    dateFolder,
    dateAlternates,
    clientFolder,
    clientAlternates,
    fullPath: `${yearFolder} / ${monthFolder} / ${dateFolder} / ${clientFolder}`
  };
}

interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
}

async function listChildFolders(
  parentId: string,
  accessToken: string
): Promise<DriveFileEntry[]> {
  const query = encodeURIComponent(
    `'${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,mimeType,webViewLink)&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message || `Failed to read the Drive folder (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { files?: DriveFileEntry[] };
  return data.files || [];
}

async function listChildItems(
  parentId: string,
  accessToken: string
): Promise<DriveFileEntry[]> {
  const query = encodeURIComponent(`'${parentId}' in parents and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,mimeType,webViewLink)&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message || `Failed to read Drive folder contents (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { files?: DriveFileEntry[] };
  return data.files || [];
}

async function createDriveFolder(
  parentId: string,
  folderName: string,
  accessToken: string
): Promise<DriveFileEntry> {
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,webViewLink&supportsAllDrives=true',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId]
      })
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message || `Failed to create folder "${folderName}" (HTTP ${res.status}).`);
  }
  return (await res.json()) as DriveFileEntry;
}

// Mencegah folder kembar: dua proses yang membuat folder yang sama di waktu bersamaan
// (mis. terima booking + sinkron otomatis) memakai satu permintaan yang sama, dan folder yang
// baru dibuat diingat sebentar karena daftar isi Drive kadang belum langsung memuatnya.
const folderInFlight = new Map<string, Promise<{ folder: DriveFileEntry; created: boolean }>>();
const recentlyCreatedFolders = new Map<string, { folder: DriveFileEntry; at: number }>();
const RECENT_FOLDER_TTL_MS = 10 * 60 * 1000;

async function findOrCreateFolder(
  parentId: string,
  targetName: string,
  accessToken: string,
  alternateNames: string[] = []
): Promise<{ folder: DriveFileEntry; created: boolean }> {
  const candidates = [targetName, ...alternateNames].map(n => n.trim().toLowerCase());
  const lockKey = `${parentId}::${candidates[0]}`;

  for (const candidate of candidates) {
    const recent = recentlyCreatedFolders.get(`${parentId}::${candidate}`);
    if (recent && Date.now() - recent.at < RECENT_FOLDER_TTL_MS) {
      return { folder: recent.folder, created: false };
    }
  }

  const pending = folderInFlight.get(lockKey);
  if (pending) {
    const result = await pending;
    return { folder: result.folder, created: false };
  }

  const task = (async () => {
    const existing = await listChildFolders(parentId, accessToken);
    for (const candidate of candidates) {
      const match = existing.find(f => f.name.trim().toLowerCase() === candidate);
      if (match) {
        return { folder: match, created: false };
      }
    }
    const folder = await createDriveFolder(parentId, targetName, accessToken);
    recentlyCreatedFolders.set(lockKey, { folder, at: Date.now() });
    return { folder, created: true };
  })();

  folderInFlight.set(lockKey, task);
  try {
    return await task;
  } finally {
    folderInFlight.delete(lockKey);
  }
}

async function copyFileToFolder(
  sourceFileId: string,
  fileName: string,
  targetFolderId: string,
  accessToken: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${sourceFileId}/copy?supportsAllDrives=true`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: fileName,
        parents: [targetFolderId]
      })
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(
      err?.error?.message || `Failed to copy file "${fileName}" to the Announcement folder.`
    );
  }
}

async function mirrorFolderContents(
  sourceFolderId: string,
  targetFolderId: string,
  accessToken: string
): Promise<number> {
  const sourceItems = await listChildItems(sourceFolderId, accessToken);
  if (sourceItems.length === 0) return 0;

  const existingTargets = await listChildItems(targetFolderId, accessToken);
  const existingNames = new Set(existingTargets.map(item => item.name.trim().toLowerCase()));

  let copiedCount = 0;
  for (const item of sourceItems) {
    if (item.mimeType === 'application/vnd.google-apps.folder') {
      const { folder: nestedTarget } = await findOrCreateFolder(
        targetFolderId,
        item.name,
        accessToken
      );
      copiedCount += await mirrorFolderContents(item.id, nestedTarget.id, accessToken);
    } else if (!existingNames.has(item.name.trim().toLowerCase())) {
      await copyFileToFolder(item.id, item.name, targetFolderId, accessToken);
      copiedCount += 1;
    }
  }
  return copiedCount;
}

async function setDriveAnyonePermission(
  fileId: string,
  role: 'reader' | 'writer',
  accessToken: string
): Promise<void> {
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}/permissions?fields=permissions(id,type,role)&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );

  let existingId: string | null = null;
  if (listRes.ok) {
    const data = (await listRes.json()) as {
      permissions?: Array<{ id: string; type: string; role: string }>;
    };
    const match = (data.permissions || []).find(p => p.type === 'anyone');
    if (match) {
      if (match.role === role) return;
      existingId = match.id;
    }
  }

  if (existingId) {
    const patchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}/permissions/${existingId}?supportsAllDrives=true`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ role })
      }
    );
    if (patchRes.ok) return;
  }

  const postRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}/permissions?supportsAllDrives=true`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        type: 'anyone',
        role
      })
    }
  );

  if (!postRes.ok) {
    const err = await postRes.json().catch(() => null);
    throw new Error(
      err?.error?.message || `Failed to set Drive folder permissions (${role}, HTTP ${postRes.status}).`
    );
  }
}

export interface ProvisionClientDriveResult {
  ok: boolean;
  reason?: 'no_token' | 'invalid_config' | 'api_error';
  clientFolderId?: string;
  clientFolderUrl?: string;
  jpgFolderUrl?: string;
  editedFolderUrl?: string;
  announcementFolderUrl?: string;
  rawFolderUrl?: string;
  fullPath?: string;
  mirroredCount?: number;
  sessionSubfolders?: Array<{
    sessionNo: number;
    jpgId: string;
    jpgUrl: string;
    rawId: string;
    rawUrl: string;
  }>;
  errorMessage?: string;
}

export async function createStructuredClientDriveFolders({
  client,
  mainDriveUrl = DEFAULT_MAIN_DRIVE_URL,
  announcementTemplateUrl = DEFAULT_ANNOUNCEMENT_TEMPLATE_URL
}: {
  client: ClientBooking;
  mainDriveUrl?: string;
  announcementTemplateUrl?: string;
}): Promise<ProvisionClientDriveResult> {
  const accessToken = getDriveAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      reason: 'no_token',
      errorMessage: 'Google Drive account is not connected. Please Sign in with Google first.'
    };
  }

  const mainRootId = extractDriveFolderId(mainDriveUrl);
  if (!mainRootId) {
    return {
      ok: false,
      reason: 'invalid_config',
      errorMessage: 'Invalid Main Drive Root URL.'
    };
  }

  const announcementSourceId = extractDriveFolderId(announcementTemplateUrl);
  const parts = buildClientDrivePathParts(client);

  try {
    const { folder: yearFolder } = await findOrCreateFolder(
      mainRootId,
      parts.yearFolder,
      accessToken
    );

    const { folder: monthFolder } = await findOrCreateFolder(
      yearFolder.id,
      parts.monthFolder,
      accessToken
    );

    const { folder: dateFolder } = await findOrCreateFolder(
      monthFolder.id,
      parts.dateFolder,
      accessToken,
      parts.dateAlternates
    );

    const { folder: clientFolder } = await findOrCreateFolder(
      dateFolder.id,
      parts.clientFolder,
      accessToken,
      parts.clientAlternates
    );

    const { folder: jpgFolder } = await findOrCreateFolder(clientFolder.id, 'JPG', accessToken);
    const { folder: editedFolder } = await findOrCreateFolder(
      clientFolder.id,
      'Edited Photos',
      accessToken
    );
    const { folder: announcementFolder } = await findOrCreateFolder(
      clientFolder.id,
      'Announcement',
      accessToken
    );
    const { folder: rawFolder } = await findOrCreateFolder(clientFolder.id, 'RAW', accessToken);

    let mirroredCount = 0;
    if (announcementSourceId) {
      mirroredCount = await mirrorFolderContents(
        announcementSourceId,
        announcementFolder.id,
        accessToken
      );
    }

    // Folder induk diset Viewer agar izin tiap subfolder bisa diatur terpisah.
    // Saat awal dibuat: JPG, Edited Photos, Announcement, dan RAW berstatus Everyone Editor.
    await setDriveAnyonePermission(clientFolder.id, 'reader', accessToken);
    await Promise.all([
      setDriveAnyonePermission(jpgFolder.id, 'writer', accessToken),
      setDriveAnyonePermission(editedFolder.id, 'writer', accessToken),
      setDriveAnyonePermission(announcementFolder.id, 'writer', accessToken),
      setDriveAnyonePermission(rawFolder.id, 'writer', accessToken)
    ]);

    const toFolderUrl = (id: string, webViewLink?: string) =>
      webViewLink || `https://drive.google.com/drive/folders/${id}`;

    // Bila klien memiliki >1 sesi di hari yang sama, buat subfolder JPG 1, JPG 2, ... dan RAW 1, RAW 2, ...
    const sessionSubfolders: Array<{
      sessionNo: number;
      jpgId: string;
      jpgUrl: string;
      rawId: string;
      rawUrl: string;
    }> = [];
    if (Array.isArray(client.sessions) && client.sessions.length > 1) {
      for (const s of client.sessions) {
        const no = s.session_no;
        const { folder: jpgSub } = await findOrCreateFolder(jpgFolder.id, `JPG ${no}`, accessToken);
        const { folder: rawSub } = await findOrCreateFolder(rawFolder.id, `RAW ${no}`, accessToken);
        await Promise.all([
          setDriveAnyonePermission(jpgSub.id, 'writer', accessToken),
          setDriveAnyonePermission(rawSub.id, 'writer', accessToken)
        ]);
        sessionSubfolders.push({
          sessionNo: no,
          jpgId: jpgSub.id,
          jpgUrl: toFolderUrl(jpgSub.id, jpgSub.webViewLink),
          rawId: rawSub.id,
          rawUrl: toFolderUrl(rawSub.id, rawSub.webViewLink)
        });
      }
    }

    return {
      ok: true,
      clientFolderId: clientFolder.id,
      clientFolderUrl: toFolderUrl(clientFolder.id, clientFolder.webViewLink),
      jpgFolderUrl: toFolderUrl(jpgFolder.id, jpgFolder.webViewLink),
      editedFolderUrl: toFolderUrl(editedFolder.id, editedFolder.webViewLink),
      announcementFolderUrl: toFolderUrl(announcementFolder.id, announcementFolder.webViewLink),
      rawFolderUrl: toFolderUrl(rawFolder.id, rawFolder.webViewLink),
      fullPath: parts.fullPath,
      mirroredCount,
      sessionSubfolders: sessionSubfolders.length > 0 ? sessionSubfolders : undefined
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'api_error',
      fullPath: parts.fullPath,
      errorMessage:
        err instanceof Error
          ? err.message
          : 'An error occurred while creating the Google Drive folder structure.'
    };
  }
}

export interface MoveClientDriveResult {
  ok: boolean;
  moved?: boolean;
  reason?: 'no_token' | 'invalid_config' | 'no_folder' | 'api_error';
  fullPath?: string;
  clientFolderUrl?: string;
  errorMessage?: string;
}

/**
 * Memindahkan folder klien yang sudah ada (ID Drive & link tetap sama, seluruh isi JPG/Edited Photos/RAW/Announcement ikut terbawa)
 * ke path Tahun / Bulan / Tanggal terbaru saat tanggal sesi foto, nama klien, atau kampus berubah.
 */
export async function moveClientDriveFolderToDatePath({
  client,
  mainDriveUrl = DEFAULT_MAIN_DRIVE_URL
}: {
  client: Pick<
    ClientBooking,
    'client_name' | 'campus' | 'photo_date' | 'booking_date' | 'booking_year' | 'drive_folder_url'
  >;
  mainDriveUrl?: string;
}): Promise<MoveClientDriveResult> {
  const accessToken = getDriveAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      reason: 'no_token',
      errorMessage: 'Google Drive account is not connected.'
    };
  }

  if (!client.drive_folder_url || isPlaceholderDriveFolder(client.drive_folder_url)) {
    return {
      ok: false,
      reason: 'no_folder',
      errorMessage: 'The client\'s Drive folder hasn\'t been created yet.'
    };
  }

  const clientFolderId = extractDriveFolderId(client.drive_folder_url);
  const mainRootId = extractDriveFolderId(mainDriveUrl);
  if (!clientFolderId || !mainRootId) {
    return {
      ok: false,
      reason: 'invalid_config',
      errorMessage: 'The client Drive folder ID or Main Drive Root is not valid.'
    };
  }

  const parts = buildClientDrivePathParts(client);

  try {
    const metaRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        clientFolderId
      )}?fields=id,name,parents,webViewLink&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${accessToken}` }
      }
    );
    if (!metaRes.ok) {
      const errText = await metaRes.text();
      return {
        ok: false,
        reason: 'api_error',
        fullPath: parts.fullPath,
        errorMessage: `Failed to read the client folder in Drive (${metaRes.status}): ${errText.slice(0, 140)}`
      };
    }

    const meta = (await metaRes.json()) as {
      id: string;
      name?: string;
      parents?: string[];
      webViewLink?: string;
    };

    const { folder: yearFolder } = await findOrCreateFolder(
      mainRootId,
      parts.yearFolder,
      accessToken
    );
    const { folder: monthFolder } = await findOrCreateFolder(
      yearFolder.id,
      parts.monthFolder,
      accessToken
    );
    const { folder: dateFolder } = await findOrCreateFolder(
      monthFolder.id,
      parts.dateFolder,
      accessToken,
      parts.dateAlternates
    );

    const currentParents = Array.isArray(meta.parents) ? meta.parents : [];
    const parentsToRemove = currentParents.filter(pid => pid !== dateFolder.id);
    const needsAddParent = !currentParents.includes(dateFolder.id);
    const needsRename = (meta.name || '').trim() !== parts.clientFolder;

    if (!needsAddParent && parentsToRemove.length === 0 && !needsRename) {
      return {
        ok: true,
        moved: false,
        fullPath: parts.fullPath,
        clientFolderUrl: meta.webViewLink || client.drive_folder_url
      };
    }

    const query = new URLSearchParams({
      fields: 'id,name,parents,webViewLink',
      supportsAllDrives: 'true'
    });
    if (needsAddParent) query.set('addParents', dateFolder.id);
    if (parentsToRemove.length > 0) query.set('removeParents', parentsToRemove.join(','));

    const patchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        clientFolderId
      )}?${query.toString()}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(needsRename ? { name: parts.clientFolder } : {})
      }
    );

    if (!patchRes.ok) {
      const errText = await patchRes.text();
      return {
        ok: false,
        reason: 'api_error',
        fullPath: parts.fullPath,
        errorMessage: `Failed to move the Drive folder (${patchRes.status}): ${errText.slice(0, 140)}`
      };
    }

    const patched = (await patchRes.json()) as { webViewLink?: string };
    return {
      ok: true,
      moved: true,
      fullPath: parts.fullPath,
      clientFolderUrl: patched.webViewLink || meta.webViewLink || client.drive_folder_url
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'api_error',
      fullPath: parts.fullPath,
      errorMessage:
        err instanceof Error
          ? err.message
          : 'An error occurred while moving the Google Drive folder.'
    };
  }
}

/**
 * Dipanggil saat Admin masuk ke 03 Photo Gallery:
 * - Folder induk, JPG, Edited Photos, dan Announcement dikunci ke Everyone Viewer (View Only)
 * - Subfolder RAW tetap Everyone Editor agar tim FG bisa mengunggah file RAW pilihan klien
 */
export async function lockClientGallerySubfoldersToViewer(
  client: Pick<
    ClientBooking,
    | 'drive_folder_url'
    | 'drive_jpg_folder_url'
    | 'drive_edited_folder_url'
    | 'drive_announcement_folder_url'
    | 'drive_raw_folder_url'
  >
): Promise<{ ok: boolean; errorMessage?: string }> {
  const accessToken = getDriveAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      errorMessage: 'Google Drive account is not connected.'
    };
  }

  const clientFolderId = !isPlaceholderDriveFolder(client.drive_folder_url)
    ? extractDriveFolderId(client.drive_folder_url)
    : null;
  let jpgId = !isPlaceholderDriveFolder(client.drive_jpg_folder_url)
    ? extractDriveFolderId(client.drive_jpg_folder_url)
    : null;
  let editedId = !isPlaceholderDriveFolder(client.drive_edited_folder_url)
    ? extractDriveFolderId(client.drive_edited_folder_url)
    : null;
  let announcementId = !isPlaceholderDriveFolder(client.drive_announcement_folder_url)
    ? extractDriveFolderId(client.drive_announcement_folder_url)
    : null;
  let rawId = !isPlaceholderDriveFolder(client.drive_raw_folder_url)
    ? extractDriveFolderId(client.drive_raw_folder_url)
    : null;

  try {
    // Jika ada subfolder URL yang belum tersimpan di record klien, cari langsung di dalam folder induk
    if (clientFolderId && (!jpgId || !editedId || !announcementId || !rawId)) {
      const children = await listChildFolders(clientFolderId, accessToken);
      const findByNames = (names: string[]) =>
        children.find(f => names.includes(f.name.trim().toLowerCase()))?.id || null;

      jpgId = jpgId || findByNames(['jpg']);
      editedId = editedId || findByNames(['edited photos', 'edited files']);
      announcementId = announcementId || findByNames(['announcement']);
      rawId = rawId || findByNames(['raw']);
    }

    // Pastikan folder induk Viewer dulu sebelum mengatur subfolder
    if (clientFolderId) {
      await setDriveAnyonePermission(clientFolderId, 'reader', accessToken);
    }

    const tasks: Array<Promise<void>> = [];
    if (jpgId) tasks.push(setDriveAnyonePermission(jpgId, 'reader', accessToken));
    if (editedId) tasks.push(setDriveAnyonePermission(editedId, 'reader', accessToken));
    if (announcementId) tasks.push(setDriveAnyonePermission(announcementId, 'reader', accessToken));
    if (rawId) tasks.push(setDriveAnyonePermission(rawId, 'writer', accessToken));

    if (tasks.length === 0) {
      return {
        ok: false,
        errorMessage: 'The client Drive folder is not available yet or is still a placeholder.'
      };
    }

    await Promise.all(tasks);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      errorMessage:
        err instanceof Error ? err.message : 'Failed to update Google Drive folder permissions.'
    };
  }
}

export interface DriveUploadResult {
  ok: boolean;
  fileId?: string;
  webViewLink?: string;
  errorMessage?: string;
  reason?: 'no_token' | 'invalid_folder' | 'api_error';
}

export const uploadInvoicePdfToDriveFolder = async ({
  folderUrl,
  fileName,
  pdfBlob
}: {
  folderUrl?: string;
  fileName: string;
  pdfBlob: Blob;
}): Promise<DriveUploadResult> => {
  const accessToken = getDriveAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      reason: 'no_token',
      errorMessage: 'Google Drive account is not connected. Please Sign in with Google first.'
    };
  }

  const folderId = extractDriveFolderId(folderUrl);
  if (!folderId || isPlaceholderDriveFolder(folderUrl)) {
    return {
      ok: false,
      reason: 'invalid_folder',
      errorMessage:
        'The client\'s Google Drive folder link is still a placeholder / not created in Google Drive yet.'
    };
  }

  try {
    const metadata = {
      name: fileName,
      mimeType: 'application/pdf',
      parents: [folderId]
    };

    const boundary = `bestari_invoice_${Date.now()}`;
    const metadataPart =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/pdf\r\n\r\n`;
    const closingBoundary = `\r\n--${boundary}--`;

    const multipartBody = new Blob([metadataPart, pdfBlob, closingBoundary], {
      type: `multipart/related; boundary=${boundary}`
    });

    const response = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`
        },
        body: multipartBody
      }
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      const message =
        errorData?.error?.message || `Failed to upload the invoice to Drive (HTTP ${response.status}).`;
      return {
        ok: false,
        reason: 'api_error',
        errorMessage: message
      };
    }

    const uploaded = (await response.json()) as {
      id: string;
      name: string;
      webViewLink?: string;
    };

    return {
      ok: true,
      fileId: uploaded.id,
      webViewLink:
        uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'api_error',
      errorMessage:
        err instanceof Error ? err.message : 'A network error occurred while uploading to Drive.'
    };
  }
};

export interface DriveGalleryPhoto {
  id: string;
  name: string;
  code: string;
  mimeType: string;
  webViewLink?: string;
  thumbnailLink?: string;
}

export const listDriveFolderImages = async (
  folderUrl?: string
): Promise<{
  ok: boolean;
  reason?: 'no_token' | 'invalid_folder' | 'api_error';
  photos: DriveGalleryPhoto[];
  errorMessage?: string;
}> => {
  const accessToken = getDriveAccessToken();
  const publicApiKey = (
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_GOOGLE_API_KEY || ''
  ).trim();

  if (!accessToken && !publicApiKey) {
    return { ok: false, reason: 'no_token', photos: [] };
  }

  const folderId = extractDriveFolderId(folderUrl);
  if (!folderId || isPlaceholderDriveFolder(folderUrl)) {
    return { ok: false, reason: 'invalid_folder', photos: [] };
  }

  try {
    const query = encodeURIComponent(
      `'${folderId}' in parents and mimeType contains 'image/' and trashed=false`
    );
    const MAX_GALLERY_PHOTOS = 1500;
    const allFiles: DriveGalleryPhoto[] = [];
    let pageToken: string | undefined;

    do {
      const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const baseUrl = `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=name&fields=nextPageToken,files(id,name,mimeType,webViewLink,thumbnailLink)&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true${tokenParam}`;
      const url = accessToken ? baseUrl : `${baseUrl}&key=${encodeURIComponent(publicApiKey)}`;
      const res = await fetch(
        url,
        accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined
      );

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        return {
          ok: false,
          reason: 'api_error',
          photos: [],
          errorMessage: err?.error?.message || `Failed to load Drive photos (HTTP ${res.status}).`
        };
      }

      const data = (await res.json()) as {
        files?: DriveGalleryPhoto[];
        nextPageToken?: string;
      };
      if (Array.isArray(data.files)) {
        for (const f of data.files) {
          allFiles.push({
            ...f,
            code: f.name.replace(/\.[^.]+$/, '')
          });
          if (allFiles.length >= MAX_GALLERY_PHOTOS) break;
        }
      }
      pageToken = allFiles.length < MAX_GALLERY_PHOTOS ? data.nextPageToken : undefined;
    } while (pageToken);

    return { ok: true, photos: allFiles };
  } catch (err) {
    return {
      ok: false,
      reason: 'api_error',
      photos: [],
      errorMessage:
        err instanceof Error ? err.message : 'A network error occurred while reading the Drive gallery.'
    };
  }
};

export const fetchDriveImageBlobUrl = async (fileId: string): Promise<string | null> => {
  const accessToken = getDriveAccessToken();
  if (!accessToken || !fileId) return null;
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${accessToken}` }
      }
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
};


// ============================================================================
// Pengecekan folder RAW (dipakai otomatisasi FG)
// ============================================================================

export class GoogleApiError extends Error {
  status: number;
  reason?: string;
  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

/** Cari ID subfolder klien (mis. RAW) dari URL tersimpan, atau dari nama subfolder di folder induk. */
export async function resolveClientSubfolderId(
  client: Pick<ClientBooking, 'drive_folder_url'> & { subfolderUrl?: string },
  subfolderNames: string[]
): Promise<string | null> {
  const direct = !isPlaceholderDriveFolder(client.subfolderUrl)
    ? extractDriveFolderId(client.subfolderUrl)
    : null;
  if (direct) return direct;
  const accessToken = getDriveAccessToken();
  const parentId = !isPlaceholderDriveFolder(client.drive_folder_url)
    ? extractDriveFolderId(client.drive_folder_url)
    : null;
  if (!accessToken || !parentId) return null;
  const children = await listChildFolders(parentId, accessToken);
  const wanted = subfolderNames.map(n => n.trim().toLowerCase());
  return children.find(f => wanted.includes(f.name.trim().toLowerCase()))?.id || null;
}

/** Semua nama file (bukan folder) di satu folder Drive, termasuk halaman berikutnya. */
export async function listDriveFolderFileNames(folderId: string): Promise<string[]> {
  const accessToken = getDriveAccessToken();
  if (!accessToken) throw new GoogleApiError('Google Drive account is not connected.', 401);
  const names: string[] = [];
  let pageToken = '';
  for (let page = 0; page < 20; page++) {
    const query = encodeURIComponent(
      `'${folderId}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed=false`
    );
    const url =
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=nextPageToken,files(name)` +
      `&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new GoogleApiError(
        err?.error?.message || `Failed to read the RAW folder (HTTP ${res.status}).`,
        res.status,
        err?.error?.errors?.[0]?.reason
      );
    }
    const data = (await res.json()) as { files?: Array<{ name: string }>; nextPageToken?: string };
    (data.files || []).forEach(f => names.push(f.name));
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return names;
}

/** Pastikan subfolder JPG 1, JPG 2, ... dan RAW 1, RAW 2, ... tersedia untuk klien multi-sesi. */
export async function ensureMultiSessionDriveSubfolders(
  client: Pick<ClientBooking, 'drive_folder_url' | 'drive_jpg_folder_url' | 'drive_raw_folder_url' | 'sessions'>
): Promise<
  Array<{
    sessionNo: number;
    jpgId: string;
    jpgUrl: string;
    rawId: string;
    rawUrl: string;
  }>
> {
  const accessToken = getDriveAccessToken();
  if (!accessToken || !Array.isArray(client.sessions) || client.sessions.length <= 1) return [];

  const jpgRootId = await resolveClientSubfolderId(
    { drive_folder_url: client.drive_folder_url, subfolderUrl: client.drive_jpg_folder_url },
    ['jpg', 'raw / jpg']
  );
  const rawRootId = await resolveClientSubfolderId(
    { drive_folder_url: client.drive_folder_url, subfolderUrl: client.drive_raw_folder_url },
    ['raw']
  );
  if (!jpgRootId || !rawRootId) return [];

  const toFolderUrl = (id: string, webViewLink?: string) =>
    webViewLink || `https://drive.google.com/drive/folders/${id}`;

  const out: Array<{
    sessionNo: number;
    jpgId: string;
    jpgUrl: string;
    rawId: string;
    rawUrl: string;
  }> = [];

  for (const s of client.sessions) {
    const no = s.session_no;
    const { folder: jpgSub } = await findOrCreateFolder(jpgRootId, `JPG ${no}`, accessToken);
    const { folder: rawSub } = await findOrCreateFolder(rawRootId, `RAW ${no}`, accessToken);
    await Promise.all([
      setDriveAnyonePermission(jpgSub.id, 'writer', accessToken),
      setDriveAnyonePermission(rawSub.id, 'writer', accessToken)
    ]);
    out.push({
      sessionNo: no,
      jpgId: jpgSub.id,
      jpgUrl: toFolderUrl(jpgSub.id, jpgSub.webViewLink),
      rawId: rawSub.id,
      rawUrl: toFolderUrl(rawSub.id, rawSub.webViewLink)
    });
  }

  return out;
}
