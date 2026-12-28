export const $ = (s) => document.querySelector(s);
export const rupiah = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);

export function el(tag, teks = '', kelas = '') {
  const e = document.createElement(tag);
  e.textContent = teks;
  e.className = kelas;
  return e;
}

export function toast(pesan, gagal = false) {
  const t = el('div', pesan, `fixed top-3 inset-x-3 z-50 rounded-lg p-3 text-center font-semibold text-white ${gagal ? 'bg-red-600' : 'bg-green-600'}`);
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

export function galat(e) {
  console.error(e);
  toast(e?.message || 'Terjadi kesalahan', true);
}

// Permintaan yang hasilnya belum pasti (internet putus) disimpan agar dikirim ulang dengan ID yang sama
export const simpanan = {
  baca(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  tulis(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.error(e); } },
  hapus(k) { try { localStorage.removeItem(k); } catch (e) { console.error(e); } },
};
// Error ber-kode = ditolak server (pasti tidak tersimpan)
export const ditolakServer = (e) => Boolean(e?.code);
