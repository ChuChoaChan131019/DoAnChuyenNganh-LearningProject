# Triển khai Java trên Supabase thật — 14/12/2026

Thực hiện theo yêu cầu trực tiếp của chủ dự án: áp dụng phần Java còn thiếu, nhập dữ liệu mẫu thật và mở web để nghiệm thu. Project: `houautxgrcxyjpvcrtng`; PostgreSQL 17.6. Không sử dụng Supabase Local, không reset/repair/replay migration history.

## Đã thực hiện

1. Xác minh Data API và SQL Editor đều đúng project. Dùng phiên Supabase đã được chủ dự án đăng nhập; không yêu cầu mật khẩu DB/token trong chat, không lưu JWT hay request headers.
2. Đọc schema thực tế trước ghi: 39 bảng, 18 custom triggers; fingerprint save_code_exercise_draft khớp `708d34e99a80d777a492645e6cee1fed`. Hai cột metadata ngôn ngữ chưa tồn tại; toàn bộ bảng ứng dụng đang bật RLS.
3. Backup schema (cột/constraint/index/function/trigger/policy/RLS/ACL/default ACL), mã hóa Windows DPAPI CurrentUser, kiểm tra giải mã được. Lưu riêng tư trong `.gstack/java-production-backup-20261214`, không đưa vào Git. Lưu fingerprint/count toàn bộ 39 bảng; baseline **1.864 hàng**.
4. Áp dụng đúng `20261213151926_programming_language_metadata.sql`, rồi `20261214045309_enable_java_learning.sql`. So sánh fingerprint sau từng migration: toàn bộ dữ liệu cũ giữ nguyên ngoài hai cột metadata dự kiến. Backfill **16 revision C# và 1 JavaScript** đúng theo exercise.language. Không tạo revision để backfill, không chạy migration JavaScript/two-state lại.
5. Reload PostgREST schema. Nhập Java trong transaction riêng. Khóa/chương/bài học/quiz mới dùng IDs riêng, code exercise qua save_code_exercise_draft. Câu hỏi dùng create_shared_question_with_history và submit/approve qua RPC Production, không thiếu lịch sử tạo/duyệt. Không dùng nguyên văn INSERT câu hỏi của SQL draft để bỏ qua nghiệp vụ.
6. Dùng service backend thật để validate/publish 12 lesson, xuất bản chương/course và quiz. Dùng CodeExercisePublishService thực chạy Java Runner chấm public/hidden tests trước khi publish 4 code exercise. Không ghi trạng thái published trực tiếp cho revision hoặc bỏ qua validation.
7. Kiểm tra cuối: loại riêng các hàng Java mới rồi đối chiếu lại toàn bộ **39 bảng / 1.864 hàng cũ**: hash và số hàng khớp. Toàn bộ RLS vẫn bật, metadata exercise/revision không lệch; RPC mới chỉ backend gọi được. Bài JavaScript vẫn có 1 progress và 1 submission như trước.

## Dữ liệu hiện có cho Learner

| Nội dung Java | Đã sẵn sàng |
|---|---:|
| Khóa học published | 1 |
| Chương published | 4 |
| Bài học validated/published | 12 |
| Câu hỏi approved, có history created | 24 |
| Quiz active | 4 |
| Bài code validated/published | 4 |

Slug: `lap-trinh-java-co-ban`. Không tạo tài khoản giả, tiến độ hoặc bài nộp giả để làm số liệu. Các lần học/nộp sau đây được tạo từ thao tác thực của Learner.

## Web đã mở

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:3001`
- Khóa Java: `http://localhost:3000/learner/courses/lap-trinh-java-co-ban`
- Source chạy từ worktree `.gstack/worktrees/java-foundation-compat`, commit `b4cca42` trên nhánh `feature/java-learning-complete`. Thư mục main gốc có thay đổi chưa commit được giữ nguyên, không ghi đè hoặc clean.
- Dùng cấu hình Supabase sẵn có qua môi trường tiến trình; không sửa/copy .env vào Git. Docker Java image đã tải. Cửa sổ Chrome đã mở trang web, đang yêu cầu đăng nhập tài khoản ứng dụng Learner (khác đăng nhập Supabase dashboard).

## Còn cần nghiệm thu thủ công

Chưa xác minh bằng JWT ứng dụng/trình duyệt sau khi Learner đăng nhập; chưa gọi model AI thật. Chủ dự án có thể mở khóa Java, đọc/chạy ví dụ, làm quiz, chạy/chấm/nộp bài code và xem Continue Learning. Các service kiểm tra/publication trên Supabase đã chạy thật; kết quả này không được gọi là toàn bộ E2E đã PASS.

Backup schema và hash không thay thế backup đầy đủ dữ liệu/auth/PITR. Không có down migration tự động sau khi Java đã có dữ liệu hoặc lịch sử học tập. Khi cần khôi phục: dừng ghi, bảo toàn Java mới, dùng đúng schema/ACL đã lưu và phương án được duyệt; không ép Java/JavaScript thành C# hoặc xóa lịch sử.
