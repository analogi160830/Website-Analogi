/**
 * ANALOGI PICT — SAMPLE DATA
 * ------------------------------------------------------------------
 * 15 contoh klien + 3 booking request, dibuat relatif terhadap tanggal
 * hari ini supaya dashboard langsung "hidup" (ada sesi hari ini,
 * deadline editing, dsb). Semua nama, nomor, dan harga adalah CONTOH.
 *
 * Hapus semua data contoh lewat: Settings → Backup & Reset → "Clear All Data".
 */
import type {
  ClientBooking,
  BookingRequest,
  Transaction,
  AddOnItem,
  ActivityLogItem,
  PackagePlan,
  SystemNotification,
  AdminOperator
} from '../types/index.ts';

const SAMPLE_YEAR = new Date().getFullYear();

/** Tanggal lokal YYYY-MM-DD, digeser n hari dari hari ini. */
function dayOffset(n: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isoOffset(n: number, hour = 9): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function orderIdFor(seq: number, bookingDate: string): string {
  const [y, m, d] = bookingDate.split('-');
  return `AP${String(seq).padStart(3, '0')}-${d}${m}${y.slice(-2)}`;
}

function samplePin(seq: number): string {
  // PIN contoh tetap (supaya bisa dicoba di portal). Booking baru memakai PIN acak.
  return String(10000 + ((seq * 48271) % 89999)).slice(0, 5);
}

export const ADMIN_OPERATORS: AdminOperator[] = [
  { id: 'ADM-001', name: 'Analogi Admin', role: 'Lead Admin' }
];

export const SAMPLE_PHOTOGRAPHERS = ['Photographer A', 'Photographer B', 'Photographer C'];

// ---------------------------------------------------------------- Packages
// Harga & isi paket = PLACEHOLDER. Ubah di Settings → Photography Packages.
const pkg = (
  region: 'malang' | 'surabaya',
  key: string,
  name: string,
  price: number,
  edit_quota: number,
  description: string
): PackagePlan => ({
  id: `${region === 'malang' ? 'mlg' : 'sby'}-${key}`,
  region,
  year: SAMPLE_YEAR,
  name,
  price,
  edit_quota,
  description,
  is_active: true
});

export const INITIAL_PACKAGES: PackagePlan[] = [
  pkg('malang', 'petite', 'Petite', 275000, 15, '15 edited photos, full raw JPG gallery, 1-hour solo portrait session'),
  pkg('malang', 'signature', 'Signature', 325000, 30, '30 edited photos, solo & family coverage, 1.5-hour session'),
  pkg('malang', 'grand', 'Grand', 395000, 40, '40 edited photos, full graduation storytelling, 2-hour session'),
  pkg('malang', 'duo', 'Duo (Couple)', 395000, 30, '30 edited photos for a couple or best-friend graduation'),
  pkg('malang', 'circle', 'Circle (Group 3–5)', 500000, 30, '30 edited photos for a group of 3–5 graduates'),
  pkg('malang', 'golden', 'Golden Hour', 350000, 25, '25 edited photos, soft sunset session around 16:30–18:00'),
  pkg('malang', 'reel', 'Photo + Reel', 550000, 20, '20 edited photos + 60-second cinematic graduation reel'),

  pkg('surabaya', 'petite', 'Petite', 300000, 15, '15 edited photos, full raw JPG gallery, 1-hour solo portrait session'),
  pkg('surabaya', 'signature', 'Signature', 350000, 30, '30 edited photos, solo & family coverage, 1.5-hour session'),
  pkg('surabaya', 'grand', 'Grand', 425000, 40, '40 edited photos, full graduation storytelling, 2-hour session'),
  pkg('surabaya', 'duo', 'Duo (Couple)', 425000, 30, '30 edited photos for a couple or best-friend graduation'),
  pkg('surabaya', 'circle', 'Circle (Group 3–5)', 525000, 30, '30 edited photos for a group of 3–5 graduates'),
  pkg('surabaya', 'golden', 'Golden Hour', 375000, 25, '25 edited photos, soft sunset session around 16:30–18:00'),
  pkg('surabaya', 'reel', 'Photo + Reel', 575000, 20, '20 edited photos + 60-second cinematic graduation reel')
];

export const INITIAL_ADDONS: AddOnItem[] = [
  { id: 'addon-edit15', name: 'Extra Edit 15 Photos', price: 50000, edit_quota_addition: 15, requires_approval: false, description: 'Adds 15 professionally retouched photos to your edit quota.' },
  { id: 'addon-time-mlg', name: 'Extra Time 30 Minutes (Malang)', price: 150000, requires_approval: true, description: 'Extends the photo session by 30 minutes (subject to photographer availability).' },
  { id: 'addon-time-sby', name: 'Extra Time 30 Minutes (Surabaya)', price: 175000, requires_approval: true, description: 'Extends the photo session by 30 minutes (subject to photographer availability).' },
  { id: 'addon-sameday', name: 'Same Day Edit', price: 75000, requires_approval: true, description: 'Express editing finished on the same day for 10 selected photos.' }
];

// ----------------------------------------------------------------- Clients
interface Seed {
  name: string;
  campus: string;
  region: 'malang' | 'surabaya';
  pkgKey: string;
  location: string;
  time: string;
  photoOffset: number; // hari dari hari ini
  bookedOffset: number; // hari dari hari ini (negatif = lampau)
  status: ClientBooking['status'];
  paid: 'DP' | 'PAID';
  fg: string | null;
  phone: string;
  notes?: string;
  rating?: number;
  comment?: string;
}

const SEEDS: Seed[] = [
  { name: 'Alya Putri Rahmadani', campus: 'Universitas Brawijaya', region: 'malang', pkgKey: 'grand', location: 'Rectorate Building UB', time: '07:30 - 09:30', photoOffset: -34, bookedOffset: -60, status: 'completed', paid: 'PAID', fg: 'Photographer A', phone: '081230000001', rating: 5, comment: 'The photographer was so patient and the colors are beautiful. Thank you!' },
  { name: 'Raka Aditya Pratama', campus: 'Universitas Negeri Malang', region: 'malang', pkgKey: 'signature', location: 'Graha Cakrawala UM', time: '15:30 - 17:00', photoOffset: -28, bookedOffset: -55, status: 'completed', paid: 'PAID', fg: 'Photographer B', phone: '081230000002', rating: 4, comment: 'Great results, delivery was right on time.' },
  { name: 'Nabila Khairunnisa', campus: 'Universitas Airlangga', region: 'surabaya', pkgKey: 'duo', location: 'Campus C UNAIR Garden', time: '08:00 - 09:30', photoOffset: -20, bookedOffset: -48, status: 'final_access', paid: 'PAID', fg: 'Photographer C', phone: '081230000003' },
  { name: 'Dimas Arya Wicaksono', campus: 'Institut Teknologi Sepuluh Nopember', region: 'surabaya', pkgKey: 'signature', location: 'ITS Research Center', time: '13:00 - 14:30', photoOffset: -16, bookedOffset: -45, status: 'editing', paid: 'PAID', fg: 'Photographer C', phone: '081230000004', notes: 'Prefers a warm, cinematic tone.' },
  { name: 'Salsabila Azzahra', campus: 'Universitas Muhammadiyah Malang', region: 'malang', pkgKey: 'grand', location: 'UMM Dome', time: '09:00 - 11:00', photoOffset: -14, bookedOffset: -40, status: 'editing', paid: 'PAID', fg: 'Photographer A', phone: '081230000005' },
  { name: 'Fajar Maulana Hakim', campus: 'Politeknik Negeri Malang', region: 'malang', pkgKey: 'petite', location: 'Polinema Main Gate', time: '10:00 - 11:00', photoOffset: -9, bookedOffset: -33, status: 'selection_pending', paid: 'DP', fg: 'Photographer B', phone: '081230000006' },
  { name: 'Citra Ayu Lestari', campus: 'Universitas Negeri Surabaya', region: 'surabaya', pkgKey: 'golden', location: 'UNESA Lidah Wetan Lake', time: '16:30 - 18:00', photoOffset: -6, bookedOffset: -30, status: 'selection_pending', paid: 'DP', fg: 'Photographer C', phone: '081230000007' },
  { name: 'Kevin Santoso & Maria Angelina', campus: 'Universitas Brawijaya', region: 'malang', pkgKey: 'duo', location: 'UB Library Garden', time: '07:00 - 08:30', photoOffset: -2, bookedOffset: -26, status: 'photo_session', paid: 'DP', fg: 'Photographer A', phone: '081230000008', notes: 'Couple session, bring a bouquet prop.' },
  { name: 'Annisa Nur Fadhilah', campus: 'UIN Maulana Malik Ibrahim Malang', region: 'malang', pkgKey: 'signature', location: 'UIN Central Mosque Courtyard', time: '08:30 - 10:00', photoOffset: 0, bookedOffset: -24, status: 'confirmed', paid: 'PAID', fg: 'Photographer B', phone: '081230000009' },
  { name: 'Bagas Prakoso', campus: 'UPN Veteran Jawa Timur', region: 'surabaya', pkgKey: 'circle', location: 'UPN Giri Loka Hall', time: '13:00 - 14:30', photoOffset: 0, bookedOffset: -21, status: 'confirmed', paid: 'DP', fg: 'Photographer C', phone: '081230000010', notes: 'Group of 4 friends from the same faculty.' },
  { name: 'Putri Maharani Sekar', campus: 'Universitas Negeri Malang', region: 'malang', pkgKey: 'golden', location: 'UM Rectorate Lawn', time: '16:00 - 17:30', photoOffset: 0, bookedOffset: -19, status: 'confirmed', paid: 'DP', fg: null, phone: '081230000011' },
  { name: 'Rizky Ramadhan', campus: 'UIN Sunan Ampel Surabaya', region: 'surabaya', pkgKey: 'petite', location: 'UINSA Twin Towers', time: '09:00 - 10:00', photoOffset: 3, bookedOffset: -15, status: 'confirmed', paid: 'DP', fg: 'Photographer C', phone: '081230000012' },
  { name: 'Shafira Dewi Anggraini', campus: 'Universitas Brawijaya', region: 'malang', pkgKey: 'reel', location: 'FEB UB Building', time: '08:00 - 10:00', photoOffset: 6, bookedOffset: -12, status: 'confirmed', paid: 'DP', fg: null, phone: '081230000013', notes: 'Wants a short reel for Instagram.' },
  { name: 'Yoga Firmansyah', campus: 'Institut Teknologi Sepuluh Nopember', region: 'surabaya', pkgKey: 'grand', location: 'ITS Rectorate Tower', time: '15:00 - 17:00', photoOffset: 10, bookedOffset: -8, status: 'confirmed', paid: 'DP', fg: 'Photographer B', phone: '081230000014' },
  { name: 'Larasati Kusuma', campus: 'Universitas Muhammadiyah Malang', region: 'malang', pkgKey: 'signature', location: 'UMM Campus III Garden', time: '07:30 - 09:00', photoOffset: 14, bookedOffset: -5, status: 'confirmed', paid: 'DP', fg: null, phone: '081230000015' }
];

function buildClients(): ClientBooking[] {
  return SEEDS.map((s, i) => {
    const seq = i + 1;
    const plan = INITIAL_PACKAGES.find(p => p.id === `${s.region === 'malang' ? 'mlg' : 'sby'}-${s.pkgKey}`)!;
    const bookingDate = dayOffset(s.bookedOffset);
    const photoDate = dayOffset(s.photoOffset);
    const orderId = orderIdFor(seq, bookingDate);
    const pin = samplePin(seq);
    const afterSession = ['file_uploaded', 'selection_pending', 'selection_submitted', 'editing', 'final_access', 'completed'].includes(s.status);
    const selectionDone = ['editing', 'final_access', 'completed'].includes(s.status);
    const selectedIds = selectionDone
      ? Array.from({ length: plan.edit_quota }, (_, k) => `AP-${String(100 + k * 3).padStart(3, '0')}`)
      : [];
    const selectionAt = selectionDone ? isoOffset(s.photoOffset + 3, 20) : undefined;
    const client: ClientBooking = {
      id: `c-${String(seq).padStart(3, '0')}`,
      order_id: orderId,
      client_id_display: String(seq).padStart(3, '0'),
      booking_year: SAMPLE_YEAR,
      booking_sequence: seq,
      status: s.status,
      booking_date: bookingDate,
      photo_date: photoDate,
      session_time: s.time,
      region_id: s.region,
      package_id: plan.id,
      package_name: plan.name,
      package_price: plan.price,
      total_price: plan.price,
      selected_addons: [],
      client_name: s.name,
      campus: s.campus,
      photo_location: s.location,
      photographer: s.fg || 'Unassigned',
      phone: s.phone,
      instagram: '',
      payment_status: s.paid,
      paid_amount: s.paid === 'PAID' ? plan.price : 100000,
      file_uploaded: afterSession,
      selection_submitted: selectionDone,
      editing_finished: ['final_access', 'completed'].includes(s.status),
      notes: s.notes || '',
      drive_folder_url: `https://drive.google.com/drive/folders/sample-analogi-${seq}`,
      edit_quota: plan.edit_quota,
      selected_photos_count: selectedIds.length,
      selected_photo_ids: selectedIds,
      selection_submitted_at: selectionAt,
      selection_deadline: afterSession ? dayOffset(s.photoOffset + 5) : undefined,
      editing_deadline: selectionDone ? dayOffset(s.photoOffset + 13) : undefined,
      final_access_expires_at:
        s.status === 'final_access' ? dayOffset(s.photoOffset + 25) : undefined,
      portal_pin_hash: `sample_${pin}`,
      portal_pin_display: pin,
      unique_token: `tok_sample_${seq}_${pin}`,
      feedback_rating: s.rating,
      feedback_comment: s.comment,
      created_at: isoOffset(s.bookedOffset, 9),
      updated_at: isoOffset(Math.min(0, s.photoOffset), 10)
    };
    return client;
  });
}

export const INITIAL_CLIENTS: ClientBooking[] = buildClients();

/** Tidak dipakai lagi (dulu 25 klien contoh tambahan). */
export const SAMPLE_25_CLIENTS: ClientBooking[] = [];

// ---------------------------------------------------------------- Requests
export const INITIAL_REQUESTS: BookingRequest[] = [
  {
    id: 'req-sample-1',
    client_name: 'Melati Kurniasari',
    phone: '081230000101',
    campus: 'Universitas Brawijaya',
    region: 'malang',
    package_id: 'mlg-petite',
    package_name: 'Petite',
    package_price: 275000,
    total_price: 325000,
    selected_addons: ['Extra Edit 15 Photos'],
    photo_date: dayOffset(18),
    session_time: '08:00 - 09:00',
    photo_location: 'FISIP UB Building',
    notes: 'Would love a few photos with my parents.',
    status: 'pending_dp',
    created_at: isoOffset(-1, 11),
    expires_at: isoOffset(2, 11),
    dp_verified: false,
    warning_duplicate: false
  },
  {
    id: 'req-sample-2',
    client_name: 'Arief Budiman',
    phone: '081230000102',
    campus: 'Universitas Airlangga',
    region: 'surabaya',
    package_id: 'sby-signature',
    package_name: 'Signature',
    package_price: 350000,
    total_price: 350000,
    selected_addons: [],
    photo_date: dayOffset(21),
    session_time: '15:30 - 17:00',
    photo_location: 'UNAIR Campus B',
    status: 'new',
    created_at: isoOffset(0, 8),
    expires_at: isoOffset(3, 8),
    dp_verified: false,
    warning_duplicate: false
  },
  {
    id: 'req-sample-3',
    client_name: 'Dewi Sartika Ningrum',
    phone: '081230000103',
    campus: 'Universitas Negeri Malang',
    region: 'malang',
    package_id: 'mlg-golden',
    package_name: 'Golden Hour',
    package_price: 350000,
    total_price: 350000,
    selected_addons: [],
    photo_date: dayOffset(25),
    session_time: '16:30 - 18:00',
    photo_location: 'UM Sports Center',
    status: 'new',
    created_at: isoOffset(0, 10),
    expires_at: isoOffset(3, 10),
    dp_verified: false,
    warning_duplicate: false
  }
];

// ------------------------------------------------------------ Transactions
function buildTransactions(): Transaction[] {
  const txs: Transaction[] = [];
  INITIAL_CLIENTS.forEach((c, i) => {
    txs.push({
      id: `tx-sample-dp-${i + 1}`,
      date: c.booking_date,
      client_id: c.id,
      client_name: c.client_name,
      order_id: c.order_id,
      type: 'DP',
      amount: 100000,
      payment_method: 'Bank Transfer',
      status: 'verified',
      admin_notes: 'Sample deposit',
      created_at: c.created_at
    });
    if (c.payment_status === 'PAID' && c.total_price > 100000) {
      txs.push({
        id: `tx-sample-fp-${i + 1}`,
        date: c.photo_date,
        client_id: c.id,
        client_name: c.client_name,
        order_id: c.order_id,
        type: 'Final Payment',
        amount: c.total_price - 100000,
        payment_method: 'Bank Transfer',
        status: 'verified',
        admin_notes: 'Sample final payment',
        created_at: `${c.photo_date}T08:00:00.000Z`
      });
    }
  });
  return txs.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export const INITIAL_TRANSACTIONS: Transaction[] = buildTransactions();

// ----------------------------------------------------------- Notifications
export const INITIAL_NOTIFICATIONS: SystemNotification[] = [
  {
    id: 'notif-sample-1',
    type: 'booking_request',
    title: 'New Booking Request',
    message: 'Arief Budiman (Universitas Airlangga) is waiting for Rp 100.000 deposit confirmation.',
    timestamp: isoOffset(0, 8),
    read: false
  },
  {
    id: 'notif-sample-2',
    type: 'upcoming_session',
    title: "Today's Photo Sessions",
    message: '3 graduation sessions are scheduled today across Malang & Surabaya.',
    timestamp: isoOffset(0, 7),
    read: false
  },
  {
    id: 'notif-sample-3',
    type: 'selection_pending',
    title: 'Photo Selection Pending',
    message: 'Fajar Maulana Hakim has not submitted their edit selection yet.',
    timestamp: isoOffset(-1, 18),
    read: false,
    client_id: 'c-006'
  }
];

// ----------------------------------------------------------- Activity log
export const INITIAL_ACTIVITY_LOGS: ActivityLogItem[] = [
  {
    id: 'act-sample-1',
    timestamp: isoOffset(-2, 7).replace('T', ' ').slice(0, 19),
    actor: 'Analogi Admin',
    admin_user_id: 'ADM-001',
    event_type: 'state_transition',
    from_status: 'confirmed',
    to_status: 'photo_session',
    action: 'State Transition',
    details: 'Status changed from Booking Confirmed to Photo Session',
    order_id: INITIAL_CLIENTS[7].order_id,
    client_id: INITIAL_CLIENTS[7].id,
    client_name: INITIAL_CLIENTS[7].client_name
  },
  {
    id: 'act-sample-2',
    timestamp: isoOffset(-5, 10).replace('T', ' ').slice(0, 19),
    actor: 'Analogi Admin',
    admin_user_id: 'ADM-001',
    event_type: 'payment',
    action: 'Final Payment Verified',
    details: `Final payment verified (PAID) for ${INITIAL_CLIENTS[3].client_name}`,
    order_id: INITIAL_CLIENTS[3].order_id,
    client_id: INITIAL_CLIENTS[3].id,
    client_name: INITIAL_CLIENTS[3].client_name
  }
];
