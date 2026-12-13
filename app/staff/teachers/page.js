import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';

// moved: the team (teachers and assistants) is managed from «فريق العمل»
export default async function Teachers() {
  await requireAdmin();
  redirect('/staff/team');
}
