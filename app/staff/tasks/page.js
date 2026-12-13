import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { setLessonLink } from '@/app/actions/manage';
import ActForm from '@/components/ActForm';
import { getT } from '@/lib/lang';
import { trackName } from '@/lib/tracks';
import { fmtEGP } from '@/lib/util';

export const dynamic = 'force-dynamic';

const NONE = '00000000-0000-0000-0000-000000000000';

// An assistant's jobs that the admin switched on: lesson PDFs, homework solution videos, grading essays.
export default async function MyTasks({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, user, profile } = await requireStaff();
  if (profile.role !== 'assistant') notFound();
  const sp = await searchParams;
  const { data: perms } = await sb.from('staff_permissions').select('can_upload_pdf, can_upload_video, can_grade').eq('staff_id', user.id).maybeSingle();
  const pdf = !!perms?.can_upload_pdf, video = !!perms?.can_upload_video, grade = !!perms?.can_grade;
  if (!pdf && !video && !grade) {
    return <div className="band"><div className="wrap"><h2>{t('My tasks', 'مهامي')}</h2><div className="empty"><h3>{t('Nothing switched on yet', 'لم يتم تفعيل أي مهمة بعد')}</h3><p className="mut">{t('The admin turns on what you can do (lesson PDFs, solution videos, grading).', 'المدير هو من يفعّل المهام المتاحة لك (ملفات PDF للدروس، فيديوهات الحل، التصحيح).')}</p></div></div></div>;
  }
  const { data: mine } = await sb.from('staff_subjects').select('subject_id').eq('staff_id', user.id);
  const ids = (mine || []).map((x) => x.subject_id);
  const { data: subs } = await sb.from('subjects').select('id, name, universities(name, kind)').in('id', ids.length ? ids : [NONE]).order('name');
  const pick = (subs || []).find((s) => s.id === sp?.subject) || subs?.[0];
  const [{ data: lessons }, { data: links }] = pick && (pdf || video)
    ? await Promise.all([
      sb.from('lessons').select('id, position, title').eq('subject_id', pick.id).order('position'),
      sb.from('lesson_videos').select('lesson_id, pdf_url, solution_url, solution_pdf_url, lessons!inner(subject_id)').eq('lessons.subject_id', pick.id),
    ])
    : [{ data: [] }, { data: [] }];
  const cur = Object.fromEntries((links || []).map((l) => [l.lesson_id, l]));
  const { data: ups } = (pdf || video)
    ? await sb.from('assistant_uploads').select('id, field, status, bonus, note, created_at, decided_at, lessons(title), subjects(name)').eq('staff_id', user.id).order('created_at', { ascending: false }).limit(40)
    : { data: [] };
  const kindName = (f) => (f === 'video' ? t('Solution video', 'فيديو حل') : f === 'solpdf' ? t('Solution PDF', 'PDF حل') : t('Lecture PDF', 'PDF محاضرة'));
  const day = (d) => new Date(d).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' });
  const place = (s) => (trackName(s.universities, t) || '');
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
      <h2>{t('My tasks', 'مهامي')}</h2>
      <p className="small mut">
        {t('Switched on for you:', 'المفعّل لك:')}{' '}{[pdf && t('lecture PDFs and solution PDFs', 'ملفات PDF للمحاضرات والحلول'), video && t('section and homework solution videos', 'فيديوهات حل السكشن والواجب'), grade && t('grading essays', 'تصحيح الإجابات المقالية')].filter(Boolean).join(lang === 'ar' ? '، ' : ', ')}.
        {(pdf || video) && <>{' '}{t('Each new link you add goes to the admin for review, and he may write you a bonus for it.', 'كل رابط جديد تضيفه يراجعه المدير، وقد يكتب لك مكافأة عليه.')}</>}
        {grade && <>{' '}{t('Essays to mark are in', 'الإجابات المقالية المطلوب تصحيحها في')}{' '}<Link href="/staff/exams">{t('Exams', 'الاختبارات')}</Link>.</>}
      </p>
      {!subs?.length ? <div className="empty"><h3>{t('No courses assigned', 'لا توجد كورسات مسندة')}</h3><p className="mut">{t('The admin adds you to a course from the Team page.', 'المدير يضيفك إلى كورس من صفحة الفريق.')}</p></div> : (
        <>
          <div className="chips" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0 16px' }}>
            {subs.map((s) => (
              <Link key={s.id} href={`/staff/tasks?subject=${s.id}`} className={`btn sm ${s.id === pick?.id ? 'dark' : 'ghost'}`} style={s.id === pick?.id ? undefined : { color: 'var(--ink)' }}>{s.name} · {place(s)}</Link>
            ))}
          </div>
          {(pdf || video) && (
            <>
              <div className="panel small" style={{ marginBottom: 14 }}>
                {pdf && <p style={{ margin: '0 0 6px' }}><b>{t('Lecture or solution PDF:', 'ملف PDF للمحاضرة أو للحل:')}</b>{' '}{t('upload the file to Google Drive, set sharing to "Anyone with the link", then paste the link here.', 'ارفع الملف على Google Drive، واجعل المشاركة «أي شخص لديه الرابط»، ثم الصق الرابط هنا.')}</p>}
                {video && <p style={{ margin: 0 }}><b>{t('Solution video:', 'فيديو الحل:')}</b>{' '}{t('upload it to YouTube as', 'ارفعه على يوتيوب كـ')}{' '}<b>{t('Unlisted', 'غير مدرج (Unlisted)')}</b>{' '}{t('(not Public, not Private), then paste the YouTube link here.', '(ليس عامًا ولا خاصًا)، ثم الصق رابط يوتيوب هنا.')}</p>}
              </div>
              {!lessons?.length ? <p className="mut">{t('This course has no lessons yet.', 'لا توجد دروس في هذا الكورس بعد.')}</p> : (
                <div style={{ display: 'grid', gap: 12 }}>
                  {lessons.map((l) => (
                    <div className="panel" key={l.id}>
                      <h3 style={{ margin: '0 0 8px' }}>{l.position}. {l.title}</h3>
                      <div className="row2">
                        {pdf && (
                          <ActForm action={setLessonLink} submit={t('Save PDF link', 'حفظ رابط PDF')}>
                            <input type="hidden" name="lesson_id" value={l.id} /><input type="hidden" name="field" value="pdf" />
                            <label className="f">{t('Lecture PDF (Google Drive link)', 'PDF المحاضرة (رابط Google Drive)')}
                              <input name="url" defaultValue={cur[l.id]?.pdf_url || ''} placeholder="https://drive.google.com/file/d/…" dir="ltr" maxLength={500} />
                            </label>
                          </ActForm>
                        )}
                        {pdf && (
                          <ActForm action={setLessonLink} submit={t('Save solution PDF link', 'حفظ رابط PDF الحل')}>
                            <input type="hidden" name="lesson_id" value={l.id} /><input type="hidden" name="field" value="solpdf" />
                            <label className="f">{t('Solution PDF (Google Drive link)', 'PDF الحل (رابط Google Drive)')}
                              <input name="url" defaultValue={cur[l.id]?.solution_pdf_url || ''} placeholder="https://drive.google.com/file/d/…" dir="ltr" maxLength={500} />
                            </label>
                          </ActForm>
                        )}
                        {video && (
                          <ActForm action={setLessonLink} submit={t('Save video link', 'حفظ رابط الفيديو')}>
                            <input type="hidden" name="lesson_id" value={l.id} /><input type="hidden" name="field" value="video" />
                            <label className="f">{t('Section or homework solution video (YouTube, Unlisted)', 'فيديو حل السكشن أو الواجب (يوتيوب، غير مدرج)')}
                              <input name="url" defaultValue={cur[l.id]?.solution_url || ''} placeholder="https://youtu.be/…" dir="ltr" maxLength={500} />
                            </label>
                          </ActForm>
                        )}
                      </div>
                      <p className="small mut" style={{ margin: '6px 0 0' }}>{t('Leave a box empty and save to remove that link.', 'اترك الخانة فارغة واحفظ لحذف ذلك الرابط.')}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
      {(pdf || video) && (
        <div style={{ marginTop: 24 }}>
          <h3>{t('My uploads and bonuses', 'ما رفعته والمكافآت')}</h3>
          {!ups?.length ? <p className="mut small">{t('Nothing yet. Links you add above show here with the admin\'s review.', 'لا يوجد شيء بعد. الروابط التي تضيفها بالأعلى تظهر هنا مع مراجعة المدير.')}</p> : (
            <div className="tablewrap"><table className="acct">
              <thead><tr><th>{t('Date', 'التاريخ')}</th><th>{t('Course', 'الكورس')}</th><th>{t('Lecture', 'المحاضرة')}</th><th>{t('Type', 'النوع')}</th><th>{t('Review', 'المراجعة')}</th></tr></thead>
              <tbody>
                {ups.map((u) => (
                  <tr key={u.id}>
                    <td>{day(u.created_at)}</td>
                    <td>{u.subjects?.name || ''}</td>
                    <td>{u.lessons?.title || ''}</td>
                    <td>{kindName(u.field)}</td>
                    <td>
                      {u.status === 'waiting' && <span className="tag">{t('Waiting for review', 'بانتظار المراجعة')}</span>}
                      {u.status === 'rewarded' && <span className="tag ok"><b>{t('Bonus', 'مكافأة')} + {fmtEGP(u.bonus, lang)}</b></span>}
                      {u.status === 'no_bonus' && <span className="tag">{t('Reviewed, no bonus', 'تمت المراجعة بدون مكافأة')}</span>}
                      {u.note && <div className="small mut">{u.note}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>
      )}
    </div></div>
  );
}
