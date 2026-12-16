# Pembaruan Analogi Pict — Tema Biru Langit Berawan, Portal FG, Google Calendar & Cek RAW

## Ringkasan perubahan

1. **Tema Biru Langit Berawan & Top Bar Semi-Transparan**: Latar belakang foto awan biru cerah dengan blur lembut (~7%), top bar 2-baris semi-transparan dengan floating capsule navigation dock, serta kartu frosted glass di seluruh halaman.
2. **Pengaturan > Tim Fotografer**: Setiap FG memiliki email, nomor WhatsApp, dan pilihan *"Kirim undangan Google Calendar"*. Tersedia status Google Calendar, tombol *"Sinkron Sekarang"*, dan *"Hubungkan Ulang Google"*.
3. **Google Calendar (acara sesi foto & tugas upload RAW)**: Undangan acara sesi foto otomatis dikirim saat FG ditugaskan (otomatis diperbarui jika jadwal berubah, dibatalkan jika FG diganti/dibatalkan). Setelah klien menyetor list edit, FG mendapat acara seharian *"Upload RAW"* yang otomatis digeser ke hari ini sampai RAW lengkap, lalu dihapus otomatis.
4. **Pengecekan folder RAW otomatis**: Isi subfolder `RAW` dicocokkan dengan list edit klien berdasarkan nama file (tanpa ekstensi & huruf besar/kecil). Berjalan saat web admin dibuka, tiap 15 menit, dan saat FG menekan *"RAW Selesai Diunggah"*.
5. **Upgrade Portal Tim FG**: Pilihan nama FG (tersimpan di perangkat), pengelompokan *Tugas Upload RAW Tertunda*, *Jadwal Sesi Mendatang*, *Menunggu Klien Memilih Foto*, dan *Riwayat*, detail lengkap klien, tombol *"Chat Klien via WA"* (pesan H-1 terisi otomatis), progres RAW per kode foto, serta konfirmasi sebelum lapor JPG selesai.
6. **Panel "Alur Kerja FG" di Detail Klien Admin**: Status undangan Calendar, progres RAW, tombol *"Ingatkan FG via WA"*, *"Cek Folder RAW Sekarang"*, dan *"Tandai RAW Lengkap Manual"*.
7. **Finance, Notifikasi & Dashboard**: Pencocokan transaksi berbasis `client_id`, deteksi & pembersihan *orphan transactions* di Finance, hapus satuan & bersihkan semua notifikasi + alert `raw_pending`, grafik tren sesi foto 12 bulan, serta widget **Live Weather Map Card**.

## Langkah pemasangan setelah upload ke GitHub & deploy Vercel

1. **Jalankan SQL Migrasi** `supabase/migrations/20261214_fg_calendar_raw.sql` di **Supabase > SQL Editor** (aman dijalankan ulang karena memakai `IF NOT EXISTS`).
2. **Aktifkan Google Calendar API** di Google Cloud Console pada proyek yang sama dengan OAuth Client Google yang dipakai Supabase (`APIs & Services > Library > Google Calendar API > Enable`).
3. **Tambahkan scope** `https://www.googleapis.com/auth/calendar.events` pada OAuth consent screen proyek tersebut.
4. Buka web admin Analogi Pict, masuk ke **Settings > Photographer Team**, klik **Hubungkan Ulang Google**, lalu setujui izin Google Calendar.
5. Isi email dan nomor WhatsApp tiap FG, lalu centang *"Kirim undangan Google Calendar"* untuk FG yang memakai Calendar.
