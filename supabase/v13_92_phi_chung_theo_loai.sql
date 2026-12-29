-- ============================================================
-- ARTIUS TIME v13.92 — Phí chung theo từng khoản + chốt tháng
-- Chạy MỘT LẦN trong Supabase → SQL Editor → New query → dán toàn bộ file này → Run. Chạy lại vẫn an toàn.
-- (Cần đã chạy supabase/v13_90_phi_chung.sql trước.)
--
--   · artius_overhead_item : mỗi dòng = một khoản phí. kind: use = chỗ ngồi & công cụ, coord = quản lý & điều phối (đ/tháng),
--                            own = phí riêng của một dự án.
--   · artius_overhead_close: bản chốt của một tháng (số liệu đã tính). Mở chốt không xoá dòng, chỉ ghi ai mở, lúc nào.
--   · Chỉ Admin / BOD đọc; chỉ Admin ghi, qua hàm.
--   · Lần chạy đầu: mức phí chung đã nhập ở v13.90 được chép sang, tạm chia đôi cho hai loại. Bảng cũ giữ nguyên, không xoá.
-- ============================================================

do $$
begin
  if to_regprocedure('public.artius_view_all()') is null or to_regprocedure('public.artius_is_admin()') is null then
    raise exception 'DỪNG: thiếu hàm phân quyền artius_view_all / artius_is_admin.';
  end if;
  if to_regclass('public.artius_overhead') is null then
    raise exception 'DỪNG: chưa chạy supabase/v13_90_phi_chung.sql.';
  end if;
end $$;

do $$
begin
  if to_regclass('public.artius_overhead_item') is not null then return; end if;
  create table public.artius_overhead_item (
    id               bigserial primary key,
    kind             text          not null check (kind in ('use', 'coord', 'own')),
    name             text          not null check (length(name) between 1 and 120),
    amount           numeric(16,0) not null check (amount > 0),
    from_ym          text          not null check (from_ym ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
    to_ym            text          check (to_ym ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
    project_id       text,
    changed_by       uuid,
    changed_by_name  text,
    changed_at       timestamptz   not null default now(),
    check (to_ym is null or to_ym >= from_ym),
    check ((kind = 'own') = (project_id is not null))
  );
  insert into public.artius_overhead_item (kind, name, amount, from_ym, to_ym, changed_by, changed_by_name)
  select k.kind, k.name, case k.kind when 'use' then floor(o.amount / 2) else o.amount - floor(o.amount / 2) end, o.from_ym,
         to_char(to_date(lead(o.from_ym) over (partition by k.kind order by o.from_ym) || '-01', 'YYYY-MM-DD') - 1, 'YYYY-MM'),
         o.changed_by, o.changed_by_name
    from public.artius_overhead o
   cross join (values ('use', 'Chỗ ngồi & công cụ (tạm chia đôi)'), ('coord', 'Quản lý & điều phối (tạm chia đôi)')) k(kind, name)
   where o.amount >= 2;
end $$;

create table if not exists public.artius_overhead_close (
  id                bigserial primary key,
  ym                text        not null check (ym ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  data              jsonb       not null,
  closed_by         uuid,
  closed_by_name    text,
  closed_at         timestamptz not null default now(),
  reopened_by_name  text,
  reopened_at       timestamptz
);
create unique index if not exists artius_overhead_close_one on public.artius_overhead_close (ym) where reopened_at is null;

alter table public.artius_overhead_item  enable row level security;
alter table public.artius_overhead_close enable row level security;
drop policy if exists artius_overhead_item_read  on public.artius_overhead_item;
drop policy if exists artius_overhead_close_read on public.artius_overhead_close;
create policy artius_overhead_item_read  on public.artius_overhead_item  for select to authenticated using ((select public.artius_view_all()));
create policy artius_overhead_close_read on public.artius_overhead_close for select to authenticated using ((select public.artius_view_all()));
revoke all on public.artius_overhead_item  from public, anon, authenticated;
revoke all on public.artius_overhead_close from public, anon, authenticated;
grant select on public.artius_overhead_item  to authenticated;
grant select on public.artius_overhead_close to authenticated;
revoke all on sequence public.artius_overhead_item_id_seq, public.artius_overhead_close_id_seq from public, anon, authenticated;

-- thêm (p_id = null) hoặc sửa một khoản
create or replace function public.artius_overhead_item_set(p_id bigint, p_kind text, p_name text, p_amount numeric, p_from_ym text, p_to_ym text, p_project_id text)
returns bigint language plpgsql security definer set search_path = public as $$
declare rid bigint; uname text; nm text := trim(coalesce(p_name, '')); pid text := nullif(trim(coalesce(p_project_id, '')), ''); re text := '^20[0-9]{2}-(0[1-9]|1[0-2])$';
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được sửa phí chung.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('use', 'coord', 'own') or length(nm) not between 1 and 120
     or p_amount is null or round(p_amount) < 1 or p_amount > 1000000000000
     or p_from_ym is null or p_from_ym !~ re or (p_to_ym is not null and (p_to_ym !~ re or p_to_ym < p_from_ym))
     or (p_kind = 'own') <> (pid is not null) then
    raise exception 'Khoản phí không hợp lệ.' using errcode = '22023';
  end if;
  select username into uname from public.artius_accounts where id = auth.uid();
  if p_id is null then
    insert into public.artius_overhead_item (kind, name, amount, from_ym, to_ym, project_id, changed_by, changed_by_name)
    values (p_kind, nm, round(p_amount), p_from_ym, p_to_ym, pid, auth.uid(), uname) returning id into rid;
  else
    update public.artius_overhead_item set kind = p_kind, name = nm, amount = round(p_amount), from_ym = p_from_ym, to_ym = p_to_ym,
           project_id = pid, changed_by = auth.uid(), changed_by_name = uname, changed_at = now()
     where id = p_id returning id into rid;
    if rid is null then raise exception 'Khoản phí này đã bị xoá.' using errcode = 'P0002'; end if;
  end if;
  return rid;
end $$;

create or replace function public.artius_overhead_item_del(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được xoá phí chung.' using errcode = '42501';
  end if;
  delete from public.artius_overhead_item where id = p_id;
end $$;

-- chốt một tháng đã qua; đã chốt thì phải mở chốt trước khi chốt lại
create or replace function public.artius_overhead_month_close(p_ym text, p_data jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare rid bigint; uname text;
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được chốt tháng.' using errcode = '42501';
  end if;
  if p_ym is null or p_ym !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' or p_ym >= to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM') then
    raise exception 'Chỉ chốt được tháng đã qua.' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data -> 'month') is distinct from 'object' or jsonb_typeof(p_data -> 'projs') is distinct from 'object' then
    raise exception 'Số liệu chốt không hợp lệ.' using errcode = '22023';
  end if;
  if exists (select 1 from public.artius_overhead_close where ym = p_ym and reopened_at is null) then
    raise exception 'Tháng này đã chốt.' using errcode = '23505';
  end if;
  select username into uname from public.artius_accounts where id = auth.uid();
  insert into public.artius_overhead_close (ym, data, closed_by, closed_by_name) values (p_ym, p_data, auth.uid(), uname) returning id into rid;
  return rid;
end $$;

create or replace function public.artius_overhead_month_reopen(p_ym text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được mở chốt.' using errcode = '42501';
  end if;
  update public.artius_overhead_close
     set reopened_at = now(), reopened_by_name = (select username from public.artius_accounts where id = auth.uid())
   where ym = p_ym and reopened_at is null;
end $$;

revoke all on function public.artius_overhead_item_set(bigint, text, text, numeric, text, text, text) from public, anon;
revoke all on function public.artius_overhead_item_del(bigint)          from public, anon;
revoke all on function public.artius_overhead_month_close(text, jsonb)  from public, anon;
revoke all on function public.artius_overhead_month_reopen(text)        from public, anon;
grant execute on function public.artius_overhead_item_set(bigint, text, text, numeric, text, text, text) to authenticated, service_role;
grant execute on function public.artius_overhead_item_del(bigint)         to authenticated, service_role;
grant execute on function public.artius_overhead_month_close(text, jsonb) to authenticated, service_role;
grant execute on function public.artius_overhead_month_reopen(text)       to authenticated, service_role;

notify pgrst, 'reload schema';
select 'ĐÃ XONG v13.92 — ' || count(*) || ' khoản phí, tổng ' || coalesce(sum(amount), 0) || ' đ' as ket_qua from public.artius_overhead_item;
