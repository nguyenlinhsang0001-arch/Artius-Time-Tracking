/* ARTIUS TIME v13.84 — SỐ LIỆU cho BÁO CÁO PDF MỘT DỰ ÁN (chỉ Admin / BOD).
   Nguồn (chỉ đọc):
     · artius_hours  — bảng giờ phẳng: người × ngày × giai đoạn × tác vụ × vai trò TẠI NGÀY CHẤM × giờ. Chỉ lấy giờ ĐÃ GỬI
                       (giống Dashboard). Giờ đã chấm mà chưa gửi: đếm riêng để ghi "chưa tính".
     · lưới Kế hoạch — số người kế hoạch theo vai trò × tuần (× giờ chuẩn một tuần), giống đường nét đứt ở Dashboard.
     · artius_deadline_rev — lịch sử đổi hạn (v13.84; chưa chạy SQL thì bỏ qua).
   Cấp gom: Phòng ban (cfg.depts, theo vai trò) › Bộ phận (vai trò chính, gộp team theo planning.merge) › Nhân sự.
   Tăng ca (tác vụ khung OT) tính vào giờ của người nhưng KHÔNG vào danh sách tác vụ — giống khung chi tiết ở Dashboard. */
import { supabase } from "../../storage.js";
import { addDays, fmt, mondayOf, parseD, weeklyTarget } from "../../core/date.jsx";
import {
  DEPTS, LEAVE_TASKS, NO_PROJECT, OT_TASKS, PHASES, isLeaveTask, isOtId, levelOn, otBandKey, otText, parentRole, projBudgets, projPhaseIsOpen,
  roleInfo, roleParentMap, roleTitle, taskText,
} from "../../core/domain.jsx";
import { costOfRow, levelCost, levelTrail } from "../../core/cost.js";
import { byMonthOf, fullCost, isOutside } from "../../core/overhead.js";
import { projectQuota } from "../../core/quota.js";
import { deadlineOf, forecastToDeadline, phaseTime } from "../../core/schedule.js";
import { firstPlanMonday, joinYears, mondaysInSlot, normalizeYear, slotIndexOf } from "../planning/planCalc.js";
import { loadPlan } from "../planning/planStore.js";
import { loadDeadlineRevs } from "../deadlineStore.js";
import { loadRates } from "../levelRates.js";
import { loadOverheadBase } from "../overheadStore.js";

export const MAX_WEEKS = 12;        // cột tuần ở trang 2; các tuần trước gộp vào "Trước đó"
export const MAX_PERSON_COLS = 12;  // trang 3: quá số người này thì cột = bộ phận

/* ─── đọc dữ liệu ─────────────────────────────────────────────────────────── */
async function selectAll(build) {
  const out = [];
  for (let from = 0; from < 200000; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function fetchReportSource(project, cfg) {
  const pid = project.id;
  const [sent, unsent, revs, rates] = await Promise.all([
    selectAll(() => supabase.from("artius_hours").select("emp_id,ngay,phase_id,task_id,ot_for,vai_tro,cap_bac,gio")
      .eq("project_id", pid).eq("da_gui", true).gt("gio", 0).order("ngay").order("emp_id")),
    selectAll(() => supabase.from("artius_hours").select("emp_id,phase_id,gio").eq("project_id", pid).eq("da_gui", false).gt("gio", 0)),
    loadDeadlineRevs(pid).catch(() => null),
    loadRates(),   // v13.89: đơn giá giờ theo cấp (chỉ Admin / BOD đọc được). Lỗi thì báo lỗi, không xuất báo cáo thiếu tiền
  ]);
  // kế hoạch: các năm có giờ (đọc lỗi / chưa có bảng → không có kế hoạch, báo cáo vẫn ra)
  let plan = null, y0 = null, y1 = null;
  if (sent.length) {
    // v13.85: đọc thêm năm trước năm chấm đầu tiên (kế hoạch có thể bắt đầu sớm hơn) và tới năm hiện tại
    y0 = parseD(sent[0].ngay).getFullYear() - 1; y1 = Math.max(parseD(sent[sent.length - 1].ngay).getFullYear(), new Date().getFullYear());
    const ys = []; for (let y = y0; y <= y1; y++) ys.push(y);
    try { plan = joinYears(await Promise.all(ys.map((y) => loadPlan(y).then((r) => normalizeYear(r, y)).catch((e) => { if (y === y0) return {}; throw e; })))); } catch { plan = null; }
  }
  const base = rates.length ? await loadOverheadBase(cfg, { rates }) : null;   // v13.90: phí chung + tỷ lệ giờ từng tháng (mọi dự án)
  return { sent, unsent, revs, rates, base, plan, y0, y1, std: weeklyTarget(cfg.hours) || 44 };
}

/* ─── tính ────────────────────────────────────────────────────────────────── */
const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };

/* dòng Tổng của mục 7 = ô "So với kế hoạch" ở trang 1 */
export const burnSum = (list) => list.reduce((s, x) => ({ a: s.a + x.a, k: s.k + (x.k || 0), d: s.d + (x.d || 0) }), { a: 0, k: 0, d: 0 });

/* chênh giờ theo bộ phận: vượt nhiều nhất → thiếu nhiều nhất; planOf = null → không so, chỉ có giờ */
export function burnTeams(teams, planOf) {
  if (!planOf) return teams.map((t) => ({ name: t.name, a: t.h, k: null, d: null }));
  const seen = new Set(teams.map((t) => t.id));
  return [...teams.map((t) => ({ name: t.name, a: t.actualDone, k: planOf[t.id] || 0 })), ...Object.keys(planOf).filter((id) => !seen.has(id)).map((id) => ({ name: roleTitle(id) || id, a: 0, k: planOf[id] }))]
    .map((x) => ({ ...x, d: x.a - x.k })).sort((a, b) => b.d - a.d);
}

export function buildReport({ cfg, project, scope = null, src, me = "", now = new Date() }) {
  const pm = roleParentMap(cfg);
  const empById = new Map((cfg.employees || []).map((e) => [e.id, e]));
  const taskById = new Map([...(cfg.tasks || []), ...LEAVE_TASKS, ...OT_TASKS].map((t) => [t.id, t]));
  const thisMon = fmt(mondayOf(now));
  const budgets = projBudgets(project);
  const phasesAll = PHASES.filter((ph) => ph.active !== false);

  const rowsAll = src.sent.filter((r) => r.project_id !== NO_PROJECT && !isLeaveTask(r.task_id));
  const rows = scope ? rowsAll.filter((r) => r.phase_id === scope) : rowsAll;

  /* giai đoạn: giờ, dự kiến, mở/đóng, ngày đầu – cuối, hạn, % thời gian, tốc độ 4 tuần, dự báo */
  const phaseRate = (rs) => {
    const w = {}; for (const r of rs) add(w, fmt(mondayOf(parseD(r.ngay))), Number(r.gio));
    const done = Object.keys(w).filter((k) => k < thisMon).sort();
    if (!done.length) return null;
    const lastFour = []; for (let m = addDays(parseD(thisMon), -7); lastFour.length < 4; m = addDays(m, -7)) lastFour.push(fmt(m));
    return lastFour.reduce((a, k) => a + (w[k] || 0), 0) / 4;   // như Dashboard: chia 4 kể cả tuần trống
  };
  const phases = phasesAll.map((ph) => {
    const rs = rowsAll.filter((r) => r.phase_id === ph.id);
    const used = rs.reduce((a, r) => a + Number(r.gio), 0);
    const open = projPhaseIsOpen(project, ph.id);
    const start = rs.length ? rs[0].ngay : "", last = rs.length ? rs[rs.length - 1].ngay : "";
    const deadline = deadlineOf(project, ph.id), b = budgets[ph.id] || 0;
    const rate = open ? phaseRate(rs) : null;
    const t = phaseTime({ start, deadline, asOf: now });
    const fc = open && deadline ? forecastToDeadline({ deadline, rate, left: b ? b - used : null, today: now }) : null;
    return { id: ph.id, name: ph.name, used, budget: b, open, start, last, deadline, rate, pctTime: t.pctTime, pctUsed: b ? (used / b) * 100 : null, fc,
      unsent: src.unsent.filter((r) => r.phase_id === ph.id).reduce((a, r) => a + Number(r.gio), 0) };
  });
  const inScope = scope ? phases.filter((p) => p.id === scope) : phases.filter((p) => p.used > 0 || p.budget > 0);
  const total = rows.reduce((a, r) => a + Number(r.gio), 0);
  const budget = inScope.reduce((a, p) => a + p.budget, 0);
  const rate = phaseRate(rows);
  const focus = (scope ? inScope : phases.filter((p) => p.open && (p.budget || p.used))).sort((a, b) => b.used - a.used)[0] || inScope[0] || null;

  /* tuần */
  /* v13.85: tuần bắt đầu từ CỘT KẾ HOẠCH ĐẦU TIÊN của dự án nếu sớm hơn tuần chấm đầu tiên (để không bỏ sót kế hoạch);
     dữ liệu còn mới (≤ 8 tuần) thì kéo tới tuần này. actWeeks = chỉ khoảng có giờ chấm (dùng cho trang 2). */
  const allWeeks = [], actWeeks = [];
  if (rows.length) {
    const a0 = mondayOf(parseD(rows[0].ngay)), end0 = mondayOf(parseD(rows[rows.length - 1].ngay));
    for (let m = a0; m <= end0 && actWeeks.length < 520; m = addDays(m, 7)) actWeeks.push(fmt(m));
    const fp = src.plan && src.y0 != null ? firstPlanMonday(src.plan, project.id, src.y0) : null;
    const tm = parseD(thisMon), end = (tm - end0) / 864e5 <= 56 && end0 < tm ? tm : end0;
    for (let m = fp && fp < a0 ? fp : a0; m <= end && allWeeks.length < 520; m = addDays(m, 7)) allWeeks.push(fmt(m));
  }
  const shownWeeks = allWeeks.slice(-MAX_WEEKS);
  const earlier = allWeeks.length > MAX_WEEKS;
  const colOf = (d) => { const w = fmt(mondayOf(parseD(d))); const i = shownWeeks.indexOf(w); return i >= 0 ? i + (earlier ? 1 : 0) : 0; };
  const nCols = shownWeeks.length + (earlier ? 1 : 0);
  const weekLabels = [...(earlier ? ["Trước đó"] : []), ...shownWeeks.map((w) => `${w.slice(8, 10)}/${w.slice(5, 7)}`)];

  /* kỳ cho trang 2 (mục 7–8), phủ CẢ dự án: ≤ 12 tuần → tuần · ≤ 24 tháng → tháng · dài hơn → quý */
  const yy = (y) => String(y % 100).padStart(2, "0");
  const per = { grain: "week", unit: "tuần", labels: [], breaks: [], weeks: actWeeks };
  let perOf = () => 0;
  if (rows.length) {
    const d0 = parseD(rows[0].ngay), d1 = parseD(rows[rows.length - 1].ngay);
    const mI = (d) => d.getFullYear() * 12 + d.getMonth(), qI = (d) => d.getFullYear() * 4 + Math.floor(d.getMonth() / 3);
    if (actWeeks.length <= 12) {
      per.labels = actWeeks.map((w) => `${w.slice(8, 10)}/${w.slice(5, 7)}`);
      perOf = (s) => Math.max(0, actWeeks.indexOf(fmt(mondayOf(parseD(s)))));
    } else if (mI(d1) - mI(d0) + 1 <= 24) {
      const a = mI(d0); Object.assign(per, { grain: "month", unit: "tháng" });
      for (let i = a; i <= mI(d1); i++) { per.labels.push(`${String((i % 12) + 1).padStart(2, "0")}/${yy(Math.floor(i / 12))}`); if (i > a && i % 12 === 0) per.breaks.push(i - a); }
      perOf = (s) => mI(parseD(s)) - a;
    } else {
      const a = qI(d0); Object.assign(per, { grain: "quarter", unit: "quý" });
      for (let i = a; i <= qI(d1); i++) { per.labels.push(`Q${(i % 4) + 1}/${yy(Math.floor(i / 4))}`); if (i > a && i % 4 === 0) per.breaks.push(i - a); }
      perOf = (s) => qI(parseD(s)) - a;
    }
  }
  const nPer = per.labels.length;

  /* kế hoạch (cả dự án — lưới Kế hoạch không chia giai đoạn): giờ = số người × giờ chuẩn tuần; theo bộ phận = vai trò gộp về vai trò chính */
  const planWeek = {}, planTeam = {}, planPer = Array(nPer).fill(0);   // planPer: giờ kế hoạch theo kỳ của mục 7
  const hh = cfg.hours || {}, dayW = [1, 2, 3, 4, 5, 6, 7].map((i) => Number(i < 6 ? hh.weekday ?? 8 : i === 6 ? hh.sat ?? 4 : hh.sun ?? 0) || 0), dayS = dayW.reduce((a, x) => a + x, 0) || 1;
  let hasPlan = false;
  if (src.plan && src.y0 != null) {
    const byRole = src.plan[project.id] || {};
    for (const w of allWeeks) {
      const i = slotIndexOf(src.y0, parseD(w), src.y1 - src.y0 + 1);
      if (i < 0) continue;
      const share = mondaysInSlot(parseD(w));   // thứ Hai thứ 5: chia đôi kế hoạch cột 4, không tính trùng
      for (const [rid, arr] of Object.entries(byRole)) {
        const h = ((Number(arr?.[i]) || 0) * src.std) / share;
        if (!h) continue;
        hasPlan = true; add(planWeek, w, h);
        if (w < thisMon) add(planTeam, parentRole(pm, rid), h);
      }
      /* chia tuần vào kỳ theo giờ chuẩn từng ngày (tuần vắt qua hai tháng); trước kỳ đầu → dồn vào kỳ đầu, sau kỳ cuối → ngoài biểu đồ */
      if (planWeek[w] && nPer) dayW.forEach((x, k) => {
        const d = fmt(addDays(parseD(w), k)), i0 = d < fmt(actWeeks[0] ? parseD(actWeeks[0]) : parseD(d)) ? 0 : per.grain === "week" ? actWeeks.indexOf(w) : perOf(d);
        if (x && i0 < nPer && !(per.grain === "week" && i0 < 0)) planPer[Math.max(0, i0)] += (planWeek[w] * x) / dayS;
      });
    }
  }
  const pastWeeks = allWeeks.filter((w) => w < thisMon);
  const actualWeek = {}; for (const r of rows) add(actualWeek, fmt(mondayOf(parseD(r.ngay))), Number(r.gio));
  const planDone = pastWeeks.reduce((a, w) => a + (planWeek[w] || 0), 0);
  const actualDone = pastWeeks.reduce((a, w) => a + (actualWeek[w] || 0), 0);
  const weekRows = { actual: Array(nCols).fill(0), plan: Array(nCols).fill(0), cum: Array(nCols).fill(null) };
  { let cum = 0;   // cột theo thứ tự thời gian → lần gán cuối của mỗi cột = chênh lũy kế tới hết cột đó (chỉ tuần đã qua)
    for (const w of allWeeks) {
      const i = shownWeeks.indexOf(w), c = i >= 0 ? i + (earlier ? 1 : 0) : 0;
      const a = actualWeek[w] || 0, p = planWeek[w] || 0;
      weekRows.actual[c] += a; weekRows.plan[c] += p;
      if (w < thisMon) { cum += a - p; weekRows.cum[c] = cum; }
    } }

  /* nhân sự: khoá = người + bộ phận (đổi vai trò giữa chừng → có thể ở hai bộ phận) */
  const ppl = new Map(), tasks = new Map(), otMap = new Map(), bands = new Map();
  let ot = 0;
  for (const r of rows) {
    const e = empById.get(r.emp_id);
    const role = r.vai_tro || e?.role || "";
    const team = parentRole(pm, role) || "—";
    const k = `${r.emp_id}|${team}`, h = Number(r.gio);
    const p = ppl.get(k) || { id: r.emp_id, key: k, name: e?.name || "(nhân sự đã xoá)", team, role, lastDay: "", h: 0, ot: 0, lv: [], weeks: Array(nCols).fill(0), per: Array(nPer).fill(0), tasks: {} };
    p.lv.push([r.ngay, r.cap_bac ?? levelOn(e, r.ngay)]);
    p.h += h; p.weeks[colOf(r.ngay)] += h; p.per[perOf(r.ngay)] += h;
    if (r.ngay >= p.lastDay) { p.lastDay = r.ngay; p.role = role; }
    if (isOtId(r.task_id)) {
      p.ot += h; ot += h;
      const bt = taskById.get(r.task_id), bk = bt ? otBandKey(bt) : `?${r.task_id}`;
      if (!bands.has(bk)) bands.set(bk, bt ? otText(bt) : "(khung đã xoá)");
      const o = otMap.get(r.ot_for) || { forId: r.ot_for, b: {}, h: 0 }; add(o.b, bk, h); o.h += h; otMap.set(r.ot_for, o);
      p.otT = p.otT || {}; const pt = p.otT[r.ot_for || ""] || (p.otT[r.ot_for || ""] = { b: {}, h: 0 }); add(pt.b, bk, h); pt.h += h;   // tăng ca người × tác vụ × khung
      add(p.tasks, "__ot__", h);
    } else {
      add(p.tasks, r.task_id, h);
      const t = tasks.get(r.task_id) || { id: r.task_id, h: 0 }; t.h += h; tasks.set(r.task_id, t);
    }
    ppl.set(k, p);
  }
  for (const p of ppl.values()) p.level = levelTrail(p.lv);   // cấp tại ngày chấm; đổi cấp giữa chừng → "2D-02 → 2D-01"
  const deptOf = (team, emp) => roleInfo(team)?.dept || emp?.dept || "Khác";
  const teamMap = new Map();
  for (const p of ppl.values()) {
    p.title = roleTitle(p.role) || p.role;
    const t = teamMap.get(p.team) || { id: p.team, name: roleTitle(p.team) || p.team, dept: deptOf(p.team, empById.get(p.id)), h: 0, ot: 0, mem: [], weeks: Array(nCols).fill(0), per: Array(nPer).fill(0) };
    t.h += p.h; t.ot += p.ot; t.mem.push(p); p.weeks.forEach((v, i) => { t.weeks[i] += v; }); p.per.forEach((v, i) => { t.per[i] += v; });
    teamMap.set(p.team, t);
  }
  const quota = scope ? projectQuota(project, scope) : {};
  const teams = [...teamMap.values()].map((t) => ({ ...t, mem: t.mem.sort((a, b) => b.h - a.h), plan: hasPlan ? planTeam[t.id] || 0 : null, actualDone: 0,
    quota: quota[t.id] != null ? Number(quota[t.id]) : null })).sort((a, b) => b.h - a.h);
  // giờ thực tế của bộ phận trong các tuần đã qua (để so với kế hoạch cùng kỳ)
  for (const r of rows) {
    if (fmt(mondayOf(parseD(r.ngay))) >= thisMon) continue;
    const e = empById.get(r.emp_id), team = parentRole(pm, r.vai_tro || e?.role || "") || "—";
    const t = teams.find((x) => x.id === team); if (t) t.actualDone += Number(r.gio);
  }
  const deptMap = new Map();
  for (const t of teams) { const d = deptMap.get(t.dept) || { name: t.dept, h: 0, ot: 0, teams: [] }; d.h += t.h; d.ot += t.ot; d.teams.push(t); deptMap.set(t.dept, d); }
  const depts = [...deptMap.values()].sort((a, b) => b.h - a.h);
  const otherDepts = (DEPTS || []).filter((d) => !deptMap.has(d));

  /* tác vụ: tên, nhóm tác vụ (trường Nhóm ở Thiết lập › Tác vụ), hạng */
  const taskList = [...tasks.values()].map((t) => { const x = taskById.get(t.id); return { ...t, name: x ? taskText(x) : "(tác vụ đã xoá)", group: x?.group || "Khác" }; })
    .sort((a, b) => b.h - a.h).map((t, i) => ({ ...t, rank: i + 1 }));
  const groupOrder = [...new Set(taskList.map((t) => t.group))]
    .map((g) => ({ name: g, h: taskList.filter((t) => t.group === g).reduce((a, t) => a + t.h, 0), n: taskList.filter((t) => t.group === g).length }))
    .sort((a, b) => b.h - a.h);
  const otName = (fid) => { const t = fid ? taskById.get(fid) : null; return fid ? (t ? taskText(t) : "(tác vụ đã xoá)") : "Chưa rõ tác vụ"; };
  /* bảng tăng ca gộp: mỗi người (nhiều giờ trước) → các tác vụ (nhiều giờ trước) × khung giờ */
  const otPeople = [...ppl.values()].filter((p) => p.ot).sort((a, b) => b.ot - a.ot)
    .map((p) => ({ key: p.key, name: p.name, team: p.team, level: p.level, h: p.ot, rows: Object.entries(p.otT || {}).map(([fid, v]) => ({ name: otName(fid), b: v.b, h: v.h })).sort((a, b) => b.h - a.h) }));
  const otByTask = [...otMap.values()].map((o) => { const t = o.forId ? taskById.get(o.forId) : null; return { ...o, name: o.forId ? (t ? taskText(t) : "(tác vụ đã xoá)") : "Chưa rõ tác vụ" }; })
    .sort((a, b) => b.h - a.h);

  const people = teams.flatMap((t) => t.mem);
  /* mục 7: giờ LŨY KẾ thực tế / kế hoạch theo kỳ, giờ dự kiến, dự báo tới hạn (nhịp 4 tuần), chênh theo bộ phận trong các tuần đã qua
     (gồm cả bộ phận có kế hoạch mà chưa ai chấm) */
  const cumul = (a) => { let s = 0; return a.map((v) => (s += v)); };
  const fcs = focus?.fc && focus.fc.days > 0 && rate ? { day: focus.deadline, h: total + (rate * focus.fc.days) / 7 } : null;
  const burn = { act: cumul(per.labels.map((_, i) => teams.reduce((a, t) => a + t.per[i], 0))), plan: hasPlan ? cumul(planPer) : null, budget: budget || null, fc: fcs,
    upto: pastWeeks[pastWeeks.length - 1] || "", teams: burnTeams(teams, hasPlan && pastWeeks.length ? planTeam : null) };

  /* mục 11: giờ và chi phí nhân công trực tiếp theo cấp bậc */
  const cost = levelCost({ cfg, rows, rates: src.rates ?? null, empById, taskById, pm });
  /* mục 12: chi phí đầy đủ — chỉ khi được xem tiền và đã nhập phí chung */
  const full = src.base && cost.show && !cost.empty ? fullCost(project.id, src.base, { ym: src.ym || "", part: scope ? byMonthOf(rows.filter((r) => !isOutside({ project_id: project.id, ...r })), costOfRow({ cfg, rates: src.rates, empById, taskById })) : null }) : null;

  const unsent = (scope ? src.unsent.filter((r) => r.phase_id === scope) : src.unsent);
  const unsentH = unsent.reduce((a, r) => a + Number(r.gio), 0);
  const unsentPeople = new Set(unsent.map((r) => r.emp_id)).size;

  return {
    project, scope, me, now, thisMon, cfg,
    client: project.client || "", pm: project.pm ? empById.get(project.pm)?.name || "(nhân sự đã xoá)" : "",
    phases, inScope, focus, total, budget, rate, ot,
    weekLabels, weekRows, earlier, shownWeeks, allWeeks, hasPlan, planDone, actualDone, nPastWeeks: pastWeeks.length,
    depts, teams, people, otherDepts, tasks: taskList, groups: groupOrder, otByTask, otPeople, per, burn, cost, full, bands: [...bands.entries()].map(([k, label]) => ({ k, label })),
    unsentH, unsentPeople, revs: src.revs, firstDay: rows[0]?.ngay || "", lastDay: rows[rows.length - 1]?.ngay || "",
  };
}
