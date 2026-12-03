/* ARTIUS TIME v13.82 — Cấp bậc năng lực qua Excel (quyết định 5.2: HR gửi một bảng, nhập một lần).
   1. Admin tải FILE MẪU: sheet "Danh sách cấp" (mỗi vai trò chính một dòng) + sheet "Cấp nhân sự" (mỗi người một dòng,
      đã điền sẵn mã, tên, phòng, vai trò, cấp hiện tại). HR chỉ điền cột CẤP và TỪ NGÀY.
   2. Admin tải lên → đọc + kiểm tra (readLevelFile) → xem tóm tắt → xác nhận → planLevelImport trả về thiết lập mới để lưu.
   Luật: ô CẤP trống = giữ nguyên người đó. CẤP giống cấp hiện tại = giữ nguyên. TỪ NGÀY trống = "từ trước" nếu người đó
   chưa từng có cấp, = hôm nay nếu đổi từ cấp khác. Cấp phải thuộc danh sách cấp của vai trò (vai trò con theo team).
   Ngày không được ở tương lai. Dòng lỗi bị bỏ qua và liệt kê ra, các dòng đúng vẫn nhập. */
import { fmt } from "../core/date.jsx";
import { loadXlsx } from "../core/db.jsx";
import { changeLevel, isResigned, levelHistoryOf, roleParentMap } from "../core/domain.jsx";

const S_ROLES = "Danh sách cấp", S_EMP = "Cấp nhân sự";
const LEVEL_RE = /^[A-Z0-9][A-Z0-9-]{0,9}$/;
const splitLv = (v) => [...new Set(String(v ?? "").split(/[,;\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean))];

export async function exportLevelTemplate(cfg) {
  const XLSX = await loadXlsx();
  XLSX.writeFile(buildLevelTemplate(XLSX, cfg), `ARTIUS_cap-bac_mau_${fmt(new Date())}.xlsx`);
}
export function buildLevelTemplate(XLSX, cfg) {
  const wb = XLSX.utils.book_new();
  const pm = roleParentMap(cfg);
  const parents = (cfg.roles || []).filter((r) => !pm[r.id]);
  const r1 = [["Mã vai trò (không sửa)", "Tên vai trò", "Vai trò gộp vào (dùng chung cấp)", "CÁC CẤP — điền, cách nhau dấu phẩy (vd PM1, PM2, PM3)"]];
  for (const r of parents) r1.push([r.id, r.name || "", Object.keys(pm).filter((k) => pm[k] === r.id).join(", "), (r.levels || []).join(", ")]);
  const ws1 = XLSX.utils.aoa_to_sheet(r1);
  ws1["!cols"] = [{ wch: 20 }, { wch: 26 }, { wch: 26 }, { wch: 52 }];
  XLSX.utils.book_append_sheet(wb, ws1, S_ROLES);

  const r2 = [["ID (không sửa)", "Mã NV", "Họ tên", "Phòng ban", "Vai trò", "Cấp của vai trò", "Cấp hiện tại", "CẤP — điền", "TỪ NGÀY — dd/mm/yyyy (trống = từ trước)"]];
  const emps = (cfg.employees || []).filter((e) => !isResigned(e))
    .sort((a, b) => (a.dept || "").localeCompare(b.dept || "", "vi") || (a.name || "").localeCompare(b.name || "", "vi"));
  for (const e of emps) {
    const p = pm[e.role] || e.role;
    const lv = (cfg.roles || []).find((r) => r.id === p)?.levels || [];
    r2.push([e.id, e.code || "", e.name || "", e.dept || "", e.role || "", lv.join(", "), e.level || "", "", ""]);
  }
  const ws2 = XLSX.utils.aoa_to_sheet(r2);
  ws2["!cols"] = [{ wch: 16 }, { wch: 9 }, { wch: 26 }, { wch: 14 }, { wch: 10 }, { wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 26 }];
  XLSX.utils.book_append_sheet(wb, ws2, S_EMP);

  const ws3 = XLSX.utils.aoa_to_sheet([
    ["Hướng dẫn"],
    ["1. Sheet \"Danh sách cấp\": điền các cấp của từng vai trò chính ở cột CÁC CẤP. Vai trò gộp vào team dùng chung cấp của team."],
    ["2. Sheet \"Cấp nhân sự\": điền CẤP cho từng người (phải là một cấp của vai trò người đó). Để trống = giữ nguyên."],
    ["3. TỪ NGÀY: ngày bắt đầu giữ cấp đó. Trống = từ trước (người chưa có cấp) hoặc hôm nay (người đổi sang cấp khác)."],
    ["   Không điền ngày ở tương lai. Lên cấp giữa năm: điền đúng ngày lên cấp để giờ công trước đó vẫn tính cấp cũ."],
    ["4. Không sửa cột ID, Mã vai trò. Không thêm / xoá dòng người."],
  ]);
  ws3["!cols"] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(wb, ws3, "Hướng dẫn");
  return wb;
}

/* ngày trong ô Excel: số serial, Date, "dd/mm/yyyy", "yyyy-mm-dd" → "YYYY-MM-DD" | "" | null (sai) */
const cellDate = (v) => {
  if (v === undefined || v === null || String(v).trim() === "") return "";
  if (v instanceof Date && !isNaN(v)) return fmt(v);
  if (typeof v === "number") { const d = new Date(Math.round((v - 25569) * 864e5)); return isNaN(d) ? null : fmt(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) { const d = new Date(+m[3], +m[2] - 1, +m[1]); return d.getDate() === +m[1] && d.getMonth() === +m[2] - 1 ? fmt(d) : null; }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getDate() === +m[3] ? fmt(d) : null; }
  return null;
};

/* Đọc file + kiểm tra → { next (thiết lập mới), roleChanges: [{ id, from, to }], empChanges: [{ name, from, to, since }], errors: [] } */
export async function readLevelFile(file, cfg) {
  const XLSX = await loadXlsx();
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sh1 = wb.Sheets[S_ROLES], sh2 = wb.Sheets[S_EMP];
  if (!sh1 && !sh2) throw new Error(`File không có sheet "${S_ROLES}" hoặc "${S_EMP}" — hãy dùng file mẫu tải từ app.`);
  const errors = [], today = fmt(new Date());
  const pm = roleParentMap(cfg);

  /* 1. danh sách cấp */
  const roles = (cfg.roles || []).map((r) => ({ ...r }));
  const roleChanges = [];
  if (sh1) {
    const rows = XLSX.utils.sheet_to_json(sh1, { header: 1, defval: "" }).slice(1);
    for (const [i, row] of rows.entries()) {
      const rid = String(row[0] || "").trim(); if (!rid) continue;
      const r = roles.find((x) => x.id === rid);
      if (!r) { errors.push(`${S_ROLES} dòng ${i + 2}: không có vai trò ${rid}.`); continue; }
      if (pm[rid]) { errors.push(`${S_ROLES} dòng ${i + 2}: ${rid} gộp vào ${pm[rid]} — đặt cấp ở dòng ${pm[rid]}.`); continue; }
      const list = splitLv(row[3]);
      const bad = list.find((x) => !LEVEL_RE.test(x));
      if (bad) { errors.push(`${S_ROLES} dòng ${i + 2}: mã cấp "${bad}" không hợp lệ.`); continue; }
      if (JSON.stringify(list) !== JSON.stringify(r.levels || [])) { roleChanges.push({ id: rid, from: r.levels || [], to: list }); if (list.length) r.levels = list; else delete r.levels; }
    }
    const owner = new Map();
    for (const r of roles) for (const l of r.levels || []) {
      if (owner.has(l)) errors.push(`Cấp ${l} có ở cả ${owner.get(l)} và ${r.id} — mỗi cấp chỉ thuộc một vai trò.`); else owner.set(l, r.id);
    }
    if (errors.some((x) => x.startsWith("Cấp "))) return { next: null, roleChanges, empChanges: [], errors };
  }
  const lvOf = (rid) => roles.find((r) => r.id === (pm[rid] || rid))?.levels || [];

  /* 2. cấp từng người */
  let employees = cfg.employees || [];
  const empChanges = [];
  if (sh2) {
    const byId = new Map(employees.map((e) => [e.id, e]));
    const rows = XLSX.utils.sheet_to_json(sh2, { header: 1, defval: "", raw: true }).slice(1);
    const upd = new Map();
    for (const [i, row] of rows.entries()) {
      const id = String(row[0] || "").trim(), lv = String(row[7] || "").trim().toUpperCase();
      if (!id || !lv) continue;
      const e = byId.get(id);
      if (!e) { errors.push(`${S_EMP} dòng ${i + 2}: không tìm thấy nhân sự (ID ${id}).`); continue; }
      const allowed = lvOf(e.role);
      if (!allowed.includes(lv)) { errors.push(`${S_EMP} dòng ${i + 2} (${e.name}): cấp ${lv} không thuộc vai trò ${e.role || "(chưa có)"}${allowed.length ? ` — chọn ${allowed.join(", ")}` : " — vai trò chưa có danh sách cấp"}.`); continue; }
      const since = cellDate(row[8]);
      if (since === null) { errors.push(`${S_EMP} dòng ${i + 2} (${e.name}): ngày "${row[8]}" không đọc được — ghi dd/mm/yyyy.`); continue; }
      if (since && since > today) { errors.push(`${S_EMP} dòng ${i + 2} (${e.name}): ngày ${since} ở tương lai.`); continue; }
      if ((e.level || "") === lv) continue;
      const hadLevel = levelHistoryOf(e).length > 0;
      const from = since || (hadLevel ? today : "");
      upd.set(id, changeLevel(e, lv, from));
      empChanges.push({ name: e.name, from: e.level || "", to: lv, since: from });
    }
    employees = employees.map((e) => upd.get(e.id) || e);
  }
  /* cấp bị bỏ khỏi danh sách mà vẫn có người giữ (kể cả lịch sử) → không cho */
  const known = new Set(roles.flatMap((r) => r.levels || []));
  const orphan = new Set();
  for (const e of employees) for (const h of levelHistoryOf(e)) if (h.level && !known.has(h.level)) orphan.add(h.level);
  if (orphan.size) errors.push(`Cấp ${[...orphan].join(", ")} vẫn có người giữ nhưng không còn trong danh sách cấp — không nhập. Giữ lại cấp đó trong sheet "${S_ROLES}".`);
  return { next: orphan.size ? null : { ...cfg, roles, employees }, roleChanges, empChanges, errors };
}
