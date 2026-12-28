-- ============================================================================
-- Analogi Pict · Bukti Pelunasan dari Portal Klien + Pengingat Pelunasan H-1
-- Jalankan SEKALI di Supabase > SQL Editor. Aman dijalankan ulang.
-- Tidak memakai service_role: server hanya memakai anon key, dan semua akses
-- dibatasi RLS atau fungsi yang memeriksa kode rahasia cron.
--
-- SETELAH MENJALANKAN FILE INI, isi kode rahasia cron (sama persis dengan env
-- CRON_SECRET di Vercel) dengan perintah berikut (ganti teksnya):
--
--   insert into public.app_secrets (name, value) values ('cron_secret', 'ISI-KODE-ACAK-PANJANG')
--   on conflict (name) do update set value = excluded.value;
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Aksi baru Portal Klien: submit_payment_proof
-- ----------------------------------------------------------------------------
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.portal_submissions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%action%'
  loop
    execute format('alter table public.portal_submissions drop constraint %I', c.conname);
  end loop;

  alter table public.portal_submissions
    add constraint portal_submissions_action_check
    check (
      action in (
        'start_selection',
        'submit_selection',
        'complete_final',
        'submit_feedback',
        'submit_fg_rating',
        'skip_feedback',
        'request_edit',
        'submit_payment_proof'
      )
    );
end $$;

-- ----------------------------------------------------------------------------
-- 2. Tabel bukti transfer (privat: pengunjung hanya bisa MENAMBAH, admin membaca)
-- ----------------------------------------------------------------------------
create table if not exists public.payment_proofs (
  id text primary key,
  card_hash text not null,
  client_id text not null,
  image_data text not null,
  image_sha256 text not null,
  amount_due numeric,
  ai_status text,
  ai_notes text,
  ai_amount numeric,
  created_at text
);

create index if not exists payment_proofs_client_idx on public.payment_proofs (client_id);
create index if not exists payment_proofs_sha_idx on public.payment_proofs (image_sha256);

alter table public.payment_proofs enable row level security;

drop policy if exists "admin full access" on public.payment_proofs;
create policy "admin full access" on public.payment_proofs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "client insert payment proof" on public.payment_proofs;
create policy "client insert payment proof" on public.payment_proofs
  for insert to anon, authenticated
  with check (
    public.portal_card_exists(card_hash, client_id)
    and char_length(image_data) <= 2500000
    and ai_status in ('ok', 'flag', 'unchecked')
  );

-- Status bukti untuk Portal Klien (tanpa membuka gambar atau data lain)
create or replace function public.payment_proof_status(p_card_hash text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('submitted_at', max(pp.created_at), 'count', count(*))
  from public.payment_proofs pp
  join public.portal_cards pc on pc.client_id = pp.client_id
  where pc.card_hash = p_card_hash and length(p_card_hash) = 64;
$$;

-- Deteksi gambar yang sama dipakai ulang (hanya menjawab ya/tidak)
create or replace function public.payment_proof_seen(p_sha256 text, p_client_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.payment_proofs
    where image_sha256 = p_sha256 and client_id <> p_client_id
  );
$$;

revoke all on function public.payment_proof_status(text) from public;
revoke all on function public.payment_proof_seen(text, text) from public;
grant execute on function public.payment_proof_status(text) to anon, authenticated;
grant execute on function public.payment_proof_seen(text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Kode rahasia cron (tabel tanpa policy: tidak bisa dibaca dari luar)
-- ----------------------------------------------------------------------------
create table if not exists public.app_secrets (
  name text primary key,
  value text not null
);
alter table public.app_secrets enable row level security;
revoke all on table public.app_secrets from anon, authenticated;

create or replace function public._cron_secret_ok(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(length(p_secret) >= 24, false)
    and exists (select 1 from public.app_secrets where name = 'cron_secret' and value = p_secret);
$$;
revoke all on function public._cron_secret_ok(text) from public, anon, authenticated;

-- Klien yang perlu diingatkan pelunasan: sesi pada p_photo_date, belum lunas,
-- punya email, belum mengunggah bukti, dan pengingat belum pernah terkirim.
create or replace function public.get_payment_reminder_targets(p_secret text, p_photo_date text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public._cron_secret_ok(p_secret) then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id,
      'order_id', c.order_id,
      'client_id_display', c.client_id_display,
      'client_name', c.client_name,
      'package_name', c.package_name,
      'package_price', c.package_price,
      'total_price', c.total_price,
      'paid_amount', c.paid_amount,
      'payment_status', c.payment_status,
      'photo_date', c.photo_date,
      'session_time', c.session_time,
      'status', c.status,
      'email', c.fg_workflow ->> '_client_email'
    ))
    from public.clients c
    where left(coalesce(c.photo_date, ''), 10) = p_photo_date
      and coalesce(c.payment_status, '') <> 'PAID'
      and coalesce(c.status, '') in ('confirmed', 'photo_session')
      and coalesce(c.fg_workflow ->> '_client_email', '') <> ''
      and coalesce(c.fg_workflow -> 'email_logs' -> 'pelunasan' ->> 'status', '') <> 'sent'
      and not exists (select 1 from public.payment_proofs pp where pp.client_id = c.id)
  ), '[]'::jsonb);
end $$;

-- Catat hasil kirim pengingat di riwayat email klien
create or replace function public.mark_payment_reminder(p_secret text, p_client_id text, p_log jsonb)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if not public._cron_secret_ok(p_secret) then
    return false;
  end if;
  update public.clients
  set fg_workflow = jsonb_set(
        jsonb_set(coalesce(fg_workflow, '{}'::jsonb), '{email_logs}',
                  coalesce(fg_workflow -> 'email_logs', '{}'::jsonb), true),
        '{email_logs,pelunasan}', p_log, true),
      updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  where id = p_client_id;
  return found;
end $$;

revoke all on function public.get_payment_reminder_targets(text, text) from public;
revoke all on function public.mark_payment_reminder(text, text, jsonb) from public;
grant execute on function public.get_payment_reminder_targets(text, text) to anon, authenticated;
grant execute on function public.mark_payment_reminder(text, text, jsonb) to anon, authenticated;
