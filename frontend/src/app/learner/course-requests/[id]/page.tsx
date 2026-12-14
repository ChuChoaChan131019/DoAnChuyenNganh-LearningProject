import { redirect } from 'next/navigation';

export default async function LearnerCourseRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/learner/course-requests?request=${encodeURIComponent(id)}`);
}
