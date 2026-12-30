/* ARTIUS TIME — icon giai đoạn ở tab Dự án: P1 búa đấu thầu, P2 bút thước, P3 cần cẩu, P4 búa sửa (ảnh anh Sang chọn).
   Icon là mặt nạ (mask) nên đổi màu được: trắng ở nền tối, đậm ở nền sáng, mờ khi giai đoạn đang đóng.
   Rê chuột hiện mã và tên. named = kèm chữ, dùng trong hộp sửa để vừa nhập vừa biết icon nào là giai đoạn nào. */
import React from "react";
import { isLight } from "../core/theme.jsx";
import p1 from "./icons/p1.png";
import p2 from "./icons/p2.png";
import p3 from "./icons/p3.png";
import p4 from "./icons/p4.png";

const ICONS = { P1: p1, P2: p2, P3: p3, P4: p4 };
export function PhaseTag({ ph, off = false, named = false, size = 22 }) {
  const url = ICONS[ph.id], label = `${ph.id} ${ph.name}`;
  const text = <span className={`whitespace-nowrap text-sm font-medium ${off ? "text-slate-500" : "text-slate-200"}`}>{label}</span>;
  if (!url) return <span data-tag={ph.id}>{text}</span>;   // giai đoạn chưa có icon thì vẫn hiện chữ
  const m = `url("${url}") center / contain no-repeat`;
  const icon = <span role={named ? undefined : "img"} aria-label={named ? undefined : label} aria-hidden={named || undefined} title={label} className="inline-block shrink-0 align-middle"
    style={{ width: size, height: size, background: isLight() ? "#0f172a" : "#ffffff", opacity: off ? 0.4 : 1, WebkitMask: m, mask: m }} />;
  return named ? <span data-tag={ph.id} className="inline-flex items-center gap-2">{icon}{text}</span> : <span data-tag={ph.id} className="inline-flex shrink-0">{icon}</span>;
}
