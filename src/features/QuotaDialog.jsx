/* ARTIUS TIME v13.83 — Đặt ĐỊNH MỨC % theo vai trò cho một dự án (Dự án › nút % trên dòng dự án).
   Định mức = mỗi người giữ vai trò đó chiếm tối đa bao nhiêu % TỔNG GIỜ của dự án. Nhập tay (3.1), để trống = không đặt.
   Nút "Lấy gợi ý từ kế hoạch": đọc lưới Kế hoạch của dự án (năm nay + năm sau), quy ra phần giờ dự án của một người
   mỗi vai trò, chỉ điền vào ô đang trống. Luật tính / cảnh báo: core/quota.js. */
import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Sparkles, X } from "lucide-react";
import { roleParentMap } from "../core/domain.jsx";
import { btnGhost, btnPrimary, iconBtn } from "../core/ui.jsx";
import { cleanQuota, projectQuota, suggestQuota } from "../core/quota.js";

export function QuotaDialog({ cfg, project, onSave, onClose, flash }) {
  const pm = roleParentMap(cfg);
  const parents = (cfg.roles || []).filter((r) => !pm[r.id]);
  const [q, setQ] = useState(() => Object.fromEntries(Object.entries(projectQuota(project)).map(([k, v]) => [k, String(v)])));
  const [busy, setBusy] = useState(false);
  const suggest = async () => {
    setBusy(true);
    try {
      const { loadPlan } = await import("../features/planning/planStore.js");
      const { normalizeYear } = await import("../features/planning/planCalc.js");
      const y = new Date().getFullYear(), merged = {};
      for (const yr of [y, y + 1]) {
        const g = normalizeYear(await loadPlan(yr), yr)?.[project.id] || {};
        for (const [rid, w] of Object.entries(g)) merged[rid] = [...(merged[rid] || []), ...(w || [])];
      }
      /* lưới lưu theo vai trò đã gộp; vai trò con còn sót thì cộng vào cha */
      const byParent = {};
      for (const [rid, w] of Object.entries(merged)) { const p = pm[rid] || rid; byParent[p] = (byParent[p] || []).concat(w); }
      const s = suggestQuota(byParent);   // phần giờ dự án của một người mỗi vai trò
      const n = Object.keys(s).filter((k) => !String(q[k] || "").trim()).length;
      if (!Object.keys(s).length) { flash("Dự án chưa có số người trong lưới Kế hoạch năm nay / năm sau — chưa có gì để gợi ý.", "err"); return; }
      setQ((cur) => ({ ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, String(v)])), ...Object.fromEntries(Object.entries(cur).filter(([, v]) => String(v).trim())) }));
      flash(n ? `Đã điền gợi ý cho ${n} vai trò (ô đã có số giữ nguyên).` : "Các vai trò có kế hoạch đều đã có định mức — giữ nguyên.");
    } catch (e) { flash(`Chưa đọc được kế hoạch — ${e?.message || e}`, "err"); }
    finally { setBusy(false); }
  };
  const save = async () => {
    const bad = Object.entries(q).find(([, v]) => String(v).trim() && !(Number(String(v).replace(",", ".")) > 0 && Number(String(v).replace(",", ".")) <= 100));
    if (bad) { flash(`Định mức của ${bad[0]} phải từ 1 đến 100 %.`, "err"); return; }
    await onSave(cleanQuota(q));
  };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-100">Định mức % thời gian theo vai trò</div>
            <div className="truncate text-xs text-slate-500">{project.name}{project.code ? ` · ${project.code}` : ""}</div>
          </div>
          <button onClick={onClose} className={iconBtn} aria-label="Đóng"><X size={15} /></button>
        </div>
        <div className="overflow-y-auto px-4 py-3">
          <p className="mb-3 text-[12.5px] text-slate-400">Mỗi người giữ vai trò đó chiếm tối đa bao nhiêu % tổng giờ của dự án (mọi giai đoạn, có cả OT).
            Vượt thì ở Dashboard › Tiến độ dự án, số % của người đó tô đỏ kèm "!" (chỉ Admin / BOD thấy) — không chặn chấm công. Để trống = không đặt.</p>
          <button onClick={suggest} disabled={busy} className={`mb-3 ${btnGhost}`}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Lấy gợi ý từ kế hoạch
          </button>
          <div className="divide-y divide-slate-800">
            {parents.map((r) => {
              const kids = Object.keys(pm).filter((k) => pm[k] === r.id);
              return (
                <label key={r.id} className="flex items-center gap-3 py-2">
                  <span className="w-14 shrink-0 font-mono text-xs text-teal-400">{r.id}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-slate-200">{r.name}{kids.length > 0 && <span className="ml-1 text-[11px] text-slate-500">+ {kids.join(", ")}</span>}</span>
                  <input inputMode="numeric" value={q[r.id] ?? ""} onChange={(e) => setQ({ ...q, [r.id]: e.target.value.replace(/[^\d.,]/g, "") })}
                    placeholder="—" aria-label={`Định mức ${r.id}`}
                    className="h-9 w-20 rounded-md border border-slate-700 bg-slate-950 px-2 text-right font-mono text-sm text-slate-100 placeholder:text-slate-600" />
                  <span className="w-4 text-xs text-slate-500">%</span>
                </label>
              );
            })}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button onClick={onClose} className={btnGhost}>Huỷ</button>
          <button onClick={save} className={btnPrimary}>Lưu định mức</button>
        </div>
      </div>
    </div>, document.body);
}
