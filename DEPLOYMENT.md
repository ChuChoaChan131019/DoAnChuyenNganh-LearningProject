# Triển khai bản dùng thử miễn phí

Bản dùng thử chạy giao diện trên Vercel và backend trên Render. Backend dùng
Supabase đã cấu hình cho dự án. Render Free có thể ngủ khi không có truy cập;
lần mở đầu sau thời gian ngủ có thể mất khoảng một phút.

## Render

1. Tạo Web Service từ repository này bằng Blueprint `render.yaml`.
2. Nhập `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` và `SUPABASE_SECRET_KEY`
   mới tại Render.
3. Sau khi deploy, ghi lại URL backend dạng `https://...onrender.com`.

Không đưa giá trị secret vào Git hoặc gửi qua chat. Các key từng bị lộ cần được
thu hồi và thay mới trước khi dùng bản public.

## Vercel

1. Import cùng repository, đặt Root Directory là `frontend`.
2. Giữ Framework Preset là Next.js và bật quyền đọc file ngoài Root Directory
   để npm dùng workspace và lockfile ở thư mục gốc.
3. Thêm biến môi trường `BACKEND_URL` bằng URL Render ở trên, không thêm dấu `/`
   cuối. Deploy lại sau khi lưu biến.

## Giới hạn bản dùng thử

`ENABLE_DOCKER_CODE_RUNNER=false` tắt chạy bài code vì dịch vụ backend miễn phí
chưa được cấu hình Docker runner. AI chưa được bật trên host; không thêm API key
AI để tránh phát sinh phí. Dữ liệu vẫn được lưu ở Supabase.
