import { RequestList } from '@/components/course-requests/request-list';

export default async function AdminCourseRequestsPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  return <RequestList role="admin" initialRequestId={request} />;
}
