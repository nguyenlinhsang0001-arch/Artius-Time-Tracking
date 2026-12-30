/* ARTIUS TIME v13.83 — Đặt ĐỊNH MỨC % theo vai trò, RIÊNG TỪNG GIAI ĐOẠN (Dự án › khung chi tiết › Định mức).
   v13.97: mỗi lần một giai đoạn (tab), kéo thanh hoặc gõ số, quy ra giờ, thanh tổng báo còn / thừa bao nhiêu %. Mặc định chỉ hiện các
   bộ phận liên quan (đang có người trong dự án hoặc đã có số), còn lại bấm "Hiện thêm". Ô = CẢ NHÓM vai trò đó chiếm tối đa bao nhiêu % tổng giờ của GIAI ĐOẠN.
   Cột nào có số thì phải CỘNG ĐÚNG 100% (chặn lưu nếu khác); cột trống = giai đoạn đó không xét.
   "Lấy gợi ý từ kế hoạch": lưới Kế hoạch không chia giai đoạn → GHI ĐÈ cột các giai đoạn ĐANG MỞ (chưa mở giai đoạn nào thì
   cột đầu tiên có giờ dự kiến), phần tuần-người mỗi vai trò, cộng đúng 100%. Luật tính: core/quota.js. */
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Sparkles, X } from "lucide-react";
import { PHASES, empHasProj, fmtH, isResigned, projBudgets, projPhaseIsOpen, roleParentMap, tone } from "../core/domain.jsx";
import { btnGhost, btnPrimary, iconBtn, inputCls } from "../core/ui.jsx";
import { cleanQuota, legacyQuota, projectQuota, quotaSum, suggestQuota } from "../core/quota.js";
import { PhaseTag } from "../shared/phaseTag.jsx";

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
  const setCell = (ph, rid, v) => setQ((cur) => ({ ...cur, [ph]: { ...(cur[ph] || {}), [rid]: v.replace(/\D/g, "").slice(0, 3) } }));
  const [tab, setTab] = useState(targets[0]);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);
  const sum = (ph) => quotaSum(q[ph]);
  const used = (ph) => Object.values(q[ph] || {}).some((v) => Number(v) > 0);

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
      flash(`Đã điền gợi ý cho ${targets.join(", ")}, chỉnh lại nếu cần rồi bấm Lưu.`); setTab(targets[0]);
    } catch (e) { flash(`Chưa đọc được kế hoạch — ${e?.message || e}`, "err"); }
    finally { setBusy(false); }
  };
  const save = async () => {
    for (const ph of phases) for (const [rid, v] of Object.entries(q[ph.id] || {})) {
      const n = Number(String(v).replace(",", "."));
      if (String(v).trim() && !(n >= 0 && n <= 100)) { flash(`Định mức ${rid} ở ${ph.id} phải từ 0 đến 100%.`, "err"); return; }
    }
    const bad = phases.filter((ph) => used(ph.id) && Math.abs(sum(ph.id) - 100) > 0.001);
    if (bad.length) { flash(`Mỗi giai đoạn phải cộng đúng 100%: ${bad.map((ph) => `${ph.id} đang ${+sum(ph.id).toFixed(1)}%`).join(", ")}.`, "err"); return; }
    await onSave(cleanQuota(q));
  };

  // bộ phận liên quan: đang có người trong dự án (không kể người có quyền Tất cả dự án) hoặc đã có số ở giai đoạn nào đó
  const inTeam = new Set(cfg.employees.filter((e) => !isResigned(e) && !e.allProjects && empHasProj(e, project.id)).map((e) => pm[e.role] || e.role));
  const near = parents.filter((r) => inTeam.has(r.id) || phases.some((ph) => String(q[ph.id]?.[r.id] || "").trim()));
  const rows = more || !near.length ? parents : near, rest = parents.length - near.length;
  const cur = phases.find((ph) => ph.id === tab) || phases[0], t = sum(cur.id), B = bud[cur.id] || 0;
  const okAll = phases.every((ph) => !used(ph.id) || sum(ph.id) === 100);
  const INK = ["#e2e8f0", "#94a3b8", "#7dd3fc", "#a5b4fc", "#d8b4fe", "#64748b"];
  const teal = tone("#2dd4bf");

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 sm:pt-[7vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Định mức theo bộ phận" className="w-full max-w-xl rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center gap-2 border-b border-slate-800 px-5 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-50">Định mức theo bộ phận</div>
            <div className="truncate text-xs text-slate-500">{project.code ? `${project.code} ` : ""}{project.name}</div>
          </div>
          <button type="button" onClick={onClose} className={iconBtn} aria-label="Đóng"><X size={15} /></button>
        </div>
        <div className="px-5 py-3">
          <div className="flex gap-1 overflow-x-auto border-b border-slate-800 [scrollbar-width:none]">
            {phases.map((ph) => (
              <button key={ph.id} type="button" aria-pressed={cur.id === ph.id} onClick={() => setTab(ph.id)}
                className={`min-h-[44px] whitespace-nowrap border-b-2 px-3 ${cur.id === ph.id ? "border-teal-500" : "border-transparent"}`}>
                <PhaseTag ph={ph} off={cur.id !== ph.id} named size={18} />{used(ph.id) && <span className={`ml-1.5 text-xs ${sum(ph.id) === 100 ? "text-teal-300" : "text-amber-300"}`}>{sum(ph.id)}%</span>}
              </button>
            ))}
          </div>
          <p className="py-3 text-[13px] text-slate-400">Mỗi bộ phận được dùng tối đa bao nhiêu phần trong tổng giờ của giai đoạn này. Vượt thì chỉ cảnh báo, không chặn chấm công.</p>
          {legacy && <div className="mb-3 rounded-md border border-amber-900 bg-amber-950 px-3 py-2 text-[13px] text-amber-200">Đây là định mức kiểu cũ, đã nạp vào {targets.join(", ")}. Chỉnh lại cho đủ 100% rồi Lưu thì mới có cảnh báo.</div>}
          {rows.map((r) => {
            const v = q[cur.id]?.[r.id] ?? "", n = Math.min(100, Number(v) || 0), kids = Object.keys(pm).filter((k) => pm[k] === r.id);
            return (
              <div key={r.id} className="grid grid-cols-[minmax(0,120px)_minmax(0,1fr)_84px] items-center gap-3 py-1.5 sm:grid-cols-[minmax(0,150px)_minmax(0,1fr)_84px_56px]">
                <span className="min-w-0 text-sm leading-tight text-slate-200" title={kids.length ? `Gồm cả ${kids.join(", ")}` : undefined}>{r.name}</span>
                <input type="range" min="0" max="100" step="5" value={n} onChange={(e) => setCell(cur.id, r.id, e.target.value === "0" ? "" : e.target.value)} aria-label={`Kéo định mức ${r.id}`}
                  style={{ background: `linear-gradient(to right, ${teal} ${n}%, rgba(100,116,139,.45) ${n}%)` }}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-teal-500 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-teal-500" />
                <span className="relative"><input inputMode="numeric" value={v} onChange={(e) => setCell(cur.id, r.id, e.target.value)} placeholder="0" aria-label={`Định mức ${r.id} ở ${cur.id}`} className={`!pr-7 text-right tabular-nums ${inputCls}`} />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-500">%</span></span>
                <span className="hidden text-right text-[13px] tabular-nums text-slate-400 sm:block">{B > 0 && n > 0 ? `${fmtH(Math.round((B * n) / 100))} h` : ""}</span>
              </div>
            );
          })}
          {near.length > 0 && rest > 0 && <button type="button" onClick={() => setMore(!more)} className="min-h-[40px] text-[13px] text-slate-400 hover:text-slate-200">{more ? "Thu gọn" : `Hiện thêm ${rest} vai trò khác`}</button>}
          <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-slate-800">
            {parents.filter((r) => Number(q[cur.id]?.[r.id]) > 0).map((r, i) => <span key={r.id} title={`${r.name} ${q[cur.id][r.id]}%`} style={{ width: `${(Number(q[cur.id][r.id]) * 100) / Math.max(100, t)}%`, background: INK[i % INK.length] }} />)}
          </div>
          <div className="mt-2 flex justify-between gap-3 text-sm" data-qsum=""><span className="text-slate-300">Tổng {t}%</span>
            <span className={t === 100 ? "text-teal-300" : t === 0 ? "text-slate-500" : "text-amber-300"}>{t === 100 ? "Đủ 100%" : t === 0 ? "Để trống: không đặt cho giai đoạn này" : t < 100 ? `Còn ${100 - t}% chưa chia` : `Thừa ${t - 100}%, cần giảm bớt`}</span></div>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-slate-800 px-5 py-3">
          <button type="button" onClick={suggest} disabled={busy} title={`Điền theo số người trong lưới Kế hoạch, cho ${targets.join(", ")}`} className={`mr-auto ${btnGhost}`}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Lấy từ kế hoạch</button>
          <button type="button" onClick={onClose} className={btnGhost}>Huỷ</button>
          <button type="button" onClick={save} disabled={!okAll} title={okAll ? undefined : "Mỗi giai đoạn có số phải đủ 100%"} className={`${btnPrimary} disabled:opacity-40`}>Lưu</button>
        </div>
      </div>
    </div>, document.body);
}
