/* ARTIUS TIME v13.83 — ĐỊNH MỨC % theo vai trò cho từng dự án. MỘT CHỖ TÍNH — Dashboard và báo cáo PDF (v13.86) cùng gọi.
   Luật (Sang chốt 03/12/2026, thay bản tính theo tuần):
     · project.quota = { vai trò cha: % } — mỗi người giữ vai trò đó được chiếm tối đa bao nhiêu % TỔNG GIỜ CỦA DỰ ÁN
       (cộng mọi giai đoạn, giờ đã gửi, có cả OT). Vd MEP 25%: Huy 171 h / dự án 737,5 h = 23% → chưa vượt.
     · Vai trò của người = vai trò HIỆN TẠI, gộp về vai trò cha (TL-2D → 2D). Không đặt định mức cho vai trò đó = không xét.
     · Vượt khi phần của người đó (làm tròn như số hiển thị) > định mức (không có ngưỡng). Chỉ cảnh báo (tô đỏ + "!"), không chặn; chỉ Admin / BOD thấy. */
import { parentRole, roleParentMap } from "./domain.jsx";

export const projectQuota = (p) => (p?.quota && typeof p.quota === "object" ? p.quota : {});
export const hasQuota = (p) => Object.values(projectQuota(p)).some((v) => Number(v) > 0);
export const cleanQuota = (q) => Object.fromEntries(Object.entries(q || {})
  .map(([k, v]) => [k, Math.round(Number(String(v).replace(",", ".")) || 0)]).filter(([, v]) => v > 0 && v <= 100));

/* Phần giờ của một người trong dự án so với định mức vai trò của họ.
   → null (không đặt định mức) | { role, quota, share (%), hours, total, over } */
export const shareCheck = (cfg, project, emp, hours, total) => {
  if (!emp || !(total > 0)) return null;
  const role = parentRole(roleParentMap(cfg), emp.role);
  const q = Number(projectQuota(project)[role]);
  if (!role || !(q > 0)) return null;
  const share = (Number(hours) / total) * 100;
  return { role, quota: q, share, hours: Number(hours) || 0, total, over: Math.round(share) > q };   // so theo số % hiển thị (làm tròn) để màn hình và cảnh báo khớp nhau
};

/* Gợi ý từ lưới Kế hoạch: phần giờ dự án MỘT người của vai trò đó chiếm.
   = tuần-người của vai trò / (số người cùng lúc của vai trò × tổng tuần-người của dự án). Làm tròn 5%, tối thiểu 5%.
   plan = { roleId: [số người từng cột tuần] } của dự án (đã gộp vai trò). */
export const suggestQuota = (planOfProject) => {
  const roles = Object.entries(planOfProject || {}).map(([rid, w]) => [rid, (Array.isArray(w) ? w : []).map(Number).filter((x) => x > 0)]).filter(([, v]) => v.length);
  const T = roles.reduce((a, [, v]) => a + v.reduce((x, y) => x + y, 0), 0);
  if (!(T > 0)) return {};
  const out = {};
  for (const [rid, v] of roles) {
    const R = v.reduce((x, y) => x + y, 0), n = Math.max(1, Math.ceil(Math.max(...v) - 1e-9));
    out[rid] = Math.min(100, Math.max(5, Math.round(((R / (n * T)) * 100) / 5) * 5));
  }
  return out;
};
