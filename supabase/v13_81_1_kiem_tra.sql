-- ============================================================
-- ARTIUS TIME v13.81 — BƯỚC 1: KIỂM TRA dữ liệu cũ / mồ côi (CHỈ ĐỌC, không đổi gì)
-- Supabase → SQL Editor → New query → dán toàn bộ file này → Run → chụp bảng kết quả gửi lại.
-- (Cần đã chạy supabase/v13_78_lich_su_ke_hoach.sql trước.)
--
-- Cột: nhom (loại rác) · ma (mã dự án / vai trò / khoá) · cho (nằm ở đâu) · so_luong · ghi_chu
--   A. Dự án ĐÃ XOÁ khỏi thiết lập nhưng còn sót ở: lưới kế hoạch, bản chốt, lịch sử, nhân sự, hỗ trợ, ẩn ở Kế hoạch
--   B. Vai trò KHÔNG CÒN trong thiết lập nhưng còn ở: lưới kế hoạch, bản chốt, lịch sử, gộp vai trò, khối tổng, nhân sự
--      (CHỈ BÁO — bước 2 không tự xoá: có thể là mã cũ đổi tên mà chưa đổi theo, số liệu vẫn có nghĩa)
--   C. Thiết lập kiểu cũ không còn dùng: project.budget, otLegacy, otRates, dấu tuần (weeks) trong bảng công
-- ============================================================
with cfg as (select value::jsonb as c from public.artius_config where id = 'main'),
P as (select p ->> 'id' as id from cfg, jsonb_array_elements(coalesce(c -> 'projects', '[]'::jsonb)) p),
R as (select r ->> 'id' as id from cfg, jsonb_array_elements(coalesce(c -> 'roles', '[]'::jsonb)) r),
nz as (select *, (select coalesce(sum((v #>> '{}')::numeric), 0) from jsonb_array_elements(case when jsonb_typeof(weeks) = 'array' then weeks else '[]'::jsonb end) v
                   where jsonb_typeof(v) = 'number') as pw from public.artius_plan),
snap_p as (select s.id, k.key as pid, k.value as roles from public.artius_plan_snapshot s,
             jsonb_each(case when jsonb_typeof(s.data) = 'object' then s.data else '{}'::jsonb end) k),
emp as (select e from cfg, jsonb_array_elements(coalesce(c -> 'employees', '[]'::jsonb)) e),
out as (
  -- A. dự án đã xoá
  select 'A. Dự án đã xoá' nhom, project_id ma, 'Lưới kế hoạch' cho, count(*)::numeric so_luong,
         'tuần-người: ' || sum(pw)::text ghi_chu
    from nz where project_id not in (select id from P) group by project_id
  union all
  select 'A. Dự án đã xoá', pid, 'Bản chốt', count(distinct id), null from snap_p where pid not in (select id from P) group by pid
  union all
  select 'A. Dự án đã xoá', x.pid, 'Lịch sử kế hoạch', x.n, null
    from (select project_id pid, count(*)::numeric n from public.artius_plan_rev group by project_id) x
   where to_regclass('public.artius_plan_rev') is not null and x.pid not in (select id from P)
  union all
  select 'A. Dự án đã xoá', pj, 'Nhân sự được giao (employees.projects)', count(*), null
    from emp, jsonb_array_elements_text(case when jsonb_typeof(e -> 'projects') = 'array' then e -> 'projects' else '[]'::jsonb end) pj
   where pj not in (select id from P) group by pj
  union all
  select 'A. Dự án đã xoá', s ->> 'pid', 'Hỗ trợ dự án (support)', count(*), null
    from cfg, jsonb_array_elements(case when jsonb_typeof(c -> 'support') = 'array' then c -> 'support' else '[]'::jsonb end) s
   where (s ->> 'pid') not in (select id from P) group by s ->> 'pid'
  union all
  select 'A. Dự án đã xoá', h, 'Ẩn ở Kế hoạch (planning.hidden)', 1, null
    from cfg, jsonb_array_elements_text(case when jsonb_typeof(c #> '{planning,hidden}') = 'array' then c #> '{planning,hidden}' else '[]'::jsonb end) h
   where h not in (select id from P)
  union all
  select 'A. Dự án đã xoá', project_id, 'Giờ công (artius_hours)', sum(gio), 'CHỈ BÁO — giờ công không bị xoá'
    from public.artius_hours where project_id not in ('', '__none__') and project_id not in (select id from P) group by project_id
  union all
  -- B. vai trò không còn
  select 'B. Vai trò không còn', role_id, 'Lưới kế hoạch', count(*), 'tuần-người: ' || sum(pw)::text
    from nz where pw <> 0 and role_id not in (select id from R) group by role_id
  union all
  select 'B. Vai trò không còn', r.key, 'Bản chốt', count(distinct sp.id), null
    from snap_p sp, jsonb_each(case when jsonb_typeof(sp.roles) = 'object' then sp.roles else '{}'::jsonb end) r
   where r.key not in (select id from R) group by r.key
  union all
  select 'B. Vai trò không còn', k, 'Lịch sử kế hoạch', count(*), null
    from public.artius_plan_rev v, lateral (select jsonb_object_keys(v.before) union select jsonb_object_keys(v.after)) t(k)
   where to_regclass('public.artius_plan_rev') is not null and k not in (select id from R) group by k
  union all
  select 'B. Vai trò không còn', m.key || ' → ' || (m.value #>> '{}'), 'Gộp vai trò (planning.merge)', 1, null
    from cfg, jsonb_each(case when jsonb_typeof(c #> '{planning,merge}') = 'object' then c #> '{planning,merge}' else '{}'::jsonb end) m
   where m.key not in (select id from R) or (m.value #>> '{}') not in (select id from R)
  union all
  select 'B. Vai trò không còn', x, 'Khối tổng Kế hoạch (planning.totals)', 1, null
    from cfg, lateral (select jsonb_array_elements_text(case when jsonb_typeof(c #> array['planning','totals',f]) = 'array' then c #> array['planning','totals',f] else '[]'::jsonb end)
                         from unnest(array['hidden','added','order']) f) t(x)
   where x not in (select id from R)
  union all
  select 'B. Vai trò không còn', e ->> 'role', 'Nhân sự (vai trò hiện tại)', count(*), null
    from emp where coalesce(e ->> 'role', '') <> '' and (e ->> 'role') not in (select id from R) group by e ->> 'role'
  union all
  select 'B. Vai trò không còn', vai_tro, 'Giờ công (artius_hours)', sum(gio), 'CHỈ BÁO — giờ công không bị xoá'
    from public.artius_hours where coalesce(vai_tro, '') <> '' and vai_tro not in (select id from R) group by vai_tro
  union all
  -- C. thiết lập kiểu cũ
  select 'C. Thiết lập cũ', 'project.budget', 'Dự án còn số tổng kiểu cũ', count(*), null
    from cfg, jsonb_array_elements(coalesce(c -> 'projects', '[]'::jsonb)) p where p ? 'budget' having count(*) > 0
  union all
  select 'C. Thiết lập cũ', k, 'Thiết lập chung', 1, null from cfg, unnest(array['otLegacy', 'otRates']) k where c ? k
  union all
  select 'C. Thiết lập cũ', 'weeks', case when t.v -> 'weeks' = '{}'::jsonb then 'Bảng công: dấu tuần RỖNG' else 'Bảng công: dấu tuần CÓ dữ liệu' end, count(*),
         case when t.v -> 'weeks' = '{}'::jsonb then null else 'CHỈ BÁO — bước 2 không xoá dấu tuần có dữ liệu' end
    from (select value::jsonb v from public.artius_ts) t where t.v ? 'weeks' group by 3, 5
)
select * from out
union all
select 'Z. Tổng', '', 'Số dòng tìm thấy ở trên', (select count(*) from out), case when (select count(*) from out) = 0 then 'Sạch — không cần chạy bước 2' end
order by 1, 2, 3;
