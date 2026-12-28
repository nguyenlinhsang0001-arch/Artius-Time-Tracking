/* ARTIUS TIME v13.89 — GIỜ THEO CẤP BẬC & CHI PHÍ NHÂN CÔNG TRỰC TIẾP. MỘT CHỖ TÍNH — báo cáo dự án (PDF, Excel) và
   file dữ liệu chấm công cùng gọi. Luật (Sang chốt 28/12/2026):
     · Chi phí một dòng giờ = giờ × đơn giá của CẤP TẠI NGÀY CHẤM (artius_hours.cap_bac), đơn giá có hiệu lực tại ngày đó.
     · Tăng ca (khung OT) nhân thêm hệ số: khung giờ, hoặc hệ số riêng của Chủ nhật / ngày lễ (domain.otRateFor).
     · Đơn giá giờ là TỔNG chi phí của nhân sự. Đây là chi phí trực tiếp: CHƯA gồm giờ quản lý chung, BOD, phòng ban phụ trợ, phí chung.
     · Chưa có cấp, hoặc cấp chưa có đơn giá tại ngày đó → KHÔNG đoán: giờ vẫn đếm, tiền để trống và báo số giờ chưa tính.
   rates = null: người xem không được thấy tiền (trưởng phòng) → chỉ có giờ. rates = []: được xem nhưng chưa nhập đơn giá. */
import { makeHolidayIndex } from "./date.jsx";
import { NO_LEVEL, isOtId, levelOn, otDayKind, otRateFor, parentRole, roleTitle } from "./domain.jsx";

/* → hàm tính một dòng giờ: { level, h, ot, w (giờ quy đổi), rate, cost } ; rate / cost = null khi chưa tính được */
export function costOfRow({ cfg, rates, empById, taskById }) {
  const hol = makeHolidayIndex(cfg?.holidays || []), byLevel = new Map();
  for (const r of rates || []) byLevel.set(r.level, [...(byLevel.get(r.level) || []), r]);
  for (const l of byLevel.values()) l.sort((a, b) => a.valid_from.localeCompare(b.valid_from));
  return (r) => {
    const h = Number(r.gio) || 0, ot = isOtId(r.task_id), level = r.cap_bac ?? levelOn(empById.get(r.emp_id), r.ngay);
    const w = ot ? h * otRateFor(cfg, taskById.get(r.task_id), otDayKind(r.ngay, hol)) : h;
    let rate = null; if (level) for (const x of byLevel.get(level) || []) if (x.valid_from <= r.ngay) rate = Number(x.rate);
    return { level: level || "", h, ot, w, rate, cost: rate == null ? null : w * rate };
  };
}

/* chuỗi cấp của một người theo thời gian, bỏ trùng liền nhau: "2D-02 → 2D-01"; list = [[ngày, cấp]] */
export function levelTrail(list) {
  const out = [];
  for (const [, l] of [...list].sort((a, b) => a[0].localeCompare(b[0]))) if (out[out.length - 1] !== l) out.push(l);
  return out.some(Boolean) ? out.map((l) => l || "chưa có cấp").join(" → ") : "";
}

/* bảng giờ + chi phí: cấp › nhân sự. Người đổi cấp giữa chừng nằm ở cả hai cấp, mỗi nơi đúng phần giờ của cấp đó. */
export function levelCost({ cfg, rows, rates, empById, taskById, pm }) {
  const calc = costOfRow({ cfg, rates, empById, taskById });
  const node = (x) => ({ ...x, h: 0, n: 0, ot: 0, w: 0, nCost: 0, oCost: 0, cost: 0, miss: 0, rates: [] });
  const put = (o, c) => {
    o.h += c.h; if (c.ot) { o.ot += c.h; o.w += c.w; } else o.n += c.h;
    if (c.cost == null) { o.miss += c.h; return; }
    o.cost += c.cost; if (c.ot) o.oCost += c.cost; else o.nCost += c.cost;
    if (!o.rates.includes(c.rate)) o.rates.push(c.rate);
  };
  const map = new Map(), sum = node({});
  for (const r of [...rows].sort((a, b) => a.ngay.localeCompare(b.ngay))) {
    const c = calc(r), e = empById.get(r.emp_id), role = r.vai_tro || e?.role || "";
    if (!map.has(c.level)) map.set(c.level, node({ level: c.level, name: c.level || NO_LEVEL, role: parentRole(pm, role), mem: new Map() }));
    const L = map.get(c.level);
    if (!L.mem.has(r.emp_id)) L.mem.set(r.emp_id, node({ id: r.emp_id, name: e?.name || "(nhân sự đã xoá)", role }));
    const p = L.mem.get(r.emp_id); p.role = role;
    for (const o of [sum, L, p]) put(o, c);
  }
  /* thứ tự: vai trò ở Thiết lập, trong vai trò theo danh sách cấp (cấp 1 cao nhất đứng trước), chưa có cấp ở cuối */
  const order = new Map(); (cfg?.roles || []).forEach((r) => (r.levels || []).forEach((l) => { if (!order.has(l)) order.set(l, order.size); }));
  const list = [...map.values()].sort((a, b) => (!a.level) - (!b.level) || (order.get(a.level) ?? 999) - (order.get(b.level) ?? 999) || a.name.localeCompare(b.name, "vi"))
    .map((L) => ({ ...L, role: L.level ? roleTitle(L.role) || L.role : "", mem: [...L.mem.values()].map((p) => ({ ...p, role: roleTitle(p.role) || p.role })).sort((a, b) => b.h - a.h) }));
  const none = list.find((L) => !L.level), noRate = list.filter((L) => L.level && L.miss > 0);
  return { show: Array.isArray(rates), empty: Array.isArray(rates) && !rates.length, list, sum, none: none || null, noRate };
}
/* ghi chú phần giờ chưa ra tiền — mỗi câu một dòng */
export function costNotes(c, f, full = false) {
  const out = [];
  if (c.none) out.push(`Chưa có cấp: ${c.none.mem.map((p) => p.name).join(", ")} (${f(c.none.h)} h)${c.show ? " — chưa tính tiền" : ""}.`);
  if (!c.show) return out;
  if (c.empty) out.push("Chưa nhập đơn giá giờ theo cấp (Nhân sự › Tác vụ › Phòng ban & vai trò) nên chưa có chi phí.");
  else if (c.noRate.length) out.push(`Chưa có đơn giá tại ngày chấm: ${c.noRate.map((L) => `${L.level} (${f(L.miss)} h)`).join(", ")} — chưa tính tiền.`);
  out.push(`Chi phí nhân công trực tiếp; tăng ca đã nhân hệ số. ${full ? "Giờ ngoài dự án và phí chung: xem mục 12." : "Chưa gồm giờ quản lý chung, BOD, phòng ban phụ trợ và phí chung."}`);
  return out;
}
export const moneyText = (n) => (n == null ? "—" : Math.round(n).toLocaleString("vi-VN"));
/* tiền / đơn giá của một dòng: chưa có giờ nào ra tiền → null; đổi giá giữa chừng → "100.000 → 120.000" */
export const costOrNull = (o) => (o.rates.length ? o.cost : null);
export const rateText = (o) => (o.rates.length ? o.rates.map(moneyText).join(" → ") : "—");
