/* ARTIUS TIME v11 — tách từ App.jsx, nội dung giữ nguyên. */
import React, { useState } from "react";
import {
  Plus, ChevronDown, Loader2, Check, X, Pencil, Trash2,
} from "lucide-react";
import { addDays, dLabel, fmt, lastOfMonth, parseD, ymsBetween } from "../core/date.jsx";
import { dbTs, empHoursAll, useDataTick } from "../core/db.jsx";
import { DEFAULT_PHASE, activePhases, fmtH, isResigned, norm, projPhaseIsOpen, supportList, uid } from "../core/domain.jsx";
import { ConfirmDialog, btnGhost, btnPrimary, iconBtn, inputCls, selectCls } from "../core/ui.jsx";

/* ============================ v8.7 — HỖ TRỢ DỰ ÁN CÓ THỜI HẠN ============================ */
export const supHours = (x) => {   // giờ đã chấm (cả nháp) của đợt hỗ trợ, trong các tháng đang có trong bộ nhớ
  let h = 0;
  const hi = x.until < fmt(new Date()) ? x.until : fmt(new Date());
  if (hi < x.from) return 0;
  for (const ym of ymsBetween(x.from, hi)) for (const r of dbTs(x.empId, ym)?.rows || []) {
    if (r.projectId !== x.pid) continue;
    for (const [d, v] of Object.entries(r.days || {})) if (d >= x.from && d <= hi && (!x.phase || (r.phaseId || DEFAULT_PHASE) === x.phase)) h += Number(v) || 0;
  }
  return h;
};
/* hộp Mở hỗ trợ: chọn nhân sự · dự án · giai đoạn · thời gian. emps = nhân sự được chọn (trưởng phòng: phòng mình) */
export function SupportDialog({ cfg, emps, presetEmp = "", presetPid = "", onSave, onClose }) {
  const today = fmt(new Date());
  const [eid, setEid] = useState(presetEmp || (emps.length === 1 ? emps[0].id : ""));
  const [pid, setPid] = useState(presetPid);
  const [ph, setPh] = useState("");
  const [from, setFrom] = useState(today);
  const [until, setUntil] = useState(fmt(addDays(new Date(), 13)));
  const [dur, setDur] = useState("2w");
  const [note, setNote] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const emp = emps.find((e) => e.id === eid);
  const mine = new Set(Array.isArray(emp?.projects) ? emp.projects : []);
  const kw = norm(q.trim());
  const projs = cfg.projects.filter((p) => p.active && !mine.has(p.id) && activePhases().some((x) => projPhaseIsOpen(p, x.id))
    && (!kw || norm(`${p.code || ""} ${p.name}`).includes(kw)));
  const proj = cfg.projects.find((p) => p.id === pid);
  const phases = proj ? activePhases().filter((x) => projPhaseIsOpen(proj, x.id)) : [];
  const setDuration = (k, f = from) => {
    setDur(k);
    if (k === "1w") setUntil(fmt(addDays(parseD(f), 6)));
    if (k === "2w") setUntil(fmt(addDays(parseD(f), 13)));
    if (k === "4w") setUntil(fmt(addDays(parseD(f), 27)));
    if (k === "mo") setUntil(fmt(lastOfMonth(parseD(f))));
  };
  const chip = (on) => `rounded-lg border px-2.5 py-1.5 text-[13px] ${on ? "border-teal-600 bg-teal-600 font-medium text-white" : "border-slate-700 text-slate-300 hover:border-slate-500"}`;
  const ok = eid && pid && from && until && until >= from && until >= today;
  const save = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const done = await onSave({ id: uid("s"), empId: eid, pid, phase: ph, from, until, note: note.trim() });
    setBusy(false);
    if (done) onClose();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 pt-[6vh]" onMouseDown={(ev) => { if (ev.target === ev.currentTarget && !busy) onClose(); }}>
      <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <span className="text-sm font-semibold text-slate-50">Mở hỗ trợ dự án</span>
          <button onClick={onClose} className={iconBtn}><X size={15} /></button>
        </div>
        <div className="space-y-3 p-4">
          <div>
            <div className="mb-1.5 text-[11px] uppercase tracking-wider text-slate-500">Nhân sự</div>
            <select value={eid} onChange={(e) => { setEid(e.target.value); setPid(presetPid); setPh(""); }} className={selectCls}>
              <option value="">— Chọn nhân sự —</option>
              {emps.map((e) => <option key={e.id} value={e.id}>{e.name}{e.code ? ` · ${e.code}` : ""}{e.dept ? ` · ${e.dept}` : ""}</option>)}
            </select>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-slate-500">
              <span>Hỗ trợ dự án</span>
              {!presetPid && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm dự án" className="h-8 w-40 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs normal-case tracking-normal text-slate-200 focus:border-teal-500 focus:outline-none" />}
            </div>
            {presetPid && proj ? <div className="text-sm text-slate-100">{proj.code ? `[${proj.code}] ` : ""}{proj.name}{mine.has(proj.id) && <span className="ml-2 text-xs text-amber-400">— người này đã tham gia chính thức</span>}</div> : (
              <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
                {projs.map((p) => <button key={p.id} type="button" onClick={() => { setPid(p.id); setPh(""); }} className={chip(pid === p.id)}>{p.code ? `${p.code} ` : ""}<span className="opacity-80">{p.name}</span></button>)}
                {!projs.length && <span className="text-xs text-slate-500">Không có dự án đang mở nào khớp.</span>}
              </div>
            )}
            {emp && !presetPid && <div className="mt-1 text-[11px] text-slate-500">Đã ẩn dự án người này đang tham gia chính thức.</div>}
          </div>
          {proj && (
            <div>
              <div className="mb-1.5 text-[11px] uppercase tracking-wider text-slate-500">Giai đoạn</div>
              <div className="flex flex-wrap gap-1.5">
                {phases.map((x) => <button key={x.id} type="button" onClick={() => setPh(x.id)} className={chip(ph === x.id)}>{x.id} {x.name}</button>)}
                <button type="button" onClick={() => setPh("")} className={chip(ph === "")}>Mọi giai đoạn đang mở</button>
              </div>
            </div>
          )}
          <div>
            <div className="mb-1.5 text-[11px] uppercase tracking-wider text-slate-500">Thời gian hỗ trợ</div>
            <div className="flex flex-wrap gap-1.5">
              {[["1w", "1 tuần"], ["2w", "2 tuần"], ["4w", "4 tuần"], ["mo", "Hết tháng này"]].map(([k, l]) => <button key={k} type="button" onClick={() => setDuration(k)} className={chip(dur === k)}>{l}</button>)}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-500">Từ ngày<input type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (dur) setDuration(dur, e.target.value); }} className={`mt-1 ${inputCls}`} /></label>
              <label className="text-xs text-slate-500">Đến hết ngày<input type="date" min={from} value={until} onChange={(e) => { setUntil(e.target.value); setDur(""); }} className={`mt-1 ${inputCls}`} /></label>
            </div>
            {until < from && <div className="mt-1 text-xs text-rose-400">Ngày kết thúc phải sau ngày bắt đầu.</div>}
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (không bắt buộc), ví dụ: hỗ trợ triển khai bản vẽ khối phòng nghỉ" className={inputCls} />
          <p className="text-xs text-slate-500">Nhân sự chấm được vào dự án này ở các ngày trong khoảng trên (vẫn theo khoá chấm công quá hạn). Hết hạn tự ngắt; giờ đã chấm giữ nguyên.</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button onClick={onClose} className={btnGhost}>Huỷ</button>
          <button onClick={save} disabled={!ok || busy} className={`${btnPrimary} disabled:opacity-40`}>{busy ? <Loader2 className="animate-spin" size={15} /> : <Check size={15} />} Mở hỗ trợ</button>
        </div>
      </div>
    </div>
  );
}
/* v12.5 — sửa thẳng ngày bắt đầu / kết thúc của một đợt (thay vì chỉ +1 / +2 tuần). Giữ nguyên id nên ghi đè đúng đợt đó. */
function RangeEdit({ x, onSave, onClose }) {
  const [from, setFrom] = useState(x.from);
  const [until, setUntil] = useState(x.until);
  const [busy, setBusy] = useState(false);
  const ok = from && until && until >= from && (from !== x.from || until !== x.until);
  const save = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const done = await onSave({ ...x, from, until });
    setBusy(false);
    if (done !== false) onClose();
  };
  return (
    <div className="mt-1.5 flex flex-wrap items-end gap-2">
      <label className="text-[11px] text-slate-500">Từ ngày<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`mt-0.5 ${inputCls} h-9`} /></label>
      <label className="text-[11px] text-slate-500">Đến hết ngày<input type="date" min={from} value={until} onChange={(e) => setUntil(e.target.value)} className={`mt-0.5 ${inputCls} h-9`} /></label>
      <button onClick={save} disabled={!ok || busy} className={`${btnPrimary} h-9 disabled:opacity-40`}>{busy ? <Loader2 className="animate-spin" size={14} /> : <Check size={14} />} Lưu</button>
      <button onClick={onClose} disabled={busy} className={`${btnGhost} h-9`}>Huỷ</button>
      {until < from && <span className="text-xs text-rose-400">Ngày kết thúc phải sau ngày bắt đầu</span>}
    </div>
  );
}

/* danh sách đợt hỗ trợ (đang mở / sắp tới / hết hạn ≤ 30 ngày) + nút Mở hỗ trợ · Gia hạn · Kết thúc · Xoá đợt đã xong (v13.95) */
export function SupportPanel({ cfg, onSupport, readOnly = false, collapsible = false, note = "" }) {
  const dataTick = useDataTick();   // eslint-disable-line no-unused-vars
  const today = fmt(new Date());
  const [dlg, setDlg] = useState(false);
  const [editId, setEditId] = useState(null);   // đợt đang sửa ngày
  const [open, setOpen] = useState(() => !collapsible);   // v13.11: khung thu gọn được thì luôn thu gọn khi mở trang, bấm tiêu đề để mở
  const emps = cfg.employees.filter((e) => !isResigned(e) && !e.allProjects).sort((a, b) => a.name.localeCompare(b.name, "vi"));   // v8.8: người có Tất cả dự án không cần hỗ trợ
  const empMap = new Map(cfg.employees.map((e) => [e.id, e]));
  const old = fmt(addDays(new Date(), -30));
  const items = supportList(cfg).filter((x) => !x.hidden && empMap.has(x.empId) && x.until >= old)
    .sort((a, b) => (a.until >= today) !== (b.until >= today) ? (a.until >= today ? -1 : 1) : a.until.localeCompare(b.until));
  const live = items.filter((x) => x.until >= today), done = items.filter((x) => x.until < today);
  /* v13.95 — xoá đợt đã xong. Đợt đã có giờ: chỉ đánh dấu hidden (bỏ khỏi danh sách) để cột "Loại" trong Excel vẫn ghi "Hỗ trợ";
     chưa có giờ nào: xoá hẳn. Giờ đọc thẳng từ database (đủ mọi tháng), không đọc được thì coi như có giờ. */
  const [del, setDel] = useState(null);   // { items, hours: Map id→giờ | null (đang đọc) | false (không đọc được) }
  const [busy, setBusy] = useState(false);
  const askDel = async (list) => {
    setDel({ items: list, hours: null });
    let hours = false;
    try {
      const all = await empHoursAll([...new Set(list.map((x) => x.empId))], { proj: (r) => r.projectId, task: () => "" });
      hours = new Map(list.map((x) => [x.id, (all[x.empId]?.rows || []).filter((r) => r.proj === x.pid && r.date >= x.from && r.date <= x.until && (!x.phase || r.phase === x.phase)).reduce((t, r) => t + r.h, 0)]));
    } catch { /* giữ hours = false */ }
    setDel((d) => (d && d.items === list ? { ...d, hours } : d));
  };
  const doDel = async () => {
    if (!del || del.hours === null || busy) return;
    setBusy(true);
    const ok = await onSupport(del.items.map((x) => (del.hours && !del.hours.get(x.id) ? { item: x, remove: true } : { item: { ...x, hidden: true } })));
    setBusy(false);
    if (ok) setDel(null);
  };
  const delSum = del?.hours ? [...del.hours.values()].reduce((a, b) => a + b, 0) : 0;
  const pName = (pid) => { const p = cfg.projects.find((x) => x.id === pid); return p ? `${p.code ? `${p.code} ` : ""}${p.name}` : "(dự án đã xoá)"; };
  const daysLeft = (x) => Math.round((parseD(x.until) - parseD(today)) / 864e5);
  const extend = (x, n) => onSupport({ ...x, until: fmt(addDays(parseD(x.until < today ? today : x.until), 7 * n)) });
  const end = (x) => (x.from >= today ? onSupport(x, true) : onSupport({ ...x, until: fmt(addDays(new Date(), -1)) < x.from ? x.from : fmt(addDays(new Date(), -1)) }));
  const smBtn = "inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs";
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <button onClick={() => collapsible && setOpen(!open)} className={`flex min-w-0 items-center gap-2 text-left ${collapsible ? "" : "cursor-default"}`}>
          {collapsible && <ChevronDown size={15} className={`shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} />}
          <span className="text-sm font-medium text-slate-100">Hỗ trợ dự án</span>
          <span className="sup-tag rounded-md border border-violet-800 bg-violet-950 px-1.5 py-px text-[11px] text-violet-300">{live.length} đang mở</span>
        </button>
        {!readOnly && <button onClick={() => setDlg(true)} className={`ro-hide ${btnPrimary} h-9`}><Plus size={14} /> Mở hỗ trợ</button>}
      </div>
      {open && (
        <>
          {note && <div className="px-3.5 pb-2 text-xs text-slate-500">{note}</div>}
          {items.length === 0 ? <div className="border-t border-slate-800 px-4 py-5 text-center text-sm text-slate-500">Chưa có đợt hỗ trợ nào.</div>
            : [["Đang hỗ trợ", live], ["Đã xong", done]].filter(([, l]) => l.length).map(([title, l]) => (
              <React.Fragment key={title}>
                <div className="flex min-h-[44px] items-center justify-between gap-2 border-t border-slate-800 bg-slate-950 px-3.5 text-[13px] font-medium text-slate-300">
                  <span>{title} <span className="font-normal text-slate-500">{l.length}</span></span>
                  {l === done && l.length > 1 && !readOnly && <button onClick={() => askDel(done)} className="ro-hide h-9 rounded-md px-2 font-normal text-slate-300 hover:bg-slate-800 hover:text-rose-300">Xoá tất cả đã xong</button>}
                </div>
                {l.map((x) => {
              const e = empMap.get(x.empId), left = daysLeft(x), gone = x.until < today, soon = !gone && left <= 2, wait = x.from > today;
              const h = supHours(x);
              return (
                <div key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-800 px-3.5 py-2.5 text-sm">
                  <div className="min-w-[220px] flex-1">
                    <div className="text-slate-100">{e?.name || "?"} <span className="text-slate-500">→</span> {pName(x.pid)}{x.phase ? <span className="text-slate-500"> · {x.phase}</span> : ""}</div>
                    <div className="text-xs text-slate-500">
                      {!readOnly ? (
                        <button onClick={() => setEditId(editId === x.id ? null : x.id)} title="Sửa ngày bắt đầu / kết thúc"
                          className="ro-hide inline-flex items-center gap-1 rounded px-1 text-slate-300 underline decoration-dotted underline-offset-2 hover:text-teal-300">
                          {dLabel(x.from)} → {dLabel(x.until)} <Pencil size={11} />
                        </button>
                      ) : <>{dLabel(x.from)} → {dLabel(x.until)}</>}
                      {" · "}{gone ? <span>đã hết hạn</span> : wait ? <span className="text-sky-400">bắt đầu {dLabel(x.from)}</span> : <span className={soon ? "text-amber-400" : "text-violet-300"}>{left === 0 ? "hết hạn hôm nay" : `còn ${left} ngày`}</span>}
                      {" · "}{fmtH(h)} h{x.note ? ` · ${x.note}` : ""}
                    </div>
                    {editId === x.id && !readOnly && <RangeEdit x={x} onSave={onSupport} onClose={() => setEditId(null)} />}
                  </div>
                  {!readOnly && !gone && (
                    <div className="ro-hide flex shrink-0 gap-1.5">
                      <button onClick={() => extend(x, 1)} className={`${smBtn} border-slate-700 text-slate-300 hover:border-teal-600 hover:text-teal-300`}>+1 tuần</button>
                      <button onClick={() => extend(x, 2)} className={`${smBtn} border-slate-700 text-slate-300 hover:border-teal-600 hover:text-teal-300`}>+2 tuần</button>
                      <button onClick={() => end(x)} className={`${smBtn} border-rose-900 text-rose-300 hover:border-rose-700`}>{wait ? "Huỷ" : "Kết thúc"}</button>
                    </div>
                  )}
                  {!readOnly && gone && (
                    <div className="ro-hide flex shrink-0 gap-1.5"><button onClick={() => onSupport({ ...x, id: uid("s"), from: today, until: fmt(addDays(new Date(), 6)) })} className={`${smBtn} border-slate-700 text-slate-300 hover:border-teal-600 hover:text-teal-300`}>Mở lại 1 tuần</button>
                      <button onClick={() => askDel([x])} aria-label={`Xoá đợt hỗ trợ của ${e?.name || ""}`} className={`${smBtn} border-slate-700 text-slate-300 hover:border-rose-700 hover:text-rose-300`}><Trash2 size={13} /> Xoá</button></div>
                  )}
                </div>
              );
                })}
              </React.Fragment>
            ))}
        </>
      )}
      {dlg && <SupportDialog cfg={cfg} emps={emps} onSave={onSupport} onClose={() => setDlg(false)} />}
      {del && <ConfirmDialog open cancelLabel="Huỷ" confirmLabel={del.hours === null || busy ? "Đang đọc…" : "Xoá"}
        title={del.items.length > 1 ? `Xoá ${del.items.length} đợt hỗ trợ đã xong?` : `Xoá đợt hỗ trợ của ${empMap.get(del.items[0].empId)?.name || ""}?`}
        desc={del.hours === null ? "Đang đọc giờ đã chấm…" : del.hours === false ? "Giờ đã chấm (nếu có) vẫn giữ nguyên và vẫn tính cho dự án."
          : delSum ? `${fmtH(delSum)} h đã chấm vẫn giữ nguyên và vẫn tính cho dự án.` : "Chưa chấm giờ nào."}
        onConfirm={doDel} onCancel={() => !busy && setDel(null)} />}
    </div>
  );
}

