/* ARTIUS TIME — giai đoạn ở tab Dự án.
   PhaseTag: chữ "P2 Thiết kế", dùng ở khung chi tiết, hộp sửa, định mức. Chỉ tô màu mã P1–P4, tránh xanh ngọc / vàng / đỏ của thanh giờ. [tối, sáng]
   PhaseIcon: chỉ dùng trong bảng danh sách dự án. P1 búa đấu thầu, P2 bút vẽ trên bản giấy, P3 cần cẩu, P4 búa sửa (ảnh anh Sang chọn).
   Icon là mặt nạ (mask) nên đổi màu được: trắng ở nền tối, đậm ở nền sáng. Rê chuột hiện mã và tên. */
import React from "react";
import { PHASES } from "../core/domain.jsx";
import { isLight } from "../core/theme.jsx";
import p1 from "./icons/p1.png";
import p2 from "./icons/p2.png";
import p3 from "./icons/p3.png";
import p4 from "./icons/p4.png";

const PH_INK = [["#cbd5e1", "#475569"], ["#7dd3fc", "#0369a1"], ["#a5b4fc", "#4338ca"], ["#d8b4fe", "#7e22ce"]];
export function PhaseTag({ ph, off = false }) {
  const ink = PH_INK[Math.max(0, PHASES.findIndex((x) => x.id === ph.id)) % PH_INK.length][isLight() ? 1 : 0];
  return <span data-tag={ph.id} className={`whitespace-nowrap text-sm font-medium ${off ? "text-slate-500" : "text-slate-200"}`}><span style={{ color: ink }}>{ph.id}</span> {ph.name}</span>;
}

const ICONS = { P1: p1, P2: p2, P3: p3, P4: p4 };
export function PhaseIcon({ ph, size = 22 }) {
  const url = ICONS[ph.id], label = `${ph.id} ${ph.name}`;
  if (!url) return <PhaseTag ph={ph} />;   // giai đoạn thêm sau chưa có icon thì vẫn hiện chữ
  const m = `url("${url}") center / contain no-repeat`;
  return <span data-tag={ph.id} role="img" aria-label={label} title={label} className="inline-block shrink-0 align-middle"
    style={{ width: size, height: size, background: isLight() ? "#0f172a" : "#ffffff", WebkitMask: m, mask: m }} />;
}
