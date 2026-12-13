'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import Link from 'next/link';
import { signIn, signUp } from '@/app/actions/auth';

function Msg({ s }) {
  if (!s) return null;
  return <p className={s.error ? 'err' : 'okmsg'} role="status">{s.error || s.ok}</p>;
}

export default function LoginForms({ startTab, startTrack, unis }) {
  const [tab, setTab] = useState(startTab === 'up' ? 'up' : 'in');
  const [track, setTrack] = useState(startTrack === 'school' || startTrack === 'uni' ? startTrack : '');
  const [inState, inAct, inPending] = useActionState(signIn, null);
  const [upState, upAct, upPending] = useActionState(signUp, null);
  return (
    <>
      <div className="seg2" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'in'} className={tab === 'in' ? 'on' : ''} onClick={() => setTab('in')}>Sign in</button>
        <button type="button" role="tab" aria-selected={tab === 'up'} className={tab === 'up' ? 'on' : ''} onClick={() => setTab('up')}>Create account</button>
      </div>
      {tab === 'in' ? (
        <form action={inAct} className="panel" style={{ background: 'var(--bg)' }}>
          <label className="f">Mobile number or email<input name="id" type="text" autoComplete="username" required /><Ar>أدخل رقم هاتفك أو بريدك الإلكتروني</Ar></label>
          <label className="f">Password<input name="password" type="password" autoComplete="current-password" required /><Ar>أدخل كلمة المرور</Ar></label>
          <Msg s={inState} />
          <button className="btn" type="submit" style={{ width: '100%' }} disabled={inPending}>{inPending ? 'Please wait…' : 'Sign in'}</button>
          <p className="small" style={{ marginTop: 12, textAlign: 'center' }}><Link href="/forgot">Forgot your password?</Link></p>
        </form>
      ) : (
        <form action={upAct} className="panel" style={{ background: 'var(--bg)' }}>
          <div className="choice" role="radiogroup" aria-label="Track">
            <label><input type="radio" name="track" value="school" checked={track === 'school'} onChange={() => setTrack('school')} required /> Thanaweya Amma</label>
            <label><input type="radio" name="track" value="uni" checked={track === 'uni'} onChange={() => setTrack('uni')} /> Universities</label>
          </div>
          <Ar>اختر الثانوية العامة أو الجامعات</Ar>
          {track === 'uni' && (
            <label className="f">University
              <select name="university_id" required defaultValue="">
                <option value="" disabled>Select your university</option>
                {unis.map((u) => <option key={u.id} value={u.id}>{u.name}{u.short ? ` (${u.short})` : ''}</option>)}
              </select>
            <Ar>اختر جامعتك</Ar></label>
          )}
          <label className="f">Full name<input name="full_name" type="text" autoComplete="name" maxLength={80} required /><Ar>اسمك الكامل</Ar></label>
          <label className="f">Mobile number<input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="01xxxxxxxxx" required /><Ar>رقم هاتفك، لا يمكن تغييره بعد التسجيل</Ar></label>
          {track === 'school' && (
            <div className="row2">
              <label className="f">Parent or guardian mobile <span className="req">*</span><input name="guardian_phone" type="tel" inputMode="tel" placeholder="01xxxxxxxxx" required /><Ar>رقم هاتف ولي الأمر (مطلوب)</Ar></label>
              <label className="f">Parent or guardian name<input name="guardian_name" type="text" maxLength={80} /><Ar>اسم ولي الأمر</Ar></label>
            </div>
          )}
          <label className="f">Email<input name="email" type="email" autoComplete="email" required /><Ar>البريد الإلكتروني الذي ستسجل به</Ar></label>
          <label className="f">Password <small>At least 8 characters</small><input name="password" type="password" autoComplete="new-password" minLength={8} required /><Ar>ثمانية أحرف أو أرقام على الأقل</Ar></label>
          <Msg s={upState} />
          <button className="btn" type="submit" style={{ width: '100%' }} disabled={upPending}>{upPending ? 'Please wait…' : 'Create account'}</button>
        </form>
      )}
    </>
  );
}
