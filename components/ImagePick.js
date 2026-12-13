'use client';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { shrinkImage, newId } from '@/lib/imgClient';
import { useT } from '@/components/LangCtx';

// Picks a picture, makes it smaller and uploads it straight to private storage (bucket/prefix/<id>.jpg).
// The form then sends only the stored path in a hidden field called `name`.
export default function ImagePick({ name, bucket, prefix, label, initialUrl = '', initialPath = '' }) {
  const t = useT();
  const [path, setPath] = useState(initialPath);
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErr(''); setBusy(true);
    try {
      const blob = await shrinkImage(f);
      const p = `${prefix}/${newId()}.jpg`;
      const { error } = await supabaseBrowser().storage.from(bucket).upload(p, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) throw error;
      setPath(p); setUrl(URL.createObjectURL(blob));
    } catch {
      setErr(t('The picture could not be uploaded. Please try another one.', 'تعذر رفع الصورة، برجاء تجربة صورة أخرى.'));
    }
    setBusy(false);
  }
  return (
    <div className="f imgpick">
      <span style={{ fontWeight: 700 }}>{label} <small className="mut" style={{ fontWeight: 400 }}>{t('Optional', 'اختياري')}</small></span>
      <input type="hidden" name={name} value={path} />
      {url && <img src={url} alt="" className="qimg" />}
      <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="btn sm dark" style={{ cursor: 'pointer' }}>
          {busy ? t('Uploading…', 'جارٍ الرفع…') : path ? t('Change picture', 'تغيير الصورة') : t('Add a picture', 'إضافة صورة')}
          <input type="file" accept="image/*" onChange={pick} hidden disabled={busy} />
        </label>
        {path && !busy && <button type="button" className="btn sm ghost" style={{ color: 'var(--ink)' }} onClick={() => { setPath(''); setUrl(''); }}>{t('Remove picture', 'إزالة الصورة')}</button>}
      </span>
      {err && <span className="err">{err}</span>}
    </div>
  );
}
