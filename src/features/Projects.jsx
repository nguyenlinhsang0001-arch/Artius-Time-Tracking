/* ARTIUS TIME v11 — tách từ App.jsx, nội dung giữ nguyên. */
import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  Plus, Trash2, ChevronDown, ChevronRight, Pencil, Check, X, Loader2, Percent,
} from "lucide-react";
import { dLabel, fmt } from "../core/date.jsx";
import { DB, sentRows, useDataTick, useUsage } from "../core/db.jsx";
import { isLight } from "../core/theme.jsx";
import { serverHours } from "../data.js";
import { DEFAULT_PHASE, NO_PROJECT, PHASES, budgetTotal, cleanBudgets, empHasProj, fmtH, isLeaveTask, isResigned, norm, projBudgets, parentRole, projPhaseIsOpen, roleParentMap, roleTitle, supportList, tone, uid, useIsMobile } from "../core/domain.jsx";
import { ConfirmDialog, btnGhost, btnPrimary, inputCls, selectCls } from "../core/ui.jsx";
import { moveInList, sortByProjOrder, useProjOrder, useRowDrag } from "../shared/rowDrag.jsx";
import { SupportDialog, supHours } from "../shared/support.jsx";
import { QuotaDialog } from "./QuotaDialog.jsx";   // v13.83
import { hasQuota, quotaText } from "../core/quota.js";
import { REFS_SQL_HINT, errMsg, isMissingFn, planRefs, purgeProjectPlan } from "./planning/planStore.js";   // v13.81
import { ProjectScheduleDialog } from "./ProjectScheduleDialog.jsx";   // v13.84
import { daysTo, ddmm, deadlineOf, hasSchedule, pmOf } from "../core/schedule.js";
import { DEADLINE_SQL_HINT, logDeadlines } from "./deadlineStore.js";

/* ============================ DỰ ÁN ============================ */
/* Nhãn giai đoạn: mỗi giai đoạn một màu, cố ý tránh xanh ngọc / vàng / đỏ là ba màu của thanh giờ. [nền, viền, chữ] tối | sáng */
const PH_TAG = [
  [["#1e293b", "#64748b", "#e2e8f0"], ["#f1f5f9", "#94a3b8", "#334155"]],   // P1 xám
  [["#172554", "#1d4ed8", "#93c5fd"], ["#eff6ff", "#93c5fd", "#1d4ed8"]],   // P2 xanh dương
  [["#2e1065", "#6d28d9", "#c4b5fd"], ["#f5f3ff", "#c4b5fd", "#6d28d9"]],   // P3 tím
  [["#4a044e", "#a21caf", "#f0abfc"], ["#fdf4ff", "#f0abfc", "#a21caf"]],   // P4 hồng tím
];
function PhaseTag({ ph, off = false }) {
  const [bg, bd, tx] = PH_TAG[Math.max(0, PHASES.findIndex((x) => x.id === ph.id)) % PH_TAG.length][isLight() ? 1 : 0];
  return <span data-tag={ph.id} className="inline-block whitespace-nowrap rounded border px-1.5 py-px text-xs font-medium" style={{ background: bg, borderColor: bd, color: tx, opacity: off ? 0.55 : 1 }}>{ph.id} {ph.name}</span>;
}
export function Projects({ cfg, saveCfg, flash, onSupport = null, supportRo = false, readOnly = false }) {
  const [supFor, setSupFor] = useState(null);   // v8.7: dự án đang mở hộp "+ Hỗ trợ"
  const [form, setForm] = useState(null);       // v13.96: hộp thêm / sửa dự án { id (null = thêm), code, name, client, budgets }
  const [saving, setSaving] = useState(false);
  const [quotaFor, setQuotaFor] = useState(null);   // v13.83: dự án đang mở khung định mức
  const [schedFor, setSchedFor] = useState(null);   // v13.84: dự án đang mở khung Quản lý dự án & hạn giai đoạn
  /* v13.96 — tìm, lọc, dự án đang mở khung chi tiết, đang chọn thêm nhân sự, có mở nhóm Đã đóng không */
  const [q, setQ] = useState("");
  const [flt, setFlt] = useState("");
  const [selId, setSelId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [mq, setMq] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const dataTick = useDataTick();
  const isWide = !useIsMobile();
  /* v6.9 — nhân sự tham gia dự án: cùng dữ liệu với "Dự án đang tham gia" ở tab Nhân sự (employee.projects). v13.96: nằm trong khung chi tiết. */
  const inProj = (e, pid) => empHasProj(e, pid);   // v8.8: người có quyền "Tất cả dự án" có mặt ở mọi dự án
  const toggleMember = (eid, pid) => (cfg.employees.find((e) => e.id === eid)?.allProjects
    ? flash("Người này đang có quyền Tất cả dự án — tắt ở tab Nhân sự nếu muốn giao từng dự án.", "err")
    : saveCfg({ ...cfg, employees: cfg.employees.map((e) => (e.id !== eid ? e
    : { ...e, projects: inProj(e, pid) ? e.projects.filter((x) => x !== pid) : [...(Array.isArray(e.projects) ? e.projects : []), pid] })) }));
  /* Giờ đã dùng của từng dự án theo phase: tính trên TOÀN BỘ thời gian, chỉ giờ của ngày đã gửi, không tính vắng mặt.
     v2.1: lấy từ database (useUsage); chỉ khi chưa hỏi được mới tạm cộng từ phần đang có trong bộ nhớ. */
  const usage = useUsage();
  const used = useMemo(() => {
    const m = new Map();
    if (usage) {
      for (const u of usage) {
        if (u.projectId === NO_PROJECT || !u.sent) continue;
        const o = m.get(u.projectId) || {}; o[u.phaseId] = (o[u.phaseId] || 0) + u.sent; m.set(u.projectId, o);
      }
      return m;
    }
    for (const bucket of Object.values(DB?.ts || {})) for (const r of sentRows(bucket)) {
      if (isLeaveTask(r.taskId) || r.projectId === NO_PROJECT) continue;
      const h = Object.values(r.days || {}).reduce((a, v) => a + (Number(v) || 0), 0);
      if (!h) continue;
      const o = m.get(r.projectId) || {};
      const ph = r.phaseId || DEFAULT_PHASE;
      o[ph] = (o[ph] || 0) + h; m.set(r.projectId, o);
    }
    return m;
  }, [dataTick, usage]);
  const usedOf = (p, ph) => used.get(p.id)?.[ph] || 0;
  const usedTotal = (p) => PHASES.reduce((a, ph) => a + usedOf(p, ph.id), 0);
  /* v13.96 — thêm và sửa dùng chung một hộp */
  const openForm = (p) => setForm(p
    ? { id: p.id, code: p.code || "", name: p.name, client: p.client || "", budgets: Object.fromEntries(PHASES.map((ph) => [ph.id, projBudgets(p)[ph.id] || ""])) }
    : { id: null, code: "", name: "", client: "", budgets: {} });
  const saveForm = async () => {
    if (!form || saving) return;
    const name = form.name.trim(), code = form.code.trim(), client = form.client.trim(), bg = cleanBudgets(form.budgets);
    if (!name) return flash("Nhập tên dự án.", "err");
    setSaving(true);
    const id = form.id || uid("p");
    const ok = await saveCfg({ ...cfg, projects: form.id
      ? cfg.projects.map((p) => (p.id === id ? { ...p, code, name, client, budgets: bg } : p))   // v13.76 (R8): không ghi số tổng project.budget (tính từ budgets)
      : [...cfg.projects, { id, name, code, client, budgets: bg, phaseOpen: Object.fromEntries(PHASES.map((x) => [x.id, (bg[x.id] || 0) > 0])), active: true }] });
    setSaving(false);
    if (ok === false) return;
    if (!form.id) { setSelId(id); setAdding(false); }
    setForm(null); flash(form.id ? "Đã cập nhật dự án." : "Đã thêm dự án.");
  };
  // v3.1: bật / tắt cho nhân sự chấm vào giai đoạn này của dự án
  const togglePhase = async (p, phId) => {
    const map = Object.fromEntries(PHASES.map((x) => [x.id, projPhaseIsOpen(p, x.id)]));
    map[phId] = !map[phId];
    const ok = await saveCfg({ ...cfg, projects: cfg.projects.map((x) => (x.id === p.id ? { ...x, phaseOpen: map } : x)) });
    if (ok) flash(`${p.code ? `[${p.code}] ` : ""}${p.name} · ${phId}: ${map[phId] ? "đã mở chấm công" : "đã đóng chấm công"}.`);
  };
  const toggle = (id) => saveCfg({ ...cfg, projects: cfg.projects.map((p) => (p.id === id ? { ...p, active: !p.active } : p)) });
  const [projOrder, setProjOrder] = useProjOrder();
  const projList = sortByProjOrder(cfg.projects, projOrder, (x) => x.id);   // v7.7: thứ tự kéo thả (riêng từng máy)
  const projDrag = useRowDrag((from, to, after) => {
    const moved = moveInList(projList.map((x) => x.id), from, to, after);
    setProjOrder(moved);
  });
  /* v13.66 (R11) — dự án ĐÃ CÓ GIỜ (đếm trên server, mọi tháng) thì không xoá được nữa, chỉ ĐÓNG.
     Xoá thì giờ không mất nhưng thành "(dự án đã xoá)" trong mọi báo cáo, mất tên, mất giờ dự kiến để đối chiếu,
     và lưới kế hoạch của dự án thành dòng mồ côi. Đóng thì giữ được hết, mở lại được. Chưa có giờ thì xoá như cũ.
     Đếm lỗi thì không mở hộp nào. */
  const [pendingDel, setPendingDel] = useState(null); // { p, h } — dự án chờ xác nhận, h = giờ trên server
  const [checking, setChecking] = useState(null);
  const del = async (id) => {
    const p = cfg.projects.find((x) => x.id === id); if (!p) return;
    setChecking(id);
    let h;
    try { h = await serverHours({ project: id }); }
    catch (e) { flash(`Chưa kiểm tra được giờ đã chấm — ${e.message}. Thử lại sau.`, "err"); return; }
    finally { setChecking(null); }
    /* v13.81 — chưa có giờ nhưng còn số người trong lưới kế hoạch → không xoá (xoá là để lại kế hoạch mồ côi) */
    if (!(h > 0)) {
      let refs;
      try { refs = await planRefs("project", id); }
      catch (e) { flash(isMissingFn(e) ? `Chưa xoá được dự án — ${REFS_SQL_HINT}` : `Chưa kiểm tra được kế hoạch — ${errMsg(e)}`, "err"); return; }
      if (refs.plan > 0) {
        flash(`Không xoá được ${p.name}: còn ${String(+Number(refs.weeks).toFixed(2)).replace(".", ",")} tuần-người trong kế hoạch (năm ${(refs.years || []).join(", ")}). Gỡ ở Kế hoạch › Nhập liệu trước, hoặc Đóng dự án thay vì xoá.`, "err");
        return;
      }
    }
    setPendingDel({ p, h });
  };
  const confirmDel = async () => {
    const d = pendingDel; setPendingDel(null);
    if (!d) return;
    if (d.h > 0) {
      if (d.p.active) await saveCfg({ ...cfg, projects: cfg.projects.map((x) => (x.id === d.p.id ? { ...x, active: false } : x)) });
      flash(`Đã đóng dự án ${d.p.name}. Giờ đã chấm giữ nguyên, mở lại được bất cứ lúc nào.`);
      return;
    }
    /* v13.81 — dọn phần kế hoạch còn sót (dòng 0, bản chốt, lịch sử) rồi mới xoá khỏi thiết lập, kèm mã dự án ở
       nhân sự được giao, hỗ trợ dự án, danh sách ẩn ở Kế hoạch — để không còn "(dự án đã xoá)" ở đâu nữa. */
    try { await purgeProjectPlan(d.p.id); }
    catch (e) { flash(isMissingFn(e) ? `Chưa xoá được dự án — ${REFS_SQL_HINT}` : `Chưa xoá được dự án — ${errMsg(e)}`, "err"); return; }
    const pid = d.p.id;
    const ok = await saveCfg({
      ...cfg,
      projects: cfg.projects.filter((x) => x.id !== pid),
      employees: cfg.employees.map((e) => (Array.isArray(e.projects) && e.projects.includes(pid) ? { ...e, projects: e.projects.filter((x) => x !== pid) } : e)),
      ...(Array.isArray(cfg.support) ? { support: cfg.support.filter((x) => x.pid !== pid) } : {}),
      ...(Array.isArray(cfg.planning?.hidden) ? { planning: { ...cfg.planning, hidden: cfg.planning.hidden.filter((x) => x !== pid) } } : {}),
    });
    if (ok !== false) flash("Đã xoá dự án.");
  };

  /* ---------- v13.96: danh sách một dòng mỗi dự án + khung chi tiết ---------- */
  const openPh = (p) => PHASES.filter((ph) => projPhaseIsOpen(p, ph.id));
  const isOver = (p, ph) => projBudgets(p)[ph.id] > 0 && usedOf(p, ph.id) > projBudgets(p)[ph.id];
  const leftOf = (p, ph) => { const d = deadlineOf(p, ph.id); return d ? daysTo(d) : null; };
  const FILTERS = {
    over: ["Vượt giờ dự kiến", (p) => openPh(p).some((ph) => isOver(p, ph))],
    late: ["Sắp hoặc quá hạn", (p) => openPh(p).some((ph) => { const l = leftOf(p, ph); return l !== null && l <= 7; })],
    nopm: ["Chưa có quản lý", (p) => !p.pm],
  };
  const pmName = (p) => (p.pm ? pmOf(cfg, p)?.name || "(không có trong danh sách)" : "");
  const kw = norm(q.trim());
  const shown = projList.filter((p) => (!flt || FILTERS[flt][1](p)) && (!kw || norm(`${p.code || ""} ${p.name} ${p.client || ""} ${pmName(p)}`).includes(kw)));
  const live = shown.filter((p) => p.active), closed = shown.filter((p) => !p.active);
  const closedOn = showClosed || !!kw;
  const canDrag = !kw && !flt && projList.length > 1;   // đang tìm / lọc thì không kéo thả
  // giờ: vàng từ 80%, đỏ khi vượt (cùng quy tắc với Tiến độ dự án ở Dashboard)
  const lvl = (u, b) => (!(b > 0) ? "" : u > b ? "over" : u >= b * 0.8 ? "near" : "");
  const Hours = ({ p, ph }) => {
    const b = projBudgets(p)[ph.id] || 0, u = usedOf(p, ph.id), k = lvl(u, b);
    if (!b && !u) return <span className="text-slate-600">—</span>;
    return <span className={`whitespace-nowrap tabular-nums ${k === "over" ? "text-rose-400" : k === "near" ? "text-amber-300" : "text-slate-200"}`}>{fmtH(u)}<span className="text-slate-500"> / {b > 0 ? `${fmtH(b)} h` : "—"}</span></span>;
  };
  // một màu xanh cho mọi giai đoạn: màu cam của P1 dễ nhầm với vàng "sắp hết giờ"
  const Bar = ({ p, ph }) => {
    const b = projBudgets(p)[ph.id] || 0, u = usedOf(p, ph.id), k = lvl(u, b);
    return <span className="block h-1 overflow-hidden rounded bg-slate-800"><span className="block h-full rounded" style={{ width: `${b > 0 ? Math.min(100, (u / b) * 100) : 0}%`, background: tone(k === "over" ? "#fb7185" : k === "near" ? "#fbbf24" : "#2dd4bf") }} /></span>;
  };
  const Due = ({ p, ph }) => {
    const d = deadlineOf(p, ph.id), l = leftOf(p, ph), on = projPhaseIsOpen(p, ph.id);
    if (!d) return null;
    return <span className={`whitespace-nowrap ${!on ? "text-slate-400" : l < 0 ? "text-rose-400" : l <= 7 ? "text-amber-300" : "text-slate-300"}`}>{ddmm(d)}{on && <span className="text-xs"> {l < 0 ? `quá ${-l} ngày` : `còn ${l} ngày`}</span>}</span>;
  };
  /* mở khung chi tiết thì màn dưới 1536px chỉ còn Dự án · Nhân sự · Giai đoạn, đủ chỗ cho tên dự án */
  const narrow = cfg.projects.some((p) => p.id === selId);
  const COLS = narrow
    ? "lg:grid lg:grid-cols-[minmax(0,1.6fr)_120px_minmax(200px,1fr)_16px] 2xl:grid-cols-[minmax(0,1.6fr)_120px_minmax(200px,1fr)_minmax(100px,130px)_150px_16px] lg:items-center lg:gap-4"
    : "lg:grid lg:grid-cols-[minmax(0,1.6fr)_140px_minmax(210px,1fr)_minmax(100px,150px)_150px_16px] lg:items-center lg:gap-4";
  const wideOnly = narrow ? "lg:hidden 2xl:block" : "lg:block";
  /* nhân sự đang trong dự án: tổng và chia theo bộ phận (vai trò cha), theo thứ tự vai trò đã khai báo */
  const pmap = roleParentMap(cfg);
  const teamOf = (p) => cfg.employees.filter((e) => !isResigned(e) && inProj(e, p.id));
  const byRole = (team) => {
    const m = new Map();
    for (const e of team) { const k = parentRole(pmap, e.role) || "Khác"; m.set(k, (m.get(k) || 0) + 1); }
    const ord = (k) => { const i = (cfg.roles || []).findIndex((x) => x.id === k); return i < 0 ? 999 : i; };
    return [...m].sort((a, b) => ord(a[0]) - ord(b[0])).map(([k, n]) => `${k} ${n}`).join(" · ");
  };
  const openSide = (id) => { setSelId((c) => (c === id ? null : id)); setAdding(false); setMq(""); };
  const row = (p) => {
    const ops = openPh(p), dues = ops.filter((ph) => deadlineOf(p, ph.id)), on = selId === p.id, team = teamOf(p);
    return (
      <div key={p.id} data-drag-row="" {...projDrag.rowProps(p.id)} className={`flex items-stretch border-t border-slate-800 ${on ? "bg-slate-800" : "hover:bg-slate-800/40"} ${projDrag.mark(p.id, "div")}`}>
        <span className="hidden w-7 shrink-0 items-center justify-end lg:flex">{projDrag.grip(p.id, !canDrag)}</span>
        <button type="button" onClick={() => openSide(p.id)} aria-expanded={on} className={`block min-w-0 flex-1 px-3.5 py-2.5 text-left text-sm lg:pl-1.5 ${COLS}`}>
          <span className="block min-w-0">
            {/* mã và tên cùng hàng; mã có bề rộng cố định để tên các dự án thẳng cột */}
            <span className={`flex items-baseline gap-3 text-base ${p.active ? "text-slate-100" : "text-slate-400"}`}>
              <span className="w-[88px] shrink-0 whitespace-nowrap font-semibold tabular-nums">{p.code || "—"}</span>
              <span className="min-w-0 break-words">{p.name}</span>
            </span>
            {p.client && <span className="block pl-[100px] text-xs text-slate-500">{p.client}</span>}
          </span>
          <span className="mt-1.5 block text-[13px] lg:mt-0" data-team={team.length}>
            {team.length ? <><span className="text-slate-200">{team.length} người</span><span className="ml-2 text-xs text-slate-500 lg:ml-0 lg:block">{byRole(team)}</span></> : <span className="text-amber-400">Chưa có nhân sự</span>}
          </span>
          <span className="mt-2 block space-y-2 lg:mt-0">
            {ops.map((ph) => (
              <span key={ph.id} className="block">
                <span className="mb-1 flex items-center justify-between gap-3 text-[13px]"><PhaseTag ph={ph} /><Hours p={p} ph={ph} /></span>
                <Bar p={p} ph={ph} />
              </span>
            ))}
            {!ops.length && <span className={`text-[13px] ${p.active ? "text-amber-400" : "text-slate-500"}`}>Chưa mở giai đoạn nào</span>}
          </span>
          <span className={`mt-1.5 text-[13px] lg:mt-0 ${wideOnly} ${p.pm ? "block text-slate-300" : "hidden text-slate-600"}`}>{p.pm ? <><span className="text-slate-500 lg:hidden">Quản lý: </span>{pmName(p)}</> : "—"}</span>
          <span className={`space-y-1 text-[13px] ${wideOnly} ${dues.length ? "block" : "hidden"}`}>
            {dues.map((ph) => <span key={ph.id} className="block"><span className={`text-slate-500 ${ops.length > 1 ? "" : "lg:hidden"}`}><span className="lg:hidden">Hạn </span>{ph.id}: </span><Due p={p} ph={ph} /></span>)}
            {!dues.length && <span className="text-slate-600">—</span>}
          </span>
          <span className="hidden text-slate-600 lg:block"><ChevronRight size={16} /></span>
        </button>
      </div>
    );
  };

  /* công tắc: chế độ chỉ xem (BOD, trưởng phòng) chỉ hiển thị, không bấm được */
  const sw = (on, onClick, label) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} onClick={onClick} className="ro-static flex h-9 w-12 shrink-0 items-center justify-center">
      <span className={`flex h-[22px] w-10 items-center rounded-full p-0.5 ${on ? "justify-end bg-teal-600" : "justify-start bg-slate-700"}`}><span className="h-[18px] w-[18px] rounded-full bg-white" /></span>
    </button>
  );
  const sideBtn = "flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100";
  const wideBtn = "flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-slate-300 hover:bg-slate-800";
  const linkBtn = "inline-flex h-9 items-center gap-1 rounded-md px-2 text-[13px] hover:bg-slate-800";
  const sel = cfg.projects.find((p) => p.id === selId) || null;
  const sidePanel = sel && (() => {
    const p = sel, today8 = fmt(new Date());
    const team = teamOf(p);
    const sups = supportList(cfg).filter((x) => x.pid === p.id && x.until >= today8);
    const mk = norm(mq.trim());
    const cand = adding ? cfg.employees.filter((e) => !isResigned(e) && (!mk || norm(`${e.name} ${e.code || ""} ${roleTitle(e.role)}`).includes(mk))) : [];
    const dueRows = PHASES.filter((ph) => projPhaseIsOpen(p, ph.id) || deadlineOf(p, ph.id));
    return (
      <aside aria-label="Chi tiết dự án" className="fixed inset-0 z-50 overflow-y-auto border-slate-800 bg-slate-900 lg:left-auto lg:w-[400px] lg:border-l xl:sticky xl:inset-auto xl:top-5 xl:z-10 xl:max-h-[calc(100vh-40px)] xl:w-[380px] xl:shrink-0 xl:rounded-xl xl:border">
        <div className="flex items-start justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0">
            <h4 className="break-words text-base font-semibold text-slate-50">{p.code && <span className="mr-2 tabular-nums">{p.code}</span>}{p.name}</h4>
            {p.client && <div className="text-xs text-slate-400">{p.client}</div>}
          </div>
          <div className="flex shrink-0">
            <button type="button" onClick={() => openForm(p)} title="Sửa thông tin và giờ dự kiến" aria-label="Sửa thông tin và giờ dự kiến" className={sideBtn}><Pencil size={15} /></button>
            {/* X bọc trong span: chế độ chỉ xem ẩn mọi nút có icon X nằm trực tiếp */}
            <button type="button" onClick={() => setSelId(null)} title="Đóng khung" aria-label="Đóng khung" className={sideBtn}><span><X size={17} /></span></button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-2 text-[13px]">
          <span className={p.active ? "text-slate-200" : "text-slate-400"}>{p.active ? "Đang chấm công" : "Đã đóng, nhân sự không chấm được"}</span>
          {sw(!!p.active, () => toggle(p.id), p.active ? "Đóng dự án" : "Mở lại dự án")}
        </div>
        <div className="border-b border-slate-800 px-4 py-3">
          <div className="mb-1 flex justify-between text-xs text-slate-500"><span>Giai đoạn</span><span>Cho chấm</span></div>
          {PHASES.map((ph) => { const on = projPhaseIsOpen(p, ph.id);
            return (
              <div key={ph.id} className="flex items-center gap-3 py-1.5" data-phase={ph.id}>
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-center justify-between gap-2 text-[13px]"><PhaseTag ph={ph} off={!on} /><Hours p={p} ph={ph} /></div>
                  {projBudgets(p)[ph.id] > 0 && <Bar p={p} ph={ph} />}
                </div>
                {sw(on, () => togglePhase(p, ph.id), `${on ? "Đóng" : "Mở"} chấm công ${ph.id} ${ph.name}`)}
              </div>
            ); })}
          <div className="mt-1 flex justify-between border-t border-slate-800 pt-2 text-[13px] text-slate-400"><span>Tổng</span><span className="tabular-nums" data-total="">{fmtH(usedTotal(p))} / {budgetTotal(p) > 0 ? `${fmtH(budgetTotal(p))} h` : "—"}</span></div>
        </div>
        <div className="border-b border-slate-800 px-4 py-3">
          <div className="flex min-h-[36px] items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-slate-200">Quản lý và hạn</span>
            <button type="button" onClick={() => setSchedFor(p.id)} className={`${linkBtn} text-teal-300`}>{readOnly ? "Xem" : hasSchedule(p) ? "Sửa" : "Đặt"}</button>
          </div>
          <div className="space-y-1.5 text-[13px]">
            <div className="flex"><span className="w-[110px] shrink-0 text-slate-500">Quản lý</span><span className={p.pm ? "text-slate-200" : "text-slate-500"}>{pmName(p) || "Chưa có"}</span></div>
            {dueRows.map((ph) => <div key={ph.id} className="flex"><span className="w-[110px] shrink-0 text-slate-500">Hạn {ph.id}</span>{deadlineOf(p, ph.id) ? <Due p={p} ph={ph} /> : <span className="text-slate-500">Chưa đặt</span>}</div>)}
          </div>
        </div>
        <div className="border-b border-slate-800 px-4 py-3">
          <div className="flex min-h-[36px] items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-slate-200">Nhân sự <span className="font-normal text-slate-400">{team.length} người</span>{team.length > 0 && <span className="block text-xs font-normal text-slate-500">{byRole(team)}</span>}</span>
            {!readOnly && (
              <span className="flex">
                {onSupport && !supportRo && <button type="button" onClick={() => setSupFor(p.id)} className={`${linkBtn} text-violet-300`}>Mở hỗ trợ</button>}
                <button type="button" onClick={() => { setAdding(!adding); setMq(""); }} className={`${linkBtn} text-teal-300`}>{adding ? "Xong" : <span className="inline-flex items-center gap-1"><Plus size={14} /> Thêm</span>}</button>
              </span>
            )}
          </div>
          {adding && !readOnly ? (
            <>
              <input autoFocus={isWide} value={mq} onChange={(ev) => setMq(ev.target.value)} placeholder="Tìm nhân sự" className={`ro-ok mb-1 ${inputCls}`} />
              {cand.map((e) => { const on = inProj(e, p.id);
                return (
                  <button key={e.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggleMember(e.id, p.id)} className="flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-1 text-left hover:bg-slate-800">
                    <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border ${on ? "border-teal-600 bg-teal-600 text-white" : "border-slate-600"}`}>{on && <Check size={12} />}</span>
                    <span className="min-w-0 flex-1 text-[13px] text-slate-200">{e.name}{roleTitle(e.role) && <span className="text-slate-500"> · {roleTitle(e.role)}</span>}</span>
                    {e.allProjects && <span className="shrink-0 text-xs text-slate-500">Tất cả dự án</span>}
                  </button>
                ); })}
              {!cand.length && <div className="py-3 text-[13px] text-slate-500">Không có nhân sự khớp.</div>}
            </>
          ) : (
            <>
              {team.map((e) => (
                <div key={e.id} className="flex min-h-[38px] items-center justify-between gap-2 text-[13px]">
                  <span className="min-w-0 text-slate-200">{e.name}{roleTitle(e.role) && <span className="text-slate-500"> · {roleTitle(e.role)}</span>}</span>
                  {e.allProjects ? <span className="shrink-0 text-xs text-slate-500" title="Có quyền Tất cả dự án (tab Nhân sự)">Tất cả dự án</span>
                    : <button type="button" onClick={() => toggleMember(e.id, p.id)} title="Gỡ khỏi dự án" aria-label={`Gỡ ${e.name}`} className={`${sideBtn} hover:text-rose-300`}><X size={14} /></button>}
                </div>
              ))}
              {!team.length && <div className="py-2 text-[13px] text-amber-400">Chưa giao nhân sự.</div>}
              {/* v8.7 — nhân sự đang hỗ trợ dự án này (có thời hạn) */}
              {sups.length > 0 && <div className="mt-2 border-t border-slate-800 pt-2 text-xs text-violet-300">Đang hỗ trợ</div>}
              {sups.map((x) => (
                <div key={x.id} className="flex min-h-[34px] items-center justify-between gap-2 text-[13px]">
                  <span className="min-w-0 text-slate-200">{cfg.employees.find((y) => y.id === x.empId)?.name || "?"}<span className="text-slate-500"> · {x.from > today8 ? `từ ${dLabel(x.from)}` : `tới ${dLabel(x.until)}`}{x.phase ? ` · ${x.phase}` : ""}</span></span>
                  <span className="shrink-0 tabular-nums text-slate-400">{fmtH(supHours(x))} h</span>
                </div>
              ))}
            </>
          )}
        </div>
        <div className="p-2">
          <button type="button" onClick={() => setQuotaFor(p.id)} className={wideBtn}><Percent size={15} className="shrink-0" /><span>Định mức % theo vai trò{hasQuota(p) && <span className="block text-xs text-slate-500">{quotaText(p)}</span>}</span></button>
          <button type="button" onClick={() => del(p.id)} disabled={checking === p.id} className={`${wideBtn} hover:text-rose-300 disabled:opacity-50`}><Trash2 size={15} /> {checking === p.id ? "Đang kiểm tra…" : "Xoá dự án"}</button>
        </div>
      </aside>
    );
  })();

  // Esc: đóng hộp thêm / sửa trước, rồi tới khung chi tiết; hộp khác đang mở thì để hộp đó tự xử lý
  const otherBox = !!(quotaFor || schedFor || supFor || pendingDel);
  useEffect(() => {
    if ((!form && !selId) || otherBox) return;
    const h = (e) => { if (e.key !== "Escape") return; if (form) { if (!saving) setForm(null); } else setSelId(null); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [!!form, selId, otherBox, saving]); // eslint-disable-line react-hooks/exhaustive-deps

  const formDlg = form && (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 pt-[10vh]" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) setForm(null); }}>
      <div role="dialog" aria-modal="true" aria-label={form.id ? "Sửa dự án" : "Thêm dự án"} className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 shadow-2xl" onKeyDown={(e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") saveForm(); }}>
        <div className="border-b border-slate-800 px-4 py-3 text-sm font-semibold text-slate-50">{form.id ? "Sửa dự án" : "Thêm dự án"}</div>
        <div className="space-y-2.5 p-4">
          <div className="grid gap-2.5 sm:grid-cols-[130px_minmax(0,1fr)]">
            <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} aria-label="Mã DA" placeholder="Mã DA" className={inputCls} />
            <input autoFocus={isWide} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Tên dự án" placeholder="Tên dự án" className={inputCls} />
          </div>
          <input value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} aria-label="Khách hàng" placeholder="Khách hàng" className={inputCls} />
          <div className="pt-1 text-xs text-slate-500">Giờ dự kiến · tổng {fmtH(budgetTotal({ budgets: cleanBudgets(form.budgets) }))} h</div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {PHASES.map((ph) => (
              <label key={ph.id} className="min-w-0 text-xs text-slate-400"><span className="mb-1 block truncate">{ph.id} {ph.name}</span>
                <input type="number" min="0" step="8" inputMode="decimal" value={form.budgets[ph.id] ?? ""} onChange={(e) => setForm({ ...form, budgets: { ...form.budgets, [ph.id]: e.target.value } })} placeholder="0"
                  className={`text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none ${inputCls}`} />
              </label>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button type="button" onClick={() => setForm(null)} disabled={saving} className={btnGhost}>Huỷ</button>
          <button type="button" onClick={saveForm} disabled={saving} className={`${btnPrimary} disabled:opacity-50`}>{saving && <Loader2 size={14} className="animate-spin" />} {form.id ? "Lưu" : "Thêm dự án"}</button>
        </div>
      </div>
    </div>
  );

  const nLive = (k) => cfg.projects.filter((p) => p.active && FILTERS[k][1](p)).length;
  return (
    <div className="flex items-start gap-3 md:gap-4">
      <div className="min-w-0 flex-1 overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap gap-2 p-3">
          <div className="min-w-[190px] flex-1"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên, mã, khách hàng, quản lý" className={`ro-ok ${inputCls}`} /></div>
          <div className="min-w-[140px] flex-1 md:w-[210px] md:flex-none"><select value={flt} onChange={(e) => setFlt(e.target.value)} aria-label="Lọc dự án" className={`ro-ok ${selectCls}`}>
            <option value="">Mọi dự án</option>
            {Object.entries(FILTERS).map(([k, [l]]) => <option key={k} value={k}>{l} ({nLive(k)})</option>)}
          </select></div>
          <button type="button" onClick={() => openForm(null)} className={`whitespace-nowrap ${btnPrimary}`}><Plus size={14} /> Thêm dự án</button>
        </div>
        <div className="flex">
          <span className="hidden w-7 shrink-0 lg:block" />
          <div className={`hidden min-w-0 flex-1 px-3.5 pb-2 text-xs text-slate-500 lg:pl-1.5 ${COLS}`}><span>Dự án</span><span>Nhân sự</span><span>Giai đoạn đang mở · đã dùng / dự kiến</span><span className={wideOnly}>Quản lý</span><span className={wideOnly}>Hạn</span></div>
        </div>
        {!cfg.projects.length ? <div className="border-t border-slate-800 px-4 py-7 text-center text-sm text-slate-500">Chưa có dự án. Thêm dự án để nhân sự bắt đầu chấm công.</div>
          : !shown.length && <div className="border-t border-slate-800 px-4 py-7 text-center text-sm text-slate-500">Không có dự án khớp.</div>}
        {live.length > 0 && <div className="flex items-baseline gap-2 border-t border-slate-800 bg-slate-950 px-3.5 py-2 text-[13px] font-medium text-slate-300">Đang chấm công<span className="font-normal text-slate-500">{live.length}</span></div>}
        {live.map(row)}
        {closed.length > 0 && (
          <button type="button" onClick={() => setShowClosed(!showClosed)} aria-expanded={closedOn} className={`flex min-h-[44px] w-full items-center gap-2 border-t border-slate-800 bg-slate-950 px-3.5 text-[13px] font-medium text-slate-300 ${closedOn ? "" : "rounded-b-xl"}`}>
            Đã đóng<span className="font-normal text-slate-500">{closed.length}</span><ChevronDown size={14} className={`text-slate-500 ${closedOn ? "rotate-180" : ""}`} />
          </button>
        )}
        {closedOn && closed.map(row)}
      </div>
      {sidePanel}
      {formDlg}
      {quotaFor && (() => {
        const qp = cfg.projects.find((x) => x.id === quotaFor);
        return qp ? <QuotaDialog cfg={cfg} project={qp} flash={flash} onClose={() => setQuotaFor(null)}
          onSave={async (quota) => {
            const ok = await saveCfg({ ...cfg, projects: cfg.projects.map((x) => (x.id === quotaFor ? (Object.keys(quota).length ? { ...x, quota } : (({ quota: _q, ...rest }) => rest)(x)) : x)) });
            if (ok !== false) { flash(Object.keys(quota).length ? `Đã lưu định mức ${qp.name}.` : `Đã bỏ định mức ${qp.name}.`); setQuotaFor(null); }
          }} /> : null;
      })()}
      {schedFor && (() => {
        const sp = cfg.projects.find((x) => x.id === schedFor);
        return sp ? <ProjectScheduleDialog cfg={cfg} project={sp} used={used.get(sp.id) || {}} readOnly={readOnly} onClose={() => setSchedFor(null)}
          onSave={async ({ pm, deadlines }, changes, reason) => {
            const next = cfg.projects.map((x) => {
              if (x.id !== schedFor) return x;
              const { pm: _p, deadlines: _d, ...rest } = x;
              return { ...rest, ...(pm ? { pm } : {}), ...(Object.keys(deadlines).length ? { deadlines } : {}) };
            });
            const ok = await saveCfg({ ...cfg, projects: next });
            if (ok === false) return;
            if (changes.length) {
              const r = await logDeadlines(sp.id, changes, reason);
              if (!r.ok) { flash(r.missing ? `Đã lưu hạn. ${DEADLINE_SQL_HINT}` : `Đã lưu hạn nhưng chưa ghi được lịch sử: ${r.error}`, "err"); setSchedFor(null); return; }
            }
            flash(`Đã lưu quản lý dự án & hạn · ${sp.name}.`); setSchedFor(null);
          }} /> : null;
      })()}
      {supFor && onSupport && createPortal(<SupportDialog cfg={cfg} emps={cfg.employees.filter((e) => !isResigned(e) && !e.allProjects).sort((a, b) => a.name.localeCompare(b.name, "vi"))} presetPid={supFor} onSave={onSupport} onClose={() => setSupFor(null)} />, document.body)}
      <ConfirmDialog
        open={!!pendingDel}
        title={pendingDel?.h > 0 ? `Dự án ${pendingDel?.p.name || ""} đã có giờ công` : `Xoá dự án ${pendingDel?.p.name || ""}?`}
        desc={pendingDel?.h > 0
          ? `Đã có ${fmtH(pendingDel.h)} h chấm vào dự án này (mọi tháng), nên không xoá được — xoá thì mọi báo cáo chỉ còn ghi "(dự án đã xoá)", mất tên và giờ dự kiến để đối chiếu. ${pendingDel.p.active ? "Đóng dự án: nhân sự không chấm được nữa, giờ đã chấm giữ nguyên, mở lại được bất cứ lúc nào." : "Dự án đang ở trạng thái Đã đóng — giữ nguyên như vậy là đủ."}`
          : "Chưa có giờ nào chấm vào dự án này (đã kiểm tra mọi tháng trên server). Xoá hẳn khỏi danh sách."}
        confirmLabel={pendingDel?.h > 0 ? (pendingDel.p.active ? "Đóng dự án" : "Đã hiểu") : "Xoá dự án"}
        onConfirm={confirmDel}
        onCancel={() => setPendingDel(null)}
      />
    </div>
  );
}

