import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// Proyek Supabase yang sama dengan index.html. Pakai publishable/anon key, JANGAN service_role.
const URL_PROYEK = 'https://weuousmvkxmgmsnwiuad.supabase.co';
const ANON_KEY = 'sb_publishable_e375KDL0vuoahHO_kWMjwA_a04R4yHb';

export const db = createClient(URL_PROYEK, ANON_KEY);
