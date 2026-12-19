import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireViewer } from '@/lib/auth';
import { canManage, teacherCollects } from '@/lib/staff';
import NoOpenNote from '@/components/NoOpenNote';
import { getT } from '@/lib/lang';
import { kindName } from '@/lib/util';
import ItemsManager from '@/components/ItemsManager';
import ActForm from '@/components/ActForm';
import PriceTag from '@/components/PriceTag';
import { ReviewEditForm } from '../../ReviewEditForm';
import { openReviewByEmail, setReviewAccess } from '@/app/actions/content';

export const dynamic = 'force-dynamic';

const Btn = ({ review, student, state, label, cls = 'btn sm ghost' }) => (
  <form action={setReviewAccess}>
    <input type="hidden" name="review_id" value={review} /><input type="hidden" name="student_id" value={student} /><input type="hidden" name="state" value={state} />
    <button className={cls} style={cls.includes('ghost') ? { color: 'var(--ink)', borderWidth: 1 } : undefined}>{label}</button>
  </form>
);

export default async function EditReview({ params, searchParams }) {
  const { lang, t } = await getT();
  const { id } = await params;
  const sp = await searchParams;
  const { sb, profile } = await requireViewer();
  const looker = profile.role === 'manager';
  const { data: r } = await sb.from('reviews').select('*, subjects(id, name)').eq('id', id).maybeSingle();
  if (!r || !(looker || (await canManage(sb, r.subject_id)))) notFound();
  const canOpen = await teacherCollects(sb, profile);
  const [{ data: items }, { data: acc }, { data: old }] = await Promise.all([
    sb.from('content_items').select('id, kind, title, file_path, position, content_item_links(url)').eq('review_id', id).order('position').order('created_at'),
    sb.from('review_access').select('student_id, state, created_at, profiles(full_name, email, student_code)').eq('review_id', id).order('created_at', { ascending: false }),
    sb.from('review_videos').select('video_url, pdf_url').eq('review_id', id).maybeSingle(),
  ]);
  const list = (items || []).map((x) => ({ id: x.id, kind: x.kind, title: x.title, file_path: x.file_path, has_link: !!(x.content_item_links?.url || x.content_item_links?.[0]?.url) }));
  const hasOld = !!(old?.video_url || old?.pdf_url || r.pdf_path || r.bunny_video_id);
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href={`/staff/subjects/${r.subject_id}`} style={{ color: 'var(--mut)' }}>‹ {r.subjects?.name}</Link>
      <h2>{kindName(r.kind, lang)}: {r.title} {r.free ? <span className="tag freetag">{t('Free', 'مجاني')}</span> : <PriceTag lang={lang} s={{ month_price: r.price, discount_on: r.discount_on, discount_price: r.discount_price }} />}</h2>
      {sp?.ok === 'new' && <p className="okmsg">{t('Review created. Now add its videos, questions, answers and solution below.', 'تم إنشاء المراجعة. أضف الآن الفيديوهات والأسئلة والإجابات والحل بالأسفل.')}</p>}
      {looker && <p className="small mut">{t('View only.', 'للاطلاع فقط.')}</p>}
      <div className="two">
        {!looker ? <ReviewEditForm r={r} /> : <div className="panel"><p className="mut">{t('Only the teacher or the admin can edit this review.', 'المدرس أو المدير فقط يمكنه تعديل هذه المراجعة.')}</p></div>}
        <ItemsManager parentType="review" parentId={r.id} folder={r.subject_id} items={list} readOnly={looker} upload={profile.role === 'admin'} />
      </div>
      {hasOld && <p className="small mut" style={{ marginTop: 10 }}>{t('This review also has the video or PDF it was first created with. Students still see it.', 'هذه المراجعة بها أيضًا الفيديو أو ملف PDF الذي أُنشئت به أول مرة، ولا يزال الطلاب يرونه.')}</p>}

      <div className="panel" style={{ marginTop: 18 }}>
        <h3>{t('Who can open this review', 'من يمكنه فتح هذه المراجعة')}</h3>
        <p className="small mut">{r.free
          ? t('This review is free: every student can open it, except students you lock below.', 'هذه المراجعة مجانية: كل الطلاب يمكنهم فتحها، ما عدا من تغلقها له بالأسفل.')
          : t('Students with the whole course open (all lectures) can open it. Open it here for a student who paid for this review only.', 'الطلاب المفتوح لهم الكورس بالكامل (كل المحاضرات) يمكنهم فتحها. افتحها هنا لطالب دفع لهذه المراجعة فقط.')}</p>
        {!looker && !canOpen && <NoOpenNote t={t} style={{ boxShadow: 'none', padding: 0 }} />}
        {!looker && canOpen && (
          <ActForm action={openReviewByEmail} submit={t('Save', 'حفظ')}>
            <input type="hidden" name="review_id" value={r.id} />
            <div className="row2">
              <label className="f">{t('Student code, email or mobile', 'كود الطالب أو بريده أو رقمه')}<input name="who" dir="ltr" required maxLength={200} placeholder="BA7K2M9Q · 010..." /></label>
              <label className="f">{t('Action', 'الإجراء')}
                <select name="state" defaultValue="open"><option value="open">{t('Open', 'فتح')}</option><option value="locked">{t('Lock', 'إغلاق')}</option></select></label>
            </div>
          </ActForm>
        )}
        {!acc?.length && <p className="mut">{t('No student set here yet.', 'لم يتم تحديد أي طالب هنا بعد.')}</p>}
        {(acc || []).map((a) => (
          <div className="lcard" key={a.student_id}>
            <span><b>{a.profiles?.full_name || '—'}</b>{' '}
              {a.state === 'locked' ? <span className="tag lockred">{t('Locked', 'مغلقة')}</span> : <span className="tag openok">{t('Open', 'مفتوحة')}</span>}<br />
              <span className="small mut" dir="ltr">{a.profiles?.student_code || ''}{a.profiles?.email ? ` · ${a.profiles.email}` : ''}</span></span>
            {!looker && canOpen && <span className="acts">
              {a.state === 'locked'
                ? <Btn review={r.id} student={a.student_id} state="open" label={t('Open', 'فتح')} cls="btn sm" />
                : <Btn review={r.id} student={a.student_id} state="locked" label={t('Lock', 'إغلاق')} cls="btn sm del" />}
              <Btn review={r.id} student={a.student_id} state="clear" label={t('Reset', 'إعادة للوضع الافتراضي')} />
            </span>}
          </div>
        ))}
      </div>
    </div></div>
  );
}
