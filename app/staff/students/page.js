import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { setBlocked, setOverride } from '@/app/actions/staff';
import { paymentsEnabled } from '@/lib/site';
import EmailAccess from './EmailAccess';

// with payments off, a subject is either opened by the teacher or locked (the default)
const SEG_PAID = [['', 'عادي', ''], ['open', 'مفتوح', 'o'], ['locked', 'مقفول', 'l']];
const SEG_SUBJECT = [['open', 'مفتوحة', 'o'], ['', 'مقفولة', 'l']];
const SEG_LESSON = [['', 'زي المادة', ''], ['open', 'مفتوحة', 'o'], ['locked', 'مقفولة', 'l']];

const Seg = ({ student, subject, lesson, cur, opts }) => {
  const now = opts === SEG_SUBJECT && cur === 'locked' ? '' : (cur || '');
  return (
  <span className="seg">
    {opts.map(([v, t, c]) => (
      <form action={setOverride} key={v} style={{ display: 'contents' }}>
        <input type="hidden" name="student_id" value={student} />
        <input type="hidden" name="subject_id" value={subject} />
        {lesson && <input type="hidden" name="lesson_id" value={lesson} />}
        <input type="hidden" name="state" value={v} />
        <button className={now === v ? `on ${c}` : ''} aria-pressed={now === v}>{t}</button>
      </form>
    ))}
  </span>
  );
};

export default async function Students({ searchParams }) {
  const { sb, user, profile } = await requireStaff();
  const sp = await searchParams;
  const paid = paymentsEnabled();
  let mq = sb.from('subjects').select('id, name, lessons(id, title, position)').order('name');
  if (profile.role !== 'admin') mq = mq.eq('teacher_id', user.id);
  const { data: mySubjects } = await mq;
  const term = String(sp?.q || '').trim().replace(/[%,()]/g, '');
  let q = sb.from('profiles').select('id, full_name, phone, email, blocked, university_id, universities(name)').eq('role', 'student').order('created_at', { ascending: false }).limit(40);
  if (term) q = q.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
  const { data: students } = await q;

  let detail = null;
  if (sp?.s) {
    const { data: st } = await sb.from('profiles').select('id, full_name, phone, email, blocked, university_id').eq('id', sp.s).eq('role', 'student').single();
    if (st) {
      let sq = sb.from('subjects').select('id, name, lessons(id, title, position)').order('name');
      if (profile.role !== 'admin') sq = sq.eq('teacher_id', user.id);
      const [{ data: subjects }, { data: ovs }, { data: subsc }] = await Promise.all([
        sq,
        sb.from('access_overrides').select('subject_id, lesson_id, state').eq('student_id', st.id),
        sb.from('subscriptions').select('subject_id, ends_at').eq('student_id', st.id).gte('ends_at', new Date().toISOString()),
      ]);
      detail = { st, subjects: subjects || [], ovs: ovs || [], subsc: subsc || [] };
    }
  }

  return (
    <div className="band"><div className="wrap two">
      <div>
        <h2>الطلبة</h2>
        <EmailAccess subjects={mySubjects || []} />
        <form className="row2" style={{ marginBottom: 14 }}>
          <input type="text" name="q" defaultValue={term} placeholder="دوّر بالاسم أو الإيميل أو الرقم" />
          <button className="btn sm dark">بحث</button>
        </form>
        <div className="cards">
          {(students || []).map((s) => (
            <div className={`stu ${s.blocked ? 'off' : ''}`} key={s.id}>
              <div className="top">
                <span><b>{s.full_name}</b> <span className="small mut" dir="ltr">{s.email}</span><br /><span className="small mut" dir="ltr">{s.phone}</span> · <span className="small mut">{s.universities?.name || 'من غير جامعة'}</span></span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {s.blocked && <span className="tag bad">موقوف</span>}
                  <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/students?s=${s.id}${term ? `&q=${encodeURIComponent(term)}` : ''}`}>تحكم</Link>
                </span>
              </div>
            </div>
          ))}
          {!students?.length && <p className="mut">مفيش طلبة بالبحث ده.</p>}
        </div>
      </div>
      <div>
        {!detail ? <p className="panel mut">اختار طالب علشان توقفه أو تفتح وتقفل له مواد وحصص.</p> : (
          <div className="panel">
            <div className="top" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>{detail.st.full_name} <span className="small mut" dir="ltr">{detail.st.email} · {detail.st.phone}</span></h3>
              <form action={setBlocked}>
                <input type="hidden" name="student_id" value={detail.st.id} />
                <input type="hidden" name="blocked" value={detail.st.blocked ? 'false' : 'true'} />
                <button className={detail.st.blocked ? 'btn sm' : 'btn sm del'}>{detail.st.blocked ? 'فك الإيقاف' : 'إيقاف الحساب'}</button>
              </form>
            </div>
            {paid ? <p className="small mut">«عادي» يعني حسب اشتراكه. «مفتوح» يفتحله من غير اشتراك. «مقفول» يقفل حتى لو مشترك.</p>
              : <p className="small mut">المادة مقفولة على أي طالب لحد ما تفتحها له. «زي المادة» يعني الحصة بتتفتح وتتقفل مع المادة، وتقدر تفتح أو تقفل حصة لوحدها.</p>}
            {detail.subjects.map((s) => {
              const sOv = detail.ovs.find((o) => o.subject_id === s.id && !o.lesson_id)?.state;
              const subd = detail.subsc.find((x) => x.subject_id === s.id);
              return (
                <details className="box" key={s.id}>
                  <summary>{s.name} {paid && subd ? <span className="tag ok">مشترك</span> : null} {sOv ? <span className={`tag ${sOv === 'open' ? 'ok' : 'bad'}`}>{sOv === 'open' ? 'مفتوحة' : 'مقفولة'}</span> : null}</summary>
                  <div className="acc">
                    <div className="lrow"><b>المادة كلها</b><Seg student={detail.st.id} subject={s.id} cur={sOv} opts={paid ? SEG_PAID : SEG_SUBJECT} /></div>
                    {(s.lessons || []).sort((a, b) => a.position - b.position).map((l, i) => (
                      <div className="lrow" key={l.id}><span>{i + 1}. {l.title}</span>
                        <Seg student={detail.st.id} subject={s.id} lesson={l.id} cur={detail.ovs.find((o) => o.lesson_id === l.id)?.state} opts={paid ? SEG_PAID : SEG_LESSON} /></div>
                    ))}
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </div>
    </div></div>
  );
}
