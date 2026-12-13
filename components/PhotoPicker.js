'use client';
import Ar from '@/components/Ar';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { setAvatar } from '@/app/actions/student';
import Avatar from './Avatar';

// Profile photo: cropped to a square and shrunk to 512 px on the phone, then saved in the student's own private folder
const SIDE = 512;
async function square(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(SIDE, s);
    c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
  } finally { URL.revokeObjectURL(url); }
}

export default function PhotoPicker({ userId, path, name }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) return setMsg({ error: 'Please choose an image.' });
    if (f.size > 20 * 1024 * 1024) return setMsg({ error: 'This image is too large.' });
    setBusy(true); setMsg(null);
    try {
      const blob = await square(f);
      if (!blob || blob.size > 2 * 1024 * 1024) { setMsg({ error: 'This image could not be used.' }); return; }
      const p = `${userId}/${crypto.randomUUID()}.jpg`;
      const { error } = await supabaseBrowser().storage.from('avatars').upload(p, blob, { contentType: 'image/jpeg' });
      if (error) { setMsg({ error: 'The photo could not be uploaded. Please try again.' }); return; }
      const r = await setAvatar(p);
      setMsg(r);
      router.refresh();
    } catch { setMsg({ error: 'This image could not be opened.' }); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    setMsg(await setAvatar(''));
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="pphoto">
      <Avatar id={userId} path={path} name={name} size={96} />
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label className="btn sm" style={{ cursor: 'pointer' }}>
            {busy ? 'Uploading…' : path ? 'Change photo' : 'Upload photo'}
            <input type="file" accept="image/*" onChange={pick} hidden disabled={busy} />
          </label>
          {path && <button type="button" className="btn sm ghost" onClick={remove} disabled={busy}>Remove</button>}
        </div>
        <Ar>صورة شخصية واضحة للوجه</Ar>
        {msg && <span className={msg.error ? 'err small' : 'okmsg small'}>{msg.error || msg.ok}</span>}
      </div>
    </div>
  );
}
