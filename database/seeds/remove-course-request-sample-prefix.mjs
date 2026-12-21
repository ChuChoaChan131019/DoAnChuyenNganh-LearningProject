import { readFileSync } from 'node:fs';
import { sampleCourseRequests } from './course-requests.dataset.mjs';

const commentTexts = [
  'Mình muốn có bài thực hành xử lý conflict khi hai người sửa cùng một file.',
  'Mong khóa học có phần làm biểu mẫu và kiểm tra dữ liệu đầu vào.',
  'Nên có bài tập kết nối API với PostgreSQL và kiểm thử endpoint.',
  'Mình muốn thực hành chạy ứng dụng và database bằng Docker Compose.',
  'Mong mỗi thuật toán có ví dụ chạy từng bước và bài tập tự luyện.',
  'Mình quan tâm phần thiết kế quan hệ giữa các bảng và tối ưu truy vấn.',
];

const env = Object.fromEntries(
  readFileSync(new URL('../../backend/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.includes('=') && !line.trimStart().startsWith('#'))
    .map((line) => {
      const index = line.indexOf('=');
      return [line.slice(0, index), line.slice(index + 1).trim().replace(/^"|"$/g, '')];
    }),
);
if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new Error('Thiếu cấu hình Supabase backend.');
const headers = {
  apikey: env.SUPABASE_SECRET_KEY,
  Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`,
  'Content-Type': 'application/json',
};
async function query(path, options = {}) {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    headers: { ...headers, ...options.headers },
    method: options.method ?? 'GET',
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Supabase HTTP ${response.status}: ${body.slice(0, 250)}`);
  return body ? JSON.parse(body) : null;
}

const [requests, comments] = await Promise.all([
  query('course_requests?select=id,title&limit=1000'),
  query('course_request_comments?select=id,request_id,content&limit=1000'),
]);
const titleChanges = sampleCourseRequests.map((item) => {
  const oldTitle = `[Mẫu] ${item.title}`;
  const found = requests.find((request) => request.title === oldTitle);
  if (!found && !requests.some((request) => request.title === item.title)) throw new Error(`Không tìm thấy: ${item.title}`);
  if (found && requests.some((request) => request.title === item.title)) throw new Error(`Đã tồn tại cả tên cũ và mới: ${item.title}`);
  return found ? { id: found.id, title: item.title } : null;
}).filter(Boolean);
const commentChanges = commentTexts.map((content) => {
  const found = comments.find((comment) => comment.content === `[Mẫu] ${content}`);
  if (!found && !comments.some((comment) => comment.content === content)) throw new Error(`Không tìm thấy bình luận: ${content}`);
  return found ? { id: found.id, content } : null;
}).filter(Boolean);
console.log(`Cần sửa ${titleChanges.length} tên yêu cầu và ${commentChanges.length} bình luận.`);
if (!process.argv.includes('--apply')) {
  console.log('Chạy với --apply để cập nhật Supabase.');
  process.exit(0);
}
for (const change of titleChanges) {
  await query(`course_requests?id=eq.${encodeURIComponent(change.id)}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { title: change.title },
  });
}
for (const change of commentChanges) {
  await query(`course_request_comments?id=eq.${encodeURIComponent(change.id)}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { content: change.content },
  });
}
const [verifiedRequests, verifiedComments] = await Promise.all([
  query('course_requests?select=id,title&limit=1000'),
  query('course_request_comments?select=id,content&limit=1000'),
]);
for (const item of sampleCourseRequests) {
  if (!verifiedRequests.some((request) => request.title === item.title)) throw new Error(`Chưa xác minh được tên: ${item.title}`);
}
for (const content of commentTexts) {
  if (!verifiedComments.some((comment) => comment.content === content)) throw new Error(`Chưa xác minh được bình luận: ${content}`);
}
console.log('Đã bỏ [Mẫu] khỏi 5 yêu cầu và 6 bình luận trên Supabase.');
