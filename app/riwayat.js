// Riwayat penjualan (Pemilik): tekan tahan (atau klik kanan) satu baris untuk menghapus. Dikunci PIN reset omzet.
import { jalankan, kolomPin } from './pin.js';
const rp = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID');

export function daftarRiwayat(trx, pilih, bukaForm) {
  const baris = (t) => `<div class="baris trx" data-trx="${t.id}" tabindex="0"><span class="isi">No. ${t.id}<br><small>${new Date(t.dibuat_pada).toLocaleString('id-ID')}</small></span><b>${rp(t.total)}</b></div>`;
  const aksi = (t) => t.id !== pilih ? '' : !bukaForm
    ? `<div class="dua"><button type="button" data-aksi="batalTrx">Batal</button><button type="button" class="pri" data-aksi="bukaHapusTrx">🗑️ Hapus</button></div>`
    : `<form id="fHapusTrx" data-id="${t.id}" class="kartu awas-hapus"><b>Hapus penjualan No. ${t.id} (${rp(t.total)})?</b>
        <label class="centang"><input type="checkbox" name="stok"> Kembalikan stok barang (salah transaksi / batal beli)</label>
        ${kolomPin('pin', 'PIN reset omzet')}
        <div class="dua"><button type="button" data-aksi="batalTrx">Batal</button><button class="pri">Hapus</button></div></form>`;
  return `<div class="kartu daftar"><h2>Riwayat penjualan</h2><small>Tekan tahan satu penjualan untuk menghapusnya.</small>
    ${trx.map((t) => baris(t) + aksi(t)).join('') || '<small>Belum ada penjualan.</small>'}</div>`;
}

export function pasangTekanTahan(wadah, pilih) {
  let tunda, x = 0, y = 0;
  const batal = () => clearTimeout(tunda);
  wadah.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-trx]');
    batal();
    if (!b) return;
    ({ clientX: x, clientY: y } = e);
    tunda = setTimeout(() => pilih(Number(b.dataset.trx)), 600);
  });
  // jari bergeser = sedang menggulir, bukan menekan tahan
  wadah.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) batal(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => wadah.addEventListener(n, batal));
  wadah.addEventListener('contextmenu', (e) => {
    const b = e.target.closest('[data-trx]');
    if (!b) return;
    e.preventDefault();
    batal();
    pilih(Number(b.dataset.trx));
  });
}

export const kirimHapusTrx = (db, form, pesan) => jalankan(db, form, pesan, 'pos_hapus_transaksi',
  { p_id: Number(form.dataset.id), p_pin: form.elements.pin.value, p_stok: form.elements.stok.checked }, 'Penjualan dihapus');
