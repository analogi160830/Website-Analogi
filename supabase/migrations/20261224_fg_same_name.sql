-- ============================================================================
-- Bestari Graduation · Portal FG untuk FG bernama sama
-- FG kedua dengan nama sama tersimpan sebagai "Nama (email)". Fungsi di bawah
-- memastikan tiap FG hanya melihat sesi miliknya, walau namanya sama.
-- Jalankan SEKALI di Supabase > SQL Editor setelah file 20261223 (aman diulang).
-- ============================================================================

-- Kepemilikan sesi: nama di kolom photographer harus SAMA PERSIS dengan kunci FG,
-- atau berbentuk "Nama (email)" dengan email milik FG tersebut (data lama).
create or replace function public._bestari_fg_owns_v2(
  p_photographer text,
  p_fg_key text,
  p_fg_email text
)
returns boolean
language sql
immutable
as $$
  select exists (
    select 1
    from regexp_split_to_table(coalesce(p_photographer, ''), '\s*[&+]\s*') as part
    where trim(coalesce(p_fg_key, '')) <> ''
      and (
        lower(trim(part)) = lower(trim(p_fg_key))
        or (
          coalesce(p_fg_email, '') <> ''
          and lower(trim(part)) = lower(trim(p_fg_key)) || ' (' || lower(trim(p_fg_email)) || ')'
        )
      )
  );
$$;

create or replace function public._bestari_fg_email(p_fg_key text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select lower(trim(coalesce(p.value->>'email', '')))
  from public.studio_settings s,
       jsonb_each(coalesce(s.photographer_profiles, '{}'::jsonb)) as p(key, value)
  where s.id = 'studio' and p.key = p_fg_key
  limit 1;
$$;
revoke all on function public._bestari_fg_email(text) from public, anon, authenticated;

create or replace function public.fg_get_board(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auth jsonb := public._bestari_fg_auth(p_password);
  v_name text;
  v_email text;
  v_sessions jsonb;
begin
  if not coalesce((v_auth->>'ok')::boolean, false) then
    return v_auth;
  end if;
  v_name := v_auth->>'fg_name';
  v_email := public._bestari_fg_email(v_name);

  select coalesce(jsonb_agg(to_jsonb(x) - 'board_hash'), '[]'::jsonb)
    into v_sessions
  from (
    select distinct on (fs.id) fs.*
    from public.fg_sessions fs
    where public._bestari_fg_owns_v2(fs.photographer, v_name, v_email)
    order by fs.id
  ) x;

  return jsonb_build_object('ok', true, 'fg_name', v_name, 'sessions', v_sessions);
end;
$$;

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
  v_email text;
  v_board text;
  v_id text;
begin
  if not coalesce((v_auth->>'ok')::boolean, false) then
    return v_auth;
  end if;
  v_name := v_auth->>'fg_name';
  v_email := public._bestari_fg_email(v_name);

  if p_action not in ('mark_photo_session', 'mark_jpg_uploaded', 'mark_raw_uploaded') then
    return jsonb_build_object('ok', false, 'error', 'invalid_action');
  end if;

  select fs.board_hash into v_board
  from public.fg_sessions fs
  where fs.id = p_target_id
    and public._bestari_fg_owns_v2(fs.photographer, v_name, v_email)
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_your_session');
  end if;

  v_id := 'fgu-' || md5(random()::text || clock_timestamp()::text);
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

select 'Portal FG siap untuk FG bernama sama' as status;
