import { RequestList } from '@/components/course-requests/request-list';

export default async function LearnerCourseRequestsPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  return <RequestList role="learner" initialRequestId={request} />;
}
