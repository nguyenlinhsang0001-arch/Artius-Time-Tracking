/* ARTIUS TIME v13.84 — DỰNG HTML BÁO CÁO PDF MỘT DỰ ÁN (A4 ngang) từ số liệu của reportData.buildReport.
   Trang 1 Tổng quan · Trang 2 Nhân sự theo tuần + tăng ca · Trang 3 Tác vụ × nhân sự (đủ mọi tác vụ, theo nhóm tác vụ).
   Bảng dài tự chảy sang trang sau (tiêu đề cột lặp lại); chân trang có số trang (lề trang @page).
   Chỉ dùng HTML + SVG tĩnh để bản in sắc nét, không cần thư viện. Bố cục đã duyệt ở bản mẫu "Đề xuất gộp A + C". */
import { ddmmyyyy } from "../../core/schedule.js";
import { reportFileName } from "./reportName.js";

const E = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const f = (h) => { const v = Math.round((Number(h) || 0) * 10) / 10; return String(+v.toFixed(1)); };
const pct = (a, b, d = 0) => (b ? `${((a / b) * 100).toFixed(d)}%` : "—");
const sgn = (v) => `${v > 0 ? "+" : ""}${f(v)}`;
const ddmm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
export const PALETTE = [["#0f766e", "#ccfbf1"], ["#0369a1", "#e0f2fe"], ["#6d28d9", "#ede9fe"], ["#b45309", "#fef3c7"], ["#be185d", "#fce7f3"], ["#4d7c0f", "#ecfccb"], ["#0e7490", "#cffafe"], ["#475569", "#f1f5f9"]];

const bar = (frac, color = "#14b8a6", h = 6, bg = "#e2e8f0") =>
  `<span style="position:relative;display:block;height:${h}px;border-radius:${h}px;background:${bg}"><span style="position:absolute;left:0;top:0;bottom:0;width:${(Math.max(0, Math.min(1, frac || 0)) * 100).toFixed(1)}%;border-radius:${h}px;background:${color}"></span></span>`;
const heat = (v, vmax) => {
  if (!v) return "color:#cbd5e1";
  const a = 0.08 + 0.82 * Math.min(1, v / (vmax || 1));
  return `background:rgba(15,118,110,${a.toFixed(2)});color:${a > 0.5 ? "#fff" : "#0f172a"}`;
};
export const statusOf = (p, today) => {
  if (p.open && p.deadline && p.deadline < today) return ["Quá hạn", "#be123c", "#ffe4e6"];
  if (!p.budget) return [p.used ? "Chưa đặt dự kiến" : "Chưa phát sinh", "#64748b", "#f1f5f9"];
  const r = p.used / p.budget;
  return r > 1 ? ["Vượt dự kiến", "#be123c", "#ffe4e6"] : r >= 0.8 ? ["Sắp vượt", "#d97706", "#fef3c7"] : ["Bình thường", "#0f766e", "#ccfbf1"];
};
export const otLevel = (p) => (p < 15 ? ["trong mức bình thường", "#0f766e"] : p < 25 ? ["mức trung bình", "#d97706"] : ["mức cao", "#be123c"]);

/* biểu đồ cột giờ tuần + đường kế hoạch; L = lề trái (để bảng số bên dưới thẳng cột) */
function svgWeeks(labels, actual, plan, hasPlan, { w = 690, h = 170, L = 64, R = 8 } = {}) {
  const T = 12, B = 20, n = labels.length || 1;
  const raw = Math.max(1, ...actual, ...(hasPlan ? plan : [0])) * 1.12;
  const step = raw > 400 ? 200 : raw > 200 ? 100 : raw > 80 ? 50 : 20;
  const ymax = Math.ceil(raw / step) * step;
  const slot = (w - L - R) / n, bw = slot * 0.62, y = (v) => T + (h - T - B) * (1 - v / ymax);
  const o = [`<svg viewBox="0 0 ${w} ${h}" width="100%" style="display:block">`];
  for (let v = 0; v <= ymax; v += step) o.push(`<line x1="${L}" x2="${w - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#e2e8f0"/><text x="${L - 5}" y="${(y(v) + 3).toFixed(1)}" font-size="9" fill="#94a3b8" text-anchor="end">${v}</text>`);
  const pts = [];
  labels.forEach((lb, i) => {
    const x = L + i * slot + (slot - bw) / 2, v = actual[i] || 0;
    o.push(`<rect x="${x.toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(0) - y(v)).toFixed(1)}" rx="2" fill="${i === 0 && lb === "Trước đó" ? "#99f6e4" : "#14b8a6"}"/>`);
    o.push(`<text x="${(x + bw / 2).toFixed(1)}" y="${h - 6}" font-size="9" fill="#64748b" text-anchor="middle">${E(lb)}</text>`);
    if (hasPlan) pts.push([L + i * slot + 2, y(plan[i] || 0)], [L + (i + 1) * slot - 2, y(plan[i] || 0)]);
  });
  if (hasPlan) o.push(`<polyline fill="none" stroke="#0369a1" stroke-width="1.8" stroke-dasharray="5 3" points="${pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ")}"/>`);
  o.push("</svg>");
  return o.join("");
}

/* nhận định tự động — mỗi câu kèm số để kiểm lại */
export function insights(m) {
  const out = [], today = m.thisToday, p = m.focus;
  if (p && p.budget) {
    const left = p.budget - p.used;
    if (left < 0) out.push(`<b>${p.id} ${E(p.name)} đã vượt dự kiến ${f(-left)} h</b> (${f(p.used)} / ${f(p.budget)} h)${p.rate ? `, vẫn đang tiêu ~${f(p.rate)} h/tuần` : ""}.`);
    else if (p.rate) {
      const days = Math.round((left / p.rate) * 7), hit = new Date(m.now); hit.setDate(hit.getDate() + days);
      out.push(`<b>${p.id} ${E(p.name)} đã dùng ${f(p.used)} / ${f(p.budget)} h (${pct(p.used, p.budget)}).</b> Theo nhịp 4 tuần gần nhất (~${f(p.rate)} h/tuần), ${f(left)} h còn lại sẽ hết trong ~${days} ngày (khoảng ${String(hit.getDate()).padStart(2, "0")}/${String(hit.getMonth() + 1).padStart(2, "0")}).`);
    } else out.push(`<b>${p.id} ${E(p.name)} đã dùng ${f(p.used)} / ${f(p.budget)} h (${pct(p.used, p.budget)}).</b>`);
  }
  if (p && p.deadline && p.open) {
    if (p.deadline < today) out.push(`<b style="color:#be123c">Quá hạn ${p.id}:</b> hạn ${ddmmyyyy(p.deadline)} đã qua mà giai đoạn vẫn mở chấm công.`);
    else if (p.fc) {
      const g = p.fc.gap;
      out.push(`Hạn ${p.id} <b>${ddmmyyyy(p.deadline)}</b> (còn ${p.fc.days} ngày): giữ nhịp hiện tại cần ~${f(p.fc.need)} h — ${g > 0 ? `<b style="color:#be123c">thiếu ~${f(g)} h</b> so với giờ còn lại (giai đoạn sẽ thành ~${f(p.used + p.fc.need)} h, ${pct(p.used + p.fc.need, p.budget)} dự kiến)` : `<b style="color:#0f766e">đủ giờ</b>, dư ~${f(-g)} h`}.`);
    }
    if (p.pctTime != null && p.pctUsed != null) out.push(`Đã qua <b>${Math.round(Math.min(100, p.pctTime))}% thời gian</b> của ${p.id} (từ ${ddmm(p.start)} tới hạn) và đã dùng <b>${Math.round(p.pctUsed)}% giờ</b>${p.pctUsed > p.pctTime + 10 ? " — tiêu giờ nhanh hơn tiến độ thời gian" : p.pctUsed + 10 < p.pctTime ? " — tiêu giờ chậm hơn tiến độ thời gian" : ""}.`);
  }
  if (m.hasPlan && m.nPastWeeks) {
    const d = m.actualDone - m.planDone;
    out.push(`${d > 0 ? "<b>Vượt kế hoạch" : "<b>Dưới kế hoạch"} ${f(Math.abs(d))} h (${d > 0 ? "+" : "−"}${pct(Math.abs(d), m.planDone)})</b> sau ${m.nPastWeeks} tuần đã qua: thực tế ${f(m.actualDone)} h, kế hoạch ${f(m.planDone)} h.`);
  } else if (!m.hasPlan) out.push("Dự án chưa có kế hoạch trong lưới Kế hoạch cho các tuần này — chỉ có giờ thực tế.");
  const wk = m.weekRows.actual.slice(m.earlier ? 1 : 0), labels = m.weekLabels.slice(m.earlier ? 1 : 0);
  if (wk.length >= 4) {
    const sorted = [...wk].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)], i = wk.indexOf(Math.max(...wk));
    if (wk[i] > med * 1.8 && wk[i] > 20) out.push(`Tuần ${labels[i]} cao đột biến: <b>${f(wk[i])} h</b>, gấp ${(wk[i] / (med || 1)).toFixed(1)} lần tuần trung vị (${f(med)} h).`);
  }
  const t0 = m.teams[0];
  if (t0 && m.total) {
    const top3 = [...m.people].sort((a, b) => b.h - a.h).slice(0, 3);
    out.push(`Bộ phận ${E(t0.name)} chiếm <b>${pct(t0.h, m.total)}</b> giờ (${f(t0.h)} h). ${top3.length} người nhiều giờ nhất (${top3.map((x) => E(x.name.split(" ").slice(-1)[0])).join(", ")}) chiếm ${pct(top3.reduce((a, x) => a + x.h, 0), m.total)}.`);
  }
  const over = m.teams.filter((t) => t.quota != null && Math.round((t.h / m.total) * 100) > t.quota);
  if (over.length) out.push(`<b style="color:#be123c">Vượt định mức % ${m.scope}:</b> ${over.map((t) => `${E(t.id)} ${pct(t.h, m.total)} / ${t.quota}%`).join(" · ")}.`);
  if (m.tasks.length > 10) {
    const small = m.tasks.slice(10), sh = small.reduce((a, t) => a + t.h, 0);
    out.push(`${small.length} tác vụ ngoài top 10 cộng lại ${f(sh)} h (${pct(sh, m.total)}), tác vụ lớn nhất trong số đó ${f(small[0].h)} h — xem đủ ở trang 3.`);
  }
  if (m.ot) { const [lv] = otLevel((m.ot / m.total) * 100); out.push(`Tăng ca ${f(m.ot)} h (${pct(m.ot, m.total)} giờ) — ${lv} (bình thường 0–15%, trung bình 15–25%, cao &gt;25%).`); }
  return out;
}

const CSS = (footL) => `
@page{size:A4 landscape;margin:9mm 11mm 12mm;
 @bottom-left{content:"${footL}";font:8px "Segoe UI",Arial,sans-serif;color:#94a3b8}
 @bottom-right{content:"Trang " counter(page) " / " counter(pages);font:8px "Segoe UI",Arial,sans-serif;color:#94a3b8}}
*{box-sizing:border-box} html,body{margin:0;background:#fff}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:"Segoe UI","Helvetica Neue",Arial,sans-serif;color:#0f172a;font-size:10.5px;line-height:1.42;-webkit-print-color-adjust:exact;print-color-adjust:exact}
section.pg{break-after:page} section.pg:last-child{break-after:auto}
h2{font-size:12.5px;margin:0 0 5px;letter-spacing:.02em;break-after:avoid} h2 .k{color:#0f766e;margin-right:6px}
.muted{color:#64748b} .mono{font-variant-numeric:tabular-nums}
table{border-collapse:collapse;width:100%} td,th{padding:3px 5px;text-align:left;vertical-align:middle}
th{font-size:8.5px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;font-weight:600;border-bottom:1.2px solid #0f172a}
thead{display:table-header-group} tr{break-inside:avoid}
td.r,th.r{text-align:right;white-space:nowrap} td.c,th.c{text-align:center}
table.g td{border-bottom:1px solid #f1f5f9}
table.g td.w{text-align:center;font-variant-numeric:tabular-nums;border:1.5px solid #fff;padding:3px 2px;font-size:9.5px}
table.t td{padding:1px 4px;font-size:9px;line-height:1.3} table.t td.w{padding:1px;font-size:8.6px;border-width:1px}
tr.dept td{background:#0f172a!important;color:#fff;font-weight:700}
tr.team td{font-weight:700} tr.sum td{border-top:1.2px solid #0f172a;font-weight:700}
tr.grp td{background:#f1f5f9;font-weight:700;border-top:1px solid #cbd5e1}
.pill{display:inline-block;border-radius:999px;padding:2px 9px;font-weight:700;font-size:9.5px;letter-spacing:.04em}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:8px}
.kpi{border:1px solid #e2e8f0;border-radius:8px;padding:6px 10px}
.kpi .l{font-size:8.5px;letter-spacing:.1em;text-transform:uppercase;color:#64748b;font-weight:600}
.kpi .v{font-size:17px;font-weight:700;margin:1px 0 2px} .kpi .s{font-size:9.5px;color:#64748b}
.sec{margin-bottom:9px} .sec:last-child{margin-bottom:0} .ins li{margin:0 0 3px}
.two{display:grid;grid-template-columns:1.12fr 1fr;gap:16px}
.note{font-size:9px;color:#64748b;margin-top:4px}
.hd{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:8px}
`;

function header(m, big) {
  const p = m.focus, st = p ? statusOf(p, m.thisToday) : null;
  const scopeTxt = m.scope ? `Giai đoạn ${m.scope} · ${E(m.phases.find((x) => x.id === m.scope)?.name || "")}` : "Cả dự án";
  return `<div class="hd"><div><div style="font-size:9px;letter-spacing:.22em;color:#0f766e;font-weight:700">ARTIUS · BÁO CÁO DỰ ÁN</div>
<div style="font-size:${big ? 21 : 16}px;font-weight:700;margin-top:1px">${m.project.code ? `<span style="color:#0f766e">${E(m.project.code)}</span> · ` : ""}${E(m.project.name)}</div>
<div class="muted" style="margin-top:1px">Phạm vi: <b style="color:#0f172a">${scopeTxt}</b> · ${m.people.length} nhân sự · ${m.tasks.length} tác vụ · dữ liệu ${ddmm(m.firstDay)} – ${m.lastDay ? ddmmyyyy(m.lastDay) : ""}</div></div>
<div style="text-align:right">${st ? `<span class="pill" style="color:${st[1]};background:${st[2]}">${st[0].toUpperCase()} · ${p.id}</span>` : ""}
<div class="muted" style="margin-top:5px;font-size:9px">Xuất lúc ${m.stamp}${m.me ? ` · người xuất: ${E(m.me)}` : ""}</div></div></div>`;
}

function page1(m) {
  const p = m.focus, today = m.thisToday;
  const info = [m.client && `Khách hàng: <b style="color:#0f172a">${E(m.client)}</b>`, `Quản lý dự án: <b style="color:#0f172a">${m.pm ? E(m.pm) : "chưa gán"}</b>`,
    m.unsentH ? `<span style="color:#b45309">${f(m.unsentH)} h của ${m.unsentPeople} người đã chấm nhưng chưa gửi — chưa tính</span>` : "Mọi giờ đã chấm đều đã gửi",
    "Bộ phận tính theo vai trò tại ngày chấm"].filter(Boolean).join(" · ");
  const used = m.scope ? p?.used || 0 : m.total, budget = m.budget, left = budget - used;
  const runOut = p && p.rate && p.budget && p.budget - p.used > 0 ? Math.round(((p.budget - p.used) / p.rate) * 7) : null;
  const fc = p?.fc;
  const st = p ? statusOf(p, today) : ["", "#64748b"];
  const kpi = `<div class="kpis">
<div class="kpi"><div class="l">Giờ đã dùng${m.scope ? ` · ${m.scope}` : ""}</div><div class="v mono">${f(used)}<span style="font-size:12px;color:#64748b"> / ${budget ? `${f(budget)} h` : "— h"}</span></div>${budget ? bar(used / budget, used > budget ? "#e11d48" : used / budget >= 0.8 ? "#f59e0b" : "#14b8a6") : ""}<div class="s" style="margin-top:2px">${budget ? `${pct(used, budget)} dự kiến · ` : "chưa đặt giờ dự kiến · "}<b style="color:${st[1]}">${st[0]}</b></div></div>
<div class="kpi"><div class="l">Còn lại${p ? ` · ${p.id}` : ""}</div><div class="v mono" style="${p && p.budget && p.budget - p.used < 0 ? "color:#be123c" : ""}">${p && p.budget ? `${f(p.budget - p.used)} h` : "—"}</div><div class="s">${runOut != null ? `≈ ${runOut} ngày theo nhịp ${f(p.rate)} h/tuần` : p?.rate ? `nhịp ${f(p.rate)} h/tuần` : "chưa đủ dữ liệu nhịp"}${p?.deadline ? `<br>hạn <b>${ddmmyyyy(p.deadline)}</b>${fc ? (p.deadline < today ? ` · <b style="color:#be123c">quá hạn</b>` : fc.gap > 0 ? ` · <b style="color:#be123c">thiếu ~${f(fc.gap)} h</b>` : ` · <b style="color:#0f766e">đủ giờ</b>`) : ""}` : "<br>chưa đặt hạn"}</div></div>
<div class="kpi"><div class="l">So với kế hoạch</div>${m.hasPlan && m.nPastWeeks ? `<div class="v mono" style="color:${m.actualDone > m.planDone ? "#be123c" : "#0f766e"}">${sgn(m.actualDone - m.planDone)} h <span style="font-size:11px">(${m.actualDone >= m.planDone ? "+" : "−"}${pct(Math.abs(m.actualDone - m.planDone), m.planDone)})</span></div><div class="s">thực tế ${f(m.actualDone)} / kế hoạch ${f(m.planDone)} h sau ${m.nPastWeeks} tuần</div>` : `<div class="v mono" style="color:#94a3b8">—</div><div class="s">chưa có kế hoạch cho dự án</div>`}</div>
<div class="kpi"><div class="l">Tăng ca</div><div class="v mono">${f(m.ot)} h <span style="font-size:11px;color:#64748b">${pct(m.ot, m.total)}</span></div><div class="s"><b style="color:${otLevel((m.ot / (m.total || 1)) * 100)[1]}">${otLevel((m.ot / (m.total || 1)) * 100)[0]}</b> (0–15%)</div></div></div>`;
  // trái: biểu đồ + số thẳng cột + nhận định
  const n = m.weekLabels.length, W = 690, L = 64, R = 8, cw = (W - L - R) / (n || 1);
  const cols = `<colgroup><col style="width:${((L / W) * 100).toFixed(3)}%">${m.weekLabels.map(() => `<col style="width:${((cw / W) * 100).toFixed(3)}%">`).join("")}<col style="width:${((R / W) * 100).toFixed(3)}%"></colgroup>`;
  const lab = (t, c = "") => `<td style="white-space:nowrap;font-size:9px${c ? `;color:${c}` : ""}">${t}</td>`;
  const nums = `<table class="g" style="table-layout:fixed;margin-top:-2px">${cols}
<tr>${lab("Thực tế")}${m.weekRows.actual.map((v) => `<td class="w"><b>${f(v)}</b></td>`).join("")}<td></td></tr>
${m.hasPlan ? `<tr>${lab("Kế hoạch", "#0369a1")}${m.weekRows.plan.map((v) => `<td class="w" style="color:#0369a1">${f(v)}</td>`).join("")}<td></td></tr>
<tr>${lab("Chênh lũy kế")}${m.weekRows.cum.map((v) => `<td class="w" style="font-weight:700;color:${v == null ? "#94a3b8" : v > 0 ? "#be123c" : "#0f766e"}">${v == null ? "·" : sgn(v)}</td>`).join("")}<td></td></tr>` : ""}</table>`;
  const left1 = `<div class="sec"><h2><span class="k">1</span>Giờ theo tuần${m.hasPlan ? " — thực tế so với kế hoạch" : ""}</h2>${svgWeeks(m.weekLabels, m.weekRows.actual, m.weekRows.plan, m.hasPlan, { w: W, h: 150, L, R })}${nums}
${m.earlier ? `<div class="note">"Trước đó" = gộp các tuần trước ${m.weekLabels[1]}.</div>` : ""}</div>
<div class="sec"><h2><span class="k">2</span>Nhận định chính</h2><ol class="ins" style="margin:0;padding-left:16px">${insights(m).slice(0, 7).map((x) => `<li>${x}</li>`).join("")}</ol></div>`;
  // phải: giai đoạn · phòng ban & bộ phận · tác vụ theo nhóm · lịch sử hạn
  const phShown = m.phases.filter((x) => x.used || x.budget || x.deadline), phIdle = m.phases.filter((x) => !phShown.includes(x));
  const prow = phShown.map((x) => {
    const s = statusOf(x, today);
    const dl = x.deadline ? `${ddmmyyyy(x.deadline)}${x.open ? (x.deadline < today ? ` <span style="color:#be123c">(quá ${Math.round((new Date(today) - new Date(x.deadline)) / 864e5)} ngày)</span>` : "") : ""}` : "—";
    const tvh = x.pctTime != null && x.pctUsed != null ? `${Math.round(Math.min(100, Math.max(0, x.pctTime)))}% / ${Math.round(x.pctUsed)}%` : "—";
    return `<tr><td style="white-space:nowrap"><b>${x.id}</b> ${E(x.name)}${x.open ? ' <span class="muted" style="font-size:8.5px">· mở</span>' : ""}</td><td style="white-space:nowrap"><span class="pill" style="color:${s[1]};background:${s[2]};font-size:8px;padding:1px 7px">${s[0]}</span></td>
<td style="width:22%">${x.budget ? bar(x.used / x.budget, s[1], 5) : ""}</td><td class="r mono">${x.budget || x.used ? `${f(x.used)}${x.budget ? ` / ${f(x.budget)} h` : " h"}` : "—"}</td><td class="r mono">${dl}</td><td class="r mono">${tvh}</td></tr>`;
  }).join("") + (phIdle.length ? `<tr><td colspan="6" class="muted">${phIdle.map((x) => `${x.id} ${E(x.name)}`).join(" · ")}: chưa phát sinh giờ, chưa đặt dự kiến</td></tr>` : "");
  const phase = `<div class="sec"><h2><span class="k">3</span>Giai đoạn</h2><table class="g"><thead><tr><th>Giai đoạn</th><th>Trạng thái</th><th></th><th class="r">Đã dùng / dự kiến</th><th class="r">Hạn</th><th class="r">Thời gian / giờ</th></tr></thead>${prow}</table>
<div class="note">Ngưỡng: dưới 80% bình thường · 80–100% sắp vượt · trên 100% vượt · quá hạn khi qua hạn mà giai đoạn còn mở. "Thời gian / giờ" = % thời gian đã qua (từ ngày chấm đầu tiên tới hạn) / % giờ đã dùng.</div></div>`;
  const showQ = m.teams.some((t) => t.quota != null);
  const trs = [];
  m.depts.forEach((d) => {
    trs.push(`<tr class="dept"><td>PHÒNG ${E(d.name.toUpperCase())}</td><td class="r">${d.teams.reduce((a, t) => a + t.mem.length, 0)}</td><td class="r mono">${f(d.h)}</td><td class="r mono">${pct(d.h, m.total)}</td>${m.hasPlan ? `<td class="r mono">${f(d.teams.reduce((a, t) => a + (t.plan || 0), 0))}</td><td class="r mono">${sgn(d.teams.reduce((a, t) => a + t.actualDone - (t.plan || 0), 0))}</td>` : ""}${showQ ? "<td></td>" : ""}<td class="r mono">${f(d.ot)}</td></tr>`);
    d.teams.forEach((t) => {
      const sh = Math.round((t.h / (m.total || 1)) * 100), qo = t.quota != null && sh > t.quota;
      trs.push(`<tr><td><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${t.color[0]};margin-right:5px"></span>${E(t.name)} <span class="muted">${E(t.id)}</span></td><td class="r mono">${t.mem.length}</td><td class="r mono"><b>${f(t.h)}</b></td><td class="r mono">${sh}%</td>
${m.hasPlan ? `<td class="r mono">${f(t.plan || 0)}</td><td class="r mono" style="color:${t.actualDone > (t.plan || 0) ? "#be123c" : "#0f766e"}">${sgn(t.actualDone - (t.plan || 0))}</td>` : ""}${showQ ? `<td class="r mono" style="color:${qo ? "#be123c" : "#0f172a"}">${t.quota != null ? `${t.quota}%${qo ? " ▲" : ""}` : "—"}</td>` : ""}<td class="r mono">${t.ot ? f(t.ot) : "—"}</td></tr>`);
    });
  });
  if (m.otherDepts.length) trs.push(`<tr><td colspan="9" style="color:#94a3b8">Phòng khác (${m.otherDepts.map((x) => E(x)).join(", ")}): chưa phát sinh giờ</td></tr>`);
  const dept = `<div class="sec"><h2><span class="k">4</span>Phòng ban &amp; bộ phận</h2><table class="g"><thead><tr><th>Phòng ban › Bộ phận</th><th class="r">Người</th><th class="r">Giờ</th><th class="r">%</th>${m.hasPlan ? '<th class="r">K.hoạch</th><th class="r">Chênh</th>' : ""}${showQ ? '<th class="r">Đ.mức</th>' : ""}<th class="r">T.ca</th></tr></thead>${trs.join("")}</table>
<div class="note">${m.hasPlan ? "Kế hoạch & chênh: các tuần đã qua, theo vai trò trong lưới Kế hoạch. " : ""}${showQ ? `▲ = bộ phận vượt định mức % của ${m.scope}. ` : !m.scope && m.inScope.some((x) => Object.keys(m.project.quota?.[x.id] || {}).length) ? "Định mức % xét theo từng giai đoạn — xuất báo cáo theo giai đoạn để xem. " : ""}Chi tiết từng người: trang 2.</div></div>`;
  const gmax = Math.max(1, ...m.groups.map((g) => g.h));
  const gShow = m.groups.slice(0, 7), gRest = m.groups.slice(7);
  const grows = gShow.map((g) => `<tr><td>${E(g.name)}</td><td class="r mono muted">${g.n} tác vụ</td><td style="width:30%">${bar(g.h / gmax, "#14b8a6", 5)}</td><td class="r mono"><b>${f(g.h)}</b></td><td class="r mono">${pct(g.h, m.total)}</td></tr>`).join("")
    + (gRest.length ? `<tr><td class="muted">${gRest.length} nhóm khác</td><td class="r mono muted">${gRest.reduce((a, g) => a + g.n, 0)} tác vụ</td><td></td><td class="r mono">${f(gRest.reduce((a, g) => a + g.h, 0))}</td><td></td></tr>` : "")
    + (m.ot ? `<tr><td>Tăng ca</td><td class="r mono muted">${m.bands.length} khung giờ</td><td style="width:30%">${bar(m.ot / gmax, "#94a3b8", 5)}</td><td class="r mono"><b>${f(m.ot)}</b></td><td class="r mono">${pct(m.ot, m.total)}</td></tr>` : "");
  const top10 = m.tasks.slice(0, 10).reduce((a, t) => a + t.h, 0);
  const tasks = `<div class="sec"><h2><span class="k">5</span>Tác vụ theo nhóm tác vụ · ${m.tasks.length} tác vụ</h2><table class="g">${grows}</table>
<div class="note">${m.tasks.length > 10 ? `10 tác vụ lớn nhất ${f(top10)} h (${pct(top10, m.total)}) · ${m.tasks.length - 10} tác vụ còn lại ${f(m.total - m.ot - top10)} h (${pct(m.total - m.ot - top10, m.total)}). ` : ""}Đủ mọi tác vụ: trang 3. Nhóm tác vụ = trường "Nhóm" ở Thiết lập › Tác vụ.</div></div>`;
  const revs = Array.isArray(m.revs) && m.revs.length ? `<div class="sec"><h2><span class="k">6</span>Lịch sử đổi hạn (${m.revs.length} lần)</h2><table class="g">${m.revs.slice(0, 4).map((r) => `<tr><td class="mono muted" style="white-space:nowrap">${ddmmyyyy(String(r.at).slice(0, 10))}</td><td><b>${E(r.phaseId)}</b></td><td class="mono" style="white-space:nowrap">${r.oldDate ? ddmmyyyy(r.oldDate) : "—"} → ${r.newDate ? ddmmyyyy(r.newDate) : "bỏ hạn"}</td><td>${E(r.reason) || '<span class="muted">không ghi lý do</span>'}</td><td class="muted">${E(r.by)}</td></tr>`).join("")}</table>${m.revs.length > 4 ? `<div class="note">+ ${m.revs.length - 4} lần trước đó.</div>` : ""}</div>` : "";
  return `${header(m, true)}<div class="muted" style="margin:-4px 0 7px">${info}</div>${kpi}<div class="two"><div>${left1}${revs}</div><div>${phase}${dept}${tasks}</div></div>`;
}

function page2(m) {
  const vmax = Math.max(1, ...m.people.flatMap((p) => p.weeks));
  const head = m.weekLabels.map((w) => `<th class="c" style="width:${m.weekLabels.length > 10 ? 40 : 46}px;letter-spacing:0">${E(w)}</th>`).join("");
  const rows = [];
  m.depts.forEach((d) => {
    rows.push(`<tr class="dept"><td>PHÒNG ${E(d.name.toUpperCase())}</td>${d.teams.reduce((acc, t) => acc.map((v, i) => v + t.weeks[i]), Array(m.weekLabels.length).fill(0)).map((v) => `<td class="w" style="background:#0f172a;color:#fff">${f(v)}</td>`).join("")}<td class="r mono">${f(d.h)}</td><td class="r mono">${pct(d.h, m.total)}</td><td></td><td class="r mono">${f(d.ot)}</td><td></td></tr>`);
    d.teams.forEach((t) => {
      const [c, bg] = t.color;
      rows.push(`<tr class="team"><td style="background:${bg};color:${c}">${E(t.name)} <span style="font-weight:400">· ${t.mem.length} người</span></td>${t.weeks.map((v) => `<td class="w" style="background:${bg};color:${c}">${v ? f(v) : "·"}</td>`).join("")}<td class="r mono" style="background:${bg}">${f(t.h)}</td><td class="r mono" style="background:${bg}">${pct(t.h, m.total)}</td><td style="background:${bg}"></td><td class="r mono" style="background:${bg}">${t.ot ? f(t.ot) : "—"}</td><td style="background:${bg}"></td></tr>`);
      t.mem.forEach((p) => {
        const tt = Object.entries(p.tasks).filter(([k]) => k !== "__ot__").sort((a, b) => b[1] - a[1]).slice(0, 2)
          .map(([k, h]) => `${E(m.tasks.find((x) => x.id === k)?.name || "(tác vụ đã xoá)")} <span class="muted">${f(h)}</span>`).join(" · ");
        rows.push(`<tr><td style="padding-left:14px;white-space:nowrap"><b>${E(p.name)}</b> <span class="muted" style="font-size:8.5px">${E(p.title)}</span></td>${p.weeks.map((v) => `<td class="w" style="${heat(v, vmax)}">${v ? f(v) : "·"}</td>`).join("")}
<td class="r mono"><b>${f(p.h)}</b></td><td class="r mono">${pct(p.h, m.total)}</td><td class="r mono muted">${pct(p.h, t.h)}</td><td class="r mono">${p.ot ? f(p.ot) : "—"}</td><td style="font-size:9px;line-height:1.3">${tt}</td></tr>`);
      });
    });
  });
  const tbl = `<table class="g"><thead><tr><th>Phòng ban › Bộ phận › Nhân sự</th>${head}<th class="r">Tổng</th><th class="r">% dự án</th><th class="r">% bộ phận</th><th class="r">Tăng ca</th><th style="width:200px">Tác vụ chính</th></tr></thead>${rows.join("")}</table>
<div class="note">Ô càng đậm = càng nhiều giờ (cùng thang cho mọi người).${m.earlier ? ` Cột "Trước đó" gộp ${m.allWeeks.length - m.shownWeeks.length} tuần đầu.` : ""} Người đổi vai trò giữa chừng được tính vào bộ phận theo vai trò ở ngày chấm.</div>`;
  let ot = "";
  if (m.ot) {
    const bandCols = m.bands.map((b) => `<th class="r" style="letter-spacing:0">${E(b.label)}</th>`).join("");
    const r1 = m.otByTask.map((o) => `<tr><td>${E(o.name)}</td>${m.bands.map((b) => `<td class="r mono">${o.b[b.k] ? f(o.b[b.k]) : "—"}</td>`).join("")}<td class="r mono"><b>${f(o.h)}</b></td></tr>`).join("");
    const tot = m.bands.map((b) => m.otByTask.reduce((a, o) => a + (o.b[b.k] || 0), 0));
    const r2 = [...m.people].filter((p) => p.ot).sort((a, b) => b.ot - a.ot).map((p) => `<tr><td>${E(p.name)}</td><td class="r mono">${E(p.team)}</td><td class="r mono"><b>${f(p.ot)}</b></td><td class="r mono">${pct(p.ot, p.h)}</td></tr>`).join("");
    ot = `<div class="two" style="grid-template-columns:1.2fr 1fr;margin-top:10px"><div><h2><span class="k">8</span>Tăng ca theo tác vụ · ${f(m.ot)} h (${pct(m.ot, m.total)})</h2><table class="g"><thead><tr><th>Tác vụ</th>${bandCols}<th class="r">Tổng</th></tr></thead>${r1}
<tr class="sum"><td>Tổng</td>${tot.map((v) => `<td class="r mono">${f(v)}</td>`).join("")}<td class="r mono">${f(m.ot)}</td></tr></table></div>
<div><h2><span class="k">9</span>Tăng ca theo người</h2><table class="g"><thead><tr><th>Nhân sự</th><th class="r">Bộ phận</th><th class="r">Giờ</th><th class="r">% giờ người đó</th></tr></thead>${r2}</table></div></div>`;
  }
  return `${header(m, false)}<h2><span class="k">7</span>Nhân sự theo tuần — phòng ban › bộ phận › người</h2>${tbl}${ot}`;
}

export function shortNames(people) {
  const last = (n) => n.trim().split(/\s+/).slice(-1)[0];
  const cnt = {}; people.forEach((p) => { cnt[last(p.name)] = (cnt[last(p.name)] || 0) + 1; });
  return new Map(people.map((p) => { const w = p.name.trim().split(/\s+/); const l = w[w.length - 1]; return [p.key, cnt[l] > 1 && w.length > 1 ? `${w[w.length - 2][0]}. ${l}` : l]; }));
}

function page3(m) {
  const byPerson = m.people.length <= 12;
  const cols = byPerson ? m.people.map((p) => ({ key: p.key, team: p.team, get: (tid) => p.tasks[tid] || 0, total: p.h }))
    : m.teams.map((t) => ({ key: t.id, team: t.id, get: (tid) => t.mem.reduce((a, p) => a + (p.tasks[tid] || 0), 0), total: t.h }));
  const sn = shortNames(m.people);
  const band = byPerson ? m.teams.map((t) => `<th colspan="${t.mem.length}" class="c" style="background:${t.color[1]};color:${t.color[0]};border:1.5px solid #fff;border-bottom:0">${E(t.id)}</th>`).join("") : "";
  const names = cols.map((c) => `<th class="c" style="letter-spacing:0;text-transform:none;font-size:8.5px;color:#334155${byPerson ? "" : `;background:${m.teams.find((t) => t.id === c.key).color[1]}`}">${E(byPerson ? sn.get(c.key) : c.key)}</th>`).join("");
  const head = byPerson
    ? `<tr><th rowspan="2" class="c" style="width:30px">Hạng</th><th rowspan="2">Nhóm tác vụ › Tác vụ</th>${band}<th rowspan="2" class="r" style="width:46px">Tổng</th><th rowspan="2" class="r" style="width:40px">%</th><th rowspan="2" style="width:100px"></th></tr><tr>${names}</tr>`
    : `<tr><th class="c" style="width:30px">Hạng</th><th>Nhóm tác vụ › Tác vụ</th>${names}<th class="r" style="width:46px">Tổng</th><th class="r" style="width:40px">%</th><th style="width:100px"></th></tr>`;
  const vmax = Math.max(1, ...m.tasks.flatMap((t) => cols.map((c) => c.get(t.id))));
  const tmax = Math.max(1, ...m.tasks.map((t) => t.h));
  const rows = [];
  for (const g of m.groups) {
    const ts = m.tasks.filter((t) => t.group === g.name);
    rows.push(`<tr class="grp"><td></td><td>${E(g.name)} <span class="muted" style="font-weight:400">· ${ts.length} tác vụ</span></td>${cols.map((c) => { const s = ts.reduce((a, t) => a + c.get(t.id), 0); return `<td class="w mono">${s ? f(s) : "·"}</td>`; }).join("")}<td class="r mono">${f(g.h)}</td><td class="r mono">${pct(g.h, m.total)}</td><td></td></tr>`);
    for (const t of ts) {
      rows.push(`<tr><td class="c mono" style="${t.rank <= 10 ? "color:#0f766e;font-weight:700" : "color:#94a3b8"}">${t.rank}</td><td style="padding-left:14px">${E(t.name)}</td>${cols.map((c) => { const v = c.get(t.id); return `<td class="w" style="${heat(v, vmax)}">${v ? f(v) : "·"}</td>`; }).join("")}
<td class="r mono"><b>${f(t.h)}</b></td><td class="r mono">${t.h / m.total < 0.1 ? pct(t.h, m.total, 1) : pct(t.h, m.total)}</td><td>${bar(t.h / tmax, t.rank <= 10 ? "#14b8a6" : "#94a3b8", 4)}</td></tr>`);
    }
  }
  if (m.ot) rows.push(`<tr class="grp"><td></td><td>Tăng ca <span class="muted" style="font-weight:400">· mọi khung giờ</span></td>${cols.map((c) => { const v = byPerson ? m.people.find((p) => p.key === c.key).ot : m.teams.find((t) => t.id === c.key).ot; return `<td class="w mono">${v ? f(v) : "·"}</td>`; }).join("")}<td class="r mono">${f(m.ot)}</td><td class="r mono">${pct(m.ot, m.total)}</td><td></td></tr>`);
  rows.push(`<tr class="sum"><td></td><td>Tổng</td>${cols.map((c) => `<td class="w">${f(c.total)}</td>`).join("")}<td class="r mono">${f(m.total)}</td><td class="r mono">100%</td><td></td></tr>`);
  const top10 = m.tasks.slice(0, 10).reduce((a, t) => a + t.h, 0);
  return `${header(m, false)}<h2><span class="k">10</span>Đủ ${m.tasks.length} tác vụ × ${byPerson ? "nhân sự" : "bộ phận"} (giờ) — xếp theo nhóm tác vụ</h2><table class="g t">${`<thead>${head}</thead>`}${rows.join("")}
<tr><td colspan="${cols.length + 5}" class="note" style="border:0;padding-top:4px">Hạng 1–10 (xanh) = 10 tác vụ lớn nhất${m.tasks.length > 10 ? `, ${pct(top10, m.total)} giờ · hạng 11–${m.tasks.length} (xám) = ${m.tasks.length - 10} tác vụ còn lại` : ""}. Tăng ca tách thành nhóm riêng (giống khung chi tiết ở Dashboard).${byPerson ? "" : ` Dự án có ${m.people.length} người nên cột là bộ phận; chi tiết từng người theo tuần ở trang 2.`}</td></tr></table>`;
}

/* bổ sung ngày, giờ xuất, màu bộ phận — dùng chung cho PDF và Excel (gọi nhiều lần không sao) */
export function prepareReport(m) {
  if (m.thisToday) return m;
  m.thisToday = (() => { const d = new Date(m.now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  m.stamp = (() => { const d = new Date(m.now); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; })();
  m.teams.forEach((t, i) => { t.color = PALETTE[i % PALETTE.length]; });
  return m;
}

export function reportHtml(m) {
  prepareReport(m);
  const footL = `ARTIUS TIME · Báo cáo dự án ${m.project.code ? `${m.project.code} ` : ""}${m.project.name} · xuất ${m.stamp}`.replace(/["\\]/g, "");
  const title = reportFileName(m);
  const body = m.total
    ? `<section class="pg">${page1(m)}</section><section class="pg">${page2(m)}</section><section class="pg">${page3(m)}</section>`
    : `<section class="pg">${header(m, true)}<p class="muted">Chưa có giờ đã gửi trong phạm vi này.</p></section>`;
  return { title, html: `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${E(title)}</title><style>${CSS(footL)}</style></head><body>${body}</body></html>` };
}
