'use client';
import Ar from '@/components/Ar';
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
      <h2 style={{ marginTop: 0 }}>{edit ? `Edit: ${edit.full_name}` : 'Add a team member'}</h2>
      {edit && <input type="hidden" name="id" value={edit.id} />}
      <label className="f">Email<input name="email" type="email" required defaultValue={edit?.email || ''} readOnly={!!edit} /><Ar>البريد الإلكتروني لعضو الفريق</Ar></label>
      <div className="f" style={{ fontWeight: 700 }}>Role
        <div className="opts">
          {STAFF_KINDS.map((k) => (
            <label key={k.v}><input type="radio" name="kind" value={k.v} checked={kind === k.v} onChange={() => setKind(k.v)} /> {k.label}</label>
          ))}
        </div>
      </div>
      <div className="f" style={{ fontWeight: 700 }}>{kind === 'assistant' ? 'Answers chats for' : 'Courses'}
        <div className="checks">
          {list.map((s) => (
            <label key={s.id}><input type="checkbox" name="subjects" value={s.id} defaultChecked={edit?.subjects?.includes(s.id)} /> {s.name} <span className="mut small">({s.uni})</span></label>
          ))}
          {!list.length && <span className="small mut">{kind === 'school' ? 'No Thanaweya Amma courses yet.' : 'No university courses yet.'}</span>}
        </div>
        {kind === 'assistant' && <span className="small mut">No course selected means all courses.</span>}
      </div>
      {!edit && (
        <details className="box">
          <summary>Create the account (if this email has none)</summary>
          <label className="f">Full name<input name="full_name" /><Ar>الاسم الكامل</Ar></label>
          <label className="f">Mobile<input name="phone" type="tel" /><Ar>رقم الهاتف</Ar></label>
          <label className="f">Temporary password <small>At least 10 characters</small><input name="password" type="text" minLength={10} autoComplete="off" /><Ar>كلمة مرور مؤقتة، عشرة أحرف على الأقل</Ar></label>
          <p className="small mut">Share the email and temporary password with them privately.</p>
        </details>
      )}
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : edit ? 'Save' : 'Add'}</button>
    </form>
  );
}
