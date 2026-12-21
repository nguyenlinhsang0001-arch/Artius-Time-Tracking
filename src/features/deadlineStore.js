/* ARTIUS TIME v13.84 — đọc / ghi LỊCH SỬ ĐỔI HẠN giai đoạn (bảng artius_deadline_rev).
   Cần chạy supabase/v13_84_han_giai_doan.sql một lần. Chưa chạy: đọc trả về null (app ghi "chưa bật"), ghi báo lỗi dễ hiểu —
   hạn vẫn lưu trong thiết lập bình thường. */
import { supabase } from "../storage.js";

export const DEADLINE_SQL_HINT = "Chưa ghi được lịch sử đổi hạn: Admin cần chạy file supabase/v13_84_han_giai_doan.sql trên Supabase.";
const missing = (e) => /artius_deadline|relation|schema cache|does not exist|Could not find the function|PGRST20[25]/i.test(`${e?.message || ""} ${e?.code || ""}`)
  && !/Admin|đăng nhập|không hợp lệ/.test(String(e?.message || ""));

/* [{ id, projectId, phaseId, oldDate, newDate, reason, at, by }] mới nhất trước; null = bảng chưa có */
export async function loadDeadlineRevs(projectId) {
  let q = supabase.from("artius_deadline_rev").select("id,project_id,phase_id,old_date,new_date,reason,changed_at,changed_by_name").order("changed_at", { ascending: false }).limit(500);
  if (projectId) q = q.eq("project_id", projectId);
  const { data, error } = await q;
  if (error) { if (missing(error)) return null; throw new Error(error.message); }
  return (data || []).map((r) => ({ id: r.id, projectId: r.project_id, phaseId: r.phase_id, oldDate: r.old_date || "", newDate: r.new_date || "",
    reason: r.reason || "", at: r.changed_at, by: r.changed_by_name || "" }));
}

/* ghi các lần đổi: changes = [{ phaseId, oldDate, newDate }]; trả { ok, missing, error } */
export async function logDeadlines(projectId, changes, reason) {
  for (const c of changes) {
    const { error } = await supabase.rpc("artius_deadline_log", { p_project: projectId, p_phase: c.phaseId, p_old: c.oldDate || null, p_new: c.newDate || null, p_reason: reason || "" });
    if (error) return { ok: false, missing: missing(error), error: error.message };
  }
  return { ok: true };
}

/* v13.84 bổ sung — Admin sửa / xoá một dòng lịch sử (supabase/v13_84b_sua_xoa_lich_su.sql). Không đổi hạn thật của giai đoạn. */
export const REV_EDIT_SQL_HINT = "Chưa sửa / xoá được: Admin cần chạy file supabase/v13_84b_sua_xoa_lich_su.sql trên Supabase.";
export async function editDeadlineRev(id, { oldDate, newDate, reason }) {
  const { error } = await supabase.rpc("artius_deadline_edit", { p_id: id, p_old: oldDate || null, p_new: newDate || null, p_reason: reason || "" });
  return error ? { ok: false, missing: missing(error), error: error.message } : { ok: true };
}
export async function deleteDeadlineRev(id) {
  const { error } = await supabase.rpc("artius_deadline_delete", { p_id: id });
  return error ? { ok: false, missing: missing(error), error: error.message } : { ok: true };
}
