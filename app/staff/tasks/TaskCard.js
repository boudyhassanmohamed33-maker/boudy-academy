'use client';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { finishTask } from '@/app/actions/tasks';
import { Confetti } from '@/components/RequestButton';
import { useT } from '@/components/LangCtx';

const MAX = 25 * 1024 * 1024;
const OK_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/zip', 'application/x-zip-compressed',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];

// One open task for the person it was given to: the hand-in box (a link or a file), short steps under it,
// and "Done", which the database checks before the task moves to the finished list.
export default function TaskCard({ task, when }) {
  const t = useT();
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [file, setFile] = useState(null);
  const [pct, setPct] = useState(null);
  const [err, setErr] = useState('');
  const [party, setParty] = useState(null);
  const [pending, start] = useTransition();
  const input = useRef(null);
  const steps = task.proof === 'file'
    ? t('Press "Choose file", pick the PDF or file (up to 25 MB), wait until it shows ✓, then press Done.', 'اضغط «اختيار ملف»، اختر ملف PDF أو الملف المطلوب (حتى 25 ميجابايت)، انتظر علامة ✓ ثم اضغط «تم».')
    : task.proof === 'none'
      ? t('Do the task, then press Done.', 'نفّذ المهمة ثم اضغط «تم».')
      : task.lesson_field === 'video'
        ? t('Upload the video to YouTube as "Unlisted" (not Public, not Private), copy its link, paste it here, then press Done.', 'ارفع الفيديو على يوتيوب «غير مدرج Unlisted» (ليس عامًا ولا خاصًا)، انسخ الرابط والصقه هنا، ثم اضغط «تم».')
        : task.lesson_field === 'pdf' || task.lesson_field === 'solpdf'
          ? t('Upload the PDF to Google Drive, Share → "Anyone with the link", copy the link, paste it here, then press Done.', 'ارفع ملف PDF على Google Drive، ثم مشاركة ← «أي شخص لديه الرابط»، انسخ الرابط والصقه هنا، ثم اضغط «تم».')
          : t('Paste the link (Google Drive, YouTube or any link that starts with https://), then press Done.', 'الصق الرابط (Google Drive أو يوتيوب أو أي رابط يبدأ بـ https://)، ثم اضغط «تم».');

  const pickFile = (e) => {
    const f = e.target.files?.[0];
    setErr('');
    if (!f) return;
    if (f.size > MAX) { setErr(t('The file is larger than 25 MB.', 'حجم الملف أكبر من 25 ميجابايت.')); e.target.value = ''; return; }
    if (!OK_TYPES.includes(f.type)) { setErr(t('Choose a PDF, picture, Word, PowerPoint, Excel or ZIP file.', 'اختر ملف PDF أو صورة أو Word أو PowerPoint أو Excel أو ZIP.')); e.target.value = ''; return; }
    setFile(f);
  };

  const done = () => start(async () => {
    setErr('');
    let path = null, name = null;
    if (task.proof === 'link' && !/^https:\/\/\S+$/.test(url.trim())) { setErr(t('Paste a link that starts with https://', 'الصق رابطًا يبدأ بـ https://')); return; }
    if (task.proof === 'file') {
      if (!file) { setErr(t('Choose the file first.', 'اختر الملف أولًا.')); return; }
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
      path = `${task.id}/${crypto.randomUUID()}.${ext}`;
      name = file.name.slice(0, 200);
      setPct(1);
      const { error } = await supabaseBrowser().storage.from('task-files').upload(path, file, { contentType: file.type, upsert: false });
      if (error) { setPct(null); setErr(t('The file could not be uploaded. Please try again.', 'تعذر رفع الملف، حاول مرة أخرى.')); return; }
      setPct(100);
    }
    const r = await finishTask(task.id, task.proof === 'link' ? url.trim() : null, path, name).catch(() => ({ error: 'net' }));
    if (!r?.ok) {
      setPct(null);
      setErr(r?.error === 'link' ? t('This link is not accepted. Paste the full link that starts with https://', 'الرابط غير مقبول. الصق الرابط كاملًا ويبدأ بـ https://')
        : r?.error === 'file' ? t('The file was not found. Choose it again and press Done.', 'لم يتم العثور على الملف. اختره مرة أخرى واضغط «تم».')
          : r?.error === 'done' ? t('This task is already done.', 'هذه المهمة تمت بالفعل.')
            : t('Could not finish the task. Please try again.', 'تعذر إنهاء المهمة، حاول مرة أخرى.'));
      return;
    }
    setParty({ amount: r.amount });
    setTimeout(() => router.refresh(), 2200);
  });

  if (party) {
    return (
      <div className="taskcard done" role="status">
        <Confetti />
        <h3 style={{ margin: 0 }}>🎉 {t('Well done! Task finished', 'أحسنت! تم إنجاز المهمة')}</h3>
        <p className="small mut" style={{ margin: '4px 0 0' }}>{task.title}{party.amount > 0 ? ` · ${t('Amount added to your balance', 'أضيف المبلغ إلى مستحقاتك')}` : ''}</p>
      </div>
    );
  }
  return (
    <div className={`taskcard ${task.status === 'returned' ? 'back' : ''}`}>
      <div className="taskhead">
        <h3 style={{ margin: 0 }}>{task.title}</h3>
        {when && <span className={`tag ${when.late ? 'bad' : ''}`}>{when.text}</span>}
      </div>
      {task.lesson_title && <p className="small mut" style={{ margin: '2px 0' }}>{task.subject_name ? `${task.subject_name} · ` : ''}{task.lesson_title}</p>}
      {task.details && <p style={{ margin: '6px 0', whiteSpace: 'pre-wrap' }}>{task.details}</p>}
      {task.status === 'returned' && task.review_note && <p className="err small" style={{ margin: '6px 0' }}>{t('Needs fixing: ', 'مطلوب تعديل: ')}{task.review_note}</p>}
      {task.grant_kind === 'signups' && <p className="small" style={{ margin: '6px 0' }}><a href="/staff/signups">{t('Open New sign-ups ›', 'فتح التسجيلات الجديدة ›')}</a></p>}
      {task.proof === 'link' && (
        <label className="f" style={{ marginTop: 8 }}>{t('Link', 'الرابط')}
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" dir="ltr" maxLength={500} inputMode="url" />
        </label>
      )}
      {task.proof === 'file' && (
        <div className="f" style={{ marginTop: 8 }}>
          <input ref={input} type="file" onChange={pickFile} accept=".pdf,.jpg,.jpeg,.png,.webp,.zip,.docx,.pptx,.xlsx" style={{ display: 'none' }} />
          <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn sm ghost" style={{ color: 'var(--ink)' }} onClick={() => input.current?.click()}>{t('Choose file', 'اختيار ملف')}</button>
            <span className="small">{file ? <>✓ {file.name}</> : t('No file chosen', 'لم يتم اختيار ملف')}</span>
            {pct !== null && pct < 100 && <span className="small mut">{t('Uploading…', 'جارٍ الرفع…')}</span>}
          </span>
        </div>
      )}
      <p className="tasksteps">{steps}</p>
      {err && <p className="err small" role="alert" style={{ margin: '4px 0' }}>{err}</p>}
      <button type="button" className="btn" onClick={() => { if (task.proof === 'none' && !window.confirm(t('Mark this task as done?', 'تأكيد إنهاء المهمة؟'))) return; done(); }} disabled={pending}>
        {pending ? t('Checking…', 'جارٍ التحقق…') : `✓ ${t('Done', 'تم')}`}
      </button>
    </div>
  );
}
