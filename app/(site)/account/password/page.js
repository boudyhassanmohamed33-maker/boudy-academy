import { requireStudent } from '@/lib/auth';
import Form from './Form';
export const metadata = { title: 'Change password' };
export default async function Pw() {
  await requireStudent();
  return <div className="band"><div className="wrap auth"><h2>New password</h2><Form /></div></div>;
}
