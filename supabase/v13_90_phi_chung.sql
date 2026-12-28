-- ============================================================
-- ARTIUS TIME v13.90 — Phí chung của công ty (để tính chi phí đầy đủ của dự án)
-- Chạy MỘT LẦN trong Supabase → SQL Editor → New query → dán toàn bộ file này → Run. Chạy lại vẫn an toàn.
-- (Cần đã chạy supabase/v13_82_cap_bac.sql trước.)
--
--   · Bảng RIÊNG artius_overhead, KHÔNG để trong thiết lập chung vì mọi tài khoản đọc được thiết lập chung.
--   · Mỗi dòng = một mức phí chung (đ/tháng) + tổng nhân sự trực tiếp của công ty, áp dụng từ một tháng trở đi.
--   · Chỉ Admin / BOD đọc; chỉ Admin ghi, qua hàm artius_overhead_set / artius_overhead_del.
--   · Không sửa bảng hay hàm nào đang có.
-- ============================================================

do $$
begin
  if to_regprocedure('public.artius_view_all()') is null or to_regprocedure('public.artius_is_admin()') is null then
    raise exception 'DỪNG: thiếu hàm phân quyền artius_view_all / artius_is_admin.';
  end if;
end $$;

create table if not exists public.artius_overhead (
  id               bigserial primary key,
  from_ym          text          not null unique check (from_ym ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  amount           numeric(16,0) not null check (amount >= 0),
  headcount        int           not null check (headcount > 0),
  note             text,
  changed_by       uuid,
  changed_by_name  text,
  changed_at       timestamptz   not null default now()
);
alter table public.artius_overhead enable row level security;
drop policy if exists artius_overhead_read on public.artius_overhead;
create policy artius_overhead_read on public.artius_overhead
  for select to authenticated using (public.artius_view_all());
revoke all on public.artius_overhead from public, anon, authenticated;
grant select on public.artius_overhead to authenticated;
revoke all on sequence public.artius_overhead_id_seq from public, anon, authenticated;

-- thêm / sửa một mức (trùng tháng áp dụng thì ghi đè)
create or replace function public.artius_overhead_set(p_from_ym text, p_amount numeric, p_headcount int, p_note text)
returns bigint language plpgsql security definer set search_path = public as $$
declare new_id bigint; uname text;
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được sửa phí chung.' using errcode = '42501';
  end if;
  if p_from_ym is null or p_from_ym !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' or p_amount is null or p_amount < 0 or p_amount > 1000000000000
     or p_headcount is null or p_headcount < 1 or p_headcount > 100000 then
    raise exception 'Phí chung không hợp lệ.' using errcode = '22023';
  end if;
  select username into uname from public.artius_accounts where id = auth.uid();
  insert into public.artius_overhead (from_ym, amount, headcount, note, changed_by, changed_by_name)
  values (p_from_ym, round(p_amount), p_headcount, nullif(trim(coalesce(p_note, '')), ''), auth.uid(), uname)
  on conflict (from_ym) do update
     set amount = excluded.amount, headcount = excluded.headcount, note = excluded.note,
         changed_by = excluded.changed_by, changed_by_name = excluded.changed_by_name, changed_at = now()
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.artius_overhead_del(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được xoá phí chung.' using errcode = '42501';
  end if;
  delete from public.artius_overhead where id = p_id;
end $$;
revoke all on function public.artius_overhead_set(text, numeric, int, text) from public, anon;
revoke all on function public.artius_overhead_del(bigint)                   from public, anon;
grant execute on function public.artius_overhead_set(text, numeric, int, text) to authenticated, service_role;
grant execute on function public.artius_overhead_del(bigint)                   to authenticated, service_role;

notify pgrst, 'reload schema';
select 'ĐÃ XONG v13.90 — vào Thiết lập › Phí chung để nhập' as ket_qua;
