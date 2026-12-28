/* ARTIUS TIME v13.88 — phần XLSX mà thư viện xlsx-js-style không ghi được, dùng chung cho file dữ liệu chấm công:
   biểu đồ Excel thật (DrawingML), thanh dữ liệu màu đặc (data bar), link nội bộ. Thứ tự thẻ XML phải đúng chuẩn, sai là Excel báo file hỏng. */
import { st } from "./report/reportXlsx.js";

export const NUM = "General", LINK = "#2f4b7c", SUM = { b: true, bt: ["medium", "#1b2a49"] };
export const H1 = st({ sz: 14, b: true }), SUB = st({ c: "#64748b" });
export const r2 = (h) => Math.round((Number(h) || 0) * 100) / 100;
export const link = (ws, X, r, c, sheet) => { ws[X.utils.encode_cell({ r, c })].l = { Target: `#'${sheet.replace(/'/g, "''")}'!A1`, Tooltip: sheet }; };
export const pName = (p) => (p.code ? `${p.code} · ${p.name}` : p.name);

/* thanh dữ liệu: list = [[vùng "C5:C9", màu "#rrggbb"]], giá trị ô 0…1, không hiện số. Trả { cf, ext }: cf chèn trước link / lề, ext chèn cuối sheet (màu đặc, Excel 2010+) */
export function dataBars(list) {
  const id = (i) => `{DA7ABA51-AAAA-BBBB-0001-${String(i + 1).padStart(12, "0")}}`, rgb = (c) => `FF${c.replace("#", "").toUpperCase()}`, X14 = 'xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"';
  if (!list.length) return { cf: "", ext: "" };
  const cf = list.map(([q, c], i) => `<conditionalFormatting sqref="${q}"><cfRule type="dataBar" priority="${i + 1}"><dataBar minLength="0" maxLength="100" showValue="0"><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="${rgb(c)}"/></dataBar><extLst><ext ${X14} uri="{B025F937-C7B1-47D3-B67F-A62EFF666E3E}"><x14:id>${id(i)}</x14:id></ext></extLst></cfRule></conditionalFormatting>`).join("");
  const ext = `<extLst><ext ${X14} uri="{78C0D931-6437-407d-A8EE-F0AAD7539E65}"><x14:conditionalFormattings>${list.map(([q, c], i) => `<x14:conditionalFormatting xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"><x14:cfRule type="dataBar" id="${id(i)}"><x14:dataBar minLength="0" maxLength="100" showValue="0" gradient="0"><x14:cfvo type="num"><xm:f>0</xm:f></x14:cfvo><x14:cfvo type="num"><xm:f>1</xm:f></x14:cfvo><x14:negativeFillColor rgb="FFFF0000"/><x14:axisColor rgb="FF000000"/></x14:dataBar></x14:cfRule><xm:sqref>${q}</xm:sqref></x14:conditionalFormatting>`).join("")}</x14:conditionalFormattings></ext></extLst>`;
  return { cf, ext };
}

/* ─── biểu đồ: cột chồng (bars) + nhãn tổng trên đầu cột + đường kế hoạch nét đứt ───
   mỗi dãy = { name, f: "vùng ô", vals, rgb }; cats = { f, vals }; left = tỉ lệ bề ngang dành cho cột nhãn (để cột biểu đồ thẳng hàng cột bảng); axis: hiện trục giờ */
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const rangeRef = (sheet, a) => `'${sheet.replace(/'/g, "''")}'!${a.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}`;
const catX = (cats) => `<c:cat><c:strRef><c:f>${esc(cats.f)}</c:f><c:strCache><c:ptCount val="${cats.vals.length}"/>${cats.vals.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join("")}</c:strCache></c:strRef></c:cat>`;
const valX = (s) => `<c:val><c:numRef><c:f>${esc(s.f)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${s.vals.length}"/>${s.vals.map((v, i) => (v == null ? "" : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join("")}</c:numCache></c:numRef></c:val>`;
const txX = (t) => `<c:tx><c:v>${esc(t)}</c:v></c:tx>`;
const fontX = (rgb, sz = 800, b = 0) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${b}"><a:solidFill><a:srgbClr val="${rgb}"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="vi-VN"/></a:p></c:txPr>`;
const FLAGS = `<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>`;
export function chartXml({ cats, bars, total, plan, left = null, axis = true, legend = true, labels = true }) {
  const cat = catX(cats), val = valX, tx = txX, font = fontX, flags = FLAGS;
  const n = bars.length, noFill = "<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>", hex = (c) => c.replace("#", "").toUpperCase();
  const barS = bars.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx(s.name)}<c:spPr><a:solidFill><a:srgbClr val="${hex(s.rgb)}"/></a:solidFill>${n > 1 ? '<a:ln w="6350"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln>' : ""}</c:spPr><c:invertIfNegative val="0"/>${cat}${val(s)}</c:ser>`).join("");
  /* đường ẩn mang nhãn tổng (cột chồng không tự ghi tổng) */
  const totS = `<c:ser><c:idx val="${n}"/><c:order val="${n}"/>${tx("Tổng giờ")}<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>${labels ? `<c:dLbls><c:numFmt formatCode="0.#;;" sourceLinked="0"/>${noFill}${font("0F172A", 800, 1)}<c:dLblPos val="t"/>${flags}</c:dLbls>` : ""}${cat}${val(total)}<c:smooth val="0"/></c:ser>`;
  const planS = plan ? `<c:ser><c:idx val="${n + 1}"/><c:order val="${n + 1}"/>${tx("Kế hoạch")}<c:spPr><a:ln w="19050" cap="flat"><a:solidFill><a:srgbClr val="${hex(plan.rgb)}"/></a:solidFill><a:prstDash val="dash"/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>${cat}${val(plan)}<c:smooth val="0"/></c:ser>` : "";
  const layout = left == null ? "<c:layout/>" : `<c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="${left.toFixed(4)}"/><c:y val="0.1"/><c:w val="${(1 - left).toFixed(4)}"/><c:h val="0.76"/></c:manualLayout></c:layout>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea>${layout}`
    + `<c:barChart><c:barDir val="col"/><c:grouping val="stacked"/><c:varyColors val="0"/>${barS}<c:gapWidth val="55"/><c:overlap val="100"/><c:axId val="111"/><c:axId val="222"/></c:barChart>`
    + `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${totS}${planS}<c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>`
    + `<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln></c:spPr>${font("64748B")}<c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="1"/></c:catAx>`
    + `<c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="${axis ? 0 : 1}"/><c:axPos val="l"/>${axis ? '<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>' : ""}<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${font("94A3B8")}<c:crossAx val="111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`
    + `</c:plotArea>${legend ? `<c:legend><c:legendPos val="b"/><c:legendEntry><c:idx val="${n}"/><c:delete val="1"/></c:legendEntry><c:overlay val="0"/>${font("475569")}</c:legend>` : ""}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>`;
}

/* biểu đồ đường: lines = [{ name, f, vals (null = trống), rgb, dash, w, marker, labels }] */
export function lineChartXml({ cats, lines, left }) {
  const hex = (c) => c.replace("#", "").toUpperCase(), fill = (c) => `<a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill>`;
  const ser = lines.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${txX(s.name)}<c:spPr><a:ln w="${Math.round((s.w || 1.75) * 12700)}" cap="flat">${fill(s.rgb)}${s.dash ? `<a:prstDash val="${s.dash}"/>` : ""}</a:ln></c:spPr><c:marker>${s.marker ? `<c:symbol val="circle"/><c:size val="6"/><c:spPr>${fill(s.rgb)}<a:ln w="6350">${fill("#ffffff")}</a:ln></c:spPr>` : '<c:symbol val="none"/>'}</c:marker>${s.labels ? `<c:dLbls>${(s.hide || []).map((k) => `<c:dLbl><c:idx val="${k}"/><c:delete val="1"/></c:dLbl>`).join("")}<c:numFmt formatCode="${s.fmt || "General"}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${fontX(hex(s.rgb), 800, 1)}<c:dLblPos val="${s.labels}"/>${FLAGS}</c:dLbls>` : ""}${catX(cats)}${valX(s)}<c:smooth val="0"/></c:ser>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="${left.toFixed(4)}"/><c:y val="0.15"/><c:w val="${(1 - left).toFixed(4)}"/><c:h val="0.8"/></c:manualLayout></c:layout>`
    + `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>`
    + `<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="none"/><c:spPr><a:ln w="9525">${fill("#94a3b8")}</a:ln></c:spPr><c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="1"/></c:catAx>`
    + `<c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350">${fill("#e2e8f0")}</a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${fontX("94A3B8")}<c:crossAx val="111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`
    + `</c:plotArea><c:legend><c:legendPos val="t"/><c:overlay val="0"/>${fontX("475569")}</c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr>${fill("#ffffff")}<a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>`;
}

/* gắn các biểu đồ vào sheet thứ i (từ 1) của gói xlsx đã giải nén. charts = [{ xml, from: [dòng, cột], to: [dòng, cột] }]; k0 = số biểu đồ đã có trong file.
   ext = <extLst> của thanh dữ liệu, phải đứng cuối cùng, SAU <drawing>. Trả về tổng số biểu đồ mới. */
export function attachCharts(files, i, k0, charts, ext, toU8, fromU8) {
  const NS = "http://schemas.openxmlformats.org", REL = `${NS}/officeDocument/2006/relationships`, head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const rels = (list) => toU8(`${head}<Relationships xmlns="${NS}/package/2006/relationships">${list.map(([t, target], q) => `<Relationship Id="rId${q + 1}" Type="${REL}/${t}" Target="${target}"/>`).join("")}</Relationships>`);
  const sk = `xl/worksheets/sheet${i}.xml`; let x = fromU8(files[sk]);
  if (charts.length) {
    const pt = (t, [r, c]) => `<xdr:${t}><xdr:col>${c}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${t === "from" ? 25400 : 0}</xdr:rowOff></xdr:${t}>`;
    const frames = charts.map((c, q) => `<xdr:twoCellAnchor>${pt("from", c.from)}${pt("to", c.to)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${q + 2}" name="Biểu đồ ${q + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS}/drawingml/2006/chart"><c:chart xmlns:c="${NS}/drawingml/2006/chart" xmlns:r="${REL}" r:id="rId${q + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`).join("");
    charts.forEach((c, q) => { files[`xl/charts/chart${k0 + q + 1}.xml`] = toU8(c.xml); });
    files[`xl/drawings/drawing${i}.xml`] = toU8(`${head}<xdr:wsDr xmlns:xdr="${NS}/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS}/drawingml/2006/main">${frames}</xdr:wsDr>`);
    files[`xl/drawings/_rels/drawing${i}.xml.rels`] = rels(charts.map((_, q) => ["chart", `../charts/chart${k0 + q + 1}.xml`]));
    const rk = `xl/worksheets/_rels/sheet${i}.xml.rels`;
    if (files[rk]) throw new Error(`Sheet ${i} đã có liên kết sẵn, không gắn được biểu đồ`);
    files[rk] = rels([["drawing", `../drawings/drawing${i}.xml`]]);
    if (!/xmlns:r=/.test(x.slice(0, 600))) x = x.replace("<worksheet ", `<worksheet xmlns:r="${REL}" `);
    const ct = "[Content_Types].xml", over = (part, type) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`;
    files[ct] = toU8(fromU8(files[ct]).replace("</Types>", `${over(`/xl/drawings/drawing${i}.xml`, "drawing")}${charts.map((_, q) => over(`/xl/charts/chart${k0 + q + 1}.xml`, "drawingml.chart")).join("")}</Types>`));
  }
  files[sk] = toU8(x.replace("</worksheet>", `${charts.length ? '<drawing r:id="rId1"/>' : ""}${ext || ""}</worksheet>`));
  return k0 + charts.length;
}

/* ẩn đường lưới, cố định dòng / cột đầu, in A4 ngang vừa bề ngang */
const colName = (c) => { let s = ""; for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
export function patchSheet(xml, { freeze: [fr, fc], extra = "", fold = null, print = null }) {
  const view = `<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane${fc ? ` xSplit="${fc}"` : ""} ySplit="${fr}" topLeftCell="${colName(fc)}${fr + 1}" activePane="${fc ? "bottomRight" : "bottomLeft"}" state="frozen"/><selection pane="${fc ? "bottomRight" : "bottomLeft"}"/></sheetView></sheetViews>`;
  let x = xml.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, view);
  /* fold: các dòng nhân sự đang thu gọn (dòng cộng nằm TRÊN chi tiết) */
  if (!/<sheetPr[\s>/]/.test(x)) x = x.replace(/(<worksheet[^>]*>)/, `$1<sheetPr>${fold ? '<outlinePr summaryBelow="0"/>' : ""}${print ? "" : '<pageSetUpPr fitToPage="1"/>'}</sheetPr>`);
  if (fold) {
    const on = new Set(fold.map(String));
    x = x.replace(/<row r="(\d+)"/g, (t, n) => (on.has(n) ? `${t} collapsed="1"` : t));
    x = x.replace(/<sheetFormatPr[^>]*\/>/, '<sheetFormatPr defaultRowHeight="15" outlineLevelRow="2"/>');
  }
  if (extra) x = x.replace(/<hyperlinks>|<pageMargins/, (t) => extra + t);   // thứ tự XML: định dạng có điều kiện · danh sách chọn · link · lề
  /* print: tỉ lệ + ngắt trang giữa các khối (Excel bỏ qua ngắt trang nếu bật Fit to) + chân trang như báo cáo; không có thì vừa bề ngang A4 */
  const esc = (t) => String(t).replace(/&/g, "&amp;&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const page = print ? `<pageSetup paperSize="9" orientation="landscape" scale="${print.scale}"/><headerFooter><oddFooter>&amp;L&amp;8 ${esc(print.footer)}&amp;R&amp;8 Trang &amp;P / &amp;N</oddFooter></headerFooter><rowBreaks count="${print.breaks.length}" manualBreakCount="${print.breaks.length}">${print.breaks.map((y) => `<brk id="${y}" max="16383" man="1"/>`).join("")}</rowBreaks>`
    : '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>';
  return x.replace(/(<pageMargins[^>]*\/>)/, (t) => t + page);
}
