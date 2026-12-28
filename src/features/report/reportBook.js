/* ARTIUS TIME v13.89 — FILE EXCEL BÁO CÁO MỘT DỰ ÁN (nút "PDF · Excel" ở Dashboard): 1 sheet "Báo cáo", cùng số liệu với PDF,
   dựng bằng đúng sheet dự án của file dữ liệu chấm công (hoursProjectSheet.reportSheet) nên có biểu đồ Excel thật ở mục 1 và 7. */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { reportSheet } from "../hoursProjectSheet.js";
import { attachCharts, patchSheet } from "../xlsxParts.js";
import { prepareReport } from "./reportHtml.js";
import { reportFileName } from "./reportName.js";
import { header, loadLib, makeGrid, st, toSheet } from "./reportXlsx.js";

const SHEET = "Báo cáo";

export async function buildReportXlsx(m) {
  prepareReport(m);
  const X = await loadLib(), wb = X.utils.book_new(), name = reportFileName(m);
  let s;
  if (m.total) s = reportSheet(X, m, { sheet: SHEET, footer: name });
  else {
    const g = makeGrid(); header(g, m, 8, true); g.box(4, 0, 4, 8, "Chưa có giờ đã gửi trong phạm vi này.", st({ c: "#64748b" }));
    s = { ws: toSheet(X, g, [12, 38, ...Array(7).fill(10)]), freeze: [3, 0] };
  }
  X.utils.book_append_sheet(wb, s.ws, SHEET);
  wb.Props = { Title: name, Author: m.me || "ARTIUS TIME", Company: "ARTIUS" };
  const files = unzipSync(new Uint8Array(X.write(wb, { bookType: "xlsx", type: "array", compression: true }))), k = "xl/worksheets/sheet1.xml";
  files[k] = strToU8(patchSheet(strFromU8(files[k]), s));
  if (s.charts) attachCharts(files, 1, 0, s.charts, s.ext, strToU8, strFromU8);
  return { name: `${name}.xlsx`, bytes: zipSync(files, { level: 6 }) };
}

export async function downloadReportXlsx(m) {
  const { name, bytes } = await buildReportXlsx(m);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return name;
}
