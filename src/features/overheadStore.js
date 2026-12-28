/* ARTIUS TIME v13.90 — đọc / ghi phí chung (bảng artius_overhead, supabase/v13_90_phi_chung.sql: chỉ Admin / BOD đọc, Admin ghi qua hàm)
   (cột headcount của bảng không dùng từ v13.91, luôn ghi 1) và đọc mọi giờ đã gửi để tính tỷ lệ từng tháng. Luật tính: core/overhead.js. */
import { supabase } from "../storage.js";
import { overheadBase } from "../core/overhead.js";
import { loadRates } from "./levelRates.js";

export const OVERHEAD_SQL_HINT = "Chưa có bảng phí chung — Admin cần chạy supabase/v13_90_phi_chung.sql trên Supabase.";
const text = (e) => `${e?.code || ""} ${e?.message || e}`;
export const isMissingOverhead = (e) => /42P01|42883|PGRST202|PGRST205|does not exist|schema cache/i.test(text(e)) && !/permission/i.test(text(e));

export const loadOverheads = async () => {
  const { data, error } = await supabase.from("artius_overhead").select("id,from_ym,amount,note,changed_by_name,changed_at").order("from_ym");
  if (error) throw error;
  return data || [];
};
export const setOverhead = async (ym, amount) => {
  const { error } = await supabase.rpc("artius_overhead_set", { p_from_ym: ym, p_amount: amount, p_headcount: 1, p_note: "" });
  if (error) throw error;
};
export const delOverhead = async (id) => { const { error } = await supabase.rpc("artius_overhead_del", { p_id: id }); if (error) throw error; };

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
/* số liệu chung cho báo cáo; null = chưa chạy SQL, hoặc chưa nhập phí chung / đơn giá → báo cáo không có mục 12. Lỗi khác thì ném ra, không xuất thiếu */
export async function loadOverheadBase(cfg, { rates = null, rows = null, now = new Date() } = {}) {
  let overheads; try { overheads = await loadOverheads(); } catch (e) { if (isMissingOverhead(e)) return null; throw e; }
  const rt = rates || await loadRates();
  if (!overheads.length || !rt.length) return null;
  return overheadBase({ cfg, rows: rows || await fetchAllSent(), rates: rt, overheads, now });
}
