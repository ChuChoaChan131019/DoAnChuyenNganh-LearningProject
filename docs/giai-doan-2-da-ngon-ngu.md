# Giai đoạn 2 — nền tảng Java, tương thích C#/JavaScript

> Đây là baseline PR #79 khi Java chỉ draft. Phần mở Runner và học Java được mô tả tại [luồng học Java](java-learning.md). Không chạy lại migration Giai đoạn 2 sau migration mở Java.

Ngày kiểm chứng: 14/12/2026. Bản tích hợp dùng origin/main 4a312d182cf3da363b43bdd2ca4520f7e740f110, gồm JavaScript từ 697af87 qua PR #78. Đây là nền tảng metadata/API; Java chưa có Runner, AI hoặc giao diện chọn Java.

## Kết luận review

Code và fixture cô lập đã qua kiểm thử bên dưới. Đủ để review PR/migration; **chưa đủ bằng chứng để triển khai Production**. Không kết nối Production, không chạy migration Production, không bật Supabase Local, không sửa .env, không gọi AI trả phí. Các test AI dùng mock.

## Bảo toàn local và tích hợp

- Main gốc giữ HEAD 89a4803d40c81014c55353c0f8ebe41e0b15aeaf và toàn bộ thay đổi chưa commit. Đối chiếu SHA-256 lại 46 file với bản sao đầu phiên: khớp. MaterialsService.remove và toàn bộ spec Materials giữ nguyên byte so với bản local của người dùng.
- Backup riêng tư: .gstack/backups/phase2-java-20261214-010740, gồm local.patch, files và manifest SHA-256. Không sao chép .env/khóa/chứng chỉ vào Git.
- Worktree: .gstack/worktrees/java-foundation-compat; nhánh feature/java-foundation-compat dựa trên remote main. Không stash, reset, clean, rebase hoặc ghi đè main. Không tạo checkpoint commit.
- Hai URL questionApi đã sửa được giữ nguyên. Giữ xử lý 40001, legacy code_submissions và Materials DB-first.
- Lần merge đầu báo tám file conflict chủ yếu do CRLF/LF. Sau chuẩn hóa bản tạm, chỉ còn hai conflict logic thật. Không chuẩn hóa bản gốc hoặc bản backup.

| File giao nhau | Cách kết hợp |
|---|---|
| code-exercise-grading.service.spec.ts | Giữ generic Runner từ remote, thêm metadata revision cho C#/JavaScript và kiểm thử Java bị chặn |
| code-exercise-grading.service.ts | Giữ CodeRunnerService, chọn ngôn ngữ snapshot server, giữ bảo vệ Java |
| code-exercise-publish.service.ts | Giữ generic Runner, edit_version/revision chính xác, chặn Java và metadata mâu thuẫn |
| code-exercises.service.ts | Giữ language của remote, metadata mới; copy chuyển sang RPC khóa một snapshot nguồn |
| dto/save-code-exercise.dto.ts | Giữ trường language, bổ sung programming_language với ba execution language |
| learner-code-exercises.controller.ts | Giữ dispatch C#/JavaScript và ghi đúng revision đã chạy; không fallback Java |
| learner-code-exercises.service.ts | Giữ dữ liệu tiến độ, phân trang cursor; snapshot ngôn ngữ và RPC list có lọc trước LIMIT |
| frontend/src/lib/api.ts | Giữ type phản hồi Runner remote và hai URL question catalog local |

## Kiến trúc metadata cuối cùng

| Vị trí | Giá trị / nguồn |
|---|---|
| courses.programming_language | csharp/java, NOT NULL DEFAULT csharp; khóa học chính |
| code_exercises.language | csharp/javascript/java; giữ DEFAULT csharp cho client SQL cũ, RPC suy ra Java cho course Java |
| code_exercise_revisions.programming_language | csharp/javascript/java; backfill và revision mới lấy từ exercise.language |

Course C# vẫn chứa C#/JavaScript. Course Java chỉ chứa Java. Không thêm cột language vào progress/submission/test cases; lịch sử đi qua revision hiện có. Không tạo revision để backfill. Không sửa migration JavaScript đã triển khai.

Revision không có DEFAULT csharp; sentinel kỹ thuật __derive_from_exercise__ được BEFORE trigger giải quyết, không thể lưu sentinel và không chấp nhận NULL. Kiểm tra toàn bộ quan hệ trước backfill. Migration fingerprint các bảng public/private trước/sau, bỏ đúng hai cột metadata mới; nếu trigger cũ thay timestamp/nội dung/hàng khác thì toàn transaction rollback.

## Đổi ngôn ngữ draft và đồng thời

- Cho đổi C#/JavaScript trước lần xuất bản đầu, chỉ khi tất cả revision còn draft và không có progress/active hoặc legacy submission. Java không thể chuyển qua course C# hoặc ngược lại.
- RPC save cập nhật exercise rồi draft cùng transaction, tăng edit_version; trigger đồng bộ ngôn ngữ draft. Kết quả validation cũ không thể publish bằng phiên bản cũ.
- Ghi trực tiếp cũng phải đồng bộ exercise/revision và tăng edit_version. Deferred constraint triggers kiểm tra trạng thái cuối transaction, chặn commit nếu lệch. Không cho published/superseded trở lại draft để mở khóa ngôn ngữ.
- Ngôn ngữ revision đã dùng, revision thuộc bài đã xuất bản hoặc có lịch sử không được đổi. Revision không được chuyển exercise.
- Đổi course/draft language cần READ COMMITTED để không bỏ sót lịch sử trong snapshot cũ.
- Shared advisory transaction gate cho các bảng phụ thuộc; UPDATE courses dùng exclusive gate từ statement trigger. Thay quan hệ cha nâng gate độc quyền, giữ kiểm tra vị trí hiện có. Khóa exercise riêng bằng try-advisory, xung đột trả 40001; không tự retry.
- Hai PostgreSQL connection độc lập đã kiểm tra save/copy/publish/đổi language, lịch sử/đổi language, publish/Run/Save/Hint/Submit, thay cha/chèn phụ thuộc, snapshot cũ.
- SQL trực tiếp có thể chờ row lock trước row trigger. Không tuyên bố mọi xung đột đều trả 40001 ngay. DML nhiều bước khóa hàng đảo thứ tự vẫn có thể 40P01; fixture tái hiện và rollback cả hai transaction.

## RPC và API

- save_code_exercise_draft: giữ chữ ký/OID/ACL/thân nghiệp vụ JavaScript; chèn chuẩn hóa payload và mở allowlist Java. Omit language giữ ngôn ngữ bài hiện có; bài mới suy từ course. Từ chối programming_language mâu thuẫn. Không thay toàn bộ bằng RPC C# cũ.
- publish_code_exercise_draft, save_learner_code_progress, record_code_exercise_run, open_code_exercise_hint, submit_code_exercise: chèn khóa/guard Java, kiểm tra NULL theo hợp đồng; giữ kiểu trả về/chữ ký/ACL.
- list_learner_code_exercises: giữ RETURNS TABLE cũ, thêm guard LIMIT NULL. Bản mới list_learner_code_exercises_languages trả thêm metadata, lọc execution language và course language trước LIMIT/cursor. Không đổi RETURNS TABLE của RPC cũ.
- code_exercise_published_revision, content_catalog_page, save_lesson_content: giữ định nghĩa gốc. Trigger bảo vệ thao tác ghi liên quan.
- content_catalog_page_languages: catalog mới sáu nhánh; code dùng execution language, các nhánh học liệu dùng course language; giữ ý nghĩa stats toàn hệ thống. Không truyền filter: đối chiếu catalog cũ trên fixture sau khi bỏ metadata bổ sung.
- copy_code_exercise_draft: RPC mới giữ source lesson/language, khóa nguồn và sao chép nội dung/test trong một transaction, kiểm tra quyền tác giả/admin. Không nhận nơi đích tùy ý.
- record_code_exercise_run_for_revision: bảo đảm revision ghi lượt chạy khớp revision backend đã thực thi.
- Course query programming_language=csharp|java. Code query language=csharp|javascript|java; programming_language là alias execution, từ chối hai alias mâu thuẫn; course_programming_language lọc môn học. Các bộ lọc thực hiện ở DB trước phân trang.
- Giữ URL canonical courses; các alias phục vụ question catalog nằm dưới /api/v1/questions/catalog, tránh route trùng CoursesController.
- Runner dispatch lấy metadata revision đã xác minh server; e.language phải khớp snapshot. Giữ nguyên DockerCodeRunner, CsharpRunnerService, JavascriptRunnerService. CodeRunnerService từ chối Java/unknown, không fallback.
- Java chỉ draft ở DB/backend, chặn publish/validate lời giải/Run/Submit và ghi learner. Không thêm menu/editor Java. Tiện ích frontend từ chối language không hỗ trợ thay vì hiển thị Java như C#; giao diện C#/JavaScript giữ nguyên.

## Kiểm thử thực chạy sau tích hợp

| Kiểm chứng | Kết quả |
|---|---|
| Backend Vitest --maxWorkers=2 | 756 PASS, 17 SKIP integration Docker trong lượt thường, 0 FAIL |
| Materials trong lượt backend | 17/17 PASS |
| Docker C# thật | 10/10 PASS |
| Docker JavaScript thật | 7/7 PASS |
| PostgreSQL 17.12 Docker — two-state trước | 52 nhóm PASS |
| PostgreSQL 17.12 Docker — two-state sau | 52 nhóm PASS |
| Backend build | PASS |
| Backend lint | 0 lỗi, 11 cảnh báo có sẵn |
| Frontend lint | PASS |
| Frontend build --webpack | PASS, gồm bước TypeScript |

Tổng lượt backend cuối: 756 test thường + 17 Docker = 773 PASS; 17 SKIP trong lượt thường đã chạy riêng ở Docker. SQL là 104 lượt nhóm ở hai thứ tự, không cộng như 104 test đơn độc lập. Không dùng số 724/47 của phiên cũ làm kết luận bản này.

Lượt đầu có test giả định copy nhiều request/thiếu metadata: đã cập nhật mock và chuyển kiểm tra copy nội dung/quyền xuống fixture thật. Một lượt backend song song cao timeout hook PGlite; chạy lại toàn bộ với hai worker đã PASS, không tăng timeout mã nguồn. Turbopack bị giới hạn junction node_modules ngoài worktree; Webpack thực build thành công sau khi cho phép tải Google Fonts. Chưa chứng minh Turbopack build trong worktree này.

Fixture hoàn toàn tổng hợp: 3 course, 16 C# (13 published/3 draft, 1 archived) và 1 JavaScript published trong course C#; 17 revision (14 published/3 draft). Bài JavaScript có đúng 2 test, 1 progress, 1 active submission, 0 legacy. So sánh mọi hàng/ID/nội dung trước/sau migration; giữ orphan quiz user và 5 Quick Practice details khác course. Có test backfill rollback khi trigger làm thay đổi dữ liệu, reapply migration, giữ OID/ACL/return contract, RLS và quyền SQL các role. Không xuất nội dung dữ liệu thật.

Log và JSON bằng chứng nằm trong .gstack của worktree, không commit log. Chạy lại:

~~~powershell
npm.cmd test --workspace backend -- --maxWorkers=2
npm.cmd run build --workspace backend
npm.cmd run lint --workspace backend
npm.cmd run lint --workspace frontend
npm.cmd run build --workspace frontend -- --webpack
node scripts/verify-programming-languages-postgres.mjs --docker
node scripts/verify-programming-languages-postgres.mjs --docker --two-state-after
$env:RUN_CSHARP_DOCKER_TESTS='1'
$env:RUN_JAVASCRIPT_DOCKER_TESTS='1'
npm.cmd test --workspace backend -- src/modules/code-exercises/csharp-runner.integration.spec.ts src/modules/code-exercises/javascript-runner.integration.spec.ts --no-file-parallelism
~~~

## Chưa xác minh / điểm chặn Production

1. Không restore toàn schema Production (PG17.6) vào fixture PG17.12; fixture không đại diện đủ trigger/RLS thủ công. Các con số/fingerprint Production là bằng chứng người dùng cung cấp, chưa xác minh lại qua kết nối mới.
2. Chưa kiểm thử JWT thật/Supabase Auth/PostgREST. HTTP test dùng Nest guard/DTO/service với auth/persistence mock; SQL SET ROLE/ACL không thay JWT authorization.
3. Advisory gate ảnh hưởng mọi UPDATE course. Practice, AI, Discussion và Quiz Attempt chưa có ánh xạ 40001 riêng đầy đủ; cần review cách báo xung đột, có thể trả lỗi chung. Không tự retry nhiều bước hoặc refactor toàn hệ thống. Materials giữ xử lý 40001/40P01; Courses/Questions/Quizzes/Learner Code đã có 40001.
4. reorderChapters/reorderLessons vẫn nhiều request, không nguyên tử; không sửa nghiệp vụ/refactor lớn trong PR này. Không khẳng định toàn hệ thống hết deadlock.
5. RPC submit vẫn nhận kết quả backend; bảo vệ trusted grading như cũ, không sửa thuật toán. Hint vẫn theo exercise. RPC tài khoản disabled vẫn chủ yếu dựa HTTP guard; chưa mở đợt sửa ACL/security toàn hệ thống.
6. Không chạy riêng baseline sạch origin/main trong worktree khác ở lượt này. Các số baseline trước tích hợp do phiên trước ghi nhận không được dùng để che lỗi test mới.
7. Không chạy trình duyệt/ảnh UI vì không thêm UI Java. Java đầy đủ tương đương C# là các giai đoạn sau, không phải khả năng đã hoàn thành ở PR nền tảng.

## Preflight Production và triển khai dự kiến

- Chạy riêng từng block READ ONLY trong database/checks/phase2-programming-language-preflight.sql; xuất đủ CSV và đối chiếu row count. Có metadata cột, constraint, RPC/OID/ACL/search_path/fingerprint, trigger hash, RLS/ACL, quan hệ và hash dữ liệu. Không gọi RPC ghi, không xuất user ID/code/hidden answer.
- Baseline 3 course/17 exercise là thời điểm khảo sát, không cố định. Block 01 thống kê riêng JS dependencies; hiện kỳ vọng 1/1/2/1/1/0 nếu không có hoạt động mới. Fingerprint CRLF của save RPC phải khớp 708d34e99a80d777a492645e6cee1fed; nếu lệch dừng và đối chiếu định nghĩa mới, không ép migration chạy.
- Xác nhận migration JavaScript hiện có thực sự áp dụng. Không sửa/chạy lại file 20261213090000. Production questions còn ba trạng thái: two-state là thay đổi riêng, cần duyệt riêng; fixture chứng minh hai thứ tự, không có nghĩa được phép tự áp dụng.
- Backup có khả năng phục hồi đầy đủ qua cơ chế Supabase được chủ dự án xác nhận, gồm dữ liệu và định nghĩa RPC/ACL/trigger/policy; lưu kín, không đưa vào Git. CSV hash không phải backup. Chưa có bản backup Production được kiểm thử restore trong lượt này.
- Sau khi duyệt migration và đóng các điểm chặn: dừng ghi trong maintenance window, lưu baseline mới, chạy duy nhất migration metadata trong transaction; lock_timeout 5s/statement_timeout 60s. Không db push/replay lịch sử/reset/repair, không tắt RLS/trigger.
- Chạy postflight SQL và preflight block hash/count lại trước khi mở ghi. Ngoài hai metadata mới, hàng/ID/content/history và JS phải giữ nguyên. Sau DB mới deploy backend mới vì nó cần cột/RPC mới.
- Lỗi trước COMMIT: ROLLBACK, không bỏ guard để ép chạy. Sau COMMIT: ưu tiên sửa tiến, dừng ghi và dùng backup đã xác nhận/định nghĩa cũ chính xác nếu cần khôi phục. Không drop cột/guard hoặc quay backend cũ mù quáng khi đã có Java draft; không đổi Java/JavaScript thành C#, không xóa lịch sử. Down migration chỉ sau phương án bảo toàn riêng được duyệt.

## Danh sách file trong phạm vi PR

- backend/src/modules/ai/ai-authoring-scope.service.spec.ts
- backend/src/modules/ai/ai.service.ts
- backend/src/modules/catalog/catalog.service.spec.ts
- backend/src/modules/catalog/catalog.service.ts
- backend/src/modules/code-exercises/code-exercise-grading.service.spec.ts
- backend/src/modules/code-exercises/code-exercise-grading.service.ts
- backend/src/modules/code-exercises/code-exercise-publish.database.spec.ts
- backend/src/modules/code-exercises/code-exercise-publish.service.spec.ts
- backend/src/modules/code-exercises/code-exercise-publish.service.ts
- backend/src/modules/code-exercises/code-exercises.controller.ts
- backend/src/modules/code-exercises/code-exercises.service.spec.ts
- backend/src/modules/code-exercises/code-exercises.service.ts
- backend/src/modules/code-exercises/code-runner.service.ts
- backend/src/modules/code-exercises/dto/list-learner-code-exercises.dto.ts
- backend/src/modules/code-exercises/dto/save-code-exercise.dto.ts
- backend/src/modules/code-exercises/learner-code-exercises.controller.ts
- backend/src/modules/code-exercises/learner-code-exercises.service.spec.ts
- backend/src/modules/code-exercises/learner-code-exercises.service.ts
- backend/src/modules/courses/courses.controller.ts
- backend/src/modules/courses/courses.service.ts
- backend/src/modules/courses/dto/create-course.dto.ts
- backend/src/modules/courses/dto/update-course.dto.ts
- backend/src/modules/courses/learner-courses.controller.ts
- backend/src/modules/courses/materials.service.spec.ts
- backend/src/modules/courses/materials.service.ts
- backend/src/modules/questions/questions.controller.ts
- backend/src/modules/questions/questions.service.spec.ts
- backend/src/modules/questions/questions.service.ts
- backend/src/modules/quizzes/quizzes.service.spec.ts
- backend/src/modules/quizzes/quizzes.service.ts
- frontend/src/lib/api.ts
- frontend/src/lib/code-language.ts
- backend/src/common/programming-language.spec.ts
- backend/src/common/programming-language.ts
- backend/src/modules/code-exercises/programming-language-boundaries.spec.ts
- backend/src/modules/courses/courses-write-conflicts.spec.ts
- backend/src/modules/courses/dto/course-language-query.dto.ts
- backend/src/modules/courses/programming-language-http.spec.ts
- backend/src/modules/questions/programming-language-filter.spec.ts
- backend/test/fixtures/programming-languages.sql
- database/checks/phase2-programming-language-postflight.sql
- database/checks/phase2-programming-language-preflight.sql
- database/migrations/20261213151926_programming_language_metadata.sql
- docs/giai-doan-2-da-ngon-ngu.md
- docs/giai-doan-2-ra-soat-khong-staging.md
- scripts/verify-programming-languages-postgres.mjs

Ba script export/staging cũ được giữ local nhưng không đưa vào PR vì quy trình Supabase Local đã hủy. Migration JavaScript và ba triển khai Runner C#/JS/Docker không có diff so với origin/main.
