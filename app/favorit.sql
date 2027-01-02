-- Produk favorit (dipilih Pemilik) dan best seller (otomatis, 30 hari terakhir). Aman diulang.
alter table public.pos_produk add column if not exists favorit boolean not null default false;

create or replace function public.pos_set_favorit(p_id bigint, p_favorit boolean)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(pos_peran(), '') <> 'admin' then raise exception 'Khusus Pemilik'; end if;
  update pos_produk set favorit = coalesce(p_favorit, false) where id = p_id and aktif;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
end
$$;

-- Kasir tidak boleh membaca penjualan, jadi hanya id produk dan jumlah terjual yang dikembalikan.
create or replace function public.pos_terlaris()
returns table (produk_id bigint, terjual bigint)
language plpgsql stable security definer set search_path = public
as $$
begin
  if coalesce(pos_peran(), '') not in ('admin','kasir') then raise exception 'Akses ditolak'; end if;
  return query
  select i.produk_id, sum(i.qty)::bigint
  from pos_item i
  join pos_transaksi t on t.id = i.transaksi_id
  join pos_produk p on p.id = i.produk_id and p.aktif
  where t.dibuat_pada > now() - interval '30 days' and t.dihapus_pada is null
  group by i.produk_id
  order by 2 desc, 1
  limit 6;
end
$$;

revoke all on function public.pos_set_favorit(bigint,boolean), public.pos_terlaris() from public, anon;
grant execute on function public.pos_set_favorit(bigint,boolean), public.pos_terlaris() to authenticated;
