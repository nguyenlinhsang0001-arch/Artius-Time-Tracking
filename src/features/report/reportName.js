/* ARTIUS TIME v13.84 — tên file báo cáo dự án, dùng chung cho PDF và Excel:
   yymmdd_Report_<mã dự án>_<tên dự án không dấu>_<giai đoạn | All>
   VD: 261221_Report_26076_Office Vinamilk_P2 · 261221_Report_26076_Office Vinamilk_All */

/* bỏ dấu tiếng Việt (đ/Đ không tách được bằng NFD nên đổi riêng) */
export const noAccent = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");

/* chỉ giữ chữ, số, khoảng trắng, . _ - (ký tự khác Windows / Zalo / mail hay đổi hoặc chặn) */
const clean = (s) => noAccent(s).replace(/[^A-Za-z0-9 ._-]+/g, " ").replace(/\s+/g, " ").trim();

export function reportFileName(m) {
  const d = new Date(m.now || Date.now());
  const yymmdd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const parts = [yymmdd, "Report", clean(m.project?.code), clean(m.project?.name), m.scope ? clean(m.scope) : "All"].filter(Boolean);
  return parts.join("_").slice(0, 150);
}
