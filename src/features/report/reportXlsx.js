/* ARTIUS TIME v13.85 — XUẤT EXCEL BÁO CÁO MỘT DỰ ÁN, cùng số liệu với bản PDF (reportHtml), TẤT CẢ TRONG 1 SHEET "Báo cáo", xếp dọc:
     khối 1 = trang 1 PDF (đầu trang, 4 ô chỉ số, mục 1–3 bên trái, các mục còn lại tới 6 bên phải)
     khối 2 = trang 2 (mục 7 giờ theo kỳ, mục 8 nhân sự theo kỳ; kỳ = tuần / tháng / quý)
     khối 3 = trang 3 (mục 9 tác vụ × nhân sự, mục 10 tăng ca)
   Mỗi khối dựng trên lưới riêng rồi stack() đặt vào lưới cột CHUNG: A hạng · B tên · C… cột số rộng đều; cột cần rộng hơn thì gộp nhiều cột chung.
   Ô số là số thật. Biểu đồ cột không có trong Excel (bảng số vẫn đủ); thanh tiến độ vẽ bằng ký tự █.
   Thư viện: xlsx-js-style (SheetJS + định dạng ô), chỉ tải khi bấm xuất. Sau khi ghi, sửa XML sheet (fflate) để có:
   in A4 ngang, mỗi khối một trang, ẩn đường lưới, cố định tên dự án, chân trang có số trang. */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { ddmmyyyy } from "../../core/schedule.js";
import { burnListTitle, burnTitle, planName, insights, otLevel, prepareReport, shortNames, statusOf } from "./reportHtml.js";
import { reportFileName } from "./reportName.js";

let MOD = null;
export const loadLib = async () => MOD || (MOD = await import("xlsx-js-style").then((m) => m.default || m));

/* ─── định dạng ───────────────────────────────────────────────────────────── */
const FONT = "Segoe UI";
const hx = (c) => String(c).replace("#", "").toUpperCase();
const r1 = (h) => Math.round((Number(h) || 0) * 10) / 10;
const ddmm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
const strip = (h) => String(h).replace(/<[^>]+>/g, "").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const blend = (a) => { const t = [47, 75, 124], v = t.map((x) => Math.round(255 + (x - 255) * a)); return v.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase(); };
const NUM = "General", SGN = "+General;-General;0", PCT = "0%", PCT1 = "0.0%";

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
const NOTE = st({ sz: 8, c: "#64748b", wrap: true, i: true });
const textBar = (frac, n = 12) => { const k = Math.max(0, Math.min(n, Math.round((frac || 0) * n))); return "█".repeat(k) + "░".repeat(n - k); };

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
    for (const c of g.charts) G.charts.push({ ...c, r: top + c.r, c0: at[c.c0], c1: at[c.c1 + 1] - 1 });   // chỗ đặt biểu đồ (chỉ sheet dự án của file chấm công dùng)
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
const DOT = (k) => String.fromCodePoint(0x2775 + Number(k));
export const title = (g, r, c, c2, k, text) => {
  g.box(r, c, r, c2, `${DOT(k)}  ${text}`, st({ sz: 11, b: true, bg: "#eef2f8", bb: ["medium", "#1b2a49"] }));
  g.height(r, 21); g.bands.set(r, c2); return r + 1;
};

/* ─── khối 1: tổng quan ──────────────────────────────────────────────────── */
function block1(m) {
  const nRev = Array.isArray(m.revs) && m.revs.length ? 1 : 0;   // có lịch sử đổi hạn → mục 3, các mục bên phải lùi 1
  const g = makeGrid(), today = m.thisToday, p = m.focus;
  const n = m.weekLabels.length, LW = Math.max(n, 10);   // trái: cột 0 = nhãn, 1..n = tuần (tối thiểu 10 cột cho phần chữ)
  const RC = LW + 2, RW = 8;                        // phải: bắt đầu sau một cột trống
  const W = RC + RW - 1;
  header(g, m, W, true);
  if (m.unsentH) g.box(3, 0, 3, W, `${r1(m.unsentH)} h của ${m.unsentPeople} người đã chấm nhưng chưa gửi — chưa tính`, st({ c: "#8a5a1f" }));

  /* 4 ô chỉ số */
  const used = m.scope ? p?.used || 0 : m.total, budget = m.budget;
  const sOf = p ? statusOf(p, today) : ["", "#64748b"];
  const runOut = p && p.rate && p.budget && p.budget - p.used > 0 ? Math.round(((p.budget - p.used) / p.rate) * 7) : null;
  const otp = (m.ot / (m.total || 1)) * 100, [otTxt, otCol] = otLevel(otp);
  const kpis = [
    [`GIỜ ĐÃ DÙNG${m.scope ? ` · ${m.scope}` : ""}`, `${r1(used)} / ${budget ? `${r1(budget)} h` : "— h"}`, used > (budget || Infinity) ? "#9a3b3b" : "#0f172a",
      `${budget ? `${Math.round((used / budget) * 100)}% dự kiến · ` : "chưa đặt giờ dự kiến · "}${sOf[0]}${budget ? `  ${textBar(used / budget, 10)}` : ""}`],
    [`CÒN LẠI${p ? ` · ${p.id}` : ""}`, p && p.budget ? `${r1(p.budget - p.used)} h` : "—", p && p.budget && p.budget - p.used < 0 ? "#9a3b3b" : "#0f172a",
      `${runOut != null ? `≈ ${runOut} ngày theo nhịp ${r1(p.rate)} h/tuần` : p?.rate ? `nhịp ${r1(p.rate)} h/tuần` : "chưa đủ dữ liệu nhịp"} · ${p?.deadline ? `hạn ${ddmmyyyy(p.deadline)}${p.fc ? (p.deadline < today ? " · quá hạn" : p.fc.gap > 0 ? ` · thiếu ~${r1(p.fc.gap)} h` : " · đủ giờ") : ""}` : "chưa đặt hạn"}`],
    ["SO VỚI KẾ HOẠCH", m.hasPlan && m.nPastWeeks ? `${m.actualDone - m.planDone > 0 ? "+" : ""}${r1(m.actualDone - m.planDone)} h (${m.actualDone >= m.planDone ? "+" : "−"}${m.planDone ? Math.round((Math.abs(m.actualDone - m.planDone) / m.planDone) * 100) : 0}%)` : "—",
      m.hasPlan && m.nPastWeeks ? (m.actualDone > m.planDone ? "#9a3b3b" : "#2f6f55") : "#94a3b8",
      m.hasPlan && m.nPastWeeks ? `thực tế ${r1(m.actualDone)} / kế hoạch ${r1(m.planDone)} h sau ${m.nPastWeeks} tuần` : "chưa có kế hoạch cho dự án"],
    ["TĂNG CA", `${r1(m.ot)} h  ${m.total ? Math.round(otp) : 0}%`, "#0f172a", `${otTxt} (0–15%)`],
  ];
  /* 4 ô chia đều theo ĐỘ RỘNG thật (cột đầu rộng hơn các cột số) */
  const cw = [WA + WB, ...Array(LW + 1).fill(WN), ...RSPAN.map((x) => x * WN)], sumW = cw.reduce((a, x) => a + x, 0);
  const cutAt = (f) => { let a = 0, c = 0; while (c < cw.length && a + cw[c] / 2 < sumW * f) a += cw[c++]; return c; };
  const cuts = [0, cutAt(0.25), cutAt(0.5), cutAt(0.75), W + 1];
  kpis.forEach(([l, v, col, s], i) => {
    const c = cuts[i], c2 = cuts[i + 1] - 1 - (i < 3 ? 1 : 0);
    const bd = { left: { style: "thin", color: { rgb: "E2E8F0" } }, right: { style: "thin", color: { rgb: "E2E8F0" } } };
    g.box(5, c, 5, c2, l, { ...st({ sz: 8, b: true, c: "#64748b" }), border: { ...bd, top: { style: "thin", color: { rgb: "E2E8F0" } } } });
    g.box(6, c, 6, c2, v, { ...st({ sz: 14, b: true, c: col }), border: bd });
    g.box(7, c, 7, c2, s, { ...st({ sz: 8, c: i === 3 ? otCol : "#64748b", wrap: true }), border: { ...bd, bottom: { style: "thin", color: { rgb: "E2E8F0" } } } });
  });
  g.height(6, 22); g.height(7, 24);

  /* trái — 1 giờ theo tuần (bảng số), 2 nhận định, 6 lịch sử đổi hạn */
  let r = 9;
  r = title(g, r, 0, LW, "1", `Giờ theo tuần${m.hasPlan ? " — thực tế so với kế hoạch" : ""}`);
  g.put(r, 0, "", TH());
  m.weekLabels.forEach((w, i) => g.put(r, 1 + i, w, TH("center")));
  r++;
  g.put(r, 0, "Thực tế", TD({ sz: 8 }));
  m.weekRows.actual.forEach((v, i) => g.put(r, 1 + i, r1(v), TD({ b: true, h: "center", bg: i === 0 && m.earlier ? "#e8edf5" : null }), NUM));
  r++;
  if (m.hasPlan) {
    g.put(r, 0, "Kế hoạch", TD({ sz: 8, c: "#6b7f99" }));
    m.weekRows.plan.forEach((v, i) => g.put(r, 1 + i, r1(v), TD({ h: "center", c: "#6b7f99" }), NUM));
    r++;
    g.put(r, 0, "Chênh lũy kế", TD({ sz: 8 }));
    m.weekRows.cum.forEach((v, i) => g.put(r, 1 + i, v == null ? "·" : r1(v), TD({ b: true, h: "center", c: v == null ? "#94a3b8" : v > 0 ? "#9a3b3b" : "#2f6f55" }), v == null ? undefined : SGN));
    r++;
  }
  if (m.earlier) { g.box(r, 0, r, LW, `"Trước đó" = gộp các tuần trước ${m.weekLabels[1]}.`, NOTE); r++; }
  r++;
  r = title(g, r, 0, LW, "2", "Nhận định chính");
  insights(m).slice(0, 7).forEach((x, i) => {
    const t = strip(x);
    g.box(r, 0, r, LW, `${i + 1}. ${t}`, st({ wrap: true, c: /^Quá hạn|Vượt định mức/.test(t) ? "#9a3b3b" : "#0f172a" }));
    g.height(r, Math.max(15, Math.ceil(t.length / (WA + WB + LW * WN)) * 13));
    r++;
  });
  if (Array.isArray(m.revs) && m.revs.length) {
    r++;
    r = title(g, r, 0, LW, "3", `Lịch sử đổi hạn (${m.revs.length} lần)`);
    { const half = Math.max(2, Math.floor(LW / 2));
      g.put(r, 0, "Ngày đổi", TH()); g.put(r, 1, "GĐ", TH()); g.box(r, 2, r, Math.min(half + 1, LW), "Hạn cũ → Hạn mới", TH());
      if (half + 2 <= LW) g.box(r, half + 2, r, LW, "Lý do · Người đổi", TH());
      r++; }
    m.revs.slice(0, 4).forEach((x) => {
      const half = Math.max(2, Math.floor(LW / 2));
      g.put(r, 0, ddmmyyyy(String(x.at).slice(0, 10)), TD({ c: "#64748b" }));
      g.put(r, 1, x.phaseId, TD({ b: true }));
      g.box(r, 2, r, Math.min(half + 1, LW), `${x.oldDate ? ddmmyyyy(x.oldDate) : "—"} → ${x.newDate ? ddmmyyyy(x.newDate) : "bỏ hạn"}`, TD());
      if (half + 2 <= LW) g.box(r, half + 2, r, LW, `${x.reason || "không ghi lý do"}${x.by ? ` · ${x.by}` : ""}`, TD({ c: x.reason ? "#0f172a" : "#64748b" }));
      r++;
    });
    if (m.revs.length > 4) { g.box(r, 0, r, LW, `+ ${m.revs.length - 4} lần trước đó.`, NOTE); r++; }
  }

  /* phải — 3 giai đoạn, 4 phòng ban & bộ phận, 5 tác vụ theo nhóm */
  let q = 9;
  q = title(g, q, RC, W, String(nRev + 3), "Giai đoạn");
  ["Giai đoạn", "Trạng thái", "", "Đã dùng", "Dự kiến", "Hạn", "Thời gian", "Giờ"].forEach((h, i) => g.put(q, RC + i, h, TH(i >= 3 ? "right" : "left")));
  q++;
  const phShown = m.phases.filter((x) => x.used || x.budget || x.deadline);
  for (const x of phShown) {
    const s = statusOf(x, today);
    g.put(q, RC, `${x.id} ${x.name}${x.open ? " · mở" : ""}`, TD({ b: false }));
    g.put(q, RC + 1, s[0], TD({ sz: 8, b: true, c: s[1], bg: s[2], h: "center" }));
    g.put(q, RC + 2, x.budget ? textBar(x.used / x.budget, 10) : "", TD({ sz: 7, c: s[1] }));
    g.put(q, RC + 3, r1(x.used), TD({ h: "right" }), NUM);
    g.put(q, RC + 4, x.budget ? r1(x.budget) : "—", TD({ h: "right" }), NUM);
    const late = x.deadline && x.open && x.deadline < today;
    g.put(q, RC + 5, x.deadline ? `${ddmmyyyy(x.deadline)}${late ? ` (quá ${Math.round((new Date(today) - new Date(x.deadline)) / 864e5)} ngày)` : ""}` : "—", TD({ h: "right", c: late ? "#9a3b3b" : "#0f172a" }));
    const ok = x.pctTime != null && x.pctUsed != null;
    g.put(q, RC + 6, ok ? Math.min(100, Math.max(0, x.pctTime)) / 100 : "—", TD({ h: "right" }), ok ? PCT : undefined);
    g.put(q, RC + 7, ok ? x.pctUsed / 100 : "—", TD({ h: "right" }), ok ? PCT : undefined);
    q++;
  }
  q += 1;


  q = title(g, q, RC, W, String(nRev + 4), "Phòng ban & bộ phận");
  const showQ = m.teams.some((t) => t.quota != null);
  const dh = ["Phòng ban › Bộ phận", "Người", "Giờ", "%", ...(m.hasPlan ? ["K.hoạch", "Chênh"] : []), ...(showQ ? ["Đ.mức"] : []), "T.ca"];
  dh.forEach((h, i) => g.put(q, RC + i, h, TH(i ? "right" : "left")));
  q++;
  const DK = { bg: "#1b2a49", c: "#ffffff", b: true };
  for (const d of m.depts) {
    let c = RC;
    g.put(q, c++, `PHÒNG ${d.name.toUpperCase()}`, st(DK));
    g.put(q, c++, d.teams.reduce((a, t) => a + t.mem.length, 0), st({ ...DK, h: "right" }), NUM);
    g.put(q, c++, r1(d.h), st({ ...DK, h: "right" }), NUM);
    g.put(q, c++, d.h / (m.total || 1), st({ ...DK, h: "right" }), PCT);
    if (m.hasPlan) {
      g.put(q, c++, r1(d.teams.reduce((a, t) => a + (t.plan || 0), 0)), st({ ...DK, h: "right" }), NUM);
      g.put(q, c++, r1(d.teams.reduce((a, t) => a + t.actualDone - (t.plan || 0), 0)), st({ ...DK, h: "right" }), SGN);
    }
    if (showQ) g.put(q, c++, "", st(DK));
    g.put(q, c++, r1(d.ot), st({ ...DK, h: "right" }), NUM);
    q++;
    for (const t of d.teams) {
      const sh = t.h / (m.total || 1), qo = t.quota != null && Math.round(sh * 100) > t.quota;
      c = RC;
      g.put(q, c++, `■ ${t.name}`, { ...TD(), font: { name: FONT, sz: 9, color: { rgb: hx(t.color[0]) } } });
      g.put(q, c++, t.mem.length, TD({ h: "right" }), NUM);
      g.put(q, c++, r1(t.h), TD({ h: "right", b: true }), NUM);
      g.put(q, c++, sh, TD({ h: "right" }), PCT);
      if (m.hasPlan) {
        g.put(q, c++, r1(t.plan || 0), TD({ h: "right" }), NUM);
        g.put(q, c++, r1(t.actualDone - (t.plan || 0)), TD({ h: "right", c: t.actualDone > (t.plan || 0) ? "#9a3b3b" : "#2f6f55" }), SGN);
      }
      if (showQ) g.put(q, c++, t.quota != null ? `${t.quota}%${qo ? " ▲" : ""}` : "—", TD({ h: "right", c: qo ? "#9a3b3b" : "#0f172a" }));
      g.put(q, c++, t.ot ? r1(t.ot) : "—", TD({ h: "right" }), t.ot ? NUM : undefined);
      q++;
    }
  }
  q += 1;
  q = title(g, q, RC, W, String(nRev + 5), "Tác vụ theo nhóm");
  const gmax = Math.max(1, ...m.groups.map((x) => x.h));
  const grow = (name, nTxt, h, frac, col) => {
    g.box(q, RC, q, RC + 1, name, TD());
    g.put(q, RC + 2, nTxt, TD({ c: "#64748b", h: "right" }));
    g.box(q, RC + 3, q, RC + 4, frac == null ? "" : textBar(frac, 14), TD({ sz: 7, c: col }));
    g.put(q, RC + 5, r1(h), TD({ h: "right", b: true }), NUM);
    g.put(q, RC + 6, h / (m.total || 1), TD({ h: "right" }), PCT);
    q++;
  };
  m.groups.slice(0, 7).forEach((x) => grow(x.name, `${x.n} tác vụ`, x.h, x.h / gmax, "#2f4b7c"));
  const gRest = m.groups.slice(7);
  if (gRest.length) grow(`${gRest.length} nhóm khác`, `${gRest.reduce((a, x) => a + x.n, 0)} tác vụ`, gRest.reduce((a, x) => a + x.h, 0), null, "#94a3b8");
  if (m.ot) grow("Tăng ca", `${m.bands.length} khung giờ`, m.ot, m.ot / gmax, "#94a3b8");

  return { g, spans: [2, ...Array(LW + 1).fill(1), ...RSPAN] };
}

/* ─── khối 2: giờ theo kỳ (mục 7) + nhân sự theo kỳ (mục 8) — kỳ = tuần / tháng / quý, phủ cả dự án ─ */
function block2(m) {
  const L = m.per.labels, n = L.length, U = m.per.unit;
  const g = makeGrid();
  const C = { tot: n + 1, pp: n + 2, pt: n + 3 };   // không còn cột Tăng ca / Tác vụ chính (tăng ca xem mục 10)
  const W = C.pt;
  let r = 0;
  /* mục 7 — giờ lũy kế so với kế hoạch (số liệu của biểu đồ đường trong PDF) + chênh theo bộ phận */
  const b = m.burn, cmp = b.teams[0]?.k != null, dc = (v) => (v > 0 ? "#9a3b3b" : "#2f6f55");
  r = title(g, r, 0, W, "7", burnTitle(m));
  g.put(r, 0, "Giờ lũy kế", TH());
  L.forEach((w, i) => g.put(r, 1 + i, w, TH("center")));
  r++;
  const cumRow = (name, a, s, z) => { g.put(r, 0, name, TD({ c: s.c })); a.forEach((v, i) => g.put(r, 1 + i, r1(v), TD({ h: "center", ...s, ...(s.of ? { c: s.of(v) } : {}) }), z)); r++; };
  cumRow("Thực tế", b.act, { b: true }, NUM);
  if (b.plan) { cumRow(planName(m), b.plan, { c: "#6b7f99" }, NUM); cumRow("Chênh", b.act.map((v, i) => v - b.plan[i]), { b: true, of: dc }, SGN); }
  if (b.budget || b.fc) { g.box(r, 0, r, W, [b.budget ? `Giờ dự kiến ${r1(b.budget)} h` : "", b.fc ? `Dự báo tới hạn ${ddmm(b.fc.day)}: ~${Math.round(b.fc.h)} h (nhịp 4 tuần)` : ""].filter(Boolean).join(" · "), st({ c: "#64748b" })); r++; }
  r++;
  g.put(r, 0, burnListTitle(m), TH()); (cmp ? ["Thực tế", "K.hoạch", "Chênh"] : ["Giờ"]).forEach((h, i) => g.put(r, 1 + i, h, TH("center"))); r++;
  for (const t of b.teams) {
    g.put(r, 0, t.name, TD()); g.put(r, 1, r1(t.a), TD({ h: "center" }), NUM);
    if (cmp) { g.put(r, 2, r1(t.k), TD({ h: "center", c: "#6b7f99" }), NUM); g.put(r, 3, r1(t.d), TD({ h: "center", b: true, c: dc(t.d) }), SGN); }
    r++;
  }
  r += 2;
  r = title(g, r, 0, W, "8", `Nhân sự theo ${U}`);
  g.put(r, 0, "", TH());
  L.forEach((w, i) => g.put(r, 1 + i, w, TH("center")));
  [["Tổng", C.tot], ["% dự án", C.pp], ["% bộ phận", C.pt]].forEach(([h, c]) => g.put(r, c, h, TH("right")));
  r++;
  const vmax = Math.max(1, ...m.people.flatMap((p) => p.per));
  const DK = { bg: "#1b2a49", c: "#ffffff", b: true };
  for (const d of m.depts) {
    g.put(r, 0, `PHÒNG ${d.name.toUpperCase()}`, st(DK));
    d.teams.reduce((acc, t) => acc.map((v, i) => v + t.per[i]), Array(n).fill(0)).forEach((v, i) => g.put(r, 1 + i, r1(v), st({ ...DK, h: "center", bw: 1 }), NUM));
    g.put(r, C.tot, r1(d.h), st({ ...DK, h: "right" }), NUM);
    g.put(r, C.pp, d.h / (m.total || 1), st({ ...DK, h: "right" }), PCT);
    g.put(r, C.pt, "", st(DK));
    r++;
    for (const t of d.teams) {
      const [c, bg] = t.color, TS = { bg, c, b: true };
      g.put(r, 0, t.name, st(TS));
      t.per.forEach((v, i) => g.put(r, 1 + i, v ? r1(v) : "·", st({ ...TS, h: "center", bw: 1 }), v ? NUM : undefined));
      g.put(r, C.tot, r1(t.h), st({ ...TS, h: "right" }), NUM);
      g.put(r, C.pp, t.h / (m.total || 1), st({ ...TS, h: "right" }), PCT);
      g.put(r, C.pt, "", st(TS));
      r++;
      for (const p of t.mem) {
        g.put(r, 0, `   ${p.name}`, TD({ b: false }));
        p.per.forEach((v, i) => {
          const a = v ? 0.08 + 0.82 * Math.min(1, v / vmax) : 0;
          g.put(r, 1 + i, v ? r1(v) : "·", st({ h: "center", bw: 1, bg: v ? blend(a) : null, c: !v ? "#cbd5e1" : a > 0.5 ? "#ffffff" : "#0f172a" }), v ? NUM : undefined);
        });
        g.put(r, C.tot, r1(p.h), TD({ h: "right", b: true }), NUM);
        g.put(r, C.pp, p.h / (m.total || 1), TD({ h: "right" }), PCT);
        g.put(r, C.pt, p.h / (t.h || 1), TD({ h: "right", c: "#64748b" }), PCT);
        r++;
      }
    }
  }

  return { g, spans: [2] };
}

/* mục 10 — tăng ca gộp, cuối khối 3 (cột 0–1 = nhân sự, 2 = bộ phận, 3–7 = tác vụ, rồi từng khung OT, tổng) */
function otBlock(g, r, W, m) {
  if (m.ot) {
    r += 2;
    const pc = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
    /* mục 10 — tăng ca gộp: Nhân sự / Bộ phận / Tác vụ / OT1 / OT2 … / Tổng */
    r = title(g, r, 0, W, "10", `Tăng ca · ${r1(m.ot)} h (${pc(m.ot, m.total)})`);
    const TC0 = 3, TC1 = 7, bc = (i) => TC1 + 1 + i * 2, tc = TC1 + 1 + m.bands.length * 2;
    g.box(r, 0, r, 1, "Nhân sự", TH());
    g.put(r, 2, "Bộ phận", TH());
    g.box(r, TC0, r, TC1, "Tác vụ", TH());
    m.bands.forEach((b, i) => g.box(r, bc(i), r, bc(i) + 1, `OT${i + 1} (${b.label})`, TH("right")));
    g.box(r, tc, r, tc + 1, "Tổng", TH("right"));
    r++;
    for (const p of m.otPeople) {
      const r0 = r;
      for (const o of p.rows) {
        g.box(r, TC0, r, TC1, o.name, TD());
        m.bands.forEach((b, i) => g.box(r, bc(i), r, bc(i) + 1, o.b[b.k] ? r1(o.b[b.k]) : "—", TD({ h: "right" }), o.b[b.k] ? NUM : undefined));
        g.box(r, tc, r, tc + 1, r1(o.h), TD({ h: "right", b: true }), NUM);
        r++;
      }
      g.box(r0, 0, r - 1, 1, p.name, { ...TD({ b: true }), alignment: { vertical: "top", wrapText: true } });
      g.box(r0, 2, r - 1, 2, p.team, { ...TD(), alignment: { vertical: "top" } });
    }
    const sum = st({ b: true, bt: ["medium", "#1b2a49"], h: "right" });
    g.box(r, 0, r, TC1, "Tổng", { ...sum, alignment: { horizontal: "left", vertical: "center" } });
    m.bands.forEach((b, i) => g.box(r, bc(i), r, bc(i) + 1, r1(m.otByTask.reduce((a, o) => a + (o.b[b.k] || 0), 0)), sum, NUM));
    g.box(r, tc, r, tc + 1, r1(m.ot), sum, NUM);
  }
  return r;
}

/* ─── khối 3: tác vụ × nhân sự ───────────────────────────────────────────── */
function block3(m) {
  const g = makeGrid();
  const byPerson = m.people.length <= 12;
  const cols = byPerson ? m.people.map((p) => ({ key: p.key, get: (tid) => p.tasks[tid] || 0, total: p.h, ot: p.ot }))
    : m.teams.map((t) => ({ key: t.id, get: (tid) => t.mem.reduce((a, p) => a + (p.tasks[tid] || 0), 0), total: t.h, ot: t.ot }));
  const sn = shortNames(m.people);
  const N = cols.length, CT = 2 + N, CP = CT + 1, CB = CT + 2, W = CB;
  let r = 0;
  r = title(g, r, 0, W, "9", `Tác vụ × ${byPerson ? "nhân sự" : "bộ phận"} (giờ)`);
  if (byPerson) {
    let c = 2;
    g.put(r, 0, "", st()); g.put(r, 1, "", st());
    for (const t of m.teams) { g.box(r, c, r, c + t.mem.length - 1, t.id, st({ sz: 8, b: true, c: t.color[0], bg: t.color[1], h: "center", bw: 1 })); c += t.mem.length; }
    r++;
  }
  g.put(r, 0, "", TH("center"));
  g.put(r, 1, "", TH());
  cols.forEach((c, i) => {
    const s = TH("center"); s.font.color = { rgb: "334155" };
    if (!byPerson) s.fill = { patternType: "solid", fgColor: { rgb: hx(m.teams.find((t) => t.id === c.key).color[1]) } };
    g.put(r, 2 + i, byPerson ? sn.get(c.key) : c.key, s);
  });
  g.put(r, CT, "Tổng", TH("right")); g.put(r, CP, "%", TH("right")); g.put(r, CB, "", TH());
  r++;
  const vmax = Math.max(1, ...m.tasks.flatMap((t) => cols.map((c) => c.get(t.id))));
  const tmax = Math.max(1, ...m.tasks.map((t) => t.h));
  const GR = { bg: "#f1f5f9", b: true, bt: ["thin", "#cbd5e1"] };
  for (const gr of m.groups) {
    const ts = m.tasks.filter((t) => t.group === gr.name);
    g.put(r, 0, "", st(GR));
    g.put(r, 1, `${gr.name} · ${ts.length} tác vụ`, st(GR));
    cols.forEach((c, i) => { const s = ts.reduce((a, t) => a + c.get(t.id), 0); g.put(r, 2 + i, s ? r1(s) : "·", st({ ...GR, h: "center" }), s ? NUM : undefined); });
    g.put(r, CT, r1(gr.h), st({ ...GR, h: "right" }), NUM);
    g.put(r, CP, gr.h / (m.total || 1), st({ ...GR, h: "right" }), PCT);
    g.put(r, CB, "", st(GR));
    r++;
    for (const t of ts) {
      g.put(r, 0, t.rank, TD({ h: "center", b: t.rank <= 10, c: t.rank <= 10 ? "#334155" : "#94a3b8" }), NUM);
      g.put(r, 1, `   ${t.name}`, TD());
      cols.forEach((c, i) => {
        const v = c.get(t.id), a = v ? 0.08 + 0.82 * Math.min(1, v / vmax) : 0;
        g.put(r, 2 + i, v ? r1(v) : "·", st({ sz: 8.5, h: "center", bw: 1, bg: v ? blend(a) : null, c: !v ? "#cbd5e1" : a > 0.5 ? "#ffffff" : "#0f172a" }), v ? NUM : undefined);
      });
      g.put(r, CT, r1(t.h), TD({ h: "right", b: true }), NUM);
      g.put(r, CP, t.h / (m.total || 1), TD({ h: "right" }), t.h / (m.total || 1) < 0.1 ? PCT1 : PCT);
      g.put(r, CB, textBar(t.h / tmax, 10), TD({ sz: 7, c: t.rank <= 10 ? "#2f4b7c" : "#94a3b8" }));
      r++;
    }
  }
  if (m.ot) {
    g.put(r, 0, "", st(GR));
    g.put(r, 1, "Tăng ca · mọi khung giờ", st(GR));
    cols.forEach((c, i) => g.put(r, 2 + i, c.ot ? r1(c.ot) : "·", st({ ...GR, h: "center" }), c.ot ? NUM : undefined));
    g.put(r, CT, r1(m.ot), st({ ...GR, h: "right" }), NUM);
    g.put(r, CP, m.ot / (m.total || 1), st({ ...GR, h: "right" }), PCT);
    g.put(r, CB, "", st(GR));
    r++;
  }
  const SUM = st({ b: true, bt: ["medium", "#1b2a49"], h: "center" });
  g.put(r, 0, "", SUM); g.put(r, 1, "Tổng", { ...SUM, alignment: { horizontal: "left", vertical: "center" } });
  cols.forEach((c, i) => g.put(r, 2 + i, r1(c.total), SUM, NUM));
  g.put(r, CT, r1(m.total), { ...SUM, alignment: { horizontal: "right", vertical: "center" } }, NUM);
  g.put(r, CP, 1, { ...SUM, alignment: { horizontal: "right", vertical: "center" } }, PCT);
  g.put(r, CB, "", SUM);
  r++;
  r = otBlock(g, r, W, m);
  const spans = []; spans[CB] = 2;   // cột thanh █ rộng gấp đôi
  return { g, spans };
}

/* ─── sửa XML sheet: in A4 ngang theo tỉ lệ, ngắt trang giữa các khối, ẩn lưới, cố định 3 dòng đầu, chân trang ─── */
const xmlEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function patchSheetXml(xml, { freezeRows, footer, scale, breaks }) {
  let x = xml;
  const pane = `<pane ySplit="${freezeRows}" topLeftCell="A${freezeRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>`;
  const view = `<sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews>`;
  x = /<sheetViews>[\s\S]*?<\/sheetViews>/.test(x) ? x.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, view) : x.replace(/(<dimension[^>]*\/>)/, `$1${view}`);
  const brk = breaks.length ? `<rowBreaks count="${breaks.length}" manualBreakCount="${breaks.length}">${breaks.map((y) => `<brk id="${y}" max="16383" man="1"/>`).join("")}</rowBreaks>` : "";
  const setup = `<pageSetup paperSize="9" orientation="landscape" scale="${scale}"/><headerFooter><oddFooter>&amp;L&amp;8 ${xmlEsc(footer)}&amp;R&amp;8 Trang &amp;P / &amp;N</oddFooter></headerFooter>${brk}`;
  x = /<pageMargins[^>]*\/>/.test(x) ? x.replace(/(<pageMargins[^>]*\/>)/, `$1${setup}`) : x.replace("</sheetData>", `</sheetData>${setup}`);
  return x;
}

/* ─── xuất ────────────────────────────────────────────────────────────────── */
export async function buildReportXlsx(m) {
  prepareReport(m);
  const X = await loadLib();
  const wb = X.utils.book_new();
  let blocks;
  if (m.total) blocks = [block1(m), block2(m), block3(m)];
  else {
    const g = makeGrid(); header(g, m, 8, true); g.box(4, 0, 4, 8, "Chưa có giờ đã gửi trong phạm vi này.", st({ c: "#64748b" }));
    blocks = [{ g, spans: [2] }];
  }
  const S = stack(blocks);
  X.utils.book_append_sheet(wb, toSheet(X, S.G, S.widths), "Báo cáo");
  wb.Props = { Title: reportFileName(m), Author: m.me || "ARTIUS TIME", Company: "ARTIUS" };
  const raw = X.write(wb, { bookType: "xlsx", type: "array", compression: true });
  const files = unzipSync(new Uint8Array(raw));
  const footer = reportFileName(m);
  const k = "xl/worksheets/sheet1.xml";
  files[k] = strToU8(patchSheetXml(strFromU8(files[k]), { freezeRows: 3, footer, scale: printScale(S), breaks: S.starts.slice(1) }));
  return { name: `${reportFileName(m)}.xlsx`, bytes: zipSync(files, { level: 6 }) };
}

export async function downloadReportXlsx(m) {
  const { name, bytes } = await buildReportXlsx(m);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return name;
}
