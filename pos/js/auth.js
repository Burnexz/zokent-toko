import { db } from './supabase-client.js';
import { $, galat } from './util.js';

async function peranSaya() {
  const { data: { session }, error } = await db.auth.getSession();
  if (error) throw error;
  if (!session) return null;
  const r = await db.from('pos_profil').select('peran').eq('id', session.user.id).maybeSingle();
  if (r.error) throw r.error;
  return r.data?.peran ?? 'tanpa-peran';
}

// Tampilkan form login sampai pengguna punya peran yang diizinkan
export async function wajibLogin(diizinkan, mulai) {
  const cek = async () => {
    const peran = await peranSaya();
    const boleh = diizinkan.includes(peran);
    $('#login').classList.toggle('hidden', boleh);
    $('#app').classList.toggle('hidden', !boleh);
    if (boleh) await mulai(peran);
    else if (peran) { await db.auth.signOut(); throw new Error('Akun ini tidak punya akses ke halaman ini'); }
  };
  $('#login').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const { error } = await db.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#sandi').value });
      if (error) throw error;
      await cek();
    } catch (e) { galat(e); }
  });
  $('#keluar').addEventListener('click', async () => {
    try { await db.auth.signOut(); location.reload(); } catch (e) { galat(e); }
  });
  try { await cek(); } catch (e) { galat(e); }
}
