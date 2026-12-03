/* ARTIUS TIME v13.80 — Lịch sử kế hoạch: phần tính (không vẽ), dùng chung cho màn Lịch sử và file Excel.
   Một dòng lịch sử (artius_plan_rev) = một lần đổi kế hoạch của MỘT dự án trong MỘT năm:
     before / after = { vai trò: [số người từng cột tuần của năm đó (48 cột = 12 tháng × 4)] }, đã cắt số 0 ở cuối.
   Đơn vị: TUẦN-NGƯỜI = số người × 1 tuần (Sang chốt 03/12/2026, không quy ra giờ). */

const SLOTS = 4, PER_YEAR = 48;
const num = (v) => Number(v) || 0;
const arr = (x) => (Array.isArray(x) ? x.map(num) : []);
const EPS = 1e-6;
export const f2 = (n) => String(+Number(n).toFixed(2)).replace(".", ",");
export const slotLabel = (i) => `T${Math.floor(i / SLOTS) + 1}·${(i % SLOTS) + 1}`;
const rng = (a, b) => (a === b ? slotLabel(a) : `${slotLabel(a)}–${slotLabel(b)}`);
const pad2 = (n) => String(n).padStart(2, "0");
export const whenText = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
const firstNz = (a) => a.findIndex((v) => Math.abs(v) > EPS);
const lastNz = (a) => { for (let i = a.length - 1; i >= 0; i--) if (Math.abs(a[i]) > EPS) return i; return -1; };
const trim = (a) => a.slice(0, lastNz(a) + 1);

/* So một vai trò: trước (b) → sau (a). */
export const roleChange = (bRaw, aRaw) => {
  const b = arr(bRaw), a = arr(aRaw), n = Math.max(b.length, a.length);
  let plus = 0, minus = 0, lo = -1, hi = -1;
  for (let i = 0; i < n; i++) {
    const d = num(a[i]) - num(b[i]);
    if (Math.abs(d) <= EPS) continue;
    if (d > 0) plus += d; else minus -= d;
    if (lo < 0) lo = i; hi = i;
  }
  if (lo < 0) return null;
  const sb = b.reduce((x, y) => x + y, 0), sa = a.reduce((x, y) => x + y, 0);
  /* "dời": cùng hình dạng, chỉ trượt sang trái / phải */
  let shift = 0;
  if (Math.abs(sb - sa) <= EPS && sb > EPS) {
    const fb = firstNz(b), fa = firstNz(a), tb = trim(b).slice(fb), ta = trim(a).slice(fa);
    if (fb !== fa && tb.length === ta.length && tb.every((v, i) => Math.abs(v - ta[i]) <= EPS)) shift = fa - fb;
  }
  const kind = shift ? "shift" : minus <= EPS ? "add" : plus <= EPS ? "cut" : "mix";
  const fromB = firstNz(b), toB = lastNz(b), fromA = firstNz(a), toA = lastNz(a);
  return { kind, shift, plus, minus, delta: plus - minus, lo, hi, fromB, toB, fromA, toA, vol: Math.max(plus, minus) };
};

/* Mô tả một lần đổi: danh sách { role, text, c } + tổng. roleName: id → tên hiện cho người đọc. */
export const describeRev = (rev, roleName = (r) => r) => {
  const b = rev.before || {}, a = rev.after || {};
  const roles = [...new Set([...Object.keys(b), ...Object.keys(a)])].sort();
  const parts = [];
  let plus = 0, minus = 0, vol = 0;
  for (const r of roles) {
    const c = roleChange(b[r], a[r]);
    if (!c) continue;
    plus += c.plus; minus += c.minus; vol += c.vol;
    const nm = roleName(r);
    let text;
    if (c.kind === "shift") text = `${nm}: dời ${c.shift > 0 ? "+" : "−"}${Math.abs(c.shift)} tuần (${rng(c.fromB, c.toB)} → ${rng(c.fromA, c.toA)})`;
    else if (c.kind === "add") text = c.fromB < 0 ? `${nm}: thêm mới ${f2(c.plus)} tuần-người (${rng(c.lo, c.hi)})` : `${nm}: thêm ${f2(c.plus)} tuần-người (${rng(c.lo, c.hi)})`;
    else if (c.kind === "cut") text = c.fromA < 0 ? `${nm}: bỏ hết ${f2(c.minus)} tuần-người` : `${nm}: bớt ${f2(c.minus)} tuần-người (${rng(c.lo, c.hi)})`;
    else text = `${nm}: đổi lịch ${rng(c.lo, c.hi)} (+${f2(c.plus)} / −${f2(c.minus)}, tổng ${Math.abs(c.delta) <= EPS ? "0" : `${c.delta > 0 ? "+" : "−"}${f2(Math.abs(c.delta))}`})`;
    parts.push({ role: r, text, c });
  }
  return { parts, plus, minus, delta: plus - minus, vol };
};

/* ---------- số (n) cạnh tên dự án: số lần kế hoạch bị SỬA (không tính bản chốt) ---------- */
export const editCountByProject = (revs) => {
  const m = new Map();
  for (const r of revs || []) if (r.kind === "edit") m.set(r.project_id, (m.get(r.project_id) || 0) + 1);
  return m;
};

/* ---------- kỳ xếp hạng ---------- */
export const periodOf = (iso, by) => {
  const d = new Date(iso), y = d.getFullYear(), m = d.getMonth() + 1;
  return by === "q" ? `${y}-Q${Math.ceil(m / 3)}` : `${y}-${pad2(m)}`;
};
export const periodLabel = (k) => {
  const [y, x] = k.split("-");
  return x.startsWith("Q") ? `Quý ${x.slice(1)}/${y}` : `Tháng ${Number(x)}/${y}`;
};
export const periodsOf = (revs, by) =>
  [...new Set((revs || []).filter((r) => r.kind === "edit").map((r) => periodOf(r.changed_at, by)))].sort().reverse();

/* Bảng xếp hạng một kỳ: dự án đổi kế hoạch nhiều nhất (chỉ lần sửa, không tính chốt bản) */
export const ranking = (revs, by, period) => {
  const m = new Map();
  for (const r of revs || []) {
    if (r.kind !== "edit" || periodOf(r.changed_at, by) !== period) continue;
    const o = m.get(r.project_id) || { pid: r.project_id, n: 0, vol: 0, who: new Map(), last: "" };
    o.n += 1; o.vol += describeRev(r).vol;
    const w = r.changed_by_name || "(không rõ)"; o.who.set(w, (o.who.get(w) || 0) + 1);
    if (String(r.changed_at) > o.last) o.last = r.changed_at;
    m.set(r.project_id, o);
  }
  return [...m.values()]
    .map((o) => ({ ...o, whoText: [...o.who.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} (${v})`).join(", ") }))
    .sort((a, b) => b.n - a.n || b.vol - a.vol || String(b.last).localeCompare(String(a.last)));
};

/* ---------- so sánh hai bản ---------- */
/* Lưới hiện tại (nhiều năm nối nhau) → { vai trò: tuần } của một năm, cắt số 0 cuối */
export const currentOfYear = (plan, pid, year, start) => {
  const out = {}, k = (year - start) * PER_YEAR;
  for (const [rid, w] of Object.entries(plan?.[pid] || {})) {
    const t = trim(arr(w).slice(k, k + PER_YEAR));
    if (t.length) out[rid] = t;
  }
  return out;
};
/* Các bản chọn được của một dự án trong một năm, mới nhất trước. */
export const versionsOf = (revs, pid, year, current) => {
  const mine = (revs || []).filter((r) => r.project_id === pid && r.year === year).sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)) || b.id - a.id);
  const out = [];
  if (current) out.push({ key: "now", label: "Hiện tại", data: current });
  for (const r of mine) {
    if (r.kind === "snapshot") out.push({ key: `s${r.id}`, label: `Bản chốt ${r.label || ""} · ${whenText(r.changed_at).slice(0, 10)}`.replace("  ", " "), data: r.after || {} });
    else out.push({ key: `a${r.id}`, label: `Sau lần sửa ${whenText(r.changed_at)} — ${r.changed_by_name || "?"}`, data: r.after || {} });
  }
  const edits = mine.filter((r) => r.kind === "edit");
  if (edits.length) {
    const first = edits[edits.length - 1];
    out.push({ key: `b${first.id}`, label: `Trước lần sửa đầu tiên (${whenText(first.started_at).slice(0, 10)})`, data: first.before || {} });
  }
  return out;
};
/* Lưới so sánh: các vai trò × cột trong khoảng có số (của cả hai bản), kèm chênh lệch */
export const compareGrid = (A, B) => {
  const roles = [...new Set([...Object.keys(A || {}), ...Object.keys(B || {})])].sort();
  let lo = Infinity, hi = -1;
  for (const r of roles) for (const w of [arr(A?.[r]), arr(B?.[r])]) {
    const f = firstNz(w), l = lastNz(w);
    if (f >= 0) { lo = Math.min(lo, f); hi = Math.max(hi, l); }
  }
  if (hi < 0) return { roles: [], cols: [], rows: [] };
  const cols = []; for (let i = lo; i <= hi; i++) cols.push(i);
  const rows = roles.map((r) => {
    const a = arr(A?.[r]), b = arr(B?.[r]);
    return { role: r, cells: cols.map((i) => ({ i, a: num(a[i]), b: num(b[i]), d: num(b[i]) - num(a[i]) })) };
  }).filter((x) => x.cells.some((c) => c.a || c.b));
  return { roles: rows.map((x) => x.role), cols, rows };
};
