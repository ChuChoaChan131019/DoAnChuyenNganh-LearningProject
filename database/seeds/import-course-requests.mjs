import { readFileSync } from 'node:fs';
import { sampleCourseRequests } from './course-requests.dataset.mjs';

// Tài khoản học viên đang hoạt động của dự án. Mỗi yêu cầu mẫu thuộc một tài khoản khác nhau.
const authorIds = [
  '8293f130-7b0b-485d-a86b-770bc145a0a3',
  '0e94c163-d183-4b6f-a5a0-fcdbf444780d',
  '753fbc3e-e6cb-4ef8-95cb-9c1af7d82a4d',
  '5cbd1959-8cb0-44d4-99e1-000b2ca5125d',
  '37129828-df52-47ad-88f9-f54674bbf5b1',
];
if (authorIds.length !== sampleCourseRequests.length || new Set(authorIds).size !== authorIds.length) {
  throw new Error('Mỗi yêu cầu mẫu phải có một tác giả khác nhau.');
}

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

const [existing, profiles] = await Promise.all([
  query('course_requests?select=id,title,author_id&limit=1000'),
  query('profiles?select=id,full_name,role,disabled_at&role=eq.learner&limit=1000'),
]);
const authors = authorIds.map((id) => profiles.find((profile) => profile.id === id));
if (authors.some((profile) => !profile || profile.disabled_at !== null || !profile.full_name?.trim() || profile.full_name.includes('[TEST]'))) {
  throw new Error('Có tài khoản tác giả không phải học viên thật đang hoạt động.');
}

const operations = sampleCourseRequests.map((item, index) => {
  const matches = existing.filter((row) => row.title === item.title);
  if (matches.length > 1) throw new Error(`Trùng yêu cầu: ${item.title}`);
  return { item, author: authors[index], existing: matches[0] ?? null };
});
const toInsert = operations.filter((operation) => !operation.existing);
const toReassign = operations.filter((operation) => operation.existing && operation.existing.author_id !== operation.author.id);
console.log(`Đã có ${existing.length} yêu cầu; thêm ${toInsert.length}, đổi tác giả ${toReassign.length} yêu cầu mẫu.`);
for (const operation of toReassign) console.log(`- ${operation.item.title} → ${operation.author.full_name}`);

if (!process.argv.includes('--apply')) {
  console.log('Chạy với --apply để cập nhật Supabase.');
  process.exit(0);
}

for (const operation of toReassign) {
  await query(`course_requests?id=eq.${encodeURIComponent(operation.existing.id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: { author_id: operation.author.id },
  });
}
for (const operation of toInsert) {
  await query('course_requests', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: { ...operation.item, author_id: operation.author.id },
  });
}
const verified = await query('course_requests?select=id,title,author_id&limit=1000');
for (const operation of operations) {
  if (!verified.some((row) => row.title === operation.item.title && row.author_id === operation.author.id)) {
    throw new Error(`Chưa xác minh được tác giả: ${operation.item.title}`);
  }
}
console.log(`Đã xác minh ${operations.length} yêu cầu mẫu thuộc ${new Set(operations.map((operation) => operation.author.id)).size} tài khoản khác nhau.`);
