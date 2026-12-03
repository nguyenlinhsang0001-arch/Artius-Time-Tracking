-- ============================================================
-- ARTIUS TIME v13.78 — Ghi lịch sử sửa kế hoạch nguồn lực
-- Chạy MỘT LẦN trong Supabase → SQL Editor → New query → dán toàn bộ file này → Run.
-- Chạy lại nhiều lần vẫn an toàn.
--
--   1. Bảng mới artius_plan_rev: mỗi dòng = một lần sửa kế hoạch của MỘT dự án (ai, lúc nào, trước → sau).
--      Sửa liên tục của cùng một người, cùng một dự án trong 30 phút gộp thành một dòng.
--      Sửa xong trả về đúng như cũ thì dòng đó tự biến mất.
--   2. artius_plan_set (ghi kế hoạch) và artius_plan_snapshot_add (chốt bản) chuyển về file này (K09).
--      Cách ghi kế hoạch KHÔNG đổi: vẫn xoá cả năm rồi ghi lại, vẫn đúng quyền Admin/BOD.
--      Phần ghi lịch sử nằm trong khối bắt lỗi riêng: lịch sử có hỏng cũng KHÔNG chặn việc lưu kế hoạch.
--   3. Nạp sẵn các bản chốt đã có vào lịch sử (kiểu 'snapshot').
--   Màn hình xem lịch sử: Kế hoạch › Lịch sử (v13.80). Admin, BOD và Trưởng phòng đọc được (v13.80; v13.78 chỉ Admin/BOD).
--   Không ai ghi thẳng vào bảng này được — chỉ hai hàm dưới đây ghi.
-- Cổng an toàn: chỉ thay hàm khi bản đang chạy đúng là bản v12.19 (hoặc bản v13.78 của chính file này);
--   sau khi chạy kiểm số dòng artius_plan không đổi.
-- (Cần đã chạy supabase/v12_ke_hoach.sql, v12_19_bod_ke_hoach.sql và v12_25_truongphong_dashboard.sql trước.)
-- v13.80: file này được sửa (quyền đọc thêm Trưởng phòng) — đã chạy bản v13.78 thì CHẠY LẠI file này.
-- ============================================================

-- 0. Cổng: bản hàm đang chạy phải đúng như mong đợi
do $$
declare src text; n_plan bigint;
begin
  -- database mới dựng (chưa có hàm) thì cho qua; có hàm rồi thì phải đúng bản v12.19 hoặc v13.78
  if to_regprocedure('public.artius_plan_set(int, jsonb)') is not null then
  select pg_get_functiondef('public.artius_plan_set(int, jsonb)'::regprocedure) into src;
  if (position('delete from public.artius_plan where year = p_year' in src) = 0
         and position('artius_plan_rev' in src) = 0)
     or position('artius_view_all' in src) = 0 then
    raise exception 'DỪNG: artius_plan_set đang chạy không phải bản v12.19 — không thay gì. Hãy báo lại để kiểm.';
  end if;
  end if;
  select count(*) into n_plan from public.artius_plan;
  perform set_config('artius.n_plan_truoc', n_plan::text, false);
end $$;

-- 1. Bảng lịch sử
create table if not exists public.artius_plan_rev (
  id               bigserial primary key,
  year             int         not null,
  project_id       text        not null,
  started_at       timestamptz not null default now(),   -- lần sửa đầu của cụm gộp
  changed_at       timestamptz not null default now(),   -- lần sửa cuối của cụm gộp
  changed_by       uuid,                                  -- auth.uid() của người sửa (null = bản chốt cũ)
  changed_by_name  text,
  kind             text        not null default 'edit' check (kind in ('edit','snapshot')),
  label            text,
  snapshot_id      bigint,                                -- chỉ có ở kind = 'snapshot'
  before           jsonb       not null default '{}'::jsonb,  -- {vai trò: [giờ từng tuần]} đã cắt số 0 cuối
  after            jsonb       not null default '{}'::jsonb
);
create index if not exists artius_plan_rev_proj_idx on public.artius_plan_rev (year, project_id, started_at);
create index if not exists artius_plan_rev_snap_idx on public.artius_plan_rev (snapshot_id) where snapshot_id is not null;

alter table public.artius_plan_rev enable row level security;
drop policy if exists artius_plan_rev_read on public.artius_plan_rev;
create policy artius_plan_rev_read on public.artius_plan_rev
  for select to authenticated using (public.artius_view_agg());   -- v13.80: Admin, BOD và Trưởng phòng đọc được
revoke all on public.artius_plan_rev from public, anon, authenticated;
grant select on public.artius_plan_rev to authenticated;
revoke all on sequence public.artius_plan_rev_id_seq from public, anon, authenticated;

-- 2. Hàm phụ (chỉ dùng nội bộ)
-- 2a. Cắt các tuần 0/null ở cuối
create or replace function public.artius_plan_trim(w jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(e.v order by e.i), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(w) = 'array' then w else '[]'::jsonb end) with ordinality as e(v, i)
   where e.i <= coalesce((
     select max(x.i) from jsonb_array_elements(case when jsonb_typeof(w) = 'array' then w else '[]'::jsonb end) with ordinality as x(v, i)
      where x.v <> '0'::jsonb and x.v <> 'null'::jsonb), 0)
$$;

-- 2b. {dự án: {vai trò: tuần}} → bỏ vai trò rỗng, bỏ dự án rỗng, cắt số 0 cuối
create or replace function public.artius_plan_norm(raw jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(p.k, p.roles), '{}'::jsonb)
    from (
      select pj.key as k,
             (select jsonb_object_agg(rl.key, public.artius_plan_trim(rl.value))
                from jsonb_each(pj.value) rl
               where jsonb_typeof(rl.value) = 'array' and public.artius_plan_trim(rl.value) <> '[]'::jsonb) as roles
        from jsonb_each(case when jsonb_typeof(raw) = 'object' then raw else '{}'::jsonb end) pj
       where jsonb_typeof(pj.value) = 'object'
    ) p
   where p.roles is not null
$$;

-- 2c. Ghi lịch sử MỘT lần lưu kế hoạch cả năm (gọi trong khối bắt lỗi)
create or replace function public.artius_plan_rev_log(p_year int, p_old jsonb, p_new jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  pid text; b jsonb; a jsonb; last_r public.artius_plan_rev%rowtype;
  uid uuid := auth.uid(); uname text;
begin
  select username into uname from public.artius_accounts where id = uid;
  for pid in
    select k from jsonb_object_keys(coalesce(p_old, '{}'::jsonb)) k
    union select k from jsonb_object_keys(coalesce(p_new, '{}'::jsonb)) k
  loop
    b := coalesce(p_old -> pid, '{}'::jsonb);
    a := coalesce(p_new -> pid, '{}'::jsonb);
    if a = b then continue; end if;

    -- dòng gần nhất của dự án này: cùng người, kiểu 'edit', trong 30 phút → gộp
    select * into last_r from public.artius_plan_rev
     where year = p_year and project_id = pid
     order by id desc limit 1;
    if found and last_r.kind = 'edit' and last_r.changed_by is not distinct from uid
       and last_r.changed_at > now() - interval '30 minutes' then
      if a = last_r.before then
        delete from public.artius_plan_rev where id = last_r.id;        -- trả về như cũ → bỏ dòng
      else
        update public.artius_plan_rev set after = a, changed_at = now() where id = last_r.id;
      end if;
    else
      insert into public.artius_plan_rev (year, project_id, changed_by, changed_by_name, kind, before, after)
      values (p_year, pid, uid, uname, 'edit', b, a);
    end if;
  end loop;
end $$;

-- 2d. Ghi lịch sử MỘT bản chốt: so với bản chốt liền trước cùng năm (dùng cả khi nạp bản cũ)
create or replace function public.artius_plan_rev_snap(p_snapshot_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare s public.artius_plan_snapshot%rowtype; prev jsonb; a jsonb; b jsonb; pid text;
begin
  select * into s from public.artius_plan_snapshot where id = p_snapshot_id;
  if not found then return; end if;
  select public.artius_plan_norm(p.data) into prev
    from public.artius_plan_snapshot p
   where p.year = s.year and (p.taken_at, p.id) < (s.taken_at, s.id)
   order by p.taken_at desc, p.id desc limit 1;
  prev := coalesce(prev, '{}'::jsonb);
  a := public.artius_plan_norm(s.data);
  for pid in
    select k from jsonb_object_keys(prev) k union select k from jsonb_object_keys(a) k
  loop
    if coalesce(prev -> pid, '{}'::jsonb) = coalesce(a -> pid, '{}'::jsonb) then continue; end if;
    if exists (select 1 from public.artius_plan_rev where snapshot_id = s.id and project_id = pid) then continue; end if;
    insert into public.artius_plan_rev (year, project_id, started_at, changed_at, changed_by_name, kind, label, snapshot_id, before, after)
    values (s.year, pid, s.taken_at, s.taken_at, 'Chốt bản', 'snapshot', s.label, s.id,
            coalesce(prev -> pid, '{}'::jsonb), coalesce(a -> pid, '{}'::jsonb));
  end loop;
end $$;

revoke all on function public.artius_plan_trim(jsonb)                from public, anon, authenticated;
revoke all on function public.artius_plan_norm(jsonb)                from public, anon, authenticated;
revoke all on function public.artius_plan_rev_log(int, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.artius_plan_rev_snap(bigint)           from public, anon, authenticated;

-- 3. Ghi kế hoạch (bản v12.19 + ghi lịch sử). Phần ghi artius_plan GIỮ NGUYÊN.
create or replace function public.artius_plan_set(p_year int, p_rows jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare old_raw jsonb; new_raw jsonb;
begin
  if auth.uid() is null or not public.artius_is_member() then
    raise exception 'Chưa đăng nhập hoặc tài khoản đã bị khoá.' using errcode = '42501';
  end if;
  if not public.artius_view_all() then
    raise exception 'Chỉ Admin hoặc BOD được sửa kế hoạch nguồn lực.' using errcode = '42501';
  end if;
  if p_year is null or p_year < 2000 or p_year > 2100 then
    raise exception 'Năm không hợp lệ.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_rows, '[]'::jsonb)) <> 'array' then
    raise exception 'Dữ liệu kế hoạch không hợp lệ.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
    where jsonb_typeof(r) <> 'object'
       or coalesce(r ->> 'project_id', '') = ''
       or coalesce(r ->> 'role_id', '') = ''
       or jsonb_typeof(coalesce(r -> 'weeks', '[]'::jsonb)) <> 'array'
  ) then
    raise exception 'Dữ liệu kế hoạch không hợp lệ.' using errcode = '22023';
  end if;

  -- hai người lưu cùng lúc cùng năm: xếp hàng, để lịch sử không chồng chéo
  perform pg_advisory_xact_lock(hashtext('artius_plan_set'), p_year);

  -- trạng thái TRƯỚC khi ghi (chỉ để ghi lịch sử; lỗi ở đây không được chặn việc lưu)
  begin
    select coalesce(jsonb_object_agg(t.pid, t.roles), '{}'::jsonb) into old_raw
      from (select project_id as pid, jsonb_object_agg(role_id, weeks) as roles
              from public.artius_plan where year = p_year group by project_id) t;
  exception when others then
    old_raw := null; raise warning 'artius_plan_rev (đọc trước): %', sqlerrm;
  end;

  delete from public.artius_plan where year = p_year;
  if jsonb_array_length(coalesce(p_rows, '[]'::jsonb)) > 0 then
    insert into public.artius_plan (year, project_id, role_id, weeks, updated_at)
    select p_year, r ->> 'project_id', r ->> 'role_id', coalesce(r -> 'weeks', '[]'::jsonb), now()
      from jsonb_array_elements(p_rows) as r
    on conflict (year, project_id, role_id)
      do update set weeks = excluded.weeks, updated_at = now();
  end if;

  -- ghi lịch sử: khối riêng, lỗi chỉ cảnh báo
  if old_raw is not null then
    begin
      select coalesce(jsonb_object_agg(t.pid, t.roles), '{}'::jsonb) into new_raw
        from (select r ->> 'project_id' as pid, jsonb_object_agg(r ->> 'role_id', coalesce(r -> 'weeks', '[]'::jsonb)) as roles
                from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r group by 1) t;
      perform public.artius_plan_rev_log(p_year, public.artius_plan_norm(old_raw), public.artius_plan_norm(new_raw));
    exception when others then
      raise warning 'artius_plan_rev (ghi): %', sqlerrm;
    end;
  end if;
end $$;

-- 4. Chốt bản (bản v12.19 + ghi lịch sử, cũng trong khối bắt lỗi)
create or replace function public.artius_plan_snapshot_add(p_year int, p_label text, p_data jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare new_id bigint;
begin
  if auth.uid() is null or not public.artius_is_member() then
    raise exception 'Chưa đăng nhập hoặc tài khoản đã bị khoá.' using errcode = '42501';
  end if;
  if not public.artius_view_all() then
    raise exception 'Chỉ Admin hoặc BOD được chốt bản kế hoạch.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_data, '{}'::jsonb)) <> 'object' then
    raise exception 'Dữ liệu kế hoạch không hợp lệ.' using errcode = '22023';
  end if;
  insert into public.artius_plan_snapshot (year, label, data)
  values (p_year, nullif(trim(coalesce(p_label, '')), ''), coalesce(p_data, '{}'::jsonb))
  returning id into new_id;
  begin
    perform public.artius_plan_rev_snap(new_id);
  exception when others then
    raise warning 'artius_plan_rev (chốt bản): %', sqlerrm;
  end;
  return new_id;
end $$;

revoke all on function public.artius_plan_set(int, jsonb)                from public, anon;
revoke all on function public.artius_plan_snapshot_add(int, text, jsonb) from public, anon;
grant execute on function public.artius_plan_set(int, jsonb)                to authenticated, service_role;
grant execute on function public.artius_plan_snapshot_add(int, text, jsonb) to authenticated, service_role;

-- 5. Nạp các bản chốt đã có (theo thứ tự thời gian; bản nào đã nạp thì bỏ qua)
do $$
declare r record; n_truoc bigint := coalesce(nullif(current_setting('artius.n_plan_truoc', true), ''), '-1')::bigint;
        n_sau bigint; n_rev bigint;
begin
  for r in select id from public.artius_plan_snapshot order by taken_at, id loop
    perform public.artius_plan_rev_snap(r.id);
  end loop;
  select count(*) into n_sau from public.artius_plan;
  select count(*) into n_rev from public.artius_plan_rev;
  if n_truoc >= 0 and n_sau <> n_truoc then
    raise exception 'LỖI: số dòng artius_plan đổi (% → %). Dừng, giao dịch tự huỷ.', n_truoc, n_sau;
  end if;
  raise notice 'ĐÃ XONG: lịch sử kế hoạch có % dòng; artius_plan giữ nguyên % dòng.', n_rev, n_sau;
end $$;
