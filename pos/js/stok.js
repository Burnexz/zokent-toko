import { db } from './supabase-client.js';
import { wajibLogin } from './auth.js';
import { pasangScanner } from './scanner.js';
import { $, el, rupiah, toast, galat, simpanan, ditolakServer } from './util.js';

const KUNCI = 'pos_masuk_tertunda';
let tertunda = simpanan.baca(KUNCI);
let urutan = 0; // abaikan hasil scan lama bila sudah scan barang lain

const isi = (p = {}) => {
  $('#nama').value = p.nama ?? '';
  $('#beli').value = p.harga_beli ?? '';
  $('#jual').value = p.harga_jual ?? '';
};

// Nama barang dari basis data barcode global (Open Food Facts); tidak semua produk ada
async function cariGlobal(kode) {
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(kode)}.json?fields=product_name,brands,quantity`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return '';
    const p = (await r.json()).product;
    return p?.product_name ? [p.brands?.split(',')[0], p.product_name, p.quantity].filter(Boolean).join(' ') : '';
  } catch (e) { console.warn(e); return ''; }
}

async function scan(kode) {
  const ke = ++urutan;
  $('#barcode').value = kode;
  $('#qty').value = 1;
  isi();
  $('#status').textContent = 'Mencari...';
  try {
    const { data, error } = await db.from('pos_produk').select('*').eq('barcode', kode).maybeSingle();
    if (error) throw error;
    if (ke !== urutan) return;
    if (data) {
      isi(data);
      $('#status').textContent = `Barang lama, stok sekarang: ${data.stok}`;
      return;
    }
    const nama = await cariGlobal(kode);
    if (ke !== urutan) return;
    if (!$('#nama').value) $('#nama').value = nama;
    $('#status').textContent = nama ? 'Barang baru (nama dari database global, mohon cek)' : 'Barang baru, isi nama dan harga';
  } catch (e) { $('#status').textContent = ''; galat(e); }
}

async function muatDaftar() {
  try {
    const { data, error } = await db.from('pos_produk').select('barcode,nama,harga_jual,stok').order('stok').limit(200);
    if (error) throw error;
    $('#daftar').replaceChildren(...data.map((p) => {
      const li = el('li', `${p.nama} — ${rupiah(p.harga_jual)} — stok ${p.stok}`, `cursor-pointer py-3 ${p.stok <= 5 ? 'font-bold text-red-700' : ''}`);
      li.onclick = () => { scan(p.barcode); scrollTo(0, 0); };
      return li;
    }));
  } catch (e) { galat(e); }
}

const angka = (s) => ($(s).value === '' ? null : Number($(s).value));

async function simpan(ev) {
  ev.preventDefault();
  const tombol = $('#simpan');
  tombol.disabled = true;
  const ulang = Boolean(tertunda);
  try {
    if (!tertunda) {
      tertunda = {
        p_request_id: crypto.randomUUID(), p_barcode: $('#barcode').value.trim(), p_nama: $('#nama').value.trim(),
        p_harga_beli: angka('#beli'), p_harga_jual: angka('#jual'), p_qty: angka('#qty'),
      };
      simpanan.tulis(KUNCI, tertunda);
    }
    const { data, error } = await db.rpc('pos_barang_masuk', tertunda);
    if (error) throw error;
    tertunda = null;
    simpanan.hapus(KUNCI);
    toast(`${data.nama}: stok sekarang ${data.stok}`);
    if (!ulang) { $('#form').reset(); $('#status').textContent = ''; }
    await muatDaftar();
  } catch (e) {
    if (ditolakServer(e)) { tertunda = null; simpanan.hapus(KUNCI); }
    galat(tertunda ? new Error('Koneksi bermasalah. Tekan KIRIM ULANG.') : e);
  } finally {
    tombol.disabled = false;
    tombol.textContent = tertunda ? `KIRIM ULANG: ${tertunda.p_nama || tertunda.p_barcode}` : 'SIMPAN STOK';
    $('#kode').focus();
  }
}

wajibLogin(['admin'], async () => {
  if (window.sudahMulai) return;
  window.sudahMulai = true;
  pasangScanner(scan);
  $('#form').addEventListener('submit', simpan);
  if (tertunda) $('#simpan').textContent = `KIRIM ULANG: ${tertunda.p_nama || tertunda.p_barcode}`;
  await muatDaftar();
});
