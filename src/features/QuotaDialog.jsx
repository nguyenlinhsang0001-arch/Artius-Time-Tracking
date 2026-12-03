/* ARTIUS TIME v13.83 — Đặt ĐỊNH MỨC % theo vai trò, RIÊNG TỪNG GIAI ĐOẠN (Dự án › nút % trên dòng dự án).
   Bảng: dòng = vai trò chính, cột = giai đoạn. Ô = mỗi người giữ vai trò đó chiếm tối đa bao nhiêu % tổng giờ của GIAI ĐOẠN.
   Ô trống = không xét. Nút "Lấy gợi ý từ kế hoạch": lưới Kế hoạch không chia giai đoạn → chỉ điền cột các giai đoạn ĐANG MỞ
   (dự án chưa mở giai đoạn nào thì điền cột đầu tiên có giờ dự kiến), chỉ ô đang trống. Luật tính: core/quota.js. */
import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Sparkles, X } from "lucide-react";
import { PHASES, phaseColor, projBudgets, projPhaseIsOpen, roleParentMap } from "../core/domain.jsx";
import { btnGhost, btnPrimary, iconBtn } from "../core/ui.jsx";
import { cleanQuota, projectQuota, suggestQuota } from "../core/quota.js";

export function QuotaDialog({ cfg, project, onSave, onClose, flash }) {
  const pm = roleParentMap(cfg);
  const parents = (cfg.roles || []).filter((r) => !pm[r.id]);
  const phases = PHASES.filter((ph) => ph.active !== false);
  const [q, setQ] = useState(() => Object.fromEntries(phases.map((ph) => [ph.id,
    Object.fromEntries(Object.entries(projectQuota(project, ph.id)).map(([k, v]) => [k, String(v)]))])));
  const [busy, setBusy] = useState(false);
  const setCell = (ph, rid, v) => setQ((cur) => ({ ...cur, [ph]: { ...(cur[ph] || {}), [rid]: v.replace(/[^\d.,]/g, "") } }));
  const bud = projBudgets(project);
  const targets = (() => {
    const open = phases.filter((ph) => projPhaseIsOpen(project, ph.id)).map((ph) => ph.id);
    if (open.length) return open;
    const b = phases.find((ph) => bud[ph.id] > 0);
    return [b?.id || phases[0]?.id].filter(Boolean);
  })();
  const sum = (ph) => Object.values(q[ph] || {}).reduce((a, v) => a + (Number(String(v).replace(",", ".")) || 0), 0);

  const suggest = async () => {
    setBusy(true);
    try {
      const { loadPlan } = await import("./planning/planStore.js");
      const { normalizeYear } = await import("./planning/planCalc.js");
      const y = new Date().getFullYear(), merged = {};
      for (const yr of [y, y + 1]) {
        const g = normalizeYear(await loadPlan(yr), yr)?.[project.id] || {};
        for (const [rid, w] of Object.entries(g)) { const p = pm[rid] || rid; merged[p] = [...(merged[p] || []), ...(w || [])]; }
      }
      const s = suggestQuota(merged);   // phần giờ một người mỗi vai trò
      if (!Object.keys(s).length) { flash("Dự án chưa có số người trong lưới Kế hoạch năm nay / năm sau — chưa có gì để gợi ý.", "err"); return; }
      setQ((cur) => {
        const next = { ...cur };
        for (const ph of targets) {
          const col = { ...(next[ph] || {}) };
          for (const [rid, v] of Object.entries(s)) if (!String(col[rid] || "").trim()) col[rid] = String(v);
          next[ph] = col;
        }
        return next;
      });
      flash(`Đã điền gợi ý vào cột ${targets.join(", ")} (giai đoạn đang mở) — ô đã có số giữ nguyên.`);
    } catch (e) { flash(`Chưa đọc được kế hoạch — ${e?.message || e}`, "err"); }
    finally { setBusy(false); }
  };
  const save = async () => {
    for (const ph of phases) for (const [rid, v] of Object.entries(q[ph.id] || {})) {
      const n = Number(String(v).replace(",", "."));
      if (String(v).trim() && !(n > 0 && n <= 100)) { flash(`Định mức ${rid} ở ${ph.id} phải từ 1 đến 100 %.`, "err"); return; }
    }
    await onSave(cleanQuota(q));
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-100">Định mức % theo vai trò — từng giai đoạn</div>
            <div className="truncate text-xs text-slate-500">{project.name}{project.code ? ` · ${project.code}` : ""}</div>
          </div>
          <button onClick={onClose} className={iconBtn} aria-label="Đóng"><X size={15} /></button>
        </div>
        <div className="overflow-auto px-4 py-3">
          <p className="mb-3 text-[12.5px] text-slate-400">Mỗi ô: trong giai đoạn đó, mỗi người giữ vai trò được chiếm tối đa bao nhiêu % tổng giờ của giai đoạn
            (giờ đã gửi, có cả OT). Vượt thì ở Dashboard › Tiến độ dự án, số % của người đó tô đỏ kèm "!" (chỉ Admin / BOD thấy) — không chặn chấm công. Ô trống = không xét.</p>
          <button onClick={suggest} disabled={busy} className={`mb-3 ${btnGhost}`}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Lấy gợi ý từ kế hoạch
            <span className="text-[11px] text-slate-500">→ cột {targets.join(", ")}</span>
          </button>
          <table className="w-full min-w-[560px] text-[13px]">
            <thead>
              <tr className="text-left">
                <th className="w-[210px] py-1.5 pr-2 text-[11px] font-medium text-slate-500">Vai trò</th>
                {phases.map((ph) => (
                  <th key={ph.id} className="w-[92px] px-1 py-1.5 text-center text-[11px] font-medium">
                    <div className="flex items-center justify-center gap-1 text-slate-300"><span className="h-2 w-2 rounded-sm" style={{ background: phaseColor(ph.id) }} />{ph.id}</div>
                    <div className="truncate text-[10.5px] font-normal text-slate-500">{ph.name}</div>
                    <div className={`text-[10px] font-normal ${projPhaseIsOpen(project, ph.id) ? "text-teal-400" : "text-slate-600"}`}>{projPhaseIsOpen(project, ph.id) ? "đang mở" : "đóng"}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {parents.map((r) => {
                const kids = Object.keys(pm).filter((k) => pm[k] === r.id);
                return (
                  <tr key={r.id}>
                    <td className="py-1.5 pr-2"><span className="mr-1.5 font-mono text-xs text-teal-400">{r.id}</span><span className="text-slate-200">{r.name}</span>
                      {kids.length > 0 && <span className="ml-1 text-[11px] text-slate-500">+ {kids.join(", ")}</span>}</td>
                    {phases.map((ph) => (
                      <td key={ph.id} className="px-1 py-1.5">
                        <div className="relative">
                          <input inputMode="numeric" value={q[ph.id]?.[r.id] ?? ""} onChange={(e) => setCell(ph.id, r.id, e.target.value)}
                            placeholder="—" aria-label={`Định mức ${r.id} ở ${ph.id}`}
                            className="h-9 w-full rounded-md border border-slate-700 bg-slate-950 pl-2 pr-6 text-right font-mono text-sm text-slate-100 placeholder:text-slate-600" />
                          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-500">%</span>
                        </div>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-2 text-[11.5px] text-slate-500">Mỗi cột: định mức × số người của từng vai trò cộng lại nên khoảng 100%. Tổng các ô (chưa nhân số người):
            {" "}{phases.map((ph) => `${ph.id} ${sum(ph.id)}%`).join(" · ")}</div>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button onClick={onClose} className={btnGhost}>Huỷ</button>
          <button onClick={save} className={btnPrimary}>Lưu định mức</button>
        </div>
      </div>
    </div>, document.body);
}
