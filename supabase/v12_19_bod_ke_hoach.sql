-- ============================================================
-- ARTIUS TIME v12.19 — BOD được sửa mục Kế hoạch như Admin
-- Chạy MỘT LẦN trong Supabase → SQL Editor → New query → dán toàn bộ file này → Run.
-- Chạy lại nhiều lần vẫn an toàn. Không đổi dữ liệu có sẵn.
-- (Cần đã chạy supabase/v12_ke_hoach.sql bản đầy đủ trước.)
--
--   1. Lưới kế hoạch và Chốt bản: Admin HOẶC BOD ghi được (artius_view_all() = Admin hoặc BOD).
--   2. Hàm mới artius_planning_set: Admin hoặc BOD ghi được RIÊNG khoá "planning" của thiết lập chung
--      (ẩn dự án, gộp vai trò, khối tổng, hệ số sẵn sàng). BOD vẫn không đổi được phần thiết lập nào khác.
--   Trưởng phòng và nhân viên: vẫn bị từ chối.
-- ============================================================

-- 1a/1b. artius_plan_set() và artius_plan_snapshot_add() — KHÔNG định nghĩa ở đây nữa (v13.78, K09).
--   Bản đang chạy nằm ở supabase/v13_78_lich_su_ke_hoach.sql (thêm ghi lịch sử; quyền và cách ghi giữ nguyên).
--   Dựng database mới: chạy file này RỒI chạy v13_78 — hai hàm trên chỉ có sau v13_78.

-- 2. Thiết lập riêng của mục Kế hoạch (khoá "planning" trong artius_config 'main')
create or replace function public.artius_planning_set(p_planning jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb;
begin
  if auth.uid() is null or not public.artius_is_member() then
    raise exception 'Chưa đăng nhập hoặc tài khoản đã bị khoá.' using errcode = '42501';
  end if;
  if not public.artius_view_all() then
    raise exception 'Chỉ Admin hoặc BOD được đổi thiết lập Kế hoạch.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_planning, '{}'::jsonb)) <> 'object' then
    raise exception 'Thiết lập Kế hoạch không hợp lệ.' using errcode = '22023';
  end if;
  select t.value::jsonb into c from public.artius_config t where t.id = 'main' for update;
  if c is null then raise exception 'Chưa có thiết lập.' using errcode = '22023'; end if;
  update public.artius_config t
     set value = jsonb_set(c, '{planning}', coalesce(p_planning, '{}'::jsonb))::text, rev = t.rev + 1, updated_at = now()
   where t.id = 'main';
  return coalesce(p_planning, '{}'::jsonb);
end $$;

revoke all on function public.artius_planning_set(jsonb)                 from public, anon;
grant execute on function public.artius_planning_set(jsonb)                 to authenticated, service_role;
