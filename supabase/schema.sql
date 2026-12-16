-- =====================================================================
--  ANALOGI PICT — Supabase schema
--  Jalankan SEKALI di Supabase → SQL Editor → New query → paste → Run.
--
--  LANGKAH WAJIB SETELAH MENJALANKAN FILE INI:
--  Daftarkan email Google admin (email yang sama dengan VITE_ADMIN_EMAIL):
--
--    insert into public.app_admins (email) values ('emailkamu@gmail.com');
--
--  Aman dijalankan ulang (pakai "if not exists" / "or replace").
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Admin allow-list + helper
-- ---------------------------------------------------------------------
create table if not exists public.app_admins (
  email text primary key
);
alter table public.app_admins enable row level security;
-- (tidak ada policy: tabel ini hanya bisa dibaca lewat fungsi is_admin di bawah)

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_admins a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------------------------------------------------------------------
-- 1. Tabel operasional (kolom mengikuti src/types/index.ts)
-- ---------------------------------------------------------------------
create table if not exists public.clients (
  id text primary key,
  order_id text,
  client_id_display text,
  booking_year integer,
  booking_sequence integer,
  status text,
  booking_date text,
  photo_date text,
  session_time text,
  region_id text,
  package_id text,
  package_name text,
  package_price numeric,
  total_price numeric,
  selected_addons jsonb default '[]'::jsonb,
  client_name text,
  campus text,
  photo_location text,
  photographer text,
  phone text,
  instagram text,
  payment_status text,
  paid_amount numeric,
  file_uploaded boolean default false,
  selection_submitted boolean default false,
  editing_finished boolean default false,
  notes text,
  drive_folder_url text,
  drive_folder_id text,
  drive_jpg_folder_url text,
  drive_edited_folder_url text,
  drive_announcement_folder_url text,
  drive_raw_folder_url text,
  drive_folder_path text,
  drive_announcement_mirrored_count integer,
  editing_deadline text,
  selection_deadline text,
  final_access_expires_at text,
  edit_quota integer,
  selected_photos_count integer,
  selected_photo_ids jsonb default '[]'::jsonb,
  selection_submitted_at text,
  portal_pin_hash text,
  portal_pin_display text,
  unique_token text,
  feedback_rating numeric,
  feedback_comment text,
  feedback_skipped boolean,
  invoice_number text,
  invoice_issued_at text,
  invoice_drive_status text,
  invoice_drive_file_id text,
  invoice_drive_file_url text,
  invoice_drive_error text,
  fg_workflow jsonb,
  created_at text,
  updated_at text
);

create table if not exists public.booking_requests (
  id text primary key,
  client_name text,
  phone text,
  instagram text,
  campus text,
  region text,
  package_id text,
  package_name text,
  package_price numeric,
  total_price numeric,
  selected_addons jsonb default '[]'::jsonb,
  photo_date text,
  session_time text,
  photo_location text,
  notes text,
  status text,
  created_at text,
  expires_at text,
  dp_verified boolean default false,
  warning_duplicate boolean default false,
  group_id text,
  booking_group_id text,
  session_no integer,
  session_total integer
);

create table if not exists public.transactions (
  id text primary key,
  date text,
  client_id text,
  client_name text,
  order_id text,
  type text,
  amount numeric,
  payment_method text,
  status text,
  admin_notes text,
  created_at text
);

create table if not exists public.packages (
  id text primary key,
  region text,
  year integer,
  name text,
  price numeric,
  edit_quota integer,
  description text,
  is_active boolean default true
);

create table if not exists public.addons (
  id text primary key,
  name text,
  price numeric,
  edit_quota_addition integer,
  requires_approval boolean default false,
  description text
);

create table if not exists public.activity_logs (
  id text primary key,
  "timestamp" text,
  action text,
  actor text,
  admin_user_id text,
  event_type text,
  from_status text,
  to_status text,
  details text,
  order_id text,
  client_id text,
  client_name text,
  changed_fields jsonb
);

create table if not exists public.notifications (
  id text primary key,
  type text,
  title text,
  message text,
  "timestamp" text,
  read boolean default false,
  order_id text,
  client_id text
);

create table if not exists public.studio_settings (
  id text primary key,
  selected_year integer,
  photographers jsonb default '[]'::jsonb,
  photographer_profiles jsonb not null default '{}'::jsonb,
  message_templates jsonb,
  drive_config jsonb,
  updated_at text
);

-- Kartu ringkas untuk Portal Klien (dibaca anon HANYA lewat get_portal_card)
create table if not exists public.portal_cards (
  card_hash text primary key,
  client_id text,
  order_id text,
  client_id_display text,
  booking_year integer,
  client_name text,
  campus text,
  region_id text,
  photo_location text,
  photo_date text,
  session_time text,
  package_name text,
  package_price numeric,
  total_price numeric,
  selected_addons jsonb default '[]'::jsonb,
  payment_status text,
  paid_amount numeric,
  status text,
  edit_quota integer,
  selected_photo_ids jsonb default '[]'::jsonb,
  selection_deadline text,
  editing_deadline text,
  final_access_expires_at text,
  drive_folder_url text,
  drive_jpg_folder_url text,
  drive_edited_folder_url text,
  gallery_files jsonb default '[]'::jsonb,
  feedback_rating numeric,
  feedback_comment text,
  feedback_skipped boolean,
  invoice_number text,
  invoice_issued_at text,
  updated_at text,
  portal_transactions jsonb default '[]'::jsonb
);

-- Papan jadwal Portal Fotografer (dibaca anon HANYA lewat get_fg_board)
create table if not exists public.fg_boards (
  board_hash text primary key,
  selected_year integer,
  photographers jsonb default '[]'::jsonb,
  updated_at text
);

create table if not exists public.fg_sessions (
  id text primary key,
  board_hash text,
  order_id text,
  client_name text,
  booking_year integer,
  region_id text,
  campus text,
  photo_location text,
  photo_date text,
  session_time text,
  package_name text,
  edit_quota integer,
  photographer text,
  status text,
  notes text,
  drive_folder_url text,
  drive_jpg_folder_url text,
  drive_edited_folder_url text,
  selected_photo_ids jsonb default '[]'::jsonb,
  editing_deadline text,
  fg_detail jsonb
);
create index if not exists fg_sessions_board_hash_idx on public.fg_sessions (board_hash);

-- Antrean aksi dari klien & fotografer (anon hanya boleh INSERT)
create table if not exists public.portal_submissions (
  id text primary key,
  card_hash text not null,
  client_id text not null,
  action text not null,
  selected_ids jsonb,
  rating integer,
  comment text,
  created_at text
);

create table if not exists public.fg_updates (
  id text primary key,
  board_hash text not null,
  client_id text not null,
  action text not null,
  fg_name text,
  created_at text
);

-- ---------------------------------------------------------------------
-- 2. Row Level Security
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'clients','booking_requests','transactions','packages','addons','activity_logs',
    'notifications','studio_settings','portal_cards','fg_boards','fg_sessions',
    'portal_submissions','fg_updates'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "admin full access" on public.%I', t);
    execute format(
      'create policy "admin full access" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t
    );
  end loop;
end $$;

-- Katalog publik untuk form reservasi
drop policy if exists "public read active packages" on public.packages;
create policy "public read active packages" on public.packages
  for select to anon, authenticated using (is_active = true);

drop policy if exists "public read addons" on public.addons;
create policy "public read addons" on public.addons
  for select to anon, authenticated using (true);

-- Form reservasi publik: hanya boleh menambah request baru yang belum terverifikasi
drop policy if exists "public insert booking request" on public.booking_requests;
create policy "public insert booking request" on public.booking_requests
  for insert to anon, authenticated
  with check (status = 'new' and coalesce(dp_verified, false) = false);

-- Pengecekan keberadaan kartu/papan dipakai policy insert (security definer karena
-- anon tidak punya akses SELECT ke tabel portal_cards / fg_boards).
create or replace function public.portal_card_exists(p_card_hash text, p_client_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.portal_cards pc
    where pc.card_hash = p_card_hash and pc.client_id = p_client_id
  );
$$;

create or replace function public.fg_board_exists(p_board_hash text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.fg_boards b where b.board_hash = p_board_hash);
$$;

grant execute on function public.portal_card_exists(text, text) to anon, authenticated;
grant execute on function public.fg_board_exists(text) to anon, authenticated;

-- Aksi Portal Klien: hanya untuk kartu yang memang ada
drop policy if exists "client insert portal submission" on public.portal_submissions;
create policy "client insert portal submission" on public.portal_submissions
  for insert to anon, authenticated
  with check (public.portal_card_exists(card_hash, client_id));

-- Update status dari Portal Fotografer: hanya untuk papan yang ada
drop policy if exists "fg insert field update" on public.fg_updates;
create policy "fg insert field update" on public.fg_updates
  for insert to anon, authenticated
  with check (public.fg_board_exists(board_hash));

-- ---------------------------------------------------------------------
-- 3. Fungsi baca terbatas (anon tidak bisa SELECT tabel kartu secara langsung)
-- ---------------------------------------------------------------------
-- Pembatas percobaan login portal per alamat IP (menahan tebak-tebakan PIN):
-- maksimal 20 percobaan GAGAL per 15 menit per IP.
create table if not exists public.portal_login_attempts (
  id bigint generated always as identity primary key,
  ip text,
  attempted_at timestamptz default now()
);
alter table public.portal_login_attempts enable row level security;
create index if not exists portal_login_attempts_ip_idx on public.portal_login_attempts (ip, attempted_at);

create or replace function public.get_portal_card(p_card_hash text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_headers json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  v_ip text := coalesce(v_headers ->> 'cf-connecting-ip', split_part(v_headers ->> 'x-forwarded-for', ',', 1), 'unknown');
  v_fails int;
  v_card jsonb;
begin
  select count(*) into v_fails from public.portal_login_attempts
  where ip = v_ip and attempted_at > now() - interval '15 minutes';
  if v_fails >= 20 then
    return null;
  end if;

  select to_jsonb(pc) into v_card from public.portal_cards pc
  where pc.card_hash = p_card_hash and length(p_card_hash) = 64
  limit 1;

  if v_card is null then
    insert into public.portal_login_attempts (ip) values (v_ip);
    delete from public.portal_login_attempts where attempted_at < now() - interval '1 day';
  end if;
  return v_card;
end;
$$;

create or replace function public.get_fg_board(p_board_hash text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when b.board_hash is null then null else jsonb_build_object(
    'board', to_jsonb(b),
    'sessions', coalesce(
      (select jsonb_agg(to_jsonb(s)) from public.fg_sessions s where s.board_hash = b.board_hash),
      '[]'::jsonb
    )
  ) end
  from public.fg_boards b
  where b.board_hash = p_board_hash and length(p_board_hash) = 64
  limit 1;
$$;

-- Nomor WhatsApp admin untuk tombol "Contact Admin" di halaman publik
create or replace function public.get_public_contact()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('admin_whatsapp', s.message_templates ->> 'admin_whatsapp')
  from public.studio_settings s where s.id = 'studio' limit 1;
$$;
grant execute on function public.get_public_contact() to anon, authenticated;

revoke all on function public.get_portal_card(text) from public;
revoke all on function public.get_fg_board(text) from public;
grant execute on function public.get_portal_card(text) to anon, authenticated;
grant execute on function public.get_fg_board(text) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Realtime untuk antrean admin (booking baru, aksi klien, update FG)
-- ---------------------------------------------------------------------
do $$
begin
  begin
    alter publication supabase_realtime add table public.booking_requests;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.portal_submissions;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.fg_updates;
  exception when duplicate_object then null;
  end;
end $$;

-- Selesai. Jangan lupa: insert email admin ke public.app_admins (lihat bagian atas).
