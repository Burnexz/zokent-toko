-- Hapus satu penjualan dari riwayat (Pemilik, PIN reset omzet). Jalankan setelah omzet.sql dan pin.sql.
-- Baris tidak dibuang dari database, hanya ditandai, sehingga tidak dihitung dan tidak tampil.
alter table public.pos_transaksi add column if not exists dihapus_pada timestamptz;

create or replace function public.pos_hapus_transaksi(p_id bigint, p_pin text, p_stok boolean)
returns text language plpgsql security definer set search_path = public
as $$
declare v_hasil text; r record;
begin
  v_hasil := pos_cocok(p_pin, (select hash from pos_pin where jenis = 'reset'));
  if v_hasil <> 'ok' then return v_hasil; end if;
  update pos_transaksi set dihapus_pada = now() where id = p_id and dihapus_pada is null;
  if not found then raise exception 'Penjualan tidak ditemukan'; end if;
  if p_stok then
    -- produk yang sudah dihapus dari stok dilewati
    for r in select i.id, i.produk_id, i.qty from pos_item i join pos_produk p on p.id = i.produk_id and p.aktif where i.transaksi_id = p_id
    loop
      update pos_produk set stok = stok + r.qty where id = r.produk_id;
      insert into pos_stok_log(produk_id, perubahan, alasan, referensi, user_id)
      values (r.produk_id, r.qty, 'koreksi', 'batal-' || p_id || '-' || r.id, auth.uid());
    end loop;
  end if;
  return 'ok';
end
$$;
revoke all on function public.pos_hapus_transaksi(bigint,text,boolean) from public, anon;
grant execute on function public.pos_hapus_transaksi(bigint,text,boolean) to authenticated;
