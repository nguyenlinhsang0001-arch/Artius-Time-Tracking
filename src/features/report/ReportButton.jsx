/* ARTIUS TIME v13.84 — nút "PDF · Excel" trong khung chi tiết giai đoạn (Dashboard › Tiến độ dự án). Chỉ Admin / BOD.
   Bấm → chọn phạm vi (cả dự án / chỉ giai đoạn đang xem) → lấy số liệu (reportData) →
     · Tạo PDF: dựng trang (reportHtml) → hộp thoại In (A4 ngang, in màu)
     · Xuất Excel: cùng số liệu, cùng bố cục 3 sheet (reportXlsx) → tải file .xlsx
   Tên file cả hai: yymmdd_Report_<mã>_<tên không dấu>_<giai đoạn | All> (reportName). */
import React, { useEffect, useRef, useState } from "react";
import { FileDown, FileSpreadsheet, Loader2 } from "lucide-react";
import { buildReport, fetchReportSource } from "./reportData.js";
import { reportHtml } from "./reportHtml.js";
import { printHtml } from "./printReport.js";
import { reportFileName } from "./reportName.js";
import { downloadReportXlsx } from "./reportXlsx.js";
import { currentUser } from "../../auth.js";

export function ReportButton({ cfg, project, phase, flash }) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState("");          // "" = cả dự án
  const [busy, setBusy] = useState("");          // "" | "pdf" | "xlsx"
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const run = async (kind) => {
    setBusy(kind);
    try {
      const src = await fetchReportSource(project, cfg);
      let me = "";
      try { me = (await currentUser())?.username || ""; } catch { me = ""; }
      const m = buildReport({ cfg, project, scope: scope || null, src, me });
      if (kind === "pdf") await printHtml(reportHtml(m));
      else flash?.(`Đã tải ${await downloadReportXlsx(m)}`, "ok");
      setOpen(false);
    } catch (e) {
      flash?.(`Chưa tạo được báo cáo: ${String(e?.message || e)}`, "err");
    } finally { setBusy(""); }
  };
  const fileName = reportFileName({ project, scope: scope || null, now: new Date() });

  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((v) => !v)} title="Xuất báo cáo PDF / Excel của dự án"
        className="flex h-[30px] items-center gap-1.5 rounded-md border border-teal-400 bg-teal-500/10 px-3 text-xs font-medium text-teal-200 shadow-[0_0_0_1px_rgba(45,212,191,.25)] hover:bg-teal-500/20 hover:text-teal-100">
        <FileDown size={14} /> PDF · Excel
      </button>
      {open && (
        <div className="absolute right-0 top-[36px] z-40 w-[290px] rounded-lg border border-slate-700 bg-slate-900 p-3 text-[13px] shadow-2xl">
          <div className="mb-2 text-[12px] font-medium text-slate-200">Báo cáo · {project.code ? `${project.code} · ` : ""}{project.name}</div>
          <label className="flex cursor-pointer items-center gap-2 py-1 text-slate-300"><input type="radio" checked={scope === ""} onChange={() => setScope("")} /> Cả dự án (mọi giai đoạn)</label>
          {phase && <label className="flex cursor-pointer items-center gap-2 py-1 text-slate-300"><input type="radio" checked={scope === phase.id} onChange={() => setScope(phase.id)} /> Chỉ {phase.id} · {phase.name} <span className="text-[11px] text-slate-500">(có định mức %)</span></label>}
          <p className="mt-2 text-[11.5px] leading-snug text-slate-500">PDF: A4 ngang, in màu. Hộp thoại In mở ra → Đích <b className="text-slate-400">Lưu dưới dạng PDF</b>.</p>
          <p className="mt-1 break-all text-[11px] leading-snug text-slate-500">Tên file: <span className="text-slate-400">{fileName}</span></p>
          <button onClick={() => run("pdf")} disabled={!!busy} className="mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-md bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60">
            {busy === "pdf" ? <><Loader2 size={14} className="animate-spin" /> Đang lấy số liệu…</> : <><FileDown size={14} /> Tạo PDF</>}
          </button>
          <button onClick={() => run("xlsx")} disabled={!!busy} className="mt-1.5 flex h-9 w-full items-center justify-center gap-2 rounded-md border border-emerald-700 text-sm font-medium text-emerald-300 hover:bg-emerald-900/40 disabled:opacity-60">
            {busy === "xlsx" ? <><Loader2 size={14} className="animate-spin" /> Đang tạo Excel…</> : <><FileSpreadsheet size={14} /> Xuất Excel</>}
          </button>
        </div>
      )}
    </div>
  );
}
