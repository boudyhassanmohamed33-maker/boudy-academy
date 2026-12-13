import Link from 'next/link';
import { requireGrader } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairoDate } from '@/lib/util';
import { markHomework } from '@/app/actions/submissions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Homework' };

const UUID = /^[0-9a-f-]{36}$/i;

// Homework hand-ins of the courses this person teaches (the database shows only those).
export default async function Submissions({ searchParams }) {
  const sp = await searchParams;
  const { sb } = await requireGrader();
  const { lang, t } = await getT();
  const all = sp?.show === 'all';
  const lesson = UUID.test(String(sp?.lesson || '')) ? sp.lesson : null;
  let q = sb.from('lesson_submissions')
    .select('id, body, files, status, mark, feedback, created_at, lessons(id, title), subjects(id, name), student:profiles!lesson_submissions_student_id_fkey(full_name, student_code)')
    .order('created_at', { ascending: !all }).limit(100);
  if (!all) q = q.eq('status', 'sent');
  if (lesson) q = q.eq('lesson_id', lesson);
  const { data: rows } = await q;
  const ST = { sent: t('New', 'جديد'), seen: t('Checked', 'تمت المراجعة'), returned: t('Returned', 'أُعيد') };
  const qs = (show) => `/staff/submissions?${new URLSearchParams({ ...(show ? { show } : {}), ...(lesson ? { lesson } : {}) })}`;
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <h2>{t('Homework hand-ins', 'تسليمات الواجب')}</h2>
      <div className="tabs" style={{ marginBottom: 12 }}>
        <Link className={all ? 'btn sm ghost' : 'btn sm'} style={all ? { color: 'var(--ink)', borderWidth: 1 } : undefined} href={qs('')}>{t('To check', 'للمراجعة')}</Link>
        <Link className={all ? 'btn sm' : 'btn sm ghost'} style={all ? undefined : { color: 'var(--ink)', borderWidth: 1 }} href={qs('all')}>{t('All', 'الكل')}</Link>
      </div>
      {!rows?.length ? <div className="empty"><h3>{t('Nothing to check', 'لا توجد تسليمات للمراجعة')}</h3></div> : (
        <div className="stack">
          {rows.map((s) => (
            <div className="panel" key={s.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span><b>{s.student?.full_name || t('Student', 'طالب')}</b>{s.student?.student_code ? <span className="mut small"> · {s.student.student_code}</span> : null}<br />
                  <span className="small mut">{s.subjects?.name} · {s.lessons?.title} · {cairoDate(s.created_at, lang)}</span></span>
                <span className={`tag ${s.status === 'sent' ? 'or' : 'openok'}`}>{ST[s.status]}</span>
              </div>
              {s.body && <p style={{ whiteSpace: 'pre-wrap' }}>{s.body}</p>}
              {!!s.files?.length && <p className="res">{s.files.map((_, i) => <a key={i} href={`/api/file/submission/${s.id}?i=${i}`} target="_blank" rel="noopener noreferrer">{t('File', 'ملف')} {i + 1}</a>)}</p>}
              <form action={markHomework} className="row2" style={{ alignItems: 'end' }}>
                <input type="hidden" name="id" value={s.id} />
                <label className="f">{t('Mark', 'الدرجة')}{' '}<small>{t('optional', 'اختياري')}</small><input name="mark" maxLength={40} defaultValue={s.mark || ''} placeholder="8/10" /></label>
                <label className="f">{t('Notes to the student', 'ملاحظات للطالب')}{' '}<small>{t('optional', 'اختياري')}</small><input name="feedback" maxLength={2000} defaultValue={s.feedback || ''} /></label>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className="btn sm" name="status" value="seen">{t('Mark as checked', 'تمت المراجعة')}</button>
                  <button className="btn sm dark" name="status" value="returned">{t('Return with notes', 'إعادة بملاحظات')}</button>
                </span>
              </form>
            </div>
          ))}
        </div>
      )}
    </div></div>
  );
}
