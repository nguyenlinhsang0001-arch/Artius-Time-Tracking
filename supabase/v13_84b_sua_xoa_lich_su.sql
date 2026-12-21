-- ARTIUS TIME v13.84 (bổ sung) — SỬA / XOÁ một dòng LỊCH SỬ ĐỔI HẠN
--
-- Chỉ Admin. Sửa / xoá dòng lịch sử KHÔNG đổi hạn thật của giai đoạn (hạn thật chỉnh ở ô ngày trong hộp Quản lý dự án).
-- Cần đã chạy supabase/v13_84_han_giai_doan.sql trước. Chạy MỘT lần trên Supabase → SQL Editor; chạy lại nhiều lần không sao.

create or replace function public.artius_deadline_edit(p_id bigint, p_old date, p_new date, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được sửa lịch sử đổi hạn.' using errcode = '42501';
  end if;
  update public.artius_deadline_rev
     set old_date = p_old, new_date = p_new, reason = nullif(btrim(coalesce(p_reason, '')), '')
   where id = p_id;
  if not found then raise exception 'Không tìm thấy dòng lịch sử — dữ liệu không hợp lệ.' using errcode = '22023'; end if;
end $$;
revoke all on function public.artius_deadline_edit(bigint, date, date, text) from public, anon;
grant execute on function public.artius_deadline_edit(bigint, date, date, text) to authenticated, service_role;

create or replace function public.artius_deadline_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.artius_is_admin() then
    raise exception 'Chỉ Admin được xoá lịch sử đổi hạn.' using errcode = '42501';
  end if;
  delete from public.artius_deadline_rev where id = p_id;
  if not found then raise exception 'Không tìm thấy dòng lịch sử — dữ liệu không hợp lệ.' using errcode = '22023'; end if;
end $$;
revoke all on function public.artius_deadline_delete(bigint) from public, anon;
grant execute on function public.artius_deadline_delete(bigint) to authenticated, service_role;

-- KIỂM TRA (tuỳ chọn): select proname from pg_proc where proname in ('artius_deadline_edit','artius_deadline_delete');
