import { db } from '../pos/js/supabase-client.js';
import { buatGrafik } from './grafik.js';
import { daftarRiwayat, pasangTekanTahan, kirimHapusTrx } from './riwayat.js';
import { ambilTerlaris, tombolPilihan, kartuFavorit, simpanFavorit, judulSemua, saringKategori } from './pilihan.js';
import { waktuReset, statusPin, kartuPin, kartuReset, formHapus, kirimPin, kirimReset, kirimHapus } from './pin.js';

const $ = (id) => document.getElementById(id);
const rp = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let data = { barang: {}, trx: [], pesanan: [], setelan: { wa: '', info_bayar: '' }, iklan: [], reset: 0, pin: {}, terlaris: [] };
let kategoriKasir = 'semua';
let trxPilih = null, trxForm = false; // penjualan yang ditekan tahan di riwayat
let hapusKode = null; // barcode produk yang sedang dikonfirmasi hapus
let iklanUbah = null;
const grafik = buatGrafik(db);
let peran = null, tab = 'beranda', struk = '', kamera = null, sibuk = false;
const KATEGORI = [
  ['sembako', 'Sembako & Beras'],
  ['makanan', 'Makanan & Mi Instan'],
  ['minuman', 'Minuman'],
  ['bumbu', 'Bumbu Dapur'],
  ['snack', 'Snack & Jajanan'],
  ['beku', 'Es Krim & Makanan Beku'],
  ['mandi-cuci', 'Mandi & Cuci'],
  ['ibu-bayi', 'Kebutuhan Ibu & Bayi'],
  ['kesehatan', 'Obat & Kesehatan'],
  ['rumah-tangga', 'Perlengkapan Rumah'],
  ['gas-galon', 'Gas & Galon'],
  ['atk', 'Alat Tulis'],
  ['rokok', 'Rokok (hanya di kasir)'],
  ['pulsa', 'Pulsa & PLN'],
  ['lainnya', 'Lainnya'],
];

let refJual = crypto.randomUUID(), refMasuk = crypto.randomUUID();
const keranjang = new Map();
const pemilik = () => peran === 'admin';

let tunda;
function pesan(teks, gagal) {
  const t = $('toast');
  t.textContent = teks;
  t.className = gagal ? 'gagal' : '';
  t.hidden = false;
  clearTimeout(tunda);
  tunda = setTimeout(() => (t.hidden = true), 3500);
}
function galat(e) {
  console.error(e);
  pesan(e?.message || 'Terjadi kesalahan. Cek internet.', true);
}
// Supabase tidak melempar error sendiri
async function ambil(janji) {
  const { data: hasil, error } = await janji;
  if (error) throw error;
  return hasil;
}

async function muat() {
  const [produk, pesanan, setelan, trx, iklan, reset, pin, terlaris] = await Promise.all([
    ambil(db.from('pos_produk').select('id,barcode,nama,harga_beli,harga_jual,stok,foto_url,tampil,kategori,favorit').eq('aktif', true).limit(1000)),
    ambil(db.from('toko_pesanan').select('*,toko_item(nama,harga,qty)').eq('status', 'baru').order('id')),
    ambil(db.from('toko_setelan').select('wa,info_bayar').eq('id', 1).single()),
    pemilik() ? ambil(db.from('pos_transaksi').select('id,total,dibuat_pada,pos_item(harga,harga_beli,qty)').is('dihapus_pada', null).order('id', { ascending: false }).limit(500)) : [],
    pemilik() ? ambil(db.from('toko_iklan').select('*').order('id', { ascending: false })) : [],
    pemilik() ? waktuReset(db) : 0,
    pemilik() ? statusPin(db) : {},
    ambilTerlaris(db),
  ]);
  data = {
    barang: Object.fromEntries(produk.map((p) => [p.barcode, { ...p, jual: p.harga_jual, beli: p.harga_beli }])),
    pesanan, setelan, trx, iklan, reset, pin, terlaris,
  };
}
async function segarkan() {
  try { await muat(); gambar(); } catch (e) { galat(e); }
}

const total = () => [...keranjang].reduce((s, [k, q]) => s + (data.barang[k]?.jual || 0) * q, 0);
const scanner = () => `
  <form id="fScan" class="baris"><input id="kode" placeholder="Scan / ketik barcode atau nama" autocomplete="off"><button class="pri">OK</button></form>
  <button type="button" data-aksi="kamera">📷 Kamera</button>
  <div id="pratinjau"></div>`;
const khusus = '<div class="kartu">Menu ini hanya untuk Pemilik.</div>';

const HALAMAN = {
  beranda() {
    const hari = data.trx.filter((t) => new Date(t.dibuat_pada).toDateString() === new Date().toDateString() && new Date(t.dibuat_pada) > data.reset);
    const laba = hari.reduce((s, t) => s + t.pos_item.reduce((x, i) => x + (i.harga - i.harga_beli) * i.qty, 0), 0);
    const tipis = Object.values(data.barang).filter((b) => b.stok <= 5);
    return `<div class="hero">${pemilik()
      ? `<div>Omzet hari ini</div><div class="angka">${rp(hari.reduce((s, t) => s + t.total, 0))}</div><div>${hari.length} transaksi · laba kotor ${rp(laba)}</div>`
      : '<div>Pesanan online menunggu</div>' + `<div class="angka">${data.pesanan.length}</div>`}</div>
      <div class="menu">${[['kasir', '🧾', 'Kasir'], ['pesanan', '🛍️', `Pesanan (${data.pesanan.length})`], ['stok', '📦', 'Barang masuk'], ['riwayat', '🕘', 'Riwayat']]
        .map(([id, ikon, nama]) => `<button data-tab="${id}"><span>${ikon}</span>${nama}</button>`).join('')}</div>
      ${pemilik() ? grafik.html() : ''}
      <div class="kartu daftar${tipis.length ? ' awas' : ' aman'}"><h2>Stok menipis</h2>${tipis.map((b) => `<div class="baris"><span class="isi">${esc(b.nama)}</span><b class="merah">${b.stok}</b></div>`).join('') || '<small>Aman.</small>'}</div>
      <div class="kartu"><h2>Toko online</h2><small>Kirim alamat ini ke pelanggan:</small><p style="overflow-wrap:anywhere">${esc(new URL('belanja.html', location.href).href)}</p><button data-aksi="salin">Salin alamat</button></div>`;
  },
  // Di HP: satu kolom (scan, keranjang, daftar barang). Di layar lebar: barang di kiri, keranjang di kanan.
  kasir() {
    const barang = Object.entries(data.barang).sort((a, b) => a[1].nama.localeCompare(b[1].nama));
    return `<div class="k-cari">${scanner()}<div id="hasil"></div></div>
      <div class="k-bayar">
        <div class="kartu daftar"><h2>Keranjang</h2>${[...keranjang].map(([k, q]) => `<div class="baris"><span class="isi">${esc(data.barang[k]?.nama)}<br><small>${rp(data.barang[k]?.jual)}</small></span>
          <button data-kurang="${esc(k)}">−</button><b>${q}</b><button data-tambah="${esc(k)}">+</button></div>`).join('') || '<small>Keranjang kosong. Scan atau pilih barang.</small>'}</div>
        <div class="baris"><span class="isi">Total</span><span class="angka">${rp(total())}</span></div>
        <input id="bayar" type="number" inputmode="numeric" min="0" placeholder="Uang bayar">
        <div class="dua"><button data-aksi="pas">Uang pas</button><div class="baris">Kembali <b id="kembali">Rp0</b></div></div>
        <button class="pri besar" data-aksi="bayar">BAYAR</button>
        ${struk ? `<div class="kartu"><pre>${esc(struk)}</pre><button data-aksi="cetak">Cetak struk</button></div>` : ''}
        ${tombolPilihan(data.barang, data.terlaris, esc)}
      </div>
      <div class="k-barang">${judulSemua(data.barang, KATEGORI, kategoriKasir, esc)}<div class="k-grid">${barang.map(([k, b]) => `<button type="button" data-tambah="${esc(k)}" data-kat="${esc(b.kategori)}" ${kategoriKasir !== 'semua' && b.kategori !== kategoriKasir ? 'hidden' : ''} ${b.stok > 0 ? '' : 'disabled'}>
        ${b.foto_url ? `<img src="${esc(b.foto_url)}" alt="" loading="lazy">` : '<span class="tanpa-foto">📦</span>'}
        <span>${esc(b.nama)}</span><b>${rp(b.jual)}</b><small>${b.stok > 0 ? 'Stok ' + b.stok : 'Habis'}</small></button>`).join('')}</div></div>`;
  },
  pesanan() {
    return `<button data-aksi="segar">↻ Muat ulang</button>` + (data.pesanan.map((o) => `<div class="kartu daftar">
      <h2>No. ${o.id} · ${esc(o.nama)}</h2><small>${o.hp ? esc(o.hp) + ' · ' : ''}${esc(o.metode)}<br>${esc(o.alamat || 'Ambil di toko')}</small>
      ${o.toko_item.map((i) => `<div class="baris"><span class="isi">${i.qty} × ${esc(i.nama)}</span><span>${rp(i.qty * i.harga)}</span></div>`).join('')}
      <div class="baris"><b class="isi">Total</b><b>${rp(o.total)}</b></div>
      ${o.metode !== 'transfer' ? '' : o.bukti
        ? `<button data-bukti="${esc(o.ref)}">🧾 Lihat bukti transfer</button><div id="bukti-${esc(o.ref)}"></div>`
        : '<b style="color:var(--pri)">⚠️ Belum ada bukti transfer</b>'}
      <div class="dua"><button data-batal="${o.id}">Batalkan</button><button class="pri" data-lunas="${o.id}">Sudah dibayar</button></div></div>`).join('')
      || '<div class="kartu"><small>Belum ada pesanan baru.</small></div>');
  },
  stok() {
    if (!pemilik()) return khusus;
    return `${scanner()}
      <form id="fBarang" class="kartu">
        <h2>Barang masuk</h2><small id="info"></small>
        <label>Barcode<input id="barcode" required></label>
        <label>Nama barang<input id="nama" required></label>
        <div class="dua"><label>Harga beli<input id="beli" type="number" inputmode="numeric" min="0" required></label>
        <label>Harga jual<input id="jual" type="number" inputmode="numeric" min="1" required></label></div>
        <label>Jumlah masuk (minus = koreksi, 0 = ubah data saja)<input id="qty" type="number" step="1" value="1" required></label>
        <label>Kategori<select id="kategori">${KATEGORI.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
        <small id="catatanRokok" hidden>Rokok hanya dijual di kasir (usia 21+), tidak ditampilkan di toko online.</small>
        <div id="lihatFoto" hidden style="text-align:center"><img alt="Gambar produk" style="max-height:140px;border-radius:10px"></div>
        <label>Foto produk (kamera atau galeri; kosongkan kalau gambar sudah muncul)<input id="foto" type="file" accept="image/*"></label>
        <label style="display:flex;gap:8px"><input id="tampil" type="checkbox" checked style="width:auto">Tampilkan di toko online</label>
        <button class="pri besar">Simpan</button>
      </form>
      <div class="kartu daftar"><h2>Daftar stok</h2>${Object.entries(data.barang).sort((a, b) => a[1].stok - b[1].stok).map(([k, b]) =>
        `<div class="baris"><span class="isi">${esc(b.nama)}<br><small>${rp(b.jual)}</small></span><b class="${b.stok <= 5 ? 'merah' : ''}">${b.stok}</b><button data-ubah="${esc(k)}">Ubah</button><button data-hapus="${esc(k)}" aria-label="Hapus ${esc(b.nama)}">🗑️</button></div>${hapusKode === k ? formHapus(b.id, esc(b.nama)) : ''}`).join('') || '<small>Belum ada barang.</small>'}</div>`;
  },
  riwayat() {
    if (!pemilik()) return khusus;
    return daftarRiwayat(data.trx.filter((t) => new Date(t.dibuat_pada) > data.reset).slice(0, 50), trxPilih, trxForm);
  },
  atur() {
    if (!pemilik()) return khusus;
    return `<form id="fSetelan" class="kartu"><h2>Toko online</h2>
      <label>Nomor WhatsApp toko<input id="wa" inputmode="tel" placeholder="62812xxxxxxx" value="${esc(data.setelan.wa)}" required></label>
      <label>Info pembayaran<input id="infoBayar" maxlength="200" placeholder="Contoh: BRI 1234 a.n. ..., atau DANA 08..." value="${esc(data.setelan.info_bayar)}" required></label>
      <button class="pri">Simpan</button></form>${formIklan()}${kartuFavorit(data.barang, esc)}${kartuPin(data.pin)}${kartuReset(data.reset)}`;
  },
};

// Bukti transfer disimpan privat; tautannya hanya berlaku 5 menit
async function lihatBukti(ref) {
  try {
    const { signedUrl } = await ambil(db.storage.from('bukti-bayar').createSignedUrl(`${ref}.jpg`, 300));
    $(`bukti-${ref}`).innerHTML = `<img src="${esc(signedUrl)}" alt="Bukti transfer" style="width:100%;border-radius:10px">`;
  } catch (e) { galat(e); }
}

// Iklan promo yang tampil sebagai slide di toko online
function statusIklan(i) {
  const hari = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  if (!i.aktif) return 'Disembunyikan';
  if (i.mulai && i.mulai > hari) return 'Mulai ' + i.mulai;
  if (i.selesai && i.selesai < hari) return 'Sudah berakhir';
  return 'Sedang tayang';
}
function formIklan() {
  const i = data.iklan.find((x) => x.id === iklanUbah) || { judul: '', ket: '', aktif: true };
  const barang = Object.values(data.barang).filter((b) => b.kategori !== 'rokok').sort((a, b) => a.nama.localeCompare(b.nama));
  return `<form id="fIklan" class="kartu"><h2>${i.id ? 'Ubah iklan' : 'Pasang iklan promo'}</h2>
      <label>Judul<input id="iklanJudul" maxlength="60" required placeholder="Contoh: Aqua dingin, segar!" value="${esc(i.judul)}"></label>
      <label>Keterangan<input id="iklanKet" maxlength="120" placeholder="Contoh: Promo sampai hari Minggu" value="${esc(i.ket)}"></label>
      <label>Gambar iklan (lebih bagus melebar)<input id="iklanFoto" type="file" accept="image/*"></label>
      <label>Barang yang dipromosikan<select id="iklanProduk"><option value="">Tidak ada</option>${barang.map((b) => `<option value="${b.id}" ${b.id === i.produk_id ? 'selected' : ''}>${esc(b.nama)}</option>`).join('')}</select></label>
      <div class="dua"><label>Mulai tayang<input id="iklanMulai" type="date" value="${esc(i.mulai)}"></label><label>Sampai<input id="iklanSelesai" type="date" value="${esc(i.selesai)}"></label></div>
      <label class="baris"><input id="iklanAktif" type="checkbox" style="width:auto" ${i.aktif ? 'checked' : ''}> Tampilkan</label>
      <button class="pri">${i.id ? 'Simpan perubahan' : 'Pasang iklan'}</button>
      ${i.id ? '<button type="button" data-aksi="batalIklan">Batal ubah</button>' : ''}</form>
    <div class="kartu daftar"><h2>Daftar iklan</h2>${data.iklan.map((x) => `<div class="baris"><span class="isi">${esc(x.judul)}<br><small>${esc(statusIklan(x))}</small></span>
      <button data-iklan-ubah="${x.id}">Ubah</button><button data-iklan-hapus="${x.id}">${yakinHapus === x.id ? 'Yakin?' : 'Hapus'}</button></div>`).join('') || '<small>Belum ada iklan.</small>'}</div>`;
}

async function simpanIklan(form) {
  const tombol = form.querySelector('.pri');
  tombol.disabled = true;
  try {
    const isian = {
      judul: $('iklanJudul').value.trim(), ket: $('iklanKet').value.trim(),
      produk_id: Number($('iklanProduk').value) || null,
      mulai: $('iklanMulai').value || null, selesai: $('iklanSelesai').value || null,
      aktif: $('iklanAktif').checked,
    };
    if (!isian.judul) throw new Error('Judul iklan wajib diisi');
    if (isian.mulai && isian.selesai && isian.selesai < isian.mulai) throw new Error('Tanggal selesai lebih awal dari tanggal mulai');
    const foto = await unggahFoto($('iklanFoto').files[0], 1000);
    if (foto) isian.foto_url = foto;
    await ambil(iklanUbah ? db.from('toko_iklan').update(isian).eq('id', iklanUbah) : db.from('toko_iklan').insert(isian));
    iklanUbah = null;
    await segarkan();
    pesan('Iklan tersimpan');
  } catch (e) { galat(e); }
  finally { tombol.disabled = false; }
}

let yakinHapus = null;
async function hapusIklan(id) {
  if (yakinHapus !== id) { yakinHapus = id; return gambar(); } // ketuk dua kali
  yakinHapus = null;
  try {
    await ambil(db.from('toko_iklan').delete().eq('id', id));
    if (iklanUbah === id) iklanUbah = null;
    await segarkan();
    pesan('Iklan dihapus');
  } catch (e) { galat(e); }
}

function gambar() {
  matikanKamera();
  $('sub').textContent = peran ? (pemilik() ? 'Pemilik' : 'Kasir') : 'Masuk dulu';
  $('btnPeran').hidden = !peran;
  $('btnPeran').textContent = 'Keluar';
  $('menu').hidden = !peran;
  $('isi').dataset.tab = peran ? tab : 'masuk'; // dipakai CSS untuk tata letak layar lebar
  if (!peran) {
    $('isi').innerHTML = `<form id="fMasuk" class="kartu"><h2>Masuk</h2><input id="email" type="email" placeholder="Email" autocomplete="username" required>
      <div class="baris"><input id="sandi" class="isi" type="password" placeholder="Kata sandi" autocomplete="current-password" autocapitalize="off" spellcheck="false" required>
      <button type="button" id="btnMata" data-aksi="mata" aria-label="Tampilkan kata sandi" aria-pressed="false">👁️</button></div><button class="pri besar">Masuk</button></form>`;
    return;
  }
  $('menu').innerHTML = [['beranda', '🏠', 'Beranda'], ['kasir', '🧾', 'Kasir'], ['pesanan', '🛍️', 'Pesanan'], ['stok', '📦', 'Stok'], ['atur', '⚙️', 'Atur']]
    .map(([id, ikon, label]) => `<button data-tab="${id}" ${tab === id ? 'aria-current="page"' : ''}><span>${ikon}</span>${label}</button>`).join('');
  $('isi').innerHTML = HALAMAN[tab]();
  grafik.pasang($('grafik'));
  // Di komputer, kursor selalu kembali ke kolom scan supaya scanner USB bisa dipakai berturut-turut
  if (matchMedia('(pointer: fine)').matches) $('kode')?.focus({ preventScroll: true });
}

function tambah(k, d) {
  if (sibuk) return;
  const b = data.barang[k], q = (keranjang.get(k) || 0) + d;
  if (!b) return;
  if (q > b.stok) return pesan(`Stok ${b.nama} tinggal ${b.stok}`, true);
  q > 0 ? keranjang.set(k, q) : keranjang.delete(k);
  refJual = crypto.randomUUID();
  const uang = $('bayar')?.value;
  gambar();
  if (uang) { $('bayar').value = uang; hitung(); }
}
function hitung() { $('kembali').textContent = rp(Math.max(Number($('bayar').value) - total(), 0)); }

// Gambar produk dicari otomatis dari barcode (Open Food Facts); foto buatan sendiri tetap diutamakan
let fotoOtomatis = null;
function tampilkanFoto(url) {
  const kotak = $('lihatFoto');
  if (!kotak) return;
  kotak.hidden = !url;
  if (url) kotak.firstElementChild.src = url;
}

// Makanan/minuman, sabun/kosmetik, lalu barang lain; berhenti begitu gambarnya ketemu
async function cariProduk(kode) {
  let hasil = null;
  for (const situs of ['openfoodfacts', 'openbeautyfacts', 'openproductsfacts']) {
    try {
      const r = await fetch(`https://world.${situs}.org/api/v2/product/${encodeURIComponent(kode)}.json?fields=product_name,brands,image_front_url,image_url`, { signal: AbortSignal.timeout(6000) });
      const p = r.ok ? (await r.json()).product : null;
      if (p?.image_front_url || p?.image_url) return p;
      hasil ||= p;
    } catch (e) { console.warn(situs, e); }
  }
  return hasil;
}

function aturRokok() {
  const rokok = $('kategori').value === 'rokok';
  $('catatanRokok').hidden = !rokok;
  $('tampil').disabled = rokok;
  if (rokok) $('tampil').checked = false;
}

// Barcode yang diketik langsung di formulir juga dicarikan gambarnya, tanpa mengosongkan isian
async function cariGambar(kode) {
  if (!kode || $('foto').files.length || data.barang[kode]?.foto_url) return;
  $('info').textContent = 'Mencari gambar…';
  const p = await cariProduk(kode);
  if ($('barcode')?.value.trim() !== kode) return;
  const url = p?.image_front_url || p?.image_url || null;
  fotoOtomatis = url; tampilkanFoto(url);
  if (p?.product_name && !$('nama').value) $('nama').value = [p.brands, p.product_name].filter(Boolean).join(' ');
  $('info').textContent = url ? 'Gambar ditemukan' : 'Gambar tidak ditemukan, foto sendiri di bawah';
}

async function isiBarang(kode) {
  $('fBarang').reset();
  fotoOtomatis = null;
  tampilkanFoto(null);
  refMasuk = crypto.randomUUID();
  $('barcode').value = kode;
  const b = data.barang[kode];
  if (b) {
    $('nama').value = b.nama; $('beli').value = b.beli; $('jual').value = b.jual; $('tampil').checked = b.tampil; $('kategori').value = b.kategori;
    aturRokok();
    $('info').textContent = `Sudah terdaftar, stok ${b.stok}`;
    tampilkanFoto(b.foto_url);
    if (b.foto_url) return;
  } else $('info').textContent = 'Barang baru, isi nama dan harga';
  const status = $('info').textContent;
  $('info').textContent = status + ' · mencari gambar…';
  let p = null;
  try { p = await cariProduk(kode); } catch (e) { console.warn(e); }
  if ($('barcode')?.value !== kode) return; // sudah scan barang lain
  if (p?.product_name && !$('nama').value) $('nama').value = [p.brands, p.product_name].filter(Boolean).join(' ');
  const gambarProduk = p?.image_front_url || p?.image_url || null;
  if (gambarProduk && !$('foto').files.length) { fotoOtomatis = gambarProduk; tampilkanFoto(gambarProduk); }
  $('info').textContent = status + (gambarProduk ? ' · gambar ditemukan' : ' · gambar tidak ditemukan, foto sendiri di bawah');
}

function dipindai(kata) {
  kata = kata.trim();
  if (!kata) return;
  if (tab === 'stok') return isiBarang(kata);
  if (data.barang[kata]) return tambah(kata, 1);
  const cocok = Object.entries(data.barang).filter(([, b]) => b.nama.toLowerCase().includes(kata.toLowerCase())).slice(0, 8);
  if (!cocok.length) return pesan(`"${kata}" belum terdaftar`, true);
  $('hasil').innerHTML = cocok.map(([k, b]) => `<button type="button" class="besar" data-tambah="${esc(k)}">${esc(b.nama)} · ${rp(b.jual)}</button>`).join('');
}

async function bayar() {
  const uang = Number($('bayar').value), jumlah = total();
  if (sibuk) return;
  if (!keranjang.size) return pesan('Keranjang kosong', true);
  if (!Number.isInteger(uang) || uang < jumlah) return pesan('Uang bayar kurang', true);
  sibuk = true;
  try {
    const t = await ambil(db.rpc('pos_jual', {
      p_request_id: refJual, p_bayar: uang,
      p_items: [...keranjang].map(([k, qty]) => ({ produk_id: data.barang[k].id, qty })),
    }));
    struk = ['SRC ZOKENT', 'No. ' + t.nomor, new Date(t.waktu).toLocaleString('id-ID'), '------------------------',
      ...t.items.map((i) => `${i.nama}\n  ${i.qty} x ${rp(i.harga)} = ${rp(i.subtotal)}`), '------------------------',
      'Total   ' + rp(t.total), 'Bayar   ' + rp(t.bayar), 'Kembali ' + rp(t.kembalian), 'Terima kasih'].join('\n');
    keranjang.clear();
    refJual = crypto.randomUUID();
    pesan('Kembalian ' + rp(t.kembalian));
    await segarkan();
  } catch (e) { galat(e); }
  finally { sibuk = false; }
}

// Perkecil foto sebelum diunggah supaya hemat kuota
async function unggahFoto(berkas, maks = 600) {
  if (!berkas) return null;
  const gbr = await createImageBitmap(berkas);
  const skala = Math.min(1, maks / Math.max(gbr.width, gbr.height));
  const c = Object.assign(document.createElement('canvas'), { width: gbr.width * skala, height: gbr.height * skala });
  c.getContext('2d').drawImage(gbr, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8));
  const nama = crypto.randomUUID() + '.jpg';
  await ambil(db.storage.from('foto-produk').upload(nama, blob, { contentType: 'image/jpeg' }));
  return db.storage.from('foto-produk').getPublicUrl(nama).data.publicUrl;
}

async function simpanBarang(form) {
  const nama = $('nama').value.trim(), tombol = form.querySelector('.pri');
  // barang yang sudah dihapus dianggap barang baru
  if (!data.barang[$('barcode').value.trim()] && Number($('qty').value) <= 0) return pesan('Barang baru: jumlah masuk harus lebih dari 0', true);
  tombol.disabled = true;
  try {
    const stok = await ambil(db.rpc('toko_simpan', {
      p_request_id: refMasuk, p_barcode: $('barcode').value.trim(), p_nama: nama,
      p_beli: Number($('beli').value), p_jual: Number($('jual').value), p_qty: Number($('qty').value),
      p_tampil: $('tampil').checked, p_kategori: $('kategori').value, p_foto: (await unggahFoto($('foto').files[0])) || fotoOtomatis,
    }));
    refMasuk = crypto.randomUUID();
    fotoOtomatis = null;
    await segarkan();
    pesan(`${nama}: stok ${stok}`);
  } catch (e) { galat(e); }
  finally { tombol.disabled = false; }
}

async function proses(id, lunas) {
  if (sibuk) return;
  sibuk = true;
  try {
    await ambil(db.rpc('toko_proses', { p_id: id, p_bayar: lunas }));
    pesan(lunas ? 'Dibayar, stok sudah dipotong' : 'Pesanan dibatalkan');
  } catch (e) { galat(e); }
  finally { sibuk = false; await segarkan(); }
}

async function matikanKamera() {
  const k = kamera;
  kamera = null;
  if (!k) return;
  try { await k.stop(); k.clear(); } catch (e) { console.warn(e); }
}
let membuka = false;
async function bukaKamera() {
  if (membuka) return;
  if (kamera) return matikanKamera();
  membuka = true;
  try {
    if (!window.Html5Qrcode) await new Promise((ok, gagal) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js';
      s.onload = ok; s.onerror = () => { s.remove(); gagal(new Error('pustaka tidak termuat')); };
      document.head.append(s);
    });
    const k = new window.Html5Qrcode('pratinjau');
    await k.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 250, height: 130 } }, (kode) => {
      if (kamera !== k) return;
      matikanKamera(); // satu scan per ketukan
      navigator.vibrate?.(80);
      dipindai(kode);
    });
    kamera = k;
  } catch (e) { console.error(e); pesan('Kamera tidak bisa dibuka', true); }
  finally { membuka = false; }
}

const AKSI = {
  batalTrx: () => { trxPilih = null; gambar(); },
  bukaHapusTrx: () => { trxForm = true; gambar(); $('fHapusTrx')?.elements.pin.focus(); },
  tutupHapus: () => { hapusKode = null; gambar(); },
  kamera: bukaKamera,
  batalIklan() { iklanUbah = null; gambar(); },
  mata() {
    const lihat = $('sandi').type === 'password';
    $('sandi').type = lihat ? 'text' : 'password';
    $('btnMata').textContent = lihat ? '🙈' : '👁️';
    $('btnMata').setAttribute('aria-pressed', lihat);
    $('btnMata').setAttribute('aria-label', lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
  },
  pas() { $('bayar').value = total(); refJual = crypto.randomUUID(); hitung(); },
  bayar,
  segar: segarkan,
  cetak() { $('cetak-area').textContent = struk; window.print(); },
  async salin() {
    try { await navigator.clipboard.writeText(new URL('belanja.html', location.href).href); pesan('Alamat disalin'); }
    catch (e) { console.warn(e); pesan('Tekan lama alamatnya untuk menyalin', true); }
  },
};

async function masuk() {
  const sesi = (await ambil(db.auth.getSession())).session;
  if (!sesi) return gambar();
  const p = await ambil(db.rpc('pos_peran'));
  if (!p) { await db.auth.signOut(); throw new Error('Akun ini belum diberi peran'); }
  peran = p;
  await muat();
  gambar();
}

pasangTekanTahan($('isi'), (id) => {
  if (tab !== 'riwayat' || id === trxPilih) return;
  trxPilih = id; trxForm = false; gambar();
});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (b.id === 'btnPeran') { try { await db.auth.signOut(); location.reload(); } catch (err) { galat(err); } return; }
  if (d.tab) { hapusKode = null; trxPilih = null; tab = d.tab; gambar(); if (tab === 'pesanan' || tab === 'beranda') segarkan(); return; }
  if (d.kategori) { kategoriKasir = d.kategori; return saringKategori($('isi'), kategoriKasir); }
  if (d.tambah) return tambah(d.tambah, 1);
  if (d.kurang) return tambah(d.kurang, -1);
  if (d.favoritHapus) { if (await simpanFavorit(db, d.favoritHapus, false, pesan)) await segarkan(); return; }
  if (d.hapus) { hapusKode = d.hapus; gambar(); return $('fHapus')?.elements.pin.focus(); }
  if (d.ubah) { isiBarang(d.ubah); $('qty').value = 0; return scrollTo(0, 0); }
  if (d.bukti) return lihatBukti(d.bukti);
  if (d.lunas) return proses(Number(d.lunas), true);
  if (d.batal) return proses(Number(d.batal), false);
  if (d.iklanUbah) { iklanUbah = Number(d.iklanUbah); gambar(); return $('fIklan').scrollIntoView({ behavior: 'smooth' }); }
  if (d.iklanHapus) return hapusIklan(Number(d.iklanHapus));
  if (d.aksi) AKSI[d.aksi]();
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    if (e.target.id === 'fScan') { const k = $('kode').value; $('kode').value = ''; dipindai(k); }
    if (e.target.id === 'fMasuk') {
      await ambil(db.auth.signInWithPassword({ email: $('email').value.trim(), password: $('sandi').value }));
      await masuk();
    }
    if (e.target.id === 'fBarang') await simpanBarang(e.target);
    if (e.target.id === 'fIklan') await simpanIklan(e.target);
    if (e.target.id === 'fReset' && await kirimReset(db, e.target, pesan)) { grafik.lupa(); await segarkan(); }
    if (e.target.id === 'fFavorit' && await simpanFavorit(db, e.target.elements.produk.value, true, pesan)) await segarkan();
    if (e.target.id === 'fHapusTrx' && await kirimHapusTrx(db, e.target, pesan)) { trxPilih = null; grafik.lupa(); await segarkan(); }
    if (e.target.id === 'fPin' && await kirimPin(db, e.target, pesan)) await segarkan();
    if (e.target.id === 'fHapus' && await kirimHapus(db, e.target, pesan)) {
      keranjang.delete(hapusKode); hapusKode = null; await segarkan();
    }
    if (e.target.id === 'fSetelan') {
      const wa = $('wa').value.replace(/\D/g, '').replace(/^0/, '62');
      await ambil(db.from('toko_setelan').update({ wa, info_bayar: $('infoBayar').value.trim() }).eq('id', 1));
      await segarkan();
      pesan('Tersimpan');
    }
  } catch (err) { galat(err); }
});
// Foto yang dipilih sendiri langsung dipratinjau
document.addEventListener('change', (e) => {
  if (e.target.id === 'kategori') aturRokok();
  if (e.target.id === 'barcode') cariGambar(e.target.value.trim()).catch(galat);
  if (e.target.id === 'foto' && e.target.files[0]) { fotoOtomatis = null; tampilkanFoto(URL.createObjectURL(e.target.files[0])); }
});
document.addEventListener('input', (e) => { if (e.target.id === 'bayar') { refJual = crypto.randomUUID(); hitung(); } });

// Jam berjalan di header, mengikuti jam perangkat
function detak() {
  const kini = new Date();
  const [jam, tanggal] = $('jam').children;
  jam.textContent = kini.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  tanggal.textContent = kini.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
detak();
setInterval(detak, 1000);

gambar();
masuk().catch(galat);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
