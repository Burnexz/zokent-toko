import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// Proyek Supabase "toko zokent". Pakai publishable/anon key, JANGAN service_role.
const URL_PROYEK = 'https://xunfvbrqbrxwdxmcelyh.supabase.co';
const ANON_KEY = 'sb_publishable_GAhWSccyXR_Q8vy89NIgRw_pxlzR6uY';

export const db = createClient(URL_PROYEK, ANON_KEY);
