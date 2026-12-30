-- Pengetatan untuk proyek yang masih punya skema lama (products, orders). Jalankan setelah supabase.sql.
alter view public.products_public set (security_invoker = true);
revoke all on public.products_public from anon;
alter function public.touch_updated_at() set search_path = public;
revoke execute on function public.create_online_order(text,text,text,text,jsonb) from public, anon, authenticated;
update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp']
where id in ('foto-produk','product-images');
