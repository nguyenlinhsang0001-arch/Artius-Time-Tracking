/* ARTIUS TIME v13.88 — SHEET MỘT DỰ ÁN trong file dữ liệu chấm công = đúng cấu trúc BÁO CÁO DỰ ÁN xuất từ Dashboard (report/reportHtml, reportXlsx):
     khối 1  đầu trang · 4 ô chỉ số · 1 Giờ theo tuần · 2 Nhận định · 3 Lịch sử đổi hạn (nếu có) | Giai đoạn · Phòng ban & bộ phận · Tác vụ theo nhóm
     khối 2  7 Giờ theo kỳ · 8 Nhân sự theo kỳ        khối 3  9 Tác vụ × nhân sự · 10 Tăng ca        khối 5–6  11 Cấp bậc & chi phí (v13.89) · 12 Chi phí đầy đủ (v13.90)   (in A4 ngang, mỗi khối một trang; tăng ca chung trang với mục 9)
   Số liệu tính bằng chính report/reportData.buildReport nên khớp báo cáo. Từ v13.89 file Excel của nút ở Dashboard cũng dựng bằng sheet này (report/reportBook.js): có biểu đồ thật ở mục 1 và 7, thanh màu là data bar,
   các bảng trải hết bề ngang. Bản mẫu HTML đã duyệt ngày 23/12/2026.
   Thiếu giờ của cả dự án (m.limited): xuất MỘT THÁNG hoặc tài khoản TRƯỞNG PHÒNG → bỏ giờ dự kiến, hạn, dự báo, lịch sử đổi hạn.
     · Một tháng: tuần đầu / cuối chỉ tính phần ngày trong tháng, kế hoạch chia theo giờ chuẩn của các ngày đó. · Trưởng phòng: không so với kế hoạch cả dự án. */
import { addDays, fmt, mondayOf, parseD } from "../core/date.jsx";
import { parentRole, roleParentMap } from "../core/domain.jsx";
import { costNotes, costOrNull, rateText } from "../core/cost.js";
import { fullNotes, fullParts, ymText } from "../core/overhead.js";
import { ddmmyyyy } from "../core/schedule.js";
import { planHoursOfWeek } from "./planning/planCalc.js";
import { buildReport, burnSum, burnTeams } from "./report/reportData.js";
import { burnListTitle, burnTitle, costTitle, fullTitle, insights, otLevel, planName, prepareReport, shortNames, statusOf } from "./report/reportHtml.js";
import { RSPAN, TD, TH, WA, WB, WN, header, makeGrid, printScale, st, stack, title, toSheet } from "./report/reportXlsx.js";
import { LINK, NUM, chartXml, dataBars, lineChartXml, link, pName, rangeRef } from "./xlsxParts.js";

const SGN = "+General;-General;0", PCT = "0%", PCT1 = "0.0%", FONT = "Segoe UI";
const r1 = (h) => Math.round((Number(h) || 0) * 10) / 10;
const ddmm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
const hx = (c) => String(c).replace("#", "").toUpperCase();
const strip = (h) => String(h).replace(/<[^>]+>/g, "").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const mix = (h, a) => `#${[1, 3, 5].map((k) => Math.round(255 + (parseInt(h.slice(k, k + 2), 16) - 255) * a).toString(16).padStart(2, "0")).join("")}`;   // màu h pha trắng, đậm a
const blend = (a) => mix("#2f4b7c", a), tintOf = mix;
const bar = (f) => ({ bar: Math.max(0, Math.min(1, f || 0)) });   // ô thanh: đổi thành data bar ở projSheet, màu = màu chữ của ô
const NOTE = st({ sz: 8, c: "#64748b", wrap: true, i: true });
const total = (m) => 2 + Math.max(m.weekLabels.length, 10) + 1 + RSPAN.reduce((a, x) => a + x, 0);   // tổng số cột chung của sheet

/* ─── khối 1: tổng quan ─── */
function block1(m) {
  const nRev = Array.isArray(m.revs) && m.revs.length ? 1 : 0;   // có lịch sử đổi hạn → mục 3, các mục bên phải lùi 1
  const g = makeGrid(), today = m.thisToday, p = m.focus;
  const n = m.weekLabels.length, LW = Math.max(n, 10);   // trái: cột 0 = nhãn, 1..n = tuần (tối thiểu 10 cột cho phần chữ)
  const RC = LW + 2, RW = 8;                        // phải: bắt đầu sau một cột trống
  const W = RC + RW - 1;
  header(g, m, W, true);
  if (m.limited) g.put(2, 0, `Phạm vi: ${m.limited} · ${m.people.length} nhân sự · ${m.tasks.length} tác vụ · dữ liệu ${ddmm(m.firstDay)} – ${ddmmyyyy(m.lastDay)}`, g.cells.get("2,0").s);
  if (m.unsentH) g.box(3, 0, 3, W, `${r1(m.unsentH)} h của ${m.unsentPeople} người đã chấm nhưng chưa gửi — chưa tính`, st({ c: "#8a5a1f" }));

  /* 4 ô chỉ số */
  const used = m.scope ? p?.used || 0 : m.total, budget = m.budget;
  const sOf = p ? statusOf(p, today) : ["", "#64748b"];
  const runOut = p && p.rate && p.budget && p.budget - p.used > 0 ? Math.round(((p.budget - p.used) / p.rate) * 7) : null;
  const otp = (m.ot / (m.total || 1)) * 100, [otTxt, otCol] = otLevel(otp);
  const kpis = [
    [`GIỜ ĐÃ DÙNG${m.scope ? ` · ${m.scope}` : ""}`, `${r1(used)} / ${budget ? `${r1(budget)} h` : "— h"}`, used > (budget || Infinity) ? "#9a3b3b" : "#0f172a",
      `${budget ? `${Math.round((used / budget) * 100)}% dự kiến · ` : "chưa đặt giờ dự kiến · "}${sOf[0]}`],
    [`CÒN LẠI${p ? ` · ${p.id}` : ""}`, p && p.budget ? `${r1(p.budget - p.used)} h` : "—", p && p.budget && p.budget - p.used < 0 ? "#9a3b3b" : "#0f172a",
      `${runOut != null ? `≈ ${runOut} ngày theo nhịp ${r1(p.rate)} h/tuần` : p?.rate ? `nhịp ${r1(p.rate)} h/tuần` : "chưa đủ dữ liệu nhịp"} · ${p?.deadline ? `hạn ${ddmmyyyy(p.deadline)}${p.fc ? (p.deadline < today ? " · quá hạn" : p.fc.gap > 0 ? ` · thiếu ~${r1(p.fc.gap)} h` : " · đủ giờ") : ""}` : "chưa đặt hạn"}`],
    ["SO VỚI KẾ HOẠCH", m.hasPlan && m.nPastWeeks ? `${m.actualDone - m.planDone > 0 ? "+" : ""}${r1(m.actualDone - m.planDone)} h (${m.actualDone >= m.planDone ? "+" : "−"}${m.planDone ? Math.round((Math.abs(m.actualDone - m.planDone) / m.planDone) * 100) : 0}%)` : "—",
      m.hasPlan && m.nPastWeeks ? (m.actualDone > m.planDone ? "#9a3b3b" : "#2f6f55") : "#94a3b8",
      m.hasPlan && m.nPastWeeks ? `thực tế ${r1(m.actualDone)} / kế hoạch ${r1(m.planDone)} h sau ${m.nPastWeeks} tuần` : "chưa có kế hoạch cho dự án"],
    ["TĂNG CA", `${r1(m.ot)} h  ${m.total ? Math.round(otp) : 0}%`, "#0f172a", `${otTxt} (0–15%)`],
  ];
  if (m.limited) {   // thiếu giờ của cả dự án → không so với giờ dự kiến / hạn
    kpis[0] = [m.ym ? "GIỜ TRONG THÁNG" : "GIỜ CỦA PHÒNG", `${r1(m.total)} h`, "#0f172a", m.ym ? `chỉ giờ của tháng ${m.ym.slice(5)}/${m.ym.slice(0, 4)}` : "chỉ giờ của nhân sự trong phòng"];
    kpis[1] = ["NHÂN SỰ · TÁC VỤ", `${m.people.length} người · ${m.tasks.length} tác vụ`, "#0f172a", "không so với giờ dự kiến và hạn"];
    if (!m.ym) kpis[2][3] = "không so vì chỉ có giờ của phòng";
  }
  /* 4 ô chia đều theo ĐỘ RỘNG thật (cột đầu rộng hơn các cột số) */
  const cw = [WA + WB, ...Array(LW + 1).fill(WN), ...RSPAN.map((x) => x * WN)], sumW = cw.reduce((a, x) => a + x, 0);
  const cutAt = (f) => { let a = 0, c = 0; while (c < cw.length && a + cw[c] / 2 < sumW * f) a += cw[c++]; return c; };
  const cuts = [0, cutAt(0.25), cutAt(0.5), cutAt(0.75), W + 1];
  kpis.forEach(([l, v, col, s], i) => {
    const c = cuts[i], c2 = cuts[i + 1] - 1;
    const bd = { left: { style: "thin", color: { rgb: "E2E8F0" } }, right: { style: "thin", color: { rgb: "E2E8F0" } } };
    g.box(5, c, 5, c2, l, { ...st({ sz: 8, b: true, c: "#64748b" }), border: { ...bd, top: { style: "thin", color: { rgb: "E2E8F0" } } } });
    g.box(6, c, 6, c2, v, { ...st({ sz: 14, b: true, c: col }), border: bd });
    g.box(7, c, 7, c2, i === 0 && budget ? bar(used / budget) : "", { ...st({ c: used > budget ? "#9a3b3b" : used / budget >= 0.8 ? "#b9863f" : "#2f4b7c" }), border: bd });
    g.box(8, c, 8, c2, s, { ...st({ sz: 8, c: i === 3 ? otCol : "#64748b", wrap: true }), border: { ...bd, bottom: { style: "thin", color: { rgb: "E2E8F0" } } } });
  });
  g.height(6, 22); g.height(7, 11); g.height(8, 24);

  /* trái — 1 giờ theo tuần (bảng số), 2 nhận định, 6 lịch sử đổi hạn */
  let r = 10;
  r = title(g, r, 0, LW, "1", `Giờ theo tuần${m.hasPlan ? " — thực tế so với kế hoạch" : ""}`);
  g.charts.push({ kind: "weeks", r, rows: 9, c0: 0, c1: n }); r += 9;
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
  insights(m).filter((x) => !(m.limited && !m.ym && /chưa có kế hoạch/.test(x))).slice(0, 7).forEach((x, i) => {
    const t = strip(x);
    g.box(r, 0, r, LW, `${i + 1}. ${t}`, st({ wrap: true, c: /^Quá hạn|Vượt định mức/.test(t) ? "#9a3b3b" : "#0f172a" }));
    g.height(r, Math.max(15, Math.ceil(t.length / ((WA + WB + LW * WN) * 1.15)) * 13));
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
  let q = 10;
  q = title(g, q, RC, W, String(nRev + 3), "Giai đoạn");
  (m.limited ? ["Giai đoạn", "Trạng thái", "", "Giờ", "%", "", "", ""] : ["Giai đoạn", "Trạng thái", "", "Đã dùng", "Dự kiến", "Hạn", "Thời gian", "Giờ"]).forEach((h, i) => g.put(q, RC + i, h, TH(i >= 3 ? "right" : "left")));
  q++;
  const phShown = m.phases.filter((x) => x.used || x.budget || x.deadline);
  for (const x of phShown) {
    if (m.limited) {
      g.put(q, RC, `${x.id} ${x.name}`, TD()); g.put(q, RC + 1, x.open ? "Đang mở" : "Đóng", TD({ sz: 8, b: true, c: x.open ? "#2f6f55" : "#64748b", bg: x.open ? "#dfeee6" : "#f1f5f9", h: "center" }));
      g.put(q, RC + 2, bar(x.used / (m.total || 1)), TD({ c: "#2f4b7c" })); g.put(q, RC + 3, r1(x.used), TD({ h: "right" }), NUM); g.put(q, RC + 4, x.used / (m.total || 1), TD({ h: "right" }), PCT);
      for (let c = 5; c < 8; c++) g.put(q, RC + c, "", TD());
      q++; continue;
    }
    const s = statusOf(x, today);
    g.put(q, RC, `${x.id} ${x.name}${x.open ? " · mở" : ""}`, TD({ b: false }));
    g.put(q, RC + 1, s[0], TD({ sz: 8, b: true, c: s[1], bg: s[2], h: "center" }));
    g.put(q, RC + 2, x.budget ? bar(x.used / x.budget) : "", TD({ sz: 7, c: s[1] }));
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
  /* ai dùng bao nhiêu giờ; so với kế hoạch xem ở mục 7 (không lặp lại ở đây). 8 cột của nửa phải: tên 0–1 · Người 2 · Giờ 3–4 · % 5 · Đ.mức 6 · T.ca 7 (không có định mức: 6–7) */
  const cell = (i, v, s, z) => { const [a, z1] = [[0, 1], [2, 2], [3, 4], [5, 5], [6, 6], [showQ ? 7 : 6, 7]][i]; if (a === z1) g.put(q, RC + a, v, s, z); else g.box(q, RC + a, q, RC + z1, v, s, z); };
  ["Phòng ban › Bộ phận", "Người", "Giờ", "%", "Đ.mức", "T.ca"].forEach((h, i) => { if (i !== 4 || showQ) cell(i, h, TH(i ? "right" : "left")); });
  q++;
  const DK = { bg: "#1b2a49", c: "#ffffff", b: true }, DR = st({ ...DK, h: "right" });
  for (const d of m.depts) {
    cell(0, `PHÒNG ${d.name.toUpperCase()}`, st(DK)); cell(1, d.teams.reduce((a, t) => a + t.mem.length, 0), DR, NUM);
    cell(2, r1(d.h), DR, NUM); cell(3, d.h / (m.total || 1), DR, PCT); if (showQ) cell(4, "", DR); cell(5, r1(d.ot), DR, NUM);
    q++;
    for (const t of d.teams) {
      const sh = t.h / (m.total || 1), qo = t.quota != null && Math.round(sh * 100) > t.quota;
      cell(0, `■ ${t.name}`, { ...TD(), font: { name: FONT, sz: 9, color: { rgb: hx(t.color[0]) } } });
      cell(1, t.mem.length, TD({ h: "right" }), NUM); cell(2, r1(t.h), TD({ h: "right", b: true }), NUM); cell(3, sh, TD({ h: "right" }), PCT);
      if (showQ) cell(4, t.quota != null ? `${t.quota}%${qo ? " ▲" : ""}` : "—", TD({ h: "right", c: qo ? "#9a3b3b" : "#0f172a" }));
      cell(5, t.ot ? r1(t.ot) : "—", TD({ h: "right" }), t.ot ? NUM : undefined);
      q++;
    }
  }
  q += 1;
  q = title(g, q, RC, W, String(nRev + 5), "Tác vụ theo nhóm");
  const gmax = Math.max(1, ...m.groups.map((x) => x.h));
  const grow = (name, nTxt, h, frac, col) => {
    g.box(q, RC, q, RC + 1, name, TD());
    g.put(q, RC + 2, nTxt, TD({ c: "#64748b", h: "right" }));
    g.box(q, RC + 3, q, RC + 4, frac == null ? "" : bar(frac), TD({ sz: 7, c: col }));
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


/* ─── khối 2: mục 7 giờ theo kỳ (biểu đồ cột chồng theo bộ phận, thẳng hàng cột kỳ) + mục 8 nhân sự theo kỳ ─── */
function block2(m) {
  const L = m.per.labels, n = L.length, U = m.per.unit;
  const g = makeGrid();
  const C = { fc: n + 1, bar: n + 2, tot: n + 3, pp: n + 4, pt: n + 5 };   // fc: nấc "hạn" của đường dự báo ở mục 7 · không còn cột Tăng ca / Tác vụ chính (tăng ca xem mục 10)
  const W = C.pt, b = m.burn, cmp = b.teams[0]?.k != null, dc = (v) => (v > 0 ? "#9a3b3b" : "#2f6f55");
  let r = 0;
  /* mục 7 — giờ lũy kế so với kế hoạch: biểu đồ đường, bảng số thẳng cột ngay dưới; bên phải: chênh theo bộ phận */
  r = title(g, r, 0, W, "7", burnTitle(m));
  const RW = Math.max(12, b.teams.length + 2 - (b.plan ? 3 : 2));
  g.charts.push({ kind: "burn", r, rows: RW, c0: 0, c1: C.fc });
  [[burnListTitle(m), C.bar], ...(cmp ? [["Thực tế", C.tot], ["K.hoạch", C.pp], ["Chênh", C.pt]] : [["Giờ", C.tot], ["%", C.pp], ["", C.pt]])].forEach(([h, c]) => g.put(r, c, h, { ...TH(c === C.bar ? "left" : "right"), alignment: { horizontal: c === C.bar ? "left" : "right", vertical: "center", wrapText: true } }));
  g.height(r, 26);
  b.teams.forEach((t, i) => {
    const q = r + 1 + i; g.put(q, C.bar, t.name, TD()); g.put(q, C.tot, r1(t.a), TD({ h: "right", b: !cmp }), NUM);
    if (cmp) { g.put(q, C.pp, r1(t.k), TD({ h: "right", c: "#6b7f99" }), NUM); g.put(q, C.pt, r1(t.d), TD({ h: "right", b: true, c: dc(t.d) }), SGN); }
    else { g.put(q, C.pp, t.a / (m.total || 1), TD({ h: "right" }), PCT); g.put(q, C.pt, "", TD()); }
  });
  if (cmp) { const s = burnSum(b.teams), sm = (h, c) => st({ b: true, bt: ["medium", "#1b2a49"], h, ...(c ? { c } : {}) });
    g.put(r + 1 + b.teams.length, C.bar, "Tổng", sm("left")); g.put(r + 1 + b.teams.length, C.tot, r1(s.a), sm("right"), NUM); g.put(r + 1 + b.teams.length, C.pp, r1(s.k), sm("right"), NUM); g.put(r + 1 + b.teams.length, C.pt, r1(s.d), sm("right", dc(s.d)), SGN); }
  r += RW;
  g.put(r, 0, "Giờ lũy kế", TH()); L.forEach((w, i) => g.put(r, 1 + i, w, TH("center"))); g.put(r, C.fc, b.fc ? `Hạn ${ddmm(b.fc.day)}` : "", TH("center")); r++;
  g.put(r, 0, "Thực tế", TD({ sz: 8 })); b.act.forEach((v, i) => g.put(r, 1 + i, r1(v), TD({ b: true, h: "center" }), NUM)); g.put(r, C.fc, "", TD()); r++;
  if (b.plan) { g.put(r, 0, planName(m), TD({ sz: 8, c: "#6b7f99" })); b.plan.forEach((v, i) => g.put(r, 1 + i, r1(v), TD({ h: "center", c: "#6b7f99" }), NUM)); g.put(r, C.fc, "", TD()); r++; }
  r++;
  r = title(g, r, 0, W, "8", `Nhân sự theo ${U}`);
  g.put(r, 0, "", TH());
  L.forEach((w, i) => g.put(r, 1 + i, w, TH("center")));
  g.put(r, C.fc, "", TH());
  [["", C.bar], ["Tổng", C.tot], ["% dự án", C.pp], ["% bộ phận", C.pt]].forEach(([h, c]) => g.put(r, c, h, TH("right")));
  r++;
  const hmax = Math.max(1, ...m.people.map((p) => p.h)), vmax = Math.max(1, ...m.people.flatMap((p) => p.per));
  const DK = { bg: "#1b2a49", c: "#ffffff", b: true };
  for (const d of m.depts) {
    g.put(r, 0, `PHÒNG ${d.name.toUpperCase()}`, st(DK));
    d.teams.reduce((acc, t) => acc.map((v, i) => v + t.per[i]), Array(n).fill(0)).forEach((v, i) => g.put(r, 1 + i, r1(v), st({ ...DK, h: "center", bw: 1 }), NUM));
    g.box(r, C.fc, r, C.bar, "", st(DK)); g.put(r, C.tot, r1(d.h), st({ ...DK, h: "right" }), NUM);
    g.put(r, C.pp, d.h / (m.total || 1), st({ ...DK, h: "right" }), PCT);
    g.put(r, C.pt, "", st(DK));
    r++;
    for (const t of d.teams) {
      const [c, bg] = t.color, TS = { bg, c, b: true };
      g.put(r, 0, t.name, st(TS));
      t.per.forEach((v, i) => g.put(r, 1 + i, v ? r1(v) : "·", st({ ...TS, h: "center", bw: 1 }), v ? NUM : undefined));
      g.box(r, C.fc, r, C.bar, "", st(TS)); g.put(r, C.tot, r1(t.h), st({ ...TS, h: "right" }), NUM);
      g.put(r, C.pp, t.h / (m.total || 1), st({ ...TS, h: "right" }), PCT);
      g.put(r, C.pt, "", st(TS));
      r++;
      for (const p of t.mem) {
        g.put(r, 0, `   ${p.name}${p.level ? ` · ${p.level}` : ""}`, TD({ b: false }));
        p.per.forEach((v, i) => {
          const a = v ? 0.08 + 0.82 * Math.min(1, v / vmax) : 0;
          g.put(r, 1 + i, v ? r1(v) : "·", st({ h: "center", bw: 1, bg: v ? tintOf(c, 0.12 + 0.83 * Math.min(1, v / vmax)) : null, c: !v ? "#cbd5e1" : 0.12 + 0.83 * Math.min(1, v / vmax) > 0.5 ? "#ffffff" : "#0f172a" }), v ? NUM : undefined);
        });
        g.box(r, C.fc, r, C.bar, bar(p.h / hmax), TD({ c })); g.put(r, C.tot, r1(p.h), TD({ h: "right", b: true }), NUM);
        g.put(r, C.pp, p.h / (m.total || 1), TD({ h: "right" }), PCT);
        g.put(r, C.pt, p.h / (t.h || 1), TD({ h: "right", c: "#64748b" }), PCT);
        r++;
      }
    }
  }

  /* trải hết bề ngang như PDF: mỗi cột kỳ chiếm k cột chung, phần dư dồn vào cột thanh (tối thiểu 4 cột chung để đủ chỗ cho tên bộ phận ở mục 7) */
  const F = total(m) - 2 - 4, k = Math.max(1, Math.min(4, Math.floor((F - 4) / (n + 1)))), spans = [2, ...Array(n + 1).fill(k)]; spans[C.bar] = Math.max(4, F - (n + 1) * k); spans[C.pt] = 2;
  return { g, spans };
}


/* ─── khối 3: mục 9 tác vụ × nhân sự ─── */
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
      g.put(r, CB, bar(t.h / tmax), TD({ sz: 7, c: t.rank <= 10 ? "#2f4b7c" : "#94a3b8" }));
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
  const F = total(m) - 2 - 2, k = Math.max(1, Math.min(4, Math.floor((F - 3) / N))), spans = [1, 1, ...Array(N).fill(k)]; spans[CB] = Math.max(2, F - N * k);
  return { g, spans };
}


/* ─── khối 4: mục 10 tăng ca ─── */
function block4(m) {
  const g = makeGrid(), B = m.bands.length, W = 3 + B;
  let r = title(g, 0, 0, W, "10", `Tăng ca · ${r1(m.ot)} h (${Math.round((m.ot / m.total) * 100)}%)`);
  ["Nhân sự", "Bộ phận", "Tác vụ", ...m.bands.map((b, i) => `OT${i + 1} (${b.label})`), "Tổng"].forEach((h, i) => g.put(r, i, h, TH(i > 2 ? "right" : "left"))); r++;
  for (const p of m.otPeople) p.rows.forEach((o, j) => {
    g.put(r, 0, j ? "" : `${p.name}${p.level ? ` · ${p.level}` : ""}`, TD({ b: true })); g.put(r, 1, j ? "" : p.team, TD()); g.put(r, 2, o.name, TD());
    m.bands.forEach((b, i) => g.put(r, 3 + i, o.b[b.k] ? r1(o.b[b.k]) : "—", TD({ h: "right" }), NUM)); g.put(r, W, r1(o.h), TD({ h: "right", b: true }), NUM); r++;
  });
  const sum = st({ b: true, bt: ["medium", "#1b2a49"], h: "right" });
  g.put(r, 0, "Tổng", { ...sum, alignment: { horizontal: "left", vertical: "center" } }); g.put(r, 1, "", sum); g.put(r, 2, "", sum);
  m.bands.forEach((b, i) => g.put(r, 3 + i, r1(m.otByTask.reduce((a, o) => a + (o.b[b.k] || 0), 0)), sum, NUM)); g.put(r, W, r1(m.ot), sum, NUM);
  const k = Math.max(2, Math.min(4, Math.floor(10 / (B + 1))));
  return { g, spans: [2, 2, Math.max(4, total(m) - 4 - k * (B + 1)), ...Array(B + 1).fill(k)] };
}

/* ─── khối 5: mục 11 giờ + chi phí nhân công trực tiếp theo cấp bậc › nhân sự (số liệu: core/cost.js, cùng bảng với PDF) ─── */
const VND = "#,##0";
function block5(m) {
  const g = makeGrid(), c = m.cost, S = c.sum, H = ["Giờ thường", "Tăng ca", "T.ca quy đổi", "Tổng giờ", "% giờ", ...(c.show ? ["Đơn giá (đ/h)", "Tiền giờ thường", "Tiền tăng ca", "Thành tiền (đ)", "% tiền"] : [])], W = 1 + H.length;
  let r = title(g, 0, 0, W, "11", costTitle(m));
  ["Cấp bậc › Nhân sự", "Vai trò", ...H].forEach((h, i) => g.put(r, i, h, TH(i > 1 ? "right" : "left"))); r++;
  const line = (name, role, o, s, tot) => {
    const R = st({ ...s, h: "right" }), hr = (v) => (v ? r1(v) : "—"), vnd = (v) => (v ? Math.round(v) : "—");
    g.put(r, 0, name, st(s)); g.put(r, 1, role, st(s));
    [[hr(o.n), NUM], [hr(o.ot), NUM], [hr(o.w), NUM], [r1(o.h), NUM], [o.h / (S.h || 1), PCT],
      ...(c.show ? [[tot ? "" : o.rates.length === 1 ? o.rates[0] : rateText(o), VND], [vnd(o.nCost), VND], [vnd(o.oCost), VND], [costOrNull(o) == null ? "—" : Math.round(o.cost), VND], [o.rates.length ? o.cost / (S.cost || 1) : "—", PCT]] : [])]
      .forEach(([v, z], i) => g.put(r, 2 + i, v, R, z));
    r++;
  };
  for (const L of c.list) {
    line(`${L.name} · ${L.mem.length} người`, L.role, L, { bg: "#f1f5f9", b: true, bt: ["thin", "#cbd5e1"] });
    for (const p of L.mem) line(`   ${p.name}`, p.role, p, { bb: ["thin", "#f1f5f9"] });
  }
  line("Tổng", "", S, { b: true, bt: ["medium", "#1b2a49"] }, true);
  for (const t of costNotes(c, r1, !!m.full)) { g.box(r, 0, r, W, t, NOTE); r++; }
  return { g, spans: [2, Math.max(3, total(m) - 2 - 2 * H.length - (c.show ? 1 : 0)), ...H.map((h) => (/^Đơn giá/.test(h) ? 3 : 2))] };
}

/* ─── khối 6: mục 12 chi phí đầy đủ theo tháng (số liệu: core/overhead.js) ─── */
function block6(m) {
  const g = makeGrid(), { list, sum } = m.full, FP = fullParts(sum), H = ["Giờ dự án", "% giờ của tháng", ...FP.map(([, n]) => n), "Chi phí đầy đủ (đ)", "Đầy đủ / giờ (đ)"], W = H.length;
  let r = title(g, 0, 0, W, "12", fullTitle(m));
  ["Tháng", ...H].forEach((h, i) => g.put(r, i, h, TH(i ? "right" : "left"))); r++;
  const line = (name, x, s, tot) => {
    const R = st({ ...s, h: "right" }); g.put(r, 0, name, st(s)); g.put(r, 1, r1(x.h), R, NUM); g.put(r, 2, tot ? "" : x.share, R, PCT1);
    [...FP.map(([k]) => x[k]), x.t, x.t / (x.h || 1)].forEach((v, i) => g.put(r, 3 + i, Math.round(v), i === FP.length ? st({ ...s, h: "right", b: true }) : R, VND)); r++;
  };
  list.forEach((x) => line(ymText(x.ym), x, { bb: ["thin", "#f1f5f9"] })); line("Tổng", sum, { b: true, bt: ["medium", "#1b2a49"] }, true);
  FP.forEach(([k], i) => g.put(r, 3 + i, sum[k] / (sum.t || 1), st({ h: "right", c: "#64748b" }), PCT)); g.put(r, 0, "Tỷ trọng", st({ c: "#64748b" })); r++;
  for (const t of fullNotes(m.full)) { g.box(r, 0, r, W, t, NOTE); r++; }
  const k = Math.max(2, Math.floor((total(m) - 2) / W)), spans = [2, ...H.map(() => k)]; spans[W] = Math.max(2, total(m) - 2 - k * (W - 1));
  return { g, spans };
}

/* ─── số liệu ─────────────────────────────────────────────────────────────── */
/* xuất một tháng: thay các cột tuần của buildReport bằng tuần TRONG tháng, kế hoạch chia theo giờ chuẩn của các ngày thuộc tháng */
function monthWeeks(m, ctx) {
  const { ym, plan, y0, nY, cfg, now, std } = ctx, pid = m.project.id, pm = roleParentMap(cfg), h = cfg.hours || {}, thisMon = fmt(mondayOf(now));
  const day = [1, 2, 3, 4, 5, 6, 7].map((i) => Number(i < 6 ? h.weekday ?? 8 : i === 6 ? h.sat ?? 4 : h.sun ?? 0) || 0), sum = day.reduce((a, x) => a + x, 0) || 1;
  const [y, mo] = ym.split("-").map(Number), end = mondayOf(new Date(y, mo, 0)), act = {}, wk = [], team = {};
  for (const x of ctx.rows) { const w = fmt(mondayOf(parseD(x.ngay))); act[w] = (act[w] || 0) + Number(x.gio); }
  for (let d = mondayOf(new Date(y, mo - 1, 1)); d <= end && fmt(d) <= thisMon; d = addDays(d, 7)) {
    const w = fmt(d), share = day.reduce((a, x, i) => a + (fmt(addDays(d, i)).startsWith(ym) ? x : 0), 0) / sum; let k = 0;
    if (!share && !act[w]) continue;   // tuần chỉ dính Chủ nhật của tháng, không ai chấm
    for (const [rid, arr] of Object.entries(plan?.[pid] || {})) {
      const v = planHoursOfWeek({ [pid]: { [rid]: arr } }, pid, y0, nY, d, std) * share; k += v;
      if (w < thisMon && v) { const t = parentRole(pm, rid); team[t] = (team[t] || 0) + v; }
    }
    wk.push({ w, a: act[w] || 0, k, past: w < thisMon });
  }
  const past = wk.filter((x) => x.past); let cum = 0;
  Object.assign(m, { earlier: false, hasPlan: wk.some((x) => x.k > 0), nPastWeeks: past.length, planDone: past.reduce((a, x) => a + x.k, 0), actualDone: past.reduce((a, x) => a + x.a, 0),
    weekLabels: wk.map((x) => ddmm(x.w)), weekRows: { actual: wk.map((x) => x.a), plan: wk.map((x) => x.k), cum: wk.map((x) => (x.past ? (cum += x.a - x.k) : null)) } });
  m.teams.forEach((t) => { t.plan = m.hasPlan ? team[t.id] || 0 : null; });
  Object.assign(m.burn, { plan: m.hasPlan ? m.per.weeks.map((w) => wk.reduce((a, x) => a + (x.w <= w ? x.k : 0), 0)) : null, upto: past.length ? past[past.length - 1].w : "", teams: burnTeams(m.teams, m.hasPlan && past.length ? team : null) });
}

function modelOf(p, ctx) {
  const limited = ctx.ym ? `Tháng ${ctx.ym.slice(5)}/${ctx.ym.slice(0, 4)}` : ctx.onlyListed ? "nhân sự trong phòng" : "";
  const base = p.proj || { id: p.id, code: p.code, name: p.name }, project = limited ? { ...base, budgets: {}, deadlines: {} } : base;
  const m = buildReport({ cfg: ctx.cfg, project, me: ctx.me, now: ctx.now,
    src: { sent: p.rows, unsent: ctx.unsent.filter((x) => x.project_id === p.id), plan: limited ? null : ctx.plan, y0: ctx.y0, y1: ctx.y0 + ctx.nY - 1, std: ctx.std, rates: ctx.rates ?? null, base: ctx.base ?? null, ym: ctx.ym || "", revs: limited ? null : ctx.revs?.filter((x) => x.projectId === p.id) || null } });
  if (limited) { m.limited = limited; m.ym = ctx.ym; m.focus = null; if (ctx.ym && !ctx.onlyListed) monthWeeks(m, { ...ctx, rows: p.rows }); }
  return prepareReport(m);
}

/* ─── sheet ───────────────────────────────────────────────────────────────── */
export const projSheet = (X, p, ctx, backTo) => reportSheet(X, modelOf(p, ctx), { sheet: p.sheet, footer: pName(p), backTo });

/* m = số liệu báo cáo (buildReport + prepareReport). backTo: tên sheet của link "← …", bỏ trống thì không có link (file Excel của Dashboard) */
export function reportSheet(X, m, { sheet, footer, backTo = "" }) {
  const S = stack([block1(m), block2(m), block3(m), ...(m.ot ? [block4(m)] : []), block5(m), ...(m.full?.list.length ? [block6(m)] : [])]), G = S.G, A = (r, c) => X.utils.encode_cell({ r, c });
  const pages = [...S.starts.slice(0, 3), S.starts[m.ot ? 4 : 3]];   // mỗi trang in bắt đầu ở: khối 1 · 2 · 3 (kèm tăng ca) · 5 (kèm chi phí đầy đủ)
  if (backTo) G.put(4, 0, `← ${backTo}`, st({ c: LINK }));
  /* biểu đồ */
  const px = S.widths.map((w) => w * 7 + 5), wOf = (a, b) => px.slice(a, b + 1).reduce((x, y) => x + y, 0), ref = (r, a, b) => rangeRef(sheet, `${A(r, a)}:${A(r, b)}`);
  const charts = G.charts.map((c) => {
    const left = wOf(0, 1) / wOf(c.c0, c.c1), at = { from: [c.r, c.c0], to: [c.r + c.rows, c.c1 + 1] };
    if (c.kind === "weeks") {
      const n = m.weekLabels.length, q = c.r + c.rows, row = (d, vals, rgb, name) => ({ name, f: ref(q + d, 2, 1 + n), vals: vals.map(r1), rgb });   // bảng số ngay dưới: tiêu đề tuần · Thực tế · Kế hoạch
      return { ...at, xml: chartXml({ cats: { f: ref(q, 2, 1 + n), vals: m.weekLabels }, bars: [row(1, m.weekRows.actual, "#2f4b7c", "Thực tế")], total: row(1, m.weekRows.actual), plan: m.hasPlan ? row(2, m.weekRows.plan, "#6b7f99") : null, left, legend: false, labels: false }) };
    }
    /* mục 7: số liệu ghi chữ trắng, liền nhau, ở các ô sau lưng biểu đồ (bảng nhìn thấy bên dưới có ô gộp nên không dùng làm nguồn được). Cột cuối = hạn (điểm dự báo) */
    const L = m.per.labels, n = L.length, b = m.burn, W = st({ c: "#ffffff", sz: 8, h: "center" }), k = (c.c1 - 1) / (n + 1), N = n + (b.fc ? 1 : 0), pad = b.fc ? [null] : [];
    let d = 0; const back = (vals) => { vals.forEach((v, i) => { if (v != null) G.put(c.r + d, 2 + i, v, W, typeof v === "number" ? NUM : undefined); }); return { f: ref(c.r + d++, 2, 1 + N), vals }; };
    const act = b.act.map(r1), lines = [], cats = back(b.fc ? [...L, `Hạn ${ddmm(b.fc.day)}`] : L);
    if (b.budget) lines.push({ name: "Giờ dự kiến", ...back(Array(N).fill(r1(b.budget))), rgb: "#6b5b3e", dash: "dash", w: 1.25 });
    if (b.plan) lines.push({ name: planName(m), ...back([...b.plan.map(r1), ...pad]), rgb: "#8a94a6", marker: n === 1 });
    if (b.fc) lines.push({ name: "Dự báo tới hạn", ...back([...Array(n - 1).fill(null), act[n - 1], Math.round(b.fc.h)]), rgb: "#2f4b7c", dash: "sysDot", w: 2, marker: true, labels: "t", hide: [n - 1], fmt: "&quot;~&quot;General" });
    lines.push({ name: "Thực tế", ...back([...act, ...pad]), rgb: "#2f4b7c", w: 2.25, marker: true });
    /* không có hạn: biểu đồ dừng ở cột kỳ cuối để điểm vẫn thẳng hàng */
    const end = b.fc ? c.c1 : c.c1 - k;
    return { from: at.from, to: [at.to[0], end + 1], xml: lineChartXml({ cats, lines, left: wOf(0, 1) / wOf(0, end) }) };
  });
  /* thanh → data bar, gom theo màu */
  const ends = new Map(G.merges.map(({ s, e }) => [`${s.r},${s.c}`, e])), byCol = new Map();
  for (const [k, c] of G.cells) {
    if (c.v?.bar == null) continue;
    const [r, x] = k.split(",").map(Number), e = ends.get(k) || { r, c: x }, col = c.s.font.color.rgb;
    byCol.set(col, [...(byCol.get(col) || []), `${A(r, x)}:${A(e.r, e.c)}`]); c.v = Math.round(c.v.bar * 1000) / 1000; c.z = ";;;";
  }
  const { cf, ext } = dataBars([...byCol].map(([col, q]) => [q.join(" "), col]));
  const ws = toSheet(X, G, S.widths);
  if (backTo) link(ws, X, 4, 0, backTo);
  return { ws, freeze: [3, 0], extra: cf, ext, charts, print: { scale: printScale({ ...S, starts: pages }), breaks: pages.slice(1), footer }, total: m.total };
}
