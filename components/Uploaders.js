'use client';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { parseVideoUrl, parseDriveFile, thumbUrl, PROVIDER_NAME } from '@/lib/video';

const gb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' جيجا' : Math.round(b / 1e6) + ' ميجا');

// Long HD video -> Bunny Stream in 50MB pieces; a short network drop is retried automatically
export function VideoUpload({ name, label, title, onMeta, onDone }) {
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
      setInfo(`${Math.floor(min / 60)} ساعة و${min % 60} دقيقة · ${v.videoHeight}p · ${gb(file.size)}`);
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
        onError: () => { setErr('الرفع وقف بسبب النت. اختار الملف تاني علشان يبدأ من جديد.'); setPct(null); },
        onProgress: (a, b) => setPct(Math.floor((a / b) * 100)),
        onSuccess: () => { setPct(100); setId(s.videoId); onDone?.(s.videoId); },
      });
      up.start();
    } catch {
      setErr('ما قدرناش نبدأ الرفع. اتأكد من إعدادات Bunny.'); setPct(null);
    }
  }

  return (
    <label className="f">{label}
      <input type="file" accept="video/*" onChange={pick} />
      {info && <span className="vinfo">{info}</span>}
      {pct !== null && <span className="prog" aria-label={`اترفع ${pct}%`}><i style={{ width: pct + '%' }} /></span>}
      {pct !== null && <small>{pct < 100 ? `بيترفع ${pct}%... سيب الصفحة مفتوحة` : 'اترفع. Bunny بيجهّز الجودات في الخلفية.'}</small>}
      {err && <span className="err">{err}</span>}
      <input type="hidden" name={name} value={id} />
    </label>
  );
}

// PDFs, books, voice / video answers -> private Supabase bucket
export function FileUpload({ name, label, bucket = 'content', folder, accept = 'application/pdf', onDone, hasFile }) {
  const [p, setP] = useState('');
  const [msg, setMsg] = useState(hasFile ? 'فيه ملف مرفوع ✓ (ارفع جديد لو عايز تغيّره)' : '');
  async function pick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setMsg('بيترفع...'); setP('');
    const safe = f.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
    const key = `${folder}/${crypto.randomUUID()}-${safe}`;
    const { error } = await supabaseBrowser().storage.from(bucket).upload(key, f, { contentType: f.type || 'application/octet-stream' });
    if (error) { setMsg('ما اترفعش: ' + error.message); return; }
    setP(key); setMsg('اترفع ✓ ' + gb(f.size)); onDone?.(f);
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
  const [val, setVal] = useState(defaultValue);
  const v = parseVideoUrl(val);
  const thumb = thumbUrl(v);
  return (
    <div>
      <label className="f">{label}
        <input name={name} type="url" dir="ltr" value={val} required={required} placeholder="https://youtu.be/..."
          onChange={(e) => { setVal(e.target.value); onChange?.(e.target.value); }} />
      </label>
      {hint && !val && <p className="hint">{hint}</p>}
      {val && !v && <p className="err" style={{ marginTop: -6 }}>اللينك ده مش من يوتيوب أو جوجل درايف.</p>}
      {v && (
        <div className="linkok">
          {thumb && <img src={thumb} alt="" />}
          <span><b>✓ لينك {PROVIDER_NAME[v.provider]}</b><br /><span className="small mut">{v.provider === 'drive' ? 'اتأكد إن الملف متشارك «أي حد معاه اللينك».' : 'اتأكد إن الفيديو «غير مُدرج» (Unlisted) مش «خاص».'}</span></span>
        </div>
      )}
    </div>
  );
}

// A PDF / book: paste a Google Drive link (free, the default) or, if you want, upload the file
export function FileField({ urlName, pathName, label, folder, defaultUrl = '', hasFile }) {
  const [val, setVal] = useState(defaultUrl);
  const ok = parseDriveFile(val);
  return (
    <div className="ffield">
      <label className="f">{label}
        <input name={urlName} type="url" dir="ltr" value={val} placeholder="https://drive.google.com/file/d/..." onChange={(e) => setVal(e.target.value)} />
      </label>
      {!val && <p className="hint">ارفع الملف على جوجل درايف، وخلي المشاركة «أي حد معاه اللينك»، والصق اللينك هنا.</p>}
      {val && !ok && <p className="err" style={{ marginTop: -6 }}>ده مش لينك ملف من جوجل درايف.</p>}
      {ok && <p className="okmsg small" style={{ marginTop: -6 }}>✓ لينك جوجل درايف. الطالب المشترك بس هو اللي هيشوفه.</p>}
      <details className="box"><summary>أو ارفع الملف على الموقع {hasFile ? '(فيه ملف مرفوع ✓)' : ''}</summary>
        <FileUpload name={pathName} label="الملف (PDF، أقصى حجم 50 ميجا)" folder={folder} hasFile={hasFile} />
      </details>
    </div>
  );
}
