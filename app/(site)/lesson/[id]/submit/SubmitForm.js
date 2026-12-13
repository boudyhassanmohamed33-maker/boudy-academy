'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { submitHomework } from '@/app/actions/submissions';
import { supabaseBrowser } from '@/lib/supabase/client';
import { shrinkImage, newId } from '@/lib/imgClient';
import { useT } from '@/components/LangCtx';

// Photos of the homework or one PDF, uploaded straight to private storage, plus an optional note.
export default function SubmitForm({ lessonId, studentId }) {
  const t = useT();
  const [st, act, pending] = useActionState(submitHomework, null);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [key, setKey] = useState(0);
  const last = useRef(null);
  useEffect(() => {
    if (st?.ok && st.n !== last.current) { last.current = st.n; setFiles([]); setKey((k) => k + 1); }
  }, [st]);
  async function pick(e) {
    const chosen = [...(e.target.files || [])];
    e.target.value = '';
    if (!chosen.length) return;
    setErr(''); setBusy(true);
    const out = [...files];
    for (const f of chosen) {
      if (out.length >= 10) { setErr(t('You can add up to 10 files.', 'يمكنك إضافة 10 ملفات بحد أقصى.')); break; }
      try {
        const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
        if (isPdf && f.size > 10 * 1024 * 1024) { setErr(t('That PDF is larger than 10 MB.', 'ملف الـPDF أكبر من 10 ميجابايت.')); continue; }
        if (!isPdf && !f.type.startsWith('image/')) { setErr(t('Add photos or a PDF only.', 'أضف صورًا أو ملف PDF فقط.')); continue; }
        const body = isPdf ? f : await shrinkImage(f, 2000, 0.85);
        const path = `${studentId}/${lessonId}/${newId()}.${isPdf ? 'pdf' : 'jpg'}`;
        const { error } = await supabaseBrowser().storage.from('submissions').upload(path, body, { contentType: isPdf ? 'application/pdf' : 'image/jpeg', upsert: false });
        if (error) throw error;
        out.push({ path, name: isPdf ? f.name : t(`Photo ${out.length + 1}`, `صورة ${out.length + 1}`), url: isPdf ? '' : URL.createObjectURL(body) });
      } catch {
        setErr(t('A file could not be uploaded. Check your internet and try again.', 'تعذّر رفع ملف. تأكد من الإنترنت وحاول مرة أخرى.'));
      }
    }
    setFiles(out);
    setBusy(false);
  }
  return (
    <form action={act} className="panel" key={key}>
      <h3 style={{ marginTop: 0 }}>{t('Hand in', 'التسليم')}</h3>
      <input type="hidden" name="lesson_id" value={lessonId} />
      {files.map((f) => <input key={f.path} type="hidden" name="file" value={f.path} />)}
      <div className="essayfiles">
        {files.length > 0 && (
          <div className="thumbs">
            {files.map((f, i) => (
              <span className="thumb" key={f.path}>
                {f.url ? <img src={f.url} alt="" /> : <span className="pdfbox">PDF</span>}
                <small>{f.name || t(`File ${i + 1}`, `ملف ${i + 1}`)}</small>
                <button type="button" className="btn sm ghost" onClick={() => setFiles(files.filter((x) => x.path !== f.path))}>{t('Remove', 'إزالة')}</button>
              </span>
            ))}
          </div>
        )}
        <label className="btn sm dark" style={{ cursor: 'pointer', justifySelf: 'start' }}>
          {busy ? t('Uploading…', 'جارٍ الرفع…') : t('Add photos or a PDF', 'أضف صورًا أو ملف PDF')}
          <input type="file" accept="image/*,application/pdf" multiple onChange={pick} hidden disabled={busy} />
        </label>
      </div>
      <label className="f" style={{ marginTop: 12 }}>{t('Note', 'ملاحظة')}{' '}<small>{t('optional', 'اختياري')}</small>
        <textarea name="body" rows={3} maxLength={2000} /></label>
      {(err || st?.error) && <p className="err" role="alert">{err || st.error}</p>}
      {st?.ok && <p className="okmsg">{t('Sent ✓', 'تم الإرسال ✓')}</p>}
      <button className="btn" disabled={pending || busy}>{pending ? t('Sending…', 'جارٍ الإرسال…') : t('Send', 'إرسال')}</button>
    </form>
  );
}
