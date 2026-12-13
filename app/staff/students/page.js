import Link from 'next/link';
import { requireTeacher } from '@/lib/auth';
import { scopeSubjects } from '@/lib/staff';
import { setBlocked, setOverride } from '@/app/actions/staff';
import { paymentsEnabled } from '@/lib/site';
import EmailAccess from './EmailAccess';
import ConfirmButton from '@/components/Confirm';

// subject: locked (default) / may enter (lectures one by one) / every lecture
const SEG_SUBJECT = [['', 'مقفولة', 'l'], ['open', 'مفتوحة', 'o'], ['all', 'كل المحاضرات', 'o']];
const SEG_LESSON = [['open', 'مفتوحة', 'o'], ['locked', 'مقفولة', 'l']];
// with payments on: normal = by subscription
const SEG_PAID = [['', 'عادي', ''], ['all', 'مفتوح', 'o'], ['locked', 'مقفول', 'l']];
const SEG_LESSON_PAID = [['', 'عادي', ''], ['open', 'مفتوحة', 'o'], ['locked', 'مقفولة', 'l']];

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
  const { sb, user, profile } = await requireTeacher();
  const sp = await searchParams;
  const paid = paymentsEnabled();
  let mq = sb.from('subjects').select('id, name, lessons(id, title, position)').order('name');
  mq = await scopeSubjects(mq, sb, user, profile);
  const { data: mySubjects } = await mq;
  const term = String(sp?.q || '').trim().replace(/[%,()]/g, '');
  let q = sb.from('profiles').select('id, full_name, phone, email, blocked, university_id, universities(name)').eq('role', 'student').order('created_at', { ascending: false }).limit(40);
  if (term) q = q.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
  const { data: students } = await q;

  let detail = null;
  if (sp?.s) {
    const { data: st } = await sb.from('profiles').select('id, full_name, phone, email, blocked, university_id').eq('id', sp.s).eq('role', 'student').single();
    if (st) {
      let sq = sb.from('subjects').select('id, name, lessons(id, title, position, free_preview)').order('name');
      sq = await scopeSubjects(sq, sb, user, profile);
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
                  {s.blocked && <span className="tag bad">محظور</span>}
                  <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/students?s=${s.id}${term ? `&q=${encodeURIComponent(term)}` : ''}`}>تحكم</Link>
                </span>
              </div>
            </div>
          ))}
          {!students?.length && <p className="mut">مفيش طلبة بالبحث ده.</p>}
        </div>
      </div>
      <div>
        {!detail ? <p className="panel mut">{profile.role === 'admin' ? 'اختار طالب علشان تحظره أو تفتح وتقفل له مواد وحصص.' : 'اختار طالب علشان تفتح وتقفل له حصص موادك.'}</p> : (
          <div className="panel">
            <div className="top" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>{detail.st.full_name} <span className="small mut" dir="ltr">{detail.st.email} · {detail.st.phone}</span></h3>
              {profile.role === 'admin' ? (
                <form action={setBlocked}>
                  <input type="hidden" name="student_id" value={detail.st.id} />
                  <input type="hidden" name="blocked" value={detail.st.blocked ? 'false' : 'true'} />
                  {detail.st.blocked ? <button className="btn sm">فك الحظر</button>
                    : <ConfirmButton msg="حظر الطالب ده؟ مش هيقدر يفتح الموقع خالص لحد ما تفك الحظر.">🚫 حظر من الموقع</ConfirmButton>}
                </form>
              ) : detail.st.blocked ? <span className="tag bad">محظور</span> : null}
            </div>
            {paid ? <p className="small mut">«عادي» يعني حسب اشتراكه. «مفتوح» يفتحله من غير اشتراك. «مقفول» يقفل حتى لو مشترك.</p>
              : <p className="small mut">خطوتين: الأول افتح المادة («مفتوحة») علشان الطالب يدخلها، وبعدين افتح المحاضرات اللي عايزها واحدة واحدة، أو اختار «كل المحاضرات».</p>}
            {detail.subjects.map((s) => {
              const sOv = detail.ovs.find((o) => o.subject_id === s.id && !o.lesson_id)?.state;
              const subd = detail.subsc.find((x) => x.subject_id === s.id);
              const entered = sOv === 'open' || sOv === 'all' || (paid && subd && sOv !== 'locked');
              const lessonsSorted = (s.lessons || []).sort((a, b) => a.position - b.position);
              const lCur = (l) => {
                const o = detail.ovs.find((x) => x.lesson_id === l.id)?.state;
                if (paid) return o || '';
                return o || (sOv === 'all' || l.free_preview ? 'open' : 'locked');
              };
              const nOpen = lessonsSorted.filter((l) => lCur(l) === 'open').length;
              return (
                <details className="box" key={s.id} open={detail.subjects.length === 1}>
                  <summary>{s.name} {paid && subd ? <span className="tag ok">مشترك</span> : null}{' '}
                    {sOv === 'all' ? <span className="tag ok">كل المحاضرات</span>
                      : sOv === 'open' ? <span className="tag ok">مفتوحة · {nOpen} من {lessonsSorted.length} محاضرة</span>
                      : sOv === 'locked' ? <span className="tag bad">مقفولة</span> : null}</summary>
                  <div className="acc">
                    <div className="lrow"><b>المادة</b><Seg student={detail.st.id} subject={s.id} cur={sOv} opts={paid ? SEG_PAID : SEG_SUBJECT} /></div>
                    {!entered ? <p className="small mut">افتح المادة الأول علشان تفتح محاضراتها.</p>
                      : lessonsSorted.map((l, i) => (
                      <div className="lrow" key={l.id}><span>{i + 1}. {l.title}</span>
                        <Seg student={detail.st.id} subject={s.id} lesson={l.id} cur={lCur(l)} opts={paid ? SEG_LESSON_PAID : SEG_LESSON} /></div>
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
