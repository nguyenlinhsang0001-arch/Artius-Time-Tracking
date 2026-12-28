/* ARTIUS TIME v13.84 — tên file báo cáo dự án (PSR = Project Status Report), dùng chung cho PDF, Excel và chân trang:
   <mã dự án>_PSR_<tên dự án không dấu>_dd-mm-yyyy
   VD: 26076_PSR_Office Vinamilk_21-12-2026 · chỉ một giai đoạn (v13.89): 26076_PSR_Office Vinamilk_P2_21-12-2026 */

/* bỏ dấu tiếng Việt (đ/Đ không tách được bằng NFD nên đổi riêng) */
export const noAccent = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");

/* chỉ giữ chữ, số, khoảng trắng, . _ - (ký tự khác Windows / Zalo / mail hay đổi hoặc chặn) */
const clean = (s) => noAccent(s).replace(/[^A-Za-z0-9 ._-]+/g, " ").replace(/\s+/g, " ").trim();

export function reportFileName(m) {
  const d = new Date(m.now || Date.now());
  const ddmmyyyy = `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
  const parts = [clean(m.project?.code), "PSR", clean(m.project?.name), m.scope || "", ddmmyyyy].filter(Boolean);
  return parts.join("_").slice(0, 150);
}
