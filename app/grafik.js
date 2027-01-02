// Kartu grafik omzet (Pemilik): mingguan, bulanan, tahunan. Data dari fungsi pos_omzet.
const PERIODE = [['minggu', 'Mingguan', '7 hari terakhir'], ['bulan', 'Bulanan', 'Bulan ini'], ['tahun', 'Tahunan', 'Tahun ini']];
const rp = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID');
const ringkas = (n) => n >= 1e6 ? (n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt'
  : n >= 1e3 ? Math.round(n / 1e3).toLocaleString('id-ID') + ' rb' : String(n);
const tgl = (iso, opsi) => new Date(iso + 'T00:00:00').toLocaleDateString('id-ID', opsi);

export function buatGrafik(db) {
  let periode = 'minggu';
  let urut = 0; // jawaban lama diabaikan bila periode sudah diganti
  const simpan = {}; // hasil terakhir per periode, supaya ganti tab tidak berkedip

  const labelSumbu = (b, i, n) => periode === 'minggu' ? tgl(b.awal, { weekday: 'short' })
    : periode === 'tahun' ? tgl(b.awal, { month: 'short' })
    : (i % 5 === 0 || (i === n - 1 && i % 5 > 2)) ? String(Number(b.awal.slice(8))) : '';
  const labelPenuh = (b) => periode === 'tahun' ? tgl(b.awal, { month: 'long', year: 'numeric' })
    : tgl(b.awal, { weekday: 'long', day: 'numeric', month: 'long' });
  const rincian = (b) => `${labelPenuh(b)}: ${rp(b.omzet)} · ${b.jumlah} transaksi`;

  function isi(baris) {
    const jumlah = (k) => baris.reduce((s, b) => s + Number(b[k]), 0);
    const puncak = Math.max(...baris.map((b) => Number(b.omzet)), 0);
    const ket = PERIODE.find((p) => p[0] === periode)[2];
    const ringkasan = `<div class="g-total"><small>${ket}</small><div class="angka">${rp(jumlah('omzet'))}</div>
      <small>${jumlah('jumlah')} transaksi</small><br><small>Laba kotor: ${rp(jumlah('laba'))}</small></div>`;
    if (!puncak) return ringkasan + '<p class="mut">Belum ada penjualan pada periode ini.</p>';
    return `${ringkasan}
      <div class="g-skala"><small>Tertinggi ${ringkas(puncak)}</small></div>
      <div class="g-area">${baris.map((b) => `<button type="button" class="g-kolom" data-rincian="${rincian(b)}" title="${rincian(b)}" aria-label="${rincian(b)}">
        <i style="height:${(Number(b.omzet) / puncak) * 100}%" ${Number(b.omzet) ? '' : 'hidden'}></i></button>`).join('')}</div>
      <div class="g-sumbu" aria-hidden="true">${baris.map((b, i) => `<span>${labelSumbu(b, i, baris.length)}</span>`).join('')}</div>
      <div class="g-rincian" aria-live="polite">Ketuk batang untuk melihat rincian.</div>
      <details><summary>Lihat tabel</summary><table><tbody>${baris.filter((b) => Number(b.jumlah)).map((b) =>
        `<tr><td>${labelPenuh(b)}</td><td>${b.jumlah}×</td><td>${rp(b.omzet)}</td></tr>`).join('')}</tbody></table></details>`;
  }

  async function muat(wadah) {
    const no = ++urut, p = periode;
    const badan = wadah.querySelector('.g-badan');
    wadah.querySelectorAll('[data-periode]').forEach((t) => t.setAttribute('aria-pressed', t.dataset.periode === p));
    badan.innerHTML = simpan[p] ? isi(simpan[p]) : '<p class="mut">Memuat grafik…</p>';
    try {
      const { data, error } = await db.rpc('pos_omzet', { p_periode: p });
      if (error) throw error;
      simpan[p] = data;
      if (no === urut && wadah.isConnected) badan.innerHTML = isi(data);
    } catch (e) {
      console.error(e);
      if (no === urut && wadah.isConnected && !simpan[p]) {
        badan.innerHTML = `<p class="merah">Grafik gagal dimuat. ${navigator.onLine ? 'Pastikan omzet.sql sudah dijalankan.' : 'Periksa internet.'}</p>
          <button type="button" data-periode="${p}">Coba lagi</button>`;
      }
    }
  }

  return {
    lupa: () => PERIODE.forEach(([v]) => delete simpan[v]), // setelah reset omzet
    html: () => `<div class="kartu g-kartu" id="grafik"><h2>Grafik omzet</h2>
      <div class="g-pilih">${PERIODE.map(([v, n]) => `<button type="button" data-periode="${v}">${n}</button>`).join('')}</div>
      <div class="g-badan"></div></div>`,
    pasang(wadah) {
      if (!wadah) return;
      wadah.addEventListener('click', (e) => {
        const tombol = e.target.closest('button');
        if (!tombol) return;
        if (tombol.dataset.periode) { periode = tombol.dataset.periode; muat(wadah); }
        if (tombol.dataset.rincian) {
          wadah.querySelectorAll('.g-kolom').forEach((k) => k.classList.toggle('dipilih', k === tombol));
          wadah.querySelector('.g-rincian').textContent = tombol.dataset.rincian;
        }
      });
      muat(wadah);
    },
  };
}
