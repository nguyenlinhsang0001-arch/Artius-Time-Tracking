/* ARTIUS TIME v13.97 — khối "Định mức theo bộ phận" trong khung chi tiết dự án: phần giờ đã dùng của từng bộ phận so với định mức.
   Giờ theo người lấy từ artius_phase_detail (như Dashboard), chỉ hỏi khi khung đang mở. Luật tính: core/quota.js — phần của nhóm
   = giờ nhóm / tổng giờ giai đoạn, vượt khi số % làm tròn > định mức. */
import React, { useMemo } from "react";
import { Loader2 } from "lucide-react";
import { PHASES, tone } from "../core/domain.jsx";
import { usePhaseDetail } from "../core/db.jsx";
import { legacyQuota, projectQuota, quotaPhases, roleHoursOf } from "../core/quota.js";
import { PhaseTag } from "../shared/phaseTag.jsx";

export function ProjectQuota({ cfg, project, onEdit }) {
  const detail = usePhaseDetail();   // undefined = đang đọc · null = không đọc được
  const empById = useMemo(() => new Map(cfg.employees.map((e) => [e.id, e])), [cfg.employees]);
  const roleIx = (k) => { const i = (cfg.roles || []).findIndex((r) => r.id === k); return i < 0 ? 999 : i; };
  const legacy = legacyQuota(project), list = PHASES.filter((ph) => quotaPhases(project).includes(ph.id));
  return (
    <div className="border-b border-slate-800 px-4 py-3" data-quota="">
      <div className="flex min-h-[36px] items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-slate-200">Định mức theo bộ phận</span>
        {onEdit && <button type="button" onClick={onEdit} className="inline-flex h-9 items-center rounded-md px-2 text-[13px] text-teal-300 hover:bg-slate-800">{list.length || legacy ? "Sửa" : "Đặt"}</button>}
      </div>
      {legacy ? <div className="text-[13px] text-amber-400">Định mức kiểu cũ, cần đặt lại cho từng giai đoạn.</div>
        : !list.length ? <div className="text-[13px] text-slate-500">Chưa đặt.</div> : null}
      {list.map((ph, i) => {
        const q = projectQuota(project, ph.id);
        const people = Object.entries(detail?.[`${project.id}|${ph.id}`]?.e || {}).map(([id, h]) => ({ id, h: Number(h) || 0 }));
        const total = people.reduce((a, x) => a + x.h, 0), rh = roleHoursOf(cfg, people, empById);
        const share = (k) => (total > 0 ? Math.round(((rh[k] || 0) / total) * 100) : 0);
        const ks = Object.keys(q).filter((k) => Number(q[k]) > 0).sort((a, b) => roleIx(a) - roleIx(b));
        const over = detail ? ks.filter((k) => share(k) > Number(q[k])) : [];
        const extra = detail ? Object.keys(rh).filter((k) => !(Number(q[k]) > 0) && share(k) > 0).sort((a, b) => roleIx(a) - roleIx(b)) : [];
        return (
          <div key={ph.id} className={i ? "mt-4" : "mt-1"}>
            <div className="flex items-baseline justify-between gap-2"><PhaseTag ph={ph} />
              {detail === undefined ? <Loader2 size={13} className="animate-spin text-slate-500" /> : <span className="text-xs text-slate-500">{detail ? "đã dùng / định mức" : "chưa đọc được giờ đã dùng"}</span>}</div>
            <div className="mt-2 space-y-2.5">
              {ks.map((k) => { const s = share(k), lim = Number(q[k]), ov = !!detail && s > lim;
                return (
                  <div key={k} data-role={k} className="grid grid-cols-[52px_minmax(0,1fr)_88px] items-center gap-2 text-sm">
                    <span className="truncate text-slate-300">{k}</span>
                    <span className="relative h-2 rounded-full bg-slate-800">
                      {detail && <span className="block h-full rounded-full" style={{ width: `${Math.min(100, s)}%`, background: tone(ov ? "#fb7185" : "#2dd4bf") }} />}
                      <span className="absolute -top-1 h-4 w-0.5 bg-slate-100" style={{ left: `calc(${Math.min(100, lim)}% - 1px)` }} />
                    </span>
                    <span className={`text-right tabular-nums ${ov ? "text-rose-400" : "text-slate-200"}`}>{detail ? `${s}%` : "—"}<span className="text-slate-500"> / {lim}%</span></span>
                  </div>
                ); })}
            </div>
            {over.length > 0 && <div className="mt-2 text-[13px] text-rose-400">{over.map((k) => `${k} đang vượt ${share(k) - Number(q[k])} điểm %`).join(", ")}</div>}
            {extra.length > 0 && <div className="mt-2 text-[13px] text-slate-500">Chưa có định mức: {extra.map((k) => `${k} ${share(k)}%`).join(", ")}</div>}
            {detail && !(total > 0) && <div className="mt-2 text-[13px] text-slate-500">Giai đoạn này chưa có giờ đã gửi.</div>}
          </div>
        );
      })}
    </div>
  );
}
