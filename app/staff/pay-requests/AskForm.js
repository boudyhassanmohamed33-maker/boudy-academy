'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { askPayChange } from '@/app/actions/payRequests';
import { useT } from '@/components/LangCtx';
import { findText, matchFind } from '@/lib/find';

// The admin team's form: who (by code, email, mobile or name), bonus or deduction, the amount and the reason.
export default function AskForm({ team }) {
  const t = useT();
  const [st, act, pending] = useActionState(askPayChange, null);
  const ref = useRef(null);
  const [person, setPerson] = useState('');
  const [find, setFind] = useState('');
  const [kind, setKind] = useState('bonus');
  const pickFind = (v) => {
    setFind(v);
    const hits = v.trim() ? team.filter((m) => matchFind(findText(m.full_name, m.email, m.student_code, m.phone), v)) : [];
    if (hits.length === 1) setPerson(hits[0].id);
  };
  useEffect(() => { if (st?.reset) { ref.current?.reset(); setPerson(''); setFind(''); setKind('bonus'); } }, [st]);
  const groups = [['assistant', t('Scientific team', 'التيم العلمي')], ['manager', t('Admin team', 'التيم الإداري')]];
  return (
    <form ref={ref} action={act} className="panel workform">
      <h3 style={{ margin: 0 }}>{t('New request', 'طلب جديد')}</h3>
      <div className="f">{t('Request', 'نوع الطلب')}
        <span className="seg">
          {[['bonus', t('Bonus', 'طلب بونص')], ['deduction', t('Deduction', 'طلب خصم')]].map(([k, label]) => (
            <label key={k} className={kind === k ? 'on' : ''}><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />{label}</label>
          ))}
        </span>
      </div>
      <label className="f">{t('Team member', 'عضو الفريق')}
        <input type="search" className="listfind" value={find} onChange={(e) => pickFind(e.target.value)} placeholder={t('Code, email, mobile or name', 'الكود أو البريد أو الرقم أو الاسم')} autoComplete="off" dir="auto" />
        <select name="staff_id" value={person} onChange={(e) => setPerson(e.target.value)} required>
          <option value="" disabled>{find.trim() ? t('Choose from the matches', 'اختر من النتائج') : t('Choose a team member', 'اختر عضو الفريق')}</option>
          {groups.map(([r, label]) => {
            const list = team.filter((m) => m.role === r && (m.id === person || matchFind(findText(m.full_name, m.email, m.student_code, m.phone), find)));
            return list.length ? <optgroup key={r} label={label}>{list.map((m) => <option key={m.id} value={m.id}>{m.full_name || m.email}{m.student_code ? ` · ${m.student_code}` : ''}</option>)}</optgroup> : null;
          })}
        </select></label>
      <label className="f">{t('Amount (EGP)', 'المبلغ (جنيه)')}
        <input name="amount" type="number" min="1" max="100000" step="1" inputMode="numeric" required style={{ maxWidth: 180 }} /></label>
      <label className="f">{t('Reason (required)', 'السبب (مطلوب)')}
        <textarea name="reason" rows={2} minLength={3} maxLength={300} required placeholder={kind === 'bonus' ? t('e.g. Answered every chat on time this week', 'مثال: الرد على جميع المحادثات في موعدها هذا الأسبوع') : t('e.g. Late replies three times this week', 'مثال: التأخر في الرد ثلاث مرات هذا الأسبوع')} /></label>
      <p className="small mut" style={{ margin: 0 }}>{t('The request goes to the admin only. Nothing reaches the member until the admin approves it, and the admin may change the amount. The member sees the reason with the bonus or deduction.', 'يصل الطلب إلى المدير فقط، ولا يصل للعضو شيء حتى يوافق المدير، وللمدير تعديل المبلغ. يرى العضو السبب مع البونص أو الخصم.')}</p>
      {st?.error && <p className="err" role="alert" style={{ margin: 0 }}>{st.error}</p>}
      {st?.ok && <p className="okmsg" role="status" style={{ margin: 0 }}>{st.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Sending…', 'جارٍ الإرسال…') : t('Send to the admin', 'إرسال إلى المدير')}</button>
    </form>
  );
}
