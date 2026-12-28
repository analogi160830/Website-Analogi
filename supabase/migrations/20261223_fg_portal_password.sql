-- ============================================================================
-- Bestari Graduation · Portal Tim FG dengan password per fotografer + kunci RLS
--
-- Isi:
--   1. fg_get_board(password)      : FG login dengan password pribadinya
--                                    (contoh "Huda62") dan HANYA melihat sesi miliknya.
--   2. fg_submit_update(...)       : tombol Mulai Sesi / JPG Selesai / RAW Diunggah,
--                                    hanya untuk sesi milik FG tersebut.
--   3. Menutup akses publik ke fg_boards, fg_sessions, dan fg_updates.
--
-- Password dibuat admin di Settings > Tim Fotografer dan tersimpan di
-- studio_settings.photographer_profiles (hanya bisa dibaca admin).
--
-- Batas percobaan salah:
--   - per IP   : 10 kali / 15 menit
--   - per nama : 30 kali / 60 menit (menahan tebakan dari banyak IP sekaligus)
--
-- URUTAN PASANG:
--   a. Deploy versi web baru ke Vercel.
--   b. Buat password tiap FG di Settings > Tim Fotografer, tunggu status "Tersimpan".
--   c. Jalankan file ini SEKALI di Supabase > SQL Editor. Aman dijalankan ulang.
-- ============================================================================

create table if not exists public.portal_login_attempts (
  ip text primary key,
  fails integer not null default 0,
  window_start timestamptz not null default now()
);
alter table public.portal_login_attempts enable row level security;

-- IP pemanggil (dibuat ulang di sini agar file ini bisa berdiri sendiri)
create or replace function public._bestari_request_ip()
returns text
language plpgsql
stable
as $$
declare
  h json;
  v text;
begin
  begin
    h := current_setting('request.headers', true)::json;
  exception when others then
    return null;
  end;
  if h is null then
    return null;
  end if;
  v := coalesce(
    nullif(h->>'cf-connecting-ip', ''),
    nullif(h->>'x-real-ip', ''),
    nullif(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), '')
  );
  return nullif(trim(v), '');
end;
$$;

-- ---------------------------------------------------------------------------
-- Helper batas percobaan (kunci bebas: 'fg-ip:1.2.3.4', 'fg-name:huda', dst.)
-- ---------------------------------------------------------------------------
create or replace function public._bestari_is_locked(p_key text, p_max integer, p_window interval)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.portal_login_attempts%rowtype;
begin
  if p_key is null then
    return 0;
  end if;
  select * into v from public.portal_login_attempts where ip = p_key;
  if found and v.window_start > now() - p_window and v.fails >= p_max then
    return greatest(1, extract(epoch from (v.window_start + p_window - now()))::int);
  end if;
  return 0;
end;
$$;

create or replace function public._bestari_record_fail(p_key text, p_window interval)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_key is null then
    return;
  end if;
  insert into public.portal_login_attempts as a (ip, fails, window_start)
  values (p_key, 1, now())
  on conflict (ip) do update
    set fails = case when a.window_start > now() - p_window then a.fails + 1 else 1 end,
        window_start = case when a.window_start > now() - p_window then a.window_start else now() end;
end;
$$;

revoke all on function public._bestari_is_locked(text, integer, interval) from public, anon, authenticated;
revoke all on function public._bestari_record_fail(text, interval) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Verifikasi password FG -> nama FG (atau alasan gagal)
-- ---------------------------------------------------------------------------
create or replace function public._bestari_fg_auth(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pass text := lower(trim(coalesce(p_password, '')));
  v_ip text := public._bestari_request_ip();
  v_ip_key text;
  v_name_key text;
  v_wait integer;
  v_name text;
begin
  if length(v_pass) < 4 or length(v_pass) > 64 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  v_ip_key := case when v_ip is null then null else 'fg-ip:' || v_ip end;
  v_name_key := 'fg-name:' || regexp_replace(v_pass, '[0-9]+$', '');

  v_wait := greatest(
    public._bestari_is_locked(v_ip_key, 10, interval '15 minutes'),
    public._bestari_is_locked(v_name_key, 30, interval '60 minutes')
  );
  if v_wait > 0 then
    return jsonb_build_object('ok', false, 'error', 'locked', 'retry_after_seconds', v_wait);
  end if;

  select p.key into v_name
  from public.studio_settings s,
       jsonb_each(coalesce(s.photographer_profiles, '{}'::jsonb)) as p(key, value)
  where s.id = 'studio'
    and lower(trim(coalesce(p.value->>'portal_password', ''))) = v_pass
    and length(trim(coalesce(p.value->>'portal_password', ''))) >= 4
  limit 1;

  if v_name is null then
    perform public._bestari_record_fail(v_ip_key, interval '15 minutes');
    perform public._bestari_record_fail(v_name_key, interval '60 minutes');
    return jsonb_build_object('ok', false, 'error', 'wrong_password');
  end if;

  if v_ip_key is not null then
    delete from public.portal_login_attempts where ip = v_ip_key;
  end if;
  return jsonb_build_object('ok', true, 'fg_name', v_name);
end;
$$;

revoke all on function public._bestari_fg_auth(text) from public, anon, authenticated;

-- Apakah kolom photographer sebuah sesi (bisa "Adil & Ivandra" atau "Huda (email)") memuat nama FG ini
create or replace function public._bestari_fg_owns(p_photographer text, p_fg_name text)
returns boolean
language sql
immutable
as $$
  select exists (
    select 1
    from regexp_split_to_table(coalesce(p_photographer, ''), '\s*[&+]\s*') as part
    where lower(trim(regexp_replace(part, '\s*\([^()]*@[^()]*\)\s*$', '')))
          = lower(trim(coalesce(p_fg_name, '')))
      and trim(coalesce(p_fg_name, '')) <> ''
  );
$$;

-- ---------------------------------------------------------------------------
-- 1. Jadwal milik FG
-- ---------------------------------------------------------------------------
create or replace function public.fg_get_board(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auth jsonb := public._bestari_fg_auth(p_password);
  v_name text;
  v_sessions jsonb;
begin
  if not coalesce((v_auth->>'ok')::boolean, false) then
    return v_auth;
  end if;
  v_name := v_auth->>'fg_name';

  select coalesce(jsonb_agg(to_jsonb(x) - 'board_hash'), '[]'::jsonb)
    into v_sessions
  from (
    select distinct on (fs.id) fs.*
    from public.fg_sessions fs
    where public._bestari_fg_owns(fs.photographer, v_name)
    order by fs.id
  ) x;

  return jsonb_build_object('ok', true, 'fg_name', v_name, 'sessions', v_sessions);
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Tombol status lapangan (hanya untuk sesi milik FG)
-- ---------------------------------------------------------------------------
create or replace function public.fg_submit_update(
  p_password text,
  p_target_id text,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auth jsonb := public._bestari_fg_auth(p_password);
  v_name text;
  v_board text;
  v_id text;
begin
  if not coalesce((v_auth->>'ok')::boolean, false) then
    return v_auth;
  end if;
  v_name := v_auth->>'fg_name';

  if p_action not in ('mark_photo_session', 'mark_jpg_uploaded', 'mark_raw_uploaded') then
    return jsonb_build_object('ok', false, 'error', 'invalid_action');
  end if;

  select fs.board_hash into v_board
  from public.fg_sessions fs
  where fs.id = p_target_id
    and public._bestari_fg_owns(fs.photographer, v_name)
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_your_session');
  end if;

  v_id := 'fgu-' || md5(random()::text || clock_timestamp()::text);
  -- jsonb_populate_record menyesuaikan tipe kolom (text atau timestamptz)
  insert into public.fg_updates (id, board_hash, client_id, action, fg_name, created_at)
  select r.id, r.board_hash, r.client_id, r.action, r.fg_name, r.created_at
  from jsonb_populate_record(null::public.fg_updates, jsonb_build_object(
    'id', v_id,
    'board_hash', v_board,
    'client_id', p_target_id,
    'action', p_action,
    'fg_name', left(v_name, 120),
    'created_at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  )) r;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

grant execute on function public.fg_get_board(text) to anon, authenticated;
grant execute on function public.fg_submit_update(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Tutup akses publik ke tabel FG
-- ---------------------------------------------------------------------------
-- Sebelumnya: siapa pun bisa membaca seluruh jadwal FG (termasuk WA & IG klien)
drop policy if exists "Public read fg_sessions" on public.fg_sessions;
-- Sebelumnya: siapa pun bisa membaca kunci papan FG
drop policy if exists "Public read fg_boards" on public.fg_boards;
-- Sebelumnya: siapa pun bisa mengirim "JPG Selesai" (memicu LUNAS otomatis)
drop policy if exists "Public insert fg_updates" on public.fg_updates;

alter table public.fg_sessions enable row level security;
alter table public.fg_boards enable row level security;
alter table public.fg_updates enable row level security;

-- ---------------------------------------------------------------------------
-- 4. Cek hasil: tidak boleh ada lagi policy "Public ..." untuk ketiga tabel ini,
--    dan daftar FG di bawahnya menunjukkan siapa yang sudah punya password.
-- ---------------------------------------------------------------------------
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('fg_sessions', 'fg_boards', 'fg_updates')
order by tablename, policyname;

select p.key as fotografer,
       case when length(trim(coalesce(p.value->>'portal_password', ''))) >= 4
            then 'sudah ada password' else 'BELUM ADA PASSWORD' end as status_password
from public.studio_settings s,
     jsonb_each(coalesce(s.photographer_profiles, '{}'::jsonb)) as p(key, value)
where s.id = 'studio'
order by 1;
