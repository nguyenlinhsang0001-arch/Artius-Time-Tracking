/* ARTIUS TIME v13.82 — Đơn giá giờ theo cấp (chi phí nhân công). Bảng riêng artius_level_rate (supabase/v13_82_cap_bac.sql):
   chỉ Admin / BOD đọc (quyết định 5.3), chỉ Admin ghi qua hàm. KHÔNG để trong thiết lập chung vì mọi tài khoản đọc được thiết lập.
   Mỗi lần điều chỉnh = một dòng (cấp, đơn giá đ/giờ, hiệu lực từ ngày) → lịch sử đầy đủ; giờ công tính theo đơn giá tại ngày chấm. */
import { supabase } from "../storage.js";

export const RATE_SQL_HINT = "Chưa có bảng đơn giá — Admin cần chạy supabase/v13_82_cap_bac.sql trên Supabase.";
const errText = (e) => e?.message || String(e);
export const isMissingRateTable = (e) => /artius_level_rate|does not exist|PGRST205|schema cache/i.test(errText(e)) && !/permission/i.test(errText(e));

export const loadRates = async () => {
  const { data, error } = await supabase.from("artius_level_rate")
    .select("id, level, rate, valid_from, note, changed_by_name, changed_at").order("level").order("valid_from");
  if (error) throw error;
  return data || [];
};
export const setRate = async (level, rate, from, note) => {
  const { data, error } = await supabase.rpc("artius_level_rate_set", { p_level: level, p_rate: rate, p_from: from, p_note: note || "" });
  if (error) throw error;
  return data;
};
export const delRate = async (id) => {
  const { error } = await supabase.rpc("artius_level_rate_del", { p_id: id });
  if (error) throw error;
};
/* "Từ đầu" = áp dụng cho mọi giờ đã chấm: lưu bằng một ngày trước khi app có dữ liệu */
export const RATE_START = "2020-01-01";
/* lịch sử của một cấp (cũ → mới) và đơn giá có hiệu lực tại ngày d */
export const ratesOf = (rates, level) => (rates || []).filter((r) => r.level === level).sort((a, b) => a.valid_from.localeCompare(b.valid_from));
export const rateOn = (rates, level, d) => { let r = null; for (const x of ratesOf(rates, level)) if (x.valid_from <= d) r = x; return r; };
export const money = (n) => (n == null ? "—" : Math.round(Number(n)).toLocaleString("vi-VN"));
