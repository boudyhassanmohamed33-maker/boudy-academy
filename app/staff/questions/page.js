import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';

const WANT = { text: 'Text', voice: 'Voice', video: 'Video' };

export default async function StaffQuestions({ searchParams }) {
  const { lang, t } = await getT();
  const { sb } = await requireAdmin();
  const sp = await searchParams;
  const showAll = sp?.all === '1';
  let q = sb.from('questions').select('id, body, image_path, want, status, created_at, subjects(name), profiles!questions_student_id_fkey(full_name, phone), answers(id, body, media_kind)').order('created_at', { ascending: !showAll }).limit(50);
  if (!showAll) q = q.eq('status', 'open');
  const { data: qs, error } = await q;
  return (
    <div className="band"><div className="wrap inbox">
      <h2>{t('Archived questions', 'الأسئلة المؤرشفة')}</h2>
      <p className="mut">{t('Read-only. New questions are handled in', 'للقراءة فقط. الأسئلة الجديدة تتم في')}{' '}<Link href="/staff/chats">{t('Chats', 'المحادثات')}</Link>.</p>
      <p><Link href={showAll ? '/staff/questions' : '/staff/questions?all=1'}>{showAll ? t('Unanswered only', 'بلا رد فقط') : t('All questions', 'كل الأسئلة')}</Link></p>
      {error && <p className="err">{error.message}</p>}
      {!qs?.length && <p className="mut">{t('No archived questions.', 'لا توجد أسئلة مؤرشفة.')}</p>}
      <div className="revs">
        {(qs || []).map((x) => (
          <div className="q" key={x.id}>
            <div className="top">
              <b>{x.profiles?.full_name} <span className="small mut" dir="ltr">{x.profiles?.phone}</span></b>
              <span className="tag or">Reply as {WANT[x.want]}</span>
            </div>
            <div className="small mut">{x.subjects?.name || t('No course', 'بلا كورس')} · {cairo(x.created_at, lang)}</div>
            {x.image_path && <a href={`/api/file/question/${x.id}`} target="_blank" rel="noopener"><img className="shot" src={`/api/file/question/${x.id}`} alt="Question image" /></a>}
            {x.body && <p>{x.body}</p>}
            {(x.answers || []).map((a) => <div className="reply" key={a.id}>{a.body || (a.media_kind === 'video' ? t('Video reply', 'رد بالفيديو') : t('Voice reply', 'رد صوتي'))}</div>)}
          </div>
        ))}
      </div>
    </div></div>
  );
}
