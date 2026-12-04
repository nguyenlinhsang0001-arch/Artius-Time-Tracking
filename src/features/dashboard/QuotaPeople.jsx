import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { fmtH } from "../../core/domain.jsx";

/* v13.83 — Nhân sự trong khung chi tiết giai đoạn khi dự án có định mức % ở giai đoạn đó (chỉ Admin / BOD): BẢNG SO SÁNH.
   groups: [{ role, phase, quota, share, groupHours, total, over, mem: [người] }] (ProjectProgress › quotaGroups)
   phaseQuota: { vai trò: % } của giai đoạn — thêm cả nhóm có định mức nhưng chưa ai chấm giờ (0%).
   onTip({ x, cx, cy, q }) → popup định mức (q) / popup tác vụ (x). */

const pct = (h, total) => Math.round((h / total) * 100);
const diffOf = (g) => Math.round(g.share) - g.quota;

/* nhóm đủ: nhóm có người + nhóm có định mức mà chưa ai chấm (0 h); xếp theo giờ nhóm */
const fullGroups = (groups, phaseQuota, total) => {
  const out = [...groups];
  const phase = groups[0]?.phase || "";
  for (const [role, q] of Object.entries(phaseQuota || {})) {
    if (!(Number(q) > 0) || out.some((g) => g.role === role)) continue;
    out.push({ role, phase, quota: Number(q), share: 0, groupHours: 0, total, over: false, mem: [] });
  }
  return out.sort((a, b) => b.groupHours - a.groupHours || b.quota - a.quota);
};

/* thanh so sánh: phần thực tế (tô) + vạch định mức; scale = thang chung cho mọi nhóm */
const Bullet = ({ g, scale, h = "h-2" }) => (
  <span className={`relative block ${h} rounded-full bg-slate-800`}>
    <span className={`absolute inset-y-0 left-0 rounded-full ${g.over ? "bg-rose-500" : "bg-teal-500"}`} style={{ width: `${Math.min(100, (g.share / scale) * 100)}%` }} />
    <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded bg-slate-100" style={{ left: `${Math.min(100, (g.quota / scale) * 100)}%` }} />
  </span>
);

const qTip = (onTip, g) => ({
  onMouseMove: (e) => onTip({ x: null, cx: e.clientX, cy: e.clientY, q: g }),
  onMouseLeave: () => onTip(null),
});
const pTip = (onTip, x) => ({
  onMouseMove: (e) => { e.stopPropagation(); onTip({ x, cx: e.clientX, cy: e.clientY }); },
  onMouseLeave: () => onTip(null),
});

/* Bảng so sánh: mỗi nhóm một dòng (thanh · thực tế · định mức · chênh); bấm dòng để mở / gập người trong nhóm — nhóm vượt mở sẵn */
const TableView = ({ gs, rest, total, onTip, scale }) => {
  const [open, setOpen] = useState(() => new Set(gs.filter((g) => g.over).map((g) => g.role)));
  const toggle = (r) => setOpen((s) => { const n = new Set(s); n.has(r) ? n.delete(r) : n.add(r); return n; });
  const COLS = "grid grid-cols-[minmax(108px,1fr)_minmax(50px,1fr)_52px_60px_44px] items-center gap-x-2";
  return (
    <div className="text-[13px]">
      <div className={`${COLS} border-b border-slate-800 pb-1 text-[10.5px] uppercase tracking-wider text-slate-600`}>
        <span>Nhóm</span><span /><span className="whitespace-nowrap text-right">Thực tế</span><span className="whitespace-nowrap text-right">Định mức</span><span className="text-right">Chênh</span>
      </div>
      {gs.map((g) => {
        const d = diffOf(g), isOpen = open.has(g.role);
        return (
          <div key={g.role} className="border-b border-slate-800/70">
            <button type="button" onClick={() => g.mem.length && toggle(g.role)} {...qTip(onTip, g)}
              className={`${COLS} w-full py-2 text-left hover:bg-slate-800/50 ${g.mem.length ? "" : "cursor-default"}`}>
              <span className="flex min-w-0 items-center gap-1.5">
                {g.mem.length ? (isOpen ? <ChevronDown size={14} className="shrink-0 text-slate-500" /> : <ChevronRight size={14} className="shrink-0 text-slate-500" />) : <span className="w-[14px]" />}
                <span className="font-semibold text-slate-100">{g.role}</span>
                <span className="whitespace-nowrap text-[11.5px] text-slate-500">{fmtH(g.groupHours)} h</span>
              </span>
              <Bullet g={g} scale={scale} h="h-1.5" />
              <span className={`text-right font-mono ${g.over ? "font-semibold text-rose-300" : "text-slate-100"}`}>{Math.round(g.share)}%</span>
              <span className="text-right font-mono text-slate-400">{g.quota}%</span>
              <span className={`text-right font-mono ${g.over ? "text-rose-400" : d === 0 ? "text-slate-400" : "text-teal-400"}`}>{d > 0 ? `+${d}` : d}</span>
            </button>
            {isOpen && (
              <div className="pb-2 pl-6">
                {g.mem.map((x) => (
                  <div key={x.id || x.name} {...pTip(onTip, x)} className="grid cursor-default grid-cols-[minmax(0,1fr)_52px_40px] gap-x-2 rounded px-1.5 py-0.5 hover:bg-slate-800/70">
                    <span className="truncate text-slate-300">{x.name}<span className="ml-1.5 text-[11px] text-slate-600">{x.role}</span></span>
                    <span className="text-right font-mono text-slate-200">{fmtH(x.h)}</span>
                    <span className="text-right font-mono text-[11px] text-slate-500">{pct(x.h, total)}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {rest.length > 0 && (
        <div className="pt-2">
          <div className="pb-0.5 text-[11px] text-slate-500">Không có định mức</div>
          {rest.map((x) => (
            <div key={x.id || x.name} {...pTip(onTip, x)} className="grid cursor-default grid-cols-[minmax(0,1fr)_52px_40px] gap-x-2 rounded px-1.5 py-0.5 hover:bg-slate-800/70">
              <span className="truncate text-slate-300">{x.name}<span className="ml-1.5 text-[11px] text-slate-600">{x.role}</span></span>
              <span className="text-right font-mono text-slate-200">{fmtH(x.h)}</span>
              <span className="text-right font-mono text-[11px] text-slate-500">{pct(x.h, total)}%</span>
            </div>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-500">
        <span className="flex items-center gap-1"><span className="inline-block h-1.5 w-4 rounded-full bg-teal-500" />thực tế</span>
        <span className="flex items-center gap-1"><span className="inline-block h-3 w-[3px] rounded bg-slate-100" />định mức</span>
        <span>· bấm dòng nhóm để xem người</span>
      </div>
    </div>
  );
};

export function QuotaPeople({ groups, rest, total, phaseQuota, onTip }) {
  const gs = fullGroups(groups, phaseQuota, total);
  /* thang chung cho mọi thanh: lớn nhất giữa thực tế và định mức (+10%) để vạch định mức không dính mép */
  const scale = Math.max(10, ...gs.map((g) => Math.max(g.share, g.quota))) * 1.1;
  return <TableView gs={gs} rest={rest} total={total} onTip={onTip} scale={scale} />;
}
