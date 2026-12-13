import { signOut } from '@/app/actions/auth';
export const metadata = { title: 'Account suspended' };
export default function Blocked() {
  return (
    <div className="band"><div className="wrap auth">
      <h2>This account has been suspended</h2>
      <p className="mut">Please contact the academy administration.</p>
      <form action={signOut}><button className="btn dark">Sign out</button></form>
    </div></div>
  );
}
