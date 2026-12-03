-- ============================================================
-- ARTIUS TIME v13.81 — Mã vai trò / dự án nhất quán giữa thiết lập và dữ liệu kế hoạch
-- Chạy MỘT LẦN trong Supabase → SQL Editor → New query → dán toàn bộ file này → Run.
-- Chạy lại nhiều lần vẫn an toàn. File này KHÔNG đổi dữ liệu nào — chỉ tạo 3 hàm app gọi khi cần.
-- (Cần đã chạy supabase/v13_78_lich_su_ke_hoach.sql trước.)
--
--   1. artius_plan_refs(loại, mã)        — đếm dữ liệu kế hoạch đang dùng một vai trò / dự án (để chặn xoá).
--   2. artius_plan_recode_role(cũ, mới)  — đổi mã vai trò trong lưới kế hoạch, bản chốt, lịch sử kế hoạch.
--      Phần thiết lập (vai trò, tác vụ, nhân sự + lịch sử vai trò, gộp vai trò) app tự đổi; giờ công (artius_hours)
--      tự tính lại theo lịch sử vai trò mới (trigger v13.69). Chỉ Admin.
--   3. artius_plan_purge_project(mã)     — xoá phần kế hoạch còn sót của một dự án SẮP XOÁ: dòng 0, lịch sử, phần
--      trong bản chốt. Từ chối nếu dự án còn số người trong kế hoạch (phải gỡ kế hoạch trước). Chỉ Admin.
-- ============================================================

-- 0. Hàm phụ: đổi tên một khoá trong object (không có khoá cũ thì giữ nguyên)
create or replace function public.artius_jsonb_rename_key(obj jsonb, k_old text, k_new text)
returns jsonb language sql immutable as $$
  select case when jsonb_typeof(obj) = 'object' and obj ? k_old
              then (obj - k_old) || jsonb_build_object(k_new, obj -> k_old) else obj end
$$;
-- tổng số người (tuần-người) trong một mảng tuần
create or replace function public.artius_weeks_sum(w jsonb)
returns numeric language sql immutable as $$
  select coalesce(sum((v #>> '{}')::numeric), 0)
    from jsonb_array_elements(case when jsonb_typeof(w) = 'array' then w else '[]'::jsonb end) v
   where jsonb_typeof(v) = 'number'
$$;
revoke all on function public.artius_jsonb_rename_key(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.artius_weeks_sum(jsonb)                      from public, anon, authenticated;

-- 1. Đếm dữ liệu kế hoạch đang dùng (p_kind = 'role' | 'project')
create or replace function public.artius_plan_refs(p_kind text, p_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n_plan int; pw numeric; n_snap int; n_rev int := 0; yrs int[];
begin
  if auth.uid() is null or not public.artius_is_member() or not public.artius_view_all() then
    raise exception 'Chỉ Admin hoặc BOD xem được.' using errcode = '42501';
  end if;
  if p_kind = 'role' then
    select count(*), coalesce(sum(public.artius_weeks_sum(weeks)), 0), array_agg(distinct year order by year)
      into n_plan, pw, yrs from public.artius_plan where role_id = p_id and public.artius_weeks_sum(weeks) <> 0;
    select count(*) into n_snap from public.artius_plan_snapshot s
     where exists (select 1 from jsonb_each(case when jsonb_typeof(s.data) = 'object' then s.data else '{}'::jsonb end) p
                    where jsonb_typeof(p.value) = 'object' and p.value ? p_id);
    if to_regclass('public.artius_plan_rev') is not null then
      execute 'select count(*) from public.artius_plan_rev where before ? $1 or after ? $1' into n_rev using p_id;
    end if;
  elsif p_kind = 'project' then
    select count(*), coalesce(sum(public.artius_weeks_sum(weeks)), 0), array_agg(distinct year order by year)
      into n_plan, pw, yrs from public.artius_plan where project_id = p_id and public.artius_weeks_sum(weeks) <> 0;
    select count(*) into n_snap from public.artius_plan_snapshot s where jsonb_typeof(s.data) = 'object' and s.data ? p_id;
    if to_regclass('public.artius_plan_rev') is not null then
      execute 'select count(*) from public.artius_plan_rev where project_id = $1' into n_rev using p_id;
    end if;
  else
    raise exception 'Loại không hợp lệ.' using errcode = '22023';
  end if;
  return jsonb_build_object('plan', n_plan, 'weeks', pw, 'years', coalesce(to_jsonb(yrs), '[]'::jsonb), 'snap', n_snap, 'rev', n_rev);
end $$;

-- 2. Đổi mã vai trò trong dữ liệu kế hoạch
create or replace function public.artius_plan_recode_role(p_old text, p_new text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n_plan int; n_snap int; n_rev int := 0;
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được đổi mã vai trò.' using errcode = '42501';
  end if;
  if coalesce(p_old, '') = '' or coalesce(p_new, '') = '' or p_old = p_new then
    raise exception 'Mã vai trò không hợp lệ.' using errcode = '22023';
  end if;
  lock table public.artius_plan in exclusive mode;
  lock table public.artius_plan_snapshot in exclusive mode;
  -- mã mới đã có dữ liệu kế hoạch (vd mã của vai trò đã xoá) → không gộp ngầm, báo để người dùng chọn mã khác
  if exists (select 1 from public.artius_plan where role_id = p_new)
     or exists (select 1 from public.artius_plan_snapshot s, jsonb_each(case when jsonb_typeof(s.data) = 'object' then s.data else '{}'::jsonb end) p
                 where jsonb_typeof(p.value) = 'object' and p.value ? p_new) then
    raise exception 'Mã % đã có dữ liệu kế hoạch cũ — chọn mã khác.', p_new using errcode = '23505';
  end if;

  update public.artius_plan set role_id = p_new where role_id = p_old;
  get diagnostics n_plan = row_count;

  update public.artius_plan_snapshot s
     set data = (select jsonb_object_agg(p.key, public.artius_jsonb_rename_key(p.value, p_old, p_new)) from jsonb_each(s.data) p)
   where jsonb_typeof(s.data) = 'object'
     and exists (select 1 from jsonb_each(s.data) p where jsonb_typeof(p.value) = 'object' and p.value ? p_old);
  get diagnostics n_snap = row_count;

  if to_regclass('public.artius_plan_rev') is not null then
    execute 'update public.artius_plan_rev
                set before = public.artius_jsonb_rename_key(before, $1, $2),
                    after  = public.artius_jsonb_rename_key(after,  $1, $2)
              where before ? $1 or after ? $1' using p_old, p_new;
    get diagnostics n_rev = row_count;
  end if;
  return jsonb_build_object('plan', n_plan, 'snap', n_snap, 'rev', n_rev);
end $$;

-- 3. Dọn phần kế hoạch còn sót của một dự án sắp xoá
create or replace function public.artius_plan_purge_project(p_pid text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n_plan int; n_snap int; n_rev int := 0;
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được xoá dự án.' using errcode = '42501';
  end if;
  if coalesce(p_pid, '') = '' then raise exception 'Mã dự án không hợp lệ.' using errcode = '22023'; end if;
  lock table public.artius_plan in exclusive mode;
  lock table public.artius_plan_snapshot in exclusive mode;
  if exists (select 1 from public.artius_plan where project_id = p_pid and public.artius_weeks_sum(weeks) <> 0) then
    raise exception 'Dự án còn số người trong kế hoạch — gỡ ở Kế hoạch › Nhập liệu trước khi xoá.' using errcode = '23503';
  end if;
  delete from public.artius_plan where project_id = p_pid;
  get diagnostics n_plan = row_count;
  update public.artius_plan_snapshot set data = data - p_pid where jsonb_typeof(data) = 'object' and data ? p_pid;
  get diagnostics n_snap = row_count;
  if to_regclass('public.artius_plan_rev') is not null then
    execute 'delete from public.artius_plan_rev where project_id = $1' using p_pid;
    get diagnostics n_rev = row_count;
  end if;
  return jsonb_build_object('plan', n_plan, 'snap', n_snap, 'rev', n_rev);
end $$;

revoke all on function public.artius_plan_refs(text, text)          from public, anon;
revoke all on function public.artius_plan_recode_role(text, text)   from public, anon;
revoke all on function public.artius_plan_purge_project(text)       from public, anon;
grant execute on function public.artius_plan_refs(text, text)          to authenticated, service_role;
grant execute on function public.artius_plan_recode_role(text, text)   to authenticated, service_role;
grant execute on function public.artius_plan_purge_project(text)       to authenticated, service_role;

do $$ begin raise notice 'ĐÃ XONG: 3 hàm v13.81 (artius_plan_refs, artius_plan_recode_role, artius_plan_purge_project). Không đổi dữ liệu.'; end $$;
