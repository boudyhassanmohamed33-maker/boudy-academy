import { requireStudent } from '@/lib/auth';
import Form from './Form';
export default async function Pw() {
  await requireStudent();
  return <div className="band"><div className="wrap auth"><h2>كلمة سر جديدة</h2><Form /></div></div>;
}
