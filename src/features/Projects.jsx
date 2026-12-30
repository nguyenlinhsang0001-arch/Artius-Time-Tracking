/* ARTIUS TIME v11 — tách từ App.jsx, nội dung giữ nguyên. */
import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  Plus, Trash2, ChevronRight, Pencil, Check, X, Loader2, Percent,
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
/* Tên giai đoạn: chỉ tô màu mã P1–P4, tên để màu chữ thường. Màu cố ý tránh xanh ngọc / vàng / đỏ của thanh giờ. [tối, sáng] */
const PH_INK = [["#cbd5e1", "#475569"], ["#7dd3fc", "#0369a1"], ["#a5b4fc", "#4338ca"], ["#d8b4fe", "#7e22ce"]];
function PhaseTag({ ph, off = false }) {
  const ink = PH_INK[Math.max(0, PHASES.findIndex((x) => x.id === ph.id)) % PH_INK.length][isLight() ? 1 : 0];
  return <span data-tag={ph.id} className={`whitespace-nowrap text-sm font-medium ${off ? "text-slate-500" : "text-slate-200"}`}><span style={{ color: ink }}>{ph.id}</span> {ph.name}</span>;
}
export function Projects({ cfg, saveCfg, flash, onSupport = null, supportRo = false, readOnly = false }) {
  const [supFor, setSupFor] = useState(null);   // v8.7: dự án đang mở hộp "+ Hỗ trợ"
  const [form, setForm] = useState(null);       // v13.96: hộp thêm / sửa dự án { id (null = thêm), code, name, client, budgets }
  const [saving, setSaving] = useState(false);
  const [quotaFor, setQuotaFor] = useState(null);   // v13.83: dự án đang mở khung định mức
  const [schedFor, setSchedFor] = useState(null);   // v13.84: dự án đang mở khung Quản lý dự án & hạn giai đoạn
  /* v13.96 — tìm, lọc, dự án đang mở khung chi tiết, đang chọn thêm nhân sự */
  const [q, setQ] = useState("");
  const [flt, setFlt] = useState("");
  const [selId, setSelId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [mq, setMq] = useState("");
  const [view, setView] = useState("live");   // đang xem nhóm: live = Đang chấm công | closed = Đã đóng
  const [peek, setPeek] = useState(null);   // rê chuột vào số nhân sự: { pid, x, top, bottom }
  useEffect(() => {
    if (!peek) return;
    const off = () => setPeek(null);
    window.addEventListener("scroll", off, true);
    return () => window.removeEventListener("scroll", off, true);
  }, [!!peek]); // eslint-disable-line react-hooks/exhaustive-deps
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
    if (!form.id) { setSelId(id); setAdding(false); setView("live"); }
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
  const list = view === "closed" ? closed : live, other = view === "closed" ? live : closed;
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
  /* mở khung chi tiết thì màn dưới 1536px ẩn cột Hạn và phần chia bộ phận, đủ chỗ cho tên dự án */
  const narrow = cfg.projects.some((p) => p.id === selId);
  /* --st: bề rộng cột Nhân sự khi hiện đủ các bộ phận; chỗ hẹp chỉ hiện cột Tổng */
  const COLS = narrow
    ? "lg:grid lg:grid-cols-[minmax(0,1.4fr)_64px_minmax(190px,1fr)_16px] 2xl:grid-cols-[minmax(0,1.4fr)_var(--st)_minmax(200px,1fr)_140px_16px] lg:items-center lg:gap-5"
    : "lg:grid lg:grid-cols-[minmax(0,1.4fr)_64px_minmax(210px,1fr)_140px_16px] xl:grid-cols-[minmax(0,1.4fr)_var(--st)_minmax(210px,1fr)_140px_16px] lg:items-center lg:gap-5";
  const partCls = narrow ? "lg:hidden 2xl:grid" : "lg:hidden xl:grid";
  const wideOnly = narrow ? "lg:hidden 2xl:block" : "lg:block";
  /* nhân sự đang trong dự án: tổng và chia theo bộ phận (vai trò cha), theo thứ tự vai trò đã khai báo */
  const pmap = roleParentMap(cfg);
  const teamOf = (p) => cfg.employees.filter((e) => !isResigned(e) && inProj(e, p.id));
  /* không đếm trưởng phòng và người có quyền Tất cả dự án: họ có mặt ở mọi dự án, đếm vào thì dự án chưa giao cho ai vẫn hiện 1 người */
  const isCounted = (e) => !e.allProjects && !norm(roleTitle(e.role) || "").includes("truong phong");
  const partOf = (e) => parentRole(pmap, e.role) || "Khác";
  const roleIx = (k) => { const i = (cfg.roles || []).findIndex((x) => x.id === k); return i < 0 ? 999 : i; };
  // các cột bộ phận: những bộ phận đang có người trong ít nhất một dự án
  const parts = [...new Set(cfg.projects.flatMap((p) => teamOf(p).filter(isCounted).map(partOf)))].sort((a, b) => roleIx(a) - roleIx(b));
  const partsGrid = { gridTemplateColumns: `repeat(${Math.max(1, parts.length)}, minmax(0, 1fr))` };
  const stVar = { "--st": `${60 + Math.max(1, parts.length) * 38}px` };
  const StaffHead = ({ cls = "" }) => (
    <span className={`flex items-center gap-3 ${cls}`}><span className="w-12 shrink-0 text-right"><span className={narrow ? "lg:hidden 2xl:inline" : "lg:hidden xl:inline"}>Tổng</span><span className={`hidden whitespace-nowrap ${narrow ? "lg:inline 2xl:hidden" : "lg:inline xl:hidden"}`}>Nhân sự</span></span>
      <span className={`grid flex-1 ${partCls}`} style={partsGrid}>{parts.map((k) => <span key={k} className="truncate text-center" title={roleTitle(k) || k}>{k}</span>)}</span></span>
  );
  const Staff = ({ p }) => {
    const team = teamOf(p).filter(isCounted), n = (k) => team.filter((e) => partOf(e) === k).length;
    return (
      <span className="flex items-center gap-3 tabular-nums" data-team={team.length}><span className={`w-12 shrink-0 text-right text-base ${team.length ? "text-slate-100" : "text-amber-400"}`}>{team.length}</span>
        <span className={`grid flex-1 ${partCls}`} style={partsGrid}>{parts.map((k) => <span key={k} data-part={k} className={`text-center text-sm ${n(k) ? "text-slate-300" : "text-slate-600"}`}>{n(k) || "·"}</span>)}</span></span>
    );
  };
  /* hộp tên nhân sự khi rê chuột vào cột Nhân sự: chia theo bộ phận, đúng những người được đếm. Đặt ngoài bảng (portal) để không bị cắt. */
  const peekBox = peek && (() => {
    const p = cfg.projects.find((x) => x.id === peek.pid); if (!p) return null;
    const team = teamOf(p).filter(isCounted), ks = parts.filter((k) => team.some((e) => partOf(e) === k));
    const h = 20 + (team.length ? team.length * 22 + ks.length * 26 : 22), below = peek.bottom + h + 8 < window.innerHeight;
    return createPortal(
      <div data-peekbox="" className="pointer-events-none fixed z-40 w-60 rounded-lg border border-slate-600 bg-slate-800 px-3.5 py-2.5 shadow-2xl"
        style={{ left: Math.max(8, Math.min(window.innerWidth - 248, peek.x)), top: below ? peek.bottom - 4 : Math.max(8, peek.top - h) }}>
        {!team.length && <div className="text-sm text-amber-400">Chưa giao nhân sự</div>}
        {ks.map((k, i) => (
          <div key={k} className={i ? "mt-2" : ""}>
            <div className="text-xs leading-[18px] text-slate-400">{roleTitle(k) || k}</div>
            {team.filter((e) => partOf(e) === k).map((e) => <div key={e.id} className="text-sm leading-[22px] text-slate-100">{e.name}</div>)}
          </div>
        ))}
      </div>, document.body);
  })();
  const openSide = (id) => { setPeek(null); setSelId((c) => (c === id ? null : id)); setAdding(false); setMq(""); };
  const row = (p) => {
    const ops = openPh(p), dues = ops.filter((ph) => deadlineOf(p, ph.id)), on = selId === p.id;
    return (
      <div key={p.id} data-drag-row="" {...projDrag.rowProps(p.id)} className={`flex items-stretch border-t border-slate-800 ${on ? "bg-slate-800" : "hover:bg-slate-800/40"} ${projDrag.mark(p.id, "div")}`}>
        <span className="hidden w-7 shrink-0 items-center justify-end lg:flex">{projDrag.grip(p.id, !canDrag)}</span>
        <button type="button" onClick={() => openSide(p.id)} aria-expanded={on} className={`block min-w-0 flex-1 px-3.5 py-3 text-left text-sm lg:pl-1.5 ${COLS}`}>
          <span className="block min-w-0">
            {/* mã và tên cùng hàng; mã có bề rộng cố định để tên các dự án thẳng cột */}
            <span className={`flex items-baseline gap-3 text-base ${p.active ? "text-slate-100" : "text-slate-400"}`}>
              <span className="w-[88px] shrink-0 whitespace-nowrap tabular-nums">{p.code || "—"}</span>
              <span className="min-w-0 break-words">{p.name}</span>
            </span>
          </span>
          <span className="mt-2 block lg:-my-3 lg:py-3" data-peek="" onPointerEnter={(ev) => { if (ev.pointerType !== "mouse") return; const b = ev.currentTarget.getBoundingClientRect(); setPeek({ pid: p.id, x: b.left, top: b.top, bottom: b.bottom }); }} onPointerLeave={() => setPeek(null)}>
            <StaffHead cls="mb-0.5 text-xs text-slate-500 lg:hidden" /><Staff p={p} /></span>
          <span className="mt-2 block space-y-2 lg:mt-0">
            {ops.map((ph) => (
              <span key={ph.id} className="block">
                <span className="mb-1 flex items-center justify-between gap-3 text-[13px]"><PhaseTag ph={ph} /><Hours p={p} ph={ph} /></span>
                <Bar p={p} ph={ph} />
              </span>
            ))}
            {!ops.length && <span className={`text-[13px] ${p.active ? "text-amber-400" : "text-slate-500"}`}>Chưa mở giai đoạn nào</span>}
          </span>
          <span className={`mt-1.5 space-y-1 text-[13px] lg:mt-0 ${wideOnly} ${dues.length ? "block" : "hidden"}`}>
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
    const team = teamOf(p).sort((a, b) => Number(isCounted(b)) - Number(isCounted(a)));   // người không đếm xuống cuối
    const nTeam = team.filter(isCounted).length;
    const sups = supportList(cfg).filter((x) => x.pid === p.id && x.until >= today8);
    const mk = norm(mq.trim());
    const cand = adding ? cfg.employees.filter((e) => !isResigned(e) && (!mk || norm(`${e.name} ${e.code || ""} ${roleTitle(e.role)}`).includes(mk))) : [];
    const dueRows = PHASES.filter((ph) => projPhaseIsOpen(p, ph.id) || deadlineOf(p, ph.id));
    return (
      <aside aria-label="Chi tiết dự án" className="fixed inset-0 z-50 overflow-y-auto border-slate-800 bg-slate-900 lg:left-auto lg:w-[400px] lg:border-l xl:sticky xl:inset-auto xl:top-5 xl:z-10 xl:max-h-[calc(100vh-40px)] xl:w-[380px] xl:shrink-0 xl:rounded-xl xl:border">
        <div className="flex items-start justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0">
            <h4 className="break-words text-base font-semibold text-slate-50">{p.code && <span className="mr-2 tabular-nums">{p.code}</span>}{p.name}</h4>
            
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
            <span className="text-[13px] font-medium text-slate-200">Thông tin</span>
            <button type="button" onClick={() => setSchedFor(p.id)} className={`${linkBtn} text-teal-300`}>{readOnly ? "Xem" : hasSchedule(p) ? "Sửa quản lý, hạn" : "Đặt quản lý, hạn"}</button>
          </div>
          <div className="space-y-1.5 text-[13px]">
            <div className="flex"><span className="w-[110px] shrink-0 text-slate-500">Chủ đầu tư</span><span className={p.client ? "text-slate-200" : "text-slate-500"}>{p.client || "Chưa có"}</span></div>
            <div className="flex"><span className="w-[110px] shrink-0 text-slate-500">Quản lý</span><span className={p.pm ? "text-slate-200" : "text-slate-500"}>{pmName(p) || "Chưa có"}</span></div>
            {dueRows.map((ph) => <div key={ph.id} className="flex"><span className="w-[110px] shrink-0 text-slate-500">Hạn {ph.id}</span>{deadlineOf(p, ph.id) ? <Due p={p} ph={ph} /> : <span className="text-slate-500">Chưa đặt</span>}</div>)}
          </div>
        </div>
        <div className="border-b border-slate-800 px-4 py-3">
          <div className="flex min-h-[36px] items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-slate-200">Nhân sự <span className="font-normal text-slate-400">{nTeam} người</span></span>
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
                  {e.allProjects ? <span className="shrink-0 text-xs text-slate-500" title="Có quyền Tất cả dự án (tab Nhân sự), không tính vào số nhân sự">Tất cả dự án</span>
                    : <button type="button" onClick={() => toggleMember(e.id, p.id)} title="Gỡ khỏi dự án" aria-label={`Gỡ ${e.name}`} className={`${sideBtn} hover:text-rose-300`}><X size={14} /></button>}
                </div>
              ))}
              {!nTeam && <div className="py-2 text-[13px] text-amber-400">Chưa giao nhân sự.</div>}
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

  const nLive = (k) => cfg.projects.filter((p) => !!p.active === (view === "live") && FILTERS[k][1](p)).length;
  return (
    <div className="flex items-start gap-3 md:gap-4" style={stVar}>
      {/* overflow-clip chứ không overflow-hidden: hidden biến khung thành vùng cuộn riêng, tiêu đề cột sẽ không dính theo màn hình */}
      <div className="min-w-0 flex-1 overflow-clip rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap gap-2 p-3">
          <div className="min-w-[190px] flex-1"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên, mã, khách hàng, quản lý" className={`ro-ok ${inputCls}`} /></div>
          <div className="min-w-[140px] flex-1 md:w-[210px] md:flex-none"><select value={flt} onChange={(e) => setFlt(e.target.value)} aria-label="Lọc dự án" className={`ro-ok ${selectCls}`}>
            <option value="">Mọi dự án</option>
            {Object.entries(FILTERS).map(([k, [l]]) => <option key={k} value={k}>{l} ({nLive(k)})</option>)}
          </select></div>
          <button type="button" onClick={() => openForm(null)} className={`whitespace-nowrap ${btnPrimary}`}><Plus size={14} /> Thêm dự án</button>
        </div>
        {/* nhóm + tiêu đề cột: dính trên cùng khi cuộn */}
        <div data-stick="" className="sticky top-0 z-10 border-b border-slate-800 bg-slate-900">
          <div className="flex border-t border-slate-800 bg-slate-950 px-1.5">
            {[["live", "Đang chấm công", live.length], ["closed", "Đã đóng", closed.length]].map(([k, l, n]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}
                className={`min-h-[44px] border-b-2 px-3 text-sm font-medium ${view === k ? "border-teal-500 text-slate-100" : "border-transparent text-slate-400 hover:text-slate-200"}`}>
                {l}<span className="ml-1.5 text-[13px] font-normal text-slate-500">{n}</span>
              </button>
            ))}
          </div>
          <div className="hidden lg:flex">
            <span className="w-7 shrink-0" />
            <div className={`min-w-0 flex-1 py-2 pl-1.5 pr-3.5 text-xs text-slate-500 ${COLS}`}><span>Dự án</span><StaffHead /><span>Giai đoạn đang mở · đã dùng / dự kiến</span><span className={wideOnly}>Hạn</span></div>
          </div>
        </div>
        {!list.length && (
          <div className="px-4 py-7 text-center text-sm text-slate-500">
            {!cfg.projects.length ? "Chưa có dự án. Thêm dự án để nhân sự bắt đầu chấm công."
              : kw || flt ? "Không có dự án khớp." : view === "closed" ? "Chưa có dự án nào đã đóng." : "Không có dự án nào đang chấm công."}
            {(kw || flt) && other.length > 0 && <button type="button" onClick={() => setView(view === "closed" ? "live" : "closed")} className="ml-2 min-h-[36px] text-teal-300 hover:underline">Xem {other.length} dự án khớp ở {view === "closed" ? "Đang chấm công" : "Đã đóng"}</button>}
          </div>
        )}
        <div className="-mt-px">{list.map(row)}</div>
      </div>
      {sidePanel}
      {peekBox}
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

