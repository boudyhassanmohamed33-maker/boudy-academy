'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { saveCover, removeCover } from '@/app/actions/cover';
import { useT } from '@/components/LangCtx';

const W = 1280, H = 720;

// Pick a picture: it is cropped to the card shape (16:9) from the centre, resized, and saved as a JPEG under 1 MB.
export default function CoverUpload({ subjectId, current }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveCover, null);
  const [prev, setPrev] = useState(null);
  const [err, setErr] = useState('');
  const blob = useRef(null);
  const form = useRef(null);
  useEffect(() => () => { if (prev) URL.revokeObjectURL(prev); }, [prev]);
  useEffect(() => { if (st?.ok) { setPrev(null); blob.current = null; } }, [st]);

  async function pick(e) {
    setErr('');
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setErr('Please choose a JPG, PNG or WebP picture.'); return; }
    if (f.size > 15 * 1024 * 1024) { setErr('This picture is too big. Please choose one under 15 MB.'); return; }
    try {
      const img = await createImageBitmap(f);
      const r = Math.max(W / img.width, H / img.height);
      const sw = W / r, sh = H / r, sx = (img.width - sw) / 2, sy = (img.height - sh) / 2;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
      let q = 0.86, b;
      do { b = await new Promise((res) => c.toBlob(res, 'image/jpeg', q)); q -= 0.12; } while (b && b.size > 900 * 1024 && q > 0.3);
      if (!b || b.size > 1024 * 1024) { setErr('Could not make this picture small enough. Please try another one.'); return; }
      blob.current = b;
      setPrev(URL.createObjectURL(b));
    } catch { setErr('Could not read this picture. Please try another one.'); }
  }
  function submit(fd) {
    if (!blob.current) { setErr('Choose a picture first.'); return; }
    fd.set('cover', new File([blob.current], 'cover.jpg', { type: 'image/jpeg' }));
    act(fd);
  }
  const shown = prev || current;
  return (
    <div className="coverup">
      <div className="ccover big" style={{ '--cc': '#023344' }}>
        {shown ? <img src={shown} alt="Course cover preview" /> : <span className="cfb"><span className="small" style={{ color: '#fff' }}>{t('No cover yet: students see a coloured card', 'لا يوجد غلاف بعد: سيرى الطلاب بطاقة ملونة')}</span></span>}
      </div>
      <form ref={form} action={submit} className="acts" style={{ marginTop: 10 }}>
        <input type="hidden" name="subject_id" value={subjectId} />
        <label className="btn sm ghost" style={{ color: 'var(--ink)' }}>{t('Choose picture', 'اختر صورة')}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} hidden /></label>
        <button className="btn sm" type="submit" disabled={!prev || pending}>{pending ? 'Saving…' : 'Save cover'}</button>
        {current && !prev && <button className="btn sm del" type="submit" formAction={removeCover}>{t('Remove cover', 'إزالة الغلاف')}</button>}
      </form>
      <p className="small mut" style={{ margin: '6px 0 0' }}>{t('Any picture works: it is cropped to the card shape from the centre and made smaller (under 1 MB).', 'أي صورة تصلح: تُقص من المنتصف على شكل البطاقة ويُصغَّر حجمها (أقل من 1 ميجابايت).')}</p>
      {(err || st?.error) && <p className="err" role="alert">{err || st.error}</p>}
      {st?.ok && <p className="okmsg" role="status">{st.ok}</p>}
    </div>
  );
}
