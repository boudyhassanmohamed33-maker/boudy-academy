import Link from 'next/link';
import { requireGrader } from '@/lib/auth';
import { isTeacher } from '@/lib/roles';
import { scopeSubjects } from '@/lib/staff';
import { examState } from '@/lib/exams';
import NewExam from './NewExam';
import { getT } from '@/lib/lang';
import { trackName } from '@/lib/tracks';

export const dynamic = 'force-dynamic';

// Team: exams of the courses this person manages (the admin: every course)
export default async function StaffExams({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, user, profile } = await requireGrader();
  const edit = isTeacher(profile);
  const sp = await searchParams;
  const { data: subs } = await scopeSubjects(sb.from('subjects').select('id, name, universities(name, kind)').order('name'), sb, user, profile);
  const only = (subs || []).find((x) => x.id === sp?.subject);
  let q = sb.from('exams').select('id, title, subject_id, published, opens_at, closes_at, duration_min, anti_cheat, created_at, exam_questions(count), exam_attempts(status)').order('created_at', { ascending: false });
  if (only) q = q.eq('subject_id', only.id);
  const { data: exams } = await q;
  const lessonId = /^[0-9a-f-]{36}$/i.test(String(sp?.lesson || '')) ? sp.lesson : null;
  const { data: lesson } = only && lessonId ? await sb.from('lessons').select('id, title, subject_id').eq('id', lessonId).eq('subject_id', only.id).maybeSingle() : { data: null };
  const subjName = Object.fromEntries((subs || []).map((x) => [x.id, `${x.name} · ${trackName(x.universities, t) || ''}`]));
  const now = Date.now();
  return (
    <div className="band"><div className={edit ? 'wrap two' : 'wrap'}>
      <div>
        <h2>{t('Exams', 'الاختبارات')}{only ? `: ${only.name}` : ''}</h2>
        {only && <p><Link href="/staff/exams">{t('‹ All courses', '‹ كل الكورسات')}</Link></p>}
        {!exams?.length ? <div className="empty"><h3>{t('No exams yet', 'لا توجد اختبارات بعد')}</h3><p className="mut">{edit ? t('Create one with the form, then add the questions.', 'أنشئ اختبارًا من النموذج، ثم أضف الأسئلة.') : t('Exams of your courses show here when the teacher adds them.', 'تظهر هنا اختبارات كورساتك عندما يضيفها المدرس.')}</p></div> : (
          <div className="exlist">
            {exams.map((e) => {
              const st = examState(e, now);
              const toGrade = (e.exam_attempts || []).filter((a) => a.status === 'submitted').length;
              const done = (e.exam_attempts || []).filter((a) => a.status !== 'in_progress').length;
              return (
                <div className="exrow" key={e.id}>
                  <span>
                    <h3>{e.title}</h3>
                    <span className="small mut">{subjName[e.subject_id] || ''} · {e.exam_questions?.[0]?.count || 0} {t('questions', 'سؤال')}{e.duration_min ? ` · ${e.duration_min} ${t('min', 'دقيقة')}` : ''}</span>
                  </span>
                  <span className="meta">
                    <span className={`tag ${st.c}`}>{st.t}</span>
                    {e.anti_cheat && <span className="tag">{t('Anti-cheat on', 'منع الغش مفعّل')}</span>}
                    {toGrade > 0 && <span className="tag or">{toGrade} {t('to grade', 'للتصحيح')}</span>}
                    {edit && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/exams/${e.id}`}>{t('Edit', 'تعديل')}</Link>}
                    <Link className="btn sm dark" href={`/staff/exams/${e.id}/results`}>{t('Results', 'النتائج')} ({done})</Link>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {edit && <div>
        <NewExam subjects={(subs || []).map((x) => ({ id: x.id, label: subjName[x.id] }))} pick={only?.id || ''} lesson={lesson || null} />
      </div>}
    </div></div>
  );
}
