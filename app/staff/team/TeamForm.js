'use client';
import { useActionState, useState } from 'react';
import { saveStaff } from '@/app/actions/staff';
import { STAFF_KINDS } from '@/lib/roles';

// Add a team member by email (or edit one): the job, and exactly which subjects
export default function TeamForm({ subjects, edit }) {
  const [st, act, pending] = useActionState(saveStaff, null);
  const startKind = edit ? (edit.role === 'assistant' ? 'assistant' : edit.staff_track === 'school' ? 'school' : 'uni') : 'school';
  const [kind, setKind] = useState(startKind);
  const list = subjects.filter((s) => kind === 'assistant' || s.track === kind);
  return (
    <form action={act} className="panel" key={edit?.id || 'new'}>
      <h2 style={{ marginTop: 0 }}>{edit ? `تعديل: ${edit.full_name}` : 'ضيف حد للفريق'}</h2>
      {edit && <input type="hidden" name="id" value={edit.id} />}
      <label className="f">الإيميل<input name="email" type="email" dir="ltr" required defaultValue={edit?.email || ''} readOnly={!!edit} /></label>
      <div className="f" style={{ fontWeight: 700 }}>الوظيفة
        <div className="opts">
          {STAFF_KINDS.map((k) => (
            <label key={k.v}><input type="radio" name="kind" value={k.v} checked={kind === k.v} onChange={() => setKind(k.v)} /> {k.label}</label>
          ))}
        </div>
      </div>
      <div className="f" style={{ fontWeight: 700 }}>{kind === 'assistant' ? 'يرد على شات أنهي مواد؟' : 'نازل في أنهي مادة؟'}
        <div className="checks">
          {list.map((s) => (
            <label key={s.id}><input type="checkbox" name="subjects" value={s.id} defaultChecked={edit?.subjects?.includes(s.id)} /> {s.name} <span className="mut small">({s.uni})</span></label>
          ))}
          {!list.length && <span className="small mut">{kind === 'school' ? 'لسه مفيش مواد ثانوية عامة.' : 'لسه مفيش مواد جامعة.'}</span>}
        </div>
        <span className="small mut">{kind === 'assistant' ? 'لو ما اخترتش ولا مادة، هيرد على شات كل المواد.' : 'المدرس هيشوف ويتحكم في المواد دي بس.'}</span>
      </div>
      {!edit && (
        <details className="box">
          <summary>لو صاحب الإيميل لسه ما عملش حساب</summary>
          <label className="f">الاسم<input name="full_name" /></label>
          <label className="f">الموبايل<input name="phone" type="tel" /></label>
          <label className="f">كلمة سر مؤقتة <small>10 على الأقل</small><input name="password" type="text" minLength={10} autoComplete="off" /></label>
          <p className="small mut">هنعمل له الحساب. ابعتله الإيميل وكلمة السر بنفسك وخليه يغيّرها.</p>
        </details>
      )}
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>{pending ? 'بنحفظ...' : edit ? 'حفظ' : 'ضيف'}</button>
    </form>
  );
}
