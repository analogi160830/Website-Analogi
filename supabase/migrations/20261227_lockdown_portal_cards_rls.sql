-- =============================================================================
-- Bestari Graduation V3: Lockdown Total Akses Publik Tabel `portal_cards`
-- =============================================================================
-- Masalah sebelumnya:
--   Migrasi lama hanya menghapus policy "Public read portal_cards by hash",
--   padahal di database produksi masih ada policy bernama `portal_cards_public_read`
--   sehingga siapa pun (role `anon`) tetap bisa membaca seluruh baris `portal_cards`.
--
-- Solusi:
--   1. Hapus policy `portal_cards_public_read` dan `"Public read portal_cards by hash"`.
--   2. Sapu bersih SELURUH policy SELECT/ALL milik `anon` atau `public` pada
--      `public.portal_cards` secara dinamis agar tidak ada celah akibat beda nama.
--   3. Cabut hak SELECT langsung dari role `anon` pada `public.portal_cards`.
--      Seluruh login portal (ID+PIN dan Google) kini wajib melalui server.ts
--      yang diverifikasi dengan rate limit, cooldown, dan HttpOnly cookie 4 jam.
-- =============================================================================

alter table public.portal_cards enable row level security;

drop policy if exists portal_cards_public_read on public.portal_cards;
drop policy if exists "portal_cards_public_read" on public.portal_cards;
drop policy if exists "Public read portal_cards by hash" on public.portal_cards;

do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'portal_cards'
      and cmd in ('SELECT', 'ALL')
      and (
        'anon' = any(roles)
        or 'public' = any(roles)
      )
  loop
    execute format('drop policy if exists %I on public.portal_cards', pol.policyname);
  end loop;
end $$;

-- Cabut izin SELECT langsung dari role anon (server.ts menggunakan service_role)
revoke select on table public.portal_cards from anon;

-- Verifikasi akhir (harus menghasilkan 0 baris untuk role anon/public):
-- select policyname, roles, cmd, qual
-- from pg_policies
-- where schemaname = 'public' and tablename = 'portal_cards';
