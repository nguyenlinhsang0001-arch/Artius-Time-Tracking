/* ARTIUS TIME v13.80 — Xuất Excel lịch sử kế hoạch: danh sách các lần đổi + bảng xếp hạng (theo tháng và theo quý). */
import { loadXlsx } from "../../core/db.jsx";
import { describeRev, periodLabel, periodsOf, ranking, whenText } from "./planHistory.js";

const n2 = (n) => +Number(n || 0).toFixed(2);

export async function exportHistoryXlsx({ revs, projects }) {
  const XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  const pm = new Map(projects.map((p) => [p.id, p]));
  const pn = (pid) => pm.get(pid)?.name || `${pid} (đã xoá)`;
  const pc = (pid) => pm.get(pid)?.code || "";

  /* 1 — các lần đổi, mới nhất trước */
  const list = [["Thời gian", "Bắt đầu sửa", "Người sửa", "Loại", "Nhãn", "Mã DA", "Dự án", "Năm", "Thay đổi", "Tuần-người thêm", "Tuần-người bớt", "Tổng"]];
  const sorted = [...revs].sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)) || b.id - a.id);
  for (const r of sorted) {
    const d = describeRev(r);
    list.push([whenText(r.changed_at), r.kind === "edit" ? whenText(r.started_at) : "", r.kind === "edit" ? r.changed_by_name || "" : "",
      r.kind === "edit" ? "Sửa" : "Chốt bản", r.label || "", pc(r.project_id), pn(r.project_id), r.year,
      d.parts.map((p) => p.text).join("\n"), n2(d.plus), n2(d.minus), n2(d.delta)]);
  }
  const ws1 = XLSX.utils.aoa_to_sheet(list);
  ws1["!cols"] = [{ wch: 17 }, { wch: 17 }, { wch: 14 }, { wch: 9 }, { wch: 14 }, { wch: 10 }, { wch: 32 }, { wch: 6 }, { wch: 70 }, { wch: 9 }, { wch: 9 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, ws1, "Các lần đổi");

  /* 2 — xếp hạng: mọi tháng, rồi mọi quý */
  const rk = [["Kỳ", "#", "Mã DA", "Dự án", "Số lần đổi", "Tuần-người đổi", "Ai đổi"]];
  for (const by of ["m", "q"]) for (const p of periodsOf(revs, by))
    ranking(revs, by, p).forEach((r, k) => rk.push([periodLabel(p), k + 1, pc(r.pid), pn(r.pid), r.n, n2(r.vol), r.whoText]));
  const ws2 = XLSX.utils.aoa_to_sheet(rk);
  ws2["!cols"] = [{ wch: 13 }, { wch: 4 }, { wch: 10 }, { wch: 32 }, { wch: 10 }, { wch: 13 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, ws2, "Xếp hạng");

  const d = new Date(), pad = (x) => String(x).padStart(2, "0");
  XLSX.writeFile(wb, `ARTIUS_lich-su-ke-hoach_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.xlsx`);
}
