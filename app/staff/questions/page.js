import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import AnswerForm from './AnswerForm';

const WANT = { text: 'كتابة', voice: 'فويس', video: 'فيديو' };

export default async function StaffQuestions({ searchParams }) {
  const { sb } = await requireStaff();
  const sp = await searchParams;
  const showAll = sp?.all === '1';
  let q = sb.from('questions').select('id, body, image_path, want, status, created_at, subjects(name), profiles!questions_student_id_fkey(full_name, phone), answers(id, body, media_kind)').order('created_at', { ascending: !showAll }).limit(50);
  if (!showAll) q = q.eq('status', 'open');
  const { data: qs, error } = await q;
  return (
    <div className="band"><div className="wrap inbox">
      <h2>أسئلة الطلبة</h2>
      <p><Link href={showAll ? '/staff/questions' : '/staff/questions?all=1'}>{showAll ? 'اللي مستنية رد بس' : 'كل الأسئلة'}</Link></p>
      {error && <p className="err">{error.message}</p>}
      {!qs?.length && <p className="mut">مفيش أسئلة مستنية رد.</p>}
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
            {x.status === 'open' && <AnswerForm q={x} />}
          </div>
        ))}
      </div>
    </div></div>
  );
}
