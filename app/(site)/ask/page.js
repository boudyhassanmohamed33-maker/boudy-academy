import { requireStudent } from '@/lib/auth';
import { Wm } from '@/components/Marks';
import AskForm from './AskForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'اسأل سؤالك' };

export default async function Ask() {
  const { sb, user, profile } = await requireStudent();
  const [{ data: subjects }, { data: qs }] = await Promise.all([
    sb.from('subjects').select('id, name').eq('university_id', profile.university_id || '00000000-0000-0000-0000-000000000000').order('name'),
    sb.from('questions').select('id, body, image_path, status, want, created_at, subjects(name), answers(id, body, media_path, media_kind, created_at)').eq('student_id', user.id).order('created_at', { ascending: false }).limit(30),
  ]);
  return (
    <div className="band wz">
      <Wm style={{ color: '#fc7300', opacity: 0.06, width: 420, aspectRatio: '377/340', bottom: -60, left: -80, transform: 'rotate(-10deg)' }} />
      <div className="wrap two">
        <div>
          <h2>اسأل سؤالك</h2>
          <p className="mut">صوّر المسألة واكتب وقفت فين، والمدرس أو حد من التيم هيرد عليك.</p>
          <AskForm userId={user.id} subjects={subjects || []} />
        </div>
        <div>
          <h3>أسئلتك</h3>
          {!qs?.length && <p className="mut">لسه ما سألتش.</p>}
          {(qs || []).map((q) => (
            <div className="q" key={q.id}>
              <div className="top">
                <b>{q.subjects?.name || 'سؤال'}</b>
                <span className={`tag ${q.status === 'answered' ? 'ok' : 'or'}`}>{q.status === 'answered' ? 'اتردّ عليه' : 'مستني الرد'}</span>
              </div>
              {q.image_path && <img className="shot" src={`/api/file/question/${q.id}`} alt="صورة السؤال" />}
              {q.body && <p>{q.body}</p>}
              {(q.answers || []).map((a) => (
                <div className="reply" key={a.id}>
                  {a.body && <div>{a.body}</div>}
                  {a.media_path && a.media_kind === 'voice' && <audio controls preload="none" src={`/api/file/answer/${a.id}`} />}
                  {a.media_path && a.media_kind === 'video' && <video controls preload="none" src={`/api/file/answer/${a.id}`} />}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
