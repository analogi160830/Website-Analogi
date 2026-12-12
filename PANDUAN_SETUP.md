# Panduan Setup Web Analogi Pict

Panduan ini membawa kamu dari file zip sampai web online di Vercel (domain gratis `xxx.vercel.app`).
Perkiraan waktu: 45–60 menit untuk pertama kali. Ikuti urutannya, karena beberapa langkah butuh
data dari langkah sebelumnya.

Yang kamu butuhkan:

- Akun **GitHub** (tempat menyimpan kode)
- Akun **Vercel** (hosting web, login pakai GitHub)
- Akun **Supabase** (database)
- Akun **Google** khusus admin Analogi Pict (disarankan Gmail khusus studio, bukan Gmail pribadi)

---

## 1. Upload kode ke GitHub

1. Buka https://github.com/new → nama repo misalnya `analogi-pict` → pilih **Private** → Create.
2. Ekstrak zip `analogi-pict-web.zip` di laptop.
3. Cara termudah: pakai **GitHub Desktop** → *Add existing repository* → pilih folder hasil ekstrak →
   *Publish repository*. (Bisa juga drag & drop file lewat tombol *uploading an existing file* di halaman repo,
   tapi folder `node_modules` jangan ikut diupload. Folder itu memang tidak ada di zip.)

## 2. Supabase (database)

1. Buka https://supabase.com → **New project**. Region: **Southeast Asia (Singapore)**. Simpan password database.
2. Setelah project siap, buka **SQL Editor → New query**. Salin seluruh isi file `supabase/schema.sql`,
   tempel, lalu klik **Run**. Harus muncul "Success".
3. Masih di SQL Editor, jalankan perintah ini (ganti dengan Gmail admin kamu):

   ```sql
   insert into public.app_admins (email) values ('emailadmin@gmail.com');
   ```

4. Buka **Project Settings → API**. Catat dua nilai:
   - **Project URL** → nanti diisi ke `VITE_SUPABASE_URL`
   - **anon public key** → nanti diisi ke `VITE_SUPABASE_ANON_KEY`

   Jangan pernah memakai kunci `service_role` di web ini.

## 3. Google Cloud (login Google admin + Google Drive)

1. Buka https://console.cloud.google.com → buat project baru, misalnya `Analogi Pict`.
2. **APIs & Services → Library** → cari **Google Drive API** → **Enable**.
3. **APIs & Services → OAuth consent screen**:
   - User type: **External** → isi nama aplikasi "Analogi Pict" dan email.
   - Scopes: tambahkan `.../auth/drive`.
   - **Test users**: tambahkan Gmail admin kamu. Biarkan status **Testing** (tidak perlu verifikasi Google
     karena yang login hanya admin).
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized redirect URIs: `https://<kode-project-supabase>.supabase.co/auth/v1/callback`
     (kode project terlihat di Project URL Supabase)
   - Catat **Client ID** dan **Client secret**.
5. (Opsional, disarankan) **Create credentials → API key**. Batasi key itu ke **Google Drive API**.
   Key ini dipakai galeri Portal Klien untuk membaca folder JPG → isi ke `VITE_GOOGLE_API_KEY`.

## 4. Sambungkan Google ke Supabase

1. Supabase → **Authentication → Sign In / Providers → Google** → Enable → tempel Client ID & Client secret → Save.
2. **Authentication → URL Configuration**:
   - **Site URL**: isi URL Vercel kamu (langkah 5). Untuk sementara boleh `http://localhost:3000`.
   - **Redirect URLs**: tambahkan `https://analogi-pict.vercel.app` (sesuaikan) dan `http://localhost:3000`.

## 5. Deploy ke Vercel

1. Buka https://vercel.com/new → **Import** repo `analogi-pict` dari GitHub.
2. Framework Preset: biarkan (**Other**). Build & output sudah diatur oleh `vercel.json`.
3. Buka bagian **Environment Variables**, lalu isi sesuai file `.env.example`:

   | Nama | Isi |
   |---|---|
   | `VITE_SUPABASE_URL` | Project URL dari Supabase |
   | `VITE_SUPABASE_ANON_KEY` | anon public key |
   | `VITE_ADMIN_EMAIL` | Gmail admin (sama dengan yang di-insert ke `app_admins`) |
   | `ADMIN_USERNAME` | username login cadangan, bebas |
   | `ADMIN_PASSWORD` | password login cadangan (min. 8 karakter) |
   | `FG_ACCESS_PIN` | kode akses Portal Fotografer (min. 6 karakter) |
   | `SESSION_SECRET` | teks acak panjang (40+ karakter, ketik asal saja) |
   | `VITE_BANK_NAME`, `VITE_BANK_ACCOUNT_NUMBER`, `VITE_BANK_ACCOUNT_HOLDER` | rekening (boleh menyusul) |
   | `GEMINI_API_KEY` | opsional, untuk AI Insights |
   | `VITE_GOOGLE_API_KEY` | opsional, dari langkah 3.5 |

4. Klik **Deploy**. Setelah selesai, kamu dapat URL seperti `https://analogi-pict.vercel.app`.
5. Kembali ke Supabase → **URL Configuration** → ganti **Site URL** ke URL Vercel tadi.

> Setiap kali kamu mengubah Environment Variables di Vercel, buka tab **Deployments** → titik tiga →
> **Redeploy**, supaya nilainya terpakai.

## 6. Login pertama & data contoh

1. Buka URL web → klik **Admin Sign In** (pojok kanan bawah) → **Sign in as Admin with Google**.
2. Google mungkin menampilkan peringatan "Google hasn't verified this app". Itu normal untuk mode Testing:
   klik **Continue**.
3. Saat pertama login, database masih kosong, jadi sistem otomatis mengisi **15 klien contoh + 3 booking request**.
   PIN tiap klien contoh terlihat di panel detail klien (Main Database → klik baris → bagian Client Portal Access).
   Kamu bisa memakainya untuk mencoba Portal Klien.
4. Tombol **Sign in with Google** di header admin juga menghubungkan Google Drive (untuk folder klien, invoice, dan backup).

## 7. Atur Settings sebelum dipakai

Buka **Settings**, lalu isi:

- **Admin WhatsApp Number**: nomor yang dipakai semua tombol "Contact Admin".
- **Photographer Team**: hapus "Photographer A/B/C", lalu tambahkan nama fotografer asli.
- **Photography Packages / Add-on Services**: ganti harga & isi paket (semuanya masih placeholder).
- **Google Drive & Folders**: tempel link folder induk Drive studio dan link folder template Announcement.
- **WhatsApp Message Templates**: sesuaikan gaya bahasa.

## 8. Mulai dipakai sungguhan

Settings → **Backup & Reset** → **Clear All Data** untuk menghapus semua data contoh (klien, request,
transaksi, notifikasi). Paket, fotografer, template, dan pengaturan Drive tetap tersimpan.

## 9. Mengganti foto sementara dengan foto sendiri

Semua foto ada di folder `public/images/analogi/`. Timpa file dengan **nama yang sama persis**:

| File | Dipakai di | Ukuran disarankan |
|---|---|---|
| `hero.jpg` | foto besar halaman depan & form reservasi | potret, ±1200×1500 px |
| `banner.jpg` | banner dashboard admin | potret/persegi, ±1200×1400 px |
| `banner-side-1.jpg` | foto kecil kolase (atas) | ±800×700 px |
| `banner-side-2.jpg` | foto kecil kolase (bawah) | ±900×600 px |
| `portal.jpg` | cadangan untuk portal | ±800×700 px |
| `logo.svg` | logo (juga `public/icon.svg`) | SVG atau ganti ke PNG |

Upload ulang ke GitHub (GitHub Desktop → Commit → Push). Vercel otomatis deploy ulang dalam ±1 menit.
Kompres foto dulu (misalnya lewat squoosh.app, kualitas 80%) agar web tetap cepat.

## 10. Menjalankan di laptop (opsional)

```bash
npm install --legacy-peer-deps
cp .env.example .env     # lalu isi nilainya
npm run dev              # buka http://localhost:3000
```

---

## Yang berbeda dari Bestari

- **PIN Portal Klien**: 5 digit acak (dulu tanggal booking DDMM yang mudah ditebak). Ada batas 20 percobaan
  gagal per 15 menit per alamat IP di database.
- **Password admin & kode FG** wajib diisi lewat env. Tidak ada password bawaan di kode.
- **Database hanya Supabase** (Firebase dihapus). Tabel kartu portal & jadwal FG tidak bisa dibaca publik;
  aksesnya hanya lewat fungsi yang mencocokkan hash ID+PIN atau kode FG.
- **Rekening bank** dibaca dari env, jadi tidak perlu mengubah kode.
- Folder backup Drive dibuat otomatis di Drive admin dengan nama "Analogi Pict Backups".
- Seluruh tampilan berbahasa Inggris.

## Catatan jujur (batasan yang perlu diketahui)

- **Login cadangan (username/password)** hanya membuka dashboard. Data baru tersimpan ke Supabase kalau
  admin login dengan Google. Pakai login cadangan hanya saat darurat.
- **Akses Google Drive** dari login Google berlaku ±1 jam. Bila tombol Drive minta login lagi, klik saja
  "Sign in with Google" kembali.
- **Kode Portal FG** dipakai bersama satu tim. Bila ada fotografer yang keluar, ganti `FG_ACCESS_PIN` di Vercel,
  redeploy, lalu buka dashboard admin sekali supaya jadwal tersinkron ulang.
- Foto di web sudah memakai foto asli Analogi Pict (dikompres ke JPG ±60–220 KB agar web tetap cepat).
