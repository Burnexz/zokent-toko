# Pasang (sekali saja)
1b. Jalankan juga `iklan.sql` (slide iklan promo di toko online) dan `omzet.sql` (grafik omzet), lalu `pin.sql` (PIN reset omzet dan hapus produk), lalu `riwayat.sql` (hapus penjualan), lalu `favorit.sql` (best seller dan produk favorit).
1. Supabase > SQL Editor: jalankan seluruh `supabase.sql` di folder ini (aman diulang; sudah mencakup pos/supabase.sql).
2. Authentication > Users: buat akun pemilik dan kasir. Matikan "Allow new users to sign up".
3. Daftarkan peran (ganti email):
   insert into public.pos_profil(id,peran) select id,'admin' from auth.users where email='EMAIL_PEMILIK';
   insert into public.pos_profil(id,peran) select id,'kasir' from auth.users where email='EMAIL_KASIR';
4. Buka app/, masuk sebagai pemilik, menu Atur: isi nomor WA dan info pembayaran.
5. Menu Stok: masukkan barang. Alamat untuk pelanggan: app/belanja.html
