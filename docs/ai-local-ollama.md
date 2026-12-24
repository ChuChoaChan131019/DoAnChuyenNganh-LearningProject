# Chạy các chức năng AI bằng Ollama local

Không cần tài khoản Ollama hoặc API key. Model chạy trên máy backend; frontend dùng nguyên API hiện tại. Không gửi dữ liệu đến cloud trong chế độ local mặc định. Cài Ollama chính thức: https://ollama.com/download/windows.

## Bắt đầu trên Windows

1. Cài và mở Ollama.
2. Chạy `ollama pull qwen2.5:3b` một lần (khoảng 1,9 GB model; cần thêm dung lượng cài Ollama).
3. Tại thư mục gốc dự án chạy `npm run dev:local` thay cho `npm run dev`.
4. Mở http://localhost:3000. Backend vẫn ở cổng 3001. Nếu có phiên web cũ, dừng phiên cũ trước để tránh trùng cổng và nhầm cấu hình.

`dev:local` kiểm tra model đã tải và nạp model vào bộ nhớ trước khi mở web (lần đầu có thể 1–2 phút), truyền biến môi trường vào tiến trình con, giữ nguyên các file .env và key hiện có. `npm run dev` vẫn dùng cấu hình hiện có. Không cần migration, seed hoặc thay đổi Supabase.

## Phạm vi

- Chat Tutor riêng và bong bóng RAG Tutor giữ ngữ cảnh/quyền đọc hiện tại.
- Tạo bài học, câu hỏi Content Manager, luyện tập AI Learner dùng local model.
- Câu hỏi tiếp tục kiểm tra JSON, số lượng, loại, độ khó, đáp án và nguồn bài học. Bài học được tạo thành bản nháp theo nghiệp vụ hiện tại; AI không tự xuất bản.
- Code Runner/chấm test không thay đổi. RAG vẫn chọn tài liệu bằng cơ chế hiện có; đây không phải huấn luyện hay fine-tuning model.
- Model nhỏ có thể trả kết quả sai hoặc chưa đạt chất lượng. Nên bắt đầu với 3 câu hỏi/lượt, 300 từ/bài học và kiểm tra trước khi xuất bản.

## Cấu hình backend (biến môi trường tiến trình)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| OLLAMA_ENABLED | false | Bật local provider |
| OLLAMA_BASE_URL | http://127.0.0.1:11434 | Địa chỉ gốc, không thêm /v1 hoặc /api |
| OLLAMA_MODEL | qwen2.5:3b | Model tải trên máy, không dùng tag cloud |
| AI_CLOUD_FALLBACK | false khi bật local | Chỉ gọi cloud nếu chủ động đặt true |
| OLLAMA_TIMEOUT_MS | 180000 | Thời gian tối đa cho một lượt sinh, tối đa 300000 |
| OLLAMA_MAX_QUEUE | 3 | Số yêu cầu chờ; một lượt sinh hoạt động trong mỗi backend process |
| OLLAMA_QUEUE_TIMEOUT_MS | 20000 | Thời gian chờ vào lượt |
| OLLAMA_NUM_CTX | 8192 | Context window; tăng sẽ dùng thêm RAM/VRAM |
| OLLAMA_MAX_INPUT_CHARS | 30000 | Từ chối ngữ cảnh quá dài, không âm thầm cắt nguồn |
| OLLAMA_ALLOW_REMOTE | false | Chỉ bật khi cố ý dùng máy AI riêng có kiểm soát truy cập |

Giới hạn hàng đợi dùng chung các luồng trong một ConfigService/backend process; nhiều backend replica cần hàng đợi dùng chung ở tầng triển khai. Không mở cổng Ollama công khai. Đưa web lên hosting cần backend truy cập được máy AI; localhost trên hosting không phải laptop của bạn.

## Vận hành và kiểm chứng

- `ollama list`: model đã tải. `ollama ps`: model đang chạy và mức sử dụng CPU/GPU.
- Lần đầu có thể chậm vì nạp model; giữ model trong bộ nhớ 10 phút sau lượt gọi.
- GPU laptop dùng chung với trình duyệt/Docker. Đóng ứng dụng nặng nếu model hết VRAM; nếu cần thử `qwen3:1.7b` và đặt OLLAMA_MODEL, đổi lấy chất lượng thấp hơn.
- AI_LOCAL_MODEL_MISSING: tải đúng model. AI_LOCAL_UNAVAILABLE: mở Ollama. AI_LOCAL_BUSY: đợi và thử lại; không tự gửi lặp. AI_LOCAL_INVALID_OUTPUT: giảm số câu hỏi và kiểm tra nguồn. AI_LOCAL_CONTEXT_LIMIT: thu hẹp phạm vi bài học.
- Dừng `dev:local` và chạy lại `npm run dev` để quay về cấu hình cloud trước đây; không cần hoàn tác database.

Tài liệu giao thức: https://docs.ollama.com/api/chat ; https://docs.ollama.com/capabilities/structured-outputs.

Model mặc định được chọn sau khi kiểm chứng trên RTX 3050 6GB/RAM 12GB. Lần thử Qwen3 4B đã đạt đầu ra JSON nhưng các lượt Tutor bị dài quá giới hạn; giữ kiểm tra chống trả kết quả bị cắt và dùng Qwen2.5 3B cho cấu hình mặc định. Không coi việc sinh JSON đúng là bằng chứng mọi nội dung đều chính xác.

## Tạo 5–10 câu hỏi Content Manager

Backend chia nhóm tối đa 3 câu (5 = 3 + 2, 10 = 3 + 3 + 3 + 1), sinh tuần tự. Mỗi nhóm kiểm tra số lượng, loại, độ khó, phương án, đáp án và nguồn bài học trước khi nhận. Câu trùng chính xác sau chuẩn hóa được loại trong/cross nhóm; giữ câu hợp lệ duy nhất và chỉ sinh bù phần thiếu, câu gần trùng vẫn có cảnh báo heuristic để biên soạn viên duyệt.

Nhóm đầu ra lỗi được sinh lại tối đa một lần, kèm hướng dẫn sửa lỗi. Không tự thử lại lỗi mạng, quá tải, thiếu model hoặc timeout. Không lưu hay trả kết quả dở dang: chỉ trả khi đủ số câu hợp lệ. Nếu chủ động bật cloud fallback, kết quả local dở dang bị bỏ trước khi gọi luồng cloud cũ.

`OLLAMA_AUTHORING_TIMEOUT_MS` giới hạn tổng thời gian sinh các nhóm, mặc định 180000 ms, tối đa 300000 ms; áp dụng cả lúc chờ hàng đợi. Các log `Authoring provider=ollama` chỉ chứa batch, attempt, số câu và mã nguyên nhân; không ghi nội dung bài học, câu hỏi hay đáp án. Thời gian tạo nhiều câu có thể tăng; nguồn bài quá ngắn vẫn có thể không đủ kiến thức để tạo nhiều câu khác nhau có chất lượng.

Local Content Manager dùng JSON Schema liệt kê các tổ hợp đáp án hợp lệ ngay khi sinh: single_choice đúng 1/4, multiple_choice đúng 2/4, true_false đúng 1/2 với nhãn Đúng/Sai, fill_in_blank đúng 1/1. Model tự chọn vị trí và nội dung đáp án; backend không tự đảo cờ để chữa đáp án sai. Kiểm tra nghiệp vụ sau sinh vẫn giữ nguyên. Khi thử lại, model nhận thêm quy tắc lỗi cụ thể (không ghi nội dung đáp án vào log). Ràng buộc cấu trúc không bảo đảm kiến thức do model sinh luôn chính xác; người biên soạn vẫn cần duyệt.
