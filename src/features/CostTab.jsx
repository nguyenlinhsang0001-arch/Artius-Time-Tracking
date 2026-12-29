/* ARTIUS TIME v13.94 — tab Chi phí, hai mục:
     · Chi phí dự án: chọn tháng → một số phí chung, tiền vào dự án / công ty chịu, bảng dự án (bấm tên để xem cách tính, thêm chi phí riêng), chốt tháng.
     · Đơn giá nhân sự: cấp bậc năng lực + đơn giá giờ (LevelBoard).
   Chỉ Admin sửa, BOD xem (nút sửa nằm trong ro-hide). Luật tính: core/overhead.js. */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Lock, LockOpen, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { dFull, fmt } from "../core/date.jsx";
import { fmtH, roleParentMap } from "../core/domain.jsx";
import { moneyText as vnd } from "../core/cost.js";
import { GROUP, closeData, fullCost, itemOn, levelOn, overheadBase, ymText } from "../core/overhead.js";
import { ConfirmDialog, Panel, btnGhost, btnPrimary, iconBtn, inputCls } from "../core/ui.jsx";
import { LevelBoard } from "./LevelBoard.jsx";
import { loadRates } from "./levelRates.js";
import { OVERHEAD_SQL_HINT, addOwn, closeMonth, delItem, fetchAllSent, isMissingOverhead, loadOverheads, reopenMonth, setFee, unsentOf } from "./overheadStore.js";

const digits = (s) => String(s).replace(/\D/g, ""), group = (s) => (digits(s) ? Number(digits(s)).toLocaleString("vi-VN") : "");
const num = (x, d = 1) => x.toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d }), mil = (x) => num(x / 1e6), hrs = (x) => x.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const Seg = ({ label, list, value, onPick }) => (
  <div role="group" aria-label={label} className="inline-flex rounded-lg bg-slate-800/70 p-1">
    {list.map(([k, n]) => <button key={k} aria-pressed={value === k} onClick={() => onPick(k)} className={`h-9 whitespace-nowrap rounded-md px-3 text-[13px] ${value === k ? "bg-slate-900 text-teal-300" : "text-slate-400 hover:text-slate-200"}`}>{n}</button>)}
  </div>
);
const amber = "rounded-md border border-amber-900 bg-amber-950/40 px-3 py-2 text-sm text-amber-300";
const th = "whitespace-nowrap px-2 py-2 text-right text-xs font-medium text-slate-500", td = "whitespace-nowrap px-2 py-2 text-right font-mono";

/* cách tính của một dự án + chi phí riêng */
function Detail({ p, m, items, canEdit, onAdd, onDel, busy }) {
  const [n, setN] = useState(""), [a, setA] = useState("");
  const add = async (e) => { e.preventDefault(); if (await onAdd(p.id, n.trim(), Number(digits(a)))) { setN(""); setA(""); } };
  return (
    <div className="space-y-2 rounded-lg bg-slate-800/50 p-3 text-left text-sm text-slate-300">
      <div>Nhân công {vnd(p.sum.d)} đ + phí chung {vnd(p.sum.v)} đ{p.sum.o > 0 && ` + chi phí riêng ${vnd(p.sum.o)} đ`} = <span className="font-semibold text-slate-50">{vnd(p.sum.t)} đ</span></div>
      {m && p.sum.v > 0 && <div className="text-xs text-slate-500">Phí chung: {hrs(p.list[0].gh)} giờ dự án + {hrs(p.sum.ph)} giờ phối hợp, chiếm {num(p.list[0].pt * 100)}% của {mil(m.fee - m.co)} triệu vào dự án.{p.sum.h - p.list[0].gh > 0.01 && ` Còn ${hrs(p.sum.h - p.list[0].gh)} giờ chưa dùng để chia phí chung.`}</div>}
      {items.map((x) => (
        <div key={x.id} className="flex flex-wrap items-center gap-x-3 text-xs text-slate-400"><span>{x.name}</span><span className="font-mono">{vnd(Number(x.amount))} đ</span><span>{ymText(x.from_ym)}</span>
          {canEdit && <button onClick={() => onDel(x)} aria-label={`Xoá ${x.name}`} title="Xoá" className={`ro-hide ${iconBtn} hover:text-rose-300`}><Trash2 size={14} /></button>}</div>))}
      {canEdit && <form onSubmit={add} className="ro-hide grid gap-2 md:grid-cols-[1fr_180px_auto]">
        <input value={n} onChange={(e) => setN(e.target.value)} maxLength={120} placeholder="Chi phí riêng, ví dụ: Đi khảo sát" aria-label="Tên chi phí riêng" className={inputCls} />
        <input value={a} onChange={(e) => setA(group(e.target.value))} inputMode="numeric" placeholder="Số tiền (đ)" aria-label="Số tiền chi phí riêng" className={`font-mono ${inputCls}`} />
        <button disabled={busy} className={`${btnGhost} disabled:opacity-60`}><Plus size={14} /> Thêm</button>
      </form>}
    </div>
  );
}

export function CostTab({ cfg, saveCfg, flash }) {
  const thisYm = fmt(new Date()).slice(0, 7);
  const [tab, setTab] = useState("cost"), [ym, setYm] = useState(thisYm), [span, setSpan] = useState("m"), [all, setAll] = useState(false), [openId, setOpenId] = useState("");
  const [oh, setOh] = useState(null), [src, setSrc] = useState(null), [err, setErr] = useState("");
  const [f, setF] = useState(null), [busy, setBusy] = useState(false), [ask, setAsk] = useState(null);
  const fetchAll = useCallback(async () => { const [o, rows, rates] = await Promise.all([loadOverheads(), fetchAllSent(), loadRates()]); return { o, src: { rows, rates } }; }, []);
  const load = useCallback(async () => {
    try { const x = await fetchAll(); setErr(x.o.old ? OVERHEAD_SQL_HINT : ""); setOh(x.o); setSrc(x.src); }
    catch (e) { setErr(`Chưa đọc được: ${e?.message || e}`); }
  }, [fetchAll]);
  useEffect(() => { load(); }, [load]);
  const act = async (what, ok, run) => {
    setBusy(true);
    try { await run(); await load(); flash(ok); return true; }
    catch (e) { flash(isMissingOverhead(e) ? OVERHEAD_SQL_HINT : `${what}: ${e?.message || e}`, "err"); return false; }
    finally { setBusy(false); }
  };

  const base = useMemo(() => (src && oh ? overheadBase({ cfg, ...src, ...oh }) : null), [cfg, src, oh]);
  const pName = useCallback((id) => { const p = (cfg.projects || []).find((x) => x.id === id); return p ? [p.code, p.name].filter(Boolean).join(" · ") : "(dự án đã xoá)"; }, [cfg.projects]);
  const yms = useMemo(() => { const l = (base?.list || []).map((m) => m.ym).filter((x) => x <= thisYm); return l.includes(thisYm) ? l : [...l, thisYm]; }, [base, thisYm]);
  const at = Math.max(0, yms.indexOf(ym)), M = base?.months[ym], amount = Number(levelOn(oh?.levels || [], ym)?.amount || 0), locked = !!M?.closed;
  const go = (d) => { setYm(yms[at + d]); setF(null); };
  const projs = useMemo(() => (base ? Object.keys(base.projs).map((id) => ({ id, name: pName(id), ...fullCost(id, base, { ym: span === "m" ? ym : "" }) })).filter((p) => p.list.length).sort((a, b) => b.sum.t - a.sum.t) : []), [base, pName, span, ym]);
  const total = projs.reduce((a, p) => { for (const k in a) a[k] += p.sum[k]; return a; }, { h: 0, d: 0, v: 0, o: 0, t: 0 }), shown = all ? projs : projs.slice(0, 10), max = projs[0]?.sum.t || 1;

  const saveFee = async (e) => {
    e.preventDefault(); const a = Number(digits(f.amount));
    if (!(a > 0)) return flash("Nhập phí chung mỗi tháng.", "err");
    const start = [yms[0], ...oh.levels.map((x) => x.from_ym)].sort()[0];   // "mọi tháng chưa chốt": áp dụng từ đầu; tháng đã chốt vẫn giữ số trong bản chốt
    if (await act("Chưa lưu được", "Đã lưu phí chung.", () => setFee(f.scope === "all" ? start : ym, a))) setF(null);
    return undefined;
  };
  const add = async (project_id, name, a) => {
    if (!name || !(a > 0)) { flash("Nhập tên và số tiền của chi phí riêng.", "err"); return false; }
    return act("Chưa thêm được", "Đã thêm chi phí riêng.", () => addOwn({ project_id, name, amount: a, ym }));
  };
  const del = (x) => setAsk({ title: "Xoá chi phí riêng?", desc: `"${x.name}" · ${vnd(Number(x.amount))} đ`, run: () => act("Chưa xoá được", "Đã xoá chi phí riêng.", () => delItem(x.id)) });
  /* chốt: đọc lại dữ liệu mới nhất rồi mới tính, không dùng số đang hiện (có thể đã cũ) */
  const askClose = async () => {
    setBusy(true);
    try {
      const [x, un] = await Promise.all([fetchAll(), unsentOf(ym)]), b = overheadBase({ cfg, ...x.src, ...x.o }), m = b.months[ym];
      setOh(x.o); setSrc(x.src);
      if (!m || m.closed) return flash("Tháng này đã chốt.", "err");
      if (!(m.fee > 0)) return flash("Tháng này chưa có phí chung nên chưa chốt được.", "err");
      if (Math.abs(m.gap) > 1) return flash("Số phân bổ đang lệch nên chưa chốt được.", "err");
      const h = un.reduce((a, r) => a + Number(r.gio), 0), warn = [h > 0 && `Còn ${fmtH(h)} h của ${new Set(un.map((r) => r.emp_id)).size} người đã chấm nhưng chưa gửi, sẽ không được tính.`, m.miss > 0 && `${fmtH(m.miss)} h chưa có cấp hoặc đơn giá.`].filter(Boolean);
      setAsk({ title: `Chốt tháng ${ymText(ym)}?`, label: "Chốt tháng", tone: "primary", desc: `${warn.join(" ")} Sau khi chốt, sửa phí, đơn giá hoặc gửi giờ trễ không làm đổi số của tháng này.`.trim(),
        run: () => act("Chưa chốt được", `Đã chốt tháng ${ymText(ym)}.`, () => closeMonth(ym, closeData(b, ym))) });
    } catch (e) { flash(`Chưa chốt được: ${e?.message || e}`, "err"); } finally { setBusy(false); }
    return undefined;
  };
  const askReopen = () => setAsk({ title: `Mở chốt tháng ${ymText(ym)}?`, label: "Mở chốt", tone: "primary", desc: "Số của tháng này sẽ tính lại theo phí, đơn giá và giờ hiện tại, có thể khác báo cáo đã xuất. App ghi lại ai mở chốt.",
    run: () => act("Chưa mở được", `Đã mở chốt tháng ${ymText(ym)}.`, () => reopenMonth(ym)) });

  const parentMap = useMemo(() => roleParentMap(cfg), [cfg]);
  const into = M ? M.fee - M.co : 0, pct = M?.fee ? Math.round((into / M.fee) * 100) : 0, cut = M && M.part < 0.9995 && M.from;
  return (
    <div className="space-y-3 md:space-y-4">
      <Seg label="Mục của tab Chi phí" value={tab} onPick={setTab} list={[["cost", "Chi phí dự án"], ["rate", "Đơn giá nhân sự"]]} />
      {tab === "rate" && <LevelBoard cfg={cfg} saveCfg={saveCfg} flash={flash} roles={cfg.roles || []} parentMap={parentMap} onChanged={load} />}
      {tab === "cost" && err && <div className={amber}>{err}</div>}
      {tab === "cost" && !base && !err && <div className="py-6 text-sm text-slate-500">Đang tải…</div>}
      {tab === "cost" && base && <>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => go(-1)} disabled={at === 0} aria-label="Tháng trước" className={`${iconBtn} !h-11 !w-11 disabled:opacity-40`}><ChevronLeft size={18} /></button>
          <div aria-live="polite" className="min-w-[150px] text-center text-lg font-semibold text-slate-50">Tháng {ymText(ym)}</div>
          <button onClick={() => go(1)} disabled={at === yms.length - 1} aria-label="Tháng sau" className={`${iconBtn} !h-11 !w-11 disabled:opacity-40`}><ChevronRight size={18} /></button>
          <span className={`rounded-full bg-slate-800 px-3 py-1 text-xs ${locked ? "text-teal-300" : "text-amber-300"}`}>{locked ? "Đã chốt" : ym === thisYm ? "Đang chạy" : "Chưa chốt"}</span>
          {!oh.old && ym < thisYm && (locked
            ? <button onClick={askReopen} disabled={busy} className={`ro-hide ml-auto ${btnGhost}`}><LockOpen size={14} /> Mở chốt</button>
            : <button onClick={askClose} disabled={busy} className={`ro-hide ml-auto ${btnPrimary} disabled:opacity-60`}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />} Chốt tháng {ymText(ym)}</button>)}
        </div>
        {M && Math.abs(M.gap) > 1 && <div className="rounded-md border border-rose-900 bg-rose-950/40 px-3 py-2 text-sm text-rose-300">Lệch số: phần dự án + phần công ty chịu không bằng phí chung của tháng. Chưa dùng số tháng này.</div>}
        {M?.other > 0 && <div className={amber}>{fmtH(M.other)} h của người ngoài phòng {GROUP.depts.join(", ")} không gánh phí chung này.</div>}
        {M?.miss > 0 && <div className={amber}>{fmtH(M.miss)} h chưa có cấp hoặc đơn giá nên chưa tính tiền.</div>}
        {Math.abs(M?.late || 0) > 0.01 && <div className={amber}>{fmtH(M.late)} h thay đổi sau khi chốt, chưa tính vào tháng này.</div>}

        <div className="grid gap-3 md:grid-cols-[5fr_7fr] md:gap-4">
          <Panel title="Phí chung mỗi tháng" sub={`Nhóm ${GROUP.name}`}>
            {f ? <form onSubmit={saveFee} className="ro-hide">
              <label htmlFor="oh-amount" className="mb-1 block text-xs text-slate-500">Số tiền mỗi tháng (đ)</label>
              <input id="oh-amount" autoFocus inputMode="numeric" placeholder="150.000.000" value={f.amount} onChange={(e) => { const v = group(e.target.value); setF((x) => ({ ...x, amount: v })); }} className={`font-mono ${inputCls}`} />
              <div className="my-2">{[["on", `Từ tháng ${ymText(ym)} trở đi`], ["all", "Mọi tháng chưa chốt"]].map(([k, n]) => (
                <label key={k} className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-sm text-slate-300"><input type="radio" name="oh-scope" checked={f.scope === k} onChange={() => setF((x) => ({ ...x, scope: k }))} className="h-4 w-4 accent-teal-500" />{n}</label>))}</div>
              <div className="mb-3 text-xs text-slate-500">Không nhập lương, thưởng, bảo hiểm của người đã chấm công trên app: đã nằm trong đơn giá nhân sự.</div>
              <div className="flex gap-2"><button type="button" onClick={() => setF(null)} className={btnGhost}>Huỷ</button><button disabled={busy} className={`${btnPrimary} disabled:opacity-60`}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Lưu</button></div>
            </form> : <>
              <div className="font-mono text-2xl font-semibold text-slate-50 md:text-3xl">{locked ? vnd(M.amount ?? M.fee) : amount ? vnd(amount) : "Chưa nhập"}{(locked || amount > 0) && " đ"}</div>
              <div className="mt-1 text-xs text-slate-500">Mặt bằng, điện, phần mềm, quản lý… Tháng sau tự dùng lại số này.</div>
              {!locked && <button onClick={() => setF({ amount: amount ? group(amount) : "", scope: "on" })} className={`ro-hide mt-3 ${btnGhost}`}><Pencil size={14} /> {amount ? "Sửa số tiền" : "Nhập phí chung"}</button>}
            </>}
          </Panel>
          <Panel title="Tiền đi đâu?">
            {M?.fee > 0 ? <>
              <div className="flex h-10 gap-0.5 overflow-hidden rounded-lg text-[13px] font-semibold text-white"><div className="flex items-center overflow-hidden whitespace-nowrap px-3" style={{ width: `${pct}%`, background: "#0d9488" }}>{pct >= 30 ? "Vào dự án " : ""}{pct}%</div><div className="flex flex-1 items-center overflow-hidden px-3" style={{ background: "#64748b" }}>{pct <= 90 ? `${100 - pct}%` : ""}</div></div>
              <div className="mt-3 flex flex-wrap gap-x-8 gap-y-2">{[["Vào dự án", into, "#0d9488"], ["Công ty chịu", M.co, "#64748b"]].map(([n, v, c]) => (
                <div key={n}><div className="flex items-center gap-1.5 text-xs text-slate-500"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{n}</div><div className="font-mono text-lg font-semibold text-slate-50">{mil(v)} triệu</div></div>))}</div>
              <div className="mt-2 text-xs text-slate-500">{cut && `Mới tính ${mil(M.fee)} triệu cho phần có dữ liệu ${M.from.slice(8)} – ${M.to.slice(8)}/${M.to.slice(5, 7)}. `}Công ty chịu phần ứng với {hrs(M.offH)} giờ ngoài dự án (phép, trống việc, đào tạo, việc chung){M.hol > 0 && ` và ${M.hol} ngày lễ`}.</div>
            </> : <div className="text-sm text-slate-500">{amount ? "Tháng này chưa có dữ liệu để tính." : "Nhập phí chung để xem phân bổ."}</div>}
          </Panel>
        </div>

        <Panel title={`Chi phí từng dự án (${projs.length})`} sub="Đơn vị: triệu đồng. Bấm tên dự án để xem cách tính.">
          <div className="mb-2"><Seg label="Khoảng thời gian" value={span} onPick={setSpan} list={[["m", "Tháng này"], ["a", base.first ? `Từ ${dFull(base.first)}` : "Tất cả"]]} /></div>
          {!src.rates.length && <div className="mb-2 text-xs text-amber-300">Chưa có đơn giá nhân sự nên chưa có tiền nhân công.</div>}
          {!projs.length ? <div className="text-sm text-slate-500">Chưa có giờ dự án đã gửi trong tháng này.</div> : <table className="w-full text-[13px] text-slate-300">
            <thead><tr className="border-b border-slate-700"><th className={`${th} !pl-0 !text-left`}>Dự án</th><th className={`${th} hidden md:table-cell`}>Giờ</th><th className={`${th} !whitespace-normal`}>Nhân công</th><th className={`${th} !whitespace-normal`}>Phí chung</th><th className={`${th} !pr-0`}>Tổng</th></tr></thead>
            <tbody>{shown.map((p) => (
              <React.Fragment key={p.id}>
                <tr className="border-b border-slate-800"><td className="py-1 pr-2"><button aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? "" : p.id)} className="min-h-[40px] w-full text-left text-slate-100 hover:text-teal-300">{p.name}
                  <span className="mt-1 flex h-1 overflow-hidden rounded-full" style={{ width: `calc(min(280px, 100%) * ${(p.sum.t / max).toFixed(3)})` }}><span style={{ flex: p.sum.d, background: "#0d9488" }} /><span style={{ flex: p.sum.v + p.sum.o, background: "#c8963e" }} /></span></button></td>
                  <td className={`${td} hidden md:table-cell`}>{hrs(p.sum.h)}</td><td className={td}>{mil(p.sum.d)}</td><td className={td}>{mil(p.sum.v + p.sum.o)}{p.sum.o > 0 && <div className="font-sans text-[11px] text-slate-500">gồm riêng {mil(p.sum.o)}</div>}</td><td className={`${td} !pr-0 font-semibold text-slate-50`}>{mil(p.sum.t)}</td></tr>
                {openId === p.id && <tr className="border-b border-slate-800"><td colSpan={5} className="py-2"><Detail p={p} m={span === "m" ? M : null} items={oh.items.filter((x) => x.project_id === p.id && (span === "a" || itemOn(x, ym)))} canEdit={span === "m" && !locked && !oh.old} onAdd={add} onDel={del} busy={busy} /></td></tr>}
              </React.Fragment>))}
              <tr className="font-semibold text-slate-50"><td className="py-2.5">Tổng</td><td className={`${td} hidden md:table-cell`}>{hrs(total.h)}</td><td className={td}>{mil(total.d)}</td><td className={td}>{mil(total.v + total.o)}</td><td className={`${td} !pr-0`}>{mil(total.t)}</td></tr>
            </tbody></table>}
          {projs.length > 10 && <button onClick={() => setAll(!all)} className={`mt-2 ${btnGhost}`}>{all ? "Thu gọn" : `Xem cả ${projs.length} dự án`}</button>}
          <div className="mt-3 text-xs text-slate-500">Phần phí chung vào dự án chia theo giờ dự án + giờ phối hợp. Giờ phối hợp là giờ của dự án trong tuần trừ giờ của người làm nhiều nhất; một người làm thì bằng 0.</div>
        </Panel>
      </>}
      <ConfirmDialog open={!!ask} title={ask?.title} desc={ask?.desc} confirmLabel={ask?.label || "Xoá"} cancelLabel="Huỷ" tone={ask?.tone || "danger"} onConfirm={() => { const r = ask.run; setAsk(null); r(); }} onCancel={() => setAsk(null)} />
    </div>
  );
}
