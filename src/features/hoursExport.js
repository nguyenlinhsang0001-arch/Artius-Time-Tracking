/* ARTIUS TIME v13.88 — DỮ LIỆU CHẤM CÔNG (một tháng hoặc toàn bộ): số liệu cho ma trận Tổng hợp trong app (HoursOverview) và file Excel.
     Sheet "Tổng hợp"          : ma trận dự án × nhân sự, lề phải + lề dưới theo kỳ. Ô chọn kỳ (C3): ma trận tính lại bằng công thức.
     Sheet "Chi tiết nhân sự"  : phòng ban › nhân sự › dự án, mỗi cột = một tháng. Có nút +/− của Excel; mở file thì dòng dự án đang thu gọn.
     Mỗi dự án một sheet       : xếp theo tổng giờ từ lớn đến nhỏ, đúng cấu trúc báo cáo dự án xuất từ Dashboard (hoursProjectSheet.js).
     Sheet "Ngoài dự án"       : nghỉ phép, tác vụ chung, trống việc… để tổng các sheet bằng đúng Tổng hợp.
     Sheet "Dữ liệu"           : bảng phẳng dự án · nhân sự · kỳ · giờ — nguồn công thức của Tổng hợp, dùng được cho PivotTable.
   Kỳ tự chọn theo độ dài dữ liệu: 1 tháng → tuần · ≤ 12 tháng → tháng · ≤ 36 tháng → quý · dài hơn → năm.
   Nguồn: artius_hours (bảng giờ phẳng), chỉ giờ ĐÃ GỬI. Quyền xem do RLS của bảng quyết định.
   Tăng ca = tác vụ khung OT; tên tác vụ lấy theo tác vụ được làm tăng ca (ot_for). */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { supabase } from "../storage.js";
import { currentUser } from "../auth.js";
import { costOfRow, levelTrail } from "../core/cost.js";
import { fmt, lastOfMonth, mondayOf, parseD, weeklyTarget } from "../core/date.jsx";
import { isUnpaid } from "../core/overhead.js";
import { LEAVE_TASKS, NO_PROJECT, OT_TASKS, empNameTag, isIdleTask, isLeaveTask, isOtId, roleTitle, taskText, IDLE_TASK } from "../core/domain.jsx";
import { H1, LINK, NUM, SUB, SUM, attachCharts, link, pName, patchSheet, r2 } from "./xlsxParts.js";
import { projSheet } from "./hoursProjectSheet.js";
import { outSheet } from "./hoursOutSheet.js";
import { loadDeadlineRevs } from "./deadlineStore.js";
import { loadRates } from "./levelRates.js";
import { loadOverheadBase } from "./overheadStore.js";
import { joinYears, normalizeYear } from "./planning/planCalc.js";
import { loadPlan } from "./planning/planStore.js";
import { shortNames } from "./report/reportHtml.js";
import { TD, TH, loadLib, makeGrid, st, toSheet } from "./report/reportXlsx.js";

const PAGE = 1000, OUT = NO_PROJECT, S_SUM = "Tổng hợp", S_EMP = "Chi tiết nhân sự", S_OUT = "Ngoài dự án", S_DATA = "Dữ liệu";
export const OUT_ID = OUT;
const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };

/* đọc hết các trang; order theo đúng khoá chính (thêm ngày đứng đầu) để trang sau không lặp / sót dòng */
export async function fetchHours(ym) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from("artius_hours").select("emp_id,ngay,project_id,phase_id,task_id,ot_for,vai_tro,cap_bac,gio").eq("da_gui", true).gt("gio", 0);
    if (ym) q = q.gte("ngay", `${ym}-01`).lte("ngay", fmt(lastOfMonth(parseD(`${ym}-01`))));
    const { data, error } = await q.order("ngay").order("emp_id").order("ym").order("row_no").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
  }
}

/* kỳ hiển thị ở ma trận: nhãn luôn có chữ đứng đầu để Excel không hiểu nhầm thành ngày */
function periodsOf(months, days) {
  const n = months.length;
  if (n <= 1) {
    const mons = [...new Set(days.map((x) => fmt(mondayOf(parseD(x)))))].sort();
    const at = new Map(mons.map((x, i) => [x, i]));
    return { unit: "tuần", labels: mons.map((x) => `Tuần ${x.slice(8, 10)}/${x.slice(5, 7)}`), short: mons.map((x) => `${x.slice(8, 10)}/${x.slice(5, 7)}`), of: (x) => at.get(fmt(mondayOf(parseD(x)))) };
  }
  const key = n <= 12 ? (ym) => `T${ym.slice(5, 7)}/${ym.slice(0, 4)}` : n <= 36 ? (ym) => `Q${Math.ceil(Number(ym.slice(5, 7)) / 3)}/${ym.slice(0, 4)}` : (ym) => `Năm ${ym.slice(0, 4)}`;
  const labels = [...new Set(months.map(key))], at = new Map(labels.map((x, i) => [x, i]));
  return { unit: n <= 12 ? "tháng" : n <= 36 ? "quý" : "năm", labels, short: labels.map((x) => x.replace("Năm ", "").replace(/\/20(\d\d)$/, "/$1")), of: (x) => at.get(key(x.slice(0, 7))) };
}

/* ─── tính ─────────────────────────────────────────────────────────────────
   onlyListed: tài khoản trưởng phòng — chỉ lấy người có trong danh sách của phòng, giống bảng công đang xem */
export function buildHours({ cfg, rows, onlyListed = false, rates = null }) {
  const empById = new Map((cfg.employees || []).map((e, i) => [e.id, { ...e, i }]));
  const projById = new Map((cfg.projects || []).map((p) => [p.id, p]));
  const taskById = new Map([IDLE_TASK, ...(cfg.tasks || []), ...LEAVE_TASKS, ...OT_TASKS].map((t) => [t.id, t]));
  const src = onlyListed ? rows.filter((r) => empById.has(r.emp_id)) : rows;
  const taskName = (id) => { const t = taskById.get(id); return t ? taskText(t) : id ? "(tác vụ đã xoá)" : ""; };
  const months = [];
  if (src.length) {
    let min = src[0].ngay, max = min;
    for (const r of src) { if (r.ngay < min) min = r.ngay; if (r.ngay > max) max = r.ngay; }
    for (let [y, m] = min.split("-").map(Number); `${y}-${String(m).padStart(2, "0")}` <= max.slice(0, 7);) { months.push(`${y}-${String(m).padStart(2, "0")}`); m += 1; if (m > 12) { m = 1; y += 1; } }
  }
  const calc = costOfRow({ cfg, rates, empById, taskById });   // v13.89: cấp tại ngày chấm + chi phí (cả giờ ngoài dự án; nghỉ không lương = 0)
  const per = periodsOf(months, src.map((r) => r.ngay));
  const projs = new Map(), emps = new Map();
  const node = (x) => ({ ...x, h: 0, ot: 0, cost: 0, m: {}, p: per.labels.map(() => 0) });   // m: theo tháng · p: theo kỳ
  const put = (n, ym, k, h, ot, cost) => { n.h += h; n.cost += cost; n.p[k] += h; add(n.m, ym, h); if (ot) n.ot += h; };
  const total = node({});
  for (const r of src) {
    const h = Number(r.gio), ym = r.ngay.slice(0, 7), k = per.of(r.ngay), ot = isOtId(r.task_id);
    const pid = !r.project_id || r.project_id === NO_PROJECT || isLeaveTask(r.task_id) || isIdleTask(r.task_id) ? OUT : r.project_id;
    const e = empById.get(r.emp_id);
    if (!projs.has(pid)) { const p = projById.get(pid); projs.set(pid, { ...node({ id: pid, code: p?.code || "", name: pid === OUT ? S_OUT : p?.name || "(dự án đã xoá)" }), people: new Map(), proj: p, w: {}, wc: {}, otCost: 0, miss: 0, tk: new Map(), rows: [] }); }   // w: tuần → giờ · tk: tác vụ (không gồm tăng ca) · rows: dòng gốc cho báo cáo dự án
    if (!emps.has(r.emp_id)) emps.set(r.emp_id, { ...node({ id: r.emp_id, code: e?.code || "", name: empNameTag(e), role: roleTitle(e?.role), dept: e?.dept || "", i: e ? e.i : 1e6 }), projs: new Map(), lv: [] });
    const P = projs.get(pid), E = emps.get(r.emp_id);
    if (!P.people.has(r.emp_id)) P.people.set(r.emp_id, { ...node({ id: r.emp_id }), lv: new Map() });
    if (!E.projs.has(pid)) E.projs.set(pid, node({ id: pid }));
    const c = calc(r), amt = isUnpaid(r) ? 0 : c.cost, cost = amt || 0, pe = P.people.get(r.emp_id);
    E.lv.push([r.ngay, c.level]);
    { const q = `${c.level}|${k}`, v = pe.lv.get(q) || { level: c.level, k, h: 0, ot: 0, cost: null }; v.h += h; if (ot) v.ot += h; if (amt != null) v.cost = (v.cost || 0) + amt; pe.lv.set(q, v); }
    for (const n of [total, P, E, P.people.get(r.emp_id), E.projs.get(pid)]) put(n, ym, k, h, ot, cost);
    P.rows.push(r); { const wk = fmt(mondayOf(parseD(r.ngay))); add(P.w, wk, h); add(P.wc, wk, cost); } if (amt == null) P.miss += h; if (ot) P.otCost += cost;
    if (!ot) { const t = P.tk.get(r.task_id) || { name: taskName(r.task_id), h: 0, cost: 0 }; t.h += h; t.cost += cost; P.tk.set(r.task_id, t); }
  }
  const byH = (a, b) => b.h - a.h;
  const list = [...projs.values()].filter((p) => p.id !== OUT).sort((a, b) => byH(a, b) || a.name.localeCompare(b.name, "vi"));
  if (projs.has(OUT)) list.push(projs.get(OUT));
  /* tên sheet: tối đa 31 ký tự, không chứa : \ / ? * [ ], không trùng (Excel không phân biệt hoa thường) */
  const used = new Set([S_SUM, S_EMP, S_OUT, S_DATA].map((s) => s.toLowerCase()));
  for (const p of list) {
    if (p.id === OUT) { p.sheet = S_OUT; continue; }
    const base = [p.code, p.name].filter(Boolean).join(" ").replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").replace(/^['\s]+|['\s]+$/g, "") || "Dự án";
    let s = base.slice(0, 31).trim();
    for (let k = 2; used.has(s.toLowerCase()); k++) { const suf = ` (${k})`; s = base.slice(0, 31 - suf.length).trim() + suf; }
    used.add(s.toLowerCase()); p.sheet = s;
  }
  /* cột nhân sự của ma trận: cùng vai trò đứng cạnh nhau (thứ tự vai trò ở Thiết lập); tên không trùng nhau vì công thức Excel dò theo tên */
  const rIdx = new Map((cfg.roles || []).map((x, i) => [x.id, i]));
  for (const e of emps.values()) { e.key = e.id; e.rid = empById.get(e.id)?.role || ""; }
  const cols = [...emps.values()].sort((a, b) => (rIdx.get(a.rid) ?? 999) - (rIdx.get(b.rid) ?? 999) || a.i - b.i || b.h - a.h);
  const sn = shortNames(cols.map((e) => ({ key: e.id, name: e.name.replace(/\s*\(.*\)$/, "") || e.name }))), uq = new Map();
  for (const e of cols) { e.short = sn.get(e.id); const n = (uq.get(e.name) || 0) + 1; uq.set(e.name, n); e.uname = n > 1 ? `${e.name} (${n})` : e.name; }
  /* phòng ban (thứ tự ở Thiết lập, chưa có phòng để cuối) › người cùng vai trò đứng cạnh nhau */
  const dIdx = new Map((cfg.depts || []).map((x, i) => [typeof x === "string" ? x : x?.id || x?.name, i])), byDept = new Map();
  for (const e of cols) { if (!byDept.has(e.dept)) byDept.set(e.dept, { ...node({ name: e.dept }), people: [] }); const g = byDept.get(e.dept); g.people.push(e); g.h += e.h; g.ot += e.ot; g.cost += e.cost; for (const [k, v] of Object.entries(e.m)) add(g.m, k, v); }
  const depts = [...byDept.values()].sort((a, b) => (!a.name) - (!b.name) || (dIdx.get(a.name) ?? 999) - (dIdx.get(b.name) ?? 999) || a.name.localeCompare(b.name, "vi"));
  const people = [...emps.values()];
  for (const e of people) e.level = levelTrail(e.lv);
  return { showCost: Array.isArray(rates) && rates.length > 0, months, per, cols, total, projs: list, projOf: projs, people, depts, empOf: emps };
}

/* ─── dựng sheet ──────────────────────────────────────────────────────────── */
const mLabel = (ym) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
/* các cột số: tháng… · Tổng (bỏ khi chỉ có 1 tháng) · Trong đó tăng ca */
const numHead = (d) => [...d.months.map(mLabel), ...(d.months.length > 1 ? ["Tổng"] : []), "Tăng ca", ...(d.showCost ? ["Chi phí (đ)"] : [])];
function numCells(g, r, c, d, n, s) {
  const cells = [...d.months.map((k) => [n.m[k]]), ...(d.months.length > 1 ? [[n.h, 1]] : []), [n.ot]];
  cells.forEach(([v, bold], i) => g.put(r, c + i, v ? r2(v) : "", st({ ...s, h: "right", ...(bold ? { b: true } : {}) }), v ? NUM : undefined));
  if (d.showCost) g.put(r, c + cells.length, n.cost ? Math.round(n.cost) : "", st({ ...s, h: "right" }), "#,##0");
}
const DEPT = { bg: "#1b2a49", c: "#ffffff", b: true }, LINE = { bb: ["thin", "#f1f5f9"] }, EMP = { bg: "#e8edf5", c: "#1b2a49", b: true };

function empSheet(X, d, note) {
  const g = makeGrid(), nh = numHead(d), C0 = 4, links = [];
  g.put(0, 0, "CHI TIẾT NHÂN SỰ", H1); g.height(0, 24);
  g.put(1, 0, note, SUB);
  let r = 3;
  ["Nhân sự", "Vai trò", "Cấp bậc", "Dự án"].forEach((h, i) => g.put(r, i, h, TH()));
  nh.forEach((h, i) => g.put(r, C0 + i, h, TH("right")));
  r++;
  const lv = [];   // [dòng, cấp nhóm] — 1 = nhân sự, 2 = dự án (thu gọn sẵn)
  for (const dp of d.depts) {
    g.put(r, 0, dp.name ? `PHÒNG ${dp.name.toUpperCase()}` : "CHƯA CÓ PHÒNG BAN", st(DEPT)); g.put(r, 1, `${dp.people.length} nhân sự`, st({ ...DEPT, b: false })); g.put(r, 2, "", st(DEPT)); g.put(r, 3, "", st(DEPT));
    numCells(g, r, C0, d, dp, DEPT); r++;
    for (const e of dp.people) {
      g.put(r, 0, `  ${e.name}`, st(EMP)); g.put(r, 1, e.role, st({ ...EMP, b: false })); g.put(r, 2, e.level || "Chưa có cấp", st({ ...EMP, b: false })); g.put(r, 3, `Cộng ${e.projs.size} mục`, st({ ...EMP, b: false }));
      numCells(g, r, C0, d, e, EMP); lv.push([r, 1]); r++;
      const mine = d.projs.filter((p) => e.projs.has(p.id)).sort((x, y) => (x.id === OUT) - (y.id === OUT) || e.projs.get(y.id).h - e.projs.get(x.id).h);
      for (const p of mine) {
        g.put(r, 0, `  ${e.name}`, TD({ c: "#94a3b8" })); g.put(r, 1, e.role, TD({ c: "#94a3b8" }));
        g.put(r, 2, e.level, TD({ c: "#94a3b8" })); g.put(r, 3, pName(p), TD({ c: LINK })); links.push([r, 3, p.sheet]);
        numCells(g, r, C0, d, e.projs.get(p.id), LINE); lv.push([r, 2]); r++;
      }
    }
  }
  g.put(r, 0, "Tổng cộng", st(SUM)); g.put(r, 1, "", st(SUM)); g.put(r, 2, "", st(SUM)); g.put(r, 3, "", st(SUM)); numCells(g, r, C0, d, d.total, SUM);
  const ws = toSheet(X, g, [26, 24, 14, 44, ...nh.map((h) => (/^Chi phí/.test(h) ? 18 : 10))]);
  links.forEach(([y, c, s]) => link(ws, X, y, c, s));
  lv.forEach(([y, n]) => { Object.assign(ws["!rows"][y], n === 2 ? { level: 2, hidden: true } : { level: 1 }); });
  return { ws, freeze: [4, 4], fold: lv.filter(([, n]) => n === 1).map(([y]) => y + 1) };
}

/* sheet "Dữ liệu": một dòng = dự án (hạng) × nhân sự × kỳ × cấp bậc (v13.89); cả hai lề lẫn ma trận của Tổng hợp cộng từ đây */
function dataSheet(X, d) {
  const g = makeGrid();
  const HD = ["Hạng dự án", "Dự án", "Nhân sự", "Vai trò", "Kỳ", "Giờ", "Cấp bậc", "Trong đó tăng ca", ...(d.showCost ? ["Chi phí (đ)"] : [])];   // cột A–F là nguồn công thức của Tổng hợp, không đổi chỗ
  HD.forEach((h, i) => g.put(0, i, h, TH([0, 5, 7, 8].includes(i) ? "right" : "left")));
  let r = 1; const L = TD(), R = TD({ h: "right" });
  d.projs.forEach((p, i) => d.cols.forEach((e) => [...(p.people.get(e.id)?.lv.values() || [])].sort((a, b) => a.k - b.k).forEach((v) => {
    g.put(r, 0, i + 1, R, NUM); g.put(r, 1, pName(p), L); g.put(r, 2, e.uname, L); g.put(r, 3, e.role, L); g.put(r, 4, d.per.labels[v.k], L); g.put(r, 5, r2(v.h), R, NUM); g.put(r, 6, v.level || "Chưa có cấp", L); g.put(r, 7, v.ot ? r2(v.ot) : "", R, NUM);
    if (d.showCost) g.put(r, 8, v.cost == null ? "" : Math.round(v.cost), R, "#,##0");
    r++;
  })));
  ["Danh sách kỳ", "Toàn bộ", ...d.per.labels].forEach((x, i) => g.put(i, 10, x, i ? L : TH()));   // nguồn của ô chọn kỳ
  const ws = toSheet(X, g, [12, 48, 28, 26, 14, 10, 14, 16, 16, 3, 14]);
  ws["!autofilter"] = { ref: `A1:${d.showCost ? "I" : "H"}${r}` };
  return { ws, freeze: [1, 0], rows: r };
}

/* sheet "Tổng hợp": cột A hạng · B dự án · nhân sự… · Tổng · % · các kỳ. Dòng 3 chọn kỳ. */
const Z = "General;-General;";   // số 0 để trống
function matrixSheet(X, d, note, nData) {
  const g = makeGrid(), N = d.cols.length, C0 = 2, CT = C0 + N + 1, CP = CT + 1, CK = CP + 2, K = d.per.labels.length, R0 = 6, P = d.projs.length;
  const A = (r, c) => X.utils.encode_cell({ r, c }), forms = [], links = [];
  const ab = (r, c) => A(r, c).replace(/([A-Z]+)(\d+)/, "$$$1$$$2"), rng = (c) => `'${S_DATA}'!$${c}$2:$${c}$${nData}`;
  const fx = (r, c, v, f, s, z = Z) => { g.put(r, c, r2(v), s, z); forms.push([r, c, f]); };
  g.put(0, 0, "ARTIUS · TỔNG HỢP CHẤM CÔNG", H1); g.height(0, 24);
  g.put(1, 0, note, SUB);
  const SEL = ab(2, 2), ALL = "Toàn bộ", crit = `IF(${SEL}="${ALL}","*",${SEL})`;
  g.box(2, 0, 2, 1, `Chọn ${d.per.unit} để xem ▸`, st({ b: true, h: "right" }));
  g.box(2, 2, 2, 4, ALL, st({ b: true, c: "#1b2a49", bg: "#fdf3d7", h: "center", bb: ["medium", "#b9863f"] })); g.height(2, 20);
  /* tiêu đề: tên đầy đủ (nghiêng 60 độ) + mã vai trò */
  const V = { ...st({ b: true, h: "center" }), alignment: { textRotation: 60, horizontal: "center", vertical: "bottom" } };
  g.height(4, 118); g.put(4, 1, "", st());
  g.put(5, 0, "#", TH("center")); g.put(5, 1, "Dự án", TH());
  d.cols.forEach((e, j) => { g.put(4, C0 + j, e.uname, V); g.put(5, C0 + j, e.rid, { ...TH("center"), font: { ...TH().font, sz: 7 } }); });
  g.put(5, CT, "Tổng", TH("right")); g.put(5, CP, "%", TH("right"));
  d.per.short.forEach((x, k) => g.put(5, CK + k, x, TH("right")));
  const cell = st({ h: "center", bw: 1 }), bold = TD({ h: "right", b: true }), rt = TD({ h: "right" });
  d.projs.forEach((p, i) => {
    const r = R0 + i;
    g.put(r, 0, i + 1, TD({ h: "center", c: "#94a3b8" }), NUM); g.put(r, 1, pName(p), TD({ c: LINK })); links.push([r, 1, p.sheet]);
    d.cols.forEach((e, j) => fx(r, C0 + j, p.people.get(e.id)?.h || 0, `SUMIFS(${rng("F")},${rng("A")},$A${r + 1},${rng("C")},${A(4, C0 + j).replace(/(\d+)/, "$$$1")},${rng("E")},${crit})`, cell));
    fx(r, CT, p.h, `SUM(${A(r, C0)}:${A(r, C0 + N - 1)})`, bold);
    g.put(r, CP, p.h / d.total.h, rt, "0%"); forms.push([r, CP, `IF(${ab(R0 + P, CT)}=0,0,${A(r, CT)}/${ab(R0 + P, CT)})`]);
    p.p.forEach((v, k) => g.put(r, CK + k, r2(v), cell, Z));
  });
  const T = R0 + P, S0 = st({ ...SUM, h: "center" }), SR = st({ ...SUM, h: "right" });
  g.put(T, 0, "", S0); g.put(T, 1, "Tổng", st(SUM));
  d.cols.forEach((e, j) => fx(T, C0 + j, e.h, `SUM(${A(R0, C0 + j)}:${A(T - 1, C0 + j)})`, S0));
  fx(T, CT, d.total.h, `SUM(${A(R0, CT)}:${A(T - 1, CT)})`, SR); g.put(T, CP, 1, SR, "0%"); forms.push([T, CP, `IF(${A(T, CT)}=0,0,1)`]);
  d.total.p.forEach((v, k) => g.put(T, CK + k, r2(v), S0, Z));
  /* lề dưới: nhân sự × kỳ (không đổi theo ô chọn) */
  const B0 = T + 3;
  g.put(B0 - 1, 1, `Nhân sự theo ${d.per.unit}`, TH()); for (let c = C0; c <= CT; c++) if (c !== CT - 1) g.put(B0 - 1, c, "", TH());
  d.per.labels.forEach((x, k) => {
    g.put(B0 + k, 1, x, TD()); d.cols.forEach((e, j) => g.put(B0 + k, C0 + j, r2(e.p[k]), cell, Z)); g.put(B0 + k, CT, r2(d.total.p[k]), bold, Z);
  });
  const ws = toSheet(X, g, [5, 50, ...d.cols.map(() => 7), 2, 12, 6, 2, ...d.per.labels.map(() => 8)]);
  forms.forEach(([r, c, f]) => { ws[A(r, c)].f = f; });
  links.forEach(([y, c, s]) => link(ws, X, y, c, s));
  /* màu đậm nhạt (tự đổi theo số) + thanh ở cột Tổng + danh sách chọn kỳ: thư viện không ghi được nên chèn XML */
  let pr = 0;
  const scale = (r1, c1, r3, c2, col) => (r3 < r1 ? "" : `<conditionalFormatting sqref="${A(r1, c1)}:${A(r3, c2)}"><cfRule type="colorScale" priority="${++pr}"><colorScale><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FFFFFFFF"/><color rgb="FF${col}"/></colorScale></cfRule></conditionalFormatting>`);
  const real = d.projs.filter((p) => p.id !== OUT).length, last = R0 + real - 1, ce = C0 + N - 1;
  const cf = scale(R0, C0, last, ce, "7C9BD1") + (real < P ? scale(R0 + real, C0, T - 1, ce, "B4BAC4") : "")
    + scale(R0, CK, last, CK + K - 1, "7FBFA6") + (real < P ? scale(R0 + real, CK, T - 1, CK + K - 1, "B4BAC4") : "") + scale(B0, C0, B0 + K - 1, ce, "7FBFA6")
    + `<conditionalFormatting sqref="${A(R0, CT)}:${A(T - 1, CT)}"><cfRule type="dataBar" priority="${++pr}"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FFAFC1E4"/></dataBar></cfRule></conditionalFormatting>`;
  const dv = `<dataValidations count="1"><dataValidation type="list" allowBlank="0" showErrorMessage="1" errorTitle="Kỳ không có" error="Chọn một mục trong danh sách." sqref="C3"><formula1>'${S_DATA}'!$K$2:$K$${K + 2}</formula1></dataValidation></dataValidations>`;
  return { ws, freeze: [R0, 2], extra: cf + dv };
}

/* ─── xuất ────────────────────────────────────────────────────────────────── */
export async function hoursWorkbook({ cfg, rows, ym = null, onlyListed = false, plan = null, y0 = 0, nY = 0, unsent = [], revs = null, rates = null, base = null, me = "", now = new Date() }) {
  const d = buildHours({ cfg, rows, onlyListed, rates });
  if (!d.months.length) return null;
  const X = await loadLib(), wb = X.utils.book_new();
  const span = d.months.length > 1 ? `${mLabel(d.months[0])} – ${mLabel(d.months[d.months.length - 1])}` : mLabel(d.months[0]);
  const note = `${span} · ${r2(d.total.h)} h đã gửi · ${d.people.length} nhân sự · ${d.projs.filter((p) => p.id !== OUT).length} dự án · xuất ngày ${now.toLocaleDateString("vi-VN")}`;
  const ctx = { cfg, plan, y0, nY, unsent, revs, rates, base, me, onlyListed, std: weeklyTarget(cfg.hours) || 44, ym, now, span };
  const data = dataSheet(X, d);
  const sheets = [[S_SUM, matrixSheet(X, d, note, data.rows)], [S_EMP, empSheet(X, d, note)], ...d.projs.map((p) => [p.sheet, p.id === OUT ? outSheet(X, d, p, ctx, S_SUM) : projSheet(X, p, ctx, S_SUM)]), [S_DATA, data]];
  sheets.forEach(([n, s]) => X.utils.book_append_sheet(wb, s.ws, n));
  const files = unzipSync(new Uint8Array(X.write(wb, { bookType: "xlsx", type: "array", compression: true })));
  sheets.forEach(([, s], i) => { const k = `xl/worksheets/sheet${i + 1}.xml`; files[k] = strToU8(patchSheet(strFromU8(files[k]), s)); });
  let nc = 0;
  sheets.forEach(([, s], i) => { if (s.charts) nc = attachCharts(files, i + 1, nc, s.charts, s.ext, strToU8, strFromU8); });
  const name = `ARTIUS_cham-cong_${ym || `toan-bo_${d.months[0]}_den_${d.months[d.months.length - 1]}`}.xlsx`;
  return { name, bytes: zipSync(files, { level: 6 }), data: d };
}

async function fetchUnsent() {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("artius_hours").select("emp_id,project_id,phase_id,gio").eq("da_gui", false).gt("gio", 0).order("emp_id").order("ym").order("row_no").order("ngay").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
  }
}

export async function downloadHours({ cfg, ym, onlyListed }) {
  let me = ""; try { me = (await currentUser())?.username || ""; } catch { me = ""; }
  const rows = await fetchHours(ym);
  /* kế hoạch (cả dự án): đọc thêm năm trước như biểu đồ Dashboard. Trưởng phòng chỉ thấy giờ phòng mình nên không so với kế hoạch cả dự án. */
  let plan = null, y0 = 0, nY = 0;
  if (rows.length && !onlyListed) {
    y0 = Number(rows[0].ngay.slice(0, 4)) - 1; nY = Math.max(Number(rows[rows.length - 1].ngay.slice(0, 4)), new Date().getFullYear()) - y0 + 1;
    try { plan = joinYears(await Promise.all(Array.from({ length: nY }, (_, i) => loadPlan(y0 + i).then((x) => normalizeYear(x, y0 + i)).catch((e) => { if (!i) return {}; throw e; })))); } catch { plan = null; }
  }
  /* như báo cáo dự án: giờ đã chấm chưa gửi (chỉ để ghi chú "chưa tính") và lịch sử đổi hạn; đọc lỗi thì bỏ qua, file vẫn ra */
  const [unsent, revs] = rows.length && !ym && !onlyListed ? await Promise.all([fetchUnsent().catch(() => []), loadDeadlineRevs().catch(() => null)]) : [[], null];
  const rates = rows.length && !onlyListed ? await loadRates() : null;   // trưởng phòng không thấy đơn giá / chi phí
  const base = rates?.length ? await loadOverheadBase(cfg, { rates, rows: ym ? null : rows }) : null;   // v13.90: một tháng vẫn đọc mọi giờ để biết ngày chấm đầu tiên
  const w = await hoursWorkbook({ cfg, rates, base, ym, onlyListed, rows, plan, y0, nY, unsent, revs, me });
  if (!w) return null;
  const url = URL.createObjectURL(new Blob([w.bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a"); a.href = url; a.download = w.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return w.name;
}
