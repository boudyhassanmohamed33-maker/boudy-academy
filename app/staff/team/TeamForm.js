'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { saveStaff } from '@/app/actions/staff';
import { STAFF_KINDS } from '@/lib/roles';

// Add a team member by email (or edit one): the job, and exactly which subjects
export default function TeamForm({ subjects, edit }) {
  const [st, act, pending] = useActionState(saveStaff, null);
  const startKind = edit ? (['assistant', 'manager', 'sales'].includes(edit.role) ? edit.role : edit.staff_track === 'school' ? 'school' : 'uni') : 'school';
  const science = STAFF_KINDS.find((k) => k.v === kind)?.science;
  const [kind, setKind] = useState(startKind);
  const list = subjects.filter((s) => kind === 'assistant' || s.track === kind);
  // group the courses by university so it is clear which university each course belongs to
  const groups = [];
  for (const s of list) {
    let g = groups.find((x) => x.uni === s.uni);
    if (!g) groups.push(g = { uni: s.uni, items: [] });
    g.items.push(s);
  }
  groups.sort((a, b) => (a.uni === 'Thanaweya Amma') - (b.uni === 'Thanaweya Amma') || a.uni.localeCompare(b.uni));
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
      {!science ? (
        <p className="small mut">{kind === 'manager' ? 'The admin team sees every page. Each change they make waits for your approval on the Approvals page.' : 'The sales team sees only the Sales page: groups, contacts and marketing ideas. Nothing about students or courses.'}</p>
      ) : (
      <div className="f" style={{ fontWeight: 700 }}>{kind === 'assistant' ? 'Answers chats for' : 'Courses'}
        <div className="unipick">
          {groups.map((g) => (
            <fieldset key={g.uni} className="unibox">
              <legend>{g.uni || 'Other'}</legend>
              <div className="checks">
                {g.items.map((s) => (
                  <label key={s.id}><input type="checkbox" name="subjects" value={s.id} defaultChecked={edit?.subjects?.includes(s.id)} /> {s.name}</label>
                ))}
              </div>
            </fieldset>
          ))}
          {!list.length && <span className="small mut">{kind === 'school' ? 'No Thanaweya Amma courses yet.' : 'No university courses yet.'}</span>}
        </div>
        {kind === 'assistant' ? <span className="small mut">No course selected means all courses.</span>
          : <span className="small mut">On sign-in they see only these courses, their universities, and the students who have access to them.</span>}
      </div>
      )}
      <label className="f">Mobile <small>Optional</small><input name="phone" type="tel" defaultValue={edit?.phone || ''} placeholder="01xxxxxxxxx" /><Ar>رقم الهاتف</Ar></label>
      {!edit && (
        <details className="box">
          <summary>Create the account (if this email has none)</summary>
          <label className="f">Full name<input name="full_name" /><Ar>الاسم الكامل</Ar></label>
          <label className="f">Temporary password <small>At least 10 characters</small><input name="password" type="text" minLength={10} autoComplete="off" /><Ar>كلمة مرور مؤقتة، عشرة أحرف على الأقل</Ar></label>
          <p className="small mut">Share the email and temporary password with them privately.</p>
        </details>
      )}
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : edit ? 'Save' : 'Add'}</button>
    </form>
  );
}
