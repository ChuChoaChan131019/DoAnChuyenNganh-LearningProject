# 25 câu hỏi phản biện khó và gợi ý trả lời

Tài liệu luyện nói cho nhóm. Các câu dưới đây bám theo mã nguồn hiện có. Khi báo cáo, chỉ nói **đã kiểm thử trực tiếp** nếu nhóm thật sự chạy và lưu được bằng chứng; bài test tự động không thay thế hoàn toàn việc demo trên môi trường triển khai.

## I. Thiết kế hệ thống

### 1. Hệ thống giải quyết vấn đề gì mà nền tảng học lập trình khác chưa giải quyết tốt? Có bằng chứng nhu cầu không?

**Trả lời:** Nhóm tập trung gom nội dung học, câu hỏi ôn tập, thực hành chạy và chấm mã, cùng hỗ trợ AI vào một luồng tự học. Người học có thể học lý thuyết rồi thực hành ngay trên cùng hệ thống; người quản lý có quy trình kiểm tra và công bố nội dung. Đây là phạm vi và mục tiêu của đồ án, không phải tuyên bố rằng chưa có nền tảng nào làm được. Nếu chưa khảo sát người dùng có số liệu, nhóm nên nói rõ nhu cầu được xác định từ bài toán và quan sát ban đầu, chưa có nghiên cứu định lượng để chứng minh hiệu quả học tập.

### 2. Vì sao chia thành học sinh, người quản lý nội dung và quản trị viên? Một người có nhiều vai trò thì sao?

**Trả lời:** Ba vai trò tách quyền học và nộp bài, quyền biên soạn và công bố nội dung, quyền quản trị tài khoản/hệ thống. Backend đọc vai trò từ `profiles` sau khi xác thực token và kiểm tra quyền ở API. Hiện mã nguồn dùng **một giá trị `role` trên mỗi profile**; nhóm chưa thiết kế mô hình một tài khoản có nhiều vai trò đồng thời. Nếu cần, hướng phát triển là bảng gán nhiều vai trò và kiểm tra tập quyền tương ứng. [Mã kiểm tra vai trò](../backend/src/common/guards/roles.guard.ts), [mã đọc profile](../backend/src/common/guards/jwt-auth.guard.ts).

### 3. Bài học đi từ tạo đến khi học sinh nhìn thấy qua trạng thái nào? Ai chuyển trạng thái?

**Trả lời:** Bài học được tạo ở `draft`, kiểm tra nội dung, duyệt thành `approved`, rồi xuất bản thành `published`. Bài đã xuất bản có thể gỡ về trạng thái được duyệt để chỉnh sửa. API duyệt và xuất bản chỉ dành cho người quản lý nội dung hoặc quản trị viên; backend và hàm cơ sở dữ liệu đều kiểm tra trạng thái, phiên bản và người thao tác. Theo quyết định hiện tại, người quản lý nội dung **có thể tự duyệt bài mình tạo**, không bắt buộc người thứ hai. Học sinh chỉ thấy nội dung đã xuất bản. [Quy trình hiện hành](quy-trinh-kiem-tra-noi-dung-ai.md), [API khóa học](../backend/src/modules/courses/courses.controller.ts).

### 4. Sửa bài học đã công bố thì học sinh thấy bản nào? Quiz và bài thực hành có bị ảnh hưởng không?

**Trả lời:** Không sửa trực tiếp bài đang `published`. Phải gỡ xuất bản, sửa và kiểm tra/duyệt/xuất bản lại; bài chưa xuất bản không xuất hiện ở luồng học sinh. Lịch sử phiên bản bài học được lưu để tra cứu hoặc khôi phục. Với quiz, lượt làm đã bắt đầu có snapshot câu hỏi và đáp án tại thời điểm bắt đầu nên việc sửa câu hỏi sau đó không đổi nội dung của lượt đó. Bài thực hành dùng `published_revision_id`; khi đề có bản mới, lần chấm từ trang đang mở bản cũ bị báo tải lại. Tuy nhiên hệ thống **chưa có cơ chế đồng bộ phiên bản bài học với mọi quiz và bài thực hành liên quan**; người biên soạn phải rà soát chúng khi sửa kiến thức. [Luồng duyệt](quy-trinh-kiem-tra-noi-dung-ai.md), [snapshot quiz](../database/migrations/20261126120000_quiz_attempt_start_snapshot.sql), [chấm theo revision](../backend/src/modules/code-exercises/code-exercise-grading.service.ts).

### 5. Vì sao nhiều bảng? Chọn ba bảng không thể bỏ.

**Trả lời:** Không nên bảo vệ số lượng bảng bằng câu “càng nhiều càng tốt”. Ba ví dụ có vai trò khác nhau là `lessons` lưu nội dung học; `quiz_attempts` lưu **một lượt làm** của một học sinh; `quiz_attempt_answers` lưu từng câu trả lời trong lượt đó. Nếu gộp nội dung bài học với dữ liệu làm bài sẽ trộn dữ liệu dùng chung và dữ liệu của từng người. Nếu gộp lượt làm với từng câu trả lời, một lượt có nhiều câu sẽ phải lặp dữ liệu hoặc nhét vào một cột khó ràng buộc/truy vấn. Những bảng phụ khác cần giải thích theo nghiệp vụ, quan hệ và lịch sử, không trình bày đồng loạt trên một slide.

## II. Cơ sở dữ liệu và bảo mật

### 6. Vì sao dùng Supabase/PostgreSQL? Supabase làm gì, nhóm tự làm gì?

**Trả lời:** PostgreSQL phù hợp dữ liệu có nhiều quan hệ và yêu cầu ràng buộc, giao dịch. Supabase cung cấp PostgreSQL, Auth, Storage và API truy cập dữ liệu. Nhóm thiết kế bảng, migration, hàm/RPC và chính sách quyền; viết backend NestJS để xử lý nghiệp vụ, kiểm tra quyền, chấm bài và gọi AI; viết frontend Next.js. Không nên nói Supabase tự động làm thay toàn bộ backend. [Tổng quan repo](../README.md), [dịch vụ kết nối Supabase](../backend/src/config/supabase.service.ts).

### 7. Ngăn học sinh sửa điểm, xem bài chưa công bố hoặc đọc chat người khác thế nào? Ẩn nút có đủ không?

**Trả lời:** Ẩn nút chỉ là giao diện. Backend xác thực token và kiểm tra vai trò; API học sinh truy vấn bài/chương/khóa học có trạng thái `published`. Điểm quiz được backend/cơ sở dữ liệu tính và lưu khi nộp, không nhận điểm tự khai từ trình duyệt. API lịch sử AI lọc theo `user_id`; API mở một hội thoại cũng kiểm tra nó thuộc người gọi. Những bảng truy cập trực tiếp cần tiếp tục được bảo vệ bằng quyền SQL/RLS. Vì backend dùng khóa có quyền cao, kiểm tra quyền ở backend đặc biệt quan trọng; không được đưa khóa đó lên frontend. [Auth guard](../backend/src/common/guards/jwt-auth.guard.ts), [AI Tutor](../backend/src/modules/ai/ai.service.ts), [quiz](../backend/src/modules/quizzes/quizzes.service.ts).

### 8. Mất kết nối lúc lưu quiz hoặc bài nộp code thì sao?

**Trả lời:** Lưu kết quả quiz dùng RPC `submit_quiz_attempt` ở cơ sở dữ liệu; cùng một lượt đã nộp thì trả kết quả cũ, giúp tránh chấm/lưu hai lần do gửi lại. Bài nộp code được chấm trước, sau đó gọi RPC `submit_code_exercise` để lưu lần nộp và tiến độ trong một giao dịch database. Nếu kết nối đứt **trước khi RPC ghi thành công**, người dùng có thể gửi lại; nếu đứt **sau khi DB đã ghi nhưng trước khi nhận phản hồi**, giao diện cần tải lại trạng thái để biết kết quả thực. Nhóm không nên khẳng định mọi tình huống mất mạng đều được tự động khôi phục trên giao diện. [Quiz submit](../backend/src/modules/quizzes/quizzes.service.ts), [code submit](../backend/src/modules/code-exercises/learner-code-exercises.service.ts).

### 9. Xóa khóa học đã có người học thì dữ liệu liên quan ra sao?

**Trả lời:** API hiện tại **chặn xóa khóa học khi còn nội dung liên quan**, thay vì xóa dây chuyền các chương, bài học và dữ liệu người học. Bài học cũng chỉ được xóa khi ở bản nháp và không có dữ liệu liên quan thuộc các nhóm backend kiểm tra. Vì vậy hướng xử lý với khóa học đang sử dụng là gỡ xuất bản/ngừng hiển thị theo nghiệp vụ, không xóa cứng. Không nên nói hệ thống tự bảo toàn mọi loại dữ liệu sau xóa nếu chưa kiểm tra đầy đủ khóa ngoại và chính sách xóa. [Xóa khóa học](../backend/src/modules/courses/courses.service.ts).

### 10. Vì sao lưu lịch sử AI? Dữ liệu có nhạy cảm không, ai đọc được?

**Trả lời:** Lịch sử giúp học sinh xem lại câu hỏi và câu trả lời. Mỗi hội thoại gắn `user_id`; API chỉ trả hội thoại của người đăng nhập. Nội dung tin nhắn AI Tutor được mã hóa trước khi lưu và giải mã khi trả cho chủ hội thoại. Dù vậy người học vẫn có thể nhập thông tin cá nhân vào câu hỏi, nên cần tránh khuyến khích nhập dữ liệu nhạy cảm và sau này bổ sung chính sách lưu giữ/xóa dữ liệu. [Mã AI Tutor](../backend/src/modules/ai/ai.service.ts).

## III. AI và nội dung học

### 11. AI tạo bài học/câu hỏi sai thì ai chịu trách nhiệm? Có chặn trước khi học sinh thấy không?

**Trả lời:** AI chỉ hỗ trợ tạo bản nháp hoặc đề xuất; người quản lý nội dung chịu trách nhiệm đọc, sửa và công bố. Bài học phải qua kiểm tra tự động theo phiên bản rồi mới được duyệt; câu hỏi có luồng xem xét và công bố riêng. Kiểm tra tự động bắt lỗi cấu trúc, độ dài, dữ liệu nguy hiểm hoặc gợi ý trùng lặp, **không chứng minh kiến thức luôn đúng**. Vì thế người duyệt vẫn cần kiểm tra nội dung và đáp án bằng chuyên môn. [Quy trình nội dung AI](quy-trinh-kiem-tra-noi-dung-ai.md), [dịch vụ câu hỏi](../backend/src/modules/questions/questions.service.ts).

### 12. AI Tutor dựa trên bài học hay kiến thức chung? Chứng minh thế nào?

**Trả lời:** Cần phân biệt **hai luồng**. Trang AI Tutor lấy nội dung các bài đã xuất bản làm ngữ cảnh và gửi cùng câu hỏi lên mô hình; prompt yêu cầu chỉ trả lời câu liên quan, nhưng mô hình vẫn có thể dùng kiến thức nền nên không thể tuyên bố bảo đảm 100% chỉ nói từ tài liệu. Trợ lý mở ngay trong bài học/quiz/thực hành tìm các đoạn tài liệu liên quan, gửi tối đa một số đoạn vào prompt và trả danh sách bài học nguồn; nếu không tìm thấy đoạn phù hợp thì báo không đủ tài liệu. Khi trình bày, demo một câu có trong bài và một câu ngoài phạm vi. [AI Tutor trang riêng](../backend/src/modules/ai/ai.service.ts), [trợ lý theo ngữ cảnh](../backend/src/modules/ai/context-tutor.service.ts).

### 13. API key hết hạn mức, mất kết nối hoặc trả rỗng thì sao? Đã test chưa?

**Trả lời:** Nhà cung cấp AI có thể lỗi độc lập với hệ thống. AI Tutor trang riêng thử các model Gemini rồi thử OpenAI nếu có cấu hình; nếu tất cả thất bại thì API báo tạm không khả dụng. Trợ lý theo ngữ cảnh có xử lý lỗi quota, xác thực, timeout, mạng và phản hồi rỗng, đồng thời có cơ chế thử nhà cung cấp dự phòng. Nhóm có bài test cho một số nhánh lỗi; khi báo cáo chỉ nói đã **mô phỏng lỗi bằng test** nếu chưa trực tiếp thử key hết quota ngoài thực tế. Cũng cần thừa nhận các trang AI hiện chưa dùng một cơ chế dự phòng thống nhất. [AI Tutor](../backend/src/modules/ai/ai.service.ts), [provider có dự phòng](../backend/src/modules/ai/tutor-ai-provider.ts).

### 14. Đã phải duyệt thì dùng AI để làm gì?

**Trả lời:** AI giảm thời gian dựng bản nháp bài học, ví dụ, câu hỏi và gợi ý ban đầu. Người quản lý vẫn quyết định tính đúng đắn, độ phù hợp với chương trình và việc công bố. Lợi ích cần đánh giá bằng thời gian biên soạn thực tế; nếu nhóm chưa đo thì chỉ nên nói đây là **mục tiêu thiết kế**, chưa kết luận định lượng rằng AI tiết kiệm bao nhiêu phần trăm.

### 15. Phân biệt câu AI và câu người soạn? Trùng hoặc sai đáp án thì sao?

**Trả lời:** Dữ liệu câu hỏi có thông tin nguồn/tình trạng tạo bởi AI; câu AI sinh ra cần được xem và chỉnh trước khi đưa vào ngân hàng dùng chung. Backend có kiểm tra cấu trúc câu, cảnh báo nội dung trùng/gần trùng theo cách so sánh heuristic. Cảnh báo này không thay người duyệt, vì câu khác cách diễn đạt vẫn có thể trùng ý và đáp án vẫn có thể sai kiến thức. Nhóm nên mở một câu AI nháp trong demo và chỉ ra chỗ sửa/duyệt. [AI tạo câu hỏi](../backend/src/modules/ai/ai.service.ts), [quản lý câu hỏi](../backend/src/modules/questions/questions.service.ts).

## IV. Phòng thực hành lập trình

### 16. Mã học sinh chạy ở đâu? Vì sao không chạy trên trình duyệt hoặc tiến trình backend?

**Trả lời:** Backend nhận mã và gọi Docker tạo container riêng cho từng lượt chạy. Trình duyệt không có môi trường biên dịch/chạy phù hợp cho đủ C#, Java, JavaScript và Python. Cho mã người dùng chạy trực tiếp trong tiến trình backend sẽ đặt máy chủ và các request khác vào cùng vùng rủi ro. Container giúp giới hạn quyền và tài nguyên; đây là một lớp cách ly, không nên gọi là an toàn tuyệt đối. [Bộ chạy chung](../backend/src/modules/code-exercises/docker-code-runner.ts).

### 17. Vòng lặp vô hạn, hết RAM, đọc file máy chủ: chặn thế nào? Chỉ đúng thông số.

**Trả lời:** Mỗi lượt chạy có giới hạn tổng **30 giây**, **1 CPU**, tối đa **64 tiến trình**, không có mạng (`--network=none`), hệ file container chỉ đọc, bỏ toàn bộ Linux capabilities và chạy với user không đặc quyền. Chỉ thư mục chứa mã nguồn được mount vào container ở chế độ đọc; thư mục làm việc tạm nằm trong tmpfs. Đầu ra tối đa **32 KiB**. RAM là **256 MiB cho Python/JavaScript** và **512 MiB cho Java/C#**. Mã nguồn tối đa 64 KiB, đầu vào 16 KiB. Các giới hạn này làm giảm rủi ro; để vận hành công khai còn cần cập nhật image, cô lập Docker daemon và theo dõi tài nguyên máy chủ. [Bộ chạy chung](../backend/src/modules/code-exercises/docker-code-runner.ts), [cấu hình từng ngôn ngữ](../backend/src/modules/code-exercises/code-runner.service.ts).

### 18. “Chạy thử” khác “nộp bài” ra sao? Có thấy test ẩn không?

**Trả lời:** Chạy thử cho phép học sinh kiểm tra mã/đầu ra hoặc chấm theo các test công khai, tùy thao tác trên giao diện. Khi **nộp bài**, backend chấm toàn bộ test, kể cả test ẩn, rồi lưu lần nộp và tiến độ. Với test ẩn, API chỉ trả trạng thái đạt/sai; không trả input, expected output, actual output hay stderr. Cần nói rõ chức năng “chạy mã với input tự nhập” khác với “chấm test công khai” nếu giáo viên hỏi chi tiết. [Dịch vụ chấm](../backend/src/modules/code-exercises/code-exercise-grading.service.ts).

### 19. Bốn ngôn ngữ chạy khác nhau; thiết kế bộ chấm chung thế nào?

**Trả lời:** Mỗi ngôn ngữ có cấu hình image, file nguồn và script chạy riêng. Bộ chạy Docker chung chịu trách nhiệm tạo container, giới hạn tài nguyên, truyền input và thu output. Script của từng ngôn ngữ quy đổi kết quả về các trạng thái chung như thành công, lỗi biên dịch/cú pháp, lỗi khi chạy, quá thời gian và vượt tài nguyên. Bộ chấm lấy ngôn ngữ từ **bài tập trên server**, không tin giá trị do trình duyệt tự gửi, sau đó so sánh đầu ra với test. [Bộ chạy chung](../backend/src/modules/code-exercises/docker-code-runner.ts), [bộ điều phối](../backend/src/modules/code-exercises/code-runner.service.ts), [dịch vụ chấm](../backend/src/modules/code-exercises/code-exercise-grading.service.ts).

### 20. Không có Docker thì chức năng nào còn dùng được? Triển khai cần gì?

**Trả lời:** Các phần đọc bài, quiz, AI và cộng đồng không phụ thuộc Docker; riêng chạy/chấm mã thực hành sẽ báo dịch vụ không khả dụng. Học sinh vẫn có thể xem đề nếu dữ liệu đã công bố, nhưng không thể xác nhận bài làm bằng bộ chạy. Khi triển khai phải có Docker daemon/CLI khả dụng trên máy chạy backend, image cho bốn ngôn ngữ được chuẩn bị trước, đủ CPU/RAM và quyền vận hành phù hợp. Không nên hứa tính năng chạy mã hoạt động trên mọi dịch vụ hosting chỉ vì frontend đã deploy. [Docker runner](../backend/src/modules/code-exercises/docker-code-runner.ts).

### 21. In sẵn đáp án để qua test được không? Cách chấm có giới hạn gì?

**Trả lời:** Có thể, nếu bài chỉ có ít input cố định hoặc test yếu. Hệ thống so sánh output thực tế với output mong đợi trên nhiều test; test ẩn giảm khả năng học sinh đoán hoặc in sẵn kết quả. Khi công bố bài, người biên soạn cần thêm các trường hợp biên và kiểm tra cả test công khai lẫn test ẩn. Đây là chấm theo hành vi đầu ra, **không chứng minh thuật toán đúng cho mọi đầu vào**, cũng không đánh giá độ tối ưu trừ khi đề và bộ test được thiết kế để phát hiện. [Dịch vụ chấm](../backend/src/modules/code-exercises/code-exercise-grading.service.ts), [kiểm tra trước công bố](../backend/src/modules/code-exercises/code-exercise-publish.service.ts).

## V. Kiểm thử và mức độ hoàn thiện

### 22. Mở một bài test, giải thích đầu vào, mong đợi, kết quả thực. Test chứng minh gì và không chứng minh gì?

**Trả lời mẫu:** Mở test `không tạo điểm giả nếu Docker lỗi` trong `code-exercise-grading.service.spec.ts`. Test giả lập bộ chạy ném lỗi `ServiceUnavailableException`, sau đó gọi chấm bài và mong đợi API trả lỗi cùng loại. Khi chạy Vitest và test đạt, nó chứng minh logic chấm **không biến lỗi Docker thành kết quả đạt**. Nó không chứng minh Docker thật chạy được, giới hạn container có hiệu lực hay toàn bộ luồng giao diện hoạt động. Để chứng minh các việc đó, nhóm cần chạy thêm integration test và demo trên môi trường có Docker. [Bài test mẫu](../backend/src/modules/code-exercises/code-exercise-grading.service.spec.ts), [integration test Python](../backend/src/modules/code-exercises/python-runner.integration.spec.ts).

### 23. Đã kiểm thử luồng hoàn chỉnh từ tạo bài đến xem tiến độ chưa?

**Trả lời:** Repo có test đơn vị, test dịch vụ và test database cho nhiều phần, nhưng từ sự tồn tại của các test đó **không thể khẳng định đã có một bài kiểm thử tự động xuyên suốt toàn hệ thống**. Nếu nhóm đã chạy thủ công toàn bộ luồng thì mô tả đúng các bước, tài khoản dùng, dữ liệu thử và kết quả quan sát; nếu chưa, nói đã kiểm thử từng phân hệ và demo các bước chính, còn kiểm thử đầu cuối nhiều vai trò là việc cần hoàn thiện. Đừng nói “đã kiểm thử 100%” khi không có biên bản.

### 24. Phần nào hoàn thiện nhất, phần nào còn hạn chế? Có hai tuần sẽ ưu tiên gì?

**Trả lời gợi ý:** Nhóm có thể chọn luồng bài thực hành làm điểm mạnh vì đã có bộ chạy nhiều ngôn ngữ, chấm theo test, bản đề đã công bố và các giới hạn Docker. Hạn chế đáng nói là triển khai Docker cần hạ tầng phù hợp, chất lượng chấm phụ thuộc bộ test, và AI có thể trả lời sai hoặc bị giới hạn API. Nếu có hai tuần, ưu tiên kiểm thử đầu cuối và kiểm tra tải/bảo mật cho bộ chạy, sau đó bổ sung công cụ đánh giá chất lượng nội dung AI. Nhóm hãy điều chỉnh thứ tự theo **kết quả chạy thử thực tế**, không đọc máy móc câu này.

### 25. Mỗi thành viên nêu một quyết định kỹ thuật, một lỗi khó và cách kiểm chứng bản sửa.

**Trả lời theo phần được giao, mỗi người dùng ví dụ mình thật sự xử lý:**

| Thành viên              | Quyết định có thể trình bày                                                                                                                  | Lỗi/giới hạn để chuẩn bị minh chứng                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trần Thị Phương Trang | Nội dung AI phải thành bản nháp, qua kiểm tra/duyệt rồi mới công bố; Python chạy qua cấu hình runner riêng trên khung Docker chung. | Chuẩn bị một lần bài học bị chặn duyệt vì chưa đạt kiểm tra, hoặc một lỗi thực thi Python; mở test/log/commit mình xử lý.     |
| Đỗ Đặng Diệu Linh    | Quiz lưu lượt làm và đáp án riêng, chấm trên backend; JavaScript dùng runner riêng nhưng trả trạng thái chấm chung.               | Chuẩn bị trường hợp quiz nộp lại hoặc code JS lỗi runtime/hết thời gian, cùng cách xác nhận kết quả.                               |
| Lê Anh Khoa              | Bài thực hành có test công khai/ẩn và bản đề đã công bố; C#/Java chạy trong Docker; AI Tutor giới hạn ngữ cảnh bài học.        | Chuẩn bị trường hợp Docker lỗi, test ẩn thất bại hoặc đề bị đổi revision khi học sinh đang làm, cùng test hoặc demo xác nhận. |

**Lưu ý:** Bảng cuối chỉ là khung tập nói dựa trên phân công nhóm đã mô tả. Mỗi người phải thay bằng **quyết định, lỗi và bằng chứng do chính mình làm**, vì giáo viên có thể hỏi tiếp tên file, API, test hoặc commit.
