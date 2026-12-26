/** Halaman mana yang dibuka, ditentukan dari alamat URL (sama dengan aturan di App). */
export type EntryRoute = 'portal' | 'booking' | 'fg' | 'root';

export function detectEntryRoute(): EntryRoute {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('fg') === '1') return 'fg';
    if (params.get('book') === '1' || params.get('booking') === '1') return 'booking';
    if (params.get('client_id') || params.get('order_id') || params.get('portal') === '1') return 'portal';
  } catch {
    // abaikan
  }
  return 'root';
}

/** Pindah halaman dengan memuat ulang (agar hanya kode halaman tujuan yang diunduh). */
export function goTo(search: string): void {
  window.location.assign(`${window.location.pathname}${search}`);
}
