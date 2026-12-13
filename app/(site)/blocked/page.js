import { signOut } from '@/app/actions/auth';
export default function Blocked() {
  return (
    <div className="band"><div className="wrap auth">
      <h2>الحساب ده موقوف</h2>
      <p className="mut">كلّم إدارة الأكاديمية علشان تعرف السبب.</p>
      <form action={signOut}><button className="btn dark">خروج</button></form>
    </div></div>
  );
}
