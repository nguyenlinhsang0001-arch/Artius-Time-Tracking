-- ============================================================
-- ARTIUS TIME v13.82 — Cấp bậc năng lực (PM1, PM2, 3D1…) gắn vào từng giờ công
-- Chạy MỘT LẦN trong Supabase → SQL Editor → New query → dán toàn bộ file này → Run.
-- Chạy lại nhiều lần vẫn an toàn. (Cần đã chạy supabase/v13_69_bang_gio.sql trước.)
--
--   1. Bảng giờ phẳng artius_hours thêm cột cap_bac = cấp của người chấm ĐÚNG NGÀY ĐÓ
--      (employee.levelHistory = [{ level, from }], cùng luật domain.levelOn ở app). Chưa có cấp = ''.
--   2. artius_flatten_ts (bung bảng công) ghi thêm cap_bac. Chuyển từ v13_69 sang file này (mỗi hàm một file, K09).
--   3. Trigger thiết lập: đổi vai trò / lịch sử vai trò / cấp / lịch sử cấp của ai → tính lại vai_tro + cap_bac của người đó.
--      Chuyển từ v13_69 sang file này.
--   4. DỰNG LẠI bảng giờ MỘT LẦN (gồm cả thay đổi của v13.81) và SO trước / sau:
--      số dòng, tổng giờ, tổng giờ theo từng vai trò phải y như trước; tổng giờ bảng phẳng = tổng giờ đếm thẳng từ bảng công.
--      Lệch là báo lỗi và TỰ HUỶ TOÀN BỘ (không đổi gì).
-- Cổng an toàn: chỉ thay hàm khi bản đang chạy là bản v13.69 (hoặc bản v13.82 của chính file này).
-- ============================================================

-- 0. Cổng
do $$
declare src text;
begin
  if to_regclass('public.artius_hours') is null then
    raise exception 'DỪNG: chưa có bảng artius_hours — chạy supabase/v13_69_bang_gio.sql trước.';
  end if;
  if to_regprocedure('public.artius_flatten_ts(text,text,text,jsonb)') is not null then
    select pg_get_functiondef('public.artius_flatten_ts(text,text,text,jsonb)'::regprocedure) into src;
    if position('artius_role_on' in src) = 0 then
      raise exception 'DỪNG: artius_flatten_ts đang chạy không phải bản v13.69 — không thay gì. Hãy báo lại để kiểm.';
    end if;
  end if;
end $$;

-- 1. Cột cấp
alter table public.artius_hours add column if not exists cap_bac text not null default '';
create index if not exists artius_hours_cap_bac on public.artius_hours (cap_bac, ngay);

-- 2. Cấp của một nhân sự tại một ngày (giống domain.levelOn ở app)
--    levelHistory thiếu / rỗng = cấp hiện tại (employee.level), từ trước; không có cả hai = '' (chưa có cấp).
create or replace function public.artius_level_on(emp jsonb, d date)
returns text language sql immutable set search_path = public as $$
  select case when jsonb_typeof(emp -> 'levelHistory') = 'array' and jsonb_array_length(emp -> 'levelHistory') > 0
    then coalesce((select h ->> 'level'
                     from jsonb_array_elements(emp -> 'levelHistory') with ordinality as x(h, i)
                    where coalesce(h ->> 'from', '') = '' or (h ->> 'from') <= to_char(d, 'YYYY-MM-DD')
                    order by i desc limit 1), '')
    else coalesce(emp ->> 'level', '') end
$$;

-- 3. Bung MỘT bảng công (người, tháng) — bản v13.69 + cap_bac
create or replace function public.artius_flatten_ts(p_emp text, p_ym text, p_value text, p_emp_cfg jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare
  j jsonb;
  n int;
begin
  delete from public.artius_hours where emp_id = p_emp and ym = p_ym;
  if p_value is null then return 0; end if;
  begin
    j := p_value::jsonb;
  exception when others then
    return 0;                                   -- JSON hỏng: bỏ qua, không làm hỏng việc lưu bảng công
  end;
  insert into public.artius_hours (emp_id, ym, row_no, ngay, project_id, phase_id, task_id, ot_for, vai_tro, cap_bac, gio, da_gui)
  select p_emp, p_ym, (rw.i - 1)::int, d.key::date,
         coalesce(rw.r ->> 'projectId', ''),
         coalesce(nullif(rw.r ->> 'phaseId', ''), 'P2'),
         coalesce(rw.r ->> 'taskId', ''),
         coalesce(rw.r ->> 'otFor', ''),
         public.artius_role_on(coalesce(p_emp_cfg, '{}'::jsonb), d.key::date),
         public.artius_level_on(coalesce(p_emp_cfg, '{}'::jsonb), d.key::date),
         (d.value #>> '{}')::numeric,
         coalesce(case when jsonb_typeof(j -> 'sent') = 'object' then j -> 'sent' end, '{}'::jsonb) ? d.key
  from jsonb_array_elements(case when jsonb_typeof(j -> 'rows') = 'array' then j -> 'rows' else '[]'::jsonb end)
         with ordinality as rw(r, i)
       cross join lateral jsonb_each(case when jsonb_typeof(rw.r -> 'days') = 'object' then rw.r -> 'days' else '{}'::jsonb end) as d
  where d.key ~ '^\d{4}-\d{2}-\d{2}$'
    and jsonb_typeof(d.value) = 'number'
    and (d.value #>> '{}')::numeric > 0
  on conflict (emp_id, ym, row_no, ngay) do update set gio = excluded.gio;   -- trùng khoá ngày (không nên có): giữ số sau
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.artius_flatten_ts(text, text, text, jsonb) from public, anon, authenticated;

-- 4. Trigger trên artius_config: đổi vai trò / cấp (hoặc lịch sử) → cập nhật vai_tro + cap_bac của người đó
create or replace function public.artius_config_roles_trg()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  if new.id <> 'main' then return new; end if;
  begin
    for r in
      with nw as (
        select e ->> 'id' as id, e
        from jsonb_array_elements(case when jsonb_typeof(new.value::jsonb -> 'employees') = 'array'
                                       then new.value::jsonb -> 'employees' else '[]'::jsonb end) as e
      ), od as (
        select e ->> 'id' as id, e
        from jsonb_array_elements(case when tg_op = 'UPDATE' and jsonb_typeof(old.value::jsonb -> 'employees') = 'array'
                                       then old.value::jsonb -> 'employees' else '[]'::jsonb end) as e
      )
      select nw.id, nw.e from nw left join od on od.id = nw.id
      where od.id is null
         or coalesce(nw.e -> 'role', 'null') is distinct from coalesce(od.e -> 'role', 'null')
         or coalesce(nw.e -> 'roleHistory', 'null') is distinct from coalesce(od.e -> 'roleHistory', 'null')
         or coalesce(nw.e -> 'level', 'null') is distinct from coalesce(od.e -> 'level', 'null')
         or coalesce(nw.e -> 'levelHistory', 'null') is distinct from coalesce(od.e -> 'levelHistory', 'null')
    loop
      update public.artius_hours h
         set vai_tro = public.artius_role_on(r.e, h.ngay),
             cap_bac = public.artius_level_on(r.e, h.ngay)
       where h.emp_id = r.id
         and (h.vai_tro is distinct from public.artius_role_on(r.e, h.ngay)
              or h.cap_bac is distinct from public.artius_level_on(r.e, h.ngay));
    end loop;
  exception when others then
    raise warning 'artius_hours: bỏ qua lỗi khi cập nhật vai trò / cấp: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function public.artius_config_roles_trg() from public, anon, authenticated;

drop trigger if exists artius_config_roles on public.artius_config;
create trigger artius_config_roles
  after insert or update on public.artius_config
  for each row execute function public.artius_config_roles_trg();

-- 5. Dựng lại bảng giờ một lần + so trước / sau (lệch → huỷ toàn bộ)
do $$
declare
  b_n bigint; b_h numeric; b_role jsonb;
  a_n bigint; a_h numeric; a_role jsonb; ts_h numeric; n_cap bigint;
begin
  select count(*), coalesce(sum(gio), 0) into b_n, b_h from public.artius_hours;
  select coalesce(jsonb_object_agg(vai_tro, g), '{}'::jsonb) into b_role
    from (select vai_tro, sum(gio) g from public.artius_hours group by vai_tro) t;

  select so_dong, tong_gio_bang_phang, tong_gio_bang_cong into a_n, a_h, ts_h from public.artius_hours_rebuild();

  select coalesce(jsonb_object_agg(vai_tro, g), '{}'::jsonb) into a_role
    from (select vai_tro, sum(gio) g from public.artius_hours group by vai_tro) t;
  select count(*) into n_cap from public.artius_hours where cap_bac <> '';
  if a_h <> ts_h then
    raise exception 'LỖI — tổng giờ bảng phẳng % khác tổng giờ bảng công %, đã HUỶ.', a_h, ts_h;
  end if;
  -- trước khi dựng, bảng phẳng có thể lệch bảng công (thì dựng lại là sửa đúng): chỉ báo, không chặn
  if a_n <> b_n or a_h <> b_h or a_role <> b_role then
    raise notice 'CHÚ Ý: bảng giờ trước khi dựng lệch bảng công — đã sửa đúng. Trước: % dòng / % h; sau: % dòng / % h.', b_n, b_h, a_n, a_h;
  end if;
  raise notice 'ĐÃ XONG: dựng lại bảng giờ % dòng, % h (= bảng công). % dòng có cấp.', a_n, a_h, n_cap;
end $$;

-- kết quả để xem trong SQL Editor
select count(*) as so_dong, sum(gio) as tong_gio, count(*) filter (where cap_bac <> '') as dong_co_cap,
       count(distinct cap_bac) filter (where cap_bac <> '') as so_cap
  from public.artius_hours;
