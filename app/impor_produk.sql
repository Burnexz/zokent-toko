-- Salin barang dari tabel lama "products" ke aplikasi baru (pos_produk).
-- Jalankan SETELAH supabase.sql. Aman diulang: barang yang sudah ada dilewati.
-- Tabel "products" tidak diubah.
with baru as (
  insert into public.pos_produk (barcode, nama, harga_beli, harga_jual, stok, kategori, foto_url)
  select
    coalesce(nullif(trim(j->>'barcode'), ''), 'ZK-' || (j->>'id')),
    trim(j->>'name'),
    greatest(coalesce(round((coalesce(j->>'buy_price', j->>'cost_price', j->>'purchase_price'))::numeric), 0), 0),
    greatest(coalesce(round((j->>'selling_price')::numeric), 0), 0),
    greatest(coalesce(floor((j->>'stock_quantity')::numeric), 0), 0),
    case
      when j->>'category' ~* 'minum|kopi|teh|susu' then 'minuman'
      when j->>'category' ~* 'bumbu|dapur|masak' then 'bumbu'
      when j->>'category' ~* 'mandi|cuci|sabun' then 'mandi-cuci'
      when j->>'category' ~* 'snack|jajan' then 'snack'
      when j->>'category' ~* 'pulsa|pln|token' then 'pulsa'
      else 'sembako'
    end,
    nullif(j->>'image_url', '')
  from (select to_jsonb(p) as j from public.products p) x
  where coalesce((j->>'is_active')::boolean, true) and coalesce(trim(j->>'name'), '') <> ''
  on conflict (barcode) do nothing
  returning id, stok
)
insert into public.pos_stok_log (produk_id, perubahan, alasan, referensi)
select id, stok, 'impor', 'products' from baru where stok > 0;

select count(*) as jumlah_barang, sum(stok) as total_stok,
       count(*) filter (where harga_jual = 0) as belum_ada_harga
from public.pos_produk;
