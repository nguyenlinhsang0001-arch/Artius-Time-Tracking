# File SQL của ARTIUS TIME

Từ v13.65 **mỗi hàm chỉ định nghĩa ở đúng một file**. Trước đây 5 hàm có ở hai file; database giữ bản của file
chạy sau cùng, nên chạy lại một file cũ là luật quay về đời cũ mà không ai biết — ví dụ chạy lại `schema.sql`
là mất khoá chấm công quá hạn.

## Database đang chạy: chỉ cần chạy file mới

- v13.92: `v13_92_phi_chung_theo_loai.sql` — khoản phí chung theo loại `artius_overhead_item` + bản chốt tháng `artius_overhead_close` (chỉ Admin/BOD đọc, Admin ghi qua hàm). Chép mức phí của v13.90 sang, tạm chia đôi; không sửa bảng / hàm cũ. Từ v13.93 app chỉ dùng loại own (chi phí riêng); mức phí chung quay về `artius_overhead`.
- v13.90: `v13_90_phi_chung.sql` — bảng phí chung công ty `artius_overhead` (chỉ Admin/BOD đọc, Admin sửa qua hàm). Không sửa bảng / hàm cũ.
- v13.69: `v13_69_bang_gio.sql` (bảng giờ phẳng `artius_hours`) — đã chạy.
- v13.71: `v13_71_tong_hop_bang_phang.sql` — hai hàm tổng hợp giờ chuyển sang đọc `artius_hours`. File **tự so** cách cũ
  với cách mới trên dữ liệu thật: khớp thì thay và in "ĐÃ CHUYỂN"; lệch thì báo lỗi và **không thay gì**
  (khi đó bấm "Dựng lại bảng giờ" trong app rồi chạy lại).
- v13.74: **chạy lại** `v13_71_tong_hop_bang_phang.sql` (đã sửa: tăng ca chỉ nhận theo khung `otBands`). Cổng y như trên;
  trong lúc chạy hai hàm app gọi tạm dùng cách cũ, lệch thì ở lại cách cũ.
- v13.82: `v13_82_cap_bac.sql` — cột `cap_bac` (cấp tại ngày chấm) trong bảng giờ; bảng đơn giá giờ theo cấp `artius_level_rate` (chỉ Admin/BOD đọc, Admin sửa qua hàm); hàm bung bảng công + trigger thiết lập chuyển về file này; dựng lại bảng giờ một lần và so tổng giờ với bảng công (lệch là tự huỷ).
- v13.81: (1) `v13_81_vai_tro_du_an.sql` — 3 hàm, không đổi dữ liệu. (2) `v13_81_1_kiem_tra.sql` — chỉ đọc, liệt kê dữ liệu mồ côi.
  (3) `v13_81_2_don_dep.sql` — tự sao lưu vào schema `artius_backup` rồi dọn; lệch số liệu là tự huỷ. File (2)(3) chạy một lần, không cần khi dựng database mới.
- v13.80: **chạy lại** `v13_78_lich_su_ke_hoach.sql` (đã sửa: Trưởng phòng cũng đọc được lịch sử). Chưa chạy bản v13.78 thì chỉ cần chạy một lần.
- v13.78: `v13_78_lich_su_ke_hoach.sql` — bảng lịch sử sửa kế hoạch `artius_plan_rev`; hai hàm ghi kế hoạch/chốt bản chuyển về file này. Cổng: bản hàm đang chạy phải đúng bản v12.19; xong in "ĐÃ XONG" và số dòng `artius_plan` phải không đổi. Lỗi ghi lịch sử không chặn việc lưu kế hoạch.
- v13.76: `v13_76_giai_doan_mo.sql` — giai đoạn mở chỉ theo công tắc. Cổng: còn dự án chưa có công tắc thì dừng, không thay gì.

## Dựng database mới: chạy đúng thứ tự này

Supabase → SQL Editor → New query → dán toàn bộ một file → Run. Xong file này mới sang file sau.

| # | File | Có gì |
| --- | --- | --- |
| 1 | `schema.sql` | Bảng, phân quyền (RLS), hàm xác định người gọi |
| 2 | `v8_6_khoa_qua_han.sql` | **Trigger chặn ghi bảng công** `artius_ts_guard` + khoá quá hạn |
| 3 | `v8_7_ho_tro_du_an.sql` | Hỗ trợ dự án (`artius_support_set`) |
| 4 | `v9_3_truong_phong.sql` | Trưởng phòng giao dự án (`artius_emp_projects_set`) |
| 5 | `v12_ke_hoach.sql` | Bảng kế hoạch, bản chốt |
| 6 | `v12_19_bod_ke_hoach.sql` | Thiết lập riêng của Kế hoạch (`artius_planning_set`) |
| 7 | `v12_25_truongphong_dashboard.sql` | Quyền xem số tổng hợp (`artius_view_agg`) — Admin, BOD, Trưởng phòng |
| 8 | `cron.sql` | Lịch nhắc nộp — cần bật `pg_cron` và `pg_net` trước, sửa 2 chỗ in hoa trong file |
| 9 | `v13_69_bang_gio.sql` | **Bảng giờ phẳng** `artius_hours` + trigger tự bung từ `artius_ts` + `artius_hours_rebuild` |
| 10 | `v13_71_tong_hop_bang_phang.sql` | **Hàm tổng hợp giờ** (`artius_usage`, `artius_phase_detail`) đọc `artius_hours` |
| 11 | `v13_76_giai_doan_mo.sql` | Giờ rơi vào giai đoạn đang đóng (`artius_unbudgeted_hours`) — trigger chặn ghi dùng |
| 12 | `v13_78_lich_su_ke_hoach.sql` | **Hàm ghi kế hoạch và chốt bản** (`artius_plan_set`, `artius_plan_snapshot_add`) + bảng lịch sử `artius_plan_rev` |
| 13 | `v13_81_vai_tro_du_an.sql` | Đếm / đổi mã / dọn dữ liệu kế hoạch theo vai trò, dự án (`artius_plan_refs`, `artius_plan_recode_role`, `artius_plan_purge_project`) |
| 14 | `v13_82_cap_bac.sql` | **Bung bảng công + trigger thiết lập** (`artius_flatten_ts`, `artius_config_roles_trg`) có cột cấp `cap_bac`; dựng lại bảng giờ |
| 15 | `v13_90_phi_chung.sql` | Phí chung công ty (`artius_overhead`, `artius_overhead_set`, `artius_overhead_del`) |
| 16 | `v13_92_phi_chung_theo_loai.sql` | Khoản phí chung theo loại, chốt tháng (`artius_overhead_item_set`, `_item_del`, `_month_close`, `_month_reopen`) |

`schema.sql` **không tự đủ**: chỉ chạy mình nó thì chưa có trigger chặn ghi và chưa có hàm tổng hợp.
Phải chạy đủ tới file 16 (bỏ qua file 8 nếu chưa cần nhắc nộp).

## Hàm nào ở file nào

| Hàm | File duy nhất |
| --- | --- |
| `artius_ts_guard()` + trigger | `v8_6_khoa_qua_han.sql` |
| `artius_view_agg()` | `v12_25_truongphong_dashboard.sql` |
| `artius_usage()`, `artius_phase_detail()` (+ bản `_flat`, bản cũ `_json`) | `v13_71_tong_hop_bang_phang.sql` |
| `artius_plan_set()`, `artius_plan_snapshot_add()`, `artius_plan_rev_log()`, `artius_plan_rev_snap()`, `artius_plan_trim()`, `artius_plan_norm()` | `v13_78_lich_su_ke_hoach.sql` |
| `artius_planning_set()` | `v12_19_bod_ke_hoach.sql` |
| `artius_plan_refs()`, `artius_plan_recode_role()`, `artius_plan_purge_project()`, `artius_jsonb_rename_key()`, `artius_weeks_sum()` | `v13_81_vai_tro_du_an.sql` |
| `artius_role_on()`, `artius_emp_cfg()`, `artius_ts_flatten_trg()`, `artius_hours_rebuild()` | `v13_69_bang_gio.sql` |
| `artius_flatten_ts()`, `artius_config_roles_trg()`, `artius_level_on()`, `artius_level_rate_set()`, `artius_level_rate_del()` | `v13_82_cap_bac.sql` |

Sửa một hàm thì sửa **ở file đó**, không chép sang file khác. `npm run datamap` báo lỗi K9 nếu một hàm lại xuất hiện ở hai file.
