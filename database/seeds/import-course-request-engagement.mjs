import { readFileSync } from 'node:fs';
import { sampleCourseRequests } from './course-requests.dataset.mjs';

const sampleAuthors = [
  '8293f130-7b0b-485d-a86b-770bc145a0a3',
  '0e94c163-d183-4b6f-a5a0-fcdbf444780d',
  '753fbc3e-e6cb-4ef8-95cb-9c1af7d82a4d',
  '5cbd1959-8cb0-44d4-99e1-000b2ca5125d',
  '37129828-df52-47ad-88f9-f54674bbf5b1',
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

const [requests, profiles, votes, comments] = await Promise.all([
  query('course_requests?select=id,title,author_id,status,vote_count&limit=1000'),
  query('profiles?select=id,full_name,role,disabled_at&role=eq.learner&limit=1000'),
  query('course_request_votes?select=request_id,learner_id,active&limit=1000'),
  query('course_request_comments?select=request_id,author_id,content&limit=1000'),
]);
const sqlRequest = requests.find((request) => request.title === 'SQL và thiết kế cơ sở dữ liệu');
if (!sqlRequest) throw new Error('Thiếu yêu cầu SQL.');
const learnerIds = [...sampleAuthors, sqlRequest.author_id];
if (new Set(learnerIds).size !== learnerIds.length) throw new Error('Cần 6 tài khoản học viên khác nhau.');
for (const id of learnerIds) {
  const profile = profiles.find((row) => row.id === id);
  if (!profile || profile.disabled_at !== null || !profile.full_name?.trim() || profile.full_name.includes('[TEST]')) {
    throw new Error(`Tài khoản ${id} không phải học viên thật đang hoạt động.`);
  }
}

const sampleComments = [
  'Mình muốn có bài thực hành xử lý conflict khi hai người sửa cùng một file.',
  'Mong khóa học có phần làm biểu mẫu và kiểm tra dữ liệu đầu vào.',
  'Nên có bài tập kết nối API với PostgreSQL và kiểm thử endpoint.',
  'Mình muốn thực hành chạy ứng dụng và database bằng Docker Compose.',
  'Mong mỗi thuật toán có ví dụ chạy từng bước và bài tập tự luyện.',
  'Mình quan tâm phần thiết kế quan hệ giữa các bảng và tối ưu truy vấn.',
];
const votePlans = [
  [1, 2, 3, 4],
  [0, 2, 5],
  [0, 1, 3, 4],
  [0, 5],
  [0, 2, 3, 5],
  [1, 2, 4],
];
const commenterIndices = [2, 5, 1, 0, 3, 1];
const targetTitles = [...sampleCourseRequests.map((item) => item.title), sqlRequest.title];
const plans = targetTitles.map((title, index) => {
  const request = requests.find((row) => row.title === title);
  if (!request || request.status !== 'open') throw new Error(`Yêu cầu không còn mở: ${title}`);
  if (request.author_id !== learnerIds[index]) throw new Error(`Tác giả không khớp: ${title}`);
  const desiredVotes = votePlans[index].map((voterIndex) => learnerIds[voterIndex]);
  if (desiredVotes.includes(request.author_id)) throw new Error(`Có lượt tự bình chọn: ${title}`);
  return { request, desiredVotes, commenterId: learnerIds[commenterIndices[index]], content: sampleComments[index] };
});

const voteExists = (requestId, learnerId) => votes.some((vote) => vote.request_id === requestId && vote.learner_id === learnerId);
const commentExists = (requestId, authorId, content) => comments.some((comment) => comment.request_id === requestId && comment.author_id === authorId && comment.content === content);
const votesToAdd = plans.flatMap((plan) => plan.desiredVotes.filter((id) => !voteExists(plan.request.id, id)).map((id) => ({ requestId: plan.request.id, learnerId: id })));
const commentsToAdd = plans.filter((plan) => !commentExists(plan.request.id, plan.commenterId, plan.content));
console.log(`Sẽ thêm ${votesToAdd.length} lượt bình chọn và ${commentsToAdd.length} bình luận cho ${plans.length} yêu cầu.`);
if (!process.argv.includes('--apply')) {
  console.log('Chạy với --apply để cập nhật Supabase.');
  process.exit(0);
}

for (const vote of votesToAdd) {
  await query('rpc/set_course_request_vote', {
    method: 'POST',
    body: { p_request_id: vote.requestId, p_learner_id: vote.learnerId, p_active: true },
  });
}
for (const plan of commentsToAdd) {
  await query('course_request_comments', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: { request_id: plan.request.id, author_id: plan.commenterId, content: plan.content },
  });
}

const [finalRequests, finalVotes, finalComments] = await Promise.all([
  query('course_requests?select=id,title,vote_count&limit=1000'),
  query('course_request_votes?select=request_id,learner_id,active&limit=1000'),
  query('course_request_comments?select=request_id,author_id,content&limit=1000'),
]);
for (const plan of plans) {
  const actualVotes = finalVotes.filter((vote) => vote.request_id === plan.request.id && vote.active).length;
  const count = finalRequests.find((request) => request.id === plan.request.id)?.vote_count;
  if (count !== actualVotes) throw new Error(`Số phiếu không khớp: ${plan.request.title}`);
  if (!finalComments.some((comment) => comment.request_id === plan.request.id && comment.author_id === plan.commenterId && comment.content === plan.content)) {
    throw new Error(`Thiếu bình luận: ${plan.request.title}`);
  }
  console.log(`${plan.request.title}: ${count} phiếu, ${finalComments.filter((comment) => comment.request_id === plan.request.id).length} bình luận.`);
}
