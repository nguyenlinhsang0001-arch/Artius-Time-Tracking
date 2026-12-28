/* ARTIUS TIME v13.89 — PHẦN DÙNG CHUNG để dựng sheet Excel của báo cáo: định dạng ô, lưới ô, xếp khối vào lưới cột chung, tỉ lệ in, đầu trang.
   Sheet báo cáo một dự án dựng ở features/hoursProjectSheet.js (một bản duy nhất cho Dashboard và file dữ liệu chấm công);
   file Excel của nút ở Dashboard: report/reportBook.js. Thư viện: xlsx-js-style (SheetJS + định dạng ô), chỉ tải khi bấm xuất. */
import { ddmmyyyy } from "../../core/schedule.js";
import { statusOf } from "./reportHtml.js";

let MOD = null;
export const loadLib = async () => MOD || (MOD = await import("xlsx-js-style").then((m) => m.default || m));

/* ─── định dạng ───────────────────────────────────────────────────────────── */
const FONT = "Segoe UI";
const hx = (c) => String(c).replace("#", "").toUpperCase();
const ddmm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");

export function st({ sz = 9, b = false, c = "0F172A", bg = null, h = "left", wrap = false, i = false, bt = null, bb = null, bw = null } = {}) {
  const s = { font: { name: FONT, sz, bold: b, italic: i, color: { rgb: hx(c) } }, alignment: { horizontal: h, vertical: "center", wrapText: wrap } };
  if (bg) s.fill = { patternType: "solid", fgColor: { rgb: hx(bg) } };
  const border = {};
  if (bt) border.top = { style: bt[0], color: { rgb: hx(bt[1]) } };
  if (bb) border.bottom = { style: bb[0], color: { rgb: hx(bb[1]) } };
  if (bw) ["top", "bottom", "left", "right"].forEach((k) => { border[k] = { style: "thin", color: { rgb: "FFFFFF" } }; });
  if (Object.keys(border).length) s.border = border;
  return s;
}
export const TH = (h = "left") => st({ sz: 8, b: true, c: "#64748b", h, bb: ["medium", "#1b2a49"] });
export const TD = (o = {}) => st({ bb: ["thin", "#f1f5f9"], ...o });

/* lưới ô: put(r, c, giá trị, style, định dạng số) — số giữ là số */
export function makeGrid() {
  const cells = new Map(), merges = [], heights = {}, charts = [], bands = new Map();   // bands: hàng tiêu đề mục → cột cuối
  let maxR = 0, maxC = 0;
  const put = (r, c, v, s, z) => { cells.set(`${r},${c}`, { v, s, z }); if (r > maxR) maxR = r; if (c > maxC) maxC = c; };
  const merge = (r, c, r2, c2) => { if (r2 > r || c2 > c) merges.push({ s: { r, c }, e: { r: r2, c: c2 } }); };
  /* điền cả vùng gộp bằng cùng style (để nền / viền phủ hết vùng) */
  const box = (r, c, r2, c2, v, s, z) => { for (let y = r; y <= r2; y++) for (let x = c; x <= c2; x++) put(y, x, y === r && x === c ? v : "", s, y === r && x === c ? z : undefined); merge(r, c, r2, c2); };
  const height = (r, h) => { heights[r] = h; };
  return { put, merge, box, height, cells, merges, heights, charts, bands, get maxR() { return maxR; }, get maxC() { return maxC; } };
}

export function toSheet(X, g, widths) {
  const ws = {};
  for (const [k, cell] of g.cells) {
    const [r, c] = k.split(",").map(Number);
    const v = cell.v;
    const o = typeof v === "number" && Number.isFinite(v) ? { t: "n", v } : { t: "s", v: v == null ? "" : String(v) };
    if (cell.s) o.s = { ...cell.s, ...(cell.z ? { numFmt: cell.z } : {}) };
    else if (cell.z) o.z = cell.z;
    ws[X.utils.encode_cell({ r, c })] = o;
  }
  ws["!ref"] = X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, g.maxR), c: Math.max(0, g.maxC) } });
  ws["!merges"] = g.merges;
  ws["!cols"] = widths.map((w) => ({ wch: w }));
  ws["!rows"] = Array.from({ length: g.maxR + 1 }, (_, r) => (g.heights[r] ? { hpt: g.heights[r] } : { hpt: 15 }));
  ws["!margins"] = { left: 0.43, right: 0.43, top: 0.35, bottom: 0.47, header: 0.2, footer: 0.2 };
  return ws;
}

/* lưới cột chung (đơn vị: ký tự) */
export const WA = 6, WB = 38, WN = 8;
export const RSPAN = [3, 2, 2, 1, 1, 2, 1, 1];   // khối 1, nửa phải: 8 cột chiếm bấy nhiêu cột chung

/* xếp các khối { g, spans } từ trên xuống vào một lưới; spans[c] = số cột chung mà cột c của khối chiếm (mặc định 1) */
export function stack(blocks) {
  const G = makeGrid(), starts = [];
  const maps = blocks.map(({ g, spans }) => { const a = [0]; for (let c = 0; c <= g.maxC; c++) a.push(a[c] + (spans[c] || 1)); return a; });
  const last = Math.max(...maps.map((a) => a[a.length - 1])) - 1;
  let top = 0;
  blocks.forEach(({ g }, k) => {
    const at = maps[k], inMerge = new Set(), lastC = Math.max(0, ...g.bands.values());
    starts.push(top);
    for (const { s, e } of g.merges) {
      for (let y = s.r; y <= e.r; y++) for (let x = s.c; x <= e.c; x++) inMerge.add(`${y},${x}`);
      const wide = g.bands.get(s.r) === lastC && e.c === lastC;   // dải tiêu đề chạm mép phải của khối → kéo tới mép phải cả sheet
      G.merge(top + s.r, at[s.c], top + e.r, wide ? last : at[e.c + 1] - 1);
      if (wide) for (let x = at[e.c + 1]; x <= last; x++) G.put(top + s.r, x, "", g.cells.get(`${s.r},${s.c}`).s);
    }
    for (const [key, cell] of g.cells) {
      const [y, x] = key.split(",").map(Number);
      for (let q = at[x]; q < at[x + 1]; q++) G.put(top + y, q, q === at[x] ? cell.v : "", cell.s, q === at[x] ? cell.z : undefined);
      if (!inMerge.has(key)) G.merge(top + y, at[x], top + y, at[x + 1] - 1);
    }
    for (const c of g.charts) G.charts.push({ ...c, r: top + c.r, c0: at[c.c0], c1: at[c.c1 + 1] - 1 });   // chỗ đặt biểu đồ 
    for (const [y, h] of Object.entries(g.heights)) G.height(top + Number(y), h);
    top += g.maxR + 3;   // 2 dòng trống giữa các khối
  });
  return { G, starts, widths: [WA, WB, ...Array(Math.max(0, last - 1)).fill(WN)] };
}
/* tỉ lệ in: vừa bề ngang A4 ngang và mỗi khối vừa 1 trang; không nhỏ hơn 40% (khối quá dài thì tràn trang).
   Phải đặt scale chứ không dùng "Fit to" vì Excel bỏ qua ngắt trang thủ công khi bật Fit to. */
export function printScale({ G, starts, widths }) {
  const wPt = widths.reduce((a, w) => a + (w * 7 + 5) * 0.75, 0);
  const hPt = starts.map((a, i) => { let h = 0; for (let y = a; y < (starts[i + 1] ?? G.maxR + 1); y++) h += G.heights[y] || 15; return h; });
  return Math.max(40, Math.min(100, Math.floor(92 * Math.min(780 / wPt, ...hPt.map((h) => 536 / h)))));
}

/* đầu trang giống PDF: dòng nhãn teal, tên dự án, phạm vi; bên phải trạng thái + giờ xuất */
export function header(g, m, W, big) {
  const p = m.focus, s = p ? statusOf(p, m.thisToday) : null;
  const scopeTxt = m.scope ? `Giai đoạn ${m.scope} · ${m.phases.find((x) => x.id === m.scope)?.name || ""}` : "Cả dự án";
  const R = Math.max(3, W - 4);
  g.box(0, 0, 0, R - 1, "ARTIUS · BÁO CÁO TÌNH TRẠNG DỰ ÁN", st({ sz: 8, b: true, c: "#1b2a49" }));
  g.box(1, 0, 1, R - 1, `${m.project.code ? `${m.project.code} · ` : ""}${m.project.name}`, st({ sz: big ? 16 : 13, b: true }));
  g.height(1, big ? 24 : 20);
  g.box(2, 0, 2, R - 1, `Phạm vi: ${scopeTxt} · ${m.people.length} nhân sự · ${m.tasks.length} tác vụ · dữ liệu ${ddmm(m.firstDay)} – ${m.lastDay ? ddmmyyyy(m.lastDay) : ""}`, st({ c: "#64748b" }));
  if (s) g.box(0, R, 0, W, `${s[0].toUpperCase()} · ${p.id}`, st({ sz: 8, b: true, c: s[1], bg: s[2], h: "center" }));
  g.box(1, R, 1, W, `Xuất lúc ${m.stamp}${m.me ? ` · người xuất: ${m.me}` : ""}`, st({ sz: 8, c: "#64748b", h: "right" }));
  for (let c = 0; c <= W; c++) { const k = g.cells.get(`2,${c}`); g.put(2, c, k ? k.v : "", { ...(k?.s || st()), border: { bottom: { style: "medium", color: { rgb: "0F172A" } } } }, k?.z); }
}
/* số mục: chữ số trong vòng tròn đặc (❶–❿, U+2776…277F) màu teal — Excel không vẽ được hình, đây là cách gần nhất với kiểu A của PDF */
const DOT = (k) => String.fromCodePoint(Number(k) > 10 ? 0x24e0 + Number(k) : 0x2775 + Number(k));
export const title = (g, r, c, c2, k, text) => {
  g.box(r, c, r, c2, `${DOT(k)}  ${text}`, st({ sz: 11, b: true, bg: "#eef2f8", bb: ["medium", "#1b2a49"] }));
  g.height(r, 21); g.bands.set(r, c2); return r + 1;
};
