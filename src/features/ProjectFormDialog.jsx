/* ARTIUS TIME v13.97 — MỘT hộp sửa hết thông tin dự án (cây bút trong khung chi tiết; cũng dùng để thêm dự án). Thay ProjectScheduleDialog (v13.84).
   · Mã, tên, chủ đầu tư (project.client), quản lý (project.pm), giờ dự kiến và hạn từng giai đoạn.
   · Đổi / bỏ một hạn đã có → hiện ô lý do; mỗi lần đặt / đổi / bỏ hạn được ghi vào LỊCH SỬ (artius_deadline_rev, chỉ Admin ghi).
   · readOnly (BOD, trưởng phòng): chỉ xem, có lịch sử đổi hạn. Luật tính hạn: core/schedule.js. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Loader2, Pencil, Trash2, X } from "lucide-react";
import { PHASES, budgetTotal, cleanBudgets, fmtH, isResigned, projBudgets, roleTitle, useIsMobile } from "../core/domain.jsx";
import { CalendarPanel, btnBase, btnGhost, btnPrimary, iconBtn, inputCls, selectCls } from "../core/ui.jsx";
import { cleanDeadlines, ddmmyyyy, deadlineOf, todayIso } from "../core/schedule.js";
import { PhaseTag } from "../shared/phaseTag.jsx";
import { DEADLINE_SQL_HINT, REV_EDIT_SQL_HINT, deleteDeadlineRev, editDeadlineRev, loadDeadlineRevs } from "./deadlineStore.js";

const lb = "mb-1 block text-xs text-slate-400";
const mini = "inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-50";

/* ô chọn hạn: để trống được, dùng lịch của app */
function DueField({ value, onChange, disabled = false, up = false, label }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" disabled={disabled} aria-label={label} onClick={() => setOpen(!open)}
        className={`flex min-h-[44px] w-full items-center rounded-md border bg-slate-900 px-3 text-sm tabular-nums ${open ? "border-teal-500" : "border-slate-700"} ${value ? "text-slate-100" : "text-slate-500"} disabled:opacity-70`}>{value ? ddmmyyyy(value) : disabled ? "Chưa đặt" : "Chọn ngày"}</button>
      {value && !disabled && <button type="button" onClick={() => { onChange(""); setOpen(false); }} aria-label={`Bỏ ${label}`} title="Bỏ hạn" className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:text-rose-300"><X size={14} /></button>}
      {open && <div className={`absolute right-0 z-20 ${up ? "bottom-full mb-1" : "top-full mt-1"}`}><CalendarPanel value={value || todayIso()} onSelect={(d) => { onChange(d); setOpen(false); }} /></div>}
    </div>
  );
}

/* Lịch sử đổi hạn: thu gọn, bấm mới mở. Admin sửa / xoá được từng dòng (không đổi hạn thật). */
function DeadlineHistory({ projectId, readOnly }) {
  const [open, setOpen] = useState(false);
  const [revs, setRevs] = useState(undefined);   // undefined = đang tải · null = chưa chạy SQL · [] = chưa có
  const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState(null);       // { id, oldDate, newDate, reason } đang sửa một dòng
  const [delId, setDelId] = useState(null);     // dòng đang chờ xác nhận xoá
  const [busy, setBusy] = useState(false);
  const load = () => loadDeadlineRevs(projectId).then(setRevs).catch((e) => { setRevs((r) => r || []); setMsg(String(e?.message || e)); });
  useEffect(() => { load(); }, [projectId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn) => {
    setBusy(true); setMsg("");
    try {
      const r = await fn();
      if (!r.ok) { setMsg(r.missing ? REV_EDIT_SQL_HINT : r.error || "Lỗi"); return; }
      setEdit(null); setDelId(null); await load();
    } finally { setBusy(false); }
  };
  const day = (iso) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; };
  return (
    <div className="text-[13px]">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[40px] items-center gap-1.5 text-slate-300 hover:text-slate-100">
        <ChevronDown size={14} className={`transition-transform ${open ? "" : "-rotate-90"}`} /> Lịch sử đổi hạn{Array.isArray(revs) ? ` (${revs.length})` : ""}</button>
      {open && (
        <div className="space-y-2 pb-1">
          {revs === undefined ? <Loader2 size={14} className="animate-spin text-slate-500" />
            : revs === null ? <div className="text-amber-400">{DEADLINE_SQL_HINT}</div>
            : !revs.length ? <div className="text-slate-500">Chưa đổi lần nào.</div>
            : revs.map((r) => (edit?.id === r.id ? (
              <div key={r.id} className="space-y-2 rounded-md border border-slate-700 p-2.5">
                <div className="grid grid-cols-2 gap-2"><div><span className={lb}>Hạn cũ</span><DueField label="Hạn cũ" up value={edit.oldDate} onChange={(v) => setEdit({ ...edit, oldDate: v })} /></div>
                  <div><span className={lb}>Hạn mới</span><DueField label="Hạn mới" up value={edit.newDate} onChange={(v) => setEdit({ ...edit, newDate: v })} /></div></div>
                <div className="flex gap-2"><input value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} placeholder="Lý do" aria-label="Lý do" className={inputCls} />
                  <button type="button" onClick={() => run(() => editDeadlineRev(r.id, edit))} disabled={busy} aria-label="Lưu dòng này" className={`${iconBtn} !h-11 !w-11 shrink-0 text-teal-300`}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}</button>
                  <button type="button" onClick={() => setEdit(null)} disabled={busy} aria-label="Huỷ sửa" className={`${iconBtn} !h-11 !w-11 shrink-0`}><X size={15} /></button></div>
              </div>
            ) : (
              <div key={r.id} className="flex items-start gap-3">
                <span className="w-[76px] shrink-0 tabular-nums text-slate-500">{day(r.at)}</span>
                <div className="min-w-0 flex-1"><div className="tabular-nums text-slate-200">{r.phaseId}: {r.oldDate ? ddmmyyyy(r.oldDate) : "chưa có"} → {r.newDate ? ddmmyyyy(r.newDate) : "bỏ hạn"}</div>
                  <div className="break-words text-slate-500">{[r.reason || "Không ghi lý do", r.by].filter(Boolean).join(" · ")}</div></div>
                {!readOnly && (delId === r.id
                  ? <span className="flex shrink-0 items-center gap-1"><button type="button" onClick={() => run(() => deleteDeadlineRev(r.id))} disabled={busy} className="h-8 rounded-md border border-rose-900 px-2 text-rose-300 hover:border-rose-700">Xoá</button><button type="button" onClick={() => setDelId(null)} className="h-8 rounded-md px-2 text-slate-300 hover:bg-slate-800">Không</button></span>
                  : <span className="flex shrink-0"><button type="button" onClick={() => { setDelId(null); setMsg(""); setEdit({ id: r.id, oldDate: r.oldDate, newDate: r.newDate, reason: r.reason }); }} aria-label="Sửa dòng này" title="Sửa dòng này" className={mini}><Pencil size={13} /></button>
                    <button type="button" onClick={() => { setEdit(null); setMsg(""); setDelId(r.id); }} aria-label="Xoá dòng này" title="Xoá dòng này" className={mini}><Trash2 size={13} /></button></span>)}
              </div>
            )))}
          {!readOnly && Array.isArray(revs) && revs.length > 0 && <div className="text-xs text-slate-500">Sửa hay xoá ở đây chỉ đổi dòng lịch sử, không đổi hạn thật.</div>}
          {msg && <div className="text-amber-400">{msg}</div>}
        </div>
      )}
    </div>
  );
}

export function ProjectFormDialog({ cfg, project = null, readOnly = false, locked = false, deleting = false, onSave, onDelete, onClose }) {
  const isWide = !useIsMobile();
  const p = project;
  const [f, setF] = useState(() => ({ code: p?.code || "", name: p?.name || "", client: p?.client || "", pm: p?.pm || "",
    budgets: Object.fromEntries(PHASES.map((ph) => [ph.id, (p && projBudgets(p)[ph.id]) || ""])), dl: Object.fromEntries(PHASES.map((ph) => [ph.id, p ? deadlineOf(p, ph.id) : ""])) }));
  const [first] = useState(() => JSON.stringify(f));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const people = useMemo(() => (cfg.employees || []).filter((e) => !isResigned(e) || e.id === p?.pm).sort((a, b) => a.name.localeCompare(b.name, "vi")), [cfg.employees, p?.pm]);
  const changes = PHASES.map((ph) => ({ phaseId: ph.id, oldDate: p ? deadlineOf(p, ph.id) : "", newDate: f.dl[ph.id] || "" })).filter((c) => c.oldDate !== c.newDate);
  const moved = changes.some((c) => c.oldDate);
  const canSave = !busy && !readOnly && (!p || JSON.stringify(f) !== first);
  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    try { await onSave({ code: f.code.trim(), name: f.name.trim(), client: f.client.trim(), pm: f.pm, budgets: cleanBudgets(f.budgets), deadlines: cleanDeadlines(f.dl) }, changes, moved ? reason.trim() : ""); }
    finally { setBusy(false); }
  };
  const close = () => { if (!busy) onClose(); };
  useEffect(() => {
    if (locked) return;   // hộp xác nhận xoá đang mở đè lên
    const h = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  });
  const title = readOnly ? "Thông tin dự án" : p ? "Sửa dự án" : "Thêm dự án";
  const cols = "grid grid-cols-[minmax(0,1fr)_84px_140px] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_120px_170px] sm:gap-3";
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 sm:pt-[6vh]" onMouseDown={(e) => { if (e.target === e.currentTarget && readOnly) close(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="mb-6 w-full max-w-xl rounded-xl border border-slate-700 bg-slate-900 shadow-2xl"
        onKeyDown={(e) => { if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.getAttribute("aria-label") !== "Lý do") save(); }}>
        <div className="flex items-center justify-between border-b border-slate-800 py-2 pl-5 pr-3">
          <span className="text-sm font-semibold text-slate-50">{title}</span>
          <button type="button" onClick={close} aria-label="Đóng" className={iconBtn}><X size={15} /></button>
        </div>
        <div className="space-y-3.5 px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-[130px_minmax(0,1fr)]">
            <label><span className={lb}>Mã dự án</span><input value={f.code} disabled={readOnly} onChange={(e) => setF({ ...f, code: e.target.value })} aria-label="Mã dự án" className={inputCls} /></label>
            <label><span className={lb}>Tên dự án</span><input autoFocus={isWide && !p} value={f.name} disabled={readOnly} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Tên dự án" className={inputCls} /></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className={lb}>Chủ đầu tư</span><input value={f.client} disabled={readOnly} onChange={(e) => setF({ ...f, client: e.target.value })} aria-label="Chủ đầu tư" className={inputCls} /></label>
            <label><span className={lb}>Quản lý</span><select value={f.pm} disabled={readOnly} onChange={(e) => setF({ ...f, pm: e.target.value })} aria-label="Quản lý" className={selectCls}>
              <option value="">Chưa có</option>
              {p?.pm && !people.some((e) => e.id === p.pm) && <option value={p.pm}>(không có trong danh sách)</option>}
              {people.map((e) => <option key={e.id} value={e.id}>{e.name}{e.role ? ` · ${roleTitle(e.role)}` : ""}{isResigned(e) ? " (đã nghỉ)" : ""}</option>)}
            </select></label>
          </div>
          <div>
            <div className={`${cols} pb-1 text-xs text-slate-400`}><span>Giai đoạn</span><span>Giờ dự kiến</span><span>Hạn</span></div>
            {PHASES.map((ph, i) => (
              <div key={ph.id} className={`${cols} py-1`}>
                <PhaseTag ph={ph} named size={18} />
                <input type="number" min="0" step="8" inputMode="decimal" value={f.budgets[ph.id] ?? ""} disabled={readOnly} onChange={(e) => setF({ ...f, budgets: { ...f.budgets, [ph.id]: e.target.value } })} placeholder="0" aria-label={`Giờ dự kiến ${ph.id}`}
                  className={`text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none ${inputCls}`} />
                <DueField label={`Hạn ${ph.id}`} disabled={readOnly} up={i > 0} value={f.dl[ph.id]} onChange={(v) => setF({ ...f, dl: { ...f.dl, [ph.id]: v } })} />
              </div>
            ))}
            <div className={`${cols} pt-1 text-[13px] text-slate-400`}><span>Tổng</span><span className="pr-3 text-right tabular-nums">{fmtH(budgetTotal({ budgets: cleanBudgets(f.budgets) }))} h</span><span /></div>
          </div>
          {!readOnly && moved && <label className="block"><span className="mb-1 block text-xs text-amber-300">Lý do đổi hạn (ghi vào lịch sử)</span><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ví dụ: khách dời ngày duyệt hồ sơ" className={inputCls} /></label>}
          {p && <DeadlineHistory projectId={p.id} readOnly={readOnly} />}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 px-5 py-3">
          {p && !readOnly && onDelete && <button type="button" onClick={onDelete} disabled={busy || deleting} className={`mr-auto ${btnBase} border border-rose-900 text-rose-300 hover:border-rose-700 disabled:opacity-50`}>{deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} Xoá dự án</button>}
          <button type="button" onClick={close} disabled={busy} className={btnGhost}>{readOnly ? "Đóng" : "Huỷ"}</button>
          {!readOnly && <button type="button" onClick={save} disabled={!canSave} className={`${btnPrimary} disabled:opacity-50`}>{busy && <Loader2 size={14} className="animate-spin" />} {p ? "Lưu" : "Thêm dự án"}</button>}
        </div>
      </div>
    </div>, document.body);
}
