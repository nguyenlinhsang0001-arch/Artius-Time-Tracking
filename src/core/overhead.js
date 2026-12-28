/* ARTIUS TIME v13.90 — CHI PHÍ ĐẦY ĐỦ CỦA DỰ ÁN. MỘT CHỖ TÍNH — tab Chi phí, báo cáo dự án (PDF, Excel) và Excel chấm công cùng gọi.
   Luật (Sang chốt 28/12/2026) — tính RIÊNG TỪNG THÁNG, rồi cộng lại:
     chi phí đầy đủ = nhân công trực tiếp (core/cost.js) + phí chung nhóm Thiết kế & Dự án
     · Tỷ lệ của dự án = giờ của dự án ÷ tổng giờ dự án của mọi người trong tháng (dự án nội bộ cũng gánh như dự án khách).
     · Giờ ngoài dự án (phép, trống việc, đào tạo, việc chung, quản lý chung…) KHÔNG bổ vào dự án: là chi phí của công ty, chỉ hiện ở tab Chi phí
       và sheet "Ngoài dự án" của Excel chấm công. Nghỉ không lương không tính tiền: công ty không trả.
     · Phí chung nhập vào đã là phần riêng của nhóm Thiết kế & Dự án (v13.91): tính đủ mỗi tháng, không nhân theo số người chấm công.
       Khi Thi công / Xưởng cũng chấm công trên app thì phải tách phí chung theo nhóm.
     · Tháng mới có dữ liệu một phần (tháng đầu dùng app, tháng đang chạy): chỉ tính phần tháng đã có dữ liệu, theo giờ chuẩn của các ngày,
       từ thứ Hai của tuần chấm đầu tiên tới hết tuần đã qua gần nhất. */
import { addDays, fmt, lastOfMonth, mondayOf, parseD } from "./date.jsx";
import { costOfRow } from "./cost.js";
import { LEAVE_TASKS, NO_PROJECT, OT_TASKS, isIdleTask, isLeaveTask, leaveTypeOfTask } from "./domain.jsx";

export const isUnpaid = (r) => leaveTypeOfTask(r.task_id) === "unpaid";
export const isOutside = (r) => !r.project_id || r.project_id === NO_PROJECT || isLeaveTask(r.task_id) || isIdleTask(r.task_id);
export const overheadOf = (list, ym) => { let x = null; for (const o of [...(list || [])].sort((a, b) => a.from_ym.localeCompare(b.from_ym))) if (o.from_ym <= ym) x = o; return x; };

/* phần của tháng được tính phí chung: { part 0…1, from, to } */
export function monthPart(cfg, ym, firstDay, now = new Date()) {
  const h = cfg?.hours || {}, day = (d) => { const w = d.getDay(); return Number(w === 0 ? h.sun ?? 0 : w === 6 ? h.sat ?? 4 : h.weekday ?? 8) || 0; };
  const a = parseD(`${ym}-01`), z = lastOfMonth(a), today = fmt(now), start = fmt(mondayOf(parseD(firstDay))), last = fmt(addDays(mondayOf(now), -1));
  const over = fmt(z) < today; let all = 0, got = 0, from = "", to = "";
  for (let d = a; d <= z; d = addDays(d, 1)) { const s = fmt(d), x = day(d); all += x; if (s >= start && (over || s <= last)) { got += x; from = from || s; to = s; } }
  return { part: all ? got / all : 0, from, to };
}

/* số liệu chung theo tháng. rows = MỌI giờ đã gửi (mọi dự án); firstDay = ngày chấm đầu tiên trong app (rows có thể chỉ là một tháng) */
export function overheadBase({ cfg, rows, rates, overheads, firstDay, now = new Date() }) {
  const empById = new Map((cfg.employees || []).map((e) => [e.id, e])), taskById = new Map([...(cfg.tasks || []), ...LEAVE_TASKS, ...OT_TASKS].map((t) => [t.id, t]));
  const calc = costOfRow({ cfg, rates, empById, taskById }), months = {}, projs = {};
  let first = firstDay || ""; if (!first) for (const r of rows) if (!first || r.ngay < first) first = r.ngay;
  for (const r of rows) {
    const ym = r.ngay.slice(0, 7), c = calc(r), M = months[ym] || (months[ym] = { ym, H: 0, off: 0, offH: 0, miss: 0, ppl: new Set() });
    M.ppl.add(r.emp_id);
    if (isOutside(r)) { if (isUnpaid(r)) continue; M.offH += c.h; M.off += c.cost || 0; }
    else { M.H += c.h; const P = projs[r.project_id] || (projs[r.project_id] = {}), x = P[ym] || (P[ym] = { h: 0, d: 0 }); x.h += c.h; x.d += c.cost || 0; }
    if (c.cost == null) M.miss += c.h;
  }
  for (const M of Object.values(months)) {
    const o = overheadOf(overheads, M.ym), t = monthPart(cfg, M.ym, first, now);
    M.people = M.ppl.size; Object.assign(M, t);
    M.fee = o ? Number(o.amount) * M.part : 0;
  }
  return { months, projs, list: Object.keys(months).sort().map((k) => months[k]) };
}

/* chi phí đầy đủ của một phần giờ: byMonth = { "2026-11": { h, d } } (cả dự án, hoặc chỉ một giai đoạn) */
export function fullCost(byMonth, base) {
  const list = Object.keys(byMonth).sort().map((ym) => {
    const x = byMonth[ym], M = base.months[ym], s = M && M.H ? x.h / M.H : 0;
    const v = M ? M.fee * s : 0;
    return { ym, h: x.h, share: s, d: x.d, v, t: x.d + v, part: M ? M.part : 1, from: M?.from || "", to: M?.to || "" };
  });
  const sum = list.reduce((a, x) => { for (const k of ["h", "d", "v", "t"]) a[k] += x[k]; return a; }, { h: 0, d: 0, v: 0, t: 0 });
  return { list, sum };
}
export const byMonthOf = (rows, calc) => { const o = {}; for (const r of rows) { const c = calc(r), k = r.ngay.slice(0, 7), x = o[k] || (o[k] = { h: 0, d: 0 }); x.h += c.h; x.d += c.cost || 0; } return o; };
export const FULL_PARTS = [["d", "Nhân công trực tiếp", "#1b2a49"], ["v", "Phí chung nhóm Thiết kế & Dự án", "#b9863f"]];
const dm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
export const ymText = (ym) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
export function fullNotes(f) {
  const cut = f.list.filter((x) => x.part < 0.9995);
  return ["Phí chung bổ theo tỷ lệ giờ dự án trong từng tháng. Giờ ngoài dự án (phép, trống việc, đào tạo, việc chung…) không tính vào dự án.",
    ...(cut.length ? [`Phí chung chỉ tính phần tháng đã có dữ liệu: ${cut.map((x) => (x.from ? `${dm(x.from)} – ${dm(x.to)}` : `${ymText(x.ym)} chưa tính`)).join(", ")}.`] : [])];
}
