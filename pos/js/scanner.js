import { $, galat } from './util.js';

// Scanner USB/Bluetooth = keyboard: ketik kode lalu Enter. Kamera HP memakai html5-qrcode.
export function pasangScanner(onKode) {
  const input = $('#kode');
  input.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    const kode = input.value.trim();
    input.value = '';
    if (kode) onKode(kode);
  });

  let kamera = null, terakhir = '', waktu = 0, sibuk = false;
  $('#kamera').addEventListener('click', async () => {
    if (sibuk) return;
    sibuk = true;
    try {
      if (kamera) {
        await kamera.stop();
        kamera.clear();
        kamera = null;
        return;
      }
      await muatPustaka();
      const k = new window.Html5Qrcode('pratinjau');
      await k.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 260, height: 140 } }, (kode) => {
        const kini = Date.now();
        const sama = kode === terakhir && kini - waktu < 2000;
        terakhir = kode; waktu = kini; // barcode yang terus di depan kamera dihitung sekali
        if (sama) return;
        navigator.vibrate?.(80);
        onKode(kode);
      });
      kamera = k;
    } catch (e) {
      galat(new Error('Kamera tidak bisa dibuka. Izinkan akses kamera. ' + (e?.message || e)));
    } finally { sibuk = false; }
  });
}

function muatPustaka() {
  if (window.Html5Qrcode) return Promise.resolve();
  return new Promise((ok, gagal) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js';
    s.onload = ok;
    s.onerror = () => { s.remove(); gagal(new Error('Gagal memuat pemindai')); };
    document.head.append(s);
  });
}
