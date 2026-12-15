'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { saveActivity, aiDraft } from '@/app/actions/fun';
import { useT } from '@/components/LangCtx';
import { KIND_LABEL, LAB_LABEL, PLACE_LABEL, LABS } from '@/lib/fun';

// Add or edit one activity. a = the stored row (with its answer) when editing.
export default function ActivityForm({ lessonId, a = null, school = false, defPlace = 'after' }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveActivity, null);
  const ref = useRef(null);
  const d = a?.data || {};
  const [kind, setKind] = useState(KIND_LABEL[a?.kind] ? a.kind : 'quiz');
  const [place, setPlace] = useState(PLACE_LABEL[a?.place] ? a.place : (PLACE_LABEL[defPlace] ? defPlace : 'after'));
  useEffect(() => { if (st?.reset) ref.current?.reset(); }, [st]);
  const kinds = school ? ['quiz', 'truefalse', 'match', 'order', 'spell'] : ['quiz', 'truefalse', 'match', 'lab', 'order', 'spell'];
  const at = a?.at_sec || 0;
  return (
    <form ref={ref} action={act} className="workform funform">
      <input type="hidden" name="lesson_id" value={lessonId} />
      {a && <input type="hidden" name="id" value={a.id} />}
      <div className="f">{t('Kind', 'النوع')}
        <span className="seg">
          {kinds.map((k) => <label key={k} className={kind === k ? 'on' : ''}><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} disabled={!!a} />{t(...KIND_LABEL[k])}</label>)}
        </span>
        {a && <input type="hidden" name="kind" value={kind} />}
      </div>
      <div className="f">{t('When', 'التوقيت')}
        <span className="seg">
          {['before', 'during', 'after'].map((k) => <label key={k} className={place === k ? 'on' : ''}><input type="radio" name="place" value={k} checked={place === k} onChange={() => setPlace(k)} />{t(...PLACE_LABEL[k])}</label>)}
        </span>
      </div>
      {place === 'during' && (
        <div className="f">{t('Stop the video at (minutes : seconds)', 'إيقاف الفيديو عند (دقائق : ثوانٍ)')}
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }} dir="ltr">
            <input name="at_min" type="number" min="0" max="600" defaultValue={Math.floor(at / 60)} style={{ width: 80 }} /> :
            <input name="at_s" type="number" min="0" max="59" defaultValue={at % 60} style={{ width: 70 }} />
          </span>
          <span className="small mut">{t('Works with YouTube videos. With other videos the question shows under the video.', 'يعمل مع فيديوهات YouTube. مع الفيديوهات الأخرى يظهر السؤال أسفل الفيديو.')}</span>
        </div>
      )}
      <div className="row2">
        <label className="f">{t('Title (optional)', 'العنوان (اختياري)')}<input name="title" maxLength={160} defaultValue={a?.title || ''} /></label>
        <label className="f">{t('Streaks for a right first answer', 'الاستريكات للإجابة الصحيحة من أول مرة')}<input name="points" type="number" min="0" max="1000" defaultValue={a?.points ?? 10} dir="ltr" /></label>
      </div>

      {kind === 'quiz' && (
        <>
          <label className="f">{t('Question', 'السؤال')}<textarea name="q" rows={2} maxLength={400} defaultValue={d.q || ''} dir="auto" required /></label>
          <div className="f">{t('Choices (tick the right one)', 'الاختيارات (حدد الصحيحة)')}
            {[0, 1, 2, 3].map((i) => (
              <span key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                <input type="radio" name="answer" value={i} defaultChecked={(d.answer ?? 0) === i} aria-label={t('Right answer', 'الإجابة الصحيحة')} />
                <input name={`opt${i}`} maxLength={160} defaultValue={d.options?.[i] || ''} dir="auto" placeholder={`${t('Choice', 'اختيار')} ${i + 1}`} />
              </span>
            ))}
          </div>
        </>
      )}
      {kind === 'truefalse' && (
        <>
          <label className="f">{t('Sentence', 'العبارة')}<textarea name="q" rows={2} maxLength={400} defaultValue={d.q || ''} dir="auto" required /></label>
          <div className="f">{t('The right answer', 'الإجابة الصحيحة')}
            <span className="seg">
              <label><input type="radio" name="answer" value="true" defaultChecked={d.answer !== false} />{t('True', 'صح')}</label>
              <label><input type="radio" name="answer" value="false" defaultChecked={d.answer === false} />{t('False', 'خطأ')}</label>
            </span>
          </div>
        </>
      )}
      {kind === 'match' && (
        <label className="f">{t('Pairs, one per line: item = its pair (2 to 8)', 'الأزواج، كل زوج في سطر: العنصر = ما يناسبه (من 2 إلى 8)')}
          <textarea name="pairs" rows={5} dir="auto" required defaultValue={(d.pairs || []).map((p) => `${p[0]} = ${p[1]}`).join('\n')} placeholder={'apple = تفاحة\nbook = كتاب'} /></label>
      )}
      {kind === 'order' && (
        <>
          <label className="f">{t('The correct sentence (students get the words mixed)', 'الجملة الصحيحة (يحصل الطالب على كلماتها مبعثرة)')}<input name="sentence" maxLength={200} defaultValue={d.sentence || ''} dir="auto" required placeholder="She goes to school every day" /></label>
          <label className="f">{t('Hint (optional)', 'تلميح (اختياري)')}<input name="hint" maxLength={200} defaultValue={d.hint || ''} dir="auto" /></label>
        </>
      )}
      {kind === 'spell' && (
        <>
          <label className="f">{t('The word', 'الكلمة')}<input name="word" maxLength={40} defaultValue={d.word || ''} dir="ltr" required placeholder="beautiful" /></label>
          <label className="f">{t('Hint (meaning or sentence)', 'تلميح (المعنى أو جملة)')}<input name="hint" maxLength={200} defaultValue={d.hint || ''} dir="auto" placeholder="جميل" /></label>
        </>
      )}
      {kind === 'lab' && (
        <>
          <label className="f">{t('Lab', 'المعمل')}
            <select name="lab" defaultValue={d.lab || 'control'}>{LABS.map((k) => <option key={k} value={k}>{t(...LAB_LABEL[k])}</option>)}</select></label>
          <label className="f">{t('What should the student try? (optional)', 'ماذا يجرب الطالب؟ (اختياري)')}<textarea name="note" rows={2} maxLength={400} defaultValue={d.note || ''} dir="auto" /></label>
        </>
      )}
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="live" defaultChecked={a ? a.live : true} />{t('Show to students', 'إظهار للطلاب')}</label>
      {st && (st.error || st.ok) && <p className={st.error ? 'err' : 'okmsg'} style={{ margin: '6px 0' }}>{st.error || st.ok}</p>}
      <button className="btn sm" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : a ? t('Save changes', 'حفظ التعديلات') : t('Add activity', 'إضافة النشاط')}</button>
    </form>
  );
}

// Draft questions with AI (shown only when the admin added the Gemini key)
export function AiDraft({ lessonId }) {
  const t = useT();
  const [st, act, pending] = useActionState(aiDraft, null);
  return (
    <form action={act} className="workform">
      <input type="hidden" name="lesson_id" value={lessonId} />
      <label className="f">{t('What does the lesson explain? (a few lines)', 'ماذا يشرح الدرس؟ (بضعة أسطر)')}<textarea name="topic" rows={3} maxLength={1500} dir="auto" required /></label>
      <div className="row2">
        <label className="f">{t('How many questions', 'عدد الأسئلة')}<select name="n" defaultValue="3">{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="f">{t('Language', 'اللغة')}<select name="qlang" defaultValue="en"><option value="en">English</option><option value="ar">العربية</option></select></label>
      </div>
      {st && (st.error || st.ok) && <p className={st.error ? 'err' : 'okmsg'} style={{ margin: '6px 0' }}>{st.error || st.ok}</p>}
      <button className="btn sm dark" disabled={pending}>{pending ? t('Writing…', 'جارٍ الكتابة…') : t('Draft questions with AI', 'اكتب أسئلة بالذكاء الاصطناعي')}</button>
    </form>
  );
}
