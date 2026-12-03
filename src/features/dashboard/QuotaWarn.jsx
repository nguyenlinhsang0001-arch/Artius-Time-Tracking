/* ARTIUS TIME v13.83 — Dashboard › Dự án: CẢNH BÁO VƯỢT ĐỊNH MỨC % thời gian (chỉ Admin / BOD — 3.3).
   Kỳ: 4 tuần gần nhất (‹ › lùi / tiến một tuần). Giờ ĐÃ GỬI. Tính ở core/quota.js (một chỗ, báo cáo PDF dùng chung).
   Hiện: số cảnh báo; bảng người vượt (tuần, người, vai trò, dự án, giờ (OT), % / định mức, vượt bao nhiêu và phần do OT);
   dòng riêng "chưa phân vai trò" (giờ của người chưa có vai trò tại ngày chấm); ngưỡng (Admin chỉnh, mặc định vượt là báo). */
import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { DEFAULT_HOURS, addDays, fmt, makeHolidayIndex, mondayOf, parseD, ymsBetween } from "../../core/date.jsx";
import { dbTsSent, ensureMonths, useDataTick } from "../../core/db.jsx";
import { fmtH, roleTitle } from "../../core/domain.jsx";
import { hasQuota, quotaRows, quotaTol } from "../../core/quota.js";
import { iconBtn } from "../../core/ui.jsx";

const WEEKS = 4;
const ddmm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const p0 = (n) => (n == null ? "—" : `${Math.round(n)}%`);

export function QuotaWarn({ cfg, saveCfg, flash }) {
  const dataTick = useDataTick();
  const [back, setBack] = useState(0);   // lùi bao nhiêu tuần so với tuần này
  const thisMon = mondayOf(new Date());
  const to = fmt(back === 0 ? new Date() : addDays(thisMon, -7 * back + 6));
  const from = fmt(addDays(thisMon, -7 * (back + WEEKS - 1)));
  const [detail, setDetail] = useState(null);
  useEffect(() => {
    let alive = true; setDetail(null);
    (async () => {
      const yms = ymsBetween(from, to);
      await ensureMonths(yms);
      const out = [];
      for (const ym of yms) for (const e of cfg.employees || []) {
        const d = dbTsSent(e.id, ym);
        if (!d?.rows) continue;
        for (const r of d.rows) for (const [date, h] of Object.entries(r.days || {})) {
          if (!h || date < from || date > to) continue;
          out.push({ empId: e.id, date, hours: Number(h), projectId: r.projectId, taskId: r.taskId });
        }
      }
      if (alive) setDetail(out);
    })();
    return () => { alive = false; };
  }, [from, to, cfg.employees, dataTick]);

  const hoursCfg = cfg.hours || DEFAULT_HOURS;
  const holidaySet = useMemo(() => makeHolidayIndex(cfg.holidays), [cfg.holidays]);
  const res = useMemo(() => (detail ? quotaRows({ cfg, detail, from, to, hoursCfg, holidaySet }) : null), [detail, cfg, from, to, hoursCfg, holidaySet]);
  const empName = (id) => (cfg.employees || []).find((e) => e.id === id)?.name || id;
  const proj = (id) => (cfg.projects || []).find((p) => p.id === id);
  const nQuota = (cfg.projects || []).filter((p) => p.active !== false && hasQuota(p)).length;
  const tol = quotaTol(cfg);
  const [tolDraft, setTolDraft] = useState(null);
  const saveTol = async () => {
    const n = Math.round(Number(String(tolDraft).replace(",", ".")));
    setTolDraft(null);
    if (!Number.isFinite(n) || n < 0 || n > 100 || n === tol) return;
    const ok = await saveCfg({ ...cfg, quotaTol: n });
    if (ok !== false) flash(n ? `Ngưỡng cảnh báo: vượt quá định mức ${n} điểm %.` : "Ngưỡng cảnh báo: vượt định mức là báo.");
  };
  const noRoleH = res ? res.noRole.reduce((a, r) => a + r.hours, 0) : 0;
  const noRolePpl = res ? new Set(res.noRole.map((r) => r.empId)).size : 0;

  return (
    <div className="border-b border-slate-800">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 md:px-4">
        <AlertTriangle size={16} className={res?.over.length ? "text-amber-400" : "text-slate-500"} />
        <span className="text-sm font-medium text-slate-100">Vượt định mức % thời gian</span>
        <span className="text-[11.5px] text-slate-500">{ddmm(from)} – {ddmm(to)} · {nQuota} dự án đã đặt định mức · chỉ Admin / BOD thấy</span>
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-1 text-[11.5px] text-slate-500">Ngưỡng: vượt &gt;</span>
          <input value={tolDraft ?? String(tol)} onChange={(e) => setTolDraft(e.target.value.replace(/[^\d]/g, ""))} onBlur={saveTol}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} aria-label="Ngưỡng cảnh báo (điểm %)"
            className="h-8 w-12 rounded-md border border-slate-700 bg-slate-950 px-1.5 text-right font-mono text-xs text-slate-100" />
          <span className="mr-2 text-[11.5px] text-slate-500">điểm %</span>
          <button onClick={() => setBack(back + 1)} className={iconBtn} title="Lùi một tuần"><ChevronLeft size={15} /></button>
          <button onClick={() => setBack(Math.max(0, back - 1))} disabled={!back} className={`${iconBtn} disabled:opacity-30`} title="Tiến một tuần"><ChevronRight size={15} /></button>
        </div>
      </div>
      {!res ? <div className="flex items-center gap-2 px-4 pb-3 text-sm text-slate-500"><Loader2 size={14} className="animate-spin" /> Đang tính…</div>
        : !nQuota ? <div className="px-4 pb-3 text-[12.5px] text-slate-500">Chưa dự án nào đặt định mức — đặt ở tab Dự án, nút % trên từng dòng dự án.</div>
        : (
          <div className="px-3 pb-3 md:px-4">
            {!res.over.length ? <div className="text-[12.5px] text-emerald-300">Không ai vượt định mức trong kỳ này.</div> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-[12.5px]">
                  <thead><tr className="border-b border-slate-800 text-left text-[11px] text-slate-500">
                    <th className="py-1.5 pr-2 font-medium">Tuần</th><th className="py-1.5 pr-2 font-medium">Nhân sự</th>
                    <th className="py-1.5 pr-2 font-medium">Vai trò</th><th className="py-1.5 pr-2 font-medium">Dự án</th>
                    <th className="py-1.5 pr-2 text-right font-medium">Giờ (OT)</th><th className="py-1.5 pr-2 text-right font-medium">Thực / định mức</th>
                    <th className="py-1.5 text-right font-medium">Vượt</th>
                  </tr></thead>
                  <tbody>
                    {res.over.map((r) => {
                      const p = proj(r.projectId);
                      return (
                        <tr key={`${r.week}|${r.empId}|${r.projectId}|${r.role}`} className="border-b border-slate-800/60">
                          <td className="py-1.5 pr-2 font-mono text-slate-400">{ddmm(r.week)}</td>
                          <td className="py-1.5 pr-2 text-slate-100">{empName(r.empId)}</td>
                          <td className="py-1.5 pr-2 font-mono text-xs text-teal-400" title={roleTitle(r.role)}>{r.role}</td>
                          <td className="py-1.5 pr-2 text-slate-200">{p ? `${p.name}${p.code ? ` · ${p.code}` : ""}` : r.projectId}</td>
                          <td className="py-1.5 pr-2 text-right font-mono text-slate-200">{fmtH(r.hours)}{r.ot > 0 && <span className="text-amber-300"> ({fmtH(r.ot)})</span>}<span className="text-slate-500"> / {fmtH(r.std)} h</span></td>
                          <td className="py-1.5 pr-2 text-right font-mono"><span className="text-rose-300">{p0(r.pct)}</span><span className="text-slate-500"> / {r.quota}%</span></td>
                          <td className="py-1.5 text-right font-mono text-rose-300">{r.overBy != null ? `+${Math.round(r.overBy)}` : "ngoài giờ chuẩn"}
                            {r.otPct > 0 && r.overBy != null && <div className="text-[10.5px] text-amber-300">trong đó OT {Math.round(Math.min(r.otPct, r.overBy))} điểm</div>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {noRoleH > 0 && (
              <div className="mt-2 rounded-md border border-dashed border-amber-800 px-3 py-2 text-[12px] text-amber-200">
                Chưa phân vai trò: {fmtH(noRoleH)} h của {noRolePpl} người ({[...new Set(res.noRole.map((r) => empName(r.empId)))].join(", ")}) — chưa so được định mức. Gán vai trò ở tab Nhân sự.
              </div>
            )}
          </div>
        )}
    </div>
  );
}
