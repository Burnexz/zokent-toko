// Best seller dan produk favorit di halaman kasir; pengaturan favorit (Pemilik).
const rp = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID');

export async function ambilTerlaris(db) {
  try {
    const { data, error } = await db.rpc('pos_terlaris');
    if (error) throw error;
    return (data || []).map((b) => b.produk_id);
  } catch (e) {
    console.error(e); // kasir tetap jalan walau daftar best seller gagal dimuat
    return [];
  }
}

const ubin = ([kode, b], esc) => `<button type="button" data-tambah="${esc(kode)}" ${b.stok > 0 ? '' : 'disabled'}>
  <span>${esc(b.nama)}</span><b>${rp(b.jual)}</b>${b.stok > 0 ? '' : '<small>Habis</small>'}</button>`;

const bagian = (judul, isi, kosong, esc) => `<div class="kartu pilihan"><h2>${judul}</h2>
  ${isi.length ? `<div class="pilihan-isi">${isi.map((x) => ubin(x, esc)).join('')}</div>` : `<small>${kosong}</small>`}</div>`;

export function tombolPilihan(barang, terlaris, esc) {
  const semua = Object.entries(barang);
  const laris = terlaris.map((id) => semua.find(([, b]) => b.id === id)).filter(Boolean);
  const favorit = semua.filter(([, b]) => b.favorit).sort((a, b) => a[1].nama.localeCompare(b[1].nama));
  return bagian('🔥 Best seller', laris, 'Belum ada penjualan 30 hari terakhir.', esc)
    + bagian('⭐ Produk favorit', favorit, 'Belum ada. Pemilik bisa menambahkan di menu Atur.', esc);
}

export function kartuFavorit(barang, esc) {
  const semua = Object.values(barang).sort((a, b) => a.nama.localeCompare(b.nama));
  const pilih = semua.filter((b) => !b.favorit);
  return `<form id="fFavorit" class="kartu daftar"><h2>Produk favorit</h2>
    <small>Muncul sebagai tombol cepat di halaman kasir.</small>
    <label>Produk<select name="produk" required><option value="">Pilih produk…</option>${pilih.map((b) => `<option value="${b.id}">${esc(b.nama)}</option>`).join('')}</select></label>
    <button class="pri">Tambah ke favorit</button>
    ${semua.filter((b) => b.favorit).map((b) => `<div class="baris"><span class="isi">⭐ ${esc(b.nama)}</span><button type="button" data-favorit-hapus="${b.id}">Keluarkan</button></div>`).join('')}</form>`;
}

export async function simpanFavorit(db, id, nilai, pesan) {
  try {
    const { error } = await db.rpc('pos_set_favorit', { p_id: Number(id), p_favorit: nilai });
    if (error) throw error;
    pesan(nilai ? 'Ditambahkan ke favorit' : 'Dikeluarkan dari favorit');
    return true;
  } catch (e) {
    console.error(e);
    pesan('Gagal menyimpan favorit. Periksa internet.', true);
    return false;
  }
}

// Judul "Semua produk" + tulisan kategori. Hanya kategori yang punya produk yang ditampilkan.
export function judulSemua(barang, kategori, aktif, esc) {
  const ada = new Set(Object.values(barang).map((b) => b.kategori));
  const daftar = [['semua', 'Semua'], ...kategori.filter(([k]) => ada.has(k))];
  return `<h2>Semua produk</h2><div class="k-tab">${daftar.map(([k, nama]) =>
    `<button type="button" data-kategori="${esc(k)}" aria-pressed="${k === aktif}">${esc(nama)}</button>`).join('')}</div>`;
}

// Saring tanpa menggambar ulang, supaya uang bayar yang sudah diketik tidak hilang
export function saringKategori(wadah, aktif) {
  wadah.querySelectorAll('[data-kategori]').forEach((t) => t.setAttribute('aria-pressed', t.dataset.kategori === aktif));
  wadah.querySelectorAll('[data-kat]').forEach((t) => (t.hidden = aktif !== 'semua' && t.dataset.kat !== aktif));
}
