-- Bukti transfer pelanggan. Jalankan setelah supabase.sql; aman diulang.
alter table public.toko_pesanan add column if not exists bukti boolean not null default false;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('bukti-bayar','bukti-bayar',false,2097152,array['image/jpeg']) on conflict (id) do nothing;

create or replace function public.toko_boleh_bukti(p_nama text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from toko_pesanan where ref::text || '.jpg' = p_nama and status = 'baru' and metode = 'transfer' and dibuat_pada > now() - interval '1 day')
$$;

create or replace function public.toko_bukti(p_ref uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update toko_pesanan set bukti = true where ref = p_ref and status = 'baru' and metode = 'transfer'
    and exists (select 1 from storage.objects where bucket_id = 'bukti-bayar' and name = p_ref::text || '.jpg');
  if not found then raise exception 'Bukti belum bisa dicatat. Hubungi toko.'; end if;
end $$;

create or replace function public.toko_batal_sendiri(p_ref uuid) returns void
language sql security definer set search_path = public as $$
  update toko_pesanan set status = 'batal' where ref = p_ref and status = 'baru' and not bukti
$$;

revoke execute on function public.toko_boleh_bukti(text), public.toko_bukti(uuid), public.toko_batal_sendiri(uuid) from public;
grant execute on function public.toko_boleh_bukti(text), public.toko_bukti(uuid), public.toko_batal_sendiri(uuid) to anon, authenticated;

drop policy if exists bukti_unggah on storage.objects;
create policy bukti_unggah on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'bukti-bayar' and public.toko_boleh_bukti(name));
drop policy if exists bukti_lihat on storage.objects;
create policy bukti_lihat on storage.objects for select to authenticated
  using (bucket_id = 'bukti-bayar' and public.pos_peran() in ('admin','kasir'));
