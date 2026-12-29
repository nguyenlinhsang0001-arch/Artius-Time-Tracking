/* ARTIUS TIME v13.92 — đọc / ghi khoản phí chung (artius_overhead_item) và bản chốt tháng (artius_overhead_close): supabase/v13_92_phi_chung_theo_loai.sql,
   chỉ Admin / BOD đọc, Admin ghi qua hàm. Chưa chạy file SQL đó thì đọc mức cũ của v13.90 (artius_overhead), tạm chia đôi, chỉ xem. Luật tính: core/overhead.js. */
import { supabase } from "../storage.js";
import { addDays, fmt, lastOfMonth, parseD } from "../core/date.jsx";
import { itemsOfOld, overheadBase } from "../core/overhead.js";
import { loadRates } from "./levelRates.js";

export const OVERHEAD_SQL_HINT = "Admin cần chạy supabase/v13_92_phi_chung_theo_loai.sql trên Supabase để sửa khoản phí và chốt tháng.";
const text = (e) => `${e?.code || ""} ${e?.message || e}`;
export const isMissingOverhead = (e) => /42P01|42883|PGRST202|PGRST205|does not exist|schema cache/i.test(text(e)) && !/permission/i.test(text(e));
const done = async (q) => { const { error } = await q; if (error) throw error; };

/* → { items, closes, old }; old = true khi database chưa có bảng của v13.92 */
export async function loadOverheads() {
  const [a, b] = await Promise.all([
    supabase.from("artius_overhead_item").select("id,kind,name,amount,from_ym,to_ym,project_id,changed_by_name,changed_at").order("from_ym").order("id"),
    supabase.from("artius_overhead_close").select("ym,data,closed_by_name,closed_at").is("reopened_at", null).order("ym"),
  ]);
  const err = a.error || b.error;
  if (!err) return { items: a.data || [], closes: b.data || [], old: false };
  if (!isMissingOverhead(err)) throw err;
  const { data, error } = await supabase.from("artius_overhead").select("id,from_ym,amount").order("from_ym");
  if (error && !isMissingOverhead(error)) throw error;
  return { items: itemsOfOld(data), closes: [], old: true };
}
export const setItem = (x) => done(supabase.rpc("artius_overhead_item_set", { p_id: x.id ?? null, p_kind: x.kind, p_name: x.name, p_amount: x.amount, p_from_ym: x.from_ym, p_to_ym: x.to_ym || null, p_project_id: x.project_id || null }));
export const delItem = (id) => done(supabase.rpc("artius_overhead_item_del", { p_id: id }));
export const closeMonth = (ym, data) => done(supabase.rpc("artius_overhead_month_close", { p_ym: ym, p_data: data }));
export const reopenMonth = (ym) => done(supabase.rpc("artius_overhead_month_reopen", { p_ym: ym }));

/* mọi giờ đã gửi, đọc hết các trang (order đúng khoá chính để không lặp / sót dòng) */
export async function fetchAllSent() {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("artius_hours").select("emp_id,ngay,project_id,phase_id,task_id,vai_tro,cap_bac,gio").eq("da_gui", true).gt("gio", 0)
      .order("ngay").order("emp_id").order("ym").order("row_no").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}
/* giờ đã chấm nhưng chưa gửi của một tháng: nhắc trước khi chốt */
export async function unsentOf(ym) {
  const { data, error } = await supabase.from("artius_hours").select("emp_id,gio").eq("da_gui", false).gt("gio", 0).gte("ngay", `${ym}-01`).lt("ngay", fmt(addDays(lastOfMonth(parseD(`${ym}-01`)), 1))).limit(1000);
  if (error) throw error;
  return data || [];
}
/* số liệu chung cho báo cáo; null = chưa nhập phí chung / đơn giá → báo cáo không có mục 12. Lỗi khác thì ném ra, không xuất thiếu */
export async function loadOverheadBase(cfg, { rates = null, rows = null, now = new Date() } = {}) {
  const { items, closes } = await loadOverheads(), rt = rates || await loadRates();
  if ((!items.length && !closes.length) || !rt.length) return null;
  return overheadBase({ cfg, rows: rows || await fetchAllSent(), rates: rt, items, closes, now });
}
