/* ARTIUS TIME v13.88 — SHEET MỘT DỰ ÁN trong file dữ liệu chấm công, thể hiện như khung chi tiết dự án ở Dashboard › Tiến độ dự án:
     dòng giai đoạn (giờ / dự kiến / % / dự báo) → 3 khối cạnh nhau: Giờ theo tuần (biểu đồ thật + bảng số) · Nhân sự · Tác vụ → Tăng ca theo tác vụ × khung giờ.
   Cách tính theo ProjectProgress / ProjectWeekChart / calc.buildPhaseInfo, nhưng gộp CẢ dự án (Dashboard tách theo giai đoạn đang bấm):
     · tuần từ cột kế hoạch đầu tiên (hoặc tuần chấm đầu tiên) tới tuần này; tổng kết chỉ lấy tuần đã qua
     · Tác vụ không gồm tăng ca; % tính trên tổng giờ dự án
   ctx.full = false (xuất một tháng, hoặc tài khoản trưởng phòng chỉ thấy người của phòng): giờ không đủ cả dự án nên KHÔNG so với giờ dự kiến / dự báo.
   Xuất một tháng: tuần đầu / cuối chỉ tính phần ngày trong tháng, kế hoạch chia theo giờ chuẩn của các ngày đó. */
import { addDays, fmt, mondayOf, parseD, weeklyTarget } from "../core/date.jsx";
import { PHASES, phaseColor, projBudgets, projPhaseIsOpen } from "../core/domain.jsx";
import { daysBetween, otLevel, phaseForecast } from "./dashboard/calc.jsx";
import { firstPlanMonday, planHoursOfWeek } from "./planning/planCalc.js";
import { TD, TH, makeGrid, st, toSheet } from "./report/reportXlsx.js";

export const NUM = "General", LINK = "#2f4b7c", SUM = { b: true, bt: ["medium", "#1b2a49"] };
export const H1 = st({ sz: 14, b: true }), SUB = st({ c: "#64748b" });
export const r2 = (h) => Math.round((Number(h) || 0) * 100) / 100;
export const link = (ws, X, r, c, sheet) => { ws[X.utils.encode_cell({ r, c })].l = { Target: `#'${sheet.replace(/'/g, "''")}'!A1`, Tooltip: sheet }; };
export const pName = (p) => (p.code ? `${p.code} · ${p.name}` : p.name);

const TEAL = "14B8A6", GOOD = "#2f6f55", WARN = "#8a5a1f", BAD = "#9a3b3b", MUTE = "#64748b";
const text = (n) => (n == null || typeof n === "boolean" ? "" : Array.isArray(n) ? n.map(text).join("") : typeof n === "object" ? text(n.props?.children) : String(n));   // câu dự báo của Dashboard (JSX) → chữ thường

/* ─── số liệu ─────────────────────────────────────────────────────────────── */
function weeksOf(p, ctx) {
  const { plan, y0, nY, hours, ym, now } = ctx, ks = Object.keys(p.w).sort(), thisMon = fmt(mondayOf(now)), std = weeklyTarget(hours) || 44;
  const usePlan = plan && !p.out;
  let a = parseD(ks[0]), z = parseD(ks[ks.length - 1]);
  if (ym) {
    a = mondayOf(parseD(`${ym}-01`)); const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
    z = mondayOf(new Date(y, m, 0)); if (fmt(z) > thisMon) z = parseD(thisMon);
  } else {
    if (p.open && (parseD(thisMon) - z) / 864e5 <= 56 && fmt(z) < thisMon) z = parseD(thisMon);
    const fp = usePlan ? firstPlanMonday(plan, p.id, y0) : null;
    if (fp && fp < a) a = fp;
  }
  const perDay = [1, 2, 3, 4, 5, 6, 7].map((i) => Number(i < 6 ? hours?.weekday ?? 8 : i === 6 ? hours?.sat ?? 4 : hours?.sun ?? 0) || 0);
  const out = [];
  for (let m = new Date(a); m <= z && out.length < 520; m = addDays(m, 7)) {
    const mon = fmt(m), ph = p.w[mon] || {};
    const share = ym ? perDay.reduce((s, h, i) => s + (fmt(addDays(m, i)).startsWith(ym) ? h : 0), 0) / (perDay.reduce((s, h) => s + h, 0) || 1) : 1;
    out.push({ mon, ph, h: Object.values(ph).reduce((s, v) => s + v, 0), kh: usePlan ? planHoursOfWeek(plan, p.id, y0, nY, m, std) * share : null, past: mon < thisMon });
  }
  return out;
}

function phasesOf(p, ctx) {
  const b = projBudgets(p.proj), today = new Date(ctx.now); today.setHours(0, 0, 0, 0);
  const ids = [...new Set([...PHASES.map((x) => x.id), ...Object.keys(p.ph)])];
  return ids.map((id) => {
    const h = p.ph[id]?.h || 0, open = projPhaseIsOpen(p.proj, id), bud = b[id] || 0;
    let fc = null;
    if (ctx.full && open && h > 0) {
      const x = p.ph[id], last = parseD(x.last), thisMon = mondayOf(today), first = mondayOf(parseD(x.first)), done = [];
      for (let m = first; m < thisMon; m = addDays(m, 7)) done.push(p.w[fmt(m)]?.[id] || 0);
      const l4 = done.slice(-4);
      fc = phaseForecast({ b: bud, h }, { idleDays: daysBetween(last, today), last, rate: l4.length ? l4.reduce((s, v) => s + v, 0) / 4 : null });
    }
    return { id, name: PHASES.find((x) => x.id === id)?.name || "", h, open, b: bud, fc };
  }).filter((x) => x.h > 0 || (ctx.full && x.b > 0));
}

/* ─── sheet ───────────────────────────────────────────────────────────────── */
export function projSheet(X, d, p, ctx, backTo) {
  const g = makeGrid(), A = (r, c) => X.utils.encode_cell({ r, c });
  const phs = p.out ? [] : phasesOf(p, ctx), wk = weeksOf(p, ctx), used = phs.filter((x) => x.h > 0);
  const split = used.length > 1 ? used : [], hasPlan = wk.some((w) => w.kh > 0);
  /* cột: [Tuần · (từng giai đoạn) · Thực tế · Kế hoạch · Chênh] gap [Nhân sự · Vai trò · Giờ · % · thanh] gap [Tác vụ · Giờ · % · thanh] */
  const cAct = 1 + split.length, cPlan = cAct + 1, cDif = cAct + 2, E0 = cDif + 2, T0 = E0 + 6, END = T0 + 3;
  const pc = (h) => h / (p.h || 1), bars = [];
  g.put(0, 0, pName(p), H1); g.height(0, 24);
  g.put(1, 0, `${ctx.span} · ${r2(p.h)} h · tăng ca ${r2(p.ot)} h · ${p.people.size} nhân sự · ${p.tk.size} tác vụ`, SUB);
  g.put(2, 0, `← ${backTo}`, st({ c: LINK }));
  let r = 4;

  /* giai đoạn */
  if (phs.length) {
    /* Giai đoạn · Trạng thái nằm trên khối trái; Giờ · Dự kiến · % · Dự báo trên các cột nhân sự trở đi (tránh cột đệm hẹp) */
    g.box(r, 0, r, cDif - 1, "Giai đoạn", TH()); g.box(r, cDif, r, cDif + 1, "Trạng thái", TH()); g.put(r, E0, "Giờ", TH("right"));
    g.put(r, E0 + 1, ctx.full ? "Giờ dự kiến" : "", TH("right")); g.box(r, E0 + 2, r, E0 + 3, ctx.full ? "% đã dùng" : "", TH("right")); g.box(r, E0 + 4, r, END, ctx.full ? "   Dự báo" : "", TH()); r++;
    for (const x of phs) {
      const q = ctx.full && x.b ? x.h / x.b : null, col = q == null ? undefined : q > 1 ? BAD : q >= 0.8 ? WARN : GOOD;
      const fcT = x.fc ? text(x.fc.short) : ctx.full && x.b && x.h > x.b ? `Vượt ${r2(x.h - x.b)} h` : "";
      g.box(r, 0, r, cDif - 1, `${x.id} · ${x.name}`, TD({ b: true })); g.box(r, cDif, r, cDif + 1, x.open ? "đang mở" : "đóng", TD({ c: x.open ? GOOD : MUTE }));
      g.put(r, E0, r2(x.h), TD({ h: "right", b: true }), NUM); g.put(r, E0 + 1, ctx.full && x.b ? r2(x.b) : "", TD({ h: "right" }), ctx.full && x.b ? NUM : undefined);
      g.box(r, E0 + 2, r, E0 + 3, q ?? "", TD({ b: true, c: col, h: "right" }), q != null ? "0%" : undefined);
      g.box(r, E0 + 4, r, END, fcT ? `   ${fcT}` : "", TD({ c: { over: BAD, warn: WARN, ok: GOOD }[x.fc?.cls || "over"] || MUTE }));
      r++;
    }
    r += 1;
  }

  /* ba khối */
  const top = r, HD = (c1, c2, t) => g.box(top, c1, top, c2, t, st({ b: true, c: "#1b2a49", bg: "#e8edf5" }));
  g.height(top, 20);
  HD(0, cDif, `Giờ theo tuần${hasPlan ? " (đường nét đứt = kế hoạch)" : ""}`); HD(E0, E0 + 4, `Nhân sự (${p.people.size})`); HD(T0, END, `Tác vụ (${p.tk.size})`);
  const CH = 15, wt = top + 1 + CH;   // biểu đồ cao CH dòng, bảng số ngay dưới
  ["Tuần", ...split.map((x) => x.id), "Thực tế", hasPlan ? "Kế hoạch" : "", hasPlan ? "Chênh" : ""].forEach((h, i) => g.put(wt, i, h, TH(i ? "right" : "left")));
  const dLab = (w) => `${w.mon.slice(8, 10)}/${w.mon.slice(5, 7)}${wk.length > 52 ? `/${w.mon.slice(2, 4)}` : ""}`;
  let y = wt + 1;
  for (const w of wk) {
    g.put(y, 0, dLab(w), TD());
    split.forEach((x, i) => g.put(y, 1 + i, w.ph[x.id] ? r2(w.ph[x.id]) : "", TD({ h: "right", c: MUTE }), w.ph[x.id] ? NUM : undefined));
    g.put(y, cAct, r2(w.h), TD({ h: "right", b: true }), NUM);
    const df = w.h - (w.kh || 0);
    g.put(y, cPlan, hasPlan ? r2(w.kh) : "", TD({ h: "right", c: MUTE }), hasPlan ? NUM : undefined);
    g.put(y, cDif, hasPlan && w.past ? r2(df) : "", TD({ h: "right", c: df > 0 ? BAD : GOOD }), hasPlan && w.past ? "+General;-General;0" : undefined);
    y++;
  }
  const past = wk.filter((w) => w.past), sH = past.reduce((a, w) => a + w.h, 0), sK = past.reduce((a, w) => a + (w.kh || 0), 0);
  if (hasPlan && past.length) {
    g.box(y, 0, y, cAct - 1, `${past.length} tuần đã qua`, st(SUM)); g.put(y, cAct, r2(sH), st({ ...SUM, h: "right" }), NUM);
    g.put(y, cPlan, r2(sK), st({ ...SUM, h: "right" }), NUM); g.put(y, cDif, r2(sH - sK), st({ ...SUM, h: "right", c: sH > sK ? BAD : GOOD }), "+General;-General;0"); y++;
  } else { g.box(y, 0, y, cAct - 1, "Tổng", st(SUM)); g.put(y, cAct, r2(p.h), st({ ...SUM, h: "right" }), NUM); y++; }
  let bottom = y;

  const kv = (c0, list, role) => {   // danh sách tên · giờ · % · thanh, như KvList của Dashboard
    const n = role ? 2 : 1, a = top + 2; let q = top + 1;
    [role ? "Nhân sự" : "Tác vụ", ...(role ? ["Vai trò"] : []), "Giờ", "%", ""].forEach((h, i) => g.put(q, c0 + i, h, TH(i >= n ? "right" : "left"))); q++;
    for (const x of list) {
      g.put(q, c0, x.name, TD({ b: !!role })); if (role) g.put(q, c0 + 1, x.role, TD({ c: MUTE }));
      g.put(q, c0 + n, r2(x.h), TD({ h: "right", b: true }), NUM); g.put(q, c0 + n + 1, pc(x.h), TD({ h: "right", c: MUTE }), "0%"); g.put(q, c0 + n + 2, r2(x.h), TD(), NUM); q++;
    }
    if (list.length) bars.push([a, q - 1, c0 + n + 2]);
    if (!role && p.ot) { g.put(q, c0, "Tăng ca (xem bên dưới)", TD({ c: MUTE })); g.put(q, c0 + 1, r2(p.ot), TD({ h: "right", c: MUTE }), NUM); g.put(q, c0 + 2, pc(p.ot), TD({ h: "right", c: MUTE }), "0%"); g.put(q, c0 + 3, "", TD()); q++; }
    g.put(q, c0, "Tổng", st(SUM)); if (role) g.put(q, c0 + 1, "", st(SUM)); g.put(q, c0 + n, r2(p.h), st({ ...SUM, h: "right" }), NUM); g.put(q, c0 + n + 1, 1, st({ ...SUM, h: "right" }), "0%"); g.put(q, c0 + n + 2, "", st(SUM)); q++;
    bottom = Math.max(bottom, q);
  };
  kv(E0, [...p.people.values()].sort((a, b) => b.h - a.h).map((n) => { const e = d.empOf.get(n.id); return { name: e.name, role: e.role, h: n.h }; }), true);
  kv(T0, [...p.tk.values()].sort((a, b) => b.h - a.h), false);

  /* tăng ca */
  r = bottom + 1;
  if (p.ot > 0) {
    const pct = Math.round(pc(p.ot) * 100), lv = otLevel(pct), bands = [...p.bands.entries()].sort((a, b) => a[1].localeCompare(b[1])), sp = [...p.otR.values()].reduce((a, x) => a + x.special, 0);
    const lvT = { ok: "trong mức bình thường (0–15%)", mid: "mức trung bình, cần theo dõi (15–25%)", hi: "cao, dấu hiệu áp lực tiến độ (>25%)" }[lv];
    g.box(r, 0, r, END, `Tăng ca · ${r2(p.ot)} h · ${pct}% tổng giờ · ${lvT}`, st({ b: true, bg: "#e8edf5", c: { ok: GOOD, mid: WARN, hi: BAD }[lv] })); g.height(r, 20); r++;
    /* cột số xếp từ E0 sang phải, gộp các cột hẹp */
    const slots = [[E0, E0], [E0 + 1, E0 + 1], [E0 + 2, E0 + 3], [E0 + 4, E0 + 5], [T0, T0], [T0 + 1, T0 + 2], [T0 + 3, T0 + 3]], cols = [...bands.map(([k, l]) => [l, (x) => x.b[k] || 0]), ...(sp > 0 ? [["Trong đó CN / lễ", (x) => x.special]] : []), ["Tổng", (x) => x.h]];
    const show = cols.length <= slots.length ? cols : [...cols.slice(0, slots.length - 1), cols[cols.length - 1]];
    g.box(r, 0, r, cDif + 1, "Tác vụ được làm tăng ca", TH()); show.forEach(([l], i) => g.box(r, slots[i][0], r, slots[i][1], l, TH("right"))); r++;
    for (const x of [...p.otR.values()].sort((a, b) => b.h - a.h)) {
      g.box(r, 0, r, cDif + 1, x.name, TD()); show.forEach(([, f], i) => { const v = f(x), last = i === show.length - 1; g.box(r, slots[i][0], r, slots[i][1], v ? r2(v) : "", TD({ h: "right", b: last }), v ? NUM : undefined); }); r++;
    }
    g.box(r, 0, r, cDif + 1, "Tổng", st(SUM));
    show.forEach(([, f], i) => g.box(r, slots[i][0], r, slots[i][1], r2([...p.otR.values()].reduce((a, x) => a + f(x), 0)), st({ ...SUM, h: "right" }), NUM)); r++;
  }

  const wL = cDif + 1 > 4 ? 10 : 14;
  const ws = toSheet(X, g, [12, ...Array(cDif).fill(wL), 3, 24, 22, 9, 7, 16, 3, 46, 9, 7, 16]);
  link(ws, X, 2, 0, backTo);
  let pr = 0;
  const extra = bars.map(([a, z, c]) => `<conditionalFormatting sqref="${A(a, c)}:${A(z, c)}"><cfRule type="dataBar" priority="${++pr}"><dataBar showValue="0"><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FF${TEAL}"/></dataBar></cfRule></conditionalFormatting>`).join("");
  /* biểu đồ: cột chồng theo giai đoạn (màu như Dashboard) + đường kế hoạch nét đứt */
  const sr = split.length ? split.map((x, i) => ({ name: `${x.id} ${x.name}`, col: 1 + i, vals: wk.map((w) => r2(w.ph[x.id])), rgb: phaseColor(x.id).slice(1) }))
    : [{ name: used[0] ? `${used[0].id} ${used[0].name}` : "Thực tế", col: cAct, vals: wk.map((w) => r2(w.h)), rgb: used[0] ? phaseColor(used[0].id).slice(1) : "8A94A6" }];
  const chart = chartXml({ sheet: p.sheet, r1: wt + 2, r2: wt + 1 + wk.length, cats: wk.map(dLab), colName: X.utils.encode_col, bars: sr,
    total: { col: cAct, vals: wk.map((w) => r2(w.h)) }, plan: hasPlan ? { col: cPlan, vals: wk.map((w) => r2(w.kh)) } : null });
  return { ws, freeze: [3, 0], extra, chart: { xml: chart, from: [top + 1, 0], to: [wt, cDif + 1] } };
}

/* ─── biểu đồ Excel (DrawingML) — thư viện không ghi được biểu đồ nên tự viết XML ─── */
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function chartXml({ sheet, r1, r2: rz, cats, colName, bars, total, plan }) {
  const ref = (c) => esc(`'${sheet.replace(/'/g, "''")}'!$${colName(c)}$${r1}:$${colName(c)}$${rz}`);
  const cat = `<c:cat><c:strRef><c:f>${ref(0)}</c:f><c:strCache><c:ptCount val="${cats.length}"/>${cats.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join("")}</c:strCache></c:strRef></c:cat>`;
  const val = (c, vals) => `<c:val><c:numRef><c:f>${ref(c)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join("")}</c:numCache></c:numRef></c:val>`;
  const tx = (t) => `<c:tx><c:v>${esc(t)}</c:v></c:tx>`;
  const font = (rgb, sz = 800, b = 0) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${b}"><a:solidFill><a:srgbClr val="${rgb}"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="vi-VN"/></a:p></c:txPr>`;
  const flags = (v) => `<c:showLegendKey val="0"/><c:showVal val="${v}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>`;
  const n = bars.length, noFill = "<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>";
  const barS = bars.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx(s.name)}<c:spPr><a:solidFill><a:srgbClr val="${s.rgb.toUpperCase()}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>${cat}${val(s.col, s.vals)}</c:ser>`).join("");
  /* đường ẩn mang nhãn tổng giờ trên đầu cột (cột chồng không tự ghi tổng) */
  const totS = `<c:ser><c:idx val="${n}"/><c:order val="${n}"/>${tx("Tổng giờ")}<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>${cats.length <= 20 ? `<c:dLbls><c:numFmt formatCode="0.#;;" sourceLinked="0"/>${noFill}${font("334155", 800)}<c:dLblPos val="t"/>${flags(1)}</c:dLbls>` : ""}${cat}${val(total.col, total.vals)}<c:smooth val="0"/></c:ser>`;
  const planS = plan ? `<c:ser><c:idx val="${n + 1}"/><c:order val="${n + 1}"/>${tx("Kế hoạch")}<c:spPr><a:ln w="22225" cap="flat"><a:solidFill><a:srgbClr val="0284C7"/></a:solidFill><a:prstDash val="dash"/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>${cat}${val(plan.col, plan.vals)}<c:smooth val="0"/></c:ser>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>`
    + `<c:barChart><c:barDir val="col"/><c:grouping val="stacked"/><c:varyColors val="0"/>${barS}<c:gapWidth val="35"/><c:overlap val="100"/><c:axId val="111"/><c:axId val="222"/></c:barChart>`
    + `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${totS}${planS}<c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>`
    + `<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln></c:spPr>${font("64748B")}<c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="1"/></c:catAx>`
    + `<c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${font("64748B")}<c:crossAx val="111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`
    + `</c:plotArea><c:legend><c:legendPos val="b"/><c:legendEntry><c:idx val="${n}"/><c:delete val="1"/></c:legendEntry><c:overlay val="0"/>${font("475569")}</c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>`;
}

/* gắn biểu đồ vào sheet thứ i (đánh số từ 1) của gói xlsx đã giải nén; toU8: chuỗi → bytes. Trả về phần XML <drawing> đã chèn. */
export function attachChart(files, i, k, chart, toU8, fromU8) {
  const NS = "http://schemas.openxmlformats.org", rel = (id, t, target) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="${id}" Type="${NS}/officeDocument/2006/relationships/${t}" Target="${target}"/></Relationships>`;
  const pt = (t, [r, c]) => `<xdr:${t}><xdr:col>${c}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${t === "from" ? 38100 : 0}</xdr:rowOff></xdr:${t}>`;
  files[`xl/charts/chart${k}.xml`] = toU8(chart.xml);
  files[`xl/drawings/drawing${k}.xml`] = toU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="${NS}/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS}/drawingml/2006/main"><xdr:twoCellAnchor>${pt("from", chart.from)}${pt("to", chart.to)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Giờ theo tuần"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS}/drawingml/2006/chart"><c:chart xmlns:c="${NS}/drawingml/2006/chart" xmlns:r="${NS}/officeDocument/2006/relationships" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`);
  files[`xl/drawings/_rels/drawing${k}.xml.rels`] = toU8(rel("rId1", "chart", `../charts/chart${k}.xml`));
  const rk = `xl/worksheets/_rels/sheet${i}.xml.rels`;
  if (files[rk]) throw new Error(`Sheet ${i} đã có liên kết sẵn, không gắn được biểu đồ`);
  files[rk] = toU8(rel("rId1", "drawing", `../drawings/drawing${k}.xml`));
  const sk = `xl/worksheets/sheet${i}.xml`;
  let x = fromU8(files[sk]);
  if (!/xmlns:r=/.test(x.slice(0, 600))) x = x.replace("<worksheet ", `<worksheet xmlns:r="${NS}/officeDocument/2006/relationships" `);
  files[sk] = toU8(x.replace("</worksheet>", '<drawing r:id="rId1"/></worksheet>'));   // <drawing> phải đứng SAU pageSetup / ignoredErrors, sai thứ tự thì Excel báo file hỏng
  const ct = "[Content_Types].xml";
  files[ct] = toU8(fromU8(files[ct]).replace("</Types>", `<Override PartName="/xl/drawings/drawing${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`));
}
