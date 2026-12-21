/* ARTIUS TIME v13.84 — QUẢN LÝ DỰ ÁN & HẠN GIAI ĐOẠN (luật tính dùng chung: tab Dự án, Dashboard, báo cáo PDF).
   Dữ liệu nằm trong thiết lập, cạnh giờ dự kiến:
     project.pm        = mã nhân sự quản lý dự án ("" / thiếu = chưa gán)
     project.deadlines = { P1: "YYYY-MM-DD", P2: "…" }  — giai đoạn không có hạn thì không có khoá
   Lịch sử đổi hạn: bảng artius_deadline_rev (supabase/v13_84_han_giai_doan.sql), đọc / ghi ở features/deadlineStore.js. */
import { fmt, parseD } from "./date.jsx";

const DAY = 864e5;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const deadlineOf = (p, phId) => {
  const d = p?.deadlines?.[phId];
  return typeof d === "string" && ISO.test(d) ? d : "";
};
export const hasSchedule = (p) => !!(p?.pm || Object.keys(p?.deadlines || {}).some((k) => deadlineOf(p, k)));
export const pmOf = (cfg, p) => (p?.pm ? (cfg?.employees || []).find((e) => e.id === p.pm) || null : null);

/* bỏ ô trống / sai định dạng; trả {} khi không còn hạn nào */
export const cleanDeadlines = (m) => Object.fromEntries(Object.entries(m || {}).filter(([, v]) => typeof v === "string" && ISO.test(v)));

export const ddmmyyyy = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "");
export const ddmm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");

/* số ngày từ hôm nay tới hạn (âm = đã quá hạn); hôm nay = 0 */
export const daysTo = (deadline, today = new Date()) => {
  if (!deadline) return null;
  const t = new Date(today); t.setHours(0, 0, 0, 0);
  return Math.round((parseD(deadline) - t) / DAY);
};

/* Thời gian của một giai đoạn: bắt đầu = ngày chấm công đầu tiên (start), hạn = deadline.
   pctTime = % thời gian đã trôi qua tính tới asOf (0–100+, null khi thiếu mốc). */
export const phaseTime = ({ start, deadline, asOf = new Date() }) => {
  if (!start || !deadline) return { pctTime: null, totalDays: null, passedDays: null };
  const s = parseD(start), e = parseD(deadline), a = new Date(asOf); a.setHours(0, 0, 0, 0);
  const totalDays = Math.max(1, Math.round((e - s) / DAY));
  const passedDays = Math.round((a - s) / DAY);
  return { pctTime: (passedDays / totalDays) * 100, totalDays, passedDays };
};

/* Dự báo tới hạn: với tốc độ rate (giờ / tuần), từ hôm nay tới hạn cần bao nhiêu giờ, so với giờ còn lại.
   gap > 0 = thiếu giờ (sẽ vượt dự kiến khoảng gap), gap < 0 = dư. null khi thiếu dữ liệu. */
export const forecastToDeadline = ({ deadline, rate, left, today = new Date() }) => {
  const d = daysTo(deadline, today);
  if (d == null || !rate || left == null) return null;
  const need = Math.max(0, d) / 7 * rate;
  return { days: d, need, gap: need - left, runOutDays: left > 0 ? (left / rate) * 7 : 0 };
};

/* "Quá hạn" khi đã qua hạn mà giai đoạn vẫn mở chấm công */
export const isLate = (p, phId, open, today = new Date()) => {
  const d = daysTo(deadlineOf(p, phId), today);
  return d != null && d < 0 && !!open;
};

export const todayIso = () => fmt(new Date());
