/* ARTIUS TIME — giai đoạn ở tab Dự án.
   PhaseTag: chữ "P2 Thiết kế", dùng ở khung chi tiết, hộp sửa, định mức. Chỉ tô màu mã P1–P4, tránh xanh ngọc / vàng / đỏ của thanh giờ. [tối, sáng]
   PhaseIcon: chỉ dùng trong bảng danh sách dự án. P1 búa đấu thầu, P2 bút vẽ trên bản giấy, P3 cần cẩu, P4 búa sửa (ảnh anh Sang chọn).
   Icon là mặt nạ (mask) nên tô được theo màu giai đoạn, cùng màu với mã P1–P4 ở dạng chữ. Rê chuột hiện mã và tên. */
import React from "react";
import { PHASES } from "../core/domain.jsx";
import { isLight } from "../core/theme.jsx";
import p1 from "./icons/p1.png";
import p2 from "./icons/p2.png";
import p3 from "./icons/p3.png";
import p4 from "./icons/p4.png";

/* [chữ / icon ở nền tối (cũng là màu pha nền ô), chữ / icon ở nền sáng]: xanh lá mạ, xanh dương, cam đào, tím hồng */
const PH_INK = [["#bef264", "#4d7c0f"], ["#93c5fd", "#1d4ed8"], ["#fdba74", "#c2410c"], ["#f0abfc", "#a21caf"]];
const pair = (ph) => PH_INK[Math.max(0, PHASES.findIndex((x) => x.id === ph.id)) % PH_INK.length];
const ink = (ph) => pair(ph)[isLight() ? 1 : 0];
export function PhaseTag({ ph, off = false }) {
  return <span data-tag={ph.id} className={`whitespace-nowrap text-sm font-medium ${off ? "text-slate-500" : "text-slate-200"}`}><span style={{ color: ink(ph) }}>{ph.id}</span> {ph.name}</span>;
}

const ICONS = { P1: p1, P2: p2, P3: p3, P4: p4 };
/* Mặc định: icon 24px trong ô 36px nền pastel nhạt của giai đoạn. bare = chỉ icon nhỏ (cột Hạn). */
export function PhaseIcon({ ph, bare = false }) {
  const url = ICONS[ph.id], label = `${ph.id} ${ph.name}`;
  if (!url) return <PhaseTag ph={ph} />;   // giai đoạn thêm sau chưa có icon thì vẫn hiện chữ
  const color = ink(ph), size = bare ? 15 : 24;
  const m = `url("${url}") center / contain no-repeat`;
  const icon = <span className="inline-block shrink-0 align-middle" style={{ width: size, height: size, background: color, WebkitMask: m, mask: m }} />;
  return (
    <span data-tag={ph.id} role="img" aria-label={label} title={label}
      className={bare ? "inline-block align-middle" : "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"}
      style={bare ? undefined : { background: `${pair(ph)[0]}${isLight() ? "59" : "33"}` }}>{icon}</span>
  );
}
