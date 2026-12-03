/* ARTIUS TIME v13.83 — ĐỊNH MỨC % theo vai trò, RIÊNG TỪNG GIAI ĐOẠN của dự án. MỘT CHỖ TÍNH — Dashboard và báo cáo PDF
   (v13.86) cùng gọi. Luật (Sang chốt 03/12/2026):
     · project.quota = { P1: { TK: 60, MEP: 40 }, P2: { TK: 40, 2D: 35, MEP: 25 }, … } — trong giai đoạn đó, CẢ NHÓM vai trò
       (mọi người giữ vai trò, cộng lại) được chiếm tối đa bao nhiêu % TỔNG GIỜ CỦA GIAI ĐOẠN (giờ đã gửi, có cả OT).
       Mỗi giai đoạn có số thì các ô CỘNG ĐÚNG 100% (QuotaDialog chặn lưu nếu khác). Mỗi giai đoạn một bộ riêng vì cơ cấu
       nhân sự mỗi giai đoạn khác nhau (đấu thầu / thiết kế / thi công / bảo hành).
     · Phần của nhóm = cộng các con số % đang hiện cạnh tên người cùng vai trò trong khung chi tiết giai đoạn.
     · Vai trò của người = vai trò HIỆN TẠI, gộp về vai trò cha (TL-2D → 2D). Ô trống = không xét.
     · Vượt khi số % (làm tròn như hiển thị) > định mức. Chỉ cảnh báo, không chặn; chỉ Admin / BOD thấy.
     · Dạng cũ (bản đầu v13.83, một bộ cho cả dự án, tính theo MỖI NGƯỜI { MEP: 25 }) KHÔNG dùng để cảnh báo nữa — khác nghĩa;
       QuotaDialog nạp nó vào cột giai đoạn đang mở để Admin chỉnh lại cho cộng 100% rồi lưu. */
import { parentRole, roleParentMap } from "./domain.jsx";

const isNum = (v) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)));
const isFlat = (q) => !!q && typeof q === "object" && Object.values(q).some(isNum);
/* định mức của một giai đoạn: { vai trò: % } */
export const projectQuota = (p, phaseId) => {
  const q = p?.quota;
  if (!q || typeof q !== "object") return {};
  if (isFlat(q)) return {};   // dạng cũ: khác nghĩa, không cảnh báo (xem legacyQuota)
  return q[phaseId] && typeof q[phaseId] === "object" ? q[phaseId] : {};
};
export const legacyQuota = (p) => (isFlat(p?.quota) ? p.quota : null);
export const quotaPhases = (p) => {
  const q = p?.quota;
  if (!q || typeof q !== "object" || isFlat(q)) return [];
  return Object.keys(q).filter((k) => Object.values(q[k] || {}).some((v) => Number(v) > 0));
};
export const hasQuota = (p) => quotaPhases(p).length > 0;
export const quotaText = (p) => (isFlat(p?.quota)
  ? "định mức kiểu cũ — mở để chỉnh lại"
  : quotaPhases(p).map((ph) => `${ph}: ${Object.entries(p.quota[ph]).map(([k, v]) => `${k} ${v}%`).join(", ")}`).join(" · "));
/* { P1: { vai trò: "30" } } (chuỗi đang gõ) → { P1: { vai trò: 30 } }, bỏ ô trống / 0 */
export const cleanQuota = (byPhase) => Object.fromEntries(Object.entries(byPhase || {}).map(([ph, q]) => [ph, Object.fromEntries(Object.entries(q || {})
  .map(([k, v]) => [k, Math.round(Number(String(v).replace(",", ".")) || 0)]).filter(([, v]) => v > 0 && v <= 100))])
  .filter(([, q]) => Object.keys(q).length));

export const quotaRoleOf = (cfg, emp) => (emp ? parentRole(roleParentMap(cfg), emp.role) : "");
/* Giờ từng NHÓM vai trò trong giai đoạn: people = [{ id, h }] (mọi người có giờ trong giai đoạn) → { vai trò cha: giờ } */
export const roleHoursOf = (cfg, people, empById) => {
  const out = {};
  for (const x of people || []) { const r = quotaRoleOf(cfg, empById.get(x.id)); if (r) out[r] = (out[r] || 0) + (Number(x.h) || 0); }
  return out;
};
/* Phần của NHÓM vai trò (của người này) trong GIAI ĐOẠN so với định mức nhóm đó ở giai đoạn đó.
   → null (không đặt) | { role, phase, quota, share (% nhóm), groupHours, total, over } */
export const shareCheck = (cfg, project, phaseId, emp, roleHours, total) => {
  if (!emp || !(total > 0)) return null;
  const role = quotaRoleOf(cfg, emp);
  const q = Number(projectQuota(project, phaseId)[role]);
  if (!role || !(q > 0)) return null;
  const gh = Number(roleHours?.[role]) || 0, share = (gh / total) * 100;
  return { role, phase: phaseId, quota: q, share, groupHours: gh, total, over: Math.round(share) > q };   // so theo số % làm tròn
};

/* Gợi ý từ lưới Kế hoạch (lưới không chia giai đoạn → dùng cho giai đoạn đang mở): phần của mỗi NHÓM vai trò
   = tuần-người của vai trò / tổng tuần-người dự án, làm tròn số nguyên sao cho CỘNG ĐÚNG 100% (chia phần dư lớn nhất).
   plan = { roleId: [số người từng tuần] }. */
export const suggestQuota = (planOfProject) => {
  const roles = Object.entries(planOfProject || {}).map(([rid, w]) => [rid, (Array.isArray(w) ? w : []).map(Number).filter((x) => x > 0).reduce((a, b) => a + b, 0)]).filter(([, v]) => v > 0);
  const T = roles.reduce((a, [, v]) => a + v, 0);
  if (!(T > 0)) return {};
  const raw = roles.map(([rid, v]) => [rid, (v / T) * 100]);
  const out = Object.fromEntries(raw.map(([rid, v]) => [rid, Math.floor(v)]));
  let left = 100 - Object.values(out).reduce((a, b) => a + b, 0);
  for (const [rid] of [...raw].sort((a, b) => (b[1] % 1) - (a[1] % 1))) { if (left <= 0) break; out[rid] += 1; left -= 1; }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v > 0));
};
/* tổng một cột (giai đoạn) */
export const quotaSum = (q) => Object.values(q || {}).reduce((a, v) => a + (Number(String(v).replace(",", ".")) || 0), 0);
