'use client';
import Ar from '@/components/Ar';
import { useActionState, useMemo, useState } from 'react';
import { saveStaff } from '@/app/actions/staff';
import { STAFF_KINDS } from '@/lib/roles';
import { useT } from '@/components/LangCtx';
import { findText, matchFind } from '@/lib/find';

const ROLE_TAG = { teacher: ['Teacher', 'مدرس'], assistant: ['Science assistant', 'مساعد علمي'], manager: ['Admin assistant', 'مساعد إداري'], sales: ['Sales', 'مبيعات'], student: ['Student', 'طالب'] };

// Pick a registered account (search by email, name or student code), then the job.
// A teacher or science assistant can be given courses from any track and year at once.
export default function TeamForm({ subjects, accounts, edit }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveStaff, null);
  const [kind, setKind] = useState(edit ? (['assistant', 'manager', 'sales'].includes(edit.role) ? edit.role : 'teacher') : 'teacher');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null);
  const [isNew, setIsNew] = useState(false);
  const [ticked, setTicked] = useState(() => new Set(edit?.subjects || []));
  const science = STAFF_KINDS.find((k) => k.v === kind)?.science;

  const matches = useMemo(() => {
    if (!q.trim()) return [];
    return accounts.filter((a) => matchFind(findText(a.email, a.full_name, a.student_code, a.phone), q)).slice(0, 12);
  }, [q, accounts]);

  // courses grouped by track (MUST, Thanaweya Amma, 3rd prep, other universities), in that order
  const groups = [];
  for (const s of subjects) {
    let g = groups.find((x) => x.key === s.trackId);
    if (!g) groups.push(g = { key: s.trackId, name: s.uni, items: [] });
    g.items.push(s);
  }
  const toggle = (id) => setTicked((old) => { const n = new Set(old); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setGroup = (g, on) => setTicked((old) => { const n = new Set(old); g.items.forEach((s) => (on ? n.add(s.id) : n.delete(s.id))); return n; });
  const roleTag = (r) => t(...(ROLE_TAG[r] || ROLE_TAG.student));

  return (
    <form action={act} className="panel" key={edit?.id || 'new'}>
      <h2 style={{ marginTop: 0 }}>{edit ? `${t('Edit', 'تعديل')}: ${edit.full_name || edit.email}` : t('Add a team member', 'إضافة عضو للفريق')}</h2>
      {edit && <><input type="hidden" name="id" value={edit.id} /><p className="small mut" dir="ltr" style={{ margin: '0 0 8px' }}>{edit.email}</p></>}

      {!edit && !isNew && (
        <div className="f">
          <span style={{ fontWeight: 700 }}>{t('Account', 'الحساب')}</span>
          {picked ? (
            <div className="accpick on">
              <input type="hidden" name="account_id" value={picked.id} />
              <span><b>{picked.full_name || '—'}</b> <span className="tag">{roleTag(picked.role)}</span><br /><span className="small mut" dir="ltr">{picked.email}</span></span>
              <button type="button" className="btn sm ghost" style={{ color: 'var(--ink)' }} onClick={() => { setPicked(null); setQ(''); }}>{t('Change', 'تغيير')}</button>
            </div>
          ) : (
            <>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search by code, email, mobile or name', 'ابحث بالكود أو البريد أو الرقم أو الاسم')} autoComplete="off" />
              {q.trim() && (
                <div className="acclist">
                  {matches.map((a) => (
                    <button type="button" key={a.id} className="accrow" onClick={() => setPicked(a)}>
                      <span><b>{a.full_name || '—'}</b>{a.is_test && <span className="tag test">TEST</span>}<br /><span className="small mut" dir="ltr">{a.email}</span></span>
                      <span className="tag">{roleTag(a.role)}</span>
                    </button>
                  ))}
                  {!matches.length && <span className="small mut">{t('No registered account matches.', 'لا يوجد حساب مسجل بهذا البحث.')}</span>}
                </div>
              )}
              <span className="small mut">{t(`${accounts.length} registered accounts. Type a code, email, mobile or name to find one.`, `${accounts.length} حساب مسجل. اكتب الكود أو البريد أو الرقم أو الاسم للبحث.`)}</span>
            </>
          )}
          <button type="button" className="linkbtn small" onClick={() => { setIsNew(true); setPicked(null); }}>{t('The person has no account yet', 'الشخص ليس له حساب بعد')}</button>
        </div>
      )}

      {!edit && isNew && (
        <div className="box">
          <b>{t('New account', 'حساب جديد')}</b>
          <label className="f">{t('Email', 'البريد الإلكتروني')}<input name="email" type="email" dir="ltr" required /></label>
          <label className="f">{t('Full name', 'الاسم بالكامل')}<input name="full_name" required minLength={3} /><Ar>الاسم الكامل</Ar></label>
          <label className="f">{t('Temporary password', 'كلمة مرور مؤقتة')}{' '}<small>{t('At least 10 characters', '10 أحرف على الأقل')}</small><input name="password" type="text" minLength={10} required autoComplete="off" dir="ltr" /></label>
          <p className="small mut">{t('Share the email and temporary password with them privately.', 'أرسل البريد وكلمة المرور المؤقتة له بشكل خاص.')}</p>
          <button type="button" className="linkbtn small" onClick={() => setIsNew(false)}>{t('‹ Pick a registered account instead', '‹ اختر حسابًا مسجلًا بدلًا من ذلك')}</button>
        </div>
      )}

      <div className="f" style={{ fontWeight: 700 }}>{t('Role', 'الوظيفة')}
        <div className="opts">
          {STAFF_KINDS.filter((k) => !k.hidden || edit?.role === k.v).map((k) => (
            <label key={k.v}><input type="radio" name="kind" value={k.v} checked={kind === k.v} onChange={() => setKind(k.v)} /> {t(k.label, k.ar)}</label>
          ))}
        </div>
        <span className="small mut" style={{ fontWeight: 400 }}>{t('Their pages switch to this role the next time they open the site.', 'صفحاته تتحول لهذه الوظيفة من أول مرة يفتح فيها الموقع.')}</span>
      </div>

      {!science ? (
        <p className="small mut">{kind === 'manager' ? t('The admin assistant sees every page and can work in Sales (links, codes, visitor questions). Each change to students, courses or money waits for your approval on the Approvals page.', 'المساعد الإداري يرى كل الصفحات ويمكنه العمل في المبيعات (الروابط والأكواد وأسئلة الزوار). أي تغيير في الطلاب أو الكورسات أو الأموال ينتظر موافقتك في صفحة الموافقات.') : t('The sales team sees only the Sales page: share links, codes, groups, contacts, visitor questions and ideas. Nothing about students or courses.', 'فريق المبيعات يرى صفحة المبيعات فقط: روابط المشاركة والأكواد والمجموعات وجهات الاتصال وأسئلة الزوار والأفكار، ولا شيء عن الطلاب أو الكورسات.')}</p>
      ) : (
        <div className="f" style={{ fontWeight: 700 }}>{kind === 'assistant' ? t('Answers chats for', 'يرد على محادثات') : t('Courses (any tracks and years)', 'الكورسات (أي مسار وأي صف)')}
          <div className="unipick">
            {groups.map((g) => (
              <fieldset key={g.key} className="unibox">
                <legend>{g.name}</legend>
                <div className="checks">
                  {g.items.map((s) => (
                    <label key={s.id}><input type="checkbox" name="subjects" value={s.id} checked={ticked.has(s.id)} onChange={() => toggle(s.id)} /> {s.name}{s.scope && <small className="mut"> · {s.scope}</small>}{!s.published && <small className="mut"> · {t('hidden', 'مخفي')}</small>}</label>
                  ))}
                </div>
                {g.items.length > 1 && (
                  <span className="small" style={{ display: 'flex', gap: 10, fontWeight: 400 }}>
                    <button type="button" className="linkbtn" onClick={() => setGroup(g, true)}>{t('Tick all', 'تحديد الكل')}</button>
                    <button type="button" className="linkbtn" onClick={() => setGroup(g, false)}>{t('Clear', 'إلغاء')}</button>
                  </span>
                )}
              </fieldset>
            ))}
            {!groups.length && <span className="small mut">{t('No courses yet.', 'لا توجد كورسات بعد.')}</span>}
          </div>
          <span className="small mut" style={{ fontWeight: 400 }}>{t(`${ticked.size} selected. `, `تم اختيار ${ticked.size}. `)}{kind === 'assistant' ? t('No course selected means all courses.', 'عدم اختيار كورس يعني كل الكورسات.')
            : t('On sign-in they see only these courses, their tracks, and the students who have access to them.', 'عند الدخول يرى فقط هذه الكورسات ومساراتها والطلاب المتاح لهم.')}</span>
        </div>
      )}
      <label className="f">{t('Mobile', 'الهاتف')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="phone" type="tel" dir="ltr" defaultValue={edit?.phone || ''} placeholder="01xxxxxxxxx" /><Ar>رقم الهاتف</Ar></label>
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending || (!edit && !isNew && !picked)} style={{ width: '100%' }}>{pending ? t('Saving…', 'جارٍ الحفظ…') : edit ? t('Save', 'حفظ') : t('Add to the team', 'إضافة للفريق')}</button>
    </form>
  );
}
