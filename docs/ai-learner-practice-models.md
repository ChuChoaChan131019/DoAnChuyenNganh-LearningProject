# Model tạo câu hỏi luyện tập AI cho Learner

Luồng Learner gọi `generatePracticeQuestions`, độc lập với AI Tutor và AI biên soạn của Content Manager. Không cần migration mới cho thay đổi adapter này.

Cấu hình riêng trong `backend/.env`:

```dotenv
AI_PRACTICE_MODEL=gemini-3.5-flash-lite
AI_PRACTICE_GEMINI_FALLBACK_MODELS=gemini-3.5-flash
AI_PRACTICE_OPENAI_MODEL=gpt-4o-mini
```

Khởi động lại backend khi thay `.env`. Nếu không đặt model Learner, backend dùng `AI_QUESTION_MODEL`, rồi mới đến mặc định `gemini-flash-latest`. Danh sách Gemini được chuẩn hóa, bỏ trùng, giới hạn hai model. Mỗi lần gọi tối đa 30 giây, tổng các lần gọi tối đa 60 giây; OpenAI là dự phòng cuối khi còn thời gian.

Gemini nhận JSON schema ràng buộc số câu và độ khó (khi không chọn mixed). Adapter đọc đủ các text part không phải thought, không nhận kết quả có finishReason khác STOP. Sau đó vẫn kiểm tra số lượng, schema, độ khó và quy tắc đáp án; không trả câu hỏi giả khi provider lỗi. Log phân biệt timeout, JSON/schema sai và output chưa hoàn tất; không log nội dung trả về hoặc khóa API.

Kiểm chứng ngày 11/12/2026: 114 test trong 13 file AI/Practice và build backend qua. Tạo thật qua service với một bài học published có sẵn trên Supabase: Gemini `gemini-3.5-flash-lite` trả 3 câu easy hợp lệ trong 4.137 ms. Chỉ đọc nguồn và gọi provider; không lưu bộ luyện tập, không ghi DB, chưa phải nghiệm thu HTTP có đăng nhập hoặc toàn luồng giao diện. Kết quả này không bảo đảm provider luôn khả dụng.

Chạy lại kiểm chứng live sau khi build backend (gọi provider thật, có thể tiêu tốn hạn mức):

```powershell
node --env-file=backend/.env scripts/verify-ai-learner-practice.mjs
```

Trong giao diện, mở lại bộ AI thất bại và bấm Thử lại hoặc tạo bộ mới sau khi backend khởi động lại. Trạng thái failed cũ không tự chuyển sang ready chỉ vì đổi cấu hình.
