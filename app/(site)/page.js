import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { isStaff } from '@/lib/roles';
import { Wm } from '@/components/Marks';

const I = {
  cap: <svg className="i" viewBox="0 0 24 24" style={{ width: 28, height: 28 }}><path d="M22 10 12 5 2 10l10 5 10-5Z" /><path d="M6 12v5c3 2 9 2 12 0v-5" /></svg>,
  uni: <svg className="i" viewBox="0 0 24 24" style={{ width: 28, height: 28 }}><path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10 12 3l10 7Z" /></svg>,
  arr: <svg className="i" viewBox="0 0 24 24" style={{ width: 18, height: 18 }}><path d="M5 12h14M13 6l6 6-6 6" /></svg>,
};

export default async function Home() {
  const { profile } = await getMe();
  if (profile) redirect(isStaff(profile) ? '/staff' : '/dashboard');
  return (
    <>
      <section className="band lhero wz">
        <Wm style={{ color: '#fff', opacity: 0.05, width: 'min(620px,80vw)', aspectRatio: '377/340', left: -120, bottom: -140, transform: 'rotate(-12deg)' }} />
        <div className="wrap grid2">
          <div>
            <span className="eyebrow">BoUdy Academy</span>
            <h1>Learn with structure. <em>Study with confidence.</em></h1>
            <p>Complete recorded lessons, notes and model solutions, exam revisions and direct support from the teaching team.</p>
            <div className="acts">
              <Link className="btn big" href="/login?tab=up">Create an account</Link>
              <Link className="btn big ghost" href="/login">Sign in</Link>
            </div>
          </div>
          <div className="art">
            <span className="ring" aria-hidden="true" />
            <div className="card"><img src="/logo-avatar.png" alt="BoUdy Academy" style={{ width: '100%', display: 'block' }} /></div>
          </div>
        </div>
      </section>

      <section className="band" style={{ background: 'var(--soft)' }} id="tracks">
        <div className="wrap">
          <span className="eyebrow">Choose your track</span>
          <h2>Two programmes, one academy</h2>
          <div className="trackcards">
            <Link className="tcard" href="/login?tab=up&track=school">
              <span className="tic">{I.cap}</span>
              <h3>Thanaweya Amma</h3>
              <p>Secondary school subjects, taught lesson by lesson.</p>
              <span className="go">Register for Thanaweya Amma {I.arr}</span>
            </Link>
            <Link className="tcard alt" href="/login?tab=up&track=uni">
              <span className="tic">{I.uni}</span>
              <h3>Universities</h3>
              <p>University courses, organised by your university.</p>
              <span className="go">Register for Universities {I.arr}</span>
            </Link>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <span className="eyebrow">How to join</span>
          <h2>Three steps</h2>
          <div className="how">
            <div><b>Create your account</b><span>Your name, mobile number and email.</span></div>
            <div><b>Choose your track</b><span>Thanaweya Amma or your university.</span></div>
            <div><b>Get access</b><span>Your courses open once the academy approves your enrolment.</span></div>
          </div>
        </div>
      </section>
    </>
  );
}
