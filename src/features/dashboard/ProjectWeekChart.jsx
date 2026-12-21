/* ARTIUS TIME v13.79 — Biểu đồ giờ THEO TUẦN CỦA CẢ DỰ ÁN + đường KẾ HOẠCH (thay đường "trung bình 4 tuần").
   · Cột = giờ đã gửi của cả dự án trong tuần, chồng màu theo giai đoạn (giai đoạn đang xem đậm, giai đoạn khác nhạt).
   · Đường nét đứt = giờ kế hoạch của tuần đó = số người kế hoạch (cộng mọi vai trò của dự án) × giờ chuẩn một tuần.
   · Kế hoạch đọc từ lưới Kế hoạch (chỉ đọc). Không đọc được / dự án chưa có kế hoạch → chỉ vẽ cột và ghi rõ, không báo lỗi.
   · Tuần chưa qua hết thì không đưa vào dòng tổng kết "thực tế so với kế hoạch".
   · v13.85: tổng kết tính từ CỘT KẾ HOẠCH ĐẦU TIÊN của dự án (kể cả trước tuần chấm công đầu tiên) tới tuần đã qua gần nhất,
     không chỉ 16 tuần đang vẽ; thứ Hai thứ 5 của tháng chia đôi kế hoạch cột 4 với thứ Hai trước nó (planCalc.planHoursOfWeek). */
import React, { useEffect, useMemo, useState } from "react";
import { addDays, fmt, mondayOf, parseD, weeklyTarget } from "../../core/date.jsx";
import { PHASES, fmtH, phaseColor } from "../../core/domain.jsx";
import { isLight } from "../../core/theme.jsx";
import { firstPlanMonday, joinYears, normalizeYear, planHoursOfWeek } from "../planning/planCalc.js";
import { loadPlan } from "../planning/planStore.js";

export const WEEKS_SHOWN = 16;
const cache = new Map();   // năm -> { at, p: Promise } ; giữ 60 giây để mở nhiều dự án liên tiếp không hỏi lại
const planOfYear = (y, soft = false) => {
  const c = cache.get(y);
  if (c && Date.now() - c.at < 60000) return soft ? c.p.catch(() => ({})) : c.p;
  const p = loadPlan(y).then((r) => normalizeYear(r, y)).catch((e) => { cache.delete(y); throw e; });
  cache.set(y, { at: Date.now(), p });
  return soft ? p.catch(() => ({})) : p;
};
const ddmm = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

/* byWeek: { "YYYY-MM-DD"(thứ Hai): { P1: giờ, P2: giờ, … } } của MỘT dự án */
export function ProjectWeekChart({ projectId, byWeek, selPhase, hoursCfg, isOpen }) {
  const std = weeklyTarget(hoursCfg) || 44;
  const thisMon = fmt(mondayOf(new Date()));
  /* v13.85 — kế hoạch đọc thêm năm trước năm chấm công đầu tiên (kế hoạch có thể bắt đầu sớm hơn) */
  const ks = useMemo(() => Object.keys(byWeek || {}).sort(), [byWeek]);
  const y0 = ks.length ? parseD(ks[0]).getFullYear() - 1 : null;
  const y1 = ks.length ? Math.max(parseD(ks[ks.length - 1]).getFullYear(), new Date().getFullYear()) : null;
  const [plan, setPlan] = useState(undefined);   // undefined = đang tải · null = không đọc được · object = lưới
  useEffect(() => {
    if (y0 == null) return undefined;
    let alive = true; setPlan(undefined);
    const ys = []; for (let y = y0; y <= y1; y++) ys.push(y);
    Promise.all(ys.map((y) => planOfYear(y, y === y0)))   // năm trước: không có lưới cũng không sao
      .then((parts) => alive && setPlan(joinYears(parts)))
      .catch(() => alive && setPlan(null));
    return () => { alive = false; };
  }, [y0, y1]);

  /* mọi tuần từ cột kế hoạch đầu tiên (hoặc tuần chấm đầu tiên, cái nào sớm hơn) tới tuần chấm cuối / tuần này */
  const weeks = useMemo(() => {
    if (!ks.length) return [];
    const lastD = parseD(ks[ks.length - 1]);
    const near = (parseD(thisMon) - lastD) / 864e5 <= 56;
    const end = isOpen && near && ks[ks.length - 1] < thisMon ? parseD(thisMon) : lastD;
    const fp = plan ? firstPlanMonday(plan, projectId, y0) : null;
    const start = fp && fp < parseD(ks[0]) ? fp : parseD(ks[0]);
    const out = [];
    for (let m = start; m <= end; m = addDays(m, 7)) out.push(fmt(m));
    return out;
  }, [ks, thisMon, isOpen, plan, projectId, y0]);

  const all = useMemo(() => weeks.map((mon) => {
    const ph = byWeek[mon] || {};
    const h = Object.values(ph).reduce((a, v) => a + v, 0);
    const kh = plan ? planHoursOfWeek(plan, projectId, y0, y1 - y0 + 1, parseD(mon), std) : null;
    return { mon, ph, h, kh, past: mon < thisMon };
  }), [weeks, byWeek, plan, projectId, std, y0, y1, thisMon]);
  const rows = all.slice(-WEEKS_SHOWN);   // vẽ 16 tuần gần nhất; dòng tổng kết tính CẢ dự án

  if (!weeks.length) return null;
  const hasPlan = all.some((r) => r.kh > 0);
  const W = 520, H = 150, padX = 28, n = rows.length, bw = (W - padX * 2) / n;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.h, r.kh || 0))) * 1.15;
  const ax = isLight() ? "#475569" : "#94a3b8", lab = "#64748b", PLAN = isLight() ? "#0284c7" : "#38bdf8";
  const done = all.filter((r) => r.past && r.kh != null);
  const sumH = done.reduce((a, r) => a + r.h, 0), sumK = done.reduce((a, r) => a + r.kh, 0);
  const diff = sumH - sumK;
  const ids = PHASES.filter((p) => p.active !== false).map((p) => p.id);
  const stepPts = rows.map((r, i) => {
    if (!hasPlan || r.kh == null) return null;
    const y = H - (r.kh / max) * H + 4, x0 = padX + i * bw + 1, x1 = padX + (i + 1) * bw - 1;
    return [x0, x1, y];
  });
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 24}`} width="100%" style={{ maxWidth: W }}>
        {rows.map((r, i) => {
          const x = padX + i * bw + 3, w = Math.max(2, bw - 6), cx = x + w / 2;
          let acc = 0;
          return (
            <g key={r.mon}>
              {ids.map((id) => {
                const v = r.ph[id] || 0; if (v <= 0) return null;
                const hh = (v / max) * H, y = H - ((acc + v) / max) * H + 4; acc += v;
                return <rect key={id} x={x} y={y} width={w} height={hh} fill={phaseColor(id)} opacity={!selPhase || selPhase === id ? 1 : 0.35} rx="2" />;
              })}
              <rect x={x} y={4} width={w} height={H} fill="transparent">
                <title>{`Tuần ${ddmm(parseD(r.mon))}: ${fmtH(r.h)} h` + (r.kh != null ? ` · kế hoạch ${fmtH(r.kh)} h` : "") + (r.past ? "" : " · tuần chưa xong")}</title>
              </rect>
              {r.h > 0 && <text x={cx} y={H - (r.h / max) * H} fill={ax} fontSize="10" textAnchor="middle" fontFamily="Consolas,monospace">{fmtH(r.h)}</text>}
              {(n <= 16 || i % 2 === 0) && <text x={cx} y={H + 18} fill={lab} fontSize="10" textAnchor="middle">{ddmm(parseD(r.mon))}</text>}
            </g>
          );
        })}
        {stepPts.map((p, i) => p && (
          <g key={`k${i}`}>
            <line x1={p[0]} x2={p[1]} y1={p[2]} y2={p[2]} stroke={PLAN} strokeWidth="2" strokeDasharray="5 3" />
            {stepPts[i + 1] && stepPts[i + 1][2] !== p[2] && <line x1={p[1]} x2={p[1]} y1={p[2]} y2={stepPts[i + 1][2]} stroke={PLAN} strokeWidth="1" opacity=".5" />}
          </g>
        ))}
      </svg>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
        {ids.filter((id) => rows.some((r) => r.ph[id] > 0)).map((id) => (
          <span key={id}><span className="mr-1 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: phaseColor(id) }} />{id}</span>
        ))}
        {hasPlan && <span><span className="mr-1 inline-block w-3.5 border-t-2 border-dashed align-middle" style={{ borderColor: PLAN }} />
          <span style={{ color: PLAN }}>Kế hoạch</span> (số người × {fmtH(std)} h/tuần)</span>}
      </div>
      {plan === undefined ? <div className="mt-1 text-[11.5px] text-slate-600">Đang tải kế hoạch…</div>
        : plan === null ? <div className="mt-1 text-[11.5px] text-slate-600">Chưa đọc được kế hoạch — chỉ hiện giờ thực tế.</div>
        : !hasPlan ? <div className="mt-1 text-[11.5px] text-slate-600">Dự án chưa có kế hoạch trong các tuần này — chỉ hiện giờ thực tế.</div>
        : done.length > 0 && (
          <div className={`mt-1.5 text-[12px] ${Math.abs(diff) < 0.5 ? "text-slate-300" : diff > 0 ? "text-rose-300" : "text-teal-300"}`}>
            {all.length > rows.length ? "Cả dự án · " : ""}{done.length} tuần đã qua: thực tế <b>{fmtH(sumH)} h</b> / kế hoạch <b>{fmtH(sumK)} h</b>{" "}
            ({Math.abs(diff) < 0.5 ? "đúng kế hoạch" : <>{diff > 0 ? "+" : "−"}{fmtH(Math.abs(diff))} h</>})
          </div>)}
    </div>
  );
}
