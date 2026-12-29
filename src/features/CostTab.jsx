/* ARTIUS TIME v13.92 — tab Chi phí: các khoản phí chung theo loại, phân bổ + chốt theo tháng, chi phí đầy đủ của từng dự án; cấp bậc năng lực + đơn giá giờ (LevelBoard).
   Chỉ Admin sửa, BOD xem (nút sửa nằm trong ro-hide). Luật tính: core/overhead.js. */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Lock, LockOpen, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { fmt } from "../core/date.jsx";
import { fmtH, roleParentMap } from "../core/domain.jsx";
import { moneyText as vnd } from "../core/cost.js";
import { GROUP, KINDS, closeData, fullCost, fullParts, itemOn, overheadBase, quoteRate, ymText } from "../core/overhead.js";
import { ConfirmDialog, Panel, btnGhost, btnPrimary, iconBtn, inputCls, selectCls } from "../core/ui.jsx";
import { LevelBoard } from "./LevelBoard.jsx";
import { loadRates } from "./levelRates.js";
import { OVERHEAD_SQL_HINT, closeMonth, delItem, fetchAllSent, isMissingOverhead, loadOverheads, reopenMonth, setItem, unsentOf } from "./overheadStore.js";

const digits = (s) => String(s).replace(/\D/g, ""), group = (s) => (digits(s) ? Number(digits(s)).toLocaleString("vi-VN") : "");
const ymFrom = (s) => { const m = /^(\d{1,2})\s*[/-]\s*(20\d\d)$/.exec(s.trim()); return m && +m[1] >= 1 && +m[1] <= 12 ? `${m[2]}-${m[1].padStart(2, "0")}` : null; };
const TH = ({ children, l }) => <th className={`whitespace-nowrap px-2 py-2 font-medium ${l ? "text-left" : "text-right"}`}>{children}</th>;
const TD = ({ children, l, b }) => <td className={`px-2 py-2 ${l ? "min-w-[150px] text-left" : "whitespace-nowrap text-right font-mono"} ${b ? "text-slate-50" : ""}`}>{children}</td>;
const pct = (x) => `${(x * 100).toFixed(1).replace(".", ",")}%`;

const Field = ({ id, label, children }) => <div><label htmlFor={id} className="mb-1 block text-xs text-slate-500">{label}</label>{children}</div>;
const PAYROLL = /lương|thưởng|bảo hiểm|bhxh|phụ cấp/i;
const blank = () => ({ id: null, kind: "use", name: "", amount: "", from: ymText(fmt(new Date()).slice(0, 7)), to: "", project_id: "" });

export function CostTab({ cfg, saveCfg, flash }) {
  const [oh, setOh] = useState(null), [src, setSrc] = useState(null), [err, setErr] = useState("");
  const [f, setF] = useState(null), [busy, setBusy] = useState(""), [ask, setAsk] = useState(null), [openId, setOpenId] = useState("");
  const fetchAll = useCallback(async () => { const [o, rows, rates] = await Promise.all([loadOverheads(), fetchAllSent(), loadRates()]); return { o, src: { rows, rates } }; }, []);
  const load = useCallback(async () => {
    try { const x = await fetchAll(); setErr(x.o.old ? OVERHEAD_SQL_HINT : ""); setOh(x.o); setSrc(x.src); }
    catch (e) { setErr(`Chưa đọc được: ${e?.message || e}`); setOh((x) => x || { items: [], closes: [], old: true }); }
  }, [fetchAll]);
  useEffect(() => { load(); }, [load]);
  const fail = (what) => (e) => flash(isMissingOverhead(e) ? OVERHEAD_SQL_HINT : `${what}: ${e?.message || e}`, "err");

  const projects = useMemo(() => [...(cfg.projects || [])].sort((a, b) => a.name.localeCompare(b.name, "vi")), [cfg.projects]);
  const pName = useCallback((id) => { const p = (cfg.projects || []).find((x) => x.id === id); return p ? [p.code, p.name].filter(Boolean).join(" · ") : "(dự án đã xoá)"; }, [cfg.projects]);
  const set = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: k === "amount" ? group(v) : v })); };
  const save = async () => {
    const own = f.kind === "own", from_ym = ymFrom(f.from), to_ym = f.to.trim() ? ymFrom(f.to) : own ? from_ym : null, amount = Number(digits(f.amount)), name = f.name.trim();
    if (!name) return flash("Nhập tên khoản phí.", "err");
    if (!(amount > 0)) return flash("Nhập số tiền.", "err");
    if (!from_ym || (f.to.trim() && !to_ym)) return flash("Tháng ghi dạng 10/2026.", "err");
    if (to_ym && to_ym < from_ym) return flash("Tháng kết thúc phải sau tháng bắt đầu.", "err");
    if (own && !f.project_id) return flash("Chọn dự án chịu khoản phí riêng này.", "err");
    setBusy("save");
    try { await setItem({ id: f.id, kind: f.kind, name, amount, from_ym, to_ym, project_id: own ? f.project_id : null }); setF(null); await load(); flash("Đã lưu khoản phí."); }
    catch (e) { fail("Chưa lưu được")(e); } finally { setBusy(""); }
  };
  const remove = (x) => setAsk({ title: "Xoá khoản phí?", desc: `"${x.name}" sẽ bị bỏ khỏi mọi tháng chưa chốt. Nếu khoản này chỉ ngừng từ một tháng, hãy sửa "Đến tháng" thay vì xoá.`,
    run: async () => { try { await delItem(x.id); await load(); flash("Đã xoá khoản phí."); } catch (e) { fail("Chưa xoá được")(e); } } });

  /* chốt: đọc lại dữ liệu mới nhất rồi mới tính, không dùng số đang hiện (có thể đã cũ) */
  const askClose = async (ym) => {
    setBusy(ym);
    try {
      const [x, un] = await Promise.all([fetchAll(), unsentOf(ym)]), base = overheadBase({ cfg, ...x.src, ...x.o }), M = base.months[ym];
      setOh(x.o); setSrc(x.src);
      if (!M || M.closed) return flash("Tháng này đã chốt.", "err");
      if (Math.abs(M.gap) > 1) return flash("Số phân bổ đang lệch nên chưa chốt được.", "err");
      const h = un.reduce((a, r) => a + Number(r.gio), 0), warn = [h > 0 && `Còn ${fmtH(h)} h của ${new Set(un.map((r) => r.emp_id)).size} người đã chấm nhưng chưa gửi, sẽ không được tính.`, M.miss > 0 && `${fmtH(M.miss)} h chưa có cấp hoặc đơn giá.`].filter(Boolean);
      setAsk({ title: `Chốt tháng ${ymText(ym)}?`, label: "Chốt tháng", desc: `${warn.join(" ")} Sau khi chốt, sửa phí, đơn giá hoặc gửi giờ trễ không làm đổi số của tháng này.`.trim(), tone: "primary",
        run: async () => { try { await closeMonth(ym, closeData(base, ym)); await load(); flash(`Đã chốt tháng ${ymText(ym)}.`); } catch (e) { fail("Chưa chốt được")(e); } } });
    } catch (e) { fail("Chưa chốt được")(e); } finally { setBusy(""); }
    return undefined;
  };
  const askReopen = (ym) => setAsk({ title: `Mở chốt tháng ${ymText(ym)}?`, label: "Mở chốt", tone: "primary", desc: "Số của tháng này sẽ tính lại theo phí, đơn giá và giờ hiện tại, có thể khác báo cáo đã xuất. App ghi lại ai mở chốt.",
    run: async () => { try { await reopenMonth(ym); await load(); flash(`Đã mở chốt tháng ${ymText(ym)}.`); } catch (e) { fail("Chưa mở được")(e); } } });

  const parentMap = useMemo(() => roleParentMap(cfg), [cfg]);
  const view = useMemo(() => {
    if (!src || !oh || !(oh.items.length || oh.closes.length) || !src.rates.length) return null;
    const base = overheadBase({ cfg, ...src, ...oh });
    const projs = Object.keys(base.projs).map((id) => ({ id, name: pName(id), ...fullCost(id, base) })).sort((a, b) => b.sum.t - a.sum.t);
    const total = projs.reduce((a, p) => { for (const k in a) a[k] += p.sum[k]; return a; }, { h: 0, d: 0, u: 0, c: 0, o: 0, v: 0, t: 0 });
    const S = (k) => base.list.reduce((a, m) => a + (m[k] || 0), 0);
    return { base, projs, total, FP: fullParts(total), quote: quoteRate(base), S: { H: S("H"), fee: S("fee"), co: S("co"), off: S("off"), offH: S("offH"), miss: S("miss"), other: S("other") }, bad: base.list.filter((m) => Math.abs(m.gap) > 1) };
  }, [cfg, src, oh, pName]);
  const nowYm = fmt(new Date()).slice(0, 7), items = oh?.items || [], monthly = items.filter((x) => x.kind !== "own" && itemOn(x, nowYm)).reduce((a, x) => a + Number(x.amount), 0);
  const amber = "rounded-md border border-amber-900 bg-amber-950/40 px-3 py-2 text-sm text-amber-300", per = (a, b) => (b ? vnd(a / b) : "—");

  return (
    <div className="space-y-3 md:space-y-4">
      <Panel title={`Phí chung nhóm ${GROUP.name}`} sub="Chỉ Admin sửa, BOD xem" right={oh && !oh.old && !f ? <button onClick={() => setF(blank())} className={`ro-hide ${btnGhost}`}><Plus size={14} /> Thêm khoản</button> : null}>
        {err && <div className={`mb-3 ${amber}`}>{err}</div>}
        {f && <div className="ro-hide mb-3 rounded-lg border border-slate-800 p-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Field id="oh-name" label="Tên khoản"><input id="oh-name" placeholder="Thuê mặt bằng" maxLength={120} value={f.name} onChange={set("name")} className={inputCls} /></Field>
            <Field id="oh-kind" label="Loại"><select id="oh-kind" value={f.kind} onChange={set("kind")} className={selectCls}>{Object.entries(KINDS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>
            {f.kind === "own" && <div className="md:col-span-2"><Field id="oh-proj" label="Dự án"><select id="oh-proj" value={f.project_id} onChange={set("project_id")} className={selectCls}><option value="">Chọn dự án</option>{projects.map((p) => <option key={p.id} value={p.id}>{pName(p.id)}</option>)}</select></Field></div>}
            <Field id="oh-amount" label="Số tiền mỗi tháng (đ)"><input id="oh-amount" inputMode="numeric" placeholder="50.000.000" value={f.amount} onChange={set("amount")} className={`font-mono ${inputCls}`} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="oh-from" label="Từ tháng"><input id="oh-from" placeholder="10/2026" value={f.from} onChange={set("from")} className={`font-mono ${inputCls}`} /></Field>
              <Field id="oh-to" label="Đến tháng"><input id="oh-to" placeholder={f.kind === "own" ? "chỉ tháng đó" : "chưa kết thúc"} value={f.to} onChange={set("to")} className={`font-mono ${inputCls}`} /></Field>
            </div>
          </div>
          {PAYROLL.test(f.name) && f.kind !== "own" && <div className={`mt-3 ${amber}`}>Không nhập lương, thưởng, bảo hiểm của người đã chấm công trên app: khoản đó đã nằm trong đơn giá theo cấp, nhập lại là tính hai lần.</div>}
          {f.id && <div className="mt-3 text-xs text-slate-500">Đổi số tiền từ một tháng mới: đặt "Đến tháng" cho khoản này rồi thêm khoản mới. Tháng đã chốt không đổi.</div>}
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button onClick={() => setF(null)} className={btnGhost}><X size={14} /> Huỷ</button>
            <button onClick={save} disabled={!!busy} className={`${btnPrimary} disabled:opacity-60`}>{busy === "save" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Lưu khoản phí</button>
          </div>
        </div>}
        {oh === null && !err && <div className="py-2 text-sm text-slate-500">Đang tải…</div>}
        {oh && !items.length && !f && <div className="py-2 text-sm text-slate-500">Chưa có khoản phí nào.</div>}
        {items.length > 0 && <div className="overflow-x-auto"><table className="w-full text-[13px] text-slate-300">
          <thead><tr className="border-b border-slate-700 text-[11px] text-slate-500"><TH l>Khoản phí</TH><TH l>Loại</TH><TH>Áp dụng</TH><TH>Mỗi tháng (đ)</TH>{!oh.old && <th className="ro-hide" />}</tr></thead>
          <tbody>{items.map((x) => (
            <tr key={x.id} className="border-b border-slate-800"><TD l b>{x.name}</TD><TD l>{KINDS[x.kind]}{x.kind === "own" && <div className="text-xs text-slate-500">{pName(x.project_id)}</div>}</TD>
              <TD>{x.to_ym === x.from_ym ? ymText(x.from_ym) : `${ymText(x.from_ym)} – ${x.to_ym ? ymText(x.to_ym) : "nay"}`}</TD><TD b>{vnd(Number(x.amount))}</TD>
              {!oh.old && <td className="ro-hide py-1 pl-2"><div className="flex justify-end gap-1.5">
                <button onClick={() => setF({ id: x.id, kind: x.kind, name: x.name, amount: group(x.amount), from: ymText(x.from_ym), to: x.to_ym ? ymText(x.to_ym) : "", project_id: x.project_id || "" })} aria-label={`Sửa ${x.name}`} title="Sửa" className={iconBtn}><Pencil size={14} /></button>
                <button onClick={() => remove(x)} aria-label={`Xoá ${x.name}`} title="Xoá" className={`${iconBtn} hover:text-rose-300`}><Trash2 size={14} /></button></div></td>}</tr>))}
            <tr className="font-medium"><TD l b>Phí chung tháng này</TD><TD /><TD /><TD b>{vnd(monthly)}</TD>{!oh.old && <td className="ro-hide" />}</tr>
          </tbody></table></div>}
        {items.length > 0 && src && !src.rates.length && <div className="mt-2 text-xs text-amber-300">Chưa có đơn giá theo cấp nên chưa tính được chi phí.</div>}
      </Panel>

      {view && <Panel title="Phân bổ theo tháng">
        {view.bad.length > 0 && <div className="mb-2 rounded-md border border-rose-900 bg-rose-950/40 px-3 py-2 text-sm text-rose-300">Lệch số: phần dự án + phần công ty chịu không bằng tổng phí ở tháng {view.bad.map((m) => ymText(m.ym)).join(", ")}. Chưa dùng số các tháng này.</div>}
        {view.S.other > 0 && <div className={`mb-2 ${amber}`}>{fmtH(view.S.other)} h của người ngoài phòng {GROUP.depts.join(", ")} không gánh phí chung này.</div>}
        {view.S.miss > 0 && <div className="mb-2 text-xs text-amber-300">{fmtH(view.S.miss)} h chưa có cấp hoặc đơn giá nên chưa tính tiền.</div>}
        <div className="overflow-x-auto"><table className="w-full text-[13px] text-slate-300">
          <thead><tr className="border-b border-slate-700 text-[11px] text-slate-500"><TH l>Tháng</TH><TH>Tính cho</TH><TH>Giờ dự án</TH><TH>Giờ ngoài dự án</TH><TH>Phí chung (đ)</TH><TH>Vào dự án (đ)</TH><TH>Công ty chịu (đ)</TH><TH>Nhân công ngoài dự án (đ)</TH><TH>Trạng thái</TH></tr></thead>
          <tbody>{view.base.list.map((m) => (
            <tr key={m.ym} className="border-b border-slate-800"><TD l>{ymText(m.ym)}{Math.abs(m.late || 0) > 0.01 && <div className="text-xs text-amber-300">{fmtH(m.late)} h thay đổi sau khi chốt</div>}</TD><TD>{m.part > 0.9995 ? "cả tháng" : m.from ? `${m.from.slice(8)} – ${m.to.slice(8)}/${m.to.slice(5, 7)}` : "chưa tính"}</TD><TD>{fmtH(m.H)}</TD><TD>{fmtH(m.offH)}</TD><TD>{vnd(m.fee)}</TD><TD>{vnd(m.fee - m.co)}</TD><TD>{vnd(m.co)}</TD><TD>{vnd(m.off)}</TD>
              <TD><span className="inline-flex items-center gap-2 font-sans">{m.closed ? "Đã chốt" : "Tạm tính"}{!oh.old && (m.closed
                ? <button onClick={() => askReopen(m.ym)} aria-label={`Mở chốt ${ymText(m.ym)}`} title="Mở chốt" className={`ro-hide ${iconBtn}`}><LockOpen size={14} /></button>
                : m.over && <button onClick={() => askClose(m.ym)} disabled={!!busy} aria-label={`Chốt ${ymText(m.ym)}`} title="Chốt tháng" className={`ro-hide ${iconBtn}`}>{busy === m.ym ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />}</button>)}</span></TD></tr>))}
            <tr className="font-medium"><TD l b>Tổng</TD><TD /><TD b>{fmtH(view.S.H)}</TD><TD b>{fmtH(view.S.offH)}</TD><TD b>{vnd(view.S.fee)}</TD><TD b>{vnd(view.S.fee - view.S.co)}</TD><TD b>{vnd(view.S.co)}</TD><TD b>{vnd(view.S.off)}</TD><TD /></tr>
          </tbody></table></div>
        {view.quote && <div className="mt-3 rounded-lg bg-slate-800/50 px-3 py-2.5 text-sm text-slate-300">Phí chung khi báo giá: <span className="font-mono text-slate-50">{vnd(view.quote.rate)} đ</span> mỗi giờ dự án, đã gồm phần công ty chịu. <span className="text-xs text-slate-500">Bình quân {view.quote.yms.map(ymText).join(", ")}{view.quote.closed ? "" : " · tạm tính, chưa chốt"}</span></div>}
      </Panel>}

      {view && <Panel title={`Chi phí đầy đủ theo dự án (${view.projs.length})`}>
        <div className="overflow-x-auto"><table className="w-full text-[13px] text-slate-300">
          <thead><tr className="border-b border-slate-700 text-[11px] text-slate-500"><TH l>Dự án</TH><TH>Giờ</TH>{view.FP.map(([k, n]) => <TH key={k}>{n}</TH>)}<TH>Chi phí đầy đủ (đ)</TH><TH>Đầy đủ / giờ</TH></tr></thead>
          <tbody>{view.projs.map((p) => (
            <React.Fragment key={p.id}>
              <tr className={`border-b border-slate-800 ${openId === p.id ? "bg-slate-800/50" : ""}`}>
                <TD l><button aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? "" : p.id)} className="text-left text-slate-100 hover:text-teal-300">{p.name}</button></TD>
                <TD>{fmtH(p.sum.h)}</TD>{view.FP.map(([k]) => <TD key={k}>{vnd(p.sum[k])}</TD>)}<TD b>{vnd(p.sum.t)}</TD><TD>{per(p.sum.t, p.sum.h)}</TD></tr>
              {openId === p.id && p.list.map((x) => (
                <tr key={x.ym} className="border-b border-slate-800/60 bg-slate-800/30 text-xs text-slate-400"><TD l>{ymText(x.ym)} · {pct(x.share)} giờ dự án của tháng{x.closed ? " · đã chốt" : ""}</TD><TD>{fmtH(x.h)}</TD>{view.FP.map(([k]) => <TD key={k}>{vnd(x[k])}</TD>)}<TD>{vnd(x.t)}</TD><TD>{per(x.t, x.h)}</TD></tr>))}
            </React.Fragment>))}
            <tr className="font-medium"><TD l b>Tổng</TD><TD b>{fmtH(view.total.h)}</TD>{view.FP.map(([k]) => <TD key={k} b>{vnd(view.total[k])}</TD>)}<TD b>{vnd(view.total.t)}</TD><TD b>{per(view.total.t, view.total.h)}</TD></tr>
          </tbody></table></div>
      </Panel>}
      <LevelBoard cfg={cfg} saveCfg={saveCfg} flash={flash} roles={cfg.roles || []} parentMap={parentMap} onChanged={load} />
      <ConfirmDialog open={!!ask} title={ask?.title} desc={ask?.desc} confirmLabel={ask?.label || "Xoá"} cancelLabel="Huỷ" tone={ask?.tone || "danger"} onConfirm={() => { const r = ask.run; setAsk(null); r(); }} onCancel={() => setAsk(null)} />
    </div>
  );
}
