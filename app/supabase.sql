-- POS SRC Zokent. Jalankan seluruhnya di Supabase > SQL Editor (aman diulang).
-- Semua tabel berawalan pos_ agar tidak menimpa tabel yang sudah ada.

create table if not exists public.pos_profil (
  id uuid primary key references auth.users(id) on delete cascade,
  peran text not null check (peran in ('admin','kasir'))
);
create table if not exists public.pos_produk (
  id bigint generated always as identity primary key,
  barcode text not null unique,
  nama text not null,
  harga_beli bigint not null default 0 check (harga_beli >= 0),
  harga_jual bigint not null check (harga_jual >= 0),
  stok integer not null default 0 check (stok >= 0),
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now()
);
create table if not exists public.pos_transaksi (
  id bigint generated always as identity primary key,
  request_id uuid not null unique,
  total bigint not null,
  bayar bigint not null,
  kembalian bigint not null,
  kasir_id uuid not null,
  dibuat_pada timestamptz not null default now()
);
create table if not exists public.pos_item (
  id bigint generated always as identity primary key,
  transaksi_id bigint not null references public.pos_transaksi(id),
  produk_id bigint not null references public.pos_produk(id),
  nama text not null,
  harga bigint not null,
  harga_beli bigint not null,
  qty integer not null check (qty > 0),
  subtotal bigint not null
);
create table if not exists public.pos_stok_log (
  id bigint generated always as identity primary key,
  produk_id bigint not null references public.pos_produk(id),
  perubahan integer not null,
  alasan text not null,
  referensi text,
  user_id uuid,
  dibuat_pada timestamptz not null default now()
);
create unique index if not exists pos_stok_log_masuk_unik
  on public.pos_stok_log(referensi) where alasan in ('masuk','koreksi');

create or replace function public.pos_peran() returns text
language sql stable security definer set search_path = public as
$$ select peran from pos_profil where id = auth.uid() $$;

-- Penjualan: transaksi + item + potong stok dalam satu kali proses
create or replace function public.pos_jual(p_request_id uuid, p_items jsonb, p_bayar bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_trx pos_transaksi;
  v_p pos_produk;
  r record;
  v_total bigint := 0;
begin
  if coalesce(pos_peran(),'') not in ('admin','kasir') then
    raise exception 'Akun tidak punya akses kasir';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_request_id::text));
  select * into v_trx from pos_transaksi where request_id = p_request_id;

  if v_trx.id is null then
    if p_items is null or jsonb_array_length(p_items) = 0 then
      raise exception 'Keranjang kosong';
    end if;
    insert into pos_transaksi(request_id,total,bayar,kembalian,kasir_id)
    values (p_request_id,0,p_bayar,0,auth.uid()) returning * into v_trx;

    for r in
      select (x->>'produk_id')::bigint as pid, sum((x->>'qty')::int)::int as qty
      from jsonb_array_elements(p_items) x group by 1 order by 1
    loop
      select * into v_p from pos_produk where id = r.pid and aktif for update;
      if v_p.id is null then raise exception 'Produk tidak ditemukan'; end if;
      if r.qty is null or r.qty <= 0 then raise exception 'Jumlah tidak valid'; end if;
      if v_p.stok < r.qty then
        raise exception 'Stok % tinggal %', v_p.nama, v_p.stok;
      end if;
      update pos_produk set stok = stok - r.qty where id = v_p.id;
      insert into pos_item(transaksi_id,produk_id,nama,harga,harga_beli,qty,subtotal)
      values (v_trx.id,v_p.id,v_p.nama,v_p.harga_jual,v_p.harga_beli,r.qty,v_p.harga_jual*r.qty);
      insert into pos_stok_log(produk_id,perubahan,alasan,referensi,user_id)
      values (v_p.id,-r.qty,'jual',v_trx.id::text,auth.uid());
      v_total := v_total + v_p.harga_jual * r.qty;
    end loop;

    if p_bayar is null or p_bayar < v_total then raise exception 'Uang bayar kurang'; end if;
    update pos_transaksi set total = v_total, kembalian = p_bayar - v_total
    where id = v_trx.id returning * into v_trx;
  end if;

  return jsonb_build_object(
    'nomor', v_trx.id, 'total', v_trx.total, 'bayar', v_trx.bayar,
    'kembalian', v_trx.kembalian, 'waktu', v_trx.dibuat_pada,
    'items', (select jsonb_agg(jsonb_build_object('nama',nama,'harga',harga,'qty',qty,'subtotal',subtotal) order by id)
              from pos_item where transaksi_id = v_trx.id));
end $$;

-- Barang masuk (qty minus = koreksi stok). Khusus admin.
create or replace function public.pos_barang_masuk(
  p_request_id uuid, p_barcode text, p_nama text,
  p_harga_beli bigint, p_harga_jual bigint, p_qty integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_p pos_produk; v_kode text := trim(coalesce(p_barcode,''));
begin
  if coalesce(pos_peran(),'') <> 'admin' then raise exception 'Hanya admin'; end if;
  perform pg_advisory_xact_lock(hashtext(p_request_id::text));

  select p.* into v_p from pos_stok_log l join pos_produk p on p.id = l.produk_id
  where l.referensi = p_request_id::text and l.alasan in ('masuk','koreksi');
  if v_p.id is not null then return to_jsonb(v_p); end if;

  if v_kode = '' or coalesce(p_qty,0) = 0 then raise exception 'Barcode dan jumlah wajib diisi'; end if;
  perform pg_advisory_xact_lock(hashtext(v_kode));
  select * into v_p from pos_produk where barcode = v_kode for update;

  if v_p.id is null then
    if coalesce(trim(p_nama),'') = '' or p_harga_jual is null or p_qty < 0 then
      raise exception 'Barang baru: isi nama, harga jual, dan jumlah positif';
    end if;
    insert into pos_produk(barcode,nama,harga_beli,harga_jual,stok)
    values (v_kode,trim(p_nama),coalesce(p_harga_beli,0),p_harga_jual,p_qty)
    returning * into v_p;
  else
    if v_p.stok + p_qty < 0 then raise exception 'Stok tidak boleh minus'; end if;
    update pos_produk set
      nama = coalesce(nullif(trim(p_nama),''), nama),
      harga_beli = coalesce(p_harga_beli, harga_beli),
      harga_jual = coalesce(p_harga_jual, harga_jual),
      stok = stok + p_qty, aktif = true
    where id = v_p.id returning * into v_p;
  end if;

  insert into pos_stok_log(produk_id,perubahan,alasan,referensi,user_id)
  values (v_p.id,p_qty,case when p_qty>0 then 'masuk' else 'koreksi' end,p_request_id::text,auth.uid());
  return to_jsonb(v_p);
end $$;

-- Keamanan: tulis hanya lewat fungsi di atas
alter table public.pos_profil enable row level security;
alter table public.pos_produk enable row level security;
alter table public.pos_transaksi enable row level security;
alter table public.pos_item enable row level security;
alter table public.pos_stok_log enable row level security;

revoke all on public.pos_profil, public.pos_produk, public.pos_transaksi, public.pos_item, public.pos_stok_log from anon, authenticated;
grant select on public.pos_profil, public.pos_produk, public.pos_transaksi, public.pos_item, public.pos_stok_log to authenticated;

drop policy if exists p_profil on public.pos_profil;
create policy p_profil on public.pos_profil for select to authenticated using (id = auth.uid());
drop policy if exists p_produk on public.pos_produk;
create policy p_produk on public.pos_produk for select to authenticated using (public.pos_peran() in ('admin','kasir'));
drop policy if exists p_trx on public.pos_transaksi;
create policy p_trx on public.pos_transaksi for select to authenticated using (public.pos_peran() = 'admin');
drop policy if exists p_item on public.pos_item;
create policy p_item on public.pos_item for select to authenticated using (public.pos_peran() = 'admin');
drop policy if exists p_log on public.pos_stok_log;
create policy p_log on public.pos_stok_log for select to authenticated using (public.pos_peran() = 'admin');

revoke execute on function public.pos_jual(uuid,jsonb,bigint) from public, anon;
revoke execute on function public.pos_barang_masuk(uuid,text,text,bigint,bigint,integer) from public, anon;
grant execute on function public.pos_jual(uuid,jsonb,bigint) to authenticated;
grant execute on function public.pos_barang_masuk(uuid,text,text,bigint,bigint,integer) to authenticated;

-- SETELAH membuat user di Authentication > Users, daftarkan perannya:
-- insert into public.pos_profil(id,peran) select id,'admin' from auth.users where email='EMAIL_ADMIN';
-- insert into public.pos_profil(id,peran) select id,'kasir' from auth.users where email='EMAIL_KASIR';

-- ===== TOKO ONLINE =====
alter table public.pos_produk add column if not exists foto_url text;
alter table public.pos_produk add column if not exists tampil boolean not null default true;
alter table public.pos_produk add column if not exists kategori text not null default 'sembako';

create table if not exists public.toko_setelan (
  id integer primary key default 1 check (id = 1),
  wa text not null default '',
  info_bayar text not null default ''
);
insert into public.toko_setelan(id) values (1) on conflict do nothing;
alter table public.toko_setelan add column if not exists promo text not null default '';
update public.toko_setelan set wa = '6283863000922' where wa = '';

create table if not exists public.toko_pesanan (
  id bigint generated always as identity primary key,
  ref uuid not null unique,
  nama text not null, hp text not null, alamat text not null, metode text not null,
  total bigint not null default 0,
  status text not null default 'baru' check (status in ('baru','dibayar','batal')),
  transaksi_id bigint references public.pos_transaksi(id),
  dibuat_pada timestamptz not null default now()
);
create table if not exists public.toko_item (
  id bigint generated always as identity primary key,
  pesanan_id bigint not null references public.toko_pesanan(id),
  produk_id bigint not null references public.pos_produk(id),
  nama text not null, harga bigint not null,
  qty integer not null check (qty > 0)
);

alter table public.toko_setelan enable row level security;
alter table public.toko_pesanan enable row level security;
alter table public.toko_item enable row level security;
revoke all on public.toko_setelan, public.toko_pesanan, public.toko_item from anon, authenticated;
grant select on public.toko_setelan to anon, authenticated;
grant update on public.toko_setelan to authenticated;
grant select on public.toko_pesanan, public.toko_item to authenticated;
drop policy if exists s_baca on public.toko_setelan;
create policy s_baca on public.toko_setelan for select to anon, authenticated using (true);
drop policy if exists s_ubah on public.toko_setelan;
create policy s_ubah on public.toko_setelan for update to authenticated
  using (public.pos_peran() = 'admin') with check (public.pos_peran() = 'admin');
drop policy if exists o_baca on public.toko_pesanan;
create policy o_baca on public.toko_pesanan for select to authenticated using (public.pos_peran() in ('admin','kasir'));
drop policy if exists oi_baca on public.toko_item;
create policy oi_baca on public.toko_item for select to authenticated using (public.pos_peran() in ('admin','kasir'));

-- Katalog publik: tanpa harga beli
drop function if exists public.toko_katalog();
create function public.toko_katalog()
returns table (id bigint, nama text, harga bigint, stok integer, foto_url text, kategori text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nama, p.harga_jual, p.stok, p.foto_url, p.kategori from pos_produk p
  where p.aktif and p.tampil and p.harga_jual > 0 order by (p.stok = 0), p.nama
$$;

-- Pesanan pelanggan: harga dihitung di database, stok belum dipotong
create or replace function public.toko_pesan(
  p_ref uuid, p_nama text, p_hp text, p_alamat text, p_metode text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o toko_pesanan; p pos_produk; r record; v_total bigint := 0;
  v_hp text := regexp_replace(coalesce(p_hp,''), '\D', '', 'g');
begin
  perform pg_advisory_xact_lock(hashtext('toko_pesan'));
  select * into o from toko_pesanan where ref = p_ref;
  if o.id is null then
    if length(trim(coalesce(p_nama,''))) not between 1 and 60 then raise exception 'Isi nama'; end if;
    if v_hp <> '' and length(v_hp) not between 9 and 15 then raise exception 'Nomor HP tidak valid'; end if;
    if length(coalesce(p_alamat,'')) > 200 then raise exception 'Alamat terlalu panjang'; end if;
    if p_metode is null or p_metode not in ('transfer','di tempat') then raise exception 'Pilih cara bayar'; end if;
    if p_items is null or jsonb_array_length(p_items) not between 1 and 30 then
      raise exception 'Keranjang kosong atau lebih dari 30 jenis'; end if;
    -- pembatas pesanan iseng
    if v_hp <> '' and (select count(*) from toko_pesanan where hp = v_hp and status = 'baru') >= 3 then
      raise exception 'Masih ada 3 pesanan yang belum diproses. Hubungi toko.'; end if;
    if (select count(*) from toko_pesanan where dibuat_pada > now() - interval '1 hour') >= 60 then
      raise exception 'Toko sedang ramai, coba lagi nanti'; end if;
    insert into toko_pesanan(ref,nama,hp,alamat,metode)
    values (p_ref, trim(p_nama), v_hp, trim(coalesce(p_alamat,'')), p_metode) returning * into o;
    for r in select (x->>'id')::bigint as pid, sum((x->>'qty')::int)::int as qty
             from jsonb_array_elements(p_items) x group by 1 loop
      select * into p from pos_produk where id = r.pid and aktif and tampil and harga_jual > 0;
      if p.id is null then raise exception 'Ada barang yang sudah tidak dijual'; end if;
      if r.qty is null or r.qty <= 0 then raise exception 'Jumlah tidak valid'; end if;
      if r.qty > p.stok then raise exception 'Stok % tinggal %', p.nama, p.stok; end if;
      insert into toko_item(pesanan_id,produk_id,nama,harga,qty) values (o.id,p.id,p.nama,p.harga_jual,r.qty);
      v_total := v_total + p.harga_jual * r.qty;
    end loop;
    update toko_pesanan set total = v_total where id = o.id returning * into o;
  end if;
  return jsonb_build_object('nomor', o.id, 'total', o.total,
    'items', (select jsonb_agg(jsonb_build_object('nama',nama,'harga',harga,'qty',qty) order by id)
              from toko_item where pesanan_id = o.id));
end $$;

-- Petugas menandai dibayar (stok dipotong, masuk omzet) atau batal
create or replace function public.toko_proses(p_id bigint, p_bayar boolean)
returns void language plpgsql security definer set search_path = public as $$
declare o toko_pesanan; r record; p pos_produk; v_trx bigint;
begin
  if coalesce(pos_peran(),'') not in ('admin','kasir') then raise exception 'Akses ditolak'; end if;
  select * into o from toko_pesanan where id = p_id for update;
  if o.id is null or o.status <> 'baru' then raise exception 'Pesanan sudah diproses'; end if;
  if not p_bayar then update toko_pesanan set status = 'batal' where id = o.id; return; end if;
  insert into pos_transaksi(request_id,total,bayar,kembalian,kasir_id)
  values (o.ref,o.total,o.total,0,auth.uid()) returning id into v_trx;
  for r in select * from toko_item where pesanan_id = o.id order by produk_id loop
    select * into p from pos_produk where id = r.produk_id for update;
    if p.stok < r.qty then raise exception 'Stok % tinggal %', p.nama, p.stok; end if;
    update pos_produk set stok = stok - r.qty where id = p.id;
    insert into pos_item(transaksi_id,produk_id,nama,harga,harga_beli,qty,subtotal)
    values (v_trx,p.id,r.nama,r.harga,p.harga_beli,r.qty,r.harga*r.qty);
    insert into pos_stok_log(produk_id,perubahan,alasan,referensi,user_id)
    values (p.id,-r.qty,'online',o.id::text,auth.uid());
  end loop;
  update toko_pesanan set status = 'dibayar', transaksi_id = v_trx where id = o.id;
end $$;

-- Barang masuk / ubah data barang dalam satu proses
drop function if exists public.toko_simpan(uuid,text,text,bigint,bigint,integer,text,boolean);
create or replace function public.toko_simpan(
  p_request_id uuid, p_barcode text, p_nama text, p_beli bigint, p_jual bigint,
  p_qty integer, p_foto text, p_tampil boolean, p_kategori text)
returns integer language plpgsql security definer set search_path = public as $$
declare v_stok integer;
begin
  if coalesce(pos_peran(),'') <> 'admin' then raise exception 'Hanya pemilik'; end if;
  if coalesce(p_qty,0) <> 0 then
    perform pos_barang_masuk(p_request_id,p_barcode,p_nama,p_beli,p_jual,p_qty);
  end if;
  update pos_produk set nama = coalesce(nullif(trim(p_nama),''),nama),
    harga_beli = p_beli, harga_jual = p_jual, tampil = p_tampil, kategori = p_kategori,
    foto_url = coalesce(p_foto, foto_url)
  where barcode = trim(p_barcode) returning stok into v_stok;
  if v_stok is null then raise exception 'Barang baru: jumlah masuk harus lebih dari 0'; end if;
  return v_stok;
end $$;

revoke execute on function public.toko_proses(bigint,boolean),
  public.toko_simpan(uuid,text,text,bigint,bigint,integer,text,boolean,text) from public, anon;
grant execute on function public.toko_proses(bigint,boolean),
  public.toko_simpan(uuid,text,text,bigint,bigint,integer,text,boolean,text) to authenticated;
grant execute on function public.toko_katalog(),
  public.toko_pesan(uuid,text,text,text,text,jsonb) to anon, authenticated;

-- Foto produk (dilewati bila tidak ada Storage)
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id,name,public) values ('foto-produk','foto-produk',true) on conflict do nothing;
    drop policy if exists foto_unggah on storage.objects;
    create policy foto_unggah on storage.objects for insert to authenticated
      with check (bucket_id = 'foto-produk' and public.pos_peran() = 'admin');
  end if;
end $$;

-- Batasi unggahan foto: gambar saja, maksimal 2 MB
update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp']
where id = 'foto-produk';

-- Rokok hanya dijual di kasir, tidak lewat toko online (PP 28/2024 Pasal 434)
do $$ declare d text; begin
  d := pg_get_functiondef('public.toko_katalog()'::regprocedure);
  if position('rokok' in d) = 0 then
    execute replace(d, 'p.aktif and p.tampil and p.harga_jual > 0', 'p.aktif and p.tampil and p.harga_jual > 0 and p.kategori <> ''rokok''');
  end if;
  d := pg_get_functiondef('public.toko_pesan(uuid,text,text,text,text,jsonb)'::regprocedure);
  if position('rokok' in d) = 0 then
    execute replace(d, 'id = r.pid and aktif and tampil and harga_jual > 0', 'id = r.pid and aktif and tampil and harga_jual > 0 and kategori <> ''rokok''');
  end if;
end $$;
