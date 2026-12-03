/* ARTIUS TIME v13.80 — Kế hoạch › Lịch sử: các lần đổi · so sánh hai bản · xếp hạng dự án đổi nhiều nhất.
   CHỈ ĐỌC. Dữ liệu: bảng artius_plan_rev (v13.78) — Admin, BOD, Trưởng phòng đọc được.
   Lịch sử chỉ có từ lúc chạy SQL v13.78 (+ các bản chốt cũ); lần sửa trước đó không còn dấu vết. */
import React, { useEffect, useMemo, useState } from "react";
import { Download, History } from "lucide-react";
import { CTRL, btnGhost } from "../../core/ui.jsx";
import {
  compareGrid, currentOfYear, describeRev, f2, periodLabel, periodsOf, ranking, slotLabel, versionsOf, whenText,
} from "./planHistory.js";

const seg = (on) => `${CTRL} whitespace-nowrap rounded-lg px-4 text-[13px] ${on ? "bg-teal-950 text-teal-300" : "text-slate-400 hover:text-slate-200"}`;
const sel = "h-11 max-w-full rounded-md border border-slate-700 bg-slate-900 px-2 text-sm text-slate-100";
const roleName = (r) => r;

export function PlanHistory({ revs, err, projects, plan, start, years, focusPid, onFocus, onExport }) {
  const [view, setView] = useState(focusPid ? "log" : "rank");
  const pname = useMemo(() => {
    const m = new Map(projects.map((p) => [p.id, `${p.name}${p.code ? ` · ${p.code}` : ""}`]));
    return (pid) => m.get(pid) || `${pid} (dự án đã xoá)`;
  }, [projects]);
  /* dự án có lịch sử, dự án nhiều lần sửa nhất lên đầu */
  const pids = useMemo(() => {
    const n = new Map();
    for (const r of revs || []) n.set(r.project_id, (n.get(r.project_id) || 0) + (r.kind === "edit" ? 1 : 0));
    return [...n.keys()].sort((a, b) => n.get(b) - n.get(a) || pname(a).localeCompare(pname(b), "vi"));
  }, [revs, pname]);
  const pid = focusPid && pids.includes(focusPid) ? focusPid : pids[0] || "";
  useEffect(() => { if (focusPid) setView((v) => (v === "rank" ? "log" : v)); }, [focusPid]);

  if (err) return <div className="m-3 rounded-lg border border-amber-900 bg-amber-950/40 px-4 py-3 text-sm text-amber-200 md:m-4">{err}</div>;
  if (!revs) return <div className="px-4 py-10 text-sm text-slate-500">Đang tải lịch sử…</div>;

  const head = (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-2.5 md:px-4">
      <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1">
        <button onClick={() => setView("log")} className={seg(view === "log")}>Các lần đổi</button>
        <button onClick={() => setView("cmp")} className={seg(view === "cmp")}>So sánh hai bản</button>
        <button onClick={() => setView("rank")} className={seg(view === "rank")}>Xếp hạng</button>
      </div>
      {view !== "rank" && pids.length > 0 && (
        <select value={pid} onChange={(e) => onFocus(e.target.value)} aria-label="Chọn dự án" className={`${sel} sm:w-72`}>
          {pids.map((x) => <option key={x} value={x}>{pname(x)}</option>)}
        </select>
      )}
      <button onClick={onExport} disabled={!revs.length} className={`sm:ml-auto ${btnGhost} disabled:opacity-40`}
        title="Xuất danh sách các lần đổi và bảng xếp hạng"><Download size={15} /> Xuất Excel lịch sử</button>
    </div>
  );
  const note = (
    <div className="px-3 pt-2 text-[11.5px] text-slate-500 md:px-4">
      Lịch sử có từ lúc bật ghi lịch sử (v13.78) và các bản chốt cũ; lần sửa trước đó không còn dấu vết.
      Sửa liên tục của cùng một người, cùng dự án trong 30 phút gộp thành một lần. Đơn vị: tuần-người (số người × 1 tuần).
    </div>
  );
  if (!revs.length) return <>{head}{note}<div className="px-4 py-10 text-sm text-slate-500">Chưa có lần đổi kế hoạch nào được ghi lại.</div></>;

  return (
    <>
      {head}{note}
      {view === "log" && <RevLog revs={revs} pid={pid} />}
      {view === "cmp" && <Compare revs={revs} pid={pid} plan={plan} start={start} years={years} />}
      {view === "rank" && <Rank revs={revs} pname={pname} onOpen={(x) => { onFocus(x); setView("log"); }} />}
    </>
  );
}

/* ---------- các lần đổi của một dự án ---------- */
function RevLog({ revs, pid }) {
  const mine = useMemo(() => revs.filter((r) => r.project_id === pid)
    .sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)) || b.id - a.id), [revs, pid]);
  const nEdit = mine.filter((r) => r.kind === "edit").length;
  return (
    <div className="p-3 md:p-4">
      <div className="mb-3 text-sm text-slate-300"><b className="text-amber-400">{nEdit}</b> lần sửa{mine.length > nEdit ? ` · ${mine.length - nEdit} bản chốt` : ""} — mới nhất ở trên.</div>
      <ol className="ml-1.5 space-y-3 border-l-2 border-slate-800 pl-4">
        {mine.map((r) => {
          const d = describeRev(r, roleName);
          const merged = r.kind === "edit" && r.started_at && new Date(r.changed_at) - new Date(r.started_at) > 60000;
          return (
            <li key={r.id} className="relative">
              <span className={`absolute -left-[23px] top-1.5 h-2.5 w-2.5 rounded-full ${r.kind === "snapshot" ? "bg-sky-500" : "bg-amber-500"}`} />
              <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                <b className="text-slate-100">{r.kind === "snapshot" ? `Chốt bản ${r.label || ""}` : r.changed_by_name || "(không rõ)"}</b>
                <span className="font-mono text-[12px] text-slate-500">{whenText(r.changed_at)}</span>
                {merged && <span className="text-[11px] text-slate-600">gộp các lần sửa từ {whenText(r.started_at).slice(11)}</span>}
                <span className="text-[11px] text-slate-600">năm {r.year}</span>
                {d.vol > 0 && <span className="text-[11.5px] text-slate-400">· đổi {f2(d.vol)} tuần-người{Math.abs(d.delta) > 1e-6 ? `, tổng ${d.delta > 0 ? "+" : "−"}${f2(Math.abs(d.delta))}` : ""}</span>}
              </div>
              <div className="mt-0.5 space-y-0.5 font-mono text-[12px]">
                {d.parts.length ? d.parts.map((p) => (
                  <div key={p.role} className={p.c.kind === "shift" ? "text-amber-300" : p.c.kind === "add" ? "text-emerald-400" : p.c.kind === "cut" ? "text-rose-400" : "text-slate-300"}>{p.text}</div>
                )) : <div className="text-slate-600">Không khác bản trước.</div>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ---------- so sánh hai bản ---------- */
function Compare({ revs, pid, plan, start, years }) {
  const ys = useMemo(() => [...new Set(revs.filter((r) => r.project_id === pid).map((r) => r.year))].sort((a, b) => b - a), [revs, pid]);
  const [year, setYear] = useState(ys[0]);
  useEffect(() => { if (!ys.includes(year)) setYear(ys[0]); }, [ys, year]);
  const cur = useMemo(() => (years.includes(year) ? currentOfYear(plan, pid, year, start) : null), [plan, pid, year, start, years]);
  const vers = useMemo(() => versionsOf(revs, pid, year, cur), [revs, pid, year, cur]);
  const same = (x, y) => JSON.stringify(x || {}) === JSON.stringify(y || {});
  const defA = (vers.find((v) => v.key !== "now" && !same(v.data, cur)) || vers[1] || vers[0])?.key;
  const [ka, setKa] = useState(defA), [kb, setKb] = useState(vers[0]?.key);
  useEffect(() => { setKa(defA); setKb(vers[0]?.key); }, [pid, year]);   // eslint-disable-line react-hooks/exhaustive-deps
  const A = vers.find((v) => v.key === ka) || vers[1] || vers[0];
  const B = vers.find((v) => v.key === kb) || vers[0];
  if (!A || !B) return <div className="px-4 py-10 text-sm text-slate-500">Dự án này chưa có bản nào để so.</div>;
  const g = compareGrid(A.data, B.data);
  const d = describeRev({ before: A.data, after: B.data }, roleName);
  const cellCls = (c) => (c.d > 1e-6 ? "bg-emerald-900/70 text-emerald-100" : c.d < -1e-6 ? "bg-rose-900/70 text-rose-100" : c.b ? "bg-slate-800/70 text-slate-200" : "bg-slate-900 text-slate-700");
  return (
    <div className="space-y-3 p-3 md:p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
        {ys.length > 1 && <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={sel} aria-label="Năm">{ys.map((y) => <option key={y} value={y}>Năm {y}</option>)}</select>}
        <span>So</span>
        <select value={A.key} onChange={(e) => setKa(e.target.value)} className={`${sel} sm:w-80`} aria-label="Bản trước">{vers.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}</select>
        <span>với</span>
        <select value={B.key} onChange={(e) => setKb(e.target.value)} className={`${sel} sm:w-80`} aria-label="Bản sau">{vers.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}</select>
        <button onClick={() => { setKa(B.key); setKb(A.key); }} className={btnGhost} title="Đổi chỗ hai bản">Đổi chỗ ⇄</button>
      </div>
      {!g.rows.length ? <div className="text-sm text-slate-500">Cả hai bản đều trống trong năm {year}.</div> : (
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-[2px] font-mono text-[12px]">
            <thead><tr>
              <th className="sticky left-0 z-10 bg-slate-950 pr-2 text-left font-sans text-[11px] font-medium text-slate-500">Vai trò</th>
              {g.cols.map((i) => <th key={i} className={`min-w-[44px] text-center text-[10.5px] font-normal ${i % 4 === 0 ? "text-slate-400" : "text-slate-600"}`}>{slotLabel(i)}</th>)}
            </tr></thead>
            <tbody>
              {g.rows.map((r) => (
                <tr key={r.role}>
                  <td className="sticky left-0 z-10 bg-slate-950 pr-2 font-sans text-[13px] text-slate-200">{r.role}</td>
                  {r.cells.map((c) => (
                    <td key={c.i} className={`h-8 rounded text-center ${cellCls(c)}`} title={`${slotLabel(c.i)}: ${f2(c.a)} → ${f2(c.b)} người`}>
                      {c.b ? f2(c.b) : "0"}{Math.abs(c.d) > 1e-6 && <span className="ml-0.5 text-[10px] opacity-80">{c.d > 0 ? "▲" : "▼"}{f2(Math.abs(c.d))}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap gap-3 text-[11.5px] text-slate-500">
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-700 align-middle" />tăng</span>
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-rose-700 align-middle" />giảm</span>
        <span>Số trong ô = bản "{B.label}"; ▲▼ = chênh so với bản "{A.label}".</span>
      </div>
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2.5">
        <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Tóm tắt thay đổi</div>
        {d.parts.length ? (
          <div className="space-y-0.5 font-mono text-[12.5px]">
            {d.parts.map((p) => <div key={p.role} className={p.c.kind === "shift" ? "text-amber-300" : p.c.kind === "add" ? "text-emerald-400" : p.c.kind === "cut" ? "text-rose-400" : "text-slate-300"}>{p.text}</div>)}
            <div className="pt-1 font-sans text-[12.5px] text-slate-300">Tổng: {Math.abs(d.delta) <= 1e-6 ? "không đổi số tuần-người" : `${d.delta > 0 ? "+" : "−"}${f2(Math.abs(d.delta))} tuần-người`} so với bản trước.</div>
          </div>
        ) : <div className="text-sm text-slate-500">Hai bản giống nhau.</div>}
      </div>
    </div>
  );
}

/* ---------- xếp hạng ---------- */
function Rank({ revs, pname, onOpen }) {
  const [by, setBy] = useState("m");
  const ps = useMemo(() => periodsOf(revs, by), [revs, by]);
  const [period, setPeriod] = useState(ps[0] || "");
  useEffect(() => { if (!ps.includes(period)) setPeriod(ps[0] || ""); }, [ps, period]);
  const rows = useMemo(() => (period ? ranking(revs, by, period) : []), [revs, by, period]);
  const top = rows[0]?.n || 1;
  return (
    <div className="p-3 md:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <b className="mr-1 text-sm text-slate-200"><History size={15} className="-mt-0.5 mr-1 inline text-amber-400" />Dự án đổi kế hoạch nhiều nhất</b>
        <select value={by} onChange={(e) => setBy(e.target.value)} className={sel} aria-label="Theo"><option value="m">Theo tháng</option><option value="q">Theo quý</option></select>
        {ps.length > 0 && <select value={period} onChange={(e) => setPeriod(e.target.value)} className={sel} aria-label="Kỳ">{ps.map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}</select>}
      </div>
      {!rows.length ? <div className="text-sm text-slate-500">Chưa có lần sửa kế hoạch nào (bản chốt không tính vào xếp hạng).</div> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-[13px]">
            <thead><tr className="border-b border-slate-800 text-left text-[11.5px] text-slate-500">
              <th className="py-1.5 pr-2 font-medium">#</th><th className="py-1.5 pr-2 font-medium">Dự án</th>
              <th className="py-1.5 pr-2 text-right font-medium">Số lần đổi</th><th className="w-[28%] py-1.5 pr-2 font-medium" />
              <th className="py-1.5 pr-2 font-medium">Ai đổi</th><th className="py-1.5 text-right font-medium">Tuần-người đổi</th>
            </tr></thead>
            <tbody>
              {rows.map((r, k) => (
                <tr key={r.pid} onClick={() => onOpen(r.pid)} className="cursor-pointer border-b border-slate-800/70 hover:bg-slate-800/50" title="Bấm để xem các lần đổi">
                  <td className="py-2 pr-2 text-slate-500">{k + 1}</td>
                  <td className="py-2 pr-2 text-slate-100">{pname(r.pid)}</td>
                  <td className="py-2 pr-2 text-right font-mono text-amber-400">{r.n}</td>
                  <td className="py-2 pr-2"><div className="h-2.5 rounded bg-teal-600" style={{ width: `${(r.n / top) * 100}%` }} /></td>
                  <td className="py-2 pr-2 text-slate-300">{r.whoText}</td>
                  <td className="py-2 text-right font-mono text-slate-200">{f2(r.vol)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-2 text-[11.5px] text-slate-500">Dự án không đổi lần nào trong kỳ thì không hiện. Bấm một dòng để xem các lần đổi.</div>
    </div>
  );
}
