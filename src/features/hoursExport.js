/* ARTIUS TIME v13.86 — XUẤT DỮ LIỆU CHẤM CÔNG (một tháng hoặc toàn bộ) ra Excel.
     Sheet "Tổng hợp"      : mỗi dòng = nhân sự + dự án, mỗi cột = một tháng; mỗi người có dòng cộng. Bên phải: danh mục dự án có link.
     Mỗi dự án một sheet   : xếp theo tổng giờ từ lớn đến nhỏ. Trên: tổng từng người theo tháng. Dưới: chi tiết từng ngày (có bộ lọc).
     Sheet "Ngoài dự án"   : nghỉ phép, tác vụ chung, trống việc… để tổng các sheet bằng đúng Tổng hợp.
   Nguồn: artius_hours (bảng giờ phẳng), chỉ giờ ĐÃ GỬI. Quyền xem do RLS của bảng quyết định.
   Tăng ca = tác vụ khung OT; tên tác vụ lấy theo tác vụ được làm tăng ca (ot_for). */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { supabase } from "../storage.js";
import { DOW, fmt, lastOfMonth, parseD } from "../core/date.jsx";
import { LEAVE_TASKS, NO_PROJECT, OT_TASKS, empNameTag, isIdleTask, isLeaveTask, isOtId, otText, phaseLabel, roleTitle, taskText, IDLE_TASK } from "../core/domain.jsx";
import { TD, TH, loadLib, makeGrid, st, toSheet } from "./report/reportXlsx.js";

const PAGE = 1000, OUT = NO_PROJECT, S_SUM = "Tổng hợp", S_OUT = "Ngoài dự án";
const r2 = (h) => Math.round((Number(h) || 0) * 100) / 100;
const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };

/* đọc hết các trang; order theo đúng khoá chính (thêm ngày đứng đầu) để trang sau không lặp / sót dòng */
export async function fetchHours(ym) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from("artius_hours").select("emp_id,ngay,project_id,phase_id,task_id,ot_for,vai_tro,gio").eq("da_gui", true).gt("gio", 0);
    if (ym) q = q.gte("ngay", `${ym}-01`).lte("ngay", fmt(lastOfMonth(parseD(`${ym}-01`))));
    const { data, error } = await q.order("ngay").order("emp_id").order("ym").order("row_no").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
  }
}

/* ─── tính ─────────────────────────────────────────────────────────────────
   onlyListed: tài khoản trưởng phòng — chỉ lấy người có trong danh sách của phòng, giống bảng công đang xem */
export function buildHours({ cfg, rows, onlyListed = false }) {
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
  const projs = new Map(), emps = new Map();
  const node = (x) => ({ ...x, h: 0, ot: 0, m: {} });
  const put = (n, ym, h, ot) => { n.h += h; add(n.m, ym, h); if (ot) n.ot += h; };
  const total = node({});
  for (const r of src) {
    const h = Number(r.gio), ym = r.ngay.slice(0, 7), ot = isOtId(r.task_id);
    const pid = !r.project_id || r.project_id === NO_PROJECT || isLeaveTask(r.task_id) || isIdleTask(r.task_id) ? OUT : r.project_id;
    const e = empById.get(r.emp_id);
    if (!projs.has(pid)) { const p = projById.get(pid); projs.set(pid, { ...node({ id: pid, code: p?.code || "", name: pid === OUT ? S_OUT : p?.name || "(dự án đã xoá)" }), people: new Map(), rows: [] }); }
    if (!emps.has(r.emp_id)) emps.set(r.emp_id, { ...node({ id: r.emp_id, code: e?.code || "", name: empNameTag(e), role: roleTitle(e?.role), i: e ? e.i : 1e6 }), projs: new Map() });
    const P = projs.get(pid), E = emps.get(r.emp_id);
    if (!P.people.has(r.emp_id)) P.people.set(r.emp_id, node({ id: r.emp_id }));
    if (!E.projs.has(pid)) E.projs.set(pid, node({ id: pid }));
    for (const n of [total, P, E, P.people.get(r.emp_id), E.projs.get(pid)]) put(n, ym, h, ot);
    const band = ot ? otText(taskById.get(r.task_id)) : "";
    P.rows.push({ name: E.name, i: E.i, role: roleTitle(r.vai_tro) || E.role, phase: pid === OUT ? "" : phaseLabel(r.phase_id), ngay: r.ngay, h, ot,
      task: ot ? [taskName(r.ot_for), band && `OT ${band}`].filter(Boolean).join(" · ") : taskName(r.task_id) });
  }
  const byH = (a, b) => b.h - a.h;
  const list = [...projs.values()].filter((p) => p.id !== OUT).sort((a, b) => byH(a, b) || a.name.localeCompare(b.name, "vi"));
  if (projs.has(OUT)) list.push(projs.get(OUT));
  /* tên sheet: tối đa 31 ký tự, không chứa : \ / ? * [ ], không trùng (Excel không phân biệt hoa thường) */
  const used = new Set([S_SUM, S_OUT].map((s) => s.toLowerCase()));
  for (const p of list) {
    if (p.id === OUT) { p.sheet = S_OUT; continue; }
    const base = [p.code, p.name].filter(Boolean).join(" ").replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").replace(/^['\s]+|['\s]+$/g, "") || "Dự án";
    let s = base.slice(0, 31).trim();
    for (let k = 2; used.has(s.toLowerCase()); k++) { const suf = ` (${k})`; s = base.slice(0, 31 - suf.length).trim() + suf; }
    used.add(s.toLowerCase()); p.sheet = s;
  }
  const people = [...emps.values()].sort((a, b) => a.i - b.i || a.name.localeCompare(b.name, "vi"));
  for (const p of list) p.rows.sort((a, b) => a.ngay.localeCompare(b.ngay) || a.i - b.i);
  return { months, total, projs: list, projOf: projs, people, empOf: emps };
}

/* ─── dựng sheet ──────────────────────────────────────────────────────────── */
const NUM = "General", LINK = "#2f4b7c";
const mLabel = (ym) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
const serial = (s) => Math.round((Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5);   // ngày thật của Excel
const link = (ws, X, r, c, sheet) => { ws[X.utils.encode_cell({ r, c })].l = { Target: `#'${sheet.replace(/'/g, "''")}'!A1`, Tooltip: sheet }; };
const pName = (p) => (p.code ? `${p.code} · ${p.name}` : p.name);
/* các cột số: tháng… · Tổng (bỏ khi chỉ có 1 tháng) · Trong đó tăng ca */
const numHead = (d) => [...d.months.map(mLabel), ...(d.months.length > 1 ? ["Tổng"] : []), "Tăng ca"];
function numCells(g, r, c, d, n, s) {
  const cells = [...d.months.map((k) => [n.m[k]]), ...(d.months.length > 1 ? [[n.h, 1]] : []), [n.ot]];
  cells.forEach(([v, bold], i) => g.put(r, c + i, v ? r2(v) : "", st({ ...s, h: "right", ...(bold ? { b: true } : {}) }), v ? NUM : undefined));
}
const LINE = { bb: ["thin", "#f1f5f9"] }, EMP = { bg: "#e8edf5", c: "#1b2a49", b: true }, SUM = { b: true, bt: ["medium", "#1b2a49"] };
const H1 = st({ sz: 14, b: true }), SUB = st({ c: "#64748b" });

function sumSheet(X, d, note) {
  const g = makeGrid(), nh = numHead(d), C0 = 3, IX = C0 + nh.length + 1, links = [];
  g.put(0, 0, "ARTIUS · DỮ LIỆU CHẤM CÔNG", H1); g.height(0, 24);
  g.put(1, 0, note, SUB);
  let r = 3;
  ["Nhân sự", "Vai trò", "Dự án"].forEach((h, i) => g.put(r, i, h, TH()));
  nh.forEach((h, i) => g.put(r, C0 + i, h, TH("right")));
  ["Danh mục dự án", "Số người", "Tổng giờ"].forEach((h, i) => g.put(r, IX + i, h, TH(i ? "right" : "left")));
  d.projs.forEach((p, i) => {
    const y = r + 1 + i;
    g.put(y, IX, pName(p), TD({ c: LINK })); links.push([y, IX, p.sheet]);
    g.put(y, IX + 1, p.people.size, TD({ h: "right" }), NUM); g.put(y, IX + 2, r2(p.h), TD({ h: "right", b: true }), NUM);
  });
  r++;
  for (const e of d.people) {
    g.put(r, 0, e.name, st(EMP)); g.put(r, 1, e.role, st({ ...EMP, b: false })); g.put(r, 2, `Cộng ${e.projs.size} mục`, st({ ...EMP, b: false }));
    numCells(g, r, C0, d, e, EMP); r++;
    const mine = d.projs.filter((p) => e.projs.has(p.id)).sort((a, b) => (a.id === OUT) - (b.id === OUT) || e.projs.get(b.id).h - e.projs.get(a.id).h);
    for (const p of mine) {
      g.put(r, 0, e.name, TD({ c: "#94a3b8" })); g.put(r, 1, e.role, TD({ c: "#94a3b8" }));
      g.put(r, 2, pName(p), TD({ c: LINK })); links.push([r, 2, p.sheet]);
      numCells(g, r, C0, d, e.projs.get(p.id), LINE); r++;
    }
  }
  g.put(r, 0, "Tổng cộng", st(SUM)); g.put(r, 1, "", st(SUM)); g.put(r, 2, "", st(SUM)); numCells(g, r, C0, d, d.total, SUM);
  const ws = toSheet(X, g, [26, 24, 44, ...nh.map(() => 10), 3, 44, 9, 10]);
  links.forEach(([y, c, s]) => link(ws, X, y, c, s));
  return { ws, freeze: [4, 3] };
}

function projSheet(X, d, p) {
  const g = makeGrid(), nh = numHead(d);
  g.put(0, 0, pName(p), H1); g.height(0, 24);
  g.put(1, 0, `${r2(p.h)} h · tăng ca ${r2(p.ot)} h · ${p.people.size} nhân sự`, SUB);
  g.put(2, 0, `← ${S_SUM}`, st({ c: LINK }));
  let r = 4;
  g.put(r, 0, "Nhân sự", TH()); g.box(r, 1, r, 3, "Vai trò", TH()); nh.forEach((h, i) => g.put(r, 4 + i, h, TH("right"))); r++;
  for (const n of [...p.people.values()].sort((a, b) => b.h - a.h)) {
    const e = d.empOf.get(n.id);
    g.put(r, 0, e.name, TD({ b: true })); g.box(r, 1, r, 3, e.role, TD({ c: "#64748b" })); numCells(g, r, 4, d, n, LINE); r++;
  }
  g.put(r, 0, "Tổng", st(SUM)); g.box(r, 1, r, 3, "", st(SUM)); numCells(g, r, 4, d, p, SUM); r += 3;
  const hr = r;
  ["Nhân sự", "Vai trò", "Giai đoạn", "Tác vụ", "Ngày", "Thứ", "Giờ thường", "Tăng ca"].forEach((h, i) => g.put(r, i, h, TH(i > 3 ? "right" : "left"))); r++;
  const L = TD(), R = TD({ h: "right" });   // dùng chung một style cho mọi dòng chi tiết (file nhẹ)
  for (const x of p.rows) {
    g.put(r, 0, x.name, L); g.put(r, 1, x.role, L); g.put(r, 2, x.phase, L); g.put(r, 3, x.task, L);
    g.put(r, 4, serial(x.ngay), R, "dd/mm/yyyy"); g.put(r, 5, DOW[(parseD(x.ngay).getDay() + 6) % 7], R);
    g.put(r, 6, x.ot ? "" : r2(x.h), R, x.ot ? undefined : NUM); g.put(r, 7, x.ot ? r2(x.h) : "", R, x.ot ? NUM : undefined); r++;
  }
  const ws = toSheet(X, g, [26, 24, 18, 48, ...Array(Math.max(4, nh.length)).fill(11)]);
  link(ws, X, 2, 0, S_SUM);
  ws["!autofilter"] = { ref: X.utils.encode_range({ s: { r: hr, c: 0 }, e: { r: r - 1, c: 7 } }) };
  return { ws, freeze: [3, 1] };
}

/* ẩn đường lưới, cố định dòng / cột đầu, in A4 ngang vừa bề ngang */
const colName = (c) => { let s = ""; for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
function patch(xml, [fr, fc]) {
  const view = `<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="${fc}" ySplit="${fr}" topLeftCell="${colName(fc)}${fr + 1}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight"/></sheetView></sheetViews>`;
  let x = xml.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, view);
  if (!/<sheetPr[\s>/]/.test(x)) x = x.replace(/(<worksheet[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>');
  return x.replace(/(<pageMargins[^>]*\/>)/, '$1<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>');
}

/* ─── xuất ────────────────────────────────────────────────────────────────── */
export async function hoursWorkbook({ cfg, rows, ym = null, onlyListed = false, now = new Date() }) {
  const d = buildHours({ cfg, rows, onlyListed });
  if (!d.months.length) return null;
  const X = await loadLib(), wb = X.utils.book_new();
  const span = d.months.length > 1 ? `${mLabel(d.months[0])} – ${mLabel(d.months[d.months.length - 1])}` : mLabel(d.months[0]);
  const note = `${span} · ${r2(d.total.h)} h đã gửi · ${d.people.length} nhân sự · ${d.projs.filter((p) => p.id !== OUT).length} dự án · xuất ngày ${now.toLocaleDateString("vi-VN")}`;
  const sheets = [[S_SUM, sumSheet(X, d, note)], ...d.projs.map((p) => [p.sheet, projSheet(X, d, p)])];
  sheets.forEach(([n, s]) => X.utils.book_append_sheet(wb, s.ws, n));
  const files = unzipSync(new Uint8Array(X.write(wb, { bookType: "xlsx", type: "array", compression: true })));
  sheets.forEach(([, s], i) => { const k = `xl/worksheets/sheet${i + 1}.xml`; files[k] = strToU8(patch(strFromU8(files[k]), s.freeze)); });
  const name = `ARTIUS_cham-cong_${ym || `toan-bo_${d.months[0]}_den_${d.months[d.months.length - 1]}`}.xlsx`;
  return { name, bytes: zipSync(files, { level: 6 }), data: d };
}

export async function downloadHours({ cfg, ym, onlyListed }) {
  const w = await hoursWorkbook({ cfg, ym, onlyListed, rows: await fetchHours(ym) });
  if (!w) return null;
  const url = URL.createObjectURL(new Blob([w.bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a"); a.href = url; a.download = w.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return w.name;
}
