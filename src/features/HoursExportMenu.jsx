/* ARTIUS TIME v13.86 — nút "Xuất Excel" ở tab Bảng công: bảng công đang xem · dữ liệu một tháng · toàn bộ dữ liệu. */
import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Loader2 } from "lucide-react";
import { fmt, ymLabel, ymOf } from "../core/date.jsx";
import { CTRL, btnGhost, btnPrimary } from "../core/ui.jsx";

const shiftYm = (ym, n) => { const [y, m] = ym.split("-").map(Number); const i = y * 12 + m - 1 + n; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`; };

export function HoursExportMenu({ cfg, flash, oneDept, viewLabel, onView, viewDisabled, initYm }) {
  const [open, setOpen] = useState(false);
  const [ym, setYm] = useState(initYm);
  const [side, setSide] = useState("right");   // mép canh của bảng chọn: nút nằm sát trái (thanh công cụ xuống dòng) thì mở sang phải
  const [busy, setBusy] = useState("");   // "" | "view" | "month" | "all"
  const ref = useRef(null);
  const now = ymOf(fmt(new Date()));
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const run = async (kind) => {
    setBusy(kind);
    try {
      if (kind === "view") await onView();
      else {
        const { downloadHours } = await import("./hoursExport.js");
        const name = await downloadHours({ cfg, ym: kind === "month" ? ym : null, onlyListed: oneDept });
        if (!name) { flash(kind === "month" ? `${ymLabel(ym)} chưa có giờ đã gửi.` : "Chưa có giờ đã gửi.", "err"); return; }
        flash(`Đã tải ${name}`);
      }
      setOpen(false);
    } catch (e) {
      flash(`Chưa xuất được Excel: ${String(e?.message || e)}`, "err");
    } finally { setBusy(""); }
  };
  const toggle = () => {
    if (!open) { setYm(initYm > now ? now : initYm); setSide(ref.current.getBoundingClientRect().right < 336 ? "left" : "right"); }
    setOpen((o) => !o);
  };
  const Ic = ({ k }) => (busy === k ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />);
  const step = `${CTRL} w-11 shrink-0 rounded-md border border-slate-700 text-slate-400 hover:text-slate-100 disabled:opacity-40`;

  return (
    <div ref={ref} className="relative w-full sm:w-auto">
      <button onClick={toggle} aria-expanded={open} className={`w-full sm:w-auto ${btnPrimary}`}><Download size={15} /> Xuất Excel</button>
      {open && (
        <div className={`absolute ${side === "left" ? "left-0" : "right-0"} top-full z-40 mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 p-3 shadow-2xl sm:w-[320px]`}>
          <div className="mb-1.5 text-xs text-slate-500">Bảng công đang xem</div>
          <button onClick={() => run("view")} disabled={!!busy || viewDisabled} className={`w-full ${btnGhost} disabled:opacity-40`}><Ic k="view" /> {viewLabel}</button>
          <div className="mb-1.5 mt-3 border-t border-slate-800 pt-3 text-xs text-slate-500">Dữ liệu chấm công theo dự án · giờ đã gửi</div>
          <div className="flex items-center gap-1">
            <button onClick={() => setYm(shiftYm(ym, -1))} disabled={!!busy} aria-label="Tháng trước" className={step}><ChevronLeft size={16} className="mx-auto" /></button>
            <button onClick={() => run("month")} disabled={!!busy} className={`min-w-0 flex-1 ${btnGhost} disabled:opacity-40`}><Ic k="month" /> {ymLabel(ym)}</button>
            <button onClick={() => setYm(shiftYm(ym, 1))} disabled={!!busy || ym >= now} aria-label="Tháng sau" className={step}><ChevronRight size={16} className="mx-auto" /></button>
          </div>
          <button onClick={() => run("all")} disabled={!!busy} className={`mt-2 w-full ${btnGhost} disabled:opacity-40`}><Ic k="all" /> Toàn bộ</button>
        </div>
      )}
    </div>
  );
}
