import { db } from './supabase-client.js';
import { wajibLogin } from './auth.js';
import { pasangScanner } from './scanner.js';
import { $, el, rupiah, toast, galat, simpanan, ditolakServer } from './util.js';

const KUNCI = 'pos_jual_tertunda';
const keranjang = new Map(); // produk_id -> {produk, qty}
let tertunda = simpanan.baca(KUNCI);
let memproses = false;
let antrean = Promise.resolve(); // scan beruntun diproses berurutan

const total = () => [...keranjang.values()].reduce((t, i) => t + i.produk.harga_jual * i.qty, 0);

function gambar() {
  const daftar = $('#daftar');
  daftar.replaceChildren();
  for (const { produk, qty } of keranjang.values()) {
    const baris = el('li', '', 'flex items-center gap-2 py-2');
    const info = el('div', '', 'flex-1');
    info.append(el('div', produk.nama, 'font-semibold'), el('div', `${rupiah(produk.harga_jual)} x ${qty} (stok ${produk.stok})`, 'text-sm text-gray-600'));
    const tombol = (teks, delta) => {
      const b = el('button', teks, 'h-11 w-11 rounded-lg bg-gray-200 text-xl');
      b.onclick = () => { ubah(produk, delta); };
      return b;
    };
    baris.append(info, tombol('−', -1), tombol('+', 1));
    daftar.append(baris);
  }
  $('#total').textContent = rupiah(total());
  const kembali = Number($('#bayar').value) - total();
  $('#kembali').textContent = rupiah(Math.max(kembali, 0));
  $('#simpan').textContent = tertunda ? 'KIRIM ULANG TRANSAKSI TERTUNDA' : 'BAYAR';
}

function ubah(produk, delta) {
  if (tertunda || memproses) return toast('Selesaikan transaksi yang sedang diproses', true);
  const qty = (keranjang.get(produk.id)?.qty || 0) + delta;
  if (qty > produk.stok) return toast(`Stok ${produk.nama} tinggal ${produk.stok}`, true);
  if (qty <= 0) keranjang.delete(produk.id);
  else keranjang.set(produk.id, { produk, qty });
  gambar();
}

async function scan(kode) {
  try {
    const { data, error } = await db.from('pos_produk').select('id,nama,harga_jual,stok').eq('barcode', kode).eq('aktif', true).maybeSingle();
    if (error) throw error;
    if (!data) return toast(`Barcode ${kode} belum terdaftar`, true);
    ubah(data, 1);
  } catch (e) { galat(e); }
}

function cetak(s) {
  const struk = $('#struk');
  struk.replaceChildren(el('div', 'SRC ZOKENT', 'tengah'), el('div', `No ${s.nomor} - ${new Date(s.waktu).toLocaleString('id-ID')}`), el('hr'));
  for (const i of s.items) struk.append(el('div', i.nama), el('div', `${i.qty} x ${rupiah(i.harga)} = ${rupiah(i.subtotal)}`, 'kanan'));
  struk.append(el('hr'), el('div', `Total: ${rupiah(s.total)}`, 'kanan'), el('div', `Bayar: ${rupiah(s.bayar)}`, 'kanan'), el('div', `Kembali: ${rupiah(s.kembalian)}`, 'kanan'), el('div', 'Terima kasih', 'tengah'));
  $('#cetak').classList.remove('hidden');
}

async function bayar() {
  if (memproses) return;
  memproses = true;
  $('#simpan').disabled = true;
  try {
    await antrean; // tunggu scan yang masih berjalan
    if (!tertunda) {
      // antrean selesai, baru susun transaksi
      if (!keranjang.size) throw new Error('Keranjang kosong');
      const uang = Number($('#bayar').value);
      if (!Number.isInteger(uang) || uang < total()) throw new Error('Uang bayar kurang');
      tertunda = {
        p_request_id: crypto.randomUUID(), p_bayar: uang,
        p_items: [...keranjang.values()].map((i) => ({ produk_id: i.produk.id, qty: i.qty })),
      };
      simpanan.tulis(KUNCI, tertunda);
    }
    const { data, error } = await db.rpc('pos_jual', tertunda);
    if (error) throw error;
    tertunda = null;
    simpanan.hapus(KUNCI);
    keranjang.clear();
    $('#bayar').value = '';
    toast(`Tersimpan. Kembalian ${rupiah(data.kembalian)}`);
    cetak(data);
  } catch (e) {
    if (ditolakServer(e)) { tertunda = null; simpanan.hapus(KUNCI); }
    galat(tertunda ? new Error('Koneksi bermasalah. Tekan KIRIM ULANG, stok tidak akan terpotong dua kali.') : e);
  } finally {
    memproses = false;
    $('#simpan').disabled = false;
    gambar();
    $('#kode').focus();
  }
}

wajibLogin(['admin', 'kasir'], async () => {
  if (window.sudahMulai) return;
  window.sudahMulai = true;
  pasangScanner((kode) => { antrean = antrean.then(() => scan(kode)); });
  $('#bayar').addEventListener('input', gambar);
  $('#simpan').addEventListener('click', bayar);
  $('#cetak').addEventListener('click', () => window.print());
  gambar();
  $('#kode').focus();
});
