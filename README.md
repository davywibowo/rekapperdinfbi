# Rekap Perjalanan Dinas (Next.js + Supabase)

## Setup
1. Buat project di https://supabase.com
2. Supabase Dashboard > **SQL Editor**: jalankan `supabase/schema.sql`, lalu `supabase/seed.sql` (isi 923 customer + 102 cost center dari Excel).
3. **Authentication > Users > Add user**: buat email + password untuk login. (Matikan "Allow new users to sign up" di Authentication > Providers > Email agar orang luar tidak bisa daftar.)
4. `cp .env.example .env.local`, isi `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Project Settings > API).
5. `npm install && npm run dev` -> http://localhost:3000

## Menu
- **No Surat & Form Pengajuan Dinas** – bulan (romawi) & tahun otomatis dari tgl berangkat; no surat otomatis 001, 002, ... dan reset 001 tiap tahun; banyak orang dalam satu perjalanan = satu nomor.
- **Pengajuan Dana** – banyak orang sekaligus, jumlah dana & status settle per orang.
- **Settlement** – bulan otomatis, amount = jumlah semua biaya, biaya per orang.
- **Master Data** – List Customer & Cost Center (dipakai sebagai autocomplete).

## Export Excel
Tombol **Export semua sheet** di sidebar mengunduh seluruh menu dalam satu file .xlsx (`rekap-perdin-semua-menu-<tanggal>.xlsx`), satu sheet per menu: No Surat & Form Pengajuan Dinas, Pengajuan Dana, Settlement, List Customer, Cost Center. Nama sheet & judul kolom sama dengan template import, jadi file hasil export bisa di-import lagi.

## Import Excel
Tiap menu punya tombol **Import Excel**. Pakai file .xlsx dengan format sama seperti `public/template-import.xlsx` (nama sheet & judul kolom sama). Ada preview + peringatan sebelum disimpan, dan data yang sudah ada dilewati (tidak dobel). Menu Master Data mengimport sheet List Customer & Cost Center.

Deploy: push ke GitHub lalu import ke Vercel, isi 2 environment variable di atas.
