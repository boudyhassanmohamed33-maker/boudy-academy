'use client';
import { useActionState } from 'react';
import { requestViews } from '@/app/actions/views';
import { useT } from '@/components/LangCtx';

// shown in place of the video when the student used all its views
export default function ViewRequest({ lessonId, pending, max }) {
  const t = useT();
  const [st, act, busy] = useActionState(requestViews, null);
  return (
    <div className="panel viewlimit">
      <div className="waitmark" aria-hidden="true">🔒</div>
      <h3 style={{ marginTop: 0 }}>{t('You have used all the views of this video', 'استخدمت كل مرات المشاهدة المتاحة لهذا الفيديو')}</h3>
      <p className="small mut">{t(`Each video can be watched ${max} times. To watch again, send a request and the academy will review it.`, `يمكن مشاهدة كل فيديو ${max} مرات. لمشاهدته مرة أخرى أرسل طلبًا وستراجعه الأكاديمية.`)}</p>
      {pending || st?.ok ? <p className="okmsg">{st?.ok || t('Your request is waiting for the academy.', 'طلبك في انتظار مراجعة الأكاديمية.')}</p> : (
        <form action={act} style={{ display: 'grid', gap: 8 }}>
          <input type="hidden" name="lesson_id" value={lessonId} />
          <textarea name="note" rows={2} maxLength={300} placeholder={t('Why do you need more views? (optional)', 'سبب طلب مشاهدات إضافية (اختياري)')} />
          <button className="btn" disabled={busy}>{t('Ask for more views', 'طلب مشاهدات إضافية')}</button>
          {st?.error && <p className="err">{st.error}</p>}
        </form>
      )}
    </div>
  );
}
