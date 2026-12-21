# Khóa học JavaScript cơ bản

Bộ dữ liệu tạo khóa học `lap-trinh-javascript-co-ban` gồm 4 chương, 12 bài học,
24 câu hỏi trắc nghiệm, 4 bài kiểm tra chương và 8 bài thực hành với 33 ca kiểm thử.
Các ví dụ và lời giải chạy bằng Node.js. Mỗi bài thực hành có ít nhất một ca kiểm thử
công khai; mã giải và các ca kiểm thử còn lại được lưu ở phần chỉ backend truy cập.

Kiểm tra nội dung mà không cần kết nối database:

```powershell
node database/seeds/validate-javascript-fundamentals.mjs
node database/seeds/validate-javascript-migration.mjs
```

Import lên Supabase từ thư mục gốc dự án:

```powershell
.\scripts\import-javascript-course-supabase.ps1
```

Script hỏi mật khẩu database bằng `SecureString`, áp dụng migration cho phép khóa
học JavaScript, import trong một transaction rồi đọc lại để xác minh số lượng và
nội dung. Migration có thể chạy lại an toàn. Nếu khóa học hoặc ID seed đã có, script
dừng để tránh tạo bản sao hay ghi đè. Không ghi mật khẩu vào file hoặc log.

Bài thực hành JavaScript thử nghiệm trước đây (ID
`352b506b-4733-4bab-ad33-5e69dc0e50f0`) gắn vào khóa C# đã được lưu trữ
(`archived_at`). Vì bài này có tiến độ và lần nộp của học viên, không xóa vật lý
các bản ghi lịch sử. Nó không còn xuất hiện trong danh sách bài thực hành.
