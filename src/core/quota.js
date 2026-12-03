/* ARTIUS TIME v13.83 — ĐỊNH MỨC % theo vai trò, RIÊNG TỪNG GIAI ĐOẠN của dự án. MỘT CHỖ TÍNH — Dashboard và báo cáo PDF
   (v13.86) cùng gọi. Luật (Sang chốt 03/12/2026):
     · project.quota = { P1: { TK: 30, MEP: 10 }, P2: { TK: 40, MEP: 25 }, … } — trong giai đoạn đó, mỗi người giữ vai trò
       được chiếm tối đa bao nhiêu % TỔNG GIỜ CỦA GIAI ĐOẠN (giờ đã gửi, có cả OT). Mỗi giai đoạn một bộ định mức riêng vì
       cơ cấu nhân sự mỗi giai đoạn khác nhau (đấu thầu / thiết kế / thi công / bảo hành).
     · Đúng là con số % đang hiện cạnh tên người trong khung chi tiết giai đoạn (Dashboard › Tiến độ dự án).
     · Vai trò của người = vai trò HIỆN TẠI, gộp về vai trò cha (TL-2D → 2D). Ô trống = không xét.
     · Vượt khi số % (làm tròn như hiển thị) > định mức. Chỉ cảnh báo, không chặn; chỉ Admin / BOD thấy.
     · Dạng cũ (bản đầu v13.83, một bộ cho cả dự án { MEP: 25 }) vẫn đọc được: coi như áp cho mọi giai đoạn. */
import { parentRole, roleParentMap } from "./domain.jsx";

const isNum = (v) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)));
const isFlat = (q) => !!q && typeof q === "object" && Object.values(q).some(isNum);
/* định mức của một giai đoạn: { vai trò: % } */
export const projectQuota = (p, phaseId) => {
  const q = p?.quota;
  if (!q || typeof q !== "object") return {};
  if (isFlat(q)) return q;   // dạng cũ
  return q[phaseId] && typeof q[phaseId] === "object" ? q[phaseId] : {};
};
export const quotaPhases = (p) => {
  const q = p?.quota;
  if (!q || typeof q !== "object" || isFlat(q)) return [];
  return Object.keys(q).filter((k) => Object.values(q[k] || {}).some((v) => Number(v) > 0));
};
export const hasQuota = (p) => (isFlat(p?.quota) ? Object.values(p.quota).some((v) => Number(v) > 0) : quotaPhases(p).length > 0);
export const quotaText = (p) => (isFlat(p?.quota)
  ? Object.entries(p.quota).map(([k, v]) => `${k} ${v}%`).join(", ")
  : quotaPhases(p).map((ph) => `${ph}: ${Object.entries(p.quota[ph]).map(([k, v]) => `${k} ${v}%`).join(", ")}`).join(" · "));
/* { P1: { vai trò: "30" } } (chuỗi đang gõ) → { P1: { vai trò: 30 } }, bỏ ô trống / 0 */
export const cleanQuota = (byPhase) => Object.fromEntries(Object.entries(byPhase || {}).map(([ph, q]) => [ph, Object.fromEntries(Object.entries(q || {})
  .map(([k, v]) => [k, Math.round(Number(String(v).replace(",", ".")) || 0)]).filter(([, v]) => v > 0 && v <= 100))])
  .filter(([, q]) => Object.keys(q).length));

/* Phần giờ của một người trong GIAI ĐOẠN so với định mức vai trò của họ ở giai đoạn đó.
   → null (không đặt) | { role, phase, quota, share (%), hours, total, over } */
export const shareCheck = (cfg, project, phaseId, emp, hours, total) => {
  if (!emp || !(total > 0)) return null;
  const role = parentRole(roleParentMap(cfg), emp.role);
  const q = Number(projectQuota(project, phaseId)[role]);
  if (!role || !(q > 0)) return null;
  const share = (Number(hours) / total) * 100;
  return { role, phase: phaseId, quota: q, share, hours: Number(hours) || 0, total, over: Math.round(share) > q };   // so theo số % hiển thị
};

/* Gợi ý từ lưới Kế hoạch (lưới không chia giai đoạn → dùng cho giai đoạn đang mở): phần giờ MỘT người của mỗi vai trò
   = tuần-người của vai trò / (số người cùng lúc của vai trò × tổng tuần-người dự án). Làm tròn 5%, tối thiểu 5%.
   Tổng (định mức × số người) của mọi vai trò ≈ 100%; không vai trò nào > 100%. plan = { roleId: [số người từng tuần] }. */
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
