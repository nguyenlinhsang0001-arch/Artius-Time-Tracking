/* ARTIUS TIME v13.88 — sheet "Ngoài dự án" của file dữ liệu chấm công (nghỉ phép, tác vụ chung, trống việc…):
   không có giai đoạn / kế hoạch nên không dùng form báo cáo dự án. Giờ theo tuần (biểu đồ + bảng) · Nhân sự · Tác vụ.
   v13.90: có đơn giá thì thêm cột Chi phí (đ) ở cả ba bảng — khoản này của công ty, không bổ vào dự án. */
import { addDays, fmt, mondayOf, parseD } from "../core/date.jsx";
import { TD, TH, makeGrid, st, toSheet } from "./report/reportXlsx.js";
import { H1, LINK, NUM, SUB, SUM, chartXml, dataBars, link, r2, rangeRef } from "./xlsxParts.js";

const MUTE = "#64748b", BAR = "#2f4b7c";

export function outSheet(X, d, p, ctx, backTo) {
  const g = makeGrid(), A = (r, c) => X.utils.encode_cell({ r, c }), pc = (h) => h / (p.h || 1), bars = [], K = d.showCost ? 1 : 0, VND = "#,##0", vnd = (v) => (v ? Math.round(v) : "—");   // K: có cột chi phí
  const ks = Object.keys(p.w).sort(), wk = [];
  for (let m = parseD(ks[0]); fmt(m) <= ks[ks.length - 1]; m = addDays(m, 7)) wk.push([fmt(mondayOf(m)), p.w[fmt(m)] || 0]);
  const lab = (w) => `${w.slice(8, 10)}/${w.slice(5, 7)}${wk.length > 52 ? `/${w.slice(2, 4)}` : ""}`;
  g.put(0, 0, p.name, H1); g.height(0, 24);
  g.put(1, 0, `${ctx.span} · ${r2(p.h)} h · ${p.people.size} nhân sự · ${p.tk.size} tác vụ${K ? ` · chi phí ${Math.round(p.cost).toLocaleString("vi-VN")} đ` : ""}`, SUB);
  g.put(2, 0, `← ${backTo}`, st({ c: LINK }));
  const top = 4, E0 = 5, T0 = 11 + K, CH = 15, HD = (a, b, t) => g.box(top, a, top, b, t, st({ b: true, c: "#1b2a49", bg: "#eef2f8", bb: ["medium", "#1b2a49"] }));
  g.height(top, 20); HD(0, 3, "Giờ theo tuần"); HD(E0, E0 + 4 + K, `Nhân sự (${p.people.size})`); HD(T0, T0 + 3 + K, `Tác vụ (${p.tk.size})`);
  let r = top + 1 + CH; const a = r + 1;
  g.box(r, 0, r, 1, "Tuần", TH()); if (K) { g.put(r, 2, "Giờ", TH("right")); g.put(r, 3, "Chi phí (đ)", TH("right")); } else g.box(r, 2, r, 3, "Giờ", TH("right")); r++;
  const two = (h, c, s) => { if (K) { g.put(r, 2, r2(h), s, NUM); g.put(r, 3, vnd(c), s, VND); } else g.box(r, 2, r, 3, r2(h), s, NUM); };
  for (const [w, h] of wk) { g.box(r, 0, r, 1, lab(w), TD()); two(h, p.wc[w], TD({ h: "right", b: true })); r++; }
  g.box(r, 0, r, 1, "Tổng", st(SUM)); two(p.h, p.cost, st({ ...SUM, h: "right" }));
  const kv = (c0, list, role) => {
    const n = role ? 2 : 1, mx = Math.max(1, ...list.map((x) => x.h)); let q = top + 1;
    [role ? "Nhân sự" : "Tác vụ", ...(role ? ["Vai trò"] : []), "Giờ", "%", ...(K ? ["Chi phí (đ)"] : []), ""].forEach((h, i) => g.put(q, c0 + i, h, TH(i >= n ? "right" : "left"))); q++;
    const q0 = q;
    for (const x of list) {
      g.put(q, c0, x.name, TD({ b: !!role })); if (role) g.put(q, c0 + 1, x.role, TD({ c: MUTE }));
      g.put(q, c0 + n, r2(x.h), TD({ h: "right", b: true }), NUM); g.put(q, c0 + n + 1, pc(x.h), TD({ h: "right", c: MUTE }), "0%"); if (K) g.put(q, c0 + n + 2, vnd(x.cost), TD({ h: "right", b: true }), VND); g.put(q, c0 + n + 2 + K, Math.round((x.h / mx) * 1000) / 1000, TD(), ";;;"); q++;
    }
    if (list.length) bars.push([`${A(q0, c0 + n + 2 + K)}:${A(q - 1, c0 + n + 2 + K)}`, BAR]);
    g.put(q, c0, "Tổng", st(SUM)); if (role) g.put(q, c0 + 1, "", st(SUM)); g.put(q, c0 + n, r2(p.h), st({ ...SUM, h: "right" }), NUM); g.put(q, c0 + n + 1, 1, st({ ...SUM, h: "right" }), "0%"); if (K) g.put(q, c0 + n + 2, vnd(p.cost), st({ ...SUM, h: "right" }), VND); g.put(q, c0 + n + 2 + K, "", st(SUM)); return q + 1;
  };
  kv(E0, [...p.people.values()].sort((x, y) => y.h - x.h).map((n) => { const e = d.empOf.get(n.id); return { name: e.name, role: [e.role, K ? e.level : ""].filter(Boolean).join(" · "), h: n.h, cost: n.cost }; }), true);
  const qt = kv(T0, [...[...p.tk.values()].sort((x, y) => y.h - x.h), ...(p.ot ? [{ name: "Tăng ca", h: p.ot, cost: p.otCost }] : [])], false);
  if (K) g.put(qt, T0, `Chi phí của công ty, không bổ vào dự án. Nghỉ không lương không tính tiền.${p.miss ? ` ${r2(p.miss)} h chưa có cấp hoặc đơn giá.` : ""}`, st({ sz: 8, c: MUTE, i: true }));
  const cw = K ? [15] : [], ws = toSheet(X, g, [14, 14, 14, 14, 3, 24, K ? 30 : 24, 9, 7, ...cw, 16, 3, 46, 9, 7, ...cw, 16]);
  link(ws, X, 2, 0, backTo);
  const { cf, ext } = dataBars(bars), vals = wk.map(([, h]) => r2(h)), f = rangeRef(p.sheet, `${A(a, 2)}:${A(a + wk.length - 1, 2)}`);
  const xml = chartXml({ cats: { f: rangeRef(p.sheet, `${A(a, 0)}:${A(a + wk.length - 1, 0)}`), vals: wk.map(([w]) => lab(w)) }, bars: [{ name: "Giờ", f, vals, rgb: "#8a94a6" }], total: { f, vals }, plan: null, legend: false, labels: wk.length <= 20 });
  return { ws, freeze: [3, 0], extra: cf, ext, charts: [{ xml, from: [top + 1, 0], to: [top + 1 + CH, 4] }] };
}
