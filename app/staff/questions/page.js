import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';

const WANT = { text: 'Text', voice: 'Voice', video: 'Video' };

export default async function StaffQuestions({ searchParams }) {
  const { sb } = await requireAdmin();
  const sp = await searchParams;
  const showAll = sp?.all === '1';
  let q = sb.from('questions').select('id, body, image_path, want, status, created_at, subjects(name), profiles!questions_student_id_fkey(full_name, phone), answers(id, body, media_kind)').order('created_at', { ascending: !showAll }).limit(50);
  if (!showAll) q = q.eq('status', 'open');
  const { data: qs, error } = await q;
  return (
    <div className="band"><div className="wrap inbox">
      <h2>Archived questions</h2>
      <p className="mut">Read-only. New questions are handled in <Link href="/staff/chats">Chats</Link>.</p>
      <p><Link href={showAll ? '/staff/questions' : '/staff/questions?all=1'}>{showAll ? 'Unanswered only' : 'All questions'}</Link></p>
      {error && <p className="err">{error.message}</p>}
      {!qs?.length && <p className="mut">No archived questions.</p>}
      <div className="revs">
        {(qs || []).map((x) => (
          <div className="q" key={x.id}>
            <div className="top">
              <b>{x.profiles?.full_name} <span className="small mut" dir="ltr">{x.profiles?.phone}</span></b>
              <span className="tag or">Reply as {WANT[x.want]}</span>
            </div>
            <div className="small mut">{x.subjects?.name || 'No course'} · {new Date(x.created_at).toLocaleString('en-GB')}</div>
            {x.image_path && <a href={`/api/file/question/${x.id}`} target="_blank" rel="noopener"><img className="shot" src={`/api/file/question/${x.id}`} alt="Question image" /></a>}
            {x.body && <p>{x.body}</p>}
            {(x.answers || []).map((a) => <div className="reply" key={a.id}>{a.body || (a.media_kind === 'video' ? 'Video reply' : 'Voice reply')}</div>)}
          </div>
        ))}
      </div>
    </div></div>
  );
}
