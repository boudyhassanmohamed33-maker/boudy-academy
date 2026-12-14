'use client';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { shrinkImage, newId } from '@/lib/imgClient';
import { useT } from '@/components/LangCtx';

// Pictures for a bulk import: each chosen picture is made smaller and uploaded straight away into the world's
// folder; the form then sends only { file name: stored path } in a hidden field called `images`.
export default function QuestPics({ folder }) {
  const t = useT();
  const [map, setMap] = useState({});
  const [busy, setBusy] = useState(0);
  const [bad, setBad] = useState([]);
  async function pick(e) {
    const files = [...(e.target.files || [])].slice(0, 200);
    e.target.value = '';
    if (!files.length) return;
    setBusy(files.length); setBad([]);
    const sb = supabaseBrowser();
    const got = {}; const fails = [];
    for (const f of files) {
      try {
        const blob = await shrinkImage(f, 1280, 0.8);
        const p = `${folder}/${newId()}.jpg`;
        const { error } = await sb.storage.from('quest-media').upload(p, blob, { contentType: 'image/jpeg', upsert: false });
        if (error) throw error;
        got[f.name] = p;
      } catch { fails.push(f.name); }
      setBusy((n) => n - 1);
    }
    setMap((m) => ({ ...m, ...got })); setBad(fails);
  }
  const names = Object.keys(map);
  return (
    <div className="f">
      <span style={{ fontWeight: 700 }}>{t('Pictures for the questions', 'صور الأسئلة')} <small className="mut" style={{ fontWeight: 400 }}>{t('Optional', 'اختياري')}</small></span>
      <input type="hidden" name="images" value={JSON.stringify(map)} />
      <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="btn sm dark" style={{ cursor: 'pointer' }}>
          {busy > 0 ? t(`Uploading… ${busy} left`, `جارٍ الرفع… باقي ${busy}`) : t('Choose pictures', 'اختيار الصور')}
          <input type="file" accept="image/*" multiple onChange={pick} hidden disabled={busy > 0} />
        </label>
        {names.length > 0 && busy === 0 && <button type="button" className="btn sm ghost" style={{ color: 'var(--ink)' }} onClick={() => setMap({})}>{t('Clear the list', 'مسح القائمة')}</button>}
      </span>
      {names.length > 0 && <span className="small mut">{t(`${names.length} ready: `, `جاهزة ${names.length}: `)}<span dir="ltr">{names.slice(0, 12).join(', ')}{names.length > 12 ? ' …' : ''}</span></span>}
      {bad.length > 0 && <span className="err">{t('Could not upload: ', 'تعذر رفع: ')}<span dir="ltr">{bad.join(', ')}</span></span>}
      <span className="small mut">{t('Write each picture\'s file name in its question (picture: name.jpg) or in the last CSV column.', 'اكتب اسم ملف كل صورة في سؤالها (صورة: name.jpg) أو في آخر عمود في ملف CSV.')}</span>
    </div>
  );
}
