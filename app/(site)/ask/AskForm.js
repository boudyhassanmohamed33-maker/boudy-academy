'use client';
import { useActionState, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { createQuestion } from '@/app/actions/student';

export default function AskForm({ userId, subjects }) {
  const [state, act, pending] = useActionState(createQuestion, null);
  const [path, setPath] = useState('');
  const [preview, setPreview] = useState('');
  const [up, setUp] = useState('');

  async function onFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { setUp('ارفع صورة بس.'); return; }
    if (f.size > 10 * 1024 * 1024) { setUp('الصورة أكبر من 10 ميجا.'); return; }
    setPreview(URL.createObjectURL(f)); setUp('بنرفع الصورة...');
    const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const p = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabaseBrowser().storage.from('questions').upload(p, f, { contentType: f.type });
    if (error) { setUp('الصورة ما اترفعتش، جرّب تاني.'); setPath(''); return; }
    setPath(p); setUp('');
  }

  return (
    <form action={act} className="panel">
      <label className="drop">
        {preview ? <img src={preview} alt="صورة السؤال" /> : <span>📷 صوّر السؤال أو ارفع صورته</span>}
        <input type="file" accept="image/*" capture="environment" onChange={onFile} />
      </label>
      {up && <p className="small mut">{up}</p>}
      <input type="hidden" name="image_path" value={path} />
      <label className="f">المادة
        <select name="subject_id" defaultValue="">
          <option value="">مش محددة</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="f">وقفت فين؟<textarea name="body" placeholder="اكتب الجزء اللي مش فاهمه" /></label>
      <div className="f" style={{ fontWeight: 700 }}>تحب الرد يكون
        <div className="opts">
          <label><input type="radio" name="want" value="text" defaultChecked /> كتابة</label>
          <label><input type="radio" name="want" value="voice" /> فويس</label>
          <label><input type="radio" name="want" value="video" /> فيديو قصير</label>
        </div>
      </div>
      {state && <p className={state.error ? 'err' : 'okmsg'}>{state.error || state.ok}</p>}
      <button className="btn" disabled={pending || up === 'بنرفع الصورة...'} style={{ width: '100%', marginTop: 10 }}>ابعت السؤال</button>
    </form>
  );
}
