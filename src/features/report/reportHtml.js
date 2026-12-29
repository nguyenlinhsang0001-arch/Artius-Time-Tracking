/* ARTIUS TIME v13.84 — DỰNG HTML BÁO CÁO PDF MỘT DỰ ÁN (A4 ngang) từ số liệu của reportData.buildReport.
   Trang 1 Tổng quan · Trang 2 Nhân sự theo tuần · Trang 3 Tác vụ × nhân sự (đủ mọi tác vụ, theo nhóm tác vụ) + tăng ca · Trang 4 Cấp bậc & chi phí (v13.89), chi phí đầy đủ (v13.90).
   Bảng dài tự chảy sang trang sau (tiêu đề cột lặp lại); chân trang có số trang (lề trang @page).
   Chỉ dùng HTML + SVG tĩnh để bản in sắc nét, không cần thư viện. Bố cục đã duyệt ở bản mẫu "Đề xuất gộp A + C". */
import { ddmmyyyy } from "../../core/schedule.js";
import { reportFileName } from "./reportName.js";
import { burnSum } from "./reportData.js";
import { costNotes, costOrNull, moneyText, rateText } from "../../core/cost.js";
import { fullNotes, fullParts, ymText } from "../../core/overhead.js";

const E = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const f = (h) => { const v = Math.round((Number(h) || 0) * 10) / 10; return String(+v.toFixed(1)); };
const pct = (a, b, d = 0) => (b ? `${((a / b) * 100).toFixed(d)}%` : "—");
const sgn = (v) => `${v > 0 ? "+" : ""}${f(v)}`;
const lvTag = (l) => (l ? ` <span style="font-weight:400;font-size:8.5px;color:#64748b">${E(l)}</span>` : "");   // v13.89: cấp bậc cạnh tên
const ddmm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
export const PALETTE = [["#1b2a49", "#e8edf5"], ["#2f4b7c", "#e3e9f3"], ["#52687f", "#e9edf1"], ["#6b5b3e", "#f3efe6"], ["#7a4a4a", "#f3e6e6"], ["#3d6b57", "#e3efe9"], ["#4a5568", "#eceff1"], ["#8a94a6", "#f1f3f6"]];

const bar = (frac, color = "#2f4b7c", h = 6, bg = "#e2e8f0") =>
  `<span style="position:relative;display:block;height:${h}px;border-radius:${h}px;background:${bg}"><span style="position:absolute;left:0;top:0;bottom:0;width:${(Math.max(0, Math.min(1, frac || 0)) * 100).toFixed(1)}%;border-radius:${h}px;background:${color}"></span></span>`;
const heat = (v, vmax) => {
  if (!v) return "color:#cbd5e1";
  const a = 0.08 + 0.82 * Math.min(1, v / (vmax || 1));
  return `background:rgba(47,75,124,${a.toFixed(2)});color:${a > 0.5 ? "#fff" : "#0f172a"}`;
};
export const statusOf = (p, today) => {
  if (p.open && p.deadline && p.deadline < today) return ["Quá hạn", "#9a3b3b", "#f3dcdc"];
  if (!p.budget) return [p.used ? "Chưa đặt dự kiến" : "Chưa phát sinh", "#64748b", "#f1f5f9"];
  const r = p.used / p.budget;
  return r > 1 ? ["Vượt dự kiến", "#9a3b3b", "#f3dcdc"] : r >= 0.8 ? ["Sắp vượt", "#8a5a1f", "#f3e3d0"] : ["Bình thường", "#2f6f55", "#dfeee6"];
};
export const otLevel = (p) => (p < 15 ? ["trong mức bình thường", "#2f6f55"] : p < 25 ? ["mức trung bình", "#8a5a1f"] : ["mức cao", "#9a3b3b"]);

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
    o.push(`<rect x="${x.toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(0) - y(v)).toFixed(1)}" rx="2" fill="${i === 0 && lb === "Trước đó" ? "#aab9d6" : "#2f4b7c"}"/>`);
    o.push(`<text x="${(x + bw / 2).toFixed(1)}" y="${h - 6}" font-size="9" fill="#64748b" text-anchor="middle">${E(lb)}</text>`);
    if (hasPlan) pts.push([L + i * slot + 2, y(plan[i] || 0)], [L + (i + 1) * slot - 2, y(plan[i] || 0)]);
  });
  if (hasPlan) o.push(`<polyline fill="none" stroke="#6b7f99" stroke-width="1.8" stroke-dasharray="5 3" points="${pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ")}"/>`);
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
    if (p.deadline < today) out.push(`<b style="color:#9a3b3b">Quá hạn ${p.id}:</b> hạn ${ddmmyyyy(p.deadline)} đã qua mà giai đoạn vẫn mở chấm công.`);
    else if (p.fc) {
      const g = p.fc.gap;
      out.push(`Hạn ${p.id} <b>${ddmmyyyy(p.deadline)}</b> (còn ${p.fc.days} ngày): giữ nhịp hiện tại cần ~${f(p.fc.need)} h — ${g > 0 ? `<b style="color:#9a3b3b">thiếu ~${f(g)} h</b> so với giờ còn lại (giai đoạn sẽ thành ~${f(p.used + p.fc.need)} h, ${pct(p.used + p.fc.need, p.budget)} dự kiến)` : `<b style="color:#2f6f55">đủ giờ</b>, dư ~${f(-g)} h`}.`);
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
  if (over.length) out.push(`<b style="color:#9a3b3b">Vượt định mức % ${m.scope}:</b> ${over.map((t) => `${E(t.id)} ${pct(t.h, m.total)} / ${t.quota}%`).join(" · ")}.`);
  if (m.ot) { out.push(`Tăng ca ${f(m.ot)} h (${pct(m.ot, m.total)} giờ).`); }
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
section.p1{min-height:187mm;display:flex;flex-direction:column} section.p1 .two{flex:1} section.p1 .two>div{display:flex;flex-direction:column;justify-content:space-between}
.fit{zoom:1} .fit table.p2t td{padding-top:calc(3px + var(--ex,0px));padding-bottom:calc(3px + var(--ex,0px))} .fit table.t td{padding-top:calc(1px + var(--ex,0px));padding-bottom:calc(1px + var(--ex,0px))}
h2{font-size:12.5px;margin:0 0 6px;padding:4px 8px 4px 6px;letter-spacing:.02em;break-after:avoid;display:flex;align-items:center;gap:7px;background:#eef2f8;border-radius:6px;border-bottom:2px solid #1b2a49}
table.ot tr.pfirst td{border-top:1px solid #cbd5e1} table.ot td[rowspan]{border-bottom:1px solid #e2e8f0}
h2 .k{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:17px;height:17px;padding:0 5px;box-sizing:border-box;border-radius:999px;background:#1b2a49;color:#fff;font-size:10px;font-weight:700;line-height:1;letter-spacing:0}
.muted{color:#64748b} .mono{font-variant-numeric:tabular-nums}
table{border-collapse:collapse;width:100%} td,th{padding:3px 5px;text-align:left;vertical-align:middle}
th{font-size:8.5px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;font-weight:600;border-bottom:1.2px solid #1b2a49}
thead{display:table-header-group} tr{break-inside:avoid}
td.r,th.r{text-align:right;white-space:nowrap} td.c,th.c{text-align:center}
table.g td{border-bottom:1px solid #f1f5f9}
table.g td.w{text-align:center;font-variant-numeric:tabular-nums;border:1.5px solid #fff;padding:3px 2px;font-size:9.5px}
table.t td{padding:1px 4px;font-size:9px;line-height:1.3} table.t td.w{padding:1px;font-size:8.6px;border-width:1px}
tr.dept td{background:#1b2a49!important;color:#fff;font-weight:700}
tr.team td{font-weight:700} tr.sum td{border-top:1.2px solid #1b2a49;font-weight:700}
tr.grp td{background:#f1f5f9;font-weight:700;border-top:1px solid #cbd5e1}
.pill{display:inline-block;border-radius:999px;padding:2px 9px;font-weight:700;font-size:9.5px;letter-spacing:.04em}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:8px}
.kpi{border:1px solid #e2e8f0;border-radius:8px;padding:6px 10px}
.kpi .l{font-size:8.5px;letter-spacing:.1em;text-transform:uppercase;color:#64748b;font-weight:600}
.kpi .v{font-size:17px;font-weight:700;margin:1px 0 2px} .kpi .s{font-size:9.5px;color:#64748b}
.sec{margin-bottom:9px} .sec:last-child{margin-bottom:0} .ins li{margin:0 0 3px}
.two{display:grid;grid-template-columns:1.12fr 1fr;gap:16px}
.note{font-size:9px;color:#64748b;margin-top:4px}
.hd{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1b2a49;padding-bottom:6px;margin-bottom:8px}
`;

function header(m, big) {
  const p = m.focus, st = p ? statusOf(p, m.thisToday) : null;
  const scopeTxt = m.scope ? `Giai đoạn ${m.scope} · ${E(m.phases.find((x) => x.id === m.scope)?.name || "")}` : "Cả dự án";
  return `<div class="hd"><div><div style="font-size:9px;letter-spacing:.22em;color:#1b2a49;font-weight:700">ARTIUS · BÁO CÁO TÌNH TRẠNG DỰ ÁN</div>
<div style="font-size:${big ? 21 : 16}px;font-weight:700;margin-top:1px">${m.project.code ? `<span style="color:#1b2a49">${E(m.project.code)}</span> · ` : ""}${E(m.project.name)}</div>
<div class="muted" style="margin-top:1px">Phạm vi: <b style="color:#0f172a">${scopeTxt}</b> · ${m.people.length} nhân sự · ${m.tasks.length} tác vụ · dữ liệu ${ddmm(m.firstDay)} – ${m.lastDay ? ddmmyyyy(m.lastDay) : ""}</div></div>
<div style="text-align:right">${st ? `<span class="pill" style="color:${st[1]};background:${st[2]}">${st[0].toUpperCase()} · ${p.id}</span>` : ""}
<div class="muted" style="margin-top:5px;font-size:9px">Xuất lúc ${m.stamp}${m.me ? ` · người xuất: ${E(m.me)}` : ""}</div></div></div>`;
}

function page1(m) {
  const p = m.focus, today = m.thisToday;
  const info = m.unsentH ? `<span style="color:#8a5a1f">${f(m.unsentH)} h của ${m.unsentPeople} người đã chấm nhưng chưa gửi — chưa tính</span>` : "";
  const used = m.scope ? p?.used || 0 : m.total, budget = m.budget, left = budget - used;
  const runOut = p && p.rate && p.budget && p.budget - p.used > 0 ? Math.round(((p.budget - p.used) / p.rate) * 7) : null;
  const fc = p?.fc;
  const st = p ? statusOf(p, today) : ["", "#64748b"];
  const kpi = `<div class="kpis">
<div class="kpi"><div class="l">Giờ đã dùng${m.scope ? ` · ${m.scope}` : ""}</div><div class="v mono">${f(used)}<span style="font-size:12px;color:#64748b"> / ${budget ? `${f(budget)} h` : "— h"}</span></div>${budget ? bar(used / budget, used > budget ? "#9a3b3b" : used / budget >= 0.8 ? "#b9863f" : "#2f4b7c") : ""}<div class="s" style="margin-top:2px">${budget ? `${pct(used, budget)} dự kiến · ` : "chưa đặt giờ dự kiến · "}<b style="color:${st[1]}">${st[0]}</b></div></div>
<div class="kpi"><div class="l">Còn lại${p ? ` · ${p.id}` : ""}</div><div class="v mono" style="${p && p.budget && p.budget - p.used < 0 ? "color:#9a3b3b" : ""}">${p && p.budget ? `${f(p.budget - p.used)} h` : "—"}</div><div class="s">${runOut != null ? `≈ ${runOut} ngày theo nhịp ${f(p.rate)} h/tuần` : p?.rate ? `nhịp ${f(p.rate)} h/tuần` : "chưa đủ dữ liệu nhịp"}${p?.deadline ? `<br>hạn <b>${ddmmyyyy(p.deadline)}</b>${fc ? (p.deadline < today ? ` · <b style="color:#9a3b3b">quá hạn</b>` : fc.gap > 0 ? ` · <b style="color:#9a3b3b">thiếu ~${f(fc.gap)} h</b>` : ` · <b style="color:#2f6f55">đủ giờ</b>`) : ""}` : "<br>chưa đặt hạn"}</div></div>
<div class="kpi"><div class="l">So với kế hoạch</div>${m.hasPlan && m.nPastWeeks ? `<div class="v mono" style="color:${m.actualDone > m.planDone ? "#9a3b3b" : "#2f6f55"}">${sgn(m.actualDone - m.planDone)} h <span style="font-size:11px">(${m.actualDone >= m.planDone ? "+" : "−"}${pct(Math.abs(m.actualDone - m.planDone), m.planDone)})</span></div><div class="s">thực tế ${f(m.actualDone)} / kế hoạch ${f(m.planDone)} h sau ${m.nPastWeeks} tuần</div>` : `<div class="v mono" style="color:#94a3b8">—</div><div class="s">chưa có kế hoạch cho dự án</div>`}</div>
<div class="kpi"><div class="l">Tăng ca</div><div class="v mono">${f(m.ot)} h <span style="font-size:11px;color:#64748b">${pct(m.ot, m.total)}</span></div><div class="s"><b style="color:${otLevel((m.ot / (m.total || 1)) * 100)[1]}">${otLevel((m.ot / (m.total || 1)) * 100)[0]}</b> (0–15%)</div></div></div>`;
  // trái: biểu đồ + số thẳng cột + nhận định
  const n = m.weekLabels.length, W = 690, L = 64, R = 8, cw = (W - L - R) / (n || 1);
  const cols = `<colgroup><col style="width:${((L / W) * 100).toFixed(3)}%">${m.weekLabels.map(() => `<col style="width:${((cw / W) * 100).toFixed(3)}%">`).join("")}<col style="width:${((R / W) * 100).toFixed(3)}%"></colgroup>`;
  const lab = (t, c = "") => `<td style="white-space:nowrap;font-size:9px${c ? `;color:${c}` : ""}">${t}</td>`;
  const nums = `<table class="g" style="table-layout:fixed;margin-top:-2px">${cols}
<tr>${lab("Thực tế")}${m.weekRows.actual.map((v) => `<td class="w"><b>${f(v)}</b></td>`).join("")}<td></td></tr>
${m.hasPlan ? `<tr>${lab("Kế hoạch", "#6b7f99")}${m.weekRows.plan.map((v) => `<td class="w" style="color:#6b7f99">${f(v)}</td>`).join("")}<td></td></tr>
<tr>${lab("Chênh lũy kế")}${m.weekRows.cum.map((v) => `<td class="w" style="font-weight:700;color:${v == null ? "#94a3b8" : v > 0 ? "#9a3b3b" : "#2f6f55"}">${v == null ? "·" : sgn(v)}</td>`).join("")}<td></td></tr>` : ""}</table>`;
  const left1 = `<div class="sec"><h2><span class="k">1</span>Giờ theo tuần${m.hasPlan ? " — thực tế so với kế hoạch" : ""}</h2>${svgWeeks(m.weekLabels, m.weekRows.actual, m.weekRows.plan, m.hasPlan, { w: W, h: 150, L, R })}${nums}
${m.earlier ? `<div class="note">"Trước đó" = gộp các tuần trước ${m.weekLabels[1]}.</div>` : ""}</div>
<div class="sec"><h2><span class="k">2</span>Nhận định chính</h2><ol class="ins" style="margin:0;padding-left:16px">${insights(m).slice(0, 7).map((x) => `<li>${x}</li>`).join("")}</ol></div>`;
  // phải: giai đoạn · phòng ban & bộ phận · tác vụ theo nhóm · lịch sử hạn
  const phShown = m.phases.filter((x) => x.used || x.budget || x.deadline);
  const prow = phShown.map((x) => {
    const s = statusOf(x, today);
    const dl = x.deadline ? `${ddmmyyyy(x.deadline)}${x.open ? (x.deadline < today ? ` <span style="color:#9a3b3b">(quá ${Math.round((new Date(today) - new Date(x.deadline)) / 864e5)} ngày)</span>` : "") : ""}` : "—";
    const tvh = x.pctTime != null && x.pctUsed != null ? `${Math.round(Math.min(100, Math.max(0, x.pctTime)))}% / ${Math.round(x.pctUsed)}%` : "—";
    return `<tr><td style="white-space:nowrap"><b>${x.id}</b> ${E(x.name)}${x.open ? ' <span class="muted" style="font-size:8.5px">· mở</span>' : ""}</td><td style="white-space:nowrap"><span class="pill" style="color:${s[1]};background:${s[2]};font-size:8px;padding:1px 7px">${s[0]}</span></td>
<td style="width:22%">${x.budget ? bar(x.used / x.budget, s[1], 5) : ""}</td><td class="r mono">${x.budget || x.used ? `${f(x.used)}${x.budget ? ` / ${f(x.budget)} h` : " h"}` : "—"}</td><td class="r mono">${dl}</td><td class="r mono">${tvh}</td></tr>`;
  }).join("") ;
  const hasRev = Array.isArray(m.revs) && m.revs.length > 0;   // có lịch sử → mục 3; Giai đoạn / Phòng ban / Tác vụ lùi thành 4 / 5 / 6
  const phase = `<div class="sec"><h2><span class="k">${hasRev ? 4 : 3}</span>Giai đoạn</h2><table class="g"><thead><tr><th>Giai đoạn</th><th>Trạng thái</th><th></th><th class="r">Đã dùng / dự kiến</th><th class="r">Hạn</th><th class="r">Thời gian / giờ</th></tr></thead>${prow}</table>
</div>`;
  const showQ = m.teams.some((t) => t.quota != null);
  const trs = [];
  m.depts.forEach((d) => {
    trs.push(`<tr class="dept"><td>PHÒNG ${E(d.name.toUpperCase())}</td><td class="r">${d.teams.reduce((a, t) => a + t.mem.length, 0)}</td><td class="r mono">${f(d.h)}</td><td class="r mono">${pct(d.h, m.total)}</td>${showQ ? "<td></td>" : ""}<td class="r mono">${f(d.ot)}</td></tr>`);
    d.teams.forEach((t) => {
      const sh = Math.round((t.h / (m.total || 1)) * 100), qo = t.quota != null && sh > t.quota;
      trs.push(`<tr><td><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${t.color[0]};margin-right:5px"></span>${E(t.name)}</td><td class="r mono">${t.mem.length}</td><td class="r mono"><b>${f(t.h)}</b></td><td class="r mono">${sh}%</td>
${showQ ? `<td class="r mono" style="color:${qo ? "#9a3b3b" : "#0f172a"}">${t.quota != null ? `${t.quota}%${qo ? " ▲" : ""}` : "—"}</td>` : ""}<td class="r mono">${t.ot ? f(t.ot) : "—"}</td></tr>`);
    });
  });
  const dept = `<div class="sec"><h2><span class="k">${hasRev ? 5 : 4}</span>Phòng ban &amp; bộ phận</h2><table class="g"><thead><tr><th>Phòng ban › Bộ phận</th><th class="r">Người</th><th class="r">Giờ</th><th class="r">%</th>${showQ ? '<th class="r">Đ.mức</th>' : ""}<th class="r">T.ca</th></tr></thead>${trs.join("")}</table></div>`;
  const gmax = Math.max(1, ...m.groups.map((g) => g.h));
  const gShow = m.groups.slice(0, 7), gRest = m.groups.slice(7);
  const grows = gShow.map((g) => `<tr><td>${E(g.name)}</td><td class="r mono muted">${g.n} tác vụ</td><td style="width:30%">${bar(g.h / gmax, "#2f4b7c", 5)}</td><td class="r mono"><b>${f(g.h)}</b></td><td class="r mono">${pct(g.h, m.total)}</td></tr>`).join("")
    + (gRest.length ? `<tr><td class="muted">${gRest.length} nhóm khác</td><td class="r mono muted">${gRest.reduce((a, g) => a + g.n, 0)} tác vụ</td><td></td><td class="r mono">${f(gRest.reduce((a, g) => a + g.h, 0))}</td><td></td></tr>` : "")
    + (m.ot ? `<tr><td>Tăng ca</td><td class="r mono muted">${m.bands.length} khung giờ</td><td style="width:30%">${bar(m.ot / gmax, "#94a3b8", 5)}</td><td class="r mono"><b>${f(m.ot)}</b></td><td class="r mono">${pct(m.ot, m.total)}</td></tr>` : "");
  const tasks = `<div class="sec"><h2><span class="k">${hasRev ? 6 : 5}</span>Tác vụ theo nhóm</h2><table class="g">${grows}</table></div>`;
  const revs = Array.isArray(m.revs) && m.revs.length ? `<div class="sec"><h2><span class="k">3</span>Lịch sử đổi hạn (${m.revs.length} lần)</h2><table class="g"><thead><tr><th>Ngày đổi</th><th>GĐ</th><th>Hạn cũ → Hạn mới</th><th>Lý do</th><th>Người đổi</th></tr></thead>${m.revs.slice(0, 4).map((r) => `<tr><td class="mono muted" style="white-space:nowrap">${ddmmyyyy(String(r.at).slice(0, 10))}</td><td><b>${E(r.phaseId)}</b></td><td class="mono" style="white-space:nowrap">${r.oldDate ? ddmmyyyy(r.oldDate) : "—"} → ${r.newDate ? ddmmyyyy(r.newDate) : "bỏ hạn"}</td><td>${E(r.reason) || '<span class="muted">không ghi lý do</span>'}</td><td class="muted">${E(r.by)}</td></tr>`).join("")}</table>${m.revs.length > 4 ? `<div class="note">+ ${m.revs.length - 4} lần trước đó.</div>` : ""}</div>` : "";
  return `${header(m, true)}${info ? `<div class="muted" style="margin:-4px 0 7px">${info}</div>` : ""}${kpi}<div class="two"><div>${left1}${revs}</div><div>${phase}${dept}${tasks}</div></div>`;
}

/* màu bộ phận với độ đậm a (0…1) — ô heatmap mục 8 tô theo màu bộ phận của dòng */
const tint = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a.toFixed(2)})`; };

export const burnTitle = (m) => `Giờ lũy kế theo ${m.per.unit}${m.burn.plan ? " — thực tế so với kế hoạch" : ""} · ${m.limited || (m.scope ? `giai đoạn ${m.scope}` : "cả dự án")}`;
export const planName = (m) => (m.scope ? "Kế hoạch (cả dự án)" : "Kế hoạch");   // lưới Kế hoạch không chia giai đoạn
export const burnListTitle = (m) => (m.burn.teams[0]?.k == null ? "Giờ theo bộ phận" : `Chênh so với kế hoạch · đến hết tuần ${ddmm(m.burn.upto)}`);

/* mục 7: các ô của hàng biểu đồ lũy kế. Đường vẽ bằng SVG co giãn theo bề ngang các cột kỳ (không méo nét), chữ là HTML đặt theo %.
   Điểm dự báo nằm một nấc bên phải cột kỳ cuối (lấn sang ô danh sách bộ phận). */
function burnRow(m, n, NR, showN) {
  const b = m.burn, H = 150, GAP = 56, raw = Math.max(1, ...b.act, ...(b.plan || []), b.budget || 0, b.fc?.h || 0) * 1.1;
  const p10 = 10 ** Math.floor(Math.log10(raw / 4)), step = [1, 2, 2.5, 5, 10].map((x) => x * p10).find((x) => raw / x <= 5), ymax = Math.ceil(raw / step) * step;
  const y = (v) => H * (1 - v / ymax), cx = (i) => i * 100 + 50, W = n * 100, X2 = W + (GAP / 667) * W;   // 667px = bề ngang các cột kỳ trên A4 ngang
  const pts = (a) => a.map((v, i) => `${cx(i)},${y(v).toFixed(1)}`).join(" "), last = b.act[n - 1] || 0, ne = 'fill="none" vector-effect="non-scaling-stroke"';
  const o = [];
  for (let v = 0; v <= ymax + 1e-6; v += step) o.push(`<line x1="0" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${v ? "#e2e8f0" : "#94a3b8"}" ${ne}/>`);
  if (b.budget) o.push(`<line x1="0" x2="${X2}" y1="${y(b.budget).toFixed(1)}" y2="${y(b.budget).toFixed(1)}" stroke="#6b5b3e" stroke-width="1.3" stroke-dasharray="6 4" ${ne}/>`);
  if (b.plan) o.push(`<polyline points="${pts(b.plan)}" stroke="#8a94a6" stroke-width="1.8" ${ne}/>`);
  if (b.fc) o.push(`<line x1="${cx(n - 1)}" y1="${y(last).toFixed(1)}" x2="${X2}" y2="${y(b.fc.h).toFixed(1)}" stroke="#2f4b7c" stroke-width="2" stroke-dasharray="2 3" ${ne}/>`);
  o.push(`<polyline points="${pts(b.act)}" stroke="#2f4b7c" stroke-width="2.4" stroke-linejoin="round" ${ne}/>`);
  const at = (x, top, t, css = "") => `<div style="position:absolute;left:${((x / W) * 100).toFixed(2)}%;top:${top.toFixed(1)}px;white-space:nowrap;${css}">${t}</div>`;
  const dot = (x, v, c) => at(x, y(v) - 3.5, "", `width:7px;height:7px;margin-left:-3.5px;border-radius:50%;background:${c};border:1px solid #fff`);
  const halo = "transform:translateX(-50%);text-shadow:0 0 2px #fff,0 0 2px #fff,0 0 3px #fff;";
  const above = (i) => !b.plan || b.act[i] >= b.plan[i] || y(b.act[i]) > H - 18;   // số nằm phía không có đường kế hoạch; sát trục thì để phía trên
  const marks = b.act.map((v, i) => (showN || i === n - 1 ? dot(cx(i), v, "#2f4b7c") + at(cx(i), above(i) ? Math.max(-13, y(v) - 16) : Math.min(H - 13, y(v) + 4), f(v), `${halo}font-size:9px;font-weight:700`) : "")).join("");
  const lone = b.plan && n === 1 ? dot(cx(0), b.plan[0], "#8a94a6") + at(cx(0), y(b.plan[0]) + 4, f(b.plan[0]), `${halo}font-size:9px;color:#64748b`) : "";   // một kỳ: kế hoạch chỉ là một điểm
  const fc = b.fc ? dot(X2, b.fc.h, "#2f4b7c") + at(X2, y(b.fc.h) + (y(b.fc.h) > H - 30 ? -17 : 5), `~${Math.round(b.fc.h)}`, `${halo}font-size:9px;font-weight:700;color:#2f4b7c`) + at(X2, H + 2, `Hạn ${ddmm(b.fc.day)}`, "transform:translateX(-50%);font-size:8.5px;color:#64748b") : "";
  const axis = []; for (let v = 0; v <= ymax + 1e-6; v += step) axis.push(`<div style="position:absolute;right:5px;top:${(y(v) - 6).toFixed(1)}px;font-size:8.5px;color:#94a3b8">${f(v)}</div>`);
  const key = (c, w, dash, t) => `<span style="display:inline-flex;align-items:center;gap:5px;margin-right:14px"><svg width="22" height="6"><line x1="0" x2="22" y1="3" y2="3" stroke="${c}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ""}/></svg>${t}</span>`;
  const legend = key("#2f4b7c", 2.4, "", "Thực tế") + (b.plan ? key("#8a94a6", 1.8, "", planName(m)) : "") + (b.budget ? key("#6b5b3e", 1.3, "6 4", `Giờ dự kiến ${f(b.budget)} h`) : "") + (b.fc ? key("#2f4b7c", 2, "2 3", "Dự báo tới hạn theo nhịp 4 tuần") : "");
  /* danh sách bộ phận: tối đa 7 dòng, còn lại gộp */
  let list = b.teams; const cmp = list[0]?.k != null;
  if (list.length > 7) { const keep = new Set([...list].sort((p, q) => (cmp ? Math.abs(q.d) - Math.abs(p.d) : q.a - p.a)).slice(0, 6)), rest = list.filter((x) => !keep.has(x)), S = (k) => rest.reduce((a, x) => a + x[k], 0);
    list = [...list.filter((x) => keep.has(x)), { name: `${rest.length} bộ phận khác`, a: S("a"), k: cmp ? S("k") : null, d: cmp ? S("d") : null }]; }
  const mx = Math.max(1, ...list.map((x) => Math.abs(cmp ? x.d : x.a))), GC = cmp ? "100px 34px 36px minmax(0,1fr) 40px" : "100px minmax(0,1fr) 40px";
  const row = (cs, css = "border-bottom:1px solid #f1f5f9") => `<div style="display:grid;grid-template-columns:${GC};gap:5px;align-items:center;font-size:9px;line-height:1.15;padding:2px 0;${css}">${cs.map((t, i) => `<span class="mono" style="display:block;${i ? "text-align:right" : ""}">${t}</span>`).join("")}</div>`;
  const mark = (x) => { const w = ((Math.abs(cmp ? x.d : x.a) / mx) * (cmp ? 50 : 100)).toFixed(1), c = cmp && x.d > 0 ? "#9a3b3b" : "#2f4b7c";
    return `<span style="position:relative;height:9px;display:block">${cmp ? '<span style="position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#94a3b8"></span>' : ""}<span style="position:absolute;top:0;bottom:0;width:${w}%;background:${c};${cmp ? (x.d > 0 ? "left:50%" : "right:50%") : "left:0"}"></span></span>`; };
  const s = burnSum(b.teams);
  const li = (cmp ? row(["", "Thực tế", "K.hoạch", "", "Chênh"], "color:#64748b;border-bottom:1.2px solid #1b2a49") : "")
    + list.map((x) => row(cmp ? [E(x.name), f(x.a), `<span class="muted">${f(x.k)}</span>`, mark(x), `<b style="color:${x.d > 0 ? "#9a3b3b" : "#2f6f55"}">${sgn(x.d)}</b>`] : [E(x.name), mark(x), `<b>${f(x.a)}</b>`])).join("")
    + (cmp ? row(["Tổng", f(s.a), f(s.k), "", sgn(s.d)], "font-weight:700;border-top:1.2px solid #1b2a49") : "");
  const nb = "border:0;";
  return `<tr class="ch"><td style="${nb}"></td><td colspan="${n}" style="${nb}padding:2px 0 12px;font-size:9px;white-space:nowrap">${legend}</td><td colspan="${NR}" style="${nb}padding:2px 0 0 ${GAP + 40}px;font-size:9px;font-weight:700;vertical-align:top">${burnListTitle(m)}</td></tr>
<tr class="ch"><td style="${nb}padding:0;vertical-align:top"><div style="position:relative;height:${H}px"><div style="font-size:9px;color:#64748b">Giờ lũy kế</div>${axis.join("")}</div></td><td colspan="${n}" style="${nb}padding:0;vertical-align:top"><div style="position:relative;height:${H}px"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="position:absolute;left:0;top:0;width:100%;height:${H}px;overflow:visible">${o.join("")}</svg>${lone}${marks}${fc}</div></td><td colspan="${NR}" style="${nb}padding:0 0 0 ${GAP + 40}px;vertical-align:top">${li}</td></tr>`;
}

/* trang 2 = MỘT bảng chung cột kỳ cho cả mục 7 (đường giờ lũy kế) và mục 8 (nhân sự theo kỳ)
   → mỗi điểm trên đường thẳng hàng đúng cột kỳ của bảng. Kỳ = tuần / tháng / quý tuỳ độ dài dự án. */
function page2(m) {
  const L = m.per.labels, n = L.length, U = m.per.unit, showN = n <= 16, brk = new Set(m.per.breaks);
  const vmax = Math.max(1, ...m.people.flatMap((p) => p.per)), hmax = Math.max(1, ...m.people.map((p) => p.h));
  const bl = (i) => (brk.has(i) ? "border-left:1.5px dashed #94a3b8;" : "");
  const lab = (w, i) => (showN || i === 0 || brk.has(i) ? w : w.slice(0, 2));
  const NR = 3;   // số cột sau các cột kỳ: Tổng · % dự án · % bộ phận (tăng ca thể hiện ở phần đậm của thanh Tổng)
  const chartRow = burnRow(m, n, NR, showN);
  const head = `<tr><th></th>${L.map((w, i) => `<th class="c" style="${bl(i)}letter-spacing:0;padding:3px 1px;${showN ? "" : "font-size:7.5px"}">${E(lab(w, i))}</th>`).join("")}<th class="r">Tổng</th><th class="r">% dự án</th><th class="r">% bộ phận</th></tr>`;
  const cell = (v, st) => `<td class="w" style="${st}">${showN ? (v ? f(v) : "·") : ""}</td>`;
  const rows = [];
  m.depts.forEach((d) => {
    const dp = d.teams.reduce((acc, t) => acc.map((v, i) => v + t.per[i]), Array(n).fill(0));
    rows.push(`<tr class="dept"><td>PHÒNG ${E(d.name.toUpperCase())}</td>${dp.map((v, i) => cell(v, `${bl(i)}background:#1b2a49;color:#fff`)).join("")}<td class="r mono">${f(d.h)}</td><td class="r mono">${pct(d.h, m.total)}</td><td></td></tr>`);
    d.teams.forEach((t) => {
      const [c, bg] = t.color;
      rows.push(`<tr class="team"><td style="background:${bg};color:${c}"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${c};margin-right:5px"></span>${E(t.name)}</td>${t.per.map((v, i) => cell(v, `${bl(i)}background:${bg};color:${c}`)).join("")}<td class="r mono" style="background:${bg}">${f(t.h)}</td><td class="r mono" style="background:${bg}">${pct(t.h, m.total)}</td><td style="background:${bg}"></td></tr>`);
      t.mem.forEach((p) => {
        const w1 = (p.h / hmax) * 100, w2 = (p.ot / hmax) * 100;
        const hc = (v, i) => { if (!v) return cell(v, `${bl(i)}color:#cbd5e1`); const a = 0.12 + 0.83 * Math.min(1, v / vmax); return cell(v, `${bl(i)}background:${tint(c, a)};color:${a > 0.5 ? "#fff" : "#0f172a"}`); };
        rows.push(`<tr><td style="padding-left:14px;white-space:nowrap"><b>${E(p.name)}</b>${lvTag(p.level)}</td>${p.per.map(hc).join("")}
<td class="r mono" style="min-width:118px"><div style="display:flex;align-items:center;gap:6px"><span style="flex:1;height:8px;position:relative;background:#eef2f8;border-radius:2px"><span style="position:absolute;left:0;top:0;bottom:0;width:${w1.toFixed(1)}%;background:${tint(c, 0.45)};border-radius:2px"></span>${p.ot ? `<span style="position:absolute;top:0;bottom:0;left:${(w1 - w2).toFixed(1)}%;width:${w2.toFixed(1)}%;background:${c}"></span>` : ""}</span><b>${f(p.h)}</b></div></td><td class="r mono">${pct(p.h, m.total)}</td><td class="r mono muted">${pct(p.h, t.h)}</td></tr>`);
      });
    });
  });
  const h8 = `<tr><td colspan="${n + 1 + NR}" style="padding:14px 0 2px;border:0"><h2 style="margin:0"><span class="k">8</span>Nhân sự theo ${U}</h2></td></tr>`;
  const note = `<div class="note">${showN ? "" : "Ô càng đậm càng nhiều giờ; số từng ô xem ở file Excel. "}Thanh ở cột Tổng: giờ của người đó so với người nhiều giờ nhất; phần đậm cuối thanh = tăng ca.</div>`;
  return `<h2><span class="k">7</span>${E(burnTitle(m))}</h2>
<table class="g p2t" style="table-layout:fixed"><colgroup><col style="width:195px">${L.map(() => "<col>").join("")}<col style="width:240px"><col style="width:60px"><col style="width:72px"></colgroup><tbody>${chartRow}${head.replace("<tr>", '<tr class="lab">').replace(/<th class="r">Tổng<\/th>.*<\/tr>$/, `<th colspan="${NR}"></th></tr>`)}${h8}${head}${rows.join("")}</tbody></table>${note}`;
}

/* mục 10 — tăng ca gộp (cuối trang 3) */
function otSection(m) {
  let ot = "";
  if (m.ot) {
    /* mục 10 — tăng ca gộp: Nhân sự / Bộ phận / Tác vụ / OT1 / OT2 … / Tổng */
    const bandCols = m.bands.map((b, i) => `<th class="r" style="letter-spacing:0">OT${i + 1}<div style="font-weight:400;text-transform:none;font-size:8px">${E(b.label)}</div></th>`).join("");
    const body = m.otPeople.map((p) => p.rows.map((o, j) => `<tr${j === 0 ? ' class="pfirst"' : ""}>${j === 0 ? `<td rowspan="${p.rows.length}" style="vertical-align:top"><b>${E(p.name)}</b>${lvTag(p.level)}</td><td rowspan="${p.rows.length}" class="mono" style="vertical-align:top">${E(p.team)}</td>` : ""}<td>${E(o.name)}</td>${m.bands.map((b) => `<td class="r mono">${o.b[b.k] ? f(o.b[b.k]) : "—"}</td>`).join("")}<td class="r mono"><b>${f(o.h)}</b></td></tr>`).join("")).join("");
    const tot = m.bands.map((b) => m.otByTask.reduce((a, o) => a + (o.b[b.k] || 0), 0));
    ot = `<div style="margin-top:12px"><h2><span class="k">10</span>Tăng ca · ${f(m.ot)} h (${pct(m.ot, m.total)})</h2><table class="g ot"><thead><tr><th style="width:22%">Nhân sự</th><th style="width:8%">Bộ phận</th><th>Tác vụ</th>${bandCols}<th class="r">Tổng</th></tr></thead>${body}
<tr class="sum"><td colspan="3">Tổng</td>${tot.map((v) => `<td class="r mono">${f(v)}</td>`).join("")}<td class="r mono">${f(m.ot)}</td></tr></table></div>`;
  }
  return ot;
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
    ? `<tr><th rowspan="2" class="c" style="width:30px"></th><th rowspan="2"></th>${band}<th rowspan="2" class="r" style="width:46px">Tổng</th><th rowspan="2" class="r" style="width:40px">%</th><th rowspan="2" style="width:100px"></th></tr><tr>${names}</tr>`
    : `<tr><th class="c" style="width:30px"></th><th></th>${names}<th class="r" style="width:46px">Tổng</th><th class="r" style="width:40px">%</th><th style="width:100px"></th></tr>`;
  const vmax = Math.max(1, ...m.tasks.flatMap((t) => cols.map((c) => c.get(t.id))));
  const tmax = Math.max(1, ...m.tasks.map((t) => t.h));
  const rows = [];
  for (const g of m.groups) {
    const ts = m.tasks.filter((t) => t.group === g.name);
    rows.push(`<tr class="grp"><td></td><td>${E(g.name)} <span class="muted" style="font-weight:400">· ${ts.length} tác vụ</span></td>${cols.map((c) => { const s = ts.reduce((a, t) => a + c.get(t.id), 0); return `<td class="w mono">${s ? f(s) : "·"}</td>`; }).join("")}<td class="r mono">${f(g.h)}</td><td class="r mono">${pct(g.h, m.total)}</td><td></td></tr>`);
    for (const t of ts) {
      rows.push(`<tr><td class="c mono" style="${t.rank <= 10 ? "color:#334155;font-weight:700" : "color:#94a3b8"}">${t.rank}</td><td style="padding-left:14px">${E(t.name)}</td>${cols.map((c) => { const v = c.get(t.id); return `<td class="w" style="${heat(v, vmax)}">${v ? f(v) : "·"}</td>`; }).join("")}
<td class="r mono"><b>${f(t.h)}</b></td><td class="r mono">${t.h / m.total < 0.1 ? pct(t.h, m.total, 1) : pct(t.h, m.total)}</td><td>${bar(t.h / tmax, t.rank <= 10 ? "#2f4b7c" : "#94a3b8", 4)}</td></tr>`);
    }
  }
  if (m.ot) rows.push(`<tr class="grp"><td></td><td>Tăng ca <span class="muted" style="font-weight:400">· mọi khung giờ</span></td>${cols.map((c) => { const v = byPerson ? m.people.find((p) => p.key === c.key).ot : m.teams.find((t) => t.id === c.key).ot; return `<td class="w mono">${v ? f(v) : "·"}</td>`; }).join("")}<td class="r mono">${f(m.ot)}</td><td class="r mono">${pct(m.ot, m.total)}</td><td></td></tr>`);
  rows.push(`<tr class="sum"><td></td><td>Tổng</td>${cols.map((c) => `<td class="w">${f(c.total)}</td>`).join("")}<td class="r mono">${f(m.total)}</td><td class="r mono">100%</td><td></td></tr>`);
  return `<h2><span class="k">9</span>Tác vụ × ${byPerson ? "nhân sự" : "bộ phận"} (giờ)</h2><table class="g t">${`<thead>${head}</thead>`}${rows.join("")}</table>${otSection(m)}`;
}

/* trang 4: mục 11 — giờ và chi phí nhân công trực tiếp theo cấp bậc › nhân sự (số liệu: core/cost.js) */
export const costTitle = (m) => (m.cost.show ? "Cấp bậc & chi phí nhân công trực tiếp" : "Giờ theo cấp bậc");
function page4(m) {
  const c = m.cost, S = c.sum, th = (t) => `<th class="r">${t}</th>`, r = (v, b) => `<td class="r mono">${b ? `<b>${v}</b>` : v}</td>`;
  const cells = (o, b) => r(o.n ? f(o.n) : "—") + r(o.ot ? f(o.ot) : "—") + r(o.w ? f(o.w) : "—") + r(f(o.h), b) + r(pct(o.h, S.h))
    + (c.show ? r(rateText(o)) + r(o.nCost ? moneyText(o.nCost) : "—") + r(o.oCost ? moneyText(o.oCost) : "—") + r(moneyText(costOrNull(o)), b) + r(o.rates.length ? pct(o.cost, S.cost) : "—") : "");
  const body = c.list.map((L) => `<tr class="grp"><td>${E(L.name)} <span class="muted" style="font-weight:400">· ${L.mem.length} người</span></td><td>${E(L.role)}</td>${cells(L, true)}</tr>`
    + L.mem.map((p) => `<tr><td style="padding-left:14px">${E(p.name)}</td><td class="muted">${E(p.role)}</td>${cells(p)}</tr>`).join("")).join("");
  return `<h2><span class="k">11</span>${costTitle(m)}</h2><table class="g"><thead><tr><th>Cấp bậc › Nhân sự</th><th>Vai trò</th>${["Giờ thường", "Tăng ca", "T.ca quy đổi", "Tổng giờ", "% giờ", ...(c.show ? ["Đơn giá (đ/h)", "Tiền giờ thường", "Tiền tăng ca", "Thành tiền (đ)", "% tiền"] : [])].map(th).join("")}</tr></thead>${body}
<tr class="sum"><td colspan="2">Tổng</td>${r(f(S.n)) + r(f(S.ot)) + r(f(S.w)) + r(f(S.h)) + r("100%") + (c.show ? r("") + r(S.rates.length ? moneyText(S.nCost) : "—") + r(S.rates.length ? moneyText(S.oCost) : "—") + r(moneyText(costOrNull(S))) + r(S.rates.length ? "100%" : "—") : "")}</tr></table>
${costNotes(c, f, !!m.full).map((x) => `<div class="note">${E(x)}</div>`).join("")}${fullSection(m)}`;
}
/* mục 12 — chi phí đầy đủ: nhân công trực tiếp + phí chung (số liệu: core/overhead.js) */
export const fullTitle = (m) => `Chi phí đầy đủ${m.scope ? ` · giai đoạn ${m.scope}` : m.limited ? ` · ${m.limited}` : ""}`;
function fullSection(m) {
  if (!m.full?.list.length) return "";
  const { list, sum } = m.full, FP = fullParts(sum), r = (v, b) => `<td class="r mono">${b ? `<b>${v}</b>` : v}</td>`, box = (l, v) => `<div class="kpi"><div class="l">${l}</div><div class="v mono">${moneyText(v)}<span style="font-size:11px;color:#64748b"> đ</span></div></div>`;
  const line = (x) => FP.map(([k]) => r(moneyText(x[k]))).join("") + r(moneyText(x.t), true);
  return `<div style="margin-top:14px;break-inside:avoid"><h2><span class="k">12</span>${E(fullTitle(m))}</h2><div class="kpis">${box("Chi phí đầy đủ", sum.t)}${box("Nhân công trực tiếp", sum.d)}${box(sum.o ? "Phí chung & chi phí riêng" : "Phí chung", sum.v + sum.o)}${box("Đầy đủ / giờ", sum.t / (sum.h || 1))}</div>
<div style="display:flex;height:12px;border-radius:3px;overflow:hidden">${FP.map(([k, , c]) => `<span style="width:${((sum[k] / (sum.t || 1)) * 100).toFixed(2)}%;background:${c}"></span>`).join("")}</div>
<div style="font-size:9.5px;color:#475569;margin:4px 0 6px">${FP.map(([k, n, c]) => `<span style="margin-right:16px"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${c};margin-right:4px"></span>${n} ${pct(sum[k], sum.t)}</span>`).join("")}</div>
<table class="g"><thead><tr><th>Tháng</th><th class="r">Giờ dự án</th><th class="r">% giờ dự án của tháng</th>${FP.map(([, n]) => `<th class="r">${n}</th>`).join("")}<th class="r">Chi phí đầy đủ (đ)</th><th class="r">Đầy đủ / giờ</th></tr></thead>
${list.map((x) => `<tr><td>${ymText(x.ym)}</td>${r(f(x.h))}${r(pct(x.share, 1, 1))}${line(x)}${r(moneyText(x.t / (x.h || 1)))}</tr>`).join("")}
<tr class="sum"><td>Tổng</td>${r(f(sum.h))}<td></td>${line(sum)}${r(moneyText(sum.t / (sum.h || 1)))}</tr></table>${fullNotes(m.full).map((x) => `<div class="note">${E(x)}</div>`).join("")}</div>`;
}

/* bổ sung ngày, giờ xuất, màu bộ phận — dùng chung cho PDF và Excel (gọi nhiều lần không sao) */
export function prepareReport(m) {
  if (m.thisToday) return m;
  m.thisToday = (() => { const d = new Date(m.now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  m.stamp = (() => { const d = new Date(m.now); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; })();
  m.teams.forEach((t, i) => { t.color = PALETTE[i % PALETTE.length]; });
  return m;
}

/* trang 2 (mục 7–8), trang 3 (mục 9–10) và trang 4 (mục 11–12) vừa khít 1 trang A4: thừa chỗ → giãn dòng bảng (tối đa +8px); thiếu chỗ → co chữ (zoom tối thiểu 80%), vẫn thiếu thì tràn sang trang sau. Chạy lúc tải và ngay trước khi in */
const FIT_JS = `(function(){function fit(){var m=document.createElement('div');m.style.cssText='height:187mm;position:absolute;visibility:hidden;width:1px';document.body.appendChild(m);var A=m.offsetHeight;m.parentNode.removeChild(m);
var bs=document.querySelectorAll('.fitbox');for(var k=0;k<bs.length;k++){var o=bs[k],f=o.firstElementChild,z=1;f.style.zoom=1;
f.style.setProperty('--ex','0px');for(var i=0;i<5;i++){var h=o.offsetHeight;if(h<=A)break;if(z<=0.8)break;z=Math.max(0.8,z*A/h*0.99);f.style.zoom=z;}
if(z===1&&o.offsetHeight<A){var e=0;while(e<8){e+=0.5;f.style.setProperty('--ex',e+'px');if(o.offsetHeight>A){f.style.setProperty('--ex',(e-0.5)+'px');break;}}}}}
fit();window.addEventListener('beforeprint',fit);})();`;

export function reportHtml(m) {
  prepareReport(m);
  const title = reportFileName(m);
  const footL = title.replace(/["\\]/g, "");
  const body = m.total
    ? `<section class="pg p1">${page1(m)}</section><section class="pg"><div class="fitbox"><div class="fit">${page2(m)}</div></div></section><section class="pg"><div class="fitbox"><div class="fit">${page3(m)}</div></div></section><section class="pg"><div class="fitbox"><div class="fit">${page4(m)}</div></div></section>`
    : `<section class="pg">${header(m, true)}<p class="muted">Chưa có giờ đã gửi trong phạm vi này.</p></section>`;
  return { title, html: `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${E(title)}</title><style>${CSS(footL)}</style></head><body>${body}<script>${FIT_JS}</script></body></html>` };
}
