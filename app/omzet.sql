-- Grafik omzet mingguan / bulanan / tahunan (khusus Pemilik). Aman dijalankan berulang.
create index if not exists pos_transaksi_dibuat_idx on public.pos_transaksi (dibuat_pada);
create index if not exists pos_item_transaksi_idx on public.pos_item (transaksi_id);

-- Catatan reset omzet. Penjualan TIDAK dihapus: omzet hanya dihitung setelah reset terakhir.
-- Baris hanya ditambahkan oleh pos_reset_omzet() di pin.sql.
create table if not exists public.pos_reset (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  dibuat_pada timestamptz not null default now()
);
alter table public.pos_reset enable row level security;
revoke all on public.pos_reset from anon, authenticated;
grant select on public.pos_reset to authenticated;
drop policy if exists pos_reset_baca on public.pos_reset;
create policy pos_reset_baca on public.pos_reset for select to authenticated using (public.pos_peran() = 'admin');

alter table public.pos_transaksi add column if not exists dihapus_pada timestamptz; -- penjualan yang dihapus tidak dihitung

create or replace function public.pos_omzet(p_periode text)
returns table (awal date, omzet bigint, laba bigint, jumlah bigint)
language plpgsql stable security invoker set search_path = public
as $$
declare
  v_zona constant text := 'Asia/Jakarta'; -- WIB (Kebumen)
  v_hari date := (now() at time zone v_zona)::date;
  v_mulai date;
  v_akhir date;
  v_langkah interval := interval '1 day';
begin
  if coalesce(pos_peran(), '') <> 'admin' then
    raise exception 'Khusus Pemilik';
  end if;

  if p_periode = 'minggu' then          -- 7 hari terakhir
    v_mulai := v_hari - 6;
    v_akhir := v_hari;
  elsif p_periode = 'bulan' then        -- bulan berjalan, per tanggal
    v_mulai := date_trunc('month', v_hari)::date;
    v_akhir := (v_mulai + interval '1 month - 1 day')::date;
  elsif p_periode = 'tahun' then        -- tahun berjalan, per bulan
    v_mulai := date_trunc('year', v_hari)::date;
    v_akhir := (v_mulai + interval '11 months')::date;
    v_langkah := interval '1 month';
  else
    raise exception 'Periode tidak dikenal';
  end if;

  return query
  with t as (
    select date_trunc(case when p_periode = 'tahun' then 'month' else 'day' end,
                      x.dibuat_pada at time zone v_zona)::date as kunci,
           x.total,
           coalesce((select sum((i.harga - i.harga_beli) * i.qty) from pos_item i where i.transaksi_id = x.id), 0) as untung
    from pos_transaksi x
    where x.dibuat_pada >= (v_mulai::timestamp at time zone v_zona)
      and x.dihapus_pada is null
      and x.dibuat_pada > coalesce((select max(r.dibuat_pada) from pos_reset r), '-infinity')
      and x.dibuat_pada < ((v_akhir + v_langkah)::timestamp at time zone v_zona)
  )
  select g.d::date,
         coalesce(sum(t.total), 0)::bigint,
         coalesce(sum(t.untung), 0)::bigint,
         count(t.total)
  from generate_series(v_mulai::timestamp, v_akhir::timestamp, v_langkah) g(d)
  left join t on t.kunci = g.d::date
  group by g.d
  order by g.d;
end
$$;

revoke all on function public.pos_omzet(text) from public, anon;
grant execute on function public.pos_omzet(text) to authenticated;
