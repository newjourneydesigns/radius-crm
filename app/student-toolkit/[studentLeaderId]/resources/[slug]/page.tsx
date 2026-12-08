import { redirect } from 'next/navigation';
import { getSessionStudentLeader } from '../../../../../lib/student-toolkit/session';
import ResourcesClient from '../ResourcesClient';

export const dynamic = 'force-dynamic';

export default async function StudentResourcePage(
  props: {
    params: Promise<{ studentLeaderId: string; slug: string }>;
  }
) {
  const params = await props.params;
  const leader = await getSessionStudentLeader();
  if (!leader) redirect('/student-toolkit/');
  return <ResourcesClient slug={decodeURIComponent(params.slug ?? '')} />;
}
