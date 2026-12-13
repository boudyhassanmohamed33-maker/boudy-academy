'use client';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { shrinkImage, newId } from '@/lib/imgClient';

// Photos of a handwritten answer, or one PDF, uploaded straight to private storage.
// The form sends only the stored paths (hidden f_<question> fields). Up to 10 files.
export default function EssayFiles({ qid, studentId, attemptId, initial = [], onChange, ar }) {
  const t = (en, a) => (ar ? a : en);
  const [files, setFiles] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (list) => { setFiles(list); onChange?.(list); };
  async function pick(e) {
    const chosen = [...(e.target.files || [])];
    e.target.value = '';
    if (!chosen.length) return;
    setErr(''); setBusy(true);
    const out = [...files];
    for (const f of chosen) {
      if (out.length >= 10) { setErr(t('You can add up to 10 files for one question.', 'يمكنك إضافة 10 ملفات بحد أقصى للسؤال الواحد.')); break; }
      try {
        const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
        if (isPdf && f.size > 10 * 1024 * 1024) { setErr(t('That PDF is larger than 10 MB.', 'ملف الـPDF أكبر من 10 ميجابايت.')); continue; }
        if (!isPdf && !f.type.startsWith('image/')) { setErr(t('Add photos or a PDF only.', 'أضف صورًا أو ملف PDF فقط.')); continue; }
        const body = isPdf ? f : await shrinkImage(f, 2000, 0.85);
        const path = `${studentId}/${attemptId}/${newId()}.${isPdf ? 'pdf' : 'jpg'}`;
        const { error } = await supabaseBrowser().storage.from('exam-answers').upload(path, body, { contentType: isPdf ? 'application/pdf' : 'image/jpeg', upsert: false });
        if (error) throw error;
        out.push({ path, name: isPdf ? f.name : t(`Photo ${out.length + 1}`, `صورة ${out.length + 1}`), url: isPdf ? '' : URL.createObjectURL(body) });
      } catch {
        setErr(t('A file could not be uploaded. Check your internet and try again.', 'تعذر رفع ملف. تأكد من الإنترنت وحاول مرة أخرى.'));
      }
    }
    set(out);
    setBusy(false);
  }
  return (
    <div className="essayfiles">
      {files.map((f) => <input key={f.path} type="hidden" name={`f_${qid}`} value={f.path} />)}
      {files.length > 0 && (
        <div className="thumbs">
          {files.map((f, i) => (
            <span className="thumb" key={f.path}>
              {f.url ? <img src={f.url} alt="" /> : <span className="pdfbox">PDF</span>}
              <small>{f.name || t(`File ${i + 1}`, `ملف ${i + 1}`)}</small>
              <button type="button" className="btn sm ghost" onClick={() => set(files.filter((x) => x.path !== f.path))}>{t('Remove', 'إزالة')}</button>
            </span>
          ))}
        </div>
      )}
      <label className="btn sm dark" style={{ cursor: 'pointer', justifySelf: 'start' }}>
        {busy ? t('Uploading…', 'جارٍ الرفع…') : t('Add photos or a PDF of your answer', 'أضف صور أو PDF لإجابتك')}
        <input type="file" accept="image/*,application/pdf" multiple onChange={pick} hidden disabled={busy} />
      </label>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
