'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { addContentItem, removeContentItem, moveContentItem } from '@/app/actions/content';
import { FileField, VideoLink } from '@/components/Uploaders';
import ConfirmButton from '@/components/Confirm';
import { useT } from '@/components/LangCtx';
import { ITEM_KIND, ITEM_ICON, KINDS_FOR, VIDEO_ITEM } from '@/lib/contentKinds';

// The list of videos and PDFs under a lecture, a review or a book, with add / remove / reorder.
// items: [{ id, kind, title, has_link, file_path }]
export default function ItemsManager({ parentType, parentId, folder, items = [], readOnly, upload = false }) {
  const t = useT();
  const kinds = KINDS_FOR[parentType] || [];
  const [kind, setKind] = useState(kinds[0] || 'video');
  const [st, act, pending] = useActionState(addContentItem, null);
  const [formKey, setFormKey] = useState(0);
  const lastOk = useRef(null);
  // clear the form after each item is added
  useEffect(() => {
    if (st?.ok && st.n !== lastOk.current) { lastOk.current = st.n; setFormKey((k) => k + 1); }
  }, [st]);
  const isVideo = VIDEO_ITEM.includes(kind);
  return (
    <div className="panel items">
      <h3>{t('Videos and files', 'الفيديوهات والملفات')} <span className="small mut">({items.length})</span></h3>
      {!items.length && <p className="mut">{t('Nothing added yet.', 'لم تتم إضافة شيء بعد.')}</p>}
      {items.map((it, i) => (
        <div className="lcard" key={it.id}>
          <span><b>{ITEM_ICON[it.kind]} {t(...(ITEM_KIND[it.kind] || ['File', 'ملف']))}</b>{it.title ? <> · {it.title}</> : null}<br />
            <span className="small mut">{it.file_path ? t('Uploaded file', 'ملف مرفوع') : it.has_link ? (VIDEO_ITEM.includes(it.kind) ? t('Video link', 'رابط فيديو') : 'Google Drive') : '—'}</span></span>
          {!readOnly && <span className="acts">
            <form action={moveContentItem}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="dir" value="up" />
              <button className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} disabled={i === 0} aria-label={t('Move up', 'تحريك لأعلى')}>↑</button></form>
            <form action={moveContentItem}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="dir" value="down" />
              <button className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} disabled={i === items.length - 1} aria-label={t('Move down', 'تحريك لأسفل')}>↓</button></form>
            <form action={removeContentItem}><input type="hidden" name="id" value={it.id} /><ConfirmButton>{t('Remove', 'إزالة')}</ConfirmButton></form>
          </span>}
        </div>
      ))}
      {!readOnly && (
        <form action={act} className="additem" key={formKey}>
          <h4>{t('Add', 'إضافة')}</h4>
          <input type="hidden" name="parent_type" value={parentType} />
          <input type="hidden" name="parent_id" value={parentId} />
          <div className="opts kindpick">
            {kinds.map((k) => (
              <label key={k}><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />{' '}{ITEM_ICON[k]} {t(...ITEM_KIND[k])}</label>
            ))}
          </div>
          <label className="f">{t('Title', 'العنوان')}{' '}<small>{t('optional', 'اختياري')}</small>
            <input name="title" maxLength={120} placeholder={isVideo ? t('e.g. Part 2', 'مثال: الجزء 2') : t('e.g. Sheet 3', 'مثال: شيت 3')} /></label>
          {isVideo
            ? <VideoLink key="v" name="video_url" label={t('Video link', 'رابط الفيديو')} hint="YouTube (unlisted) or Google Drive." />
            : <FileField key="f" urlName="file_url" pathName="file_path" label={t('Google Drive file link', 'رابط ملف على Google Drive')} folder={folder} upload={upload} />}
          {st?.error && <p className="err">{st.error}</p>}
          {st?.ok && <p className="okmsg">{t('Added ✓', 'تمت الإضافة ✓')}</p>}
          <button className="btn" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Add', 'إضافة')}</button>
        </form>
      )}
    </div>
  );
}
