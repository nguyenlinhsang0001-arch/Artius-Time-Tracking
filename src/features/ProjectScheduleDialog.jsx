/* ARTIUS TIME v13.84 — QUẢN LÝ DỰ ÁN & HẠN GIAI ĐOẠN (Dự án › nút lịch trên dòng dự án).
   · Quản lý dự án: một nhân sự đang làm việc.
   · Hạn từng giai đoạn P1–P4 (để trống = chưa có hạn). Ngày bắt đầu không nhập: lấy ngày chấm công đầu tiên của giai đoạn.
   · Đổi / bỏ một hạn đã có → nên ghi lý do; mỗi lần đặt / đổi / bỏ hạn được ghi vào LỊCH SỬ (artius_deadline_rev, chỉ Admin ghi).
   · BOD xem (readOnly). Luật tính hạn, % thời gian, dự báo: core/schedule.js. */
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, History, Loader2, Pencil, Trash2, X } from "lucide-react";
import { PHASES, fmtH, isResigned, phaseColor, projBudgets, projPhaseIsOpen, roleTitle } from "../core/domain.jsx";
import { btnGhost, btnPrimary, iconBtn } from "../core/ui.jsx";
import { cleanDeadlines, daysTo, ddmmyyyy, deadlineOf } from "../core/schedule.js";
import { DEADLINE_SQL_HINT, REV_EDIT_SQL_HINT, deleteDeadlineRev, editDeadlineRev, loadDeadlineRevs } from "./deadlineStore.js";

const mini = "ml-1 inline-flex h-6 w-6 items-center justify-center rounded border border-slate-800 align-middle text-slate-400 hover:border-slate-600 hover:text-slate-100 disabled:opacity-50";
const fmtAt = (iso) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

export function ProjectScheduleDialog({ cfg, project, used = {}, readOnly = false, onSave, onClose }) {
  const phases = PHASES.filter((ph) => ph.active !== false);
  const bud = projBudgets(project);
  const [pm, setPm] = useState(project.pm || "");
  const [dl, setDl] = useState(() => Object.fromEntries(phases.map((ph) => [ph.id, deadlineOf(project, ph.id)])));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [revs, setRevs] = useState(undefined);   // undefined = đang tải · null = chưa chạy SQL · [] = chưa có
  const [revErr, setRevErr] = useState("");
  const [edit, setEdit] = useState(null);       // { id, oldDate, newDate, reason } đang sửa một dòng lịch sử
  const [delId, setDelId] = useState(null);     // dòng đang chờ xác nhận xoá
  const [revBusy, setRevBusy] = useState(false);
  const [revMsg, setRevMsg] = useState("");
  useEffect(() => {
    let alive = true;
    loadDeadlineRevs(project.id).then((r) => alive && setRevs(r)).catch((e) => alive && (setRevs([]), setRevErr(String(e?.message || e))));
    return () => { alive = false; };
  }, [project.id]);

  const reloadRevs = () => loadDeadlineRevs(project.id).then(setRevs).catch((e) => setRevErr(String(e?.message || e)));
  const runRev = async (fn) => {
    setRevBusy(true); setRevMsg("");
    try {
      const res = await fn();
      if (!res.ok) { setRevMsg(res.missing ? REV_EDIT_SQL_HINT : res.error || "Lỗi"); return; }
      setEdit(null); setDelId(null); await reloadRevs();
    } finally { setRevBusy(false); }
  };

  const people = useMemo(() => (cfg.employees || []).filter((e) => !isResigned(e) || e.id === project.pm).sort((a, b) => a.name.localeCompare(b.name, "vi")), [cfg.employees, project.pm]);
  const changes = phases.map((ph) => ({ phaseId: ph.id, oldDate: deadlineOf(project, ph.id), newDate: dl[ph.id] || "" })).filter((c) => c.oldDate !== c.newDate);
  const moved = changes.some((c) => c.oldDate);   // đổi / bỏ hạn đã có → hỏi lý do
  const dirty = changes.length > 0 || (pm || "") !== (project.pm || "");

  const save = async () => {
    setBusy(true);
    try { await onSave({ pm, deadlines: cleanDeadlines(dl) }, changes, reason.trim()); } finally { setBusy(false); }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-100">Quản lý dự án &amp; hạn giai đoạn</div>
            <div className="truncate text-xs text-slate-500">{project.name}{project.code ? ` · ${project.code}` : ""}</div>
          </div>
          <button onClick={onClose} className={iconBtn} aria-label="Đóng"><X size={15} /></button>
        </div>
        <div className="space-y-4 overflow-auto px-4 py-3 text-[13px]">
          <label className="block">
            <span className="mb-1 block text-[12px] text-slate-400">Quản lý dự án</span>
            <select value={pm} disabled={readOnly} onChange={(e) => setPm(e.target.value)}
              className="h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-slate-100 disabled:opacity-70">
              <option value="">— Chưa gán —</option>
              {people.map((e) => <option key={e.id} value={e.id}>{e.name}{e.role ? ` · ${roleTitle(e.role)}` : ""}{isResigned(e) ? " (đã nghỉ)" : ""}</option>)}
            </select>
          </label>

          <div>
            <div className="mb-1 text-[12px] text-slate-400">Hạn từng giai đoạn <span className="text-slate-600">· để trống = chưa có hạn · ngày bắt đầu tự lấy theo ngày chấm công đầu tiên</span></div>
            <table className="w-full">
              <tbody className="divide-y divide-slate-800">
                {phases.map((ph) => {
                  const d = dl[ph.id] || "", left = daysTo(d), open = projPhaseIsOpen(project, ph.id);
                  return (
                    <tr key={ph.id}>
                      <td className="py-2 pr-2"><span className="mr-1.5 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: phaseColor(ph.id) }} /><b className="text-slate-100">{ph.id}</b> <span className="text-slate-400">{ph.name}</span>
                        <div className="text-[11px] text-slate-500">{fmtH(used[ph.id] || 0)} / {bud[ph.id] ? `${fmtH(bud[ph.id])} h` : "— h"} · {open ? <span className="text-teal-400">đang mở</span> : "đóng"}</div></td>
                      <td className="w-[170px] py-2"><input type="date" value={d} disabled={readOnly} onChange={(e) => setDl({ ...dl, [ph.id]: e.target.value })} aria-label={`Hạn ${ph.id}`}
                        className="h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 font-mono text-slate-100 disabled:opacity-70" /></td>
                      <td className="w-[130px] py-2 pl-2 text-right text-[12px]">
                        {left == null ? <span className="text-slate-600">—</span>
                          : left < 0 ? <span className={open ? "text-rose-400" : "text-slate-500"}>{open ? `quá hạn ${-left} ngày` : "đã qua hạn"}</span>
                          : <span className={left <= 7 ? "text-amber-300" : "text-slate-400"}>còn {left} ngày</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!readOnly && moved && (
            <label className="block">
              <span className="mb-1 block text-[12px] text-amber-300">Lý do đổi / bỏ hạn (ghi vào lịch sử)</span>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="vd: khách dời ngày duyệt hồ sơ"
                className="h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-slate-100 placeholder:text-slate-600" />
            </label>
          )}

          <div>
            <div className="mb-1 flex items-center gap-1.5 text-[12px] text-slate-400"><History size={13} /> Lịch sử đổi hạn</div>
            {revs === undefined ? <div className="flex items-center gap-2 text-slate-500"><Loader2 size={13} className="animate-spin" /> Đang tải…</div>
              : revs === null ? <div className="rounded-md border border-amber-900 bg-amber-950/40 px-3 py-2 text-[12px] text-amber-200">{DEADLINE_SQL_HINT}</div>
              : revErr ? <div className="text-[12px] text-rose-300">{revErr}</div>
              : !revs.length ? <div className="text-[12px] text-slate-500">Chưa có lần đặt / đổi hạn nào.</div>
              : (
                <table className="w-full text-[12px]">
                  <tbody className="divide-y divide-slate-800">
                    {revs.map((r) => edit && edit.id === r.id ? (
                      <tr key={r.id} className="bg-slate-800/40">
                        <td className="whitespace-nowrap py-1.5 pr-2 font-mono text-slate-500">{fmtAt(r.at)}</td>
                        <td className="py-1.5 pr-2 font-semibold text-slate-200">{r.phaseId}</td>
                        <td className="whitespace-nowrap py-1.5 pr-2">
                          <input type="date" value={edit.oldDate} onChange={(e) => setEdit({ ...edit, oldDate: e.target.value })} aria-label="Hạn cũ" className="h-8 w-[128px] rounded border border-slate-700 bg-slate-950 px-1 font-mono text-slate-100" />
                          <span className="mx-1 text-slate-400">→</span>
                          <input type="date" value={edit.newDate} onChange={(e) => setEdit({ ...edit, newDate: e.target.value })} aria-label="Hạn mới" className="h-8 w-[128px] rounded border border-slate-700 bg-slate-950 px-1 font-mono text-slate-100" />
                        </td>
                        <td className="py-1.5 pr-2"><input value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} placeholder="Lý do" aria-label="Lý do" className="h-8 w-full rounded border border-slate-700 bg-slate-950 px-2 text-slate-100 placeholder:text-slate-600" /></td>
                        <td className="whitespace-nowrap py-1.5 text-right">
                          <button onClick={() => runRev(() => editDeadlineRev(r.id, edit))} disabled={revBusy} title="Lưu dòng này" className={`${mini} text-teal-300`}>{revBusy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}</button>
                          <button onClick={() => setEdit(null)} disabled={revBusy} title="Huỷ sửa" className={mini}><X size={14} /></button>
                        </td>
                      </tr>
                    ) : (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap py-1.5 pr-2 font-mono text-slate-500">{fmtAt(r.at)}</td>
                        <td className="py-1.5 pr-2 font-semibold text-slate-200">{r.phaseId}</td>
                        <td className="whitespace-nowrap py-1.5 pr-2 font-mono text-slate-300">{r.oldDate ? ddmmyyyy(r.oldDate) : "—"} → {r.newDate ? ddmmyyyy(r.newDate) : "bỏ hạn"}</td>
                        <td className="py-1.5 pr-2 text-slate-400">{r.reason || <span className="text-slate-600">không ghi lý do</span>}</td>
                        <td className="whitespace-nowrap py-1.5 text-right text-slate-500">
                          {r.by}
                          {!readOnly && (delId === r.id ? (
                            <span className="ml-2 inline-flex items-center gap-1">
                              <span className="text-rose-300">Xoá dòng này?</span>
                              <button onClick={() => runRev(() => deleteDeadlineRev(r.id))} disabled={revBusy} className="rounded border border-rose-700 px-1.5 py-0.5 text-rose-200 hover:bg-rose-950">{revBusy ? "…" : "Xoá"}</button>
                              <button onClick={() => setDelId(null)} disabled={revBusy} className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-300 hover:bg-slate-800">Không</button>
                            </span>
                          ) : (
                            <span className="ml-2 inline-flex">
                              <button onClick={() => { setDelId(null); setRevMsg(""); setEdit({ id: r.id, oldDate: r.oldDate, newDate: r.newDate, reason: r.reason }); }} title="Sửa dòng này" className={mini}><Pencil size={13} /></button>
                              <button onClick={() => { setEdit(null); setRevMsg(""); setDelId(r.id); }} title="Xoá dòng này" className={mini}><Trash2 size={13} /></button>
                            </span>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            {revMsg && <div className="mt-1.5 rounded-md border border-amber-900 bg-amber-950/40 px-3 py-2 text-[12px] text-amber-200">{revMsg}</div>}
            {!readOnly && Array.isArray(revs) && revs.length > 0 && <div className="mt-1 text-[11px] text-slate-600">Sửa / xoá chỉ đổi dòng lịch sử, không đổi hạn thật của giai đoạn.</div>}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button onClick={onClose} className={btnGhost}>{readOnly ? "Đóng" : "Huỷ"}</button>
          {!readOnly && <button onClick={save} disabled={!dirty || busy} className={`${btnPrimary} disabled:opacity-50`}>{busy && <Loader2 size={14} className="animate-spin" />} Lưu</button>}
        </div>
      </div>
    </div>, document.body);
}
