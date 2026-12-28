PASANG
1. Supabase > SQL Editor: jalankan supabase.sql.
2. Authentication > Users: buat akun admin dan kasir. Matikan pendaftaran publik.
3. Jalankan 2 baris insert di bagian bawah supabase.sql (ganti email).
4. js/supabase-client.js sudah diisi proyek yang dipakai index.html.
5. Buka https://burnexz.github.io/zokent-toko/pos/stok.html dan .../pos/kasir.html

UJI
1. Login admin di stok.html, scan barang, isi harga, jumlah 10, simpan.
2. Login kasir di kasir.html, scan barang itu 2 kali, bayar.
3. Buka stok.html: stok harus 8.
4. Coba jual melebihi stok: harus ditolak.
