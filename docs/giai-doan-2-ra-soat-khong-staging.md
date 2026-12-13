> Tài liệu lịch sử trước tích hợp JavaScript. Thiết kế và số test tại đây đã được thay thế bởi [báo cáo Giai đoạn 2](giai-doan-2-da-ngon-ngu.md); không dùng làm hướng dẫn triển khai hiện tại.

# Rà soát Giai đoạn 2 sau khi dừng Supabase Local

Ngày 14/12/2026. Repository `D:/DoAnChuyenNganh-LearningProject`, nhánh `main`, HEAD `89a4803`. Báo cáo này bổ sung và cập nhật kết quả trong `giai-doan-2-da-ngon-ngu.md`; không ghi đè các chỉnh sửa thủ công có sẵn.

## Kết luận

Đã sửa các lỗ hổng quan hệ cha cùng ngôn ngữ và bổ sung kiểm thử SQL thực bằng PostgreSQL Docker fixture. Migration hai trạng thái câu hỏi được kiểm thử ở cả hai thứ tự với migration ngôn ngữ. Các truy vấn preflight/postflight chỉ đọc đã thực chạy trên fixture.

**Chưa khuyến nghị triển khai Production.** Có rủi ro ghi nhiều bước ở Materials và các module chưa xử lý đầy đủ lỗi xung đột; chưa có backup Production được xác minh; chưa đối chiếu kết quả preflight mới, trigger/RLS/JWT của database thật. Không đánh đồng test fixture đạt với Production đã được chứng nhận an toàn.

## Phạm vi thực tế và những việc đã dừng

- Giữ toàn bộ code có sẵn, gồm thay đổi xử lý `40001`, legacy `code_submissions` và hai URL frontend `questionApi` của chủ dự án.
- Không sửa `.env`, không chạy AI trả phí, không commit/push/merge, không triển khai Java Runner/giao diện/giáo trình Java.
- Đã dừng quy trình xuất/restore schema và không yêu cầu mật khẩu nữa. Lần xuất trước thất bại khi xác thực; **không có schema dump thành công và không có restore**.
- Supabase Local đã được dừng bằng `stop --project-id LearningProject-Staging`, không dùng `--all`, `--no-backup` hoặc reset. Volume `supabase_db_LearningProject-Staging` được giữ lại; không để các cổng staging tiếp tục mở.
- Trước khi dừng Local, ba container DB/analytics/mail đã được giới hạn loopback. Bản sao Kong không qua health check nên được khởi động lại bằng container cũ; không tiếp tục sửa Local sau quyết định dừng. Không sửa firewall, không mở daemon TCP 2375.
- Các helper staging đã viết vẫn được giữ: `scripts/export-production-schema-readonly.ps1`, `scripts/staging-production-metadata.sql`, `scripts/restrict-staging-loopback.mjs`. Không cần chạy các helper này trong kế hoạch mới.

## Bằng chứng Production đang có

Thông tin đã được chủ dự án xác nhận ở lần khảo sát trước: PostgreSQL 17.6; 39 bảng, 362 cột, 194 constraint, 112 index, 321 trigger, 33 policy và 54 hàm; toàn bộ bảng bật RLS. Số liệu 1.857 bản ghi là mốc khảo sát, không được dùng làm số lượng cố định lúc triển khai.

Giữ nguyên lượt quiz thiếu user, các chi tiết Quick Practice đa khóa học, hai bảng submission riêng và toàn bộ lịch sử C#. Không tự bổ sung FK user, dọn dữ liệu hoặc sửa lịch sử để làm migration chạy qua.

Không có bộ export đầy đủ metadata/thân hàm Production mới trong workspace. Chưa xác minh trực tiếp migration `20261211090000_two_state_question_publication.sql` đã được áp dụng trên Production. Lịch sử migration có ba version không thể chứng minh các SQL thủ công khác chưa tồn tại.

## File sửa trong đợt rà soát mới

| File | Thay đổi |
| --- | --- |
| `database/migrations/20261213151926_programming_language_metadata.sql` | Guard quan hệ cha, khóa đổi cha thực sự, kiểm tra metadata dở dang, fingerprint chống side effect backfill, chặn chèn guard vào RPC có BEGIN mơ hồ |
| `backend/test/fixtures/programming-languages.sql` | Metadata review/version của question, constraint ba trạng thái cũ và bảng Discussion tổng hợp |
| `scripts/verify-programming-languages-postgres.mjs` | Tăng từ 30 lên 47 nhóm; thêm `--two-state-after`, kiểm chứng preflight/postflight, lock wait và deadlock |
| `database/checks/phase2-programming-language-preflight.sql` | Bảy nhóm SQL chỉ đọc trước triển khai |
| `database/checks/phase2-programming-language-postflight.sql` | SQL hậu kiểm chỉ đọc sau một lần triển khai đã được phê duyệt |
| `docs/giai-doan-2-ra-soat-khong-staging.md` | Báo cáo này, release gates và phương án backup/khôi phục |
| `docs/giai-doan-2-da-ngon-ngu.md` | Dẫn tới kết quả rà soát mới; các kết quả cũ được giữ như lịch sử |

Không sửa backend nghiệp vụ trong đợt rà soát này. Các helper staging thuộc công việc trước khi đổi kế hoạch được giữ lại, không trở thành điều kiện bắt buộc mới.

## Những lỗi đã tìm thấy và sửa

### 1. Di chuyển cùng ngôn ngữ làm lệch quan hệ — mức cao

Test mới ban đầu thất bại: đổi `chapters.course_id` giữa hai khóa C# vẫn thành công trong khi question giữ course cũ. Không phải lỗi suy đoán từ việc đọc code: đã tái hiện bằng PostgreSQL thật trong fixture.

Đã bổ sung:

- Chapter không được chuyển nếu course của question/quiz phụ thuộc sẽ bị sai.
- Lesson không được đổi chapter nếu question hoặc discussion post đang tham chiếu sẽ bị sai chapter.
- Question/quiz không được đổi course nếu làm sai các liên kết quiz-question hiện có.
- Liên kết quiz-question mới phải cùng course, tương ứng quy tắc backend C# hiện có; không chỉ cùng ngôn ngữ.
- Di chuyển draft exercise cùng ngôn ngữ vẫn được phép theo quy tắc cũ. Published exercise vẫn không được đổi lesson.

Không tự chuyển hàng loạt nội dung con, sửa các snapshot lịch sử hoặc đồng nhất course của Quick Practice.

### 2. Race khi đổi quan hệ cha

Statement gate chia sẻ vẫn bao phủ các bảng liên quan như bản thiết kế trước. UPDATE course giữ exclusive gate trước khóa hàng. Với các bảng con, **chỉ khi giá trị quan hệ cha thực sự đổi**, row guard mới thử nâng lên exclusive gate; không khóa độc quyền chỉ vì câu SQL có `SET lesson_id=lesson_id`.

Điều này bảo vệ việc kiểm tra bản ghi phụ thuộc, đồng thời giữ khả năng lưu nháp C# song song với lượt ghi không liên quan. Đã kiểm chứng trường hợp gán lại cùng parent không làm loại trừ writer khác.

Đã chạy hai kết nối riêng:

- Đổi cha giữ gate trước: insert con nhận `40001`.
- Insert con giữ khóa parent trước: đổi cha có thể chờ khóa hàng; sau khi insert commit, guard đọc dữ liệu mới và từ chối bằng `23514`.
- Kiểm tra `pg_stat_activity` để xác nhận lock wait thật, không chỉ chạy tuần tự.

Không khẳng định mọi xung đột đều trả `40001` hoặc mọi DML đều không phải chờ.

### 3. Backfill và metadata dở dang

Đã sửa điều kiện NULL bằng kiểm tra rõ ràng/`IS DISTINCT FROM`, từ chối column sai kiểu và revision không khớp course đã có. Course vẫn bắt buộc text/NOT NULL/default csharp; revision không có default csharp độc lập.

Backfill fingerprint các bảng public/private trước/sau, bỏ qua đúng hai cột metadata mới ở courses/revisions. Hash từng hàng được tổng hợp trong database, không trả nội dung/code/hidden tests ra client. Nếu trigger sửa timestamp hoặc thêm/sửa lịch sử ngoài metadata, migration phát lỗi và rollback.

Đã kiểm thử trigger giả lập thay timestamp và trigger ghi sang bảng khác; cả hai bị từ chối, lịch sử được rollback. Fingerprint là cơ chế phát hiện, không phải backup, không phải bằng chứng đã kiểm hết trigger thật hoặc side effect ngoài database. Cần dừng ghi ứng dụng khi triển khai; ghi đồng thời ngoài dự kiến có thể làm guard từ chối an toàn.

### 4. Chèn guard vào thân RPC chưa rõ

Giữ phương án bảo toàn OID/signature/default/ACL/security/search_path/thân nghiệp vụ gốc. Thêm yêu cầu chỉ có một dòng BEGIN độc lập phù hợp cho mỗi RPC cần patch; thân hàm mơ hồ làm migration dừng. Test chèn BEGIN vào comment xác nhận toàn bộ migration rollback.

Đây vẫn là phép biến đổi nguồn có điều kiện, không phải parser PL/pgSQL hoặc bản đối chiếu thân RPC Production. Preflight phải xác minh tên tham số, số BEGIN, owner, ACL, search_path và định nghĩa thực tế trước khi phê duyệt.

## Tương thích migration hai trạng thái câu hỏi

Fixture có dữ liệu rejected/submitted tổng hợp, question history và RPC review cũ trước khi kiểm thử.

Hai lộ trình đều được chạy độc lập trên cluster mới:

1. Two-state → ghi baseline dữ liệu → migration ngôn ngữ.
2. Migration ngôn ngữ → two-state → kiểm tra trạng thái/ngôn ngữ/lịch sử.

Đã xác nhận C# draft được approve và ghi history; Java draft bị trigger từ chối approve, không để lại history một phần; Java metadata không bị two-state sửa.

Khuyến nghị khi triển khai: xác định trạng thái Production trước. Nếu thiếu two-state, phê duyệt và triển khai nó như thay đổi riêng, kiểm chứng các chuyển đổi rejected → draft/submitted → NULL, rồi lấy **baseline mới** trước migration ngôn ngữ. Không gộp những thay đổi dữ liệu có chủ ý của two-state vào cam kết “chỉ thêm metadata”. Không tự replay cả lịch sử migration.

## Các rủi ro còn mở — cần quyết định trước Production

| Mức | Nội dung và bằng chứng | Hướng xử lý đề xuất |
| --- | --- | --- |
| Cao | `MaterialsService.remove`, `backend/src/modules/courses/materials.service.ts:163`: Storage bị xóa trước DB. Probe chạy service đã build với Storage/DB giả lập và `40001` cho thấy thứ tự `storage-file-deleted` → `database-delete-rejected-40001`, HTTP 500, không có khôi phục file | Quyết định thu hẹp phạm vi gate hoặc thiết kế thao tác xóa có tombstone/outbox/compensation đáng tin cậy. Không đổi thứ tự hoặc tự retry mù quáng |
| Trung bình/cao | Practice create/check/complete ở `practice.service.ts:612`, `:636`, `:701` còn biến conflict thành lỗi 500. SQL fixture xác nhận các bảng này có thể nhận `40001` từ gate | Bổ sung phân loại conflict và tính idempotent phù hợp từng endpoint; không retry nguyên chuỗi nếu đã ghi một phần |
| Trung bình/cao | AI practice save/mark-failed ở `practice.service.ts:391` trở đi có thể diễn giải lỗi DB thành lỗi sinh/lưu AI; thao tác nhiều bước không cùng transaction | Tách lỗi provider khỏi conflict; xác định ranh giới transaction/retry trước khi sửa. Không gọi AI lại tự động |
| Trung bình | Discussion Posts/Comments `databaseError` tại dòng 43 chưa phân loại `40001`/`40P01`; các nhánh helpful/notifications/reports cũng cần xử lý riêng | Kiểm tra từng đường ghi, trả conflict đúng ngữ nghĩa; không auto retry thông báo/vote nhiều bước |
| Trung bình/cao | `reorderChapters`/`reorderLessons` ở `courses.service.ts:736`, `:775` vẫn nhiều REST request qua Promise.all; thông báo của bản hiện có đã nói có thể ghi một phần | Đề xuất RPC reorder nguyên tử, khóa/kiểm tra version và quyền; đây là thay đổi hợp đồng/transaction cần duyệt trước |
| Trung bình | Hai raw DML transaction đảo thứ tự khóa hai revision vẫn tái hiện `40P01`; đã rollback cả hai và kiểm tra dữ liệu | Thứ tự khóa nhất quán ở thao tác nhiều hàng; phân loại `40P01` tại các boundary phù hợp. Try-advisory không phải bảo đảm không deadlock toàn hệ thống |
| Trung bình | `HttpExceptionFilter` đang dùng mã mặc định `USER_ALREADY_EXISTS` cho nhiều lỗi HTTP 409; conflict nội dung có thể mang mã lỗi máy đọc không đúng nghĩa | Chuẩn hóa mã conflict theo nghiệp vụ trong thay đổi được duyệt; không đồng nhất conflict nội dung với trùng tài khoản |
| Chưa kiểm chứng | Scope gate toàn cục vẫn rộng: course UPDATE loại trừ writer nhiều module/khóa khác. Fixture thực chứng 40001 ở Practice, AI, Discussion, Materials, Quiz Attempts | Duyệt phương án thu hẹp gate dựa trên toàn bộ quan hệ thật, hoặc hoàn thiện xử lý conflict/idempotency trước triển khai |

Probe Materials chỉ là tái hiện luồng service với dependency giả lập, **không xóa file Storage thật** và không phải kiểm thử tích hợp Storage. Các module khác được phân biệt rõ giữa SQL fixture đã thực chạy và rủi ro suy ra từ nhánh code; chưa được xác nhận bằng JWT Production.

Chưa thực hiện các refactor lớn này để tránh tự thay đổi nghiệp vụ C# hoặc phạm vi đã được duyệt. Chỉ bổ sung thông báo 409 không giải quyết được tính nguyên tử hay khôi phục side effect.

## Kết quả kiểm thử thực chạy

| Bộ kiểm tra | PASS | FAIL cuối | SKIP/giới hạn |
| --- | ---: | ---: | --- |
| Backend Vitest | 724 | 0 | 10 Docker test skip trong lệnh thường |
| C# Runner Docker riêng | 10 | 0 | 0 |
| PostgreSQL Docker, two-state trước | 47 nhóm | 0 | 0 |
| PostgreSQL Docker, two-state sau | 47 nhóm | 0 | 0 |
| Backend build | Đạt | 0 | Không build lại frontend vì không sửa frontend trong đợt này |
| Backend lint | Exit 0 | 0 lỗi | 11 warning cũ |
| SQL preflight/postflight | Được kiểm tra trong hai bộ 47 nhóm | 0 | Chưa chạy trên Production |
| Materials conflict probe | 1 rủi ro đã tái hiện | Chưa sửa | Không coi là PASS chức năng |
| Supabase Local schema restore/JWT/RLS end-to-end | 0 | Không kết luận | Không thực hiện theo quyết định bỏ Local |

Hai bộ SQL là 94 lượt nhóm kiểm tra ở hai thứ tự, không phải 94 chức năng độc lập. 10 test skip trong lệnh backend thường đã được chạy riêng trên Docker. Không lấy số PASS để che các rủi ro chưa xử lý.

Trong quá trình viết test, test đổi chapter cùng ngôn ngữ đã thất bại trước khi sửa guard; đó là bằng chứng tái hiện lỗi. Một lượt khởi động fixture bị ngắt connection; chạy lại cluster mới hoàn tất. Kết quả cuối ở bảng trên là các lượt chạy hoàn chỉnh.

Môi trường SQL là PostgreSQL 17.12 Docker, dữ liệu giả lập; không phải bản sao đầy đủ Supabase Production 17.6. Có bảo toàn orphan quiz attempt, 5 Quick detail đa khóa học, legacy/active submissions, IDs/nội dung/lịch sử fixture và các hợp đồng RPC cũ. Giữ nguyên RLS của fixture; helper mới không mở EXECUTE cho PUBLIC/anon/authenticated.

## SQL kiểm tra Production — chỉ đọc

File `database/checks/phase2-programming-language-preflight.sql` gồm:

1. Version, cột bắt buộc, trạng thái metadata đã tồn tại/dở dang.
2. Chữ ký/tên tham số/return/owner/security/search_path/ACL/hash của RPC; không xuất thân hàm.
3. Constraint câu hỏi, dấu hiệu semantics two-state, trạng thái tổng hợp và migration versions nếu có.
4. Trigger tùy chỉnh public/private/auth, hash định nghĩa và danh sách bảng dự kiến nhận gate.
5. Quyền hiệu lực của SQL roles, quyền cột hidden/solution, EXECUTE PUBLIC và default ACL, RLS/policy hashes.
6. Vi phạm quan hệ thật theo số lượng; tách riêng các observation lịch sử. Quick attempt course NULL được coi là luyện tập toàn cục, không phải lỗi cross-course.
7. Số hàng và fingerprint tổng hợp trước/sau, không trả bản ghi cá nhân. XPath dùng tableforest=false, `/table/row`; truy vấn đếm đơn giản đã thực chứng n=1.

Cách chạy:

- Mở SQL Editor đúng project Production `houautxgrcxyjpvcrtng`. Không chạy file migration lúc này.
- Chạy từng nhóm; nếu SQL Editor chỉ hiển thị kết quả SELECT cuối, chạy từng SELECT riêng trong `BEGIN READ ONLY; ... COMMIT;` để lưu đủ kết quả. Không bỏ chế độ chỉ đọc.
- Nhóm 01 phải đầy đủ cột trước khi chạy nhóm 06. Bất kỳ sai/mất cột, tên RPC/argument hoặc metadata dở dang đều là điểm dừng, không tự sửa dữ liệu.
- Xuất mỗi bảng kết quả thành CSV riêng, tắt giới hạn hàng hoặc chia truy vấn theo schema/role. Đối chiếu số hàng xuất với số hàng trả; đặc biệt bảng quyền có thể hơn 100 hàng. Không coi preview màn hình bị cắt là export đầy đủ.
- Không gửi mật khẩu, token, connection string, nội dung bài nộp, hidden tests hoặc thân hàm chưa được kiểm tra bí mật vào chat.
- Dấu hiệu text/hash/migration version trong nhóm 03 chỉ phục vụ đối chiếu. Chênh lệch đòi hỏi xem định nghĩa thực tế; không kết luận đã/chưa triển khai chỉ từ tên file hoặc một chuỗi trong source.
- Nhóm 07 phải chạy trong cửa sổ dừng ghi để so sánh có ý nghĩa. Đây không phải backup có thể restore.

`phase2-programming-language-postflight.sql` chỉ dành cho **sau khi được phê duyệt và triển khai**; kiểm tra phân bố metadata, Java draft-only, revision-parent và ACL. Sau đó chạy lại preflight 04–07 và so sánh baseline đã đóng băng.

## Backup, triển khai và khôi phục dự kiến

### Trước khi có quyết định triển khai

1. Trên Dashboard, xác minh backup/PITR thực sự có sẵn theo gói/quyền của project; ghi thời điểm và phạm vi phục hồi. Không mặc định project đang có backup. Nếu chưa có bản sao dữ liệu phục hồi được, **không triển khai**. Không cần cung cấp mật khẩu cho Codex để kiểm tra việc này trên Dashboard.
2. Chứng minh có thể phục hồi vào một đích riêng đã được phê duyệt; không thử restore đè Production. Khôi phục sang project khác có thể phát sinh chi phí, cần chủ dự án quyết định riêng.
3. Lưu cấu trúc/định nghĩa chính xác, owner, EXECUTE, default ACL, trigger/policy của đối tượng bị ảnh hưởng vào nơi riêng có bảo vệ. Nếu lấy source qua Dashboard/SQL Editor, kiểm tra hardcoded secret trước khi chia sẻ; không đưa vào Git/PR/chat. Hash/CSV count không thay thế backup này.
4. Nhận kết quả preflight và xử lý các điểm chặn ở bảng rủi ro. Việc bỏ Local không bỏ yêu cầu bảo đảm dữ liệu và khôi phục.

### Khi và chỉ khi đã được phê duyệt

1. Chọn cửa sổ bảo trì, dừng writer của ứng dụng/background job. Chưa thực hiện bước này trên Production.
2. Nếu thiếu two-state và đã được duyệt riêng, chạy/kiểm chứng thay đổi đó trước, rồi lấy baseline mới.
3. Lưu counts/fingerprint/metadata baseline. Chạy **duy nhất** file migration ngôn ngữ; giữ nguyên BEGIN/COMMIT và timeout. Không `db push`, replay toàn bộ migrations, repair hoặc reset.
4. Migration gặp lỗi: để transaction rollback, kiểm tra trạng thái; nếu còn transaction lỗi trên cùng session, dùng `ROLLBACK;`. Không tắt RLS/trigger hoặc bỏ guard để ép chạy qua.
5. Sau COMMIT: chạy postflight và so sánh fingerprint/counts/IDs thông qua bộ kiểm tra đã duyệt. Xác minh ngoại lệ lịch sử giữ nguyên, rồi mới mở lại writer/backend.
6. Backend mới phụ thuộc các cột/RPC mới; không triển khai backend mới trước migration. C# cần smoke test bằng tài khoản thật trong cửa sổ đã duyệt; không gọi AI trả phí nếu chưa được cho phép.

### Sau COMMIT nếu phát hiện lỗi

Giữ chế độ bảo trì, lưu bằng chứng và ưu tiên sửa có kiểm soát tiến về trước. Không tự động drop cột/helper/trigger hoặc đổi Java thành C#.

Khôi phục database phải là kế hoạch riêng được duyệt, sử dụng backup thực và định nghĩa gốc đã lưu. Nếu cần phục hồi backup cũ, phải xử lý các lượt ghi hợp lệ sau thời điểm backup; restore mù quáng có thể làm mất lịch sử mới. Không đưa backend về phiên bản chưa hiểu ngôn ngữ khi đã có Java mà chưa đánh giá các đường AI/validate/run của phiên bản đó.

Không chuẩn bị một “down migration” đoán thân RPC hoặc xóa dữ liệu Java để làm rollback chạy được. Hiện chưa có đủ source/backup Production để cung cấp down script chính xác.

## Lệnh và bằng chứng local

```powershell
npm.cmd run test --workspace backend -- --no-file-parallelism
npm.cmd run build --workspace backend
npm.cmd run lint --workspace backend
node scripts/verify-programming-languages-postgres.mjs --docker
node scripts/verify-programming-languages-postgres.mjs --docker --two-state-after
$env:RUN_CSHARP_DOCKER_TESTS='1'
npm.cmd run test --workspace backend -- --no-file-parallelism src/modules/code-exercises/csharp-runner.integration.spec.ts
Remove-Item Env:RUN_CSHARP_DOCKER_TESTS
git.exe diff --check
```

Log `.gstack/phase2-review-*.log`; JSON `.gstack/phase2-postgres-before-results.json`, `phase2-postgres-after-results.json`; probe Materials ở `.gstack/phase2-materials-conflict-probe.json`. Đây là bằng chứng local, không chứa dữ liệu Production và không cần commit.

Chỉ chạy lại fixture script vào container mới do chính script tạo, được xác minh tên cluster/cổng loopback trước khi ghi; không truyền DSN/`.env` Production. Chưa chạy benchmark tải Production, chưa thử JWT Supabase thật, chưa kiểm tra toàn bộ trigger/default ACL thực tế hoặc một bản phục hồi backup thật.

**Điểm dừng bàn giao:** review migration/code local đã có bằng chứng tốt hơn; Production vẫn NO-GO cho đến khi có kết quả preflight, backup phục hồi được và quyết định xử lý các rủi ro concurrency/Storage. Không tự chuyển sang triển khai.
