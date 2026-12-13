'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { saveLesson } from '@/app/actions/staff';
import { FileField, VideoLink, VideoUpload } from '@/components/Uploaders';
import { parseVideoUrl, PROVIDER_NAME } from '@/lib/video';
import { fmtT } from '@/lib/util';

const STEPS = ['Course', 'Title', 'Video', 'Files', 'Save'];

// Add / edit a lesson in 5 short steps. Every field stays in the form, only one step shows at a time.
export default function LessonWizard({ subjects, presetSubject, lesson, links, bunny }) {
  const [st, act, pending] = useActionState(saveLesson, null);
  const editing = !!lesson;
  const [step, setStep] = useState(editing ? 1 : presetSubject ? 1 : 0);
  const [subject, setSubject] = useState(lesson?.subject_id || presetSubject || (subjects.length === 1 ? subjects[0].id : ''));
  const [title, setTitle] = useState(lesson?.title || '');
  const [video, setVideo] = useState(links?.video_url || '');
  const [bunnyId, setBunnyId] = useState('');
  const [min, setMin] = useState(lesson?.duration_min ? String(lesson.duration_min) : '');
  const v = parseVideoUrl(video);
  const videoOk = !!v || !!bunnyId || (editing && !video && (lesson?.bunny_video_id || false));
  const canNext = [!!subject, title.trim().length > 1, videoOk, true, true][step];
  const subj = subjects.find((s) => s.id === subject);
  const chaptersText = (lesson?.chapters || []).map((c) => `${fmtT(c.t)} ${c.title}`).join('\n');

  return (
    <form action={act} className="wiz">
      {editing && <input type="hidden" name="id" value={lesson.id} />}
      <input type="hidden" name="subject_id" value={subject} />
      <div className="dots" aria-label="Steps">
        {STEPS.map((t, i) => <span key={t} className={i === step ? 'on' : i < step ? 'done' : ''}>{i + 1}. {t}</span>)}
      </div>

      <div className="panel" hidden={step !== 0}>
        <h3>Course</h3>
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
        <h3>Lesson title</h3>
        <label className="f">Title<input name="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Gauss's law" /><Ar>عنوان المحاضرة</Ar></label>
        <label className="f">Short description <small>optional</small><input name="description" defaultValue={lesson?.description || ''} /><Ar>وصف قصير (اختياري)</Ar></label>
      </div>

      <div className="panel" hidden={step !== 2}>
        <h3>Lesson video</h3>
        <VideoLink name="video_url" label="Video link" defaultValue={links?.video_url || ''} onChange={setVideo}
          hint="YouTube (unlisted) or Google Drive." />
        {bunny && !v && (
          <details className="box"><summary>Or upload to Bunny</summary>
            <VideoUpload name="bunny_video_id" label="Video file" title={title} onMeta={(m) => setMin(String(m.minutes))} onDone={setBunnyId} />
          </details>
        )}
        {editing && !video && lesson?.bunny_video_id && <p className="small mut">This lesson already has a Bunny video.</p>}
      </div>

      <div className="panel" hidden={step !== 3}>
        <h3>Files <span className="small mut">(optional)</span></h3>
        <FileField urlName="pdf_url" pathName="pdf_path" label="Lesson PDF link" folder={subject || 'misc'} defaultUrl={links?.pdf_url || ''} hasFile={!!lesson?.pdf_path} />
        <FileField urlName="solution_pdf_url" pathName="solution_path" label="Solution PDF link" folder={subject || 'misc'} defaultUrl={links?.solution_pdf_url || ''} hasFile={!!lesson?.solution_path} />
        <VideoLink name="solution_url" label="Solution video link" defaultValue={links?.solution_url || ''} />
      </div>

      <div className="panel" hidden={step !== 4}>
        <h3>Review & save</h3>
        <div className="sumry">
          <span>📚 {subj?.name || '—'}</span>
          <span>🎬 {title || '—'}</span>
          <span>▶ {v ? `${PROVIDER_NAME[v.provider]} link` : bunnyId || lesson?.bunny_video_id ? 'Bunny video' : '—'}</span>
        </div>
        <details className="box">
          <summary>Extras</summary>
          <label className="f">Duration (minutes)<input type="number" name="duration_min" min="0" value={min} onChange={(e) => setMin(e.target.value)} /></label>
          <label className="f">Chapters <small>one per line: time then title (YouTube only)</small>
            <textarea name="chapters" dir="auto" defaultValue={chaptersText} placeholder={'0:00 Introduction\n0:35 Examples\n1:50 Problems'} />
          </label>
          <label className="opts"><label><input type="checkbox" name="free_preview" defaultChecked={lesson?.free_preview} /> Free preview for everyone</label></label>
        </details>
        {st?.error && <p className="err">{st.error}</p>}
        <button className="btn big" disabled={pending || !subject || !title || !videoOk} style={{ width: '100%' }}>{pending ? 'Saving…' : editing ? 'Save changes' : 'Save lesson'}</button>
      </div>

      <div className="wnav">
        {step > 0 ? <button type="button" className="btn ghost" style={{ color: 'var(--ink)' }} onClick={() => setStep(step - 1)}>‹ Back</button> : <span />}
        {step < 4 && <button type="button" className="btn" disabled={!canNext} onClick={() => setStep(step + 1)}>Next ›</button>}
      </div>
    </form>
  );
}
