/* ARTIUS TIME v13.82 — Cấp bậc năng lực + chi phí nhân công (Nhân sự › Tác vụ › Phòng ban & vai trò).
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
import { ChevronRight, LayoutList, PanelsTopLeft, Plus, Trash2, X } from "lucide-react";
import { fmt } from "../core/date.jsx";
import { isResigned, levelHistoryOf } from "../core/domain.jsx";
import { DateField, btnGhost, btnPrimary, iconBtn, inputCls } from "../core/ui.jsx";
import { RATE_SQL_HINT, delRate, isMissingRateTable, loadRates, money, rateOn, ratesOf, setRate } from "./levelRates.js";

const LEVEL_RE = /^[A-Z0-9][A-Z0-9-]{0,9}$/;
const panel = "rounded-xl border border-slate-800 bg-slate-900";
const ddmm = (d) => (d ? d.split("-").reverse().join("/") : "");
const seg = (on) => `inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] ${on ? "bg-teal-950 text-teal-300" : "text-slate-400 hover:text-slate-200"}`;

export function LevelBoard({ cfg, saveCfg, flash, roles, parentMap }) {
  const [view, setView] = useState(() => { try { return localStorage.getItem("artius.levelView") === "b" ? "b" : "a"; } catch { return "a"; } });
  const go = (v) => { setView(v); try { localStorage.setItem("artius.levelView", v); } catch { /* bỏ qua */ } };
  const [selRole, setSelRole] = useState("");
  const [rates, setRates] = useState(null);       // null = đang tải
  const [rateErr, setRateErr] = useState("");
  const reload = useCallback(() => loadRates().then((r) => { setRates(r); setRateErr(""); })
    .catch((e) => { setRates([]); setRateErr(isMissingRateTable(e) ? RATE_SQL_HINT : `Chưa tải được đơn giá — ${e?.message || e}`); }), []);
  useEffect(() => { reload(); }, [reload]);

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
  const removeLevel = async (r, l) => { const ok = await setLevels(r, (r.levels || []).filter((x) => x !== l)); if (ok !== false) flash(`Đã bỏ cấp ${l}.`); };
  const setDesc = (l, desc) => {
    const d = String(desc || "").trim();
    if ((info[l]?.desc || "") === d) return;
    const next = { ...info, [l]: { ...(info[l] || {}), desc: d } };
    if (!d) delete next[l].desc;
    if (!Object.keys(next[l]).length) delete next[l];
    saveCfg({ ...cfg, levelInfo: next });
  };

  /* ---------- đơn giá (bảng riêng) ---------- */
  const addRate = async (l, rate, from, note) => {
    const n = Number(String(rate).replace(/[.,\s]/g, ""));
    if (!Number.isFinite(n) || n <= 0) { flash("Nhập đơn giá giờ là số dương (đồng / giờ).", "err"); return false; }
    if (!from) { flash("Chọn ngày bắt đầu áp dụng.", "err"); return false; }
    try { await setRate(l, n, from, note); await reload(); flash(`Đã lưu đơn giá ${l}: ${money(n)} đ/giờ từ ${ddmm(from)}.`); return true; }
    catch (e) { flash(isMissingRateTable(e) ? RATE_SQL_HINT : `Chưa lưu được — ${e?.message || e}`, "err"); return false; }
  };
  const removeRate = async (x) => {
    try { await delRate(x.id); await reload(); flash(`Đã xoá mức ${money(x.rate)} đ/giờ (${x.level}, từ ${ddmm(x.valid_from)}).`); }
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
            onAdd={addLevel} onRemove={removeLevel} onDesc={setDesc} onOpen={openB} />
        : <DetailView parents={parents} kidsOf={kidsOf} info={info} rates={rates} holders={holders} today={today}
            sel={selRole || parents.find((r) => (r.levels || []).length)?.id || parents[0]?.id} onSel={setSelRole}
            onAdd={addLevel} onDesc={setDesc} onAddRate={addRate} onDelRate={removeRate} />}
    </div>
  );
}

/* ---------- A. Bảng ---------- */
function TableView({ parents, kidsOf, info, rates, holders, today, onAdd, onRemove, onDesc, onOpen }) {
  const [draft, setDraft] = useState({});
  return (
    <div className="overflow-x-auto px-3 pb-3 md:px-4">
      <table className="w-full min-w-[820px] text-[13px]">
        <thead><tr className="text-left text-[11px] text-slate-500">
          <th className="w-[110px] py-2 pr-2 font-medium">Cấp</th>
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
                      <td className="py-1.5 pr-2 font-mono text-slate-100">{l}</td>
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
                        <button onClick={() => onRemove(r, l)} className={iconBtn} title="Bỏ cấp (chỉ được khi chưa ai giữ)"><Trash2 size={14} /></button>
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
function DetailView({ parents, kidsOf, info, rates, holders, today, sel, onSel, onAdd, onDesc, onAddRate, onDelRate }) {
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
              cur={rateOn(rates, l, today)} ppl={holders.now.get(l) || []} today={today} onDesc={onDesc} onAddRate={onAddRate} onDelRate={onDelRate} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function LevelCard({ l, desc, hist, cur, ppl, today, loading, onDesc, onAddRate, onDelRate }) {
  const [f, setF] = useState(null);   // { rate, from, note } khi đang điều chỉnh
  const rows = [...hist].reverse();   // mới nhất trên
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-base font-medium text-slate-100">{l}</span>
        <span className="ml-auto font-mono text-sm text-slate-100">{loading ? "…" : cur ? `${money(cur.rate)} đ/giờ` : <span className="text-amber-400">chưa có đơn giá</span>}</span>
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
                  <td className="py-1 text-right"><button onClick={() => onDelRate(x)} className={iconBtn} title="Xoá mức này (nhập nhầm)"><X size={13} /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {f ? (
        <div className="mt-2 grid gap-2 rounded-md border border-slate-800 p-2 sm:grid-cols-[1fr_auto]">
          <input autoFocus inputMode="numeric" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} placeholder="Đơn giá đ/giờ, vd 185000"
            aria-label="Đơn giá giờ" className={`font-mono ${inputCls}`} />
          <DateField value={f.from} onChange={(v) => setF({ ...f, from: v })} className="w-[170px]" />
          <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Ghi chú, vd Tăng lương 2027" aria-label="Ghi chú"
            className={`sm:col-span-2 ${inputCls}`} />
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button onClick={() => setF(null)} className={btnGhost}>Huỷ</button>
            <button onClick={async () => { if (await onAddRate(l, f.rate, f.from, f.note)) setF(null); }} className={btnPrimary}>Lưu đơn giá</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setF({ rate: "", from: today, note: "" })} className={`mt-2 ${btnGhost}`}><Plus size={14} /> Điều chỉnh đơn giá</button>
      )}

      <div className="mt-3 text-[11px] uppercase tracking-wider text-slate-500">Đang giữ cấp · {ppl.length} người</div>
      <div className="mt-1 flex flex-wrap gap-1">
        {ppl.length ? ppl.map((e) => <span key={e.id} className="rounded border border-slate-700 px-1.5 py-0.5 text-[11.5px] text-slate-300">{e.name}</span>)
          : <span className="text-[12px] text-slate-600">Chưa ai.</span>}
      </div>
    </div>
  );
}
