-- =====================================================================
-- Rekap Perjalanan Dinas - skema Supabase
-- Jalankan di Supabase Dashboard > SQL Editor (sekali saja), lalu jalankan seed.sql
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Helper: angka bulan -> romawi ----------
create or replace function public.bulan_romawi(m int) returns text
language sql immutable as $$
  select (array['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'])[m];
$$;

create or replace function public.bulan_indonesia(m int) returns text
language sql immutable as $$
  select (array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus',
                'September','Oktober','November','Desember'])[m];
$$;

-- ---------- Master data ----------
create table if not exists public.customers (
  id bigint generated always as identity primary key,
  name text not null unique
);

create table if not exists public.cost_centers (
  code text primary key,
  name text not null default ''
);

-- ---------- 1. No Surat & Form Pengajuan Dinas ----------
-- Satu baris = satu orang. Orang dalam perjalanan yang sama berbagi group_id & no_urut.
create table if not exists public.surat_dinas (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  no_urut int not null,
  tahun int not null,
  bulan text not null,                       -- romawi, diisi otomatis dari tgl_berangkat
  kode text not null default 'DN' check (kode in ('DN','LN')),
  user_name text not null,
  tgl_berangkat date not null,
  tgl_pulang date not null,
  tujuan text not null,
  ket_dinas text,
  cost_center text,
  so_po_ir text,
  inisial text,
  lama_hari int generated always as (tgl_pulang - tgl_berangkat + 1) stored,
  created_at timestamptz not null default now(),
  check (tgl_pulang >= tgl_berangkat),
  unique (group_id, user_name)
);
create index if not exists surat_dinas_tahun_no_idx on public.surat_dinas (tahun, no_urut);

-- ---------- 2. Pengajuan Dana ----------
create table if not exists public.pengajuan_dana (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  user_name text not null,
  tgl_pengajuan date,
  tgl_berangkat date not null,
  tgl_pulang date not null,
  cost_center text,
  so_po_ir text,
  tujuan text not null,
  ket_dinas text,
  jumlah_dana numeric(15,2) not null default 0,
  beban_perusahaan text check (beban_perusahaan in ('FBI','TGS','JFI','HI','GMS')),
  settle boolean not null default false,
  created_at timestamptz not null default now(),
  check (tgl_pulang >= tgl_berangkat)
);

-- ---------- 3. Settlement ----------
create table if not exists public.settlement (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  bulan text not null,                       -- nama bulan, diisi otomatis dari tgl_berangkat
  tgl_berangkat date not null,
  tgl_pulang date not null,
  so_po_ir text,
  beban_perusahaan text check (beban_perusahaan in ('FBI','TGS','JFI','HI','GMS')),
  cost_center text,
  tujuan text not null,
  user_name text not null,
  ket_dinas text,
  est_hari int,
  actual_hari int,
  tiket_hotel numeric(15,2) not null default 0,
  makan numeric(15,2) not null default 0,
  biaya_pengganti numeric(15,2) not null default 0,
  komunikasi numeric(15,2) not null default 0,
  transportasi numeric(15,2) not null default 0,
  lain_lain numeric(15,2) not null default 0,
  lain_lain_ket text,
  amount numeric(15,2) generated always as
    (tiket_hotel + makan + biaya_pengganti + komunikasi + transportasi + lain_lain) stored,
  remark text check (remark in ('Operational','Instalasi')),
  tgl_settle date,
  created_at timestamptz not null default now(),
  check (tgl_pulang >= tgl_berangkat)
);

-- ---------- Trigger: tahun & bulan otomatis dari tanggal berangkat ----------
create or replace function public.trg_surat_dinas_fill() returns trigger
language plpgsql as $$
begin
  new.tahun := extract(year from new.tgl_berangkat)::int;
  new.bulan := public.bulan_romawi(extract(month from new.tgl_berangkat)::int);
  return new;
end $$;

drop trigger if exists surat_dinas_fill on public.surat_dinas;
create trigger surat_dinas_fill before insert or update on public.surat_dinas
for each row execute function public.trg_surat_dinas_fill();

create or replace function public.trg_settlement_fill() returns trigger
language plpgsql as $$
begin
  new.bulan := public.bulan_indonesia(extract(month from new.tgl_berangkat)::int);
  return new;
end $$;

drop trigger if exists settlement_fill on public.settlement;
create trigger settlement_fill before insert or update on public.settlement
for each row execute function public.trg_settlement_fill();

-- ---------- RPC: simpan perjalanan (1 nomor surat untuk banyak orang) ----------
-- Nomor = max(no_urut)+1 pada tahun keberangkatan -> otomatis kembali ke 001 tiap tahun baru.
-- Advisory lock mencegah dua orang mendapat nomor sama saat menyimpan bersamaan.
create or replace function public.simpan_surat_dinas(p jsonb) returns jsonb
language plpgsql as $$
declare
  v_group uuid;
  v_tahun int;
  v_no int;
  v_old_tahun int;
  v_old_no int;
  u text;
begin
  v_tahun := extract(year from (p->>'tgl_berangkat')::date)::int;
  perform pg_advisory_xact_lock(hashtext('surat_dinas_' || v_tahun));

  v_group := nullif(p->>'group_id', '')::uuid;

  if v_group is not null then
    -- mode edit: pertahankan nomor kalau tahunnya tidak berubah
    select tahun, no_urut into v_old_tahun, v_old_no
      from public.surat_dinas where group_id = v_group limit 1;
    delete from public.surat_dinas where group_id = v_group;
    if v_old_tahun = v_tahun then
      v_no := v_old_no;
    end if;
  else
    v_group := gen_random_uuid();
  end if;

  if v_no is null then
    select coalesce(max(no_urut), 0) + 1 into v_no
      from public.surat_dinas where tahun = v_tahun;
  end if;

  for u in select jsonb_array_elements_text(p->'users') loop
    insert into public.surat_dinas
      (group_id, no_urut, tahun, bulan, kode, user_name, tgl_berangkat, tgl_pulang,
       tujuan, ket_dinas, cost_center, so_po_ir, inisial)
    values
      (v_group, v_no, v_tahun, '', coalesce(p->>'kode', 'DN'), trim(u),
       (p->>'tgl_berangkat')::date, (p->>'tgl_pulang')::date,
       p->>'tujuan', nullif(p->>'ket_dinas',''), nullif(p->>'cost_center',''),
       nullif(p->>'so_po_ir',''), nullif(p->>'inisial',''));
  end loop;

  return jsonb_build_object('group_id', v_group, 'no_urut', v_no, 'tahun', v_tahun);
end $$;

-- ---------- Row Level Security: hanya user yang login ----------
alter table public.customers      enable row level security;
alter table public.cost_centers   enable row level security;
alter table public.surat_dinas    enable row level security;
alter table public.pengajuan_dana enable row level security;
alter table public.settlement     enable row level security;

do $$
declare t text;
begin
  foreach t in array array['customers','cost_centers','surat_dinas','pengajuan_dana','settlement']
  loop
    execute format('drop policy if exists "auth all" on public.%I', t);
    execute format(
      'create policy "auth all" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
-- Jalankan sekali di SQL Editor kalau muncul "permission denied for table ..."
-- atau data (mis. Master Data) tampil kosong padahal sudah di-seed.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
alter default privileges in schema public
  grant execute on functions to authenticated;
