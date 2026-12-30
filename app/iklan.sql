-- Iklan promo (slide) di toko online. Jalankan setelah supabase.sql; aman diulang.
create table if not exists public.toko_iklan (
  id bigint generated always as identity primary key,
  judul text not null check (length(trim(judul)) between 1 and 60),
  ket text not null default '' check (length(ket) <= 120),
  foto_url text,
  produk_id bigint references public.pos_produk(id) on delete set null,
  mulai date,
  selesai date,
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now(),
  check (mulai is null or selesai is null or selesai >= mulai)
);
alter table public.toko_iklan enable row level security;
revoke all on public.toko_iklan from anon, authenticated;
grant select, insert, update, delete on public.toko_iklan to authenticated;
drop policy if exists iklan_pemilik on public.toko_iklan;
create policy iklan_pemilik on public.toko_iklan for all to authenticated
  using (public.pos_peran() = 'admin') with check (public.pos_peran() = 'admin');

-- Pengunjung hanya menerima iklan yang aktif dan masih dalam masa tayang (tanggal WIB)
create or replace function public.toko_promo()
returns table (id bigint, judul text, ket text, foto_url text, produk_id bigint)
language sql stable security definer set search_path = public as $$
  select i.id, i.judul, i.ket, i.foto_url, i.produk_id from toko_iklan i
  where i.aktif
    and (i.mulai is null or i.mulai <= (now() at time zone 'Asia/Jakarta')::date)
    and (i.selesai is null or i.selesai >= (now() at time zone 'Asia/Jakarta')::date)
  order by i.id desc limit 8
$$;
revoke execute on function public.toko_promo() from public;
grant execute on function public.toko_promo() to anon, authenticated;
