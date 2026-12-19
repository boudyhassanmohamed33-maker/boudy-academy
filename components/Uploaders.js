'use client';
import Ar from '@/components/Ar';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { parseVideoUrl, parseDriveFile, thumbUrl, PROVIDER_NAME } from '@/lib/video';
import { useT } from '@/components/LangCtx';

const gb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : Math.round(b / 1e6) + ' MB');

// Long HD video -> Bunny Stream in 50MB pieces; a short network drop is retried automatically
export function VideoUpload({ name, label, title, onMeta, onDone }) {
  const t = useT();
  const [id, setId] = useState('');
  const [pct, setPct] = useState(null);
  const [info, setInfo] = useState('');
  const [err, setErr] = useState('');

  async function pick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(''); setId(''); setPct(0);
    // read length and quality on the teacher's machine first
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      const min = Math.round(v.duration / 60);
      setInfo(`${Math.floor(min / 60)} h ${min % 60} min · ${v.videoHeight}p · ${gb(file.size)}`);
      onMeta?.({ minutes: min, height: v.videoHeight });
      URL.revokeObjectURL(v.src);
    };
    v.src = URL.createObjectURL(file);
    try {
      const r = await fetch('/api/staff/video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: title || file.name }) });
      const s = await r.json();
      if (!r.ok) throw new Error(s.error || 'upload slot');
      const tus = await import('tus-js-client');
      const up = new tus.Upload(file, {
        endpoint: s.endpoint,
        retryDelays: [0, 3000, 5000, 10000, 20000, 60000, 120000],
        storeFingerprintForResuming: false,
        chunkSize: 50 * 1024 * 1024,
        headers: { AuthorizationSignature: s.signature, AuthorizationExpire: String(s.expire), VideoId: s.videoId, LibraryId: String(s.libraryId) },
        metadata: { filetype: file.type, title: title || file.name },
        onError: () => { setErr('The upload stopped because of the connection. Please choose the file again.'); setPct(null); },
        onProgress: (a, b) => setPct(Math.floor((a / b) * 100)),
        onSuccess: () => { setPct(100); setId(s.videoId); onDone?.(s.videoId); },
      });
      up.start();
    } catch {
      setErr('The upload could not start. Please check the Bunny settings.'); setPct(null);
    }
  }

  return (
    <label className="f">{label}
      <input type="file" accept="video/*" onChange={pick} />
      {info && <span className="vinfo">{info}</span>}
      {pct !== null && <span className="prog" aria-label={`Uploaded ${pct}%`}><i style={{ width: pct + '%' }} /></span>}
      {pct !== null && <small>{pct < 100 ? `Uploading ${pct}%. Keep this page open.` : 'Uploaded. Bunny is processing the video.'}</small>}
      {err && <span className="err">{err}</span>}
      <input type="hidden" name={name} value={id} />
    </label>
  );
}

// PDFs, books, voice / video answers -> private Supabase bucket
export function FileUpload({ name, label, bucket = 'content', folder, accept = 'application/pdf', onDone, hasFile }) {
  const t = useT();
  const [p, setP] = useState('');
  const [msg, setMsg] = useState(hasFile ? 'A file is uploaded ✓' : '');
  async function pick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setMsg('Uploading…'); setP('');
    const safe = f.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
    const key = `${folder}/${crypto.randomUUID()}-${safe}`;
    const { error } = await supabaseBrowser().storage.from(bucket).upload(key, f, { contentType: f.type || 'application/octet-stream' });
    if (error) { setMsg('Upload failed: ' + error.message); return; }
    setP(key); setMsg('Uploaded ✓ ' + gb(f.size)); onDone?.(f);
  }
  return (
    <label className="f">{label}
      <input type="file" accept={accept} onChange={pick} />
      {msg && <small>{msg}</small>}
      <input type="hidden" name={name} value={p} />
    </label>
  );
}

// Paste a YouTube or Google Drive link; shows right away whether it is understood
export function VideoLink({ name, label, defaultValue = '', required, hint, onChange }) {
  const t = useT();
  const [val, setVal] = useState(defaultValue);
  const v = parseVideoUrl(val);
  const thumb = thumbUrl(v);
  return (
    <div>
      <label className="f">{label}
        <input name={name} type="url" dir="ltr" value={val} required={required} placeholder="https://youtu.be/..."
          onChange={(e) => { setVal(e.target.value); onChange?.(e.target.value); }} />
        <Ar>الصق رابط يوتيوب (غير مدرج) أو جوجل درايف</Ar>
      </label>
      {val && !v && <p className="err" style={{ marginTop: -6 }}>{t('This is not a YouTube or Google Drive link.', 'هذا ليس رابط يوتيوب أو Google Drive.')}</p>}
      {v && (
        <div className="linkok">
          {thumb && <img src={thumb} alt="" />}
          <span><b>✓ {PROVIDER_NAME[v.provider]} link</b><br /><span className="small mut">{v.provider === 'drive' ? 'Sharing must be set to “Anyone with the link”.' : 'The video must be Unlisted, not Private.'}</span></span>
        </div>
      )}
    </div>
  );
}

// A PDF / book: paste a Google Drive link. Only the admin may also upload the file to the site's own storage
// (round 32: teachers add files as Google Drive links only, so the free storage is kept for homework).
export function FileField({ urlName, pathName, label, folder, defaultUrl = '', hasFile, upload = false }) {
  const t = useT();
  const [val, setVal] = useState(defaultUrl);
  const ok = parseDriveFile(val);
  return (
    <div className="ffield">
      <label className="f">{label}
        <input name={urlName} type="url" dir="ltr" value={val} placeholder="https://drive.google.com/file/d/..." onChange={(e) => setVal(e.target.value)} />
        <Ar>الصق رابط الملف على جوجل درايف (متاح لكل من لديه الرابط)</Ar>
      </label>
      {val && !ok && <p className="err" style={{ marginTop: -6 }}>{t('This is not a Google Drive file link.', 'هذا ليس رابط ملف على Google Drive.')}</p>}
      {ok && <p className="okmsg small" style={{ marginTop: -6 }}>{t('✓ Google Drive link. Only students with access will see it.', '✓ رابط Google Drive. لن يراه إلا الطلاب المتاح لهم.')}</p>}
      {upload ? (
        <details className="box"><summary>{t('Or upload the file', 'أو ارفع الملف')} {hasFile ? t('(file uploaded ✓)', '(تم رفع ملف ✓)') : ''}</summary>
          <FileUpload name={pathName} label={t('File (PDF, max 50 MB)', 'ملف (PDF، 50 ميجابايت كحد أقصى)')} folder={folder} hasFile={hasFile} />
        </details>
      ) : hasFile ? <p className="small mut" style={{ marginTop: -6 }}>{t('A file was uploaded earlier and stays. New files are added as Google Drive links.', 'يوجد ملف مرفوع سابقًا ويبقى كما هو. الملفات الجديدة تُضاف كروابط Google Drive.')}</p> : null}
    </div>
  );
}
