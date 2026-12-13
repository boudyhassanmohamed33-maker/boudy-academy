import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';

const WANT = { text: 'كتابة', voice: 'فويس', video: 'فيديو' };

export default async function StaffQuestions({ searchParams }) {
  const { sb } = await requireAdmin();
  const sp = await searchParams;
  const showAll = sp?.all === '1';
  let q = sb.from('questions').select('id, body, image_path, want, status, created_at, subjects(name), profiles!questions_student_id_fkey(full_name, phone), answers(id, body, media_kind)').order('created_at', { ascending: !showAll }).limit(50);
  if (!showAll) q = q.eq('status', 'open');
  const { data: qs, error } = await q;
  return (
    <div className="band"><div className="wrap inbox">
      <h2>الأسئلة القديمة</h2>
      <p className="mut">دي الأسئلة اللي اتبعتت قبل الشات. للقراية بس، والردود الجديدة من <Link href="/staff/chats">الشات</Link>.</p>
      <p><Link href={showAll ? '/staff/questions' : '/staff/questions?all=1'}>{showAll ? 'اللي ما اتردّش عليها بس' : 'كل الأسئلة القديمة'}</Link></p>
      {error && <p className="err">{error.message}</p>}
      {!qs?.length && <p className="mut">مفيش أسئلة قديمة.</p>}
      <div className="revs">
        {(qs || []).map((x) => (
          <div className="q" key={x.id}>
            <div className="top">
              <b>{x.profiles?.full_name} <span className="small mut" dir="ltr">{x.profiles?.phone}</span></b>
              <span className="tag or">عايز الرد {WANT[x.want]}</span>
            </div>
            <div className="small mut">{x.subjects?.name || 'مادة مش محددة'} · {new Date(x.created_at).toLocaleString('ar-EG')}</div>
            {x.image_path && <a href={`/api/file/question/${x.id}`} target="_blank" rel="noopener"><img className="shot" src={`/api/file/question/${x.id}`} alt="صورة السؤال" /></a>}
            {x.body && <p>{x.body}</p>}
            {(x.answers || []).map((a) => <div className="reply" key={a.id}>{a.body || (a.media_kind === 'video' ? 'رد بفيديو' : 'رد بفويس')}</div>)}
          </div>
        ))}
      </div>
    </div></div>
  );
}
