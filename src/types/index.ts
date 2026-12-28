export type BookingStatus =
  | 'confirmed'
  | 'photo_session'
  | 'file_uploaded'
  | 'selection_pending'
  | 'selection_submitted'
  | 'editing'
  | 'final_access'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'DP' | 'PAID';

export type Region = 'malang' | 'surabaya';

export interface ClientBooking {
  id: string;
  order_id: string; // e.g. INV001-120127
  client_id_display: string; // e.g. 001 (3-digit ID)
  booking_year: number;
  booking_sequence: number;
  status: BookingStatus;
  booking_date: string;
  photo_date: string;
  session_time: string;
  region_id: Region;
  package_id: string;
  package_name: string;
  package_price: number;
  total_price: number;
  selected_addons?: string[];
  client_name: string;
  campus: string;
  photo_location: string;
  photographer: string;
  phone: string;
  email?: string;
  instagram?: string;
  payment_status: PaymentStatus;
  paid_amount: number;
  file_uploaded: boolean;
  selection_submitted: boolean;
  editing_finished: boolean;
  notes?: string;
  drive_folder_url?: string;
  drive_folder_id?: string;
  drive_jpg_folder_url?: string;
  drive_edited_folder_url?: string;
  drive_announcement_folder_url?: string;
  drive_raw_folder_url?: string;
  drive_folder_path?: string;
  drive_announcement_mirrored_count?: number;
  editing_deadline?: string;
  selection_deadline?: string;
  final_access_expires_at?: string;
  edit_quota: number;
  selected_photos_count?: number;
  selected_photo_ids?: string[];
  selection_submitted_at?: string;
  portal_pin_hash?: string;
  portal_pin_display?: string; // DDMM for client & admin view
  unique_token: string;
  feedback_rating?: number;
  feedback_comment?: string;
  feedback_skipped?: boolean;
  invoice_number?: string;
  invoice_issued_at?: string;
  invoice_drive_status?: 'uploaded' | 'pending_drive' | 'error';
  invoice_drive_file_id?: string;
  invoice_drive_file_url?: string;
  invoice_drive_error?: string;
  /** Status internal alur kerja FG: pengecekan RAW, acara Google Calendar, antrean kunci folder. */
  fg_workflow?: FgWorkflowState;
  /** Daftar sesi terpisah untuk klien dengan >1 sesi di hari yang sama (1 ID, 1 PIN, FG per sesi). */
  sessions?: ClientSessionItem[];
  created_at: string;
  updated_at: string;
}

export interface ClientSessionItem {
  id: string; // e.g. 's1', 's2'
  session_no: number; // 1, 2, ...
  package_id: string;
  package_name: string;
  package_price: number;
  edit_quota: number;
  selected_addons?: string[];
  session_time: string;
  photo_location: string;
  photographer: string;
  notes?: string;
  file_uploaded?: boolean;
  drive_jpg_subfolder_url?: string;
  drive_jpg_subfolder_id?: string;
  drive_raw_subfolder_url?: string;
  drive_raw_subfolder_id?: string;
}

export interface FreelancePayoutItem {
  id: string;
  date: string;
  amount: number;
  payment_method: string;
  notes?: string;
  year: number;
  created_at: string;
}

/** Data tambahan tiap fotografer (disimpan per nama FG). */
export interface PhotographerProfile {
  /** Julukan khusus admin (opsional, mis. domisili/area FG). */
  nickname?: string;
  email?: string;
  whatsapp?: string;
  /** Password unik untuk login Portal Tim FG (mis. Hanif33). */
  portal_password?: string;
  /** Alias kompatibilitas bila data lama menyimpan di key password. */
  password?: string;
  /** Kirim undangan Google Calendar ke email FG ini. */
  calendar_enabled?: boolean;
  /** Tarif fee freelance per 1 jam (Rp). 0 atau kosong = Owner/Internal (tidak masuk tanggungan freelance). */
  fee_per_hour?: number;
  /** Aturan hitung sesi <= 30 menit: 'percent_50' (50% dari tarif 1 jam) atau 'fixed' (nominal pasti). */
  half_hour_mode?: 'percent_50' | 'fixed';
  /** Nominal pasti (Rp) untuk sesi <= 30 menit bila half_hour_mode === 'fixed'. */
  fee_half_hour_fixed?: number;
  /** Riwayat transfer pembayaran fee freelance (tersimpan di studio_settings.photographer_profiles). */
  payouts?: FreelancePayoutItem[];
}

export type PhotographerProfiles = Record<string, PhotographerProfile>;

export type RawUploadStatus = 'waiting' | 'partial' | 'complete';

/** Hasil pencocokan isi subfolder RAW dengan list edit klien (penanda internal, tidak tampil di portal klien). */
export interface RawUploadState {
  status: RawUploadStatus;
  expected: number;
  found: number;
  /** Kode foto yang belum ditemukan di folder RAW (maks. 100). */
  missing: string[];
  /** Hash daftar selected_photo_ids saat pengecekan RAW ini dilakukan. */
  list_sig?: string;
  checked_at?: string;
  completed_at?: string;
  completed_by?: 'auto' | 'manual';
  fg_reported_at?: string;
  fg_reported_by?: string;
  error?: string;
}

export interface CalendarEventRef {
  event_id: string;
  email: string;
  sig: string;
  /** Hash daftar foto (khusus tugas RAW) agar revisi list membuat acara baru. */
  list_sig?: string;
  /** Tanggal acara (khusus tugas RAW yang digeser ke hari ini). */
  date?: string;
  synced_at: string;
}

export interface ClientChangeRequestProposal {
  photo_date?: string;
  session_time?: string;
  campus?: string;
  photo_location?: string;
  package_name?: string;
  notes?: string;
}

export interface ClientChangeRequest {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_at: string;
  reason?: string;
  proposed: ClientChangeRequestProposal;
  previous?: ClientChangeRequestProposal;
  reviewed_at?: string;
  admin_note?: string;
}

export type ClientEmailStage =
  | 'booking_confirmed'
  | 'pelunasan'
  | 'foto_siap'
  | 'progres_edit'
  | 'edit_selesai';

export interface EmailNotificationLog {
  stage: ClientEmailStage;
  status: 'sent' | 'failed' | 'skipped';
  to?: string;
  sent_at: string;
  provider?: 'gmail' | 'resend';
  error?: string;
}

export interface ChatbotFaqItem {
  id: string;
  question: string;
  answer: string;
  keywords: string[];
  category?: string;
  is_custom?: boolean;
  created_at?: string;
}

export interface ChatbotDoubtLog {
  id: string;
  question: string;
  normalized: string;
  top_score: number;
  second_score: number;
  matched_faq_id?: string;
  reason: 'low_score' | 'ambiguous_tie';
  ai_answered: boolean;
  client_order_id?: string;
  created_at: string;
  promoted_faq_id?: string;
}

export interface PaymentProofInfo {
  proof_id: string;
  submitted_at: string;
  /** ok = AI tidak menemukan kejanggalan, flag = perlu dicek admin, unchecked = AI tidak aktif */
  ai_status: 'ok' | 'flag' | 'unchecked';
  ai_notes?: string;
  ai_amount?: number | null;
  amount_due?: number;
  sha256?: string;
  /** Hanya dipakai di mode lokal (tanpa Supabase) */
  image_data?: string;
}

export interface FgWorkflowState {
  raw?: RawUploadState;
  gcal_session?: CalendarEventRef;
  gcal_raw?: CalendarEventRef;
  /** Status per sesi untuk klien multi-sesi (key = session.id mis. 's1', 's2'). */
  gcal_sessions?: Record<string, CalendarEventRef>;
  gcal_raw_sessions?: Record<string, CalendarEventRef>;
  raw_sessions?: Record<string, RawUploadState>;
  /** Peta kode foto pilihan klien -> nomor sesi (1, 2, dst.) agar tugas RAW terkirim akurat ke masing-masing FG. */
  selected_photo_sessions?: Record<string, number>;
  /** Jumlah revisi list edit setelah setor awal (0/undefined = setor awal, >=1 = revisi). */
  selection_revision?: number;
  calendar_error?: string;
  /** Penguncian izin folder Drive (tahap 03) gagal dan perlu dicoba lagi. */
  drive_lock_pending?: boolean;
  /** Pemindahan folder Drive ke path tanggal baru tertunda (mis. saat Drive belum terhubung). */
  drive_move_pending?: boolean;
  /** Pengajuan perubahan data (reschedule/ganti paket) dari Portal Klien yang menunggu review Admin. */
  change_request?: ClientChangeRequest;
  /** Salinan internal daftar sesi multi-FG agar tersimpan di kolom fg_workflow jsonb Supabase tanpa migrasi SQL. */
  _sessions?: ClientSessionItem[];
  /** Internal copy of client email saved in fg_workflow jsonb so no SQL migration is required. */
  _client_email?: string;
  /** Bukti pelunasan yang diunggah klien di Portal Klien (gambar disimpan di tabel payment_proofs). */
  payment_proof?: PaymentProofInfo;
  /** Delivery log for the 4 automated client email stages. */
  email_logs?: Partial<Record<ClientEmailStage, EmailNotificationLog>>;
  /** Dedicated photographer rating submitted by the client in Stage 03 Photo Gallery (1-5 stars). */
  fg_rating?: number;
  /** Optional comment for the photographer submitted in Stage 03. */
  fg_rating_comment?: string;
  /** ISO timestamp when the photographer rating was submitted. */
  fg_rating_at?: string;
}

export interface BookingRequest {
  id: string;
  client_name: string;
  phone: string;
  email?: string;
  instagram?: string;
  campus: string;
  region: Region;
  package_id: string;
  package_name: string;
  package_price: number;
  total_price: number;
  selected_addons?: string[];
  photo_date?: string;
  session_time?: string;
  photo_location?: string;
  notes?: string;
  status: 'new' | 'pending_dp' | 'confirmed' | 'expired' | 'extended';
  created_at: string;
  expires_at: string;
  dp_verified: boolean;
  warning_duplicate?: boolean;
  /** Diisi bila satu klien memesan lebih dari satu sesi dalam satu pengiriman formulir. */
  group_id?: string;
  session_no?: number;
  session_total?: number;
}

export interface Transaction {
  id: string;
  date: string;
  client_id: string;
  client_name: string;
  order_id: string;
  type: 'DP' | 'Final Payment' | 'Add-on';
  amount: number;
  payment_method: string;
  status: 'verified' | 'pending' | 'rejected';
  admin_notes?: string;
  created_at: string;
}

export interface AddOnItem {
  id: string;
  name: string;
  price: number;
  edit_quota_addition?: number;
  requires_approval: boolean;
  description: string;
}

export type AuditEventType =
  | 'state_transition'
  | 'data_update'
  | 'payment'
  | 'booking'
  | 'portal_action';

export interface AdminOperator {
  id: string;
  name: string;
  role: string;
}

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  admin_user_id: string;
  event_type?: AuditEventType;
  from_status?: string;
  to_status?: string;
  details: string;
  order_id?: string;
  client_id?: string;
  client_name?: string;
  changed_fields?: string[];
}

export interface PackagePlan {
  id: string;
  region: Region;
  year: number;
  name: string;
  price: number;
  edit_quota: number;
  description: string;
  is_active: boolean;
}

export interface SystemNotification {
  id: string;
  type: 'booking_request' | 'pending_dp' | 'upcoming_session' | 'jpg_pending' | 'selection_pending' | 'selection_submitted' | 'editing_deadline' | 'overdue' | 'final_access' | 'payment_pending' | 'feedback_submitted' | 'raw_pending';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  order_id?: string;
  client_id?: string;
}

export interface MessageTemplates {
  dp_followup: string;
  booking_confirmed_copy: string;
  pelunasan_fg_reminder: string;
  /** Template pesan WhatsApp H-1 dari FG ke klien (dilampirkan di Google Calendar & Portal FG). */
  fg_h1_client_reminder?: string;
  /** Nomor WhatsApp admin (08xx...). Dipakai semua tombol "Hubungi Admin". */
  admin_whatsapp?: string;
  /** Tagline kustom vendor (kosong = pakai default dari brand.ts). */
  brand_tagline?: string;
  /** Data URL hasil crop & kompresi logo vendor (kosong = pakai default). */
  brand_logo_image?: string;
  /** Data URL hasil crop & kompresi foto placeholder Home (kosong = pakai default). */
  brand_hero_image?: string;
}

export interface DriveConfigSettings {
  main_drive_url: string;
  announcement_template_url: string;
}

