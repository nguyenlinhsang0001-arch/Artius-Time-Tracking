-- ARTIUS TIME v13.84 — LỊCH SỬ ĐỔI HẠN GIAI ĐOẠN
--
-- Hạn từng giai đoạn (project.deadlines = { P1: 'YYYY-MM-DD', … }) và Quản lý dự án (project.pm = mã nhân sự)
-- nằm trong thiết lập như giờ dự kiến — KHÔNG cần SQL để dùng. File này chỉ thêm BẢNG GHI LỊCH SỬ mỗi lần đặt / đổi / bỏ hạn:
--   ai đổi, lúc nào, từ ngày nào sang ngày nào, lý do.
-- Chưa chạy file này thì app vẫn lưu được hạn, chỉ không ghi lịch sử (app báo rõ).
--
-- Chạy MỘT lần trên Supabase → SQL Editor. Chạy lại nhiều lần không sao. Không đụng bảng công / thiết lập / kế hoạch.

-- ---------- 1. Bảng ----------
create table if not exists public.artius_deadline_rev (
  id              bigserial primary key,
  project_id      text        not null,
  phase_id        text        not null,
  old_date        date,                                  -- null = trước đó chưa có hạn
  new_date        date,                                  -- null = bỏ hạn
  reason          text,
  changed_at      timestamptz not null default now(),
  changed_by      uuid,
  changed_by_name text
);
create index if not exists artius_deadline_rev_proj on public.artius_deadline_rev (project_id, phase_id, changed_at);

-- ---------- 2. Phân quyền: Admin / BOD / Trưởng phòng ĐỌC; ghi chỉ qua hàm bên dưới (Admin) ----------
alter table public.artius_deadline_rev enable row level security;
revoke all on public.artius_deadline_rev from anon, authenticated;
grant select on public.artius_deadline_rev to authenticated;
grant all on public.artius_deadline_rev to service_role;
drop policy if exists "artius_deadline_rev_read" on public.artius_deadline_rev;
create policy "artius_deadline_rev_read" on public.artius_deadline_rev
  for select to authenticated using ((select public.artius_view_agg()));

-- ---------- 3. Ghi một lần đổi hạn ----------
create or replace function public.artius_deadline_log(p_project text, p_phase text, p_old date, p_new date, p_reason text)
returns bigint language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); uname text; new_id bigint;
begin
  if uid is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được đổi hạn giai đoạn.' using errcode = '42501';
  end if;
  if coalesce(p_project, '') = '' or coalesce(p_phase, '') = '' then
    raise exception 'Thiếu dự án hoặc giai đoạn — dữ liệu không hợp lệ.' using errcode = '22023';
  end if;
  if p_old is not distinct from p_new then return null; end if;
  select username into uname from public.artius_accounts where id = uid;
  insert into public.artius_deadline_rev (project_id, phase_id, old_date, new_date, reason, changed_by, changed_by_name)
  values (p_project, p_phase, p_old, p_new, nullif(btrim(coalesce(p_reason, '')), ''), uid, uname)
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.artius_deadline_log(text, text, date, date, text) from public, anon;
grant execute on function public.artius_deadline_log(text, text, date, date, text) to authenticated, service_role;

-- ---------- KIỂM TRA (tuỳ chọn) ----------
-- select * from public.artius_deadline_rev order by changed_at desc limit 20;
