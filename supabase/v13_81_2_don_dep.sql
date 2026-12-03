-- ============================================================
-- ARTIUS TIME v13.81 — BƯỚC 2: DỌN dữ liệu cũ / mồ côi
-- CHỈ CHẠY SAU KHI đã chạy bước 1 (v13_81_1_kiem_tra.sql) và đồng ý với danh sách.
-- Nên làm lúc không ai đang sửa Thiết lập / Kế hoạch. Chạy xong: mọi người TẢI LẠI app (F5).
-- Supabase → SQL Editor → New query → dán toàn bộ file này → Run.
--
-- TỰ SAO LƯU TRƯỚC: lần chạy đầu chép nguyên 5 bảng (thiết lập, bảng công, kế hoạch, bản chốt, lịch sử kế hoạch)
--   vào schema riêng artius_backup (bảng v13_81_*). App và trình duyệt không đọc được schema này.
--   Chạy lại thì GIỮ bản sao lưu đầu tiên, không chép đè.
-- XOÁ:
--   A. Dự án đã xoá khỏi thiết lập: dòng lưới kế hoạch, phần trong bản chốt, dòng lịch sử kế hoạch;
--      mã của nó trong nhân sự được giao, hỗ trợ dự án, danh sách ẩn ở Kế hoạch.
--   C. project.budget (số tổng kiểu cũ), otLegacy, otRates, dấu tuần RỖNG (weeks: {}) trong bảng công.
-- KHÔNG XOÁ: giờ công; vai trò không còn (mục B của bước 1 — chỉ báo); dấu tuần CÓ dữ liệu.
-- KIỂM SAU KHI DỌN: tổng giờ công, số bảng công, số nhân sự / dự án / vai trò, tuần-người kế hoạch của dự án còn tồn tại
--   phải y như trước — lệch một con số là báo lỗi và TỰ HUỶ TOÀN BỘ (kể cả bản sao lưu của lần chạy đó).
-- ============================================================
do $$
declare
  c jsonb; c2 jsonb; pids text[]; n_ts int; tsx int;
  b_hours numeric; b_ts int; b_emp int; b_proj int; b_role int; b_plan numeric; b_snap numeric;
  a_hours numeric; a_ts int; a_emp int; a_proj int; a_role int; a_plan numeric; a_snap numeric;
  d_plan int; d_snap int; d_rev int := 0; d_emp int; d_sup int; d_hid int; d_bud int; d_ot int;
  has_rev boolean := to_regclass('public.artius_plan_rev') is not null;
begin
  select value::jsonb into c from public.artius_config where id = 'main' for update;
  if c is null then raise exception 'DỪNG: không thấy thiết lập (artius_config main).'; end if;
  select coalesce(array_agg(p ->> 'id'), '{}') into pids from jsonb_array_elements(coalesce(c -> 'projects', '[]'::jsonb)) p;
  if coalesce(array_length(pids, 1), 0) = 0 then raise exception 'DỪNG: thiết lập không có dự án nào — không dọn để tránh xoá nhầm.'; end if;

  -- 0. sao lưu (chỉ lần đầu)
  create schema if not exists artius_backup;
  revoke all on schema artius_backup from public;
  if to_regclass('artius_backup.v13_81_config') is null then
    create table artius_backup.v13_81_config   as select *, now() as backup_at from public.artius_config;
    create table artius_backup.v13_81_ts       as select *, now() as backup_at from public.artius_ts;
    create table artius_backup.v13_81_plan     as select *, now() as backup_at from public.artius_plan;
    create table artius_backup.v13_81_snapshot as select *, now() as backup_at from public.artius_plan_snapshot;
    if has_rev then execute 'create table artius_backup.v13_81_plan_rev as select *, now() as backup_at from public.artius_plan_rev'; end if;
    raise notice 'Đã sao lưu vào schema artius_backup (bảng v13_81_*).';
  else
    raise notice 'Đã có bản sao lưu v13_81 từ lần chạy trước — giữ nguyên.';
  end if;

  -- 1. số liệu TRƯỚC
  select coalesce(sum(gio), 0) into b_hours from public.artius_hours;
  select count(*) into b_ts from public.artius_ts;
  b_emp := jsonb_array_length(coalesce(c -> 'employees', '[]'::jsonb));
  b_proj := jsonb_array_length(coalesce(c -> 'projects', '[]'::jsonb));
  b_role := jsonb_array_length(coalesce(c -> 'roles', '[]'::jsonb));
  select coalesce(sum(public.artius_weeks_sum(weeks)), 0) into b_plan from public.artius_plan where project_id = any(pids);
  select coalesce(sum(public.artius_weeks_sum(r.value)), 0) into b_snap
    from public.artius_plan_snapshot s, jsonb_each(case when jsonb_typeof(s.data) = 'object' then s.data else '{}'::jsonb end) p,
         jsonb_each(case when jsonb_typeof(p.value) = 'object' then p.value else '{}'::jsonb end) r
   where p.key = any(pids);

  -- 2A. dữ liệu kế hoạch của dự án đã xoá
  delete from public.artius_plan where not (project_id = any(pids));
  get diagnostics d_plan = row_count;
  update public.artius_plan_snapshot s
     set data = data - array(select k from jsonb_object_keys(s.data) k where not (k = any(pids)))
   where jsonb_typeof(s.data) = 'object' and exists (select 1 from jsonb_object_keys(s.data) k where not (k = any(pids)));
  get diagnostics d_snap = row_count;
  if has_rev then
    execute 'delete from public.artius_plan_rev where not (project_id = any($1))' using pids;
    get diagnostics d_rev = row_count;
  end if;

  -- 2A + 2C. thiết lập
  c2 := c;
  select count(*) into d_emp from jsonb_array_elements(coalesce(c -> 'employees', '[]'::jsonb)) e,
    jsonb_array_elements_text(case when jsonb_typeof(e -> 'projects') = 'array' then e -> 'projects' else '[]'::jsonb end) pj where not (pj = any(pids));
  c2 := jsonb_set(c2, '{employees}', (
    select coalesce(jsonb_agg(case when jsonb_typeof(e -> 'projects') = 'array'
             then jsonb_set(e, '{projects}', (select coalesce(jsonb_agg(pj), '[]'::jsonb) from jsonb_array_elements(e -> 'projects') pj where (pj #>> '{}') = any(pids)))
             else e end order by i), '[]'::jsonb)
      from jsonb_array_elements(coalesce(c -> 'employees', '[]'::jsonb)) with ordinality x(e, i)));
  if jsonb_typeof(c -> 'support') = 'array' then
    select count(*) into d_sup from jsonb_array_elements(c -> 'support') s where not ((s ->> 'pid') = any(pids));
    c2 := jsonb_set(c2, '{support}', (select coalesce(jsonb_agg(s order by i), '[]'::jsonb)
            from jsonb_array_elements(c -> 'support') with ordinality x(s, i) where (s ->> 'pid') = any(pids)));
  else d_sup := 0; end if;
  if jsonb_typeof(c #> '{planning,hidden}') = 'array' then
    select count(*) into d_hid from jsonb_array_elements_text(c #> '{planning,hidden}') h where not (h = any(pids));
    c2 := jsonb_set(c2, '{planning,hidden}', (select coalesce(jsonb_agg(h), '[]'::jsonb) from jsonb_array_elements_text(c #> '{planning,hidden}') h where h = any(pids)));
  else d_hid := 0; end if;
  select count(*) into d_bud from jsonb_array_elements(coalesce(c -> 'projects', '[]'::jsonb)) p where p ? 'budget';
  c2 := jsonb_set(c2, '{projects}', (select coalesce(jsonb_agg(p - 'budget' order by i), '[]'::jsonb)
          from jsonb_array_elements(coalesce(c -> 'projects', '[]'::jsonb)) with ordinality x(p, i)));
  d_ot := (case when c2 ? 'otLegacy' then 1 else 0 end) + (case when c2 ? 'otRates' then 1 else 0 end);
  c2 := c2 - 'otLegacy' - 'otRates';
  if c2 <> c then
    update public.artius_config set value = c2::text, rev = rev + 1, updated_at = now() where id = 'main';
  end if;

  -- 2C. dấu tuần rỗng trong bảng công (dấu tuần có dữ liệu giữ nguyên)
  update public.artius_ts set value = (value::jsonb - 'weeks')::text
   where value::jsonb -> 'weeks' = '{}'::jsonb;
  get diagnostics tsx = row_count;

  -- 3. số liệu SAU — phải khớp
  select value::jsonb into c from public.artius_config where id = 'main';
  select coalesce(sum(gio), 0) into a_hours from public.artius_hours;
  select count(*) into a_ts from public.artius_ts;
  a_emp := jsonb_array_length(coalesce(c -> 'employees', '[]'::jsonb));
  a_proj := jsonb_array_length(coalesce(c -> 'projects', '[]'::jsonb));
  a_role := jsonb_array_length(coalesce(c -> 'roles', '[]'::jsonb));
  select coalesce(sum(public.artius_weeks_sum(weeks)), 0) into a_plan from public.artius_plan;
  select coalesce(sum(public.artius_weeks_sum(r.value)), 0) into a_snap
    from public.artius_plan_snapshot s, jsonb_each(case when jsonb_typeof(s.data) = 'object' then s.data else '{}'::jsonb end) p,
         jsonb_each(case when jsonb_typeof(p.value) = 'object' then p.value else '{}'::jsonb end) r;
  if a_hours <> b_hours or a_ts <> b_ts or a_emp <> b_emp or a_proj <> b_proj or a_role <> b_role or a_plan <> b_plan or a_snap <> b_snap then
    raise exception 'LỖI — số liệu lệch, đã HUỶ toàn bộ: giờ % → %, bảng công % → %, nhân sự % → %, dự án % → %, vai trò % → %, kế hoạch % → %, bản chốt % → %',
      b_hours, a_hours, b_ts, a_ts, b_emp, a_emp, b_proj, a_proj, b_role, a_role, b_plan, a_plan, b_snap, a_snap;
  end if;

  raise notice 'ĐÃ DỌN: kế hoạch % dòng · bản chốt % bản · lịch sử % dòng · giao dự án % mã · hỗ trợ % đợt · ẩn % mã · project.budget % dự án · otLegacy/otRates % khoá · dấu tuần rỗng % bảng công.',
    d_plan, d_snap, d_rev, d_emp, d_sup, d_hid, d_bud, d_ot, tsx;
  raise notice 'ĐÃ KIỂM: giờ công % h, % bảng công, % nhân sự, % dự án, % vai trò, kế hoạch % tuần-người, bản chốt % tuần-người — y như trước.',
    a_hours, a_ts, a_emp, a_proj, a_role, a_plan, a_snap;
end $$;
