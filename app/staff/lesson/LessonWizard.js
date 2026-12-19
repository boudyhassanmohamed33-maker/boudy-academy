'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { saveLesson } from '@/app/actions/staff';
import { FileField, VideoLink, VideoUpload } from '@/components/Uploaders';
import { parseVideoUrl, PROVIDER_NAME } from '@/lib/video';
import { fmtT } from '@/lib/util';
import { useT } from '@/components/LangCtx';
import { PriceInputs } from '@/app/staff/content/ReviewEditForm';

const STEPS = [['Course', 'الكورس'], ['Title', 'العنوان'], ['Video', 'الفيديو'], ['Files', 'الملفات'], ['Save', 'الحفظ']];

// Add / edit a lesson in 5 short steps. Every field stays in the form, only one step shows at a time.
export default function LessonWizard({ subjects, presetSubject, lesson, links, bunny, upload = false }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveLesson, null);
  const editing = !!lesson;
  const [step, setStep] = useState(editing ? 1 : presetSubject ? 1 : 0);
  const [subject, setSubject] = useState(lesson?.subject_id || presetSubject || (subjects.length === 1 ? subjects[0].id : ''));
  const [title, setTitle] = useState(lesson?.title || '');
  const [video, setVideo] = useState(links?.video_url || '');
  const [bunnyId, setBunnyId] = useState('');
  const [min, setMin] = useState(lesson?.duration_min ? String(lesson.duration_min) : '');
  const v = parseVideoUrl(video);
  // the video is optional: a lecture can be only sheets, or have several videos added later
  const canNext = [!!subject, title.trim().length > 1, true, true, true][step];
  const subj = subjects.find((s) => s.id === subject);
  const chaptersText = (lesson?.chapters || []).map((c) => `${fmtT(c.t)} ${c.title}`).join('\n');

  return (
    <form action={act} className="wiz">
      {editing && <input type="hidden" name="id" value={lesson.id} />}
      <input type="hidden" name="subject_id" value={subject} />
      <div className="dots" aria-label={t('Steps', 'الخطوات')}>
        {STEPS.map((x, i) => <span key={x[0]} className={i === step ? 'on' : i < step ? 'done' : ''}>{i + 1}. {t(x[0], x[1])}</span>)}
      </div>

      <div className="panel" hidden={step !== 0}>
        <h3>{t('Course', 'الكورس')}</h3>
        <div className="pick">
          {subjects.map((s) => (
            <button type="button" key={s.id} className={subject === s.id ? 'on' : ''} onClick={() => { setSubject(s.id); setStep(1); }}>
              <span className="tag" style={{ background: s.color, color: '#fff', borderColor: s.color }}>📚</span>
              <span>{s.name}<br /><span className="small mut">{s.universities?.name}</span></span>
            </button>
          ))}
        </div>
      </div>

      <div className="panel" hidden={step !== 1}>
        <h3>{t('Lesson title', 'عنوان الدرس')}</h3>
        <label className="f">{t('Title', 'العنوان')}<input name="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('e.g. Gauss\'s law', 'مثال: قانون جاوس')} /><Ar>عنوان المحاضرة</Ar></label>
        <label className="f">{t('Short description', 'وصف مختصر')}{' '}<small>{t('optional', 'اختياري')}</small><input name="description" defaultValue={lesson?.description || ''} /><Ar>وصف قصير (اختياري)</Ar></label>
      </div>

      <div className="panel" hidden={step !== 2}>
        <h3>{t('Lesson video', 'فيديو الدرس')}{' '}<span className="small mut">{t('(optional)', '(اختياري)')}</span></h3>
        <p className="small mut">{t('No video? Leave it empty. You can add more videos and sheets on the lecture page after saving.', 'لا يوجد فيديو؟ اتركه فارغًا. يمكنك إضافة فيديوهات وشيتات أخرى من صفحة المحاضرة بعد الحفظ.')}</p>
        <VideoLink name="video_url" label={t('Video link', 'رابط الفيديو')} defaultValue={links?.video_url || ''} onChange={setVideo}
          hint="YouTube (unlisted) or Google Drive." />
        {bunny && !v && (
          <details className="box"><summary>{t('Or upload to Bunny', 'أو ارفع إلى Bunny')}</summary>
            <VideoUpload name="bunny_video_id" label={t('Video file', 'ملف الفيديو')} title={title} onMeta={(m) => setMin(String(m.minutes))} onDone={setBunnyId} />
          </details>
        )}
        {editing && !video && lesson?.bunny_video_id && <p className="small mut">{t('This lesson already has a Bunny video.', 'هذا الدرس له فيديو على Bunny بالفعل.')}</p>}
      </div>

      <div className="panel" hidden={step !== 3}>
        <h3>{t('Files', 'الملفات')}{' '}<span className="small mut">{t('(optional)', '(اختياري)')}</span></h3>
        <FileField urlName="pdf_url" pathName="pdf_path" label={t('Lesson PDF link', 'رابط PDF الدرس')} folder={subject || 'misc'} defaultUrl={links?.pdf_url || ''} hasFile={!!lesson?.pdf_path} upload={upload} />
        <FileField urlName="solution_pdf_url" pathName="solution_path" label={t('Solution PDF link', 'رابط PDF الحل')} folder={subject || 'misc'} defaultUrl={links?.solution_pdf_url || ''} hasFile={!!lesson?.solution_path} upload={upload} />
        <VideoLink name="solution_url" label={t('Solution video link', 'رابط فيديو الحل')} defaultValue={links?.solution_url || ''} />
      </div>

      <div className="panel" hidden={step !== 4}>
        <h3>{t('Review & save', 'مراجعة وحفظ')}</h3>
        <div className="sumry">
          <span>📚 {subj?.name || '—'}</span>
          <span>🎬 {title || '—'}</span>
          <span>▶ {v ? `${t('Link:', 'رابط:')} ${PROVIDER_NAME[v.provider]}` : bunnyId || lesson?.bunny_video_id ? t('Bunny video', 'فيديو Bunny') : '—'}</span>
        </div>
        <details className="box">
          <summary>{t('Extras', 'إضافات')}</summary>
          <label className="f">{t('Duration (minutes)', 'المدة (بالدقائق)')}<input type="number" name="duration_min" min="0" value={min} onChange={(e) => setMin(e.target.value)} /></label>
          <label className="f">{t('Chapters', 'الفصول')}{' '}<small>{t('one per line: time then title (YouTube only)', 'واحد في كل سطر: الوقت ثم العنوان (يوتيوب فقط)')}</small>
            <textarea name="chapters" dir="auto" defaultValue={chaptersText} placeholder={'0:00 Introduction\n0:35 Examples\n1:50 Problems'} />
          </label>
          <PriceInputs x={lesson} />
          <label className="opts"><label><input type="checkbox" name="free_preview" defaultChecked={lesson?.free_preview} />{' '}{t('Free preview for everyone', 'معاينة مجانية للجميع')}</label></label>
        </details>
        {st?.error && <p className="err">{st.error}</p>}
        <button className="btn big" disabled={pending || !subject || !title} style={{ width: '100%' }}>{pending ? t('Saving…', 'جارٍ الحفظ…') : editing ? t('Save changes', 'حفظ التغييرات') : t('Save lesson', 'حفظ الدرس')}</button>
      </div>

      <div className="wnav">
        {step > 0 ? <button type="button" className="btn ghost" style={{ color: 'var(--ink)' }} onClick={() => setStep(step - 1)}>{t('‹ Back', '‹ رجوع')}</button> : <span />}
        {step < 4 && <button type="button" className="btn" disabled={!canNext} onClick={() => setStep(step + 1)}>{t('Next ›', 'التالي ›')}</button>}
      </div>
    </form>
  );
}
