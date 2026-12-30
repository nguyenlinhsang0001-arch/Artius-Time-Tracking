/* ARTIUS TIME v13.97 — tên giai đoạn dùng ở tab Dự án (danh sách, khung chi tiết, hộp sửa, định mức).
   Chỉ tô màu mã P1–P4, tên để màu chữ thường. Màu cố ý tránh xanh ngọc / vàng / đỏ của thanh giờ. [tối, sáng] */
import React from "react";
import { PHASES } from "../core/domain.jsx";
import { isLight } from "../core/theme.jsx";

const PH_INK = [["#cbd5e1", "#475569"], ["#7dd3fc", "#0369a1"], ["#a5b4fc", "#4338ca"], ["#d8b4fe", "#7e22ce"]];
export function PhaseTag({ ph, off = false }) {
  const ink = PH_INK[Math.max(0, PHASES.findIndex((x) => x.id === ph.id)) % PH_INK.length][isLight() ? 1 : 0];
  return <span data-tag={ph.id} className={`whitespace-nowrap text-sm font-medium ${off ? "text-slate-500" : "text-slate-200"}`}><span style={{ color: ink }}>{ph.id}</span> {ph.name}</span>;
}
