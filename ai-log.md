# Nhật ký giao việc

## 1. Lời giao đã dùng

| Lần | Lời giao (chép nguyên văn) | Agent trả về gì | Bạn kiểm thế nào |
|---|---|---|---|
| 1 | Hãy liệt kê tất cả đường API trong `server/index.js` và các trường hợp chưa có test. Sau đó chọn ít nhất 3 trường hợp chưa có test thuộc các đường về lịch, viết test giữ hành vi hiện tại vào file test riêng và chưa chỉnh sửa `server/index.js`. Thấy hành vi lạ chỉ ghi lại, không sửa. | Liệt kê toàn bộ 7 nhóm đường API cùng các khoảng trống kiểm thử; viết 6 test giữ hành vi vào `tests/booking.characterization.test.js` (sắp xếp/lọc `GET /api/bookings`, `weeks > 12` & số thập phân, xung đột toàn bộ tuần lặp, `POST /cancel` body rỗng + hủy lặp idempotent, `following` toàn bộ đã qua -> 409, `reschedule` JSON hỏng & đổi vào slot đã hủy). | Chạy `npm test` xác nhận tăng từ 27 lên 33/33 pass (`evidence/01-tests-before-refactor.txt`), sau đó commit riêng file test (`4a60bd5`) trước khi bắt đầu refactor. |
| 2 | Hãy tách toàn bộ các đường API về lịch (`/api/bookings`, `/api/bookings/:id/cancel`, `/api/bookings/:id/reschedule`) từ `server/index.js` sang `server/bookings.js`. Giữ nguyên 100% hành vi hiện tại, không sửa bất kỳ file test nào và không sửa các hành vi lạ đã ghi nhận. | Tạo `server/bookings.js` export `handleBookingRoutes(request, response, url, send)` và cập nhật `server/index.js` ủy quyền các route lịch sang module mới, giữ nguyên `/api/health`, `/api/rooms` và `serveFrontend`. | Chạy lại `npm test` (33/33 pass, `evidence/02-tests-after-refactor.txt`), kiểm `git log --stat` (`evidence/03-git-log-stat.txt`) xác nhận commit refactor `85e54a5` chỉ chạm 2 file `server/bookings.js` và `server/index.js`, 0 file test bị sửa; mở web tại `http://localhost:5190` thử đặt đơn, đặt lặp 3 tuần, hủy đơn và hủy chuỗi lặp (`evidence/04-web-ui-booking-and-cancel.png`). |

## 2. Một chỗ agent làm lệch hoặc làm thiếu

- Lệch gì: Không phát hiện lệch logic hay sửa ngoài phạm vi trong phần refactor. Khi đối chiếu kỹ trước khi commit refactor, đã rà lại để bảo đảm các hành vi lạ vốn có (cho đặt ngày quá khứ, hủy lặp lịch đã hủy vẫn trả `200` với `cancelledIds: []`, chấp nhận `POST` cho `/cancel`) không bị vô tình "sửa hộ" trong quá trình tách file.
- Phát hiện bằng cách nào: Đọc diff giữa `server/index.js` cũ và `server/bookings.js` mới, chạy toàn bộ 33 test (bao gồm 6 characterization test khóa chặt hành vi cũ), kiểm `git log --stat` giữa commit test và commit refactor, và tự kiểm thử trực tiếp luồng đặt/hủy đơn/hủy chuỗi lặp trên trình duyệt tại `http://localhost:5190`.
- Đã xử lý và kiểm lại ra sao: Giữ nguyên vẹn mọi hành vi hiện tại trong `server/bookings.js`, ghi rõ danh sách hành vi lạ vào `answers.md` để xử lý ở đợt riêng; tất cả 33/33 test tự động và 4 kịch bản giao diện web đều đạt.
