/* ARTIUS TIME v13.82 — Cấp bậc năng lực + chi phí nhân công (tab Chi phí, từ v13.90; trước đó ở Nhân sự › Tác vụ › Phòng ban & vai trò).
   Hai dạng xem (Sang chốt 03/12/2026):
     A. BẢNG (mặc định) — mỗi cấp một dòng, nhóm theo vai trò chính: mô tả / tiêu chí, đơn giá giờ đang áp dụng, hiệu lực từ,
        số người đang giữ. Thêm cấp ngay trong nhóm. Bấm một dòng → dạng B của vai trò đó.
     B. CHI TIẾT — danh sách vai trò bên trái, các thẻ cấp bên phải: lịch sử điều chỉnh đơn giá (ngày, đơn giá, % thay đổi,
        người sửa, ghi chú), điều chỉnh đơn giá mới, danh sách người đang giữ cấp.
   Dữ liệu:
     · Danh sách cấp: cfg.roles[].levels (vai trò CHA; vai trò con dùng chung). Mô tả cấp: cfg.levelInfo[cấp].desc.
       (Thiết lập chung — mọi tài khoản đọc được, nên KHÔNG để tiền ở đây.)
     · Đơn giá giờ: bảng riêng artius_level_rate (levelRates.js) — chỉ Admin / BOD đọc, chỉ Admin sửa.
   BOD mở tab này ở chế độ chỉ xem (ReadOnlyView); hàm sửa đơn giá cũng tự chặn người không phải Admin. */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, LayoutList, PanelsTopLeft, Pencil, Plus, Trash2, X } from "lucide-react";
import { fmt } from "../core/date.jsx";
import { isResigned, levelHistoryOf, replaceLevel } from "../core/domain.jsx";
import { ConfirmDialog, DateField, btnGhost, btnPrimary, iconBtn, inputCls, selectCls } from "../core/ui.jsx";
import { RATE_SQL_HINT, RATE_START, delRate, isMissingRateTable, loadRates, money, rateOn, ratesOf, setRate } from "./levelRates.js";

const LEVEL_RE = /^[A-Z0-9][A-Z0-9-]{0,9}$/;
const panel = "rounded-xl border border-slate-800 bg-slate-900";
const ddmm = (d) => (d === RATE_START ? "Từ đầu" : d ? d.split("-").reverse().join("/") : "");
const digits = (v) => { const n = String(v).replace(/\D/g, ""); return n ? Number(n).toLocaleString("vi-VN") : ""; };   // gõ 185000 → 185.000
const seg = (on) => `inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] ${on ? "bg-teal-950 text-teal-300" : "text-slate-400 hover:text-slate-200"}`;

export function LevelBoard({ cfg, saveCfg, flash, roles, parentMap, onChanged }) {
  const [view, setView] = useState(() => { try { return localStorage.getItem("artius.levelView") === "b" ? "b" : "a"; } catch { return "a"; } });
  const go = (v) => { setView(v); try { localStorage.setItem("artius.levelView", v); } catch { /* bỏ qua */ } };
  const [selRole, setSelRole] = useState("");
  const [rates, setRates] = useState(null);       // null = đang tải
  const [rateErr, setRateErr] = useState("");
  const load = useCallback(() => loadRates().then((r) => { setRates(r); setRateErr(""); })
    .catch((e) => { setRates([]); setRateErr(isMissingRateTable(e) ? RATE_SQL_HINT : `Chưa tải được đơn giá — ${e?.message || e}`); }), []);
  useEffect(() => { load(); }, [load]);
  const reload = async () => { await load(); onChanged?.(); };   // v13.90: báo tab Chi phí tính lại sau khi sửa đơn giá

  const today = fmt(new Date());
  const parents = useMemo(() => roles.filter((r) => !parentMap[r.id]), [roles, parentMap]);
  const kidsOf = (rid) => Object.keys(parentMap).filter((k) => parentMap[k] === rid);
  const info = cfg.levelInfo || {};
  /* người đang giữ cấp (hiện tại) và số người từng giữ (kể cả lịch sử) */
  const holders = useMemo(() => {
    const now = new Map(), ever = new Map();
    for (const e of cfg.employees || []) {
      if (e.level && !isResigned(e)) now.set(e.level, [...(now.get(e.level) || []), e]);
      for (const l of new Set(levelHistoryOf(e).map((h) => h.level))) if (l) ever.set(l, (ever.get(l) || 0) + 1);
    }
    return { now, ever };
  }, [cfg.employees]);

  /* ---------- sửa danh sách cấp / mô tả (thiết lập chung) ---------- */
  const setLevels = async (r, list) => {
    const other = new Map(roles.filter((x) => x.id !== r.id).flatMap((x) => (x.levels || []).map((l) => [l, x.id])));
    const dup = list.find((x) => other.has(x));
    if (dup) { flash(`Cấp ${dup} đã thuộc vai trò ${other.get(dup)}.`, "err"); return false; }
    const gone = (r.levels || []).filter((x) => !list.includes(x) && holders.ever.get(x));
    if (gone.length) { flash(`Không bỏ được ${gone.join(", ")}: còn người đang / đã giữ cấp này. Đổi cấp của họ ở tab Nhân sự trước.`, "err"); return false; }
    if (gone.length === 0 && (r.levels || []).some((x) => !list.includes(x) && ratesOf(rates, x).length)) {
      flash("Cấp này đã có đơn giá — xoá các mức đơn giá ở dạng Chi tiết trước khi bỏ cấp.", "err"); return false;
    }
    return saveCfg({ ...cfg, roles: cfg.roles.map((x) => (x.id === r.id ? (list.length ? { ...x, levels: list } : (({ levels, ...rest }) => rest)(x)) : x)) });   // eslint-disable-line no-unused-vars
  };
  const addLevel = async (r, raw) => {
    const id = String(raw || "").trim().toUpperCase();
    if (!id) return false;
    if (!LEVEL_RE.test(id)) { flash(`Mã cấp "${id}" không hợp lệ — chữ in hoa, số, gạch ngang, tối đa 10 ký tự.`, "err"); return false; }
    if ((r.levels || []).includes(id)) { flash(`${r.id} đã có cấp ${id}.`, "err"); return false; }
    const ok = await setLevels(r, [...(r.levels || []), id]);
    if (ok !== false) flash(`Đã thêm cấp ${id}.`);
    return ok !== false;
  };
  /* người đang / từng giữ một cấp */
  const everOf = (l) => (cfg.employees || []).filter((e) => levelHistoryOf(e).some((h) => h.level === l));
  const infoMove = (from, to) => { const { [from]: old, ...rest } = info; return old && to ? { ...rest, [to]: old } : rest; };
  /* đổi mã cấp: danh sách cấp, mô tả, hồ sơ nhân sự (cả lịch sử) và đơn giá đổi theo; giờ công tự tính lại theo hồ sơ.
     Thứ tự: chép đơn giá sang mã mới → lưu thiết lập → xoá đơn giá mã cũ. Đứt giữa chừng thì không mất đơn giá nào. */
  const renameLevel = async (r, l, raw) => {
    const id = String(raw || "").trim().toUpperCase();
    if (!id || id === l) return true;
    if (!LEVEL_RE.test(id)) { flash(`Mã cấp "${id}" không hợp lệ — chữ in hoa, số, gạch ngang, tối đa 10 ký tự.`, "err"); return false; }
    const own = roles.find((x) => (x.levels || []).includes(id));
    if (own) { flash(`Cấp ${id} đã có ở vai trò ${own.id}.`, "err"); return false; }
    if (rates == null || rateErr) { flash("Chưa tải được đơn giá nên chưa đổi mã được — thử lại sau.", "err"); return false; }
    const old = ratesOf(rates, l);
    try { for (const x of old) await setRate(id, x.rate, x.valid_from, x.note); } catch (e) { flash(`Chưa đổi được mã — ${e?.message || e}`, "err"); reload(); return false; }
    const ok = await saveCfg({ ...cfg, levelInfo: infoMove(l, id), employees: cfg.employees.map((e) => replaceLevel(e, l, id)),
      roles: cfg.roles.map((x) => (x.id === r.id ? { ...x, levels: x.levels.map((y) => (y === l ? id : y)) } : x)) });
    if (ok === false) return false;
    try { for (const x of old) await delRate(x.id); } catch { /* còn sót dòng của mã cũ: không ảnh hưởng, mã cũ không còn ai giữ */ }
    if (old.length) await reload();
    flash(`Đã đổi ${l} → ${id}.`); return true;
  };
  /* xoá cấp: người đang / từng giữ được chuyển sang cấp `to` ("" = chưa có cấp), đơn giá của cấp bị xoá theo */
  const [del, setDel] = useState(null);   // { r, l }
  const doDelete = async (to) => {
    const { r, l } = del;
    if (rates == null || rateErr) return flash("Chưa tải được đơn giá nên chưa xoá được — thử lại sau.", "err");
    const list = (r.levels || []).filter((x) => x !== l);
    const ok = await saveCfg({ ...cfg, levelInfo: infoMove(l, ""), employees: cfg.employees.map((e) => replaceLevel(e, l, to)),
      roles: cfg.roles.map((x) => (x.id === r.id ? (list.length ? { ...x, levels: list } : (({ levels, ...rest }) => rest)(x)) : x)) });   // eslint-disable-line no-unused-vars
    if (ok === false) return undefined;
    const old = ratesOf(rates, l);
    try { for (const x of old) await delRate(x.id); if (old.length) await reload(); } catch (e) { flash(`Đã xoá cấp ${l} nhưng chưa xoá hết đơn giá — ${e?.message || e}`, "err"); setDel(null); return undefined; }
    setDel(null); flash(`Đã xoá cấp ${l}.`); return undefined;
  };
  const askDelete = (r, l) => setDel({ r, l });
  const setDesc = (l, desc) => {
    const d = String(desc || "").trim();
    if ((info[l]?.desc || "") === d) return;
    const next = { ...info, [l]: { ...(info[l] || {}), desc: d } };
    if (!d) delete next[l].desc;
    if (!Object.keys(next[l]).length) delete next[l];
    saveCfg({ ...cfg, levelInfo: next });
  };

  /* ---------- đơn giá (bảng riêng) ---------- */
  const [ask, setAsk] = useState(null);   // hộp xác nhận: { title, desc, label, tone, run }
  const confirm = (o) => new Promise((ok) => setAsk({ ...o, done: (v) => { setAsk(null); ok(v); } }));
  /* edit = mức đang sửa (null = thêm mức mới). Trùng ngày với một mức khác thì hỏi trước khi ghi đè. */
  const addRate = async (l, rate, from, note, edit = null) => {
    const n = Number(String(rate).replace(/[.,\s]/g, ""));
    if (!Number.isFinite(n) || n <= 0) { flash("Nhập đơn giá giờ là số dương (đồng / giờ).", "err"); return false; }
    if (!from) { flash("Chọn ngày bắt đầu áp dụng.", "err"); return false; }
    const same = ratesOf(rates, l).find((x) => x.valid_from === from && x.id !== edit?.id);
    if (same && !(await confirm({ title: `${l} đã có mức ${money(same.rate)} đ/giờ ${from === RATE_START ? "từ đầu" : `từ ${ddmm(from)}`}`, desc: `Lưu sẽ thay mức đó bằng ${money(n)} đ/giờ.`, label: "Thay mức cũ", tone: "primary" }))) return false;
    try { await setRate(l, n, from, note); if (edit && edit.valid_from !== from) await delRate(edit.id); await reload(); flash(`Đã lưu đơn giá ${l}: ${money(n)} đ/giờ ${from === RATE_START ? "từ đầu" : `từ ${ddmm(from)}`}.`); return true; }
    catch (e) { flash(isMissingRateTable(e) ? RATE_SQL_HINT : `Chưa lưu được — ${e?.message || e}`, "err"); return false; }
  };
  const removeRate = async (x) => {
    if (!(await confirm({ title: `Xoá mức ${money(x.rate)} đ/giờ của ${x.level}?`, desc: `${x.valid_from === RATE_START ? "Mức áp dụng từ đầu." : `Hiệu lực từ ${ddmm(x.valid_from)}.`} Giờ công trong khoảng này sẽ tính theo mức liền trước, không có mức nào trước thì thành chưa có đơn giá.`, label: "Xoá mức này" }))) return;
    try { await delRate(x.id); await reload(); flash(`Đã xoá mức ${money(x.rate)} đ/giờ (${x.level}).`); }
    catch (e) { flash(`Chưa xoá được — ${e?.message || e}`, "err"); }
  };

  const openB = (rid) => { setSelRole(rid); go("b"); };
  const nLevels = parents.reduce((a, r) => a + (r.levels || []).length, 0);
  const nNoRate = parents.flatMap((r) => r.levels || []).filter((l) => !rateOn(rates, l, today)).length;

  return (
    <div className={panel}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-2.5 md:px-4">
        <h3 className="mr-1 text-sm font-medium text-slate-100">Cấp bậc năng lực &amp; chi phí nhân công</h3>
        <span className="text-[11.5px] text-slate-500">{nLevels} cấp · {parents.filter((r) => (r.levels || []).length).length}/{parents.length} vai trò đã đặt cấp
          {rates && !rateErr && nLevels > 0 && <> · <span className={nNoRate ? "text-amber-400" : ""}>{nNoRate} cấp chưa có đơn giá</span></>}</span>
        <div className="ml-auto flex rounded-xl border border-slate-800 bg-slate-950 p-1">
          <button onClick={() => go("a")} className={seg(view === "a")} aria-pressed={view === "a"}><LayoutList size={15} /> Bảng</button>
          <button onClick={() => openB(selRole)} className={seg(view === "b")} aria-pressed={view === "b"}><PanelsTopLeft size={15} /> Chi tiết &amp; lịch sử chi phí</button>
        </div>
      </div>
      {rateErr && <div className="mx-3 mt-2 rounded-md border border-amber-900 bg-amber-950/40 px-3 py-2 text-[12.5px] text-amber-200 md:mx-4">{rateErr}</div>}
      {view === "a"
        ? <TableView parents={parents} kidsOf={kidsOf} info={info} rates={rates} holders={holders} today={today}
            onAdd={addLevel} onRemove={askDelete} onRename={renameLevel} onDesc={setDesc} onOpen={openB} />
        : <DetailView parents={parents} kidsOf={kidsOf} info={info} rates={rates} holders={holders} today={today}
            sel={selRole || parents.find((r) => (r.levels || []).length)?.id || parents[0]?.id} onSel={setSelRole}
            onAdd={addLevel} onRemove={askDelete} onRename={renameLevel} onDesc={setDesc} onAddRate={addRate} onDelRate={removeRate} />}
      {del && <DeleteLevel l={del.l} others={(del.r.levels || []).filter((x) => x !== del.l)} now={holders.now.get(del.l) || []} ever={everOf(del.l)} nRate={ratesOf(rates, del.l).length} onOk={doDelete} onCancel={() => setDel(null)} />}
      <ConfirmDialog open={!!ask} title={ask?.title} desc={ask?.desc} confirmLabel={ask?.label} cancelLabel="Huỷ" tone={ask?.tone || "danger"} onConfirm={() => ask.done(true)} onCancel={() => ask.done(false)} />
    </div>
  );
}

/* hộp xoá cấp: còn người giữ thì phải chọn chuyển họ sang đâu */
function DeleteLevel({ l, others, now, ever, nRate, onOk, onCancel }) {
  const [to, setTo] = useState(null), [busy, setBusy] = useState(false), left = ever.filter((e) => !now.includes(e));
  useEffect(() => { const h = (e) => { if (e.key === "Escape") onCancel(); }; document.addEventListener("keydown", h); return () => document.removeEventListener("keydown", h); }, [onCancel]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Xoá cấp ${l}`} className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-300 shadow-2xl">
        <div className="text-base font-medium text-slate-100">Xoá cấp {l}?</div>
        {ever.length > 0 && <>
          <div className="mt-2">{now.length > 0 ? <>{now.length} người đang giữ cấp này: <span className="text-slate-100">{now.map((e) => e.name).join(", ")}</span>.</> : null}{left.length > 0 ? <> Từng giữ: <span className="text-slate-100">{left.map((e) => e.name).join(", ")}</span>.</> : null}</div>
          <label className="mt-3 block text-xs text-slate-500">Chuyển họ sang
            <select autoFocus value={to ?? "?"} onChange={(e) => setTo(e.target.value === "?" ? null : e.target.value)} className={`mt-1 ${selectCls}`}>
              <option value="?">— Chọn —</option>
              {others.map((x) => <option key={x} value={x}>{x}</option>)}
              <option value="">Chưa có cấp</option>
            </select></label>
          <div className="mt-2 text-xs text-slate-500">Đổi cả lịch sử cấp của họ. Giờ đã chấm giữ nguyên.</div></>}
        {nRate > 0 && <div className="mt-2 text-amber-300">{nRate} mức đơn giá của cấp này cũng bị xoá.</div>}
        {!ever.length && !nRate && <div className="mt-2">Chưa có ai giữ và chưa có đơn giá.</div>}
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onCancel} className={btnGhost}>Huỷ</button>
          <button disabled={busy || (ever.length > 0 && to === null)} onClick={async () => { setBusy(true); await onOk(to || ""); setBusy(false); }} className="inline-flex h-11 items-center gap-2 rounded-md bg-rose-600 px-4 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-40"><Trash2 size={14} /> Xoá cấp</button>
        </div>
      </div>
    </div>
  );
}

/* mã cấp + bút sửa: bấm bút (hoặc bấm đúp vào mã) để đổi, Enter lưu, Esc bỏ */
function LevelCode({ l, onRename, big = false }) {
  const [v, setV] = useState(null);
  const save = async () => { if (await onRename(v)) setV(null); };
  if (v === null) return (
    <span className="inline-flex items-center gap-1">
      <span onDoubleClick={() => setV(l)} className={`font-mono text-slate-100 ${big ? "text-base font-medium" : ""}`}>{l}</span>
      <button onClick={() => setV(l)} className="rounded p-1.5 text-slate-500 hover:bg-slate-800 hover:text-slate-100" title="Đổi mã cấp" aria-label={`Đổi mã cấp ${l}`}><Pencil size={13} /></button>
    </span>);
  return (
    <span className="inline-flex items-center gap-1">
      <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setV(null); }} aria-label={`Mã mới của ${l}`}
        className="h-9 w-[92px] rounded-md border border-teal-600 bg-slate-950 px-2 font-mono text-[13px] uppercase text-slate-100" />
      <button onClick={save} className={iconBtn} title="Lưu mã"><Check size={14} /></button>
      <button onClick={() => setV(null)} className={iconBtn} title="Bỏ"><X size={14} /></button>
    </span>);
}

/* ---------- A. Bảng ---------- */
function TableView({ parents, kidsOf, info, rates, holders, today, onAdd, onRemove, onRename, onDesc, onOpen }) {
  const [draft, setDraft] = useState({});
  return (
    <div className="overflow-x-auto px-3 pb-3 md:px-4">
      <table className="w-full min-w-[820px] text-[13px]">
        <thead><tr className="text-left text-[11px] text-slate-500">
          <th className="w-[190px] py-2 pr-2 font-medium">Cấp</th>
          <th className="py-2 pr-2 font-medium">Mô tả / tiêu chí</th>
          <th className="w-[150px] py-2 pr-2 text-right font-medium">Đơn giá giờ (đ)</th>
          <th className="w-[110px] py-2 pr-2 font-medium">Hiệu lực từ</th>
          <th className="w-[80px] py-2 pr-2 text-right font-medium">Đang giữ</th>
          <th className="w-[96px] py-2" />
        </tr></thead>
        <tbody>
          {parents.map((r) => {
            const kids = kidsOf(r.id), lv = r.levels || [];
            return (
              <React.Fragment key={r.id}>
                <tr><td colSpan={6} className="pb-1 pt-3">
                  <div className="flex flex-wrap items-center gap-2 rounded-md bg-slate-800/60 px-2.5 py-1.5">
                    <span className="font-mono text-xs text-teal-400">{r.id}</span>
                    <span className="text-[13px] text-slate-100">{r.name}</span>
                    {kids.length > 0 && <span className="text-[11px] text-slate-500">+ {kids.join(", ")} dùng chung</span>}
                    <span className="text-[11px] text-slate-500">· {lv.length ? `${lv.length} cấp` : "chưa đặt cấp"}</span>
                    <div className="ml-auto flex items-center gap-1">
                      <input value={draft[r.id] || ""} onChange={(e) => setDraft((d) => ({ ...d, [r.id]: e.target.value }))}
                        onKeyDown={async (e) => { if (e.key === "Enter" && await onAdd(r, draft[r.id])) setDraft((d) => ({ ...d, [r.id]: "" })); }}
                        placeholder={`Thêm cấp, vd ${r.id}${lv.length + 1}`} aria-label={`Thêm cấp cho ${r.id}`}
                        className="h-8 w-[170px] rounded-md border border-slate-700 bg-slate-950 px-2 font-mono text-[12px] uppercase text-slate-100 placeholder:normal-case placeholder:text-slate-600" />
                      <button onClick={async () => { if (await onAdd(r, draft[r.id])) setDraft((d) => ({ ...d, [r.id]: "" })); }} className={iconBtn} title="Thêm cấp"><Plus size={14} /></button>
                    </div>
                  </div>
                </td></tr>
                {lv.map((l) => {
                  const cur = rateOn(rates, l, today), ppl = holders.now.get(l) || [];
                  return (
                    <tr key={l} className="border-b border-slate-800/70 hover:bg-slate-800/30">
                      <td className="py-1.5 pr-2"><LevelCode l={l} onRename={(v) => onRename(r, l, v)} /></td>
                      <td className="py-1.5 pr-2">
                        <input key={info[l]?.desc || ""} defaultValue={info[l]?.desc || ""} onBlur={(e) => onDesc(l, e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} placeholder="Tiêu chí năng lực (tuỳ chọn)"
                          aria-label={`Mô tả cấp ${l}`} className="h-8 w-full rounded-md border border-transparent bg-transparent px-2 text-[13px] text-slate-200 placeholder:text-slate-600 hover:border-slate-700 focus:border-slate-600 focus:bg-slate-950" />
                      </td>
                      <td className={`py-1.5 pr-2 text-right font-mono ${cur ? "text-slate-100" : "text-amber-400"}`}>{rates == null ? "…" : cur ? money(cur.rate) : "chưa có"}</td>
                      <td className="py-1.5 pr-2 text-slate-400">{cur ? ddmm(cur.valid_from) : ""}</td>
                      <td className="py-1.5 pr-2 text-right text-slate-300" title={ppl.map((e) => e.name).join(", ")}>{ppl.length}</td>
                      <td className="py-1.5"><div className="flex justify-end gap-1">
                        <button onClick={() => onOpen(r.id)} className={iconBtn} title="Chi tiết & lịch sử chi phí"><ChevronRight size={15} /></button>
                        <button onClick={() => onRemove(r, l)} className={iconBtn} title="Xoá cấp"><Trash2 size={14} /></button>
                      </div></td>
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- B. Chi tiết ---------- */
function DetailView({ parents, kidsOf, info, rates, holders, today, sel, onSel, onAdd, onRemove, onRename, onDesc, onAddRate, onDelRate }) {
  const r = parents.find((x) => x.id === sel) || parents[0];
  const [newLv, setNewLv] = useState("");
  if (!r) return null;
  return (
    <div className="grid gap-3 p-3 md:grid-cols-[230px_minmax(0,1fr)] md:p-4">
      <div className="space-y-0.5 md:border-r md:border-slate-800 md:pr-3">
        {parents.map((x) => {
          const n = (x.levels || []).length;
          const miss = (x.levels || []).filter((l) => !rateOn(rates, l, today)).length;
          return (
            <button key={x.id} onClick={() => onSel(x.id)}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] ${x.id === r.id ? "bg-teal-950 text-teal-200" : "text-slate-300 hover:bg-slate-800/60"}`}>
              <span className="w-12 shrink-0 font-mono text-xs text-teal-400">{x.id}</span>
              <span className="min-w-0 flex-1 truncate">{x.name}</span>
              <span className={`font-mono text-[11px] ${n ? (miss ? "text-amber-400" : "text-slate-400") : "text-slate-600"}`} title={miss ? `${miss} cấp chưa có đơn giá` : ""}>{n}</span>
            </button>
          );
        })}
      </div>
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-teal-400">{r.id}</span><span className="text-sm text-slate-100">{r.name}</span>
          {kidsOf(r.id).length > 0 && <span className="text-[11.5px] text-slate-500">+ {kidsOf(r.id).join(", ")} dùng chung cấp</span>}
          <div className="ml-auto flex items-center gap-1">
            <input value={newLv} onChange={(e) => setNewLv(e.target.value)} onKeyDown={async (e) => { if (e.key === "Enter" && await onAdd(r, newLv)) setNewLv(""); }}
              placeholder={`Thêm cấp, vd ${r.id}${(r.levels || []).length + 1}`} aria-label="Thêm cấp"
              className="h-9 w-[170px] rounded-md border border-slate-700 bg-slate-950 px-2 font-mono text-[12px] uppercase text-slate-100 placeholder:normal-case placeholder:text-slate-600" />
            <button onClick={async () => { if (await onAdd(r, newLv)) setNewLv(""); }} className={iconBtn} title="Thêm cấp"><Plus size={14} /></button>
          </div>
        </div>
        {!(r.levels || []).length ? <div className="py-8 text-sm text-slate-500">Vai trò này chưa có cấp — thêm cấp ở ô bên trên.</div> : (
          <div className="grid gap-3 xl:grid-cols-2">
            {r.levels.map((l) => <LevelCard key={l} l={l} desc={info[l]?.desc || ""} hist={ratesOf(rates, l)} loading={rates == null}
              cur={rateOn(rates, l, today)} ppl={holders.now.get(l) || []} today={today} onRemove={() => onRemove(r, l)} onRename={(v) => onRename(r, l, v)} onDesc={onDesc} onAddRate={onAddRate} onDelRate={onDelRate} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function LevelCard({ l, desc, hist, cur, ppl, today, loading, onRemove, onRename, onDesc, onAddRate, onDelRate }) {
  const [f, setF] = useState(null);   // { rate, from, note, edit } khi đang thêm / sửa một mức
  const rows = [...hist].reverse();   // mới nhất trên
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
      <div className="flex items-center gap-2">
        <LevelCode l={l} onRename={onRename} big />
        <span className="ml-auto font-mono text-sm text-slate-100">{loading ? "…" : cur ? `${money(cur.rate)} đ/giờ` : <span className="text-amber-400">chưa có đơn giá</span>}</span>
        <button onClick={onRemove} className={iconBtn} title="Xoá cấp" aria-label={`Xoá cấp ${l}`}><Trash2 size={14} /></button>
      </div>
      <input key={desc} defaultValue={desc} onBlur={(e) => onDesc(l, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        placeholder="Tiêu chí năng lực (tuỳ chọn)" aria-label={`Mô tả cấp ${l}`}
        className="mt-1 h-8 w-full rounded-md border border-transparent bg-transparent px-1.5 text-[12.5px] text-slate-400 placeholder:text-slate-600 hover:border-slate-700 focus:border-slate-600" />

      <div className="mt-2 text-[11px] uppercase tracking-wider text-slate-500">Lịch sử điều chỉnh đơn giá</div>
      {!rows.length ? <div className="py-1.5 text-[12.5px] text-slate-600">Chưa có mức đơn giá nào.</div> : (
        <table className="mt-1 w-full text-[12.5px]">
          <tbody>
            {rows.map((x, i) => {
              const prev = rows[i + 1], pct = prev && prev.rate ? ((x.rate - prev.rate) / prev.rate) * 100 : null;
              const active = cur && cur.id === x.id, future = x.valid_from > today;
              return (
                <tr key={x.id} className="border-b border-slate-800/60 align-top">
                  <td className="py-1 pr-2 text-slate-400">{ddmm(x.valid_from)}{active && <span className="ml-1 rounded bg-teal-950 px-1 text-[10px] text-teal-300">đang áp dụng</span>}{future && <span className="ml-1 rounded bg-sky-950 px-1 text-[10px] text-sky-300">sắp áp dụng</span>}</td>
                  <td className="py-1 pr-2 text-right font-mono text-slate-100">{money(x.rate)}</td>
                  <td className={`py-1 pr-2 text-right font-mono text-[11.5px] ${pct == null ? "text-slate-600" : pct > 0 ? "text-rose-300" : pct < 0 ? "text-emerald-300" : "text-slate-500"}`}>{pct == null ? "—" : `${pct > 0 ? "+" : ""}${pct.toFixed(1).replace(".", ",")}%`}</td>
                  <td className="py-1 pr-1 text-[11.5px] text-slate-500"><div>{x.note || ""}</div><div className="text-slate-600">{x.changed_by_name || ""}</div></td>
                  <td className="py-1"><div className="flex justify-end gap-1">
                    <button onClick={() => setF({ rate: digits(x.rate), from: x.valid_from, note: x.note || "", edit: x })} className={iconBtn} title="Sửa mức này"><Pencil size={13} /></button>
                    <button onClick={() => onDelRate(x)} className={iconBtn} title="Xoá mức này"><Trash2 size={13} /></button></div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {f ? (
        <div className="mt-2 grid gap-2 rounded-md border border-slate-700 p-2.5">
          <div className="text-[12px] text-slate-400">{f.edit ? `Sửa mức ${money(f.edit.rate)} đ/giờ` : cur ? "Thêm mức đơn giá mới" : "Nhập đơn giá"}</div>
          <input autoFocus inputMode="numeric" value={f.rate} onChange={(e) => setF({ ...f, rate: digits(e.target.value) })} placeholder="Đơn giá đ/giờ, vd 185.000"
            aria-label="Đơn giá giờ" className={`font-mono ${inputCls}`} />
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border border-slate-700">
              {[[true, "Từ đầu"], [false, "Từ ngày"]].map(([k, t]) => <button key={t} type="button" aria-pressed={(f.from === RATE_START) === k} onClick={() => setF({ ...f, from: k ? RATE_START : f.from === RATE_START ? today : f.from })}
                className={`h-11 px-3 text-[13px] ${(f.from === RATE_START) === k ? "bg-teal-950 text-teal-300" : "text-slate-400 hover:text-slate-200"}`}>{t}</button>)}
            </div>
            {f.from === RATE_START ? <span className="text-[12px] text-slate-500">áp dụng cho mọi giờ đã chấm</span> : <DateField value={f.from} onChange={(v) => setF({ ...f, from: v })} className="w-[170px]" />}
          </div>
          <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Ghi chú, vd Tăng lương 2027" aria-label="Ghi chú"
            className={inputCls} />
          <div className="flex justify-end gap-2">
            <button onClick={() => setF(null)} className={btnGhost}>Huỷ</button>
            <button onClick={async () => { if (await onAddRate(l, f.rate, f.from, f.note, f.edit)) setF(null); }} className={btnPrimary}>Lưu đơn giá</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setF({ rate: "", from: rows.length ? today : RATE_START, note: "", edit: null })} className={`mt-2 ${btnGhost}`}><Plus size={14} /> {rows.length ? "Điều chỉnh đơn giá" : "Nhập đơn giá"}</button>
      )}

      <div className="mt-3 text-[11px] uppercase tracking-wider text-slate-500">Đang giữ cấp · {ppl.length} người</div>
      <div className="mt-1 flex flex-wrap gap-1">
        {ppl.length ? ppl.map((e) => <span key={e.id} className="rounded border border-slate-700 px-1.5 py-0.5 text-[11.5px] text-slate-300">{e.name}</span>)
          : <span className="text-[12px] text-slate-600">Chưa ai.</span>}
      </div>
    </div>
  );
}
