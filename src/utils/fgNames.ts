// Nama fotografer (FG):
// - "kunci" = nama yang tersimpan di data klien. Biasanya sama dengan nama yang diketik admin.
//   Bila ada dua FG dengan nama sama, FG berikutnya disimpan sebagai "Nama (email)" agar tetap unik.
// - nama tampil = kunci tanpa "(email)". Inilah yang dilihat klien (chat WA, Portal Klien) dan FG (Calendar).
// - julukan = catatan khusus admin untuk membedakan FG bernama sama. Tidak pernah terlihat klien/FG.

import type { PhotographerProfiles } from '../types';

const EMAIL_SUFFIX = /\s*\(([^()]*@[^()]*)\)\s*$/;

/** "Ilham Ramdhani (ilham@x.com)" -> "Ilham Ramdhani" */
export function fgDisplayName(key?: string): string {
  return (key || '').replace(EMAIL_SUFFIX, '').trim();
}

/** Email yang tertempel di kunci, bila ada. */
export function fgKeyEmail(key?: string): string | null {
  const m = (key || '').match(EMAIL_SUFFIX);
  return m ? m[1].trim().toLowerCase() : null;
}

/**
 * Kunci untuk FG baru / FG yang diedit.
 * Bila nama sudah dipakai FG lain, kunci menjadi "Nama (email)". Null bila email wajib tetapi kosong.
 */
export function buildFgKey(
  name: string,
  email: string | undefined,
  existingKeys: string[],
  selfKey?: string
): { key: string | null; duplicate: boolean } {
  const clean = name.trim().replace(/\s+/g, ' ');
  const others = existingKeys.filter(k => k !== selfKey);
  const duplicate = others.some(k => fgDisplayName(k).toLowerCase() === clean.toLowerCase());
  if (!duplicate) return { key: clean, duplicate: false };
  const mail = (email || '').trim().toLowerCase();
  if (!mail) return { key: null, duplicate: true };
  return { key: `${clean} (${mail})`, duplicate: true };
}

// Daftar julukan terkini (diisi store admin) agar label dropdown bisa menampilkan "Nama · Julukan".
let nicknameRegistry: Record<string, string> = {};

export function setFgNicknameRegistry(profiles: PhotographerProfiles): void {
  const next: Record<string, string> = {};
  for (const [key, p] of Object.entries(profiles || {})) {
    const nick = p?.nickname?.trim();
    if (nick) next[key] = nick;
  }
  nicknameRegistry = next;
}

/** Label untuk admin: "Ilham Ramdhani · Kopral" (julukan hanya terlihat admin). */
export function fgAdminLabel(key?: string): string {
  const k = (key || '').trim();
  const nick = nicknameRegistry[k];
  const base = fgDisplayName(k) || k;
  if (nick) return `${base} · ${nick}`;
  const mail = fgKeyEmail(k);
  return mail ? `${base} (${mail})` : base;
}
