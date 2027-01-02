-- PIN Pemilik untuk reset omzet dan hapus produk. Jalankan setelah omzet.sql. Aman diulang.
-- PIN disimpan sebagai hash; aplikasi tidak bisa membacanya.
create table if not exists public.pos_pin (
  jenis text primary key check (jenis in ('reset','hapus')),
  hash text not null,
  diubah timestamptz not null default now()
);
create table if not exists public.pos_pin_gagal (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  dibuat_pada timestamptz not null default now()
);
alter table public.pos_pin enable row level security;
alter table public.pos_pin_gagal enable row level security;
revoke all on public.pos_pin, public.pos_pin_gagal from anon, authenticated;

-- Pemeriksaan bersama (hanya dipanggil fungsi di bawah). Salah 5 kali dalam 15 menit = terkunci.
create or replace function public.pos_cocok(p_isi text, p_hash text)
returns text language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or coalesce(pos_peran(), '') <> 'admin' then
    raise exception 'Khusus Pemilik';
  end if;
  perform pg_advisory_xact_lock(hashtext('pin-' || auth.uid()::text));
  if (select count(*) from pos_pin_gagal
      where user_id = auth.uid() and dibuat_pada > now() - interval '15 minutes') >= 5 then
    return 'kunci';
  end if;
  if p_hash is null then return 'belum'; end if;
  if extensions.crypt(coalesce(p_isi, ''), p_hash) is distinct from p_hash then
    insert into pos_pin_gagal(user_id) values (auth.uid()); -- tidak raise, supaya tetap tercatat
    return 'salah';
  end if;
  return 'ok';
end
$$;
revoke all on function public.pos_cocok(text, text) from public, anon, authenticated;

create or replace function public.pos_pin_status()
returns jsonb language plpgsql stable security definer set search_path = public
as $$
begin
  if coalesce(pos_peran(), '') <> 'admin' then raise exception 'Khusus Pemilik'; end if;
  return jsonb_build_object(
    'reset', exists(select 1 from pos_pin where jenis = 'reset'),
    'hapus', exists(select 1 from pos_pin where jenis = 'hapus'));
end
$$;

-- Membuat / mengganti PIN wajib memakai kata sandi login.
create or replace function public.pos_pin_simpan(p_sandi text, p_jenis text, p_pin text)
returns text language plpgsql security definer set search_path = public
as $$
declare v_hasil text;
begin
  v_hasil := pos_cocok(p_sandi, (select encrypted_password from auth.users where id = auth.uid()));
  if v_hasil <> 'ok' then return v_hasil; end if;
  if p_jenis not in ('reset','hapus') or coalesce(p_pin, '') !~ '^[0-9]{4,6}$' then
    return 'format';
  end if;
  insert into pos_pin(jenis, hash) values (p_jenis, extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (jenis) do update set hash = excluded.hash, diubah = now();
  return 'ok';
end
$$;

create or replace function public.pos_reset_omzet(p_sandi text)
returns text language plpgsql security definer set search_path = public
as $$
declare v_hasil text;
begin
  v_hasil := pos_cocok(p_sandi, (select hash from pos_pin where jenis = 'reset'));
  if v_hasil = 'ok' then insert into pos_reset(user_id) values (auth.uid()); end if;
  return v_hasil;
end
$$;

-- Produk tidak dibuang dari database (riwayat penjualan tetap utuh): dinonaktifkan, stok jadi 0.
create or replace function public.pos_hapus_produk(p_id bigint, p_pin text)
returns text language plpgsql security definer set search_path = public
as $$
declare v_hasil text; v_p pos_produk;
begin
  v_hasil := pos_cocok(p_pin, (select hash from pos_pin where jenis = 'hapus'));
  if v_hasil <> 'ok' then return v_hasil; end if;
  select * into v_p from pos_produk where id = p_id and aktif for update;
  if v_p.id is null then raise exception 'Produk tidak ditemukan'; end if;
  if exists(select 1 from toko_item i join toko_pesanan o on o.id = i.pesanan_id
            where i.produk_id = p_id and o.status = 'baru') then
    return 'dipesan';
  end if;
  if v_p.stok <> 0 then
    insert into pos_stok_log(produk_id, perubahan, alasan, referensi, user_id)
    values (p_id, -v_p.stok, 'koreksi', 'hapus-' || p_id || '-' || gen_random_uuid(), auth.uid());
  end if;
  update pos_produk set aktif = false, stok = 0 where id = p_id;
  update toko_iklan set produk_id = null where produk_id = p_id;
  return 'ok';
end
$$;

revoke all on function public.pos_pin_status(), public.pos_pin_simpan(text,text,text),
  public.pos_reset_omzet(text), public.pos_hapus_produk(bigint,text) from public, anon;
grant execute on function public.pos_pin_status(), public.pos_pin_simpan(text,text,text),
  public.pos_reset_omzet(text), public.pos_hapus_produk(bigint,text) to authenticated;
