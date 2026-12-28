-- ============================================================================
-- Bestari Graduation · Kelengkapan Data Portal Klien & Multi-Sesi
-- Jalankan SEKALI di Supabase > SQL Editor. Aman dijalankan ulang.
-- ============================================================================

-- 1. Kolom tambahan pada portal_cards agar Portal Klien di HP klien menampilkan
--    fotografer asli (jika sudah ditugaskan), nomor WA di PDF invoice, catatan,
--    link folder Announcement, daftar multi-sesi, dan status pengajuan Edit Data.
alter table public.portal_cards
  add column if not exists photographer text,
  add column if not exists phone text,
  add column if not exists notes text,
  add column if not exists drive_announcement_folder_url text,
  add column if not exists sessions jsonb,
  add column if not exists change_request jsonb;

-- 2. Pastikan kolom grouping multi-sesi tersedia pada booking_requests
alter table public.booking_requests
  add column if not exists group_id text,
  add column if not exists session_no integer,
  add column if not exists session_total integer;
