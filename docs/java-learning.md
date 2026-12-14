# Hoàn thiện luồng học Java trên giao diện hiện tại

> Cập nhật 14/12/2026: đã triển khai hai migration và bộ Java mẫu lên Supabase thật theo yêu cầu chủ dự án; xem [biên bản triển khai](java-production-deployment.md). Các hướng dẫn và giới hạn kiểm thử dưới đây mô tả bản bàn giao code trước lần triển khai đó.

Nhánh: `feature/java-learning-complete`, dựa trên `main@5679658` (PR #79).

## Đã triển khai

- Java 21 Runner sử dụng cùng DockerCodeRunner với C#/JavaScript, mỗi lượt chạy một container không mạng, read-only, user 65534, bỏ capabilities, giới hạn CPU/PID/RAM/output/thời gian. Biên dịch `javac` riêng rồi thực thi JVM; trả các trạng thái compile_error/runtime_error/time_limit/resource_limit/output_limit như C#.
- Hợp đồng Java: `Main.java`, `public class Main`, `public static void main(String[] args)`, không khai báo package. Có thư viện chuẩn Java 21, chưa hỗ trợ Maven/Gradle hoặc thư viện tải từ Internet. Nhập nhiều dòng/UTF-8 được truyền nguyên qua stdin.
- CodeRunnerService dispatch C#/JavaScript/Java theo metadata server; không fallback unknown/Java sang C#. Các đường Run, Validate, Grade, Submit sử dụng revision đã xác minh; giữ kiểm tra phiên bản và không trả hidden tests/solution cho learner.
- Migration mới `20261214045309_enable_java_learning.sql` mở các guard Java draft-only của Giai đoạn 2. Không sửa hai migration C#/JavaScript/metadata đã có. Chỉ cập nhật ba thân hàm bằng những đoạn xác định trước, fail closed khi schema khác dự kiến. Giữ OID, signature, SECURITY INVOKER, search_path, ACL; không cập nhật hàng dữ liệu.
- Các bất biến ngôn ngữ vẫn giữ nguyên: C# course cho C#/JavaScript, Java course cho Java; không chuyển nội dung khác ngôn ngữ; snapshot đã dùng bất biến; đổi ngôn ngữ draft chưa dùng cần transaction đồng bộ/edit_version mới; giữ advisory locks và lịch sử.
- UI tạo khóa học có C#/Java; danh sách quản lý/learner lọc ngôn ngữ ở server trước pagination. Biên soạn bài chọn Java khi course Java, dùng mẫu Main.java; không tự ghi đè mã tùy chỉnh khi thay course. C#/JavaScript giữ lựa chọn cũ trong course C#.
- UI thực hành dùng chung, có đúng tên tệp, hướng dẫn stdin, nhãn biên dịch và giới hạn cho Java. Dashboard/sidebar dùng tên thực hành chung, không gắn mọi bài vào C#.
- Nút chạy ví dụ trong trang bài học được nối API thực `POST /api/v1/learner/courses/:slug/lessons/:lessonId/run`; bỏ kết quả mô phỏng. Backend kiểm tra lesson/chapter/course đều published và đúng slug, lấy ngôn ngữ course, không tin language client. Chạy ví dụ không tự hoàn thành bài thực hành/ghi điểm.
- AI tạo bài học, tạo câu hỏi, AI Practice và Tutor sử dụng ngôn ngữ course, fence Java, ngữ cảnh nguồn và quy tắc không trộn C#/.NET với Java/JVM. Không thêm provider, không mở rộng JavaScript AI, không gọi AI trả phí thật trong lượt này.
- Progress, Continue Learning, quiz, discussion và materials dùng chung các bảng/quan hệ/API hiện có; không thêm bộ bảng Java riêng, không sửa thuật toán chấm hoặc thống kê. Materials thủ công, hai URL questionApi và Runner C#/JavaScript không có thay đổi triển khai.

## Nội dung Java mẫu (tùy chọn)

`database/seeds/java-fundamentals.dataset.mjs` gồm **1 khóa, 4 chương, 12 bài học, 24 câu hỏi, 4 quiz, 4 bài code**. Có nhập môn JVM, nhập/xuất, kiểu dữ liệu, điều khiển, mảng, phương thức, OOP, List/Set/Map, chuỗi và ngoại lệ.

File `java-fundamentals.draft.sql` được tạo bởi:

```powershell
node database/seeds/prepare-java-fundamentals.mjs --sql
```

Lệnh này chỉ ghi file SQL, không đọc .env, không mở kết nối DB. SQL nhập tất cả nội dung ở trạng thái draft (quiz inactive), không tự xuất bản. Nếu khóa đã tồn tại, toàn transaction dừng để tránh trùng/ghi đè. Cần có Content Manager để sở hữu dữ liệu. Không chạy tự động lên Production. Nội dung phải được người biên soạn rà soát rồi duyệt/xuất bản qua giao diện như C#.

## Kiểm chứng thực chạy

Theo yêu cầu, chỉ chạy kiểm thử trọng tâm và các fixture liên quan, không lặp lại toàn bộ 700+ backend test:

| Nhóm | Kết quả |
|---|---|
| Ngôn ngữ, boundary, validation/publish, grading, AI scope/source/Tutor | 113 PASS |
| Dispatch ba Runner, chạy bài học, Practice, HTTP course API | 24 PASS |
| Java Docker thật: UTF-8, Java syntax, compile/runtime/timeout/OOM, network/filesystem | 7/7 PASS |
| PostgreSQL Docker 17.12: nền tảng cũ và mở Java | 56 nhóm PASS |
| Bộ mẫu Java trong fixture | 12 ví dụ chạy thành công; cả public/hidden case của 4 lời giải mẫu đạt; nhập lại bị từ chối |
| Backend build/lint | PASS; 0 lỗi và 11 cảnh báo lint cũ |
| Frontend build Webpack/TypeScript/lint | PASS |

Fixture Java thực sự biên dịch/chạy nguồn qua JavaRunner, xác nhận output rồi dùng RPC Publish/Save/Run/Hint/Submit, kiểm tra completed_revision_id khớp. Trước/sau migration mở Java, toàn bộ dữ liệu và OID/ACL hàm giữ nguyên. Java quiz/question publication, lọc trước pagination và biên ngôn ngữ được kiểm tra. Giữ bài JavaScript và lịch sử C#; hai kết nối độc lập vẫn kiểm tra xung đột và 40P01 như baseline. SQL fixture dùng dữ liệu tổng hợp, không có user thật.

Java Docker image kiểm thử: `eclipse-temurin:21-jdk-jammy`, digest tại thời điểm tải `sha256:d8f38a1b0dd10ea48bfdd161614157d29ef6154ca86371446dcd54cadcda8faf`. Không thay đổi hoặc phát triển JavaScript Runner. Lượt này dùng test dispatch C#/JavaScript và fixture hồi quy, không chạy lại toàn bộ integration C#/JavaScript 17 test của PR #79.

Log riêng tư dưới `.gstack/java-*.log`, JSON `.gstack/java-postgres-results.json`. Chạy fixture Java sau backend build:

```powershell
npm.cmd run build --workspace backend
node scripts/verify-programming-languages-postgres.mjs --docker --java-ready
$env:RUN_JAVA_DOCKER_TESTS='1'
npm.cmd test --workspace backend -- src/modules/code-exercises/java-runner.integration.spec.ts
```

## Triển khai để website sử dụng Java

Chưa thực hiện bất kỳ bước ghi Production nào bên dưới.

1. Review/merge code và xác nhận backup DB có thể phục hồi. Lấy code vào môi trường chạy thật; không ghi đè thay đổi local cũ ở thư mục gốc.
2. Bật Docker, chạy `docker pull eclipse-temurin:21-jdk-jammy`. Java Runner cần Docker Linux, giống C#/JavaScript. Không cần cài JDK lên host.
3. Chạy `database/checks/java-learning-preflight.sql` trong SQL Editor ở chế độ chỉ đọc. Đối chiếu cột ngôn ngữ, constraints, ba hàm/ACL/hash và guard draft-only. Nếu chưa có nền tảng PR #79, phải review và triển khai migration metadata trước; không mặc định merge Git là đã chạy SQL.
4. Khi backend/Runner đã sẵn sàng và chủ dự án duyệt DB, áp dụng **chỉ migration mới mở Java** sau metadata migration. Không replay lịch sử, không db push/reset/repair. File mới dừng nếu thân hàm không khớp; không bỏ guard để ép chạy.
5. Chạy preflight đọc lại và so sánh hash/count dữ liệu từ baseline. Guard Java draft-only không còn, ACL không rộng hơn. Không dùng postflight Giai đoạn 2 yêu cầu Java luôn draft để kết luận sai sau khi đã chủ ý mở Java.
6. Có thể nhập SQL bộ Java mẫu đã duyệt, hoặc tạo Java course bằng UI. Rà soát/xuất bản course, chương, lesson, câu hỏi/quiz; với code: lưu draft → kiểm tra lời giải bằng Runner → xuất bản.
7. Đăng nhập learner: lọc Java → đọc bài → chạy ví dụ → quiz/practice → mở bài code → Run/Check/Submit → kiểm tra progress/Continue Learning; thử Tutor với cùng lesson. Khóa/ràng buộc C#/JavaScript giữ nguyên.

Không chạy lại migration metadata Giai đoạn 2 sau khi đã mở Java: nó có thể khôi phục guard draft-only cũ. Không tự đổi Java/JavaScript thành C# hoặc tạo revision chỉ để sửa metadata.

## Chưa xác minh / giới hạn

- Chưa áp dụng migration hoặc nhập dữ liệu lên Production, chưa restore toàn schema thủ công Production. Website Production không tự có Java chỉ nhờ commit Git.
- Chưa kiểm thử trình duyệt bằng tài khoản thật hoặc JWT Supabase thật. Unit HTTP/ACL fixture không thay thế bước nghiệm thu thực tế ở mục 7.
- Prompt/source Java đã kiểm tra với mock; chưa gọi model AI thật. API key/quota/provider vẫn quyết định khả năng trả lời thực tế, không cam kết luôn khả dụng.
- Bộ mẫu là tài liệu khởi đầu, chưa phải toàn bộ giáo trình Java nâng cao (Spring, Maven/Gradle, JDBC...). Chúng không nằm trong hợp đồng console Runner hiện có của C#.
- Advisory gate/reorder REST/40P01 và ánh xạ xung đột ở các module ngoài phạm vi vẫn là các giới hạn đã ghi trong PR #79. Không tự retry chuỗi ghi nhiều bước.
- Không có down migration tự động sau khi Java đã được học/nộp bài. Lỗi trước COMMIT rollback nguyên transaction. Sau COMMIT ưu tiên sửa tiến; nếu cần khôi phục phải dừng ghi, bảo toàn Java history, dùng đúng backup/định nghĩa hàm cũ đã duyệt. Không cài lại guard draft-only lên dữ liệu Java published một cách mù quáng.

Tham khảo triển khai JVM: [Eclipse Temurin official image](https://hub.docker.com/_/eclipse-temurin), [Java 21 command options](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html).
