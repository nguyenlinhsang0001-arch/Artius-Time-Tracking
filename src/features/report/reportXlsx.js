/* ARTIUS TIME v13.84 — XUẤT EXCEL BÁO CÁO MỘT DỰ ÁN, cùng số liệu và cùng bố cục với bản PDF (reportHtml):
     Sheet "1 Tổng quan"            = trang 1 (đầu trang, 4 ô chỉ số, mục 1–2 & 6 bên trái, mục 3–5 bên phải)
     Sheet "2 Nhân sự theo tuần"    = trang 2 (mục 7, rồi tăng ca 8 và 9 xếp dưới)
     Sheet "3 Tác vụ x nhân sự"     = trang 3 (mục 10)
   Ô số là số thật (cộng / lọc được). Màu, đậm, ô nhiệt theo đúng bản PDF. Biểu đồ cột của mục 1 không có trong Excel
   (bảng số ngay dưới biểu đồ vẫn đủ); thanh tiến độ vẽ bằng ký tự █.
   Thư viện: xlsx-js-style (SheetJS + định dạng ô), chỉ tải khi bấm xuất. Sau khi ghi, sửa XML từng sheet (fflate) để có:
   in A4 ngang vừa 1 trang bề ngang, ẩn đường lưới, cố định dòng tiêu đề, chân trang có số trang. */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { ddmmyyyy } from "../../core/schedule.js";
import { insights, otLevel, prepareReport, shortNames, statusOf } from "./reportHtml.js";
import { noAccent, reportFileName } from "./reportName.js";

let MOD = null;
const loadLib = async () => MOD || (MOD = await import("xlsx-js-style").then((m) => m.default || m));

/* ─── định dạng ───────────────────────────────────────────────────────────── */
const FONT = "Segoe UI";
const hx = (c) => String(c).replace("#", "").toUpperCase();
const r1 = (h) => Math.round((Number(h) || 0) * 10) / 10;
const ddmm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
const strip = (h) => String(h).replace(/<[^>]+>/g, "").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const blend = (a) => { const t = [15, 118, 110], v = t.map((x) => Math.round(255 + (x - 255) * a)); return v.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase(); };
const NUM = "General", SGN = "+General;-General;0", PCT = "0%", PCT1 = "0.0%";

function st({ sz = 9, b = false, c = "0F172A", bg = null, h = "left", wrap = false, i = false, bt = null, bb = null, bw = null } = {}) {
  const s = { font: { name: FONT, sz, bold: b, italic: i, color: { rgb: hx(c) } }, alignment: { horizontal: h, vertical: "center", wrapText: wrap } };
  if (bg) s.fill = { patternType: "solid", fgColor: { rgb: hx(bg) } };
  const border = {};
  if (bt) border.top = { style: bt[0], color: { rgb: hx(bt[1]) } };
  if (bb) border.bottom = { style: bb[0], color: { rgb: hx(bb[1]) } };
  if (bw) ["top", "bottom", "left", "right"].forEach((k) => { border[k] = { style: "thin", color: { rgb: "FFFFFF" } }; });
  if (Object.keys(border).length) s.border = border;
  return s;
}
const TH = (h = "left") => st({ sz: 8, b: true, c: "#64748b", h, bb: ["medium", "#0f172a"] });
const TD = (o = {}) => st({ bb: ["thin", "#f1f5f9"], ...o });
const NOTE = st({ sz: 8, c: "#64748b", wrap: true, i: true });
const textBar = (frac, n = 12) => { const k = Math.max(0, Math.min(n, Math.round((frac || 0) * n))); return "█".repeat(k) + "░".repeat(n - k); };

/* lưới ô: put(r, c, giá trị, style, định dạng số) — số giữ là số */
function makeGrid() {
  const cells = new Map(), merges = [], heights = {};
  let maxR = 0, maxC = 0;
  const put = (r, c, v, s, z) => { cells.set(`${r},${c}`, { v, s, z }); if (r > maxR) maxR = r; if (c > maxC) maxC = c; };
  const merge = (r, c, r2, c2) => { if (r2 > r || c2 > c) merges.push({ s: { r, c }, e: { r: r2, c: c2 } }); };
  /* điền cả vùng gộp bằng cùng style (để nền / viền phủ hết vùng) */
  const box = (r, c, r2, c2, v, s, z) => { for (let y = r; y <= r2; y++) for (let x = c; x <= c2; x++) put(y, x, y === r && x === c ? v : "", s, y === r && x === c ? z : undefined); merge(r, c, r2, c2); };
  const height = (r, h) => { heights[r] = h; };
  return { put, merge, box, height, cells, merges, heights, get maxR() { return maxR; }, get maxC() { return maxC; } };
}

function toSheet(X, g, widths) {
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

/* đầu trang giống PDF: dòng nhãn teal, tên dự án, phạm vi; bên phải trạng thái + giờ xuất */
function header(g, m, W, big) {
  const p = m.focus, s = p ? statusOf(p, m.thisToday) : null;
  const scopeTxt = m.scope ? `Giai đoạn ${m.scope} · ${m.phases.find((x) => x.id === m.scope)?.name || ""}` : "Cả dự án";
  const R = Math.max(3, W - 4);
  g.box(0, 0, 0, R - 1, "ARTIUS · BÁO CÁO DỰ ÁN", st({ sz: 8, b: true, c: "#0f766e" }));
  g.box(1, 0, 1, R - 1, `${m.project.code ? `${m.project.code} · ` : ""}${m.project.name}`, st({ sz: big ? 16 : 13, b: true }));
  g.height(1, big ? 24 : 20);
  g.box(2, 0, 2, R - 1, `Phạm vi: ${scopeTxt} · ${m.people.length} nhân sự · ${m.tasks.length} tác vụ · dữ liệu ${ddmm(m.firstDay)} – ${m.lastDay ? ddmmyyyy(m.lastDay) : ""}`, st({ c: "#64748b" }));
  if (s) g.box(0, R, 0, W, `${s[0].toUpperCase()} · ${p.id}`, st({ sz: 8, b: true, c: s[1], bg: s[2], h: "center" }));
  g.box(1, R, 1, W, `Xuất lúc ${m.stamp}${m.me ? ` · người xuất: ${m.me}` : ""}`, st({ sz: 8, c: "#64748b", h: "right" }));
  for (let c = 0; c <= W; c++) { const k = g.cells.get(`2,${c}`); g.put(2, c, k ? k.v : "", { ...(k?.s || st()), border: { bottom: { style: "medium", color: { rgb: "0F172A" } } } }, k?.z); }
}
const title = (g, r, c, c2, k, text) => { g.box(r, c, r, c2, `${k}   ${text}`, st({ sz: 11, b: true })); g.height(r, 19); return r + 1; };

/* ─── sheet 1: tổng quan ──────────────────────────────────────────────────── */
function sheet1(X, m) {
  const g = makeGrid(), today = m.thisToday, p = m.focus;
  const n = m.weekLabels.length, LW = Math.max(n, 10);   // trái: cột 0 = nhãn, 1..n = tuần (tối thiểu 10 cột cho phần chữ)
  const RC = LW + 2, RW = 8;                        // phải: bắt đầu sau một cột trống
  const W = RC + RW - 1;
  header(g, m, W, true);
  const info = [m.client && `Khách hàng: ${m.client}`, `Quản lý dự án: ${m.pm || "chưa gán"}`,
    m.unsentH ? `${r1(m.unsentH)} h của ${m.unsentPeople} người đã chấm nhưng chưa gửi — chưa tính` : "Mọi giờ đã chấm đều đã gửi", "Bộ phận tính theo vai trò tại ngày chấm"].filter(Boolean).join(" · ");
  g.box(3, 0, 3, W, info, st({ c: m.unsentH ? "#b45309" : "#64748b" }));

  /* 4 ô chỉ số */
  const used = m.scope ? p?.used || 0 : m.total, budget = m.budget;
  const sOf = p ? statusOf(p, today) : ["", "#64748b"];
  const runOut = p && p.rate && p.budget && p.budget - p.used > 0 ? Math.round(((p.budget - p.used) / p.rate) * 7) : null;
  const otp = (m.ot / (m.total || 1)) * 100, [otTxt, otCol] = otLevel(otp);
  const kpis = [
    [`GIỜ ĐÃ DÙNG${m.scope ? ` · ${m.scope}` : ""}`, `${r1(used)} / ${budget ? `${r1(budget)} h` : "— h"}`, used > (budget || Infinity) ? "#be123c" : "#0f172a",
      `${budget ? `${Math.round((used / budget) * 100)}% dự kiến · ` : "chưa đặt giờ dự kiến · "}${sOf[0]}${budget ? `  ${textBar(used / budget, 10)}` : ""}`],
    [`CÒN LẠI${p ? ` · ${p.id}` : ""}`, p && p.budget ? `${r1(p.budget - p.used)} h` : "—", p && p.budget && p.budget - p.used < 0 ? "#be123c" : "#0f172a",
      `${runOut != null ? `≈ ${runOut} ngày theo nhịp ${r1(p.rate)} h/tuần` : p?.rate ? `nhịp ${r1(p.rate)} h/tuần` : "chưa đủ dữ liệu nhịp"} · ${p?.deadline ? `hạn ${ddmmyyyy(p.deadline)}${p.fc ? (p.deadline < today ? " · quá hạn" : p.fc.gap > 0 ? ` · thiếu ~${r1(p.fc.gap)} h` : " · đủ giờ") : ""}` : "chưa đặt hạn"}`],
    ["SO VỚI KẾ HOẠCH", m.hasPlan && m.nPastWeeks ? `${m.actualDone - m.planDone > 0 ? "+" : ""}${r1(m.actualDone - m.planDone)} h (${m.actualDone >= m.planDone ? "+" : "−"}${m.planDone ? Math.round((Math.abs(m.actualDone - m.planDone) / m.planDone) * 100) : 0}%)` : "—",
      m.hasPlan && m.nPastWeeks ? (m.actualDone > m.planDone ? "#be123c" : "#0f766e") : "#94a3b8",
      m.hasPlan && m.nPastWeeks ? `thực tế ${r1(m.actualDone)} / kế hoạch ${r1(m.planDone)} h sau ${m.nPastWeeks} tuần` : "chưa có kế hoạch cho dự án"],
    ["TĂNG CA", `${r1(m.ot)} h  ${m.total ? Math.round(otp) : 0}%`, "#0f172a", `${otTxt} (0–15%)`],
  ];
  const cuts = [0, Math.round((W + 1) / 4), Math.round((W + 1) / 2), Math.round(((W + 1) * 3) / 4), W + 1];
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
  m.weekRows.actual.forEach((v, i) => g.put(r, 1 + i, r1(v), TD({ b: true, h: "center", bg: i === 0 && m.earlier ? "#ccfbf1" : null }), NUM));
  r++;
  if (m.hasPlan) {
    g.put(r, 0, "Kế hoạch", TD({ sz: 8, c: "#0369a1" }));
    m.weekRows.plan.forEach((v, i) => g.put(r, 1 + i, r1(v), TD({ h: "center", c: "#0369a1" }), NUM));
    r++;
    g.put(r, 0, "Chênh lũy kế", TD({ sz: 8 }));
    m.weekRows.cum.forEach((v, i) => g.put(r, 1 + i, v == null ? "·" : r1(v), TD({ b: true, h: "center", c: v == null ? "#94a3b8" : v > 0 ? "#be123c" : "#0f766e" }), v == null ? undefined : SGN));
    r++;
  }
  if (m.earlier) { g.box(r, 0, r, LW, `"Trước đó" = gộp các tuần trước ${m.weekLabels[1]}.`, NOTE); r++; }
  r++;
  r = title(g, r, 0, LW, "2", "Nhận định chính");
  insights(m).slice(0, 7).forEach((x, i) => {
    const t = strip(x);
    g.box(r, 0, r, LW, `${i + 1}. ${t}`, st({ wrap: true, c: /^Quá hạn|Vượt định mức/.test(t) ? "#be123c" : "#0f172a" }));
    g.height(r, Math.max(15, Math.ceil(t.length / Math.max(40, LW * 9 + 10)) * 13));
    r++;
  });
  if (Array.isArray(m.revs) && m.revs.length) {
    r++;
    r = title(g, r, 0, LW, "6", `Lịch sử đổi hạn (${m.revs.length} lần)`);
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
  q = title(g, q, RC, W, "3", "Giai đoạn");
  ["Giai đoạn", "Trạng thái", "", "Đã dùng", "Dự kiến", "Hạn", "Thời gian", "Giờ"].forEach((h, i) => g.put(q, RC + i, h, TH(i >= 3 ? "right" : "left")));
  q++;
  const phShown = m.phases.filter((x) => x.used || x.budget || x.deadline), phIdle = m.phases.filter((x) => !phShown.includes(x));
  for (const x of phShown) {
    const s = statusOf(x, today);
    g.put(q, RC, `${x.id} ${x.name}${x.open ? " · mở" : ""}`, TD({ b: false }));
    g.put(q, RC + 1, s[0], TD({ sz: 8, b: true, c: s[1], bg: s[2], h: "center" }));
    g.put(q, RC + 2, x.budget ? textBar(x.used / x.budget, 10) : "", TD({ sz: 7, c: s[1] }));
    g.put(q, RC + 3, r1(x.used), TD({ h: "right" }), NUM);
    g.put(q, RC + 4, x.budget ? r1(x.budget) : "—", TD({ h: "right" }), NUM);
    const late = x.deadline && x.open && x.deadline < today;
    g.put(q, RC + 5, x.deadline ? `${ddmmyyyy(x.deadline)}${late ? ` (quá ${Math.round((new Date(today) - new Date(x.deadline)) / 864e5)} ngày)` : ""}` : "—", TD({ h: "right", c: late ? "#be123c" : "#0f172a" }));
    const ok = x.pctTime != null && x.pctUsed != null;
    g.put(q, RC + 6, ok ? Math.min(100, Math.max(0, x.pctTime)) / 100 : "—", TD({ h: "right" }), ok ? PCT : undefined);
    g.put(q, RC + 7, ok ? x.pctUsed / 100 : "—", TD({ h: "right" }), ok ? PCT : undefined);
    q++;
  }
  if (phIdle.length) { g.box(q, RC, q, W, `${phIdle.map((x) => `${x.id} ${x.name}`).join(" · ")}: chưa phát sinh giờ, chưa đặt dự kiến`, TD({ c: "#64748b" })); q++; }
  g.box(q, RC, q, W, 'Ngưỡng: dưới 80% bình thường · 80–100% sắp vượt · trên 100% vượt · quá hạn khi qua hạn mà giai đoạn còn mở. "Thời gian / giờ" = % thời gian đã qua (từ ngày chấm đầu tiên tới hạn) / % giờ đã dùng.', NOTE);
  g.height(q, 24); q += 2;

  q = title(g, q, RC, W, "4", "Phòng ban & bộ phận");
  const showQ = m.teams.some((t) => t.quota != null);
  const dh = ["Phòng ban › Bộ phận", "Người", "Giờ", "%", ...(m.hasPlan ? ["K.hoạch", "Chênh"] : []), ...(showQ ? ["Đ.mức"] : []), "T.ca"];
  dh.forEach((h, i) => g.put(q, RC + i, h, TH(i ? "right" : "left")));
  q++;
  const DK = { bg: "#0f172a", c: "#ffffff", b: true };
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
      g.put(q, c++, `■ ${t.name}  ${t.id}`, { ...TD(), font: { name: FONT, sz: 9, color: { rgb: hx(t.color[0]) } } });
      g.put(q, c++, t.mem.length, TD({ h: "right" }), NUM);
      g.put(q, c++, r1(t.h), TD({ h: "right", b: true }), NUM);
      g.put(q, c++, sh, TD({ h: "right" }), PCT);
      if (m.hasPlan) {
        g.put(q, c++, r1(t.plan || 0), TD({ h: "right" }), NUM);
        g.put(q, c++, r1(t.actualDone - (t.plan || 0)), TD({ h: "right", c: t.actualDone > (t.plan || 0) ? "#be123c" : "#0f766e" }), SGN);
      }
      if (showQ) g.put(q, c++, t.quota != null ? `${t.quota}%${qo ? " ▲" : ""}` : "—", TD({ h: "right", c: qo ? "#be123c" : "#0f172a" }));
      g.put(q, c++, t.ot ? r1(t.ot) : "—", TD({ h: "right" }), t.ot ? NUM : undefined);
      q++;
    }
  }
  if (m.otherDepts.length) { g.box(q, RC, q, W, `Phòng khác (${m.otherDepts.join(", ")}): chưa phát sinh giờ`, TD({ c: "#94a3b8" })); q++; }
  g.box(q, RC, q, W, `${m.hasPlan ? "Kế hoạch & chênh: các tuần đã qua, theo vai trò trong lưới Kế hoạch. " : ""}${showQ ? `▲ = bộ phận vượt định mức % của ${m.scope}. ` : ""}Chi tiết từng người: sheet 2.`, NOTE);
  q += 2;

  q = title(g, q, RC, W, "5", `Tác vụ theo nhóm tác vụ · ${m.tasks.length} tác vụ`);
  const gmax = Math.max(1, ...m.groups.map((x) => x.h));
  const grow = (name, nTxt, h, frac, col) => {
    g.box(q, RC, q, RC + 1, name, TD());
    g.put(q, RC + 2, nTxt, TD({ c: "#64748b", h: "right" }));
    g.box(q, RC + 3, q, RC + 4, frac == null ? "" : textBar(frac, 14), TD({ sz: 7, c: col }));
    g.put(q, RC + 5, r1(h), TD({ h: "right", b: true }), NUM);
    g.put(q, RC + 6, h / (m.total || 1), TD({ h: "right" }), PCT);
    q++;
  };
  m.groups.slice(0, 7).forEach((x) => grow(x.name, `${x.n} tác vụ`, x.h, x.h / gmax, "#14b8a6"));
  const gRest = m.groups.slice(7);
  if (gRest.length) grow(`${gRest.length} nhóm khác`, `${gRest.reduce((a, x) => a + x.n, 0)} tác vụ`, gRest.reduce((a, x) => a + x.h, 0), null, "#94a3b8");
  if (m.ot) grow("Tăng ca", `${m.bands.length} khung giờ`, m.ot, m.ot / gmax, "#94a3b8");
  const top10 = m.tasks.slice(0, 10).reduce((a, t) => a + t.h, 0);
  g.box(q, RC, q, W, `${m.tasks.length > 10 ? `10 tác vụ lớn nhất ${r1(top10)} h (${Math.round((top10 / (m.total || 1)) * 100)}%) · ${m.tasks.length - 10} tác vụ còn lại ${r1(m.total - m.ot - top10)} h. ` : ""}Đủ mọi tác vụ: sheet 3. Nhóm tác vụ = trường "Nhóm" ở Thiết lập › Tác vụ.`, NOTE);
  g.height(q, 24);

  const widths = [13, ...Array(LW).fill(7.5), 2, 30, 13, 11, 9, 9, 17, 9, 8];
  return { ws: toSheet(X, g, widths), freeze: null };
}

/* ─── sheet 2: nhân sự theo tuần + tăng ca ────────────────────────────────── */
function sheet2(X, m) {
  const g = makeGrid(), n = m.weekLabels.length;
  const C = { tot: n + 1, pp: n + 2, pt: n + 3, ot: n + 4, tk: n + 5 };
  const W = C.tk;
  header(g, m, W, false);
  let r = 4;
  r = title(g, r, 0, W, "7", "Nhân sự theo tuần — phòng ban › bộ phận › người");
  const hr = r;
  g.put(r, 0, "Phòng ban › Bộ phận › Nhân sự", TH());
  m.weekLabels.forEach((w, i) => g.put(r, 1 + i, w, TH("center")));
  [["Tổng", C.tot], ["% dự án", C.pp], ["% bộ phận", C.pt], ["Tăng ca", C.ot]].forEach(([h, c]) => g.put(r, c, h, TH("right")));
  g.put(r, C.tk, "Tác vụ chính", TH());
  r++;
  const vmax = Math.max(1, ...m.people.flatMap((p) => p.weeks));
  const DK = { bg: "#0f172a", c: "#ffffff", b: true };
  for (const d of m.depts) {
    g.put(r, 0, `PHÒNG ${d.name.toUpperCase()}`, st(DK));
    d.teams.reduce((acc, t) => acc.map((v, i) => v + t.weeks[i]), Array(n).fill(0)).forEach((v, i) => g.put(r, 1 + i, r1(v), st({ ...DK, h: "center", bw: 1 }), NUM));
    g.put(r, C.tot, r1(d.h), st({ ...DK, h: "right" }), NUM);
    g.put(r, C.pp, d.h / (m.total || 1), st({ ...DK, h: "right" }), PCT);
    g.put(r, C.pt, "", st(DK));
    g.put(r, C.ot, r1(d.ot), st({ ...DK, h: "right" }), NUM);
    g.put(r, C.tk, "", st(DK));
    r++;
    for (const t of d.teams) {
      const [c, bg] = t.color, TS = { bg, c, b: true };
      g.put(r, 0, `${t.name} · ${t.mem.length} người`, st(TS));
      t.weeks.forEach((v, i) => g.put(r, 1 + i, v ? r1(v) : "·", st({ ...TS, h: "center", bw: 1 }), v ? NUM : undefined));
      g.put(r, C.tot, r1(t.h), st({ ...TS, h: "right" }), NUM);
      g.put(r, C.pp, t.h / (m.total || 1), st({ ...TS, h: "right" }), PCT);
      g.put(r, C.pt, "", st(TS));
      g.put(r, C.ot, t.ot ? r1(t.ot) : "—", st({ ...TS, h: "right" }), t.ot ? NUM : undefined);
      g.put(r, C.tk, "", st(TS));
      r++;
      for (const p of t.mem) {
        g.put(r, 0, `   ${p.name}  ·  ${p.title || ""}`, TD({ b: false }));
        p.weeks.forEach((v, i) => {
          const a = v ? 0.08 + 0.82 * Math.min(1, v / vmax) : 0;
          g.put(r, 1 + i, v ? r1(v) : "·", st({ h: "center", bw: 1, bg: v ? blend(a) : null, c: !v ? "#cbd5e1" : a > 0.5 ? "#ffffff" : "#0f172a" }), v ? NUM : undefined);
        });
        g.put(r, C.tot, r1(p.h), TD({ h: "right", b: true }), NUM);
        g.put(r, C.pp, p.h / (m.total || 1), TD({ h: "right" }), PCT);
        g.put(r, C.pt, p.h / (t.h || 1), TD({ h: "right", c: "#64748b" }), PCT);
        g.put(r, C.ot, p.ot ? r1(p.ot) : "—", TD({ h: "right" }), p.ot ? NUM : undefined);
        const tt = Object.entries(p.tasks).filter(([k]) => k !== "__ot__").sort((a, b) => b[1] - a[1]).slice(0, 2)
          .map(([k, h]) => `${m.tasks.find((x) => x.id === k)?.name || "(tác vụ đã xoá)"} ${r1(h)}`).join(" · ");
        g.put(r, C.tk, tt ? `   ${tt}` : "", TD({ sz: 8 }));
        r++;
      }
    }
  }
  g.box(r, 0, r, W, `Ô càng đậm = càng nhiều giờ (cùng thang cho mọi người).${m.earlier ? ` Cột "Trước đó" gộp ${m.allWeeks.length - m.shownWeeks.length} tuần đầu.` : ""} Người đổi vai trò giữa chừng được tính vào bộ phận theo vai trò ở ngày chấm.`, NOTE);
  r += 2;

  if (m.ot) {
    const pc = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
    r = title(g, r, 0, W, "8", `Tăng ca theo tác vụ · ${r1(m.ot)} h (${pc(m.ot, m.total)})`);
    g.put(r, 0, "Tác vụ", TH());
    m.bands.forEach((b, i) => g.box(r, 1 + i * 2, r, 2 + i * 2, b.label, TH("right")));
    const tc = 1 + m.bands.length * 2;
    g.put(r, tc, "Tổng", TH("right"));
    r++;
    for (const o of m.otByTask) {
      g.put(r, 0, o.name, TD());
      m.bands.forEach((b, i) => g.box(r, 1 + i * 2, r, 2 + i * 2, o.b[b.k] ? r1(o.b[b.k]) : "—", TD({ h: "right" }), o.b[b.k] ? NUM : undefined));
      g.put(r, tc, r1(o.h), TD({ h: "right", b: true }), NUM);
      r++;
    }
    const sum = st({ b: true, bt: ["medium", "#0f172a"], h: "right" });
    g.put(r, 0, "Tổng", { ...sum, alignment: { horizontal: "left", vertical: "center" } });
    m.bands.forEach((b, i) => g.box(r, 1 + i * 2, r, 2 + i * 2, r1(m.otByTask.reduce((a, o) => a + (o.b[b.k] || 0), 0)), sum, NUM));
    g.put(r, tc, r1(m.ot), sum, NUM);
    r += 2;
    r = title(g, r, 0, W, "9", "Tăng ca theo người");
    g.put(r, 0, "Nhân sự", TH());
    g.box(r, 1, r, 2, "Bộ phận", TH("right"));
    g.box(r, 3, r, 4, "Giờ", TH("right"));
    g.box(r, 5, r, 6, "% giờ người đó", TH("right"));
    r++;
    [...m.people].filter((p) => p.ot).sort((a, b) => b.ot - a.ot).forEach((p) => {
      g.put(r, 0, p.name, TD());
      g.box(r, 1, r, 2, p.team, TD({ h: "right" }));
      g.box(r, 3, r, 4, r1(p.ot), TD({ h: "right", b: true }), NUM);
      g.box(r, 5, r, 6, p.ot / (p.h || 1), TD({ h: "right" }), PCT);
      r++;
    });
  }
  const widths = [34, ...m.weekLabels.map(() => 7.5), 9, 9, 10, 9, 46];
  return { ws: toSheet(X, g, widths), freeze: { row: hr + 1, col: 1 } };
}

/* ─── sheet 3: tác vụ × nhân sự ───────────────────────────────────────────── */
function sheet3(X, m) {
  const g = makeGrid();
  const byPerson = m.people.length <= 12;
  const cols = byPerson ? m.people.map((p) => ({ key: p.key, get: (tid) => p.tasks[tid] || 0, total: p.h, ot: p.ot }))
    : m.teams.map((t) => ({ key: t.id, get: (tid) => t.mem.reduce((a, p) => a + (p.tasks[tid] || 0), 0), total: t.h, ot: t.ot }));
  const sn = shortNames(m.people);
  const N = cols.length, CT = 2 + N, CP = CT + 1, CB = CT + 2, W = CB;
  header(g, m, W, false);
  let r = 4;
  r = title(g, r, 0, W, "10", `Đủ ${m.tasks.length} tác vụ × ${byPerson ? "nhân sự" : "bộ phận"} (giờ) — xếp theo nhóm tác vụ`);
  if (byPerson) {
    let c = 2;
    g.put(r, 0, "", st()); g.put(r, 1, "", st());
    for (const t of m.teams) { g.box(r, c, r, c + t.mem.length - 1, t.id, st({ sz: 8, b: true, c: t.color[0], bg: t.color[1], h: "center", bw: 1 })); c += t.mem.length; }
    r++;
  }
  const hr = r;
  g.put(r, 0, "Hạng", TH("center"));
  g.put(r, 1, "Nhóm tác vụ › Tác vụ", TH());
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
      g.put(r, 0, t.rank, TD({ h: "center", b: t.rank <= 10, c: t.rank <= 10 ? "#0f766e" : "#94a3b8" }), NUM);
      g.put(r, 1, `   ${t.name}`, TD());
      cols.forEach((c, i) => {
        const v = c.get(t.id), a = v ? 0.08 + 0.82 * Math.min(1, v / vmax) : 0;
        g.put(r, 2 + i, v ? r1(v) : "·", st({ sz: 8.5, h: "center", bw: 1, bg: v ? blend(a) : null, c: !v ? "#cbd5e1" : a > 0.5 ? "#ffffff" : "#0f172a" }), v ? NUM : undefined);
      });
      g.put(r, CT, r1(t.h), TD({ h: "right", b: true }), NUM);
      g.put(r, CP, t.h / (m.total || 1), TD({ h: "right" }), t.h / (m.total || 1) < 0.1 ? PCT1 : PCT);
      g.put(r, CB, textBar(t.h / tmax, 10), TD({ sz: 7, c: t.rank <= 10 ? "#14b8a6" : "#94a3b8" }));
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
  const SUM = st({ b: true, bt: ["medium", "#0f172a"], h: "center" });
  g.put(r, 0, "", SUM); g.put(r, 1, "Tổng", { ...SUM, alignment: { horizontal: "left", vertical: "center" } });
  cols.forEach((c, i) => g.put(r, 2 + i, r1(c.total), SUM, NUM));
  g.put(r, CT, r1(m.total), { ...SUM, alignment: { horizontal: "right", vertical: "center" } }, NUM);
  g.put(r, CP, 1, { ...SUM, alignment: { horizontal: "right", vertical: "center" } }, PCT);
  g.put(r, CB, "", SUM);
  r++;
  const top10 = m.tasks.slice(0, 10).reduce((a, t) => a + t.h, 0);
  g.box(r, 0, r, W, `Hạng 1–10 (xanh) = 10 tác vụ lớn nhất${m.tasks.length > 10 ? `, ${Math.round((top10 / (m.total || 1)) * 100)}% giờ · hạng 11–${m.tasks.length} (xám) = ${m.tasks.length - 10} tác vụ còn lại` : ""}. Tăng ca tách thành nhóm riêng (giống khung chi tiết ở Dashboard).${byPerson ? "" : ` Dự án có ${m.people.length} người nên cột là bộ phận; chi tiết từng người theo tuần ở sheet 2.`}`, NOTE);
  g.height(r, 24);
  const widths = [6, 44, ...cols.map(() => 8.5), 9, 7, 12];
  return { ws: toSheet(X, g, widths), freeze: { row: hr + 1, col: 2 } };
}

/* ─── sửa XML sheet: in A4 ngang vừa bề ngang, ẩn lưới, cố định tiêu đề, chân trang ─── */
const colName = (c) => { let s = ""; for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
const xmlEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function patchSheetXml(xml, { freeze, footer }) {
  let x = xml;
  if (!/<sheetPr[\s>/]/.test(x)) x = x.replace(/(<worksheet[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>');
  const pane = freeze ? `<pane xSplit="${freeze.col}" ySplit="${freeze.row}" topLeftCell="${colName(freeze.col)}${freeze.row + 1}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight"/>` : "";
  const view = `<sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews>`;
  x = /<sheetViews>[\s\S]*?<\/sheetViews>/.test(x) ? x.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, view) : x.replace(/(<dimension[^>]*\/>)/, `$1${view}`);
  const setup = `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;8${xmlEsc(footer)}&amp;R&amp;8Trang &amp;P / &amp;N</oddFooter></headerFooter>`;
  x = /<pageMargins[^>]*\/>/.test(x) ? x.replace(/(<pageMargins[^>]*\/>)/, `$1${setup}`) : x.replace("</sheetData>", `</sheetData>${setup}`);
  return x;
}

/* ─── xuất ────────────────────────────────────────────────────────────────── */
export async function buildReportXlsx(m) {
  prepareReport(m);
  const X = await loadLib();
  const wb = X.utils.book_new();
  const sheets = m.total ? [["1 Tổng quan", sheet1(X, m)], ["2 Nhân sự theo tuần", sheet2(X, m)], ["3 Tác vụ x nhân sự", sheet3(X, m)]] : [];
  if (!sheets.length) {
    const g = makeGrid(); header(g, m, 8, true); g.box(4, 0, 4, 8, "Chưa có giờ đã gửi trong phạm vi này.", st({ c: "#64748b" }));
    sheets.push(["1 Tổng quan", { ws: toSheet(X, g, [14, 10, 10, 10, 10, 10, 10, 10, 10]), freeze: null }]);
  }
  sheets.forEach(([name, s]) => X.utils.book_append_sheet(wb, s.ws, name));
  wb.Props = { Title: reportFileName(m), Author: m.me || "ARTIUS TIME", Company: "ARTIUS" };
  const raw = X.write(wb, { bookType: "xlsx", type: "array", compression: true });
  const files = unzipSync(new Uint8Array(raw));
  const footer = noAccent(`ARTIUS TIME · Bao cao du an ${m.project.code ? `${m.project.code} ` : ""}${m.project.name} · xuat ${m.stamp}`);
  sheets.forEach(([, s], i) => {
    const k = `xl/worksheets/sheet${i + 1}.xml`;
    if (files[k]) files[k] = strToU8(patchSheetXml(strFromU8(files[k]), { freeze: s.freeze, footer }));
  });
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
