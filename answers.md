# Bài làm S13 Bài 09 — Tách phần lịch ra file riêng

## 1. Liệt kê các đường API và trường hợp chưa có test trước khi refactor

### Danh sách toàn bộ đường API trong `server/index.js`

| STT | Đường API | Chức năng | Các trường hợp đã có test (27 test nền) | Các trường hợp CHƯA có test |
|---|---|---|---|---|
| 1 | `GET /api/health` | Kiểm tra máy chủ sống | Gọi gián tiếp trong helper + `safety.api.test.js` | Không có thiếu sót đáng kể |
| 2 | `GET /api/rooms` | Danh sách phòng (có/không `?date`) | Có test `GET /api/rooms?date=...` | Gọi `GET /api/rooms` không truyền `?date` |
| 3 | `GET /api/bookings` | Danh sách lịch (có/không `?owner`) | Chủ yếu lọc `?owner=Nam` | Gọi không có `?owner` (trả nhiều chủ lịch `Nam`, `Hà` và kiểm tra thứ tự sắp xếp `date ASC, startTime ASC, id ASC`), lọc `?owner=Hà` |
| 4 | `POST /api/bookings` | Đặt lịch đơn và đặt lặp hằng tuần | Đặt đơn, trùng giờ, nối tiếp, phòng khác, `weeks: 1`, xung đột một phần có/không `skipConflicts`, JSON hỏng, tên rỗng, ngày không tồn tại, phòng không tồn tại | - `repeatWeekly: true` với `weeks > 12` (vd `13`) hoặc không nguyên (`2.5`, `'3'`)<br>- `repeatWeekly: true` khi **tất cả** tuần đều trùng kể cả có `skipConflicts: true` (`409`) |
| 5 | `PATCH` / `POST /api/bookings/:id/cancel` | Hủy một lịch hoặc hủy chuỗi lặp | `PATCH` hủy đơn, hủy chuỗi `following`, 404, chặn hủy lịch đã qua/đang diễn ra, `{bad` -> 400 | - Gọi bằng phương thức `POST` với body rỗng (`""`) mặc định `scope = 'single'`<br>- Hủy lặp lại một lịch đã `cancelled` vẫn trả `200` với `cancelledIds: []`<br>- Hủy `scope: 'following'` khi **mọi** buổi còn lại trong chuỗi đều đã bắt đầu/qua (`409`) |
| 6 | `PATCH /api/bookings/:id/reschedule` | Đổi khung giờ lịch | Đổi sang giờ trống, chặn trùng, 404, giờ sai, lịch đã hủy, lịch đã qua/đang diễn ra | - Gửi JSON hỏng `{bad` -> `400 {"error":"Dữ liệu không hợp lệ"}`<br>- Đổi sang đúng khung giờ vừa được giải phóng bởi một lịch đã hủy (`200`) |
| 7 | `/api/*` không tồn tại | Bắt route API lạ | Chưa có test riêng | Trả `404 {"error":"Không tìm thấy"}` |

### 6 trường hợp đã chọn viết test giữ hành vi (commit trước refactor: `4a60bd5`)

Lưu tại `tests/booking.characterization.test.js` (chọn 6 trường hợp, vượt mức tối thiểu 3):
1. `GET /api/bookings` không có `owner` trả đủ lịch nhiều chủ (`Nam`, `Hà`) theo thứ tự `date, startTime, id` và `?owner=Hà` lọc đúng chủ.
2. `POST /api/bookings` đặt lặp từ chối `weeks = 13`, `2.5`, `'3'` với `400` (`Số tuần lặp phải là số nguyên từ 2 đến 12`).
3. `POST /api/bookings` đặt lặp khi tất cả tuần đều bị chặn trả `409` (`Tất cả các tuần được chọn đều đã có lịch đặt`) kể cả khi `skipConflicts: true`.
4. `POST /api/bookings/:id/cancel` chấp nhận body rỗng như hủy đơn (`200`), và hủy lần 2 vẫn trả `200` với `cancelledIds: []`.
5. `PATCH /api/bookings/:id/cancel` với `scope: 'following'` trả `409` khi toàn bộ buổi còn lại trong chuỗi đều đã qua/đang diễn ra.
6. `PATCH /api/bookings/:id/reschedule` từ chối JSON hỏng `{bad` với `400` và cho phép đổi sang khung giờ của một lịch đã hủy (`200`).

### Các hành vi lạ ghi nhận (KHÔNG sửa trong commit refactor)

Theo đúng quy tắc nghiệp vụ, chỉ ghi lại để theo dõi, không thay đổi hành vi khi tách file:
- `POST /api/bookings` vẫn cho phép đặt lịch cho ngày trong quá khứ (ví dụ `localIsoDate(-14)`).
- `POST /api/bookings` chưa giới hạn kích thước request body.
- `PATCH /api/bookings/:id/cancel` trên một lịch đã `cancelled` vẫn trả `200` với `cancelledIds: []` thay vì `409`.
- Đường hủy lịch chấp nhận cả `POST` lẫn `PATCH` và chấp nhận body rỗng.

## 2. Tách phần lịch sang `server/bookings.js`

- Tách toàn bộ 4 nhóm route liên quan tới lịch (`GET /api/bookings`, `POST /api/bookings`, `PATCH/POST /api/bookings/:id/cancel`, `PATCH /api/bookings/:id/reschedule`) sang hàm `handleBookingRoutes(request, response, url, send)` trong `server/bookings.js`.
- `server/index.js` chỉ còn giữ phần phục vụ tĩnh giao diện (`serveFrontend`), `/api/health`, `/api/rooms`, gọi `await handleBookingRoutes(request, response, url, send)` và xử lý `404`.
- Không sửa bất kỳ tệp test nào trong commit refactor (`85e54a5`).

## 3. So sánh số test trước và sau & danh sách file đổi

| Mốc | Commit | Số test chạy | Kết quả | Minh chứng |
|---|---|---|---|---|
| Ban đầu (`starter-booking-app`) | `a7ee469` | 27 | 27 pass / 0 fail | — |
| Sau khi thêm test giữ hành vi (trước refactor) | `4a60bd5` | 33 | 33 pass / 0 fail | `evidence/01-tests-before-refactor.txt` |
| Sau khi tách `server/bookings.js` (không sửa file test) | `85e54a5` | 33 | 33 pass / 0 fail | `evidence/02-tests-after-refactor.txt` |

### Danh sách file đổi theo từng commit (`evidence/03-git-log-stat.txt`)

- **Commit test trước refactor (`4a60bd5`)**:
  - `tests/booking.characterization.test.js` (thêm mới, +217 dòng) — **1 file**.
- **Commit refactor (`85e54a5`)**:
  - `server/bookings.js` (thêm mới, +239 dòng)
  - `server/index.js` (-202 dòng, +3 dòng)
  - **2 file đổi; 0 file test bị chỉnh sửa.**

## 4. Kiểm thử thực tế trên giao diện web

Chạy đồng thời `npm run server` (`http://localhost:5191`) và `npm run dev` (`http://localhost:5190`), kiểm tra đủ 3 luồng yêu cầu:

1. **Đặt lịch đơn**: `Phòng Sen`, nội dung `Hop don kiem thu S13`, ngày `17/03/2027`, `09:00–10:00` -> hiện thông báo `Đã đặt phòng`, xuất hiện trên `Lịch của tôi` trạng thái `Đã đặt`.
2. **Đặt chuỗi lặp hằng tuần**: `Phòng Trúc`, nội dung `Chuoi hop tuan S13`, bắt đầu `17/03/2027`, `14:00–15:00`, lặp `3` tuần -> hiện thông báo `Đã đặt 3 buổi hằng tuần`, xuất hiện 3 thẻ (`17/03/2027`, `24/03/2027`, `31/03/2027`) kèm nhãn `Lặp hằng tuần`.
3. **Hủy một lịch đơn**: Bấm `Hủy lịch` ở thẻ `Hop don kiem thu S13` -> xác nhận `Xác nhận hủy` -> thẻ đổi sang `Đã hủy` và ẩn nút `Hủy lịch`.
4. **Hủy một chuỗi lặp**: Bấm `Hủy lịch` ở buổi đầu `17/03/2027` của `Chuoi hop tuan S13` -> chọn `Hủy các buổi còn lại` -> cả 3 buổi (`17/03/2027`, `24/03/2027`, `31/03/2027`) đổi đồng loạt sang `Đã hủy`, giữ trạng thái sau khi chuyển tab qua `Phòng họp` rồi quay lại `Lịch của tôi` (ảnh chụp lưu tại `evidence/04-web-ui-booking-and-cancel.png`).
