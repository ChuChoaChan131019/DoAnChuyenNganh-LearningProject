# C03 — Biên dịch/chạy C# cách ly

`POST /api/v1/learner/code-exercises/:exerciseId/run` dành cho Learner đã đăng nhập. Backend kiểm tra bài thực hành có thể truy cập trước khi tạo container. Body gồm `code` và `stdin` tùy chọn; dữ liệu đầu vào được truyền nguyên văn, không ghép thành lệnh shell. Không đọc bộ kiểm tra ẩn hoặc đánh dấu hoàn thành bài.

## Môi trường và giới hạn

- Docker engine Linux và image `mcr.microsoft.com/dotnet/sdk:10.0` đã tải sẵn. Runner không tự pull image khi nhận yêu cầu.
- Container riêng từng lượt; user `65534:65534`, không có capabilities, `no-new-privileges`, tắt mạng, root filesystem và source mount chỉ đọc. Không mount dự án hoặc Docker socket.
- CPU: 1; RAM: 512 MiB, không thêm swap; tối đa 64 PID; tmpfs `/tmp` 128 MiB, `/workspace` 256 MiB.
- Mã nguồn tối đa 64 KiB UTF-8; stdin tối đa 16 KiB UTF-8. DTO còn giới hạn 64.000/16.000 ký tự tương ứng.
- Output stdout + stderr tối đa 32 KiB dữ liệu nhận; thông báo trạng thái có thể được bổ sung riêng khi chương trình không xuất lỗi.
- Biên dịch tối đa 20 giây; thực thi tối đa 3 giây; host giới hạn toàn lượt 30 giây. Tối đa hai lượt đồng thời trong mỗi tiến trình backend; chưa phải rate limit theo tài khoản hay hạn mức toàn cụm.

Response theo envelope chung, trường `data` chứa `status`, `stdout`, `stderr`, `exit_code`, `elapsed_ms`. Trạng thái gồm `success`, `compile_error`, `runtime_error`, `time_limit`, `resource_limit`, `output_limit`. `exit_code` là mã wrapper, không phải mã thoát gốc của chương trình C#.

## Xử lý lỗi và dọn môi trường

OOM-kill được nhận diện qua bộ đếm cgroup v2/v1. CLR cũng có thể báo hết bộ nhớ trước khi kernel OOM-kill; runner dùng chẩn đoán OOM trong stderr để tinh chỉnh các trạng thái đã thất bại. Text của chương trình không biến một lượt thất bại thành thành công và không làm đổi trạng thái của lượt thoát thành công.

Stdout và stderr dùng hai bộ giải mã UTF-8 độc lập để giữ ký tự nhiều byte qua ranh giới chunk. Khi output bị cắt ở giới hạn byte, bỏ ký tự cuối nếu còn thiếu byte.

Thư mục source được xóa với retry cho lỗi khóa file tạm thời; slot luôn được trả lại trong `finally` dù việc xóa thất bại. Cleanup thất bại được log ở backend và trả 503, không báo dọn thành công. Lỗi Docker không khả dụng cũng trả 503; hết slot trả 429.

## Kiểm chứng

Test đơn vị/DTO, không cần Docker:

```powershell
npm test --workspace backend -- src/modules/code-exercises/csharp-runner.service.spec.ts src/modules/code-exercises/dto/run-csharp.dto.spec.ts
```

Test Docker thật, chạy riêng sau khi Docker và image sẵn sàng:

```powershell
$env:RUN_CSHARP_DOCKER_TESTS = '1'
npm test --workspace backend -- src/modules/code-exercises/csharp-runner.integration.spec.ts
Remove-Item Env:RUN_CSHARP_DOCKER_TESTS
```

Các ca Docker gồm stdin nhiều dòng, UTF-8 bị chia byte, compile/runtime error, vòng lặp vô hạn, OOM managed/native, output flood, chặn mạng/ghi root, filesystem mới và giới hạn đồng thời. Bộ test này mặc định được bỏ qua để test thường không phụ thuộc Docker.

## JavaScript (Node.js)

Mỗi bài thực hành có cột `code_exercises.language` (C#, JavaScript, Python hoặc Java bản nháp; mặc định C# cho bài cũ). Ngôn ngữ chọn khi soạn bài và chỉ đổi được trước lần xuất bản đầu tiên, vì sau đó học viên có thể đã lưu mã theo ngôn ngữ cũ. Endpoint chạy mã, chạy thử, chấm, nộp bài và kiểm tra lời giải đều lấy ngôn ngữ từ bài trên server (`CodeRunnerService`), không lấy từ trình duyệt.

- Image `node:22-bookworm-slim`, cần tải sẵn: `docker pull node:22-bookworm-slim`.
- Dùng chung sandbox với C# (`DockerCodeRunner`): cùng các cờ cách ly, giới hạn mã nguồn/stdin/output, thời gian chạy 3 giây và tổng 30 giây. RAM 256 MiB, heap V8 tối đa 192 MiB.
- `node --check` chạy trước, lỗi cú pháp trả về `compile_error`. Heap V8 cạn được nhận diện là `resource_limit`.
- Học viên đọc stdin bằng `require('fs').readFileSync(0, 'utf8')`. Hỗ trợ cả cú pháp `import`.
- Mỗi runner có giới hạn hai lượt đồng thời riêng. Với C#, JavaScript và Python, một tiến trình backend có thể chạy tối đa sáu container cùng lúc.

```powershell
npm test --workspace backend -- src/modules/code-exercises/javascript-runner.service.spec.ts src/modules/code-exercises/code-exercise-language.database.spec.ts
$env:RUN_JAVASCRIPT_DOCKER_TESTS = '1'
npm test --workspace backend -- src/modules/code-exercises/javascript-runner.integration.spec.ts
Remove-Item Env:RUN_JAVASCRIPT_DOCKER_TESTS
```

## Python 3.13

Migration `20261214100000_python_practice.sql` cho phép khóa học và bài thực hành Python. Khóa học Python chỉ nhận bài Python; khóa học C# tiếp tục nhận C#/JavaScript. Java vẫn chỉ là bản nháp. Tạo khóa học Python trước, thêm chương và bài học, rồi soạn bài thực hành Python với ít nhất một test công khai và một test ẩn. Sau khi lưu nháp, kiểm tra lời giải rồi xuất bản.

- Image `python:3.13-slim-bookworm` phải tải sẵn: `docker pull python:3.13-slim-bookworm`. Runner không tự tải image khi xử lý bài.
- Chỉ hỗ trợ một tệp `main.py`; dùng thư viện chuẩn có trong image, không cài thêm gói. Đọc stdin bằng `input()` hoặc `sys.stdin.read()`, in bằng `print()`.
- Kiểm tra cú pháp trước khi chạy; `SyntaxError` là `compile_error`, exception khi chạy là `runtime_error`. Dùng chung sandbox Docker với giới hạn 256 MiB RAM, 3 giây chạy, 30 giây tổng, không mạng và không ghi vào root filesystem.
- Danh sách bài thực hành có bộ lọc Python; run, thử test công khai, nộp bài và kiểm tra lời giải đều lấy ngôn ngữ từ revision đã lưu trên server.

```powershell
npm test --workspace backend -- src/modules/code-exercises/python-runner.service.spec.ts
$env:RUN_PYTHON_DOCKER_TESTS = '1'
npm test --workspace backend -- src/modules/code-exercises/python-runner.integration.spec.ts
Remove-Item Env:RUN_PYTHON_DOCKER_TESTS
```
