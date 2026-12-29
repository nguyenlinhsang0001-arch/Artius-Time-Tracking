/* ARTIUS TIME v13.92 — CHI PHÍ ĐẦY ĐỦ CỦA DỰ ÁN. MỘT CHỖ TÍNH — tab Chi phí, báo cáo dự án (PDF, Excel) và Excel chấm công cùng gọi.
   Nguyên lý (Sang chốt 29/12/2026): dự án dùng nguồn lực nào trả phần đó; phần không dự án nào dùng thì công ty chịu. Tính RIÊNG TỪNG THÁNG:
     chi phí đầy đủ = nhân công trực tiếp (core/cost.js) + phí chung + phí riêng của dự án
     1. Phí chung × (giờ dự án ÷ TỔNG giờ công của nhóm, gồm cả giờ ngoài dự án, trừ nghỉ không lương) = phần vào dự án. Còn lại công ty chịu.
     2. Phần vào dự án chia theo loại:
          use   chỗ ngồi & công cụ   theo giờ dự án
          coord quản lý & điều phối  theo giờ dự án + GIỜ PHỐI HỢP. Giờ phối hợp của một tuần = giờ của dự án − giờ của người làm nhiều nhất:
                                     một người làm = 0, đội đông đến đâu cũng nhỏ hơn giờ dự án → mỗi giờ gánh không quá 2 lần dự án một người.
          own   phí riêng            100% cho dự án đó, không qua bước 1.
     3. Ai chấm công trên app thì lương KHÔNG nằm trong phí chung (đã có trong nhân công trực tiếp / chi phí ngoài dự án).
     4. Chỉ tính cho phòng thuộc GROUP. Phòng khác chấm công thì giờ của họ không gánh phí chung này; tab Chi phí báo số giờ đó.
     5. Tháng mới có dữ liệu một phần (tháng đầu dùng app, tháng đang chạy): chỉ tính phần tháng đã có dữ liệu.
     6. Tháng ĐÃ CHỐT lấy nguyên số trong bản chốt; sửa phí, đơn giá hay gửi giờ trễ không làm đổi. */
import { addDays, fmt, lastOfMonth, mondayOf, parseD, ymsBetween } from "./date.jsx";
import { costOfRow } from "./cost.js";
import { LEAVE_TASKS, NO_PROJECT, OT_TASKS, isIdleTask, isLeaveTask, leaveTypeOfTask } from "./domain.jsx";

export const GROUP = { name: "Thiết kế & Dự án", depts: ["Thiết kế", "Dự án"] };
export const KINDS = { use: "Chỗ ngồi & công cụ", coord: "Quản lý & điều phối", own: "Phí riêng của dự án" };
export const isUnpaid = (r) => leaveTypeOfTask(r.task_id) === "unpaid";
export const isOutside = (r) => !r.project_id || r.project_id === NO_PROJECT || isLeaveTask(r.task_id) || isIdleTask(r.task_id);
export const itemOn = (x, ym) => x.from_ym <= ym && (!x.to_ym || x.to_ym >= ym);
/* chưa chạy SQL v13.92: mức phí chung cũ (v13.90) tạm chia đôi cho hai loại, giống hệt cách file SQL chép sang */
export const itemsOfOld = (list) => [...(list || [])].sort((a, b) => a.from_ym.localeCompare(b.from_ym)).flatMap((o, i, all) => {
  const half = Math.floor(Number(o.amount) / 2), next = all[i + 1]?.from_ym, x = { from_ym: o.from_ym, to_ym: next ? fmt(addDays(parseD(`${next}-01`), -1)).slice(0, 7) : null, project_id: null };
  return [{ ...x, id: `u${o.id}`, kind: "use", name: `${KINDS.use} (tạm chia đôi)`, amount: half }, { ...x, id: `c${o.id}`, kind: "coord", name: `${KINDS.coord} (tạm chia đôi)`, amount: Number(o.amount) - half }];
});

/* phần của tháng được tính phí chung: { part 0…1, from, to, over: tháng đã qua } */
export function monthPart(cfg, ym, firstDay, now = new Date()) {
  const h = cfg?.hours || {}, day = (d) => { const w = d.getDay(); return Number(w === 0 ? h.sun ?? 0 : w === 6 ? h.sat ?? 4 : h.weekday ?? 8) || 0; };
  const a = parseD(`${ym}-01`), z = lastOfMonth(a), today = fmt(now), start = fmt(mondayOf(parseD(firstDay))), last = fmt(addDays(mondayOf(now), -1));
  const over = fmt(z) < today; let all = 0, got = 0, from = "", to = "";
  for (let d = a; d <= z; d = addDays(d, 1)) { const s = fmt(d), x = day(d); all += x; if (s >= start && (over || s <= last)) { got += x; from = from || s; to = s; } }
  return { part: all ? got / all : 0, from, to, over };
}

/* số liệu chung theo tháng. rows = MỌI giờ đã gửi (mọi dự án); items = khoản phí; closes = bản chốt đang hiệu lực.
   months[ym]: H giờ dự án của nhóm, T tổng giờ công, fee phí chung, co phần công ty chịu, own tổng phí riêng, gap lệch (phải ≈ 0)
   projs[id][ym]: h giờ, d nhân công, ph giờ phối hợp, u / c / o phí từng loại. live = giờ, tiền theo bảng công hiện tại (khác projs khi tháng đã chốt) */
export function overheadBase({ cfg, rows, rates, items, closes = [], now = new Date() }) {
  const empById = new Map((cfg.employees || []).map((e) => [e.id, e])), taskById = new Map([...(cfg.tasks || []), ...LEAVE_TASKS, ...OT_TASKS].map((t) => [t.id, t]));
  const calc = costOfRow({ cfg, rates, empById, taskById }), inGroup = (id) => { const d = empById.get(id)?.dept; return !d || GROUP.depts.includes(d); };
  const months = {}, live = {}, weeks = new Map(), thisYm = fmt(now).slice(0, 7);
  let first = ""; for (const r of rows) if (!first || r.ngay < first) first = r.ngay;
  const monthOf = (ym) => months[ym] || (months[ym] = { ym, H: 0, T: 0, off: 0, offH: 0, miss: 0, other: 0, ppl: new Set() });
  const projOf = (id, ym) => { const P = live[id] || (live[id] = {}); return P[ym] || (P[ym] = { h: 0, gh: 0, d: 0, ph: 0, u: 0, c: 0, o: 0 }); };
  for (const r of rows) {
    const ym = r.ngay.slice(0, 7), c = calc(r), M = monthOf(ym), mine = inGroup(r.emp_id);
    if (!isOutside(r)) {
      const x = projOf(r.project_id, ym); x.h += c.h; x.d += c.cost || 0;
      if (mine) {
        x.gh += c.h; M.H += c.h; M.T += c.h;
        const k = `${ym}|${fmt(mondayOf(parseD(r.ngay)))}|${r.project_id}`, w = weeks.get(k) || { x, by: {} }; weeks.set(k, w); w.by[r.emp_id] = (w.by[r.emp_id] || 0) + c.h;
      }
    } else { if (isUnpaid(r)) continue; if (mine) { M.T += c.h; M.offH += c.h; M.off += c.cost || 0; } }
    if (mine) M.ppl.add(r.emp_id); else M.other += c.h;
    if (c.cost == null) M.miss += c.h;
  }
  for (const { x, by } of weeks.values()) { const v = Object.values(by); x.ph += v.reduce((a, b) => a + b, 0) - Math.max(...v); }
  /* phí riêng tính cả tháng không ai chấm giờ; phí chung tính cả tháng trống nằm giữa hai tháng có giờ */
  for (const o of items) if (o.kind === "own") for (const ym of ymsBetween(`${o.from_ym}-01`, `${o.to_ym && o.to_ym < thisYm ? o.to_ym : thisYm}-01`)) { monthOf(ym); projOf(o.project_id, ym).o += Number(o.amount); }
  if (first) for (const ym of ymsBetween(first, fmt(now))) monthOf(ym);
  for (const M of Object.values(months)) {
    const sum = (k) => items.reduce((a, x) => a + (x.kind === k && itemOn(x, M.ym) ? Number(x.amount) : 0), 0);
    Object.assign(M, first ? monthPart(cfg, M.ym, first, now) : { part: 0, from: "", to: "", over: M.ym < thisYm });
    M.people = M.ppl.size; delete M.ppl;
    const U = sum("use") * M.part, C = sum("coord") * M.part, k = M.T ? M.H / M.T : 0, P = Object.values(live).map((p) => p[M.ym]).filter(Boolean), W = P.reduce((a, x) => a + x.gh + x.ph, 0);
    for (const x of P) { x.u = M.T ? (U * x.gh) / M.T : 0; x.c = W ? (C * k * (x.gh + x.ph)) / W : 0; }
    M.fee = U + C; M.co = M.fee * (1 - k); M.own = P.reduce((a, x) => a + x.o, 0);
  }
  const projs = Object.fromEntries(Object.entries(live).map(([id, p]) => [id, { ...p }]));
  for (const z of closes) {
    const M = months[z.ym], keep = z.data.projs, lateH = Object.entries(live).reduce((a, [id, p]) => a + Math.abs((p[z.ym]?.h || 0) - (keep[id]?.h || 0)), 0) + Object.entries(keep).reduce((a, [id, x]) => a + (live[id]?.[z.ym] ? 0 : x.h), 0);
    months[z.ym] = { other: 0, ...z.data.month, ym: z.ym, over: true, closed: { by: z.closed_by_name || "", at: z.closed_at }, late: lateH, people: z.data.month.people ?? M?.people ?? 0 };
    for (const id in projs) delete projs[id][z.ym];
    for (const [id, x] of Object.entries(keep)) (projs[id] || (projs[id] = {}))[z.ym] = { ...x };
  }
  for (const id in projs) if (!Object.keys(projs[id]).length) delete projs[id];
  const list = Object.keys(months).sort().map((k) => months[k]).filter((M) => M.closed || M.T || M.other || M.fee || M.own);
  for (const M of list) M.gap = Object.values(projs).reduce((a, p) => { const x = p[M.ym]; return x ? a + x.u + x.c + x.o : a; }, 0) + M.co - M.fee - M.own;
  return { months, projs, live, list, items };
}
/* bản chốt của một tháng: đủ để dựng lại mọi con số mà không cần bảng công */
export function closeData(base, ym) {
  const { ym: _, over, closed, late, gap, ...month } = base.months[ym];   // eslint-disable-line no-unused-vars
  return { v: 1, month, projs: Object.fromEntries(Object.entries(base.projs).filter(([, p]) => p[ym]).map(([id, p]) => [id, p[ym]])),
    items: base.items.filter((x) => itemOn(x, ym)).map(({ kind, name, amount, project_id }) => ({ kind, name, amount: Number(amount), project_id })) };
}
/* đơn giá phí chung để báo giá: thu đủ CẢ phần công ty chịu. Ưu tiên tháng đã chốt → tháng đã qua → mọi tháng */
export function quoteRate(base) {
  const has = base.list.filter((M) => M.H > 0 && M.fee > 0), closed = has.filter((M) => M.closed), over = has.filter((M) => M.over), use = closed.length ? closed : over.length ? over : has;
  const H = use.reduce((a, M) => a + M.H, 0);
  return H ? { rate: use.reduce((a, M) => a + M.fee, 0) / H, yms: use.map((M) => M.ym), closed: closed.length > 0 } : null;
}

/* chi phí đầy đủ của một dự án. part = { "2026-11": { h, d } } → chỉ một phần (giai đoạn): phí chia theo tỷ lệ giờ của phần đó. ym → chỉ một tháng */
export function fullCost(id, base, { part = null, ym = "" } = {}) {
  const P = base.projs[id] || {}, L = base.live[id] || {};
  const list = Object.keys(P).filter((k) => (!ym || k === ym) && (!part || part[k])).sort().map((k) => {
    const x = P[k], l = L[k], M = base.months[k], q = part ? (l?.h ? part[k].h / l.h : 0) : 1, qd = part ? (l?.d ? part[k].d / l.d : 0) : 1;
    const y = { ym: k, h: x.h * q, share: M.H ? (x.gh * q) / M.H : 0, d: x.d * qd, u: x.u * q, c: x.c * q, o: x.o * q, part: M.part, from: M.from || "", to: M.to || "", closed: !!M.closed, late: M.closed ? (l?.h || 0) - x.h : 0 };
    y.v = y.u + y.c + y.o; y.t = y.d + y.v; return y;
  });
  const sum = list.reduce((a, x) => { for (const k in a) a[k] += x[k]; return a; }, { h: 0, d: 0, u: 0, c: 0, o: 0, v: 0, t: 0 });
  return { list, sum };
}
export const byMonthOf = (rows, calc) => { const o = {}; for (const r of rows) { const c = calc(r), k = r.ngay.slice(0, 7), x = o[k] || (o[k] = { h: 0, d: 0 }); x.h += c.h; x.d += c.cost || 0; } return o; };
const PARTS = [["d", "Nhân công trực tiếp", "#1b2a49"], ["u", KINDS.use, "#b9863f"], ["c", KINDS.coord, "#4f7f8f"], ["o", "Phí riêng", "#94a3b8"]];
/* các cột của mục chi phí đầy đủ: cột Phí riêng chỉ hiện khi có */
export const fullParts = (sum) => PARTS.filter(([k]) => k !== "o" || sum.o > 0);
const dm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
export const ymText = (ym) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
export function fullNotes(f) {
  const cut = f.list.filter((x) => x.part < 0.9995 && x.u + x.c > 0), open = f.list.filter((x) => !x.closed), late = f.list.filter((x) => Math.abs(x.late) > 0.01);
  return ["Phí chung chỉ gồm phần ứng với giờ dự án; phần ứng với giờ ngoài dự án (phép, trống việc, đào tạo, việc chung…) do công ty chịu.",
    "Chỗ ngồi & công cụ chia theo giờ dự án. Quản lý & điều phối chia theo giờ dự án + giờ phối hợp (giờ của dự án trong tuần trừ giờ của người làm nhiều nhất).",
    ...(cut.length ? [`Phí chung chỉ tính phần tháng đã có dữ liệu: ${cut.map((x) => `${dm(x.from)} – ${dm(x.to)}`).join(", ")}.`] : []),
    ...(open.length ? [`Tạm tính, tháng chưa chốt: ${open.map((x) => ymText(x.ym)).join(", ")}.`] : []),
    ...(late.length ? [`Giờ thay đổi sau khi chốt, chưa tính ở mục này: ${late.map((x) => ymText(x.ym)).join(", ")}.`] : [])];
}
