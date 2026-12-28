/* ARTIUS TIME v13.90 — tab Chi phí: nhập phí chung mỗi tháng, xem phân bổ theo tháng, chi phí đầy đủ của từng dự án; cấp bậc năng lực + đơn giá giờ (LevelBoard).
   Chỉ Admin sửa, BOD xem (nút sửa nằm trong ro-hide). Luật tính: core/overhead.js. */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Save, Trash2 } from "lucide-react";
import { fmt } from "../core/date.jsx";
import { fmtH, roleParentMap } from "../core/domain.jsx";
import { moneyText as vnd } from "../core/cost.js";
import { FULL_PARTS, fullCost, overheadBase, ymText } from "../core/overhead.js";
import { ConfirmDialog, Panel, btnPrimary, iconBtn, inputCls } from "../core/ui.jsx";
import { LevelBoard } from "./LevelBoard.jsx";
import { loadRates } from "./levelRates.js";
import { OVERHEAD_SQL_HINT, delOverhead, fetchAllSent, isMissingOverhead, loadOverheads, setOverhead } from "./overheadStore.js";

const digits = (s) => String(s).replace(/\D/g, ""), group = (s) => (digits(s) ? Number(digits(s)).toLocaleString("vi-VN") : "");
const ymFrom = (s) => { const m = /^(\d{1,2})\s*[/-]\s*(20\d\d)$/.exec(s.trim()); return m && +m[1] >= 1 && +m[1] <= 12 ? `${m[2]}-${m[1].padStart(2, "0")}` : null; };
const TH = ({ children, l }) => <th className={`whitespace-nowrap px-2 py-2 font-medium ${l ? "text-left" : "text-right"}`}>{children}</th>;
const TD = ({ children, l, b }) => <td className={`px-2 py-2 ${l ? "min-w-[150px] text-left" : "whitespace-nowrap text-right font-mono"} ${b ? "text-slate-50" : ""}`}>{children}</td>;
const pct = (x) => `${(x * 100).toFixed(1).replace(".", ",")}%`;

export function CostTab({ cfg, saveCfg, flash }) {
  const [list, setList] = useState(null), [src, setSrc] = useState(null), [err, setErr] = useState("");
  const [f, setF] = useState({ amount: "", headcount: "", from: "" }), [busy, setBusy] = useState(false), [del, setDel] = useState(null), [openId, setOpenId] = useState("");
  const load = useCallback(async () => {
    try {
      const o = await loadOverheads(); setErr(""); setList(o);
      const last = o[o.length - 1];
      setF((x) => (x.amount || x.headcount ? x : { amount: last ? group(last.amount) : "", headcount: last ? String(last.headcount) : "", from: ymText(last ? last.from_ym : fmt(new Date()).slice(0, 7)) }));
      const [rows, rates] = await Promise.all([fetchAllSent(), loadRates()]); setSrc({ rows, rates });
    } catch (e) { setErr(isMissingOverhead(e) ? OVERHEAD_SQL_HINT : `Chưa đọc được: ${e?.message || e}`); setList((x) => x || []); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const ym = ymFrom(f.from), a = Number(digits(f.amount)), n = Number(digits(f.headcount));
    if (!(a > 0)) return flash("Nhập phí chung mỗi tháng.", "err");
    if (!(n > 0)) return flash("Nhập tổng nhân sự trực tiếp của công ty.", "err");
    if (!ym) return flash("Tháng áp dụng ghi dạng 10/2026.", "err");
    setBusy(true);
    try { await setOverhead(ym, a, n, ""); await load(); flash(`Đã lưu phí chung áp dụng từ ${ymText(ym)}.`); }
    catch (e) { flash(isMissingOverhead(e) ? OVERHEAD_SQL_HINT : `Chưa lưu được: ${e?.message || e}`, "err"); }
    finally { setBusy(false); }
  };
  const remove = async () => { const x = del; setDel(null); try { await delOverhead(x.id); await load(); flash("Đã xoá mức phí chung."); } catch (e) { flash(`Chưa xoá được: ${e?.message || e}`, "err"); } };

  const parentMap = useMemo(() => roleParentMap(cfg), [cfg]);
  const view = useMemo(() => {
    if (!src || !list?.length || !src.rates.length) return null;
    const base = overheadBase({ cfg, rows: src.rows, rates: src.rates, overheads: list }), P = new Map((cfg.projects || []).map((p) => [p.id, p]));
    const projs = Object.entries(base.projs).map(([id, m]) => ({ id, name: P.get(id) ? [P.get(id).code, P.get(id).name].filter(Boolean).join(" · ") : "(dự án đã xoá)", ...fullCost(m, base) })).sort((a, b) => b.sum.t - a.sum.t);
    const total = projs.reduce((a, p) => { for (const k in a) a[k] += p.sum[k]; return a; }, { h: 0, d: 0, v: 0, t: 0 });
    return { base, projs, total, miss: base.list.reduce((a, m) => a + m.miss, 0) };
  }, [cfg, src, list]);
  const sums = view ? view.base.list.reduce((a, m) => ({ H: a.H + m.H, fee: a.fee + m.fee, off: a.off + m.off, offH: a.offH + m.offH }), { H: 0, fee: 0, off: 0, offH: 0 }) : null;

  return (
    <div className="space-y-3 md:space-y-4">
      <Panel title="Phí chung công ty" sub="Chỉ Admin sửa, BOD xem">
        {err && <div className="mb-3 rounded-md border border-amber-900 bg-amber-950/40 px-3 py-2 text-sm text-amber-300">{err}</div>}
        <div className="ro-hide">
          <div className="grid gap-3 md:grid-cols-3">
            {[["amount", "Phí chung mỗi tháng (đ)", "200.000.000"], ["headcount", "Tổng nhân sự trực tiếp (gồm Thi công, Xưởng)", "30"], ["from", "Áp dụng từ tháng", "10/2026"]].map(([k, l, ph]) => (
              <div key={k}>
                <label htmlFor={`oh-${k}`} className="mb-1 block text-xs text-slate-500">{l}</label>
                <input id={`oh-${k}`} inputMode={k === "from" ? "text" : "numeric"} placeholder={ph} value={f[k]} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: k === "amount" ? group(v) : k === "headcount" ? digits(v) : v })); }} className={`font-mono ${inputCls}`} />
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3 border-t border-slate-800 pt-3">
            <span className="text-xs text-slate-500">Không tính BOD và phòng ban phụ trợ vào số nhân sự.</span>
            <button onClick={save} disabled={busy} className={`ml-auto shrink-0 ${btnPrimary} disabled:opacity-60`}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Lưu phí chung</button>
          </div>
        </div>
        {list === null && <div className="py-2 text-sm text-slate-500">Đang tải…</div>}
        {list?.length > 0 && <div className="mt-3 divide-y divide-slate-800 border-t border-slate-800">
          {list.map((x) => (
            <div key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm text-slate-300">
              <span className="w-24">Từ {ymText(x.from_ym)}</span><span className="font-mono text-slate-100">{vnd(Number(x.amount))} đ/tháng</span><span>{x.headcount} người</span>
              <button onClick={() => setDel(x)} aria-label={`Xoá mức từ ${ymText(x.from_ym)}`} title="Xoá mức này" className={`ro-hide ml-auto ${iconBtn} hover:text-rose-300`}><Trash2 size={14} /></button>
            </div>))}
        </div>}
        {list?.length > 0 && src && !src.rates.length && <div className="mt-2 text-xs text-amber-300">Chưa có đơn giá theo cấp nên chưa tính được chi phí.</div>}
      </Panel>

      {view && <Panel title="Phân bổ theo tháng">
        {view.miss > 0 && <div className="mb-2 text-xs text-amber-300">{fmtH(view.miss)} h chưa có cấp hoặc đơn giá nên chưa tính tiền.</div>}
        <div className="overflow-x-auto"><table className="w-full text-[13px] text-slate-300">
          <thead><tr className="border-b border-slate-700 text-[11px] text-slate-500"><TH l>Tháng</TH><TH>Tính cho</TH><TH>Người chấm công</TH><TH>Giờ dự án</TH><TH>Phí chung (đ)</TH><TH>Phí chung / giờ dự án (đ)</TH><TH>Giờ ngoài dự án</TH><TH>Chi phí ngoài dự án (đ)</TH></tr></thead>
          <tbody>{view.base.list.map((m) => (
            <tr key={m.ym} className="border-b border-slate-800"><TD l>{ymText(m.ym)}</TD><TD>{m.part > 0.9995 ? "cả tháng" : m.from ? `${m.from.slice(8)} – ${m.to.slice(8)}/${m.to.slice(5, 7)}` : "chưa tính"}</TD><TD>{m.people}{m.conf ? ` / ${m.conf.headcount}` : ""}</TD><TD>{fmtH(m.H)}</TD><TD>{vnd(m.fee)}</TD><TD>{m.H ? vnd(m.fee / m.H) : "—"}</TD><TD>{fmtH(m.offH)}</TD><TD>{vnd(m.off)}</TD></tr>))}
            <tr className="font-medium"><TD l b>Tổng</TD><TD /><TD /><TD b>{fmtH(sums.H)}</TD><TD b>{vnd(sums.fee)}</TD><TD b>{sums.H ? vnd(sums.fee / sums.H) : "—"}</TD><TD b>{fmtH(sums.offH)}</TD><TD b>{vnd(sums.off)}</TD></tr>
          </tbody></table></div>
        <div className="mt-2 text-xs text-slate-500">Chi phí ngoài dự án không bổ vào dự án. Không gồm nghỉ không lương.</div>
      </Panel>}

      {view && <Panel title={`Chi phí đầy đủ theo dự án (${view.projs.length})`}>
        <div className="overflow-x-auto"><table className="w-full text-[13px] text-slate-300">
          <thead><tr className="border-b border-slate-700 text-[11px] text-slate-500"><TH l>Dự án</TH><TH>Giờ</TH>{FULL_PARTS.map(([k, n]) => <TH key={k}>{n}</TH>)}<TH>Chi phí đầy đủ (đ)</TH><TH>Đầy đủ / giờ</TH></tr></thead>
          <tbody>{view.projs.map((p) => (
            <React.Fragment key={p.id}>
              <tr className={`border-b border-slate-800 ${openId === p.id ? "bg-slate-800/50" : ""}`}>
                <TD l><button aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? "" : p.id)} className="text-left text-slate-100 hover:text-teal-300">{p.name}</button></TD>
                <TD>{fmtH(p.sum.h)}</TD>{FULL_PARTS.map(([k]) => <TD key={k}>{vnd(p.sum[k])}</TD>)}<TD b>{vnd(p.sum.t)}</TD><TD>{vnd(p.sum.t / p.sum.h)}</TD></tr>
              {openId === p.id && p.list.map((x) => (
                <tr key={x.ym} className="border-b border-slate-800/60 bg-slate-800/30 text-xs text-slate-400"><TD l>{ymText(x.ym)} · {pct(x.share)} giờ dự án của tháng</TD><TD>{fmtH(x.h)}</TD>{FULL_PARTS.map(([k]) => <TD key={k}>{vnd(x[k])}</TD>)}<TD>{vnd(x.t)}</TD><TD>{vnd(x.t / x.h)}</TD></tr>))}
            </React.Fragment>))}
            <tr className="font-medium"><TD l b>Tổng</TD><TD b>{fmtH(view.total.h)}</TD>{FULL_PARTS.map(([k]) => <TD key={k} b>{vnd(view.total[k])}</TD>)}<TD b>{vnd(view.total.t)}</TD><TD b>{vnd(view.total.t / view.total.h)}</TD></tr>
          </tbody></table></div>
      </Panel>}
      <LevelBoard cfg={cfg} saveCfg={saveCfg} flash={flash} roles={cfg.roles || []} parentMap={parentMap} onChanged={load} />
      <ConfirmDialog open={!!del} title="Xoá mức phí chung?" desc={del ? `Mức từ ${ymText(del.from_ym)} sẽ bị xoá. Các tháng đó dùng mức liền trước, không có thì không tính phí chung.` : ""} onConfirm={remove} onCancel={() => setDel(null)} />
    </div>
  );
}
