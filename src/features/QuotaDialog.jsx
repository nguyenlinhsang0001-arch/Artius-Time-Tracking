/* ARTIUS TIME v13.83 — Đặt ĐỊNH MỨC % theo vai trò, RIÊNG TỪNG GIAI ĐOẠN (Dự án › nút % trên dòng dự án).
   Bảng: dòng = vai trò chính, cột = giai đoạn. Ô = CẢ NHÓM vai trò đó chiếm tối đa bao nhiêu % tổng giờ của GIAI ĐOẠN.
   Cột nào có số thì phải CỘNG ĐÚNG 100% (chặn lưu nếu khác); cột trống = giai đoạn đó không xét.
   "Lấy gợi ý từ kế hoạch": lưới Kế hoạch không chia giai đoạn → GHI ĐÈ cột các giai đoạn ĐANG MỞ (chưa mở giai đoạn nào thì
   cột đầu tiên có giờ dự kiến), phần tuần-người mỗi vai trò, cộng đúng 100%. Luật tính: core/quota.js. */
import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Sparkles, X } from "lucide-react";
import { PHASES, phaseColor, projBudgets, projPhaseIsOpen, roleParentMap } from "../core/domain.jsx";
import { btnGhost, btnPrimary, iconBtn } from "../core/ui.jsx";
import { cleanQuota, legacyQuota, projectQuota, quotaSum, suggestQuota } from "../core/quota.js";

export function QuotaDialog({ cfg, project, onSave, onClose, flash }) {
  const pm = roleParentMap(cfg);
  const parents = (cfg.roles || []).filter((r) => !pm[r.id]);
  const phases = PHASES.filter((ph) => ph.active !== false);
  const bud = projBudgets(project);
  const targets = (() => {
    const open = phases.filter((ph) => projPhaseIsOpen(project, ph.id)).map((ph) => ph.id);
    if (open.length) return open;
    const b = phases.find((ph) => bud[ph.id] > 0);
    return [b?.id || phases[0]?.id].filter(Boolean);
  })();
  const legacy = legacyQuota(project);   // định mức kiểu cũ (theo người, cả dự án) → nạp vào cột đang mở để chỉnh lại
  const [q, setQ] = useState(() => Object.fromEntries(phases.map((ph) => [ph.id,
    Object.fromEntries(Object.entries(legacy ? (targets.includes(ph.id) ? legacy : {}) : projectQuota(project, ph.id)).map(([k, v]) => [k, String(v)]))])));
  const [busy, setBusy] = useState(false);
  const setCell = (ph, rid, v) => setQ((cur) => ({ ...cur, [ph]: { ...(cur[ph] || {}), [rid]: v.replace(/[^\d.,]/g, "") } }));
  const sum = (ph) => quotaSum(q[ph]);
  const used = (ph) => Object.values(q[ph] || {}).some((v) => String(v).trim());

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
      const s = suggestQuota(merged);   // phần của mỗi nhóm vai trò, cộng đúng 100%
      if (!Object.keys(s).length) { flash("Dự án chưa có số người trong lưới Kế hoạch năm nay / năm sau — chưa có gì để gợi ý.", "err"); return; }
      setQ((cur) => ({ ...cur, ...Object.fromEntries(targets.map((ph) => [ph, Object.fromEntries(Object.entries(s).map(([k, v]) => [k, String(v)]))])) }));
      flash(`Đã điền gợi ý vào cột ${targets.join(", ")} (giai đoạn đang mở), cộng đúng 100% — chỉnh lại nếu cần rồi bấm Lưu.`);
    } catch (e) { flash(`Chưa đọc được kế hoạch — ${e?.message || e}`, "err"); }
    finally { setBusy(false); }
  };
  const save = async () => {
    for (const ph of phases) for (const [rid, v] of Object.entries(q[ph.id] || {})) {
      const n = Number(String(v).replace(",", "."));
      if (String(v).trim() && !(n > 0 && n <= 100)) { flash(`Định mức ${rid} ở ${ph.id} phải từ 1 đến 100 %.`, "err"); return; }
    }
    const bad = phases.filter((ph) => used(ph.id) && Math.abs(sum(ph.id) - 100) > 0.001);
    if (bad.length) { flash(`Mỗi giai đoạn phải cộng đúng 100%: ${bad.map((ph) => `${ph.id} đang ${+sum(ph.id).toFixed(1)}%`).join(", ")}.`, "err"); return; }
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
          <p className="mb-3 text-[12.5px] text-slate-400">Mỗi ô: trong giai đoạn đó, CẢ NHÓM vai trò được chiếm tối đa bao nhiêu % tổng giờ của giai đoạn (giờ đã gửi, có cả OT).
            Mỗi giai đoạn có số thì cộng đúng 100%; cột để trống = giai đoạn đó không xét. Nhóm vượt định mức thì ở Dashboard › Tiến độ dự án, số % của người
            trong nhóm tô đỏ kèm "!" (chỉ Admin / BOD thấy) — không chặn chấm công.</p>
          {legacy && <div className="mb-3 rounded-md border border-amber-900 bg-amber-950/40 px-3 py-2 text-[12px] text-amber-200">Đây là định mức kiểu cũ (tính theo mỗi người, cả dự án) — đã nạp vào cột {targets.join(", ")}.
            Chỉnh lại cho cộng đúng 100% (hoặc bấm "Lấy gợi ý từ kế hoạch") rồi Lưu. Chưa lưu lại thì dự án này chưa có cảnh báo.</div>}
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
            <tfoot>
              <tr className="border-t border-slate-700">
                <td className="py-2 pr-2 text-[12px] text-slate-400">Tổng</td>
                {phases.map((ph) => {
                  const t = sum(ph.id), u = used(ph.id), ok = Math.abs(t - 100) < 0.001;
                  return <td key={ph.id} className={`px-1 py-2 text-center font-mono text-[13px] ${!u ? "text-slate-600" : ok ? "text-emerald-300" : "text-rose-300"}`}>
                    {u ? `${+t.toFixed(1)}%${ok ? " ✓" : ""}` : "—"}</td>;
                })}
              </tr>
            </tfoot>
          </table>
          <div className="mt-2 text-[11.5px] text-slate-500">Cột có số phải cộng đúng 100%.</div>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button onClick={onClose} className={btnGhost}>Huỷ</button>
          <button onClick={save} className={btnPrimary}>Lưu định mức</button>
        </div>
      </div>
    </div>, document.body);
}
