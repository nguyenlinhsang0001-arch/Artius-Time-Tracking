/* ARTIUS TIME v13.87 — Bảng công › TỔNG HỢP: toàn bộ giờ đã gửi trong một màn hình.
     Giữa: dự án × nhân sự · lề phải: từng dự án theo kỳ · lề dưới: từng người theo kỳ (kỳ = tháng / quý / năm, xem hoursExport.periodsOf).
     Bấm kỳ, tên người, tên dự án hoặc một ô → cả bảng lọc theo; phần không chọn mờ đi. Dòng trên cùng ghi số giờ chính xác.
   Ô trong bảng làm tròn tới giờ cho gọn (dưới 0,5 h ghi "<1"). */
import React, { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { CTRL, btnGhost } from "../core/ui.jsx";
import { isLight } from "../core/theme.jsx";
import { OUT_ID, buildHours, fetchHours } from "./hoursExport.js";

const BLUE = "37,99,175", GREEN = "15,130,100", GRAY = "115,125,140";
const f1 = (v) => v.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const n0 = (v) => (!v ? "" : Math.round(v) || "<1");
const pLabel = (p) => (p.code ? `${p.code} ${p.name}` : p.name);

function Heat({ v, max, rgb, dim, onClick, title }) {
  const a = v ? 0.14 + 0.76 * Math.min(1, v / (max || 1)) : 0;
  return (
    <td onClick={onClick} title={title} style={v ? { background: `rgba(${rgb},${a.toFixed(2)})`, color: a > (isLight() ? 0.68 : 0.45) ? "#fff" : undefined } : undefined}
      className={`h-6 min-w-[34px] px-0.5 text-center font-mono text-[11px] text-slate-200 ${v ? "" : "bg-slate-800/40"} ${dim ? "opacity-20" : ""} ${onClick ? "cursor-pointer" : ""}`}>{n0(v)}</td>
  );
}

export function HoursOverview({ cfg, oneDept, modeSwitch, exportMenu }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const [k, setK] = useState(-1);          // kỳ đang chọn (-1 = toàn bộ)
  const [pid, setPid] = useState(null);
  const [eid, setEid] = useState(null);
  useEffect(() => {
    let alive = true; setErr(""); setRows(null);
    fetchHours(null).then((r) => alive && setRows(r)).catch((e) => alive && setErr(String(e?.message || e)));
    return () => { alive = false; };
  }, [tick]);
  const d = useMemo(() => (rows ? buildHours({ cfg, rows, onlyListed: oneDept }) : null), [rows, cfg, oneDept]);

  const bar = <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-2.5 md:px-4">{modeSwitch}<div className="w-full sm:ml-auto sm:w-auto">{exportMenu}</div></div>;
  const shell = (body) => <div className="rounded-xl border border-slate-800 bg-slate-900">{bar}{body}</div>;
  if (err) return shell(<div className="flex flex-wrap items-center gap-3 p-4 text-sm text-rose-300">Chưa tải được dữ liệu: {err}<button onClick={() => setTick((t) => t + 1)} className={btnGhost}>Tải lại</button></div>);
  if (!d) return shell(<div className="flex items-center gap-2 p-4 text-sm text-slate-400"><Loader2 size={15} className="animate-spin" /> Đang tải…</div>);
  if (!d.months.length) return shell(<div className="p-4 text-sm text-slate-500">Chưa có giờ đã gửi.</div>);

  const L = d.per.labels, S = d.per.short;
  const at = (n) => (!n ? 0 : k < 0 ? n.h : n.p[k]);                      // giờ của một nút theo kỳ đang chọn
  const P = pid ? d.projOf.get(pid) : null, E = eid ? d.empOf.get(eid) : null;
  const node = P && E ? P.people.get(eid) : P || E || d.total;            // phần đang chọn
  const rowNode = (p) => (E ? p.people.get(eid) : p), colNode = (e) => (P ? P.people.get(e.id) : e);
  const real = d.projs.filter((p) => p.id !== OUT_ID);
  const big = (list) => Math.max(1, ...list);
  const mCell = big(real.flatMap((p) => [...p.people.values()].map(at))), mRow = big(d.projs.map((p) => at(rowNode(p))));
  const mPer = big(real.flatMap((p) => rowNode(p)?.p || [])), mCol = big(d.cols.flatMap((e) => colNode(e)?.p || []));
  const outP = d.projOf.get(OUT_ID), mOut = big(outP ? [...outP.people.values()].map(at) : []), mOutP = big((outP && rowNode(outP)?.p) || []);
  const sel = pid || eid || k >= 0;
  const chip = (on) => `${CTRL} rounded-md border px-3 text-sm ${on ? "border-teal-600 bg-teal-950 text-teal-300" : "border-slate-700 text-slate-400 hover:text-slate-100"}`;
  const stick = "sticky left-0 z-10 bg-slate-900";
  const total = at(d.total), now = at(node);

  return shell(<>
    <div className="flex flex-wrap items-center gap-1.5 px-3 pt-3 md:px-4">
      {["Toàn bộ", ...S].map((x, i) => <button key={x} onClick={() => setK(i - 1)} aria-pressed={k === i - 1} className={chip(k === i - 1)}>{x}</button>)}
      {sel && <button onClick={() => { setK(-1); setPid(null); setEid(null); }} className="px-2 text-xs text-teal-400 hover:text-teal-300">Bỏ chọn</button>}
    </div>
    <div aria-live="polite" className="px-3 py-2.5 text-sm text-slate-400 md:px-4">
      <span className="font-mono text-lg font-semibold text-slate-50">{f1(now)} h</span>
      {(pid || eid) && total > 0 && <span> · {Math.round((now / total) * 100)}% tổng giờ</span>}
      <span> · {P ? pLabel(P) : `${real.length} dự án`} · {E ? `${E.name}${E.role ? ` (${E.role})` : ""}` : `${d.cols.length} nhân sự`}{k >= 0 ? ` · ${L[k]}` : ""}</span>
      {k < 0 && L.length > 1 && <span className="text-slate-500"> · {S.map((x, i) => `${x}: ${f1(node ? node.p[i] : 0)}`).join(" · ")}</span>}
    </div>
    <div className="overflow-x-auto px-3 pb-4 md:px-4">
      <table className="border-separate text-[12px]" style={{ borderSpacing: 1 }}>
        <thead>
          <tr className="align-bottom text-slate-400">
            <th className={`${stick} text-left font-normal`}>Dự án</th>
            {d.cols.map((e) => (
              <th key={e.id} className="p-0 font-normal">
                <button onClick={() => setEid(eid === e.id ? null : e.id)} aria-pressed={eid === e.id} title={`${e.name}${e.role ? ` · ${e.role}` : ""}`}
                  className={`flex w-full flex-col items-center justify-end gap-1 pb-1 hover:text-slate-100 ${eid === e.id ? "font-semibold text-teal-300" : ""}`}>
                  <span style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>{e.short}</span>
                  <span className="text-[10px] text-slate-500">{e.rid}</span>
                </button>
              </th>
            ))}
            <th className="w-2" /><th className="pb-1 text-left font-normal">Tổng giờ</th><th className="w-2" />
            {S.map((x) => <th key={x} className="px-1 pb-1 font-normal">{x}</th>)}
          </tr>
        </thead>
        <tbody>
          {d.projs.map((p) => {
            const out = p.id === OUT_ID, dim = pid && pid !== p.id, t = at(rowNode(p));
            return (
              <tr key={p.id}>
                <td className={`${stick} min-w-[150px] p-0`}>
                  <button onClick={() => setPid(pid === p.id ? null : p.id)} aria-pressed={pid === p.id}
                    className={`w-full py-0.5 pr-3 text-left leading-tight sm:whitespace-nowrap ${pid === p.id ? "font-semibold text-teal-300" : out ? "text-slate-500 hover:text-slate-100" : "text-slate-200 hover:text-slate-50"}`}>{pLabel(p)}</button>
                </td>
                {d.cols.map((e) => {
                  const v = at(p.people.get(e.id));
                  return <Heat key={e.id} v={v} max={out ? mOut : mCell} rgb={out ? GRAY : BLUE} dim={dim || (eid && eid !== e.id)} title={`${pLabel(p)} · ${e.name}: ${f1(v)} h`}
                    onClick={() => { const same = pid === p.id && eid === e.id; setPid(same ? null : p.id); setEid(same ? null : e.id); }} />;
                })}
                <td />
                <td className={`whitespace-nowrap ${dim ? "opacity-20" : ""}`}>
                  <span className="mr-1.5 inline-block h-2.5 rounded-sm align-middle" style={{ width: Math.round((t / mRow) * 70), background: `rgb(${out ? GRAY : BLUE})` }} />
                  <span className="font-mono text-[11px] font-semibold text-slate-200">{n0(t)}</span>
                </td>
                <td />
                {L.map((x, i) => <Heat key={x} v={rowNode(p)?.p[i] || 0} max={out ? mOutP : mPer} rgb={out ? GRAY : GREEN} dim={dim || (k >= 0 && k !== i)} />)}
              </tr>
            );
          })}
          <tr><td className={`${stick} pt-3 text-slate-400`}>Nhân sự theo {d.per.unit}</td></tr>
          {L.map((x, i) => (
            <tr key={x}>
              <td className={`${stick} text-slate-200`}>{x}</td>
              {d.cols.map((e) => <Heat key={e.id} v={colNode(e)?.p[i] || 0} max={mCol} rgb={GREEN} dim={(eid && eid !== e.id) || (k >= 0 && k !== i)} />)}
              <td /><td className="font-mono text-[11px] font-semibold text-slate-200">{f1((P || d.total).p[i])}</td>
            </tr>
          ))}
          <tr className="font-semibold text-slate-200">
            <td className={stick}>Tổng</td>
            {d.cols.map((e) => <td key={e.id} className="h-6 text-center font-mono text-[11px]">{n0(at(colNode(e)))}</td>)}
            <td /><td className="font-mono text-[11px]">{f1(at(P || d.total))}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </>);
}
