// PIN Pemilik: buat/ganti PIN, reset omzet, hapus produk. Semua PIN diperiksa di server.
const HASIL = {
  salah: 'Salah. Periksa lagi.', kunci: 'Terlalu banyak salah. Coba lagi 15 menit.',
  belum: 'PIN belum dibuat. Buat dulu di menu Atur.', format: 'PIN harus 4 sampai 6 angka.',
  dipesan: 'Produk masih ada di pesanan baru. Selesaikan pesanannya dulu.',
};
let yakin = 0; // konfirmasi reset dua langkah

export async function waktuReset(db) {
  try {
    const { data, error } = await db.from('pos_reset').select('dibuat_pada').order('id', { ascending: false }).limit(1);
    if (error) throw error;
    return data?.[0] ? new Date(data[0].dibuat_pada) : 0;
  } catch (e) {
    console.error(e); // tabel belum dipasang tidak boleh menghentikan aplikasi
    return 0;
  }
}

export async function statusPin(db) {
  try {
    const { data, error } = await db.rpc('pos_pin_status');
    if (error) throw error;
    return data || {};
  } catch (e) {
    console.error(e);
    return {};
  }
}

export const kolomPin = (nama, label) => `<label>${label}<input name="${nama}" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off" required></label>`;

export const kartuPin = (ada) => `<form id="fPin" class="kartu"><h2>PIN keamanan</h2>
  <small>PIN reset omzet: ${ada.reset ? 'sudah dibuat' : 'belum dibuat'} · PIN hapus produk: ${ada.hapus ? 'sudah dibuat' : 'belum dibuat'}</small>
  <label>Untuk<select name="jenis"><option value="reset">Reset omzet</option><option value="hapus">Hapus produk</option></select></label>
  ${kolomPin('pin', 'PIN baru (4-6 angka)')}${kolomPin('ulang', 'Ulangi PIN')}
  <label>Kata sandi login<input name="sandi" type="password" autocomplete="new-password" required></label>
  <button class="pri">Simpan PIN</button></form>`;

export const kartuReset = (terakhir) => `<form id="fReset" class="kartu"><h2>Reset omzet</h2>
  <small>Omzet, laba, grafik, dan riwayat penjualan mulai dari nol. Stok tidak berubah.</small>
  ${terakhir ? `<small>Terakhir direset: ${terakhir.toLocaleString('id-ID')}</small>` : ''}
  ${kolomPin('pin', 'PIN reset omzet')}<button class="pri">Reset omzet</button></form>`;

export const formHapus = (id, nama) => `<form id="fHapus" data-id="${id}" class="kartu awas-hapus">
  <b>Hapus ${nama} dari stok?</b>${kolomPin('pin', 'PIN hapus produk')}
  <div class="dua"><button type="button" data-aksi="tutupHapus">Batal</button><button class="pri">Hapus</button></div></form>`;

// Memanggil fungsi server; true bila berhasil
export async function jalankan(db, form, pesan, nama, isi, sukses) {
  const tombol = form.querySelector('button.pri');
  tombol.disabled = true;
  try {
    const { data, error } = await db.rpc(nama, isi);
    if (error) throw error;
    if (data !== 'ok') { pesan(HASIL[data] || 'Gagal', true); return false; }
    pesan(sukses);
    return true;
  } catch (e) {
    console.error(e);
    pesan(e?.message || 'Gagal. Periksa internet.', true);
    return false;
  } finally {
    tombol.disabled = false;
  }
}

export async function kirimPin(db, form, pesan) {
  const f = form.elements;
  if (f.pin.value !== f.ulang.value) { pesan('PIN dan ulangannya tidak sama', true); return false; }
  return jalankan(db, form, pesan, 'pos_pin_simpan', { p_sandi: f.sandi.value, p_jenis: f.jenis.value, p_pin: f.pin.value }, 'PIN tersimpan');
}

export async function kirimReset(db, form, pesan) {
  const tombol = form.querySelector('button.pri');
  if (Date.now() - yakin > 5000) {
    yakin = Date.now();
    tombol.textContent = 'Ketuk sekali lagi untuk yakin';
    setTimeout(() => (tombol.textContent = 'Reset omzet'), 5000);
    return false;
  }
  yakin = 0;
  tombol.textContent = 'Reset omzet';
  return jalankan(db, form, pesan, 'pos_reset_omzet', { p_sandi: form.elements.pin.value }, 'Omzet sudah direset');
}

export const kirimHapus = (db, form, pesan) =>
  jalankan(db, form, pesan, 'pos_hapus_produk', { p_id: Number(form.dataset.id), p_pin: form.elements.pin.value }, 'Produk dihapus');
