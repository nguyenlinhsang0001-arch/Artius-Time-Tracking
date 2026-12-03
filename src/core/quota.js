/* ARTIUS TIME v13.83 — ĐỊNH MỨC % THỜI GIAN theo vai trò cho từng dự án + cảnh báo vượt.
   MỘT CHỖ TÍNH DUY NHẤT — Dashboard (QuotaWarn) và báo cáo tuần PDF (v13.86) cùng gọi quotaRows().
   Luật (Sang + BOD chốt):
     · Định mức đặt theo VAI TRÒ CHA cho từng dự án: project.quota = { "TK": 50, "3D": 100 } (% một tuần). Không theo tên người.
     · Xét theo TUẦN (3.2). % = giờ người đó chấm cho dự án trong tuần (CÓ tính OT, 3.4) / giờ chuẩn của người đó tuần đó.
       Giờ chuẩn = tổng giờ chuẩn các ngày trong tuần (trừ ngày lễ, trước ngày vào làm, từ ngày nghỉ việc) − giờ vắng mặt.
       Chỉ xét các ngày nằm trong kỳ đang xem. Có OT nên % có thể > 100.
     · Vai trò lấy theo NGÀY CHẤM (roleOn), gộp về vai trò cha (roleParentMap) — lên team giữa tuần vẫn đúng.
     · Vượt khi % > định mức + ngưỡng (cfg.quotaTol, mặc định 0 = vượt là báo — 6.5: BOD chỉnh sau 2–4 tuần). Chỉ cảnh báo,
       không chặn chấm công (3.3); chỉ Admin / BOD thấy.
     · Giờ của người CHƯA CÓ VAI TRÒ tại ngày chấm: dòng riêng "chưa phân vai trò", không bị bỏ qua.
   detail: [{ empId, date "YYYY-MM-DD", hours, projectId, taskId }] — giờ ĐÃ GỬI (như Dashboard). */
import { addDays, fmt, minHoursFor, mondayOf, parseD } from "./date.jsx";
import { NO_PROJECT, goneOnDay, isLeaveTask, isOtId, notYetOnDay, parentRole, roleOn, roleParentMap } from "./domain.jsx";

export const NO_ROLE = "__norole__";
export const quotaTol = (cfg) => { const n = Number(cfg?.quotaTol); return Number.isFinite(n) && n >= 0 ? n : 0; };
export const projectQuota = (p) => (p?.quota && typeof p.quota === "object" ? p.quota : {});
export const hasQuota = (p) => Object.values(projectQuota(p)).some((v) => Number(v) > 0);
export const cleanQuota = (q) => Object.fromEntries(Object.entries(q || {})
  .map(([k, v]) => [k, Math.round(Number(String(v).replace(",", ".")) || 0)]).filter(([, v]) => v > 0 && v <= 500));

/* Gợi ý từ lưới Kế hoạch: số người kế hoạch bình quân các tuần có kế hoạch, quy ra % của MỘT người (tối đa 100%).
   plan = { roleId: [số người từng cột tuần] } của dự án (đã gộp vai trò). */
export const suggestQuota = (planOfProject) => {
  const out = {};
  for (const [rid, w] of Object.entries(planOfProject || {})) {
    const v = (Array.isArray(w) ? w : []).map(Number).filter((x) => x > 0);
    if (!v.length) continue;
    const avg = v.reduce((a, b) => a + b, 0) / v.length;
    out[rid] = Math.min(100, Math.max(5, Math.round((avg * 100) / 5) * 5));
  }
  return out;
};

/* → { rows, over, noRole, stdOf } ; rows: mỗi (tuần, người, dự án, vai trò) một dòng */
export function quotaRows({ cfg, detail, from, to, hoursCfg, holidaySet }) {
  const emp = new Map((cfg.employees || []).map((e) => [e.id, e]));
  const proj = new Map((cfg.projects || []).map((p) => [p.id, p]));
  const pm = roleParentMap(cfg), tol = quotaTol(cfg);
  const wk = (d) => fmt(mondayOf(parseD(d)));

  /* giờ vắng mặt theo (tuần, người) để trừ khỏi giờ chuẩn */
  const leave = new Map();
  for (const d of detail || []) if (isLeaveTask(d.taskId)) { const k = `${wk(d.date)}|${d.empId}`; leave.set(k, (leave.get(k) || 0) + (Number(d.hours) || 0)); }
  const stdCache = new Map();
  const stdOf = (mon, eid) => {
    const k = `${mon}|${eid}`;
    if (stdCache.has(k)) return stdCache.get(k);
    const e = emp.get(eid); let s = 0;
    for (let i = 0; i < 7; i++) {
      const d = fmt(addDays(parseD(mon), i));
      if (d < from || d > to || (e && (goneOnDay(e, d) || notYetOnDay(e, d)))) continue;
      s += minHoursFor(d, hoursCfg, holidaySet) || 0;
    }
    s = Math.max(0, s - (leave.get(k) || 0));
    stdCache.set(k, s);
    return s;
  };

  const m = new Map();
  for (const d of detail || []) {
    if (!d.projectId || d.projectId === NO_PROJECT || isLeaveTask(d.taskId)) continue;
    const h = Number(d.hours) || 0; if (h <= 0) continue;
    const e = emp.get(d.empId);
    const r0 = e ? roleOn(e, d.date) : "";
    const role = r0 ? parentRole(pm, r0) : NO_ROLE;
    const mon = wk(d.date), k = `${mon}|${d.empId}|${d.projectId}|${role}`;
    const o = m.get(k) || { week: mon, empId: d.empId, projectId: d.projectId, role, hours: 0, ot: 0 };
    o.hours += h; if (isOtId(d.taskId)) o.ot += h;
    m.set(k, o);
  }
  const rows = [...m.values()].map((o) => {
    const std = stdOf(o.week, o.empId);
    const q = o.role === NO_ROLE ? null : Number(projectQuota(proj.get(o.projectId))[o.role]) || null;
    const pct = std > 0 ? (o.hours / std) * 100 : null;
    const otPct = std > 0 ? (o.ot / std) * 100 : null;
    const over = q != null && (pct == null ? o.hours > 0 : pct > q + tol + 1e-9);
    return { ...o, std, quota: q, pct, otPct, over, overBy: over && pct != null ? pct - q : null };
  }).sort((a, b) => b.week.localeCompare(a.week) || (b.overBy || 0) - (a.overBy || 0));
  return {
    rows,
    over: rows.filter((r) => r.over),
    noRole: rows.filter((r) => r.role === NO_ROLE),
    tol,
  };
}
