-- ============================================================================
-- Bestari Graduation · Portal Klien diproses langsung di Supabase + kunci RLS
--
-- Isi:
--   1. portal_get_card(hash)  : login portal klien (1 kartu per hash, ada batas
--                               percobaan salah per IP: 10 kali / 15 menit).
--   2. portal_submit(...)     : aksi klien (pilih foto, review, dsb.) langsung
--                               mengubah tabel clients + portal_cards, tanpa
--                               menunggu browser admin terbuka. Tanggal memakai
--                               waktu kirim klien (WIB).
--   3. Menutup akses publik: portal_cards tidak bisa lagi dibaca seluruhnya, dan
--      portal_submissions tidak bisa lagi diisi langsung tanpa kartu yang sah.
--
-- URUTAN PASANG:
--   a. Deploy versi web baru ke Vercel lebih dulu (web baru tetap jalan walau
--      SQL ini belum dijalankan).
--   b. Jalankan file ini SEKALI di Supabase > SQL Editor. Aman dijalankan ulang.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Tabel pencatat percobaan login gagal (hanya dibaca/ditulis oleh fungsi)
-- ---------------------------------------------------------------------------
create table if not exists public.portal_login_attempts (
  ip text primary key,
  fails integer not null default 0,
  window_start timestamptz not null default now()
);
alter table public.portal_login_attempts enable row level security;
-- Tanpa policy: anon/authenticated tidak bisa membaca atau menulis langsung.

-- ---------------------------------------------------------------------------
-- 1. Helper internal
-- ---------------------------------------------------------------------------

-- IP pemanggil dari header yang diteruskan Supabase (null bila tidak tersedia)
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

-- Ubah sebagian kolom satu tabel dari objek jsonb. Kunci yang bukan nama kolom
-- diabaikan; konversi tipe (text -> date, array json -> text[]/jsonb) otomatis.
create or replace function public._bestari_patch_rows(
  p_table text,
  p_key_col text,
  p_key_val text,
  p_patch jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_set text;
begin
  select string_agg(format('%I = r.%I', c.column_name, c.column_name), ', ')
    into v_set
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = p_table
    and c.column_name <> p_key_col
    and p_patch ? c.column_name;

  if v_set is null then
    return;
  end if;

  execute format(
    'update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.%I::text = $2',
    p_table, v_set, p_table, p_key_col
  ) using p_patch, p_key_val;
end;
$$;

-- Sisipkan satu baris dari jsonb (hanya kolom yang ada di tabel)
create or replace function public._bestari_insert_row(p_table text, p_row jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cols text;
begin
  select string_agg(format('%I', c.column_name), ', ' order by c.ordinal_position)
    into v_cols
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = p_table
    and p_row ? c.column_name;

  if v_cols is null then
    return;
  end if;

  execute format(
    'insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1) on conflict do nothing',
    p_table, v_cols, v_cols, p_table
  ) using p_row;
end;
$$;

revoke all on function public._bestari_patch_rows(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public._bestari_insert_row(text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Login portal: ambil satu kartu berdasarkan hash, dengan batas percobaan
-- ---------------------------------------------------------------------------
create or replace function public.portal_get_card(p_card_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ip text := public._bestari_request_ip();
  v_att public.portal_login_attempts%rowtype;
  v_card jsonb;
  c_max_fails constant integer := 10;
  c_window constant interval := interval '15 minutes';
begin
  if p_card_hash is null or p_card_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if v_ip is not null then
    select * into v_att from public.portal_login_attempts where ip = v_ip;
    if found and v_att.window_start > now() - c_window and v_att.fails >= c_max_fails then
      return jsonb_build_object(
        'ok', false,
        'error', 'locked',
        'retry_after_seconds',
        greatest(1, extract(epoch from (v_att.window_start + c_window - now()))::int)
      );
    end if;
  end if;

  select to_jsonb(pc) into v_card
  from public.portal_cards pc
  where pc.card_hash = p_card_hash
  limit 1;

  if v_card is null then
    if v_ip is not null then
      insert into public.portal_login_attempts as a (ip, fails, window_start)
      values (v_ip, 1, now())
      on conflict (ip) do update
        set fails = case when a.window_start > now() - c_window then a.fails + 1 else 1 end,
            window_start = case when a.window_start > now() - c_window then a.window_start else now() end;
    end if;
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v_ip is not null then
    delete from public.portal_login_attempts where ip = v_ip;
  end if;

  return jsonb_build_object('ok', true, 'card', v_card);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Aksi portal klien, diproses langsung di database
-- ---------------------------------------------------------------------------
create or replace function public.portal_submit(
  p_card_hash text,
  p_action text,
  p_selected_ids text[] default null,
  p_rating integer default null,
  p_comment text default null,
  p_submission_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client_id text;
  v_client jsonb;
  v_status text;
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_patch jsonb := '{}'::jsonb;
  v_card_patch jsonb;
  v_ids text[];
  v_comment jsonb;
  v_change jsonb;
  v_sub_id text;
  v_existing record;
begin
  if p_card_hash is null or p_card_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_card');
  end if;
  if p_action not in (
    'start_selection', 'submit_selection', 'complete_final',
    'submit_feedback', 'skip_feedback', 'request_edit'
  ) then
    return jsonb_build_object('ok', false, 'error', 'invalid_action');
  end if;

  -- ID pengiriman dari HP klien: kiriman ulang (retry) tidak diproses dua kali
  v_sub_id := coalesce(nullif(trim(p_submission_id), ''), 'psub-' || md5(random()::text || clock_timestamp()::text));
  if v_sub_id !~ '^[A-Za-z0-9_-]{4,80}$' then
    v_sub_id := 'psub-' || md5(random()::text || clock_timestamp()::text);
  end if;
  select id, action into v_existing from public.portal_submissions where id = v_sub_id;
  if found then
    select to_jsonb(pc) into v_card_patch from public.portal_cards pc where pc.card_hash = p_card_hash;
    return jsonb_build_object('ok', true, 'duplicate', true, 'card', v_card_patch);
  end if;

  -- Klien ditentukan dari kartu yang sah, bukan dari data kiriman
  select pc.client_id into v_client_id
  from public.portal_cards pc
  where pc.card_hash = p_card_hash
  limit 1;
  if v_client_id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_card');
  end if;

  select to_jsonb(c) into v_client from public.clients c where c.id::text = v_client_id for update;
  if v_client is null then
    return jsonb_build_object('ok', false, 'error', 'client_not_found');
  end if;
  v_status := v_client->>'status';

  if p_action = 'start_selection' then
    if v_status not in ('file_uploaded', 'selection_pending') then
      return jsonb_build_object('ok', true, 'skipped', true, 'status', v_status);
    end if;
    v_patch := jsonb_build_object(
      'status', 'selection_pending',
      'file_uploaded', true,
      'selection_deadline', to_char(v_today + 5, 'YYYY-MM-DD')
    );

  elsif p_action = 'submit_selection' then
    if v_status not in ('file_uploaded', 'selection_pending', 'selection_submitted') then
      -- Sudah terkirim sebelumnya (mis. kiriman ganda): anggap berhasil, tidak diubah
      return jsonb_build_object('ok', true, 'skipped', true, 'status', v_status);
    end if;
    select coalesce(array_agg(x), '{}')
      into v_ids
    from (
      select left(trim(x), 120) as x
      from unnest(coalesce(p_selected_ids, '{}')) as x
      where trim(x) <> ''
      limit 200
    ) s;
    v_patch := jsonb_build_object(
      'status', 'editing',
      'selection_submitted', true,
      'selected_photos_count', coalesce(array_length(v_ids, 1), 0),
      'selected_photo_ids', to_jsonb(v_ids),
      'selection_submitted_at', to_char(v_today, 'YYYY-MM-DD'),
      'editing_deadline', to_char(v_today + 10, 'YYYY-MM-DD')
    );
    -- Peta foto -> sesi (multi-sesi) disimpan di fg_workflow
    begin
      v_comment := nullif(p_comment, '')::jsonb;
    exception when others then
      v_comment := null;
    end;
    if v_comment ? 'selected_photo_sessions' and jsonb_typeof(v_comment->'selected_photo_sessions') = 'object' then
      v_patch := v_patch || jsonb_build_object(
        'fg_workflow',
        coalesce(v_client->'fg_workflow', '{}'::jsonb)
          || jsonb_build_object('selected_photo_sessions', v_comment->'selected_photo_sessions')
      );
    end if;

  elsif p_action = 'complete_final' then
    if v_status <> 'final_access' then
      return jsonb_build_object('ok', true, 'skipped', true, 'status', v_status);
    end if;
    v_patch := jsonb_build_object('status', 'completed');

  elsif p_action in ('submit_feedback', 'skip_feedback') then
    if v_status not in ('final_access', 'completed') then
      return jsonb_build_object('ok', false, 'error', 'not_allowed', 'status', v_status);
    end if;
    if p_action = 'submit_feedback' then
      v_patch := jsonb_build_object(
        'status', 'completed',
        'feedback_comment', left(coalesce(p_comment, ''), 2000),
        'feedback_skipped', false
      );
      if p_rating between 1 and 5 then
        v_patch := v_patch || jsonb_build_object('feedback_rating', p_rating);
      end if;
    else
      v_patch := jsonb_build_object('status', 'completed', 'feedback_skipped', true);
    end if;

  elsif p_action = 'request_edit' then
    if v_status in ('completed', 'cancelled') then
      return jsonb_build_object('ok', false, 'error', 'not_allowed', 'status', v_status);
    end if;
    begin
      v_comment := nullif(p_comment, '')::jsonb;
    exception when others then
      v_comment := jsonb_build_object('reason', left(coalesce(p_comment, ''), 1000));
    end;
    v_change := jsonb_build_object(
      'id', v_sub_id,
      'status', 'pending',
      'requested_at', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'proposed', coalesce(v_comment->'proposed', '{}'::jsonb),
      'previous', jsonb_build_object(
        'photo_date', v_client->'photo_date',
        'session_time', v_client->'session_time',
        'campus', v_client->'campus',
        'photo_location', v_client->'photo_location',
        'package_name', v_client->'package_name',
        'notes', v_client->'notes'
      )
    );
    if nullif(trim(coalesce(v_comment->>'reason', '')), '') is not null then
      v_change := v_change || jsonb_build_object('reason', left(v_comment->>'reason', 1000));
    end if;
    v_patch := jsonb_build_object(
      'fg_workflow',
      coalesce(v_client->'fg_workflow', '{}'::jsonb) || jsonb_build_object('change_request', v_change)
    );
  end if;

  v_patch := v_patch || jsonb_build_object(
    'updated_at', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  -- 3a. Data utama klien
  perform public._bestari_patch_rows('clients', 'id', v_client_id, v_patch);

  -- 3b. Semua kartu portal milik klien ini (ID 3 digit & Order ID)
  v_card_patch := v_patch - 'fg_workflow' - 'selection_submitted' - 'selected_photos_count'
    - 'selection_submitted_at' - 'file_uploaded';
  if v_change is not null then
    v_card_patch := v_card_patch || jsonb_build_object('change_request', v_change);
  end if;
  perform public._bestari_patch_rows('portal_cards', 'client_id', v_client_id, v_card_patch);

  -- 3c. Salinan ke antrean agar dashboard admin ikut diperbarui & memberi notifikasi
  perform public._bestari_insert_row('portal_submissions', jsonb_build_object(
    'id', v_sub_id,
    'card_hash', p_card_hash,
    'client_id', v_client_id,
    'action', p_action,
    'selected_ids', case when p_action = 'submit_selection' then to_jsonb(v_ids) else null end,
    'rating', case when p_rating between 1 and 5 then p_rating else null end,
    'comment', left(p_comment, 4000),
    'created_at', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ));

  select to_jsonb(pc) into v_card_patch from public.portal_cards pc where pc.card_hash = p_card_hash;
  return jsonb_build_object('ok', true, 'status', coalesce(v_patch->>'status', v_status), 'card', v_card_patch);
end;
$$;

grant execute on function public.portal_get_card(text) to anon, authenticated;
grant execute on function public.portal_submit(text, text, text[], integer, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Tutup akses publik yang terlalu longgar
-- ---------------------------------------------------------------------------
-- Sebelumnya: siapa pun bisa membaca SELURUH tabel portal_cards (qual = true).
drop policy if exists "Public read portal_cards by hash" on public.portal_cards;
-- Sebelumnya: siapa pun bisa menyisipkan aksi portal untuk klien mana pun.
drop policy if exists "Public insert portal_submissions" on public.portal_submissions;

alter table public.portal_cards enable row level security;
alter table public.portal_submissions enable row level security;

-- ---------------------------------------------------------------------------
-- 5. Cek hasil: kedua baris di bawah harus TIDAK muncul lagi
-- ---------------------------------------------------------------------------
select tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('portal_cards', 'portal_submissions')
order by tablename, policyname;
