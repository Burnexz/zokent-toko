import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// Proyek Supabase "toko zokent". Pakai publishable/anon key, JANGAN service_role.
const URL_PROYEK = 'https://xunfvbrqbrxwdxmcelyh.supabase.co';
const ANON_KEY = 'sb_publishable_GAhWSccyXR_Q8vy89NIgRw_pxlzR6uY';

export const db = createClient(URL_PROYEK, ANON_KEY);

// HP dengan browser lama belum punya crypto.randomUUID (Chrome < 92, iOS < 15.4): sediakan penggantinya
if (!crypto.randomUUID) {
  crypto.randomUUID = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
}
