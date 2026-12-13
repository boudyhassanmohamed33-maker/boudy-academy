import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairo, fmtEGP } from '@/lib/util';
import Avatar from '@/components/Avatar';
import Decide from './Decide';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Assistant uploads' };

// What science assistants added (lecture PDF, solution PDF, solution video). Boudy checks each one and writes a bonus or none.
export default async function Uploads({ searchParams }) {
  const { sb } = await requireAdmin();
  const { lang, t } = await getT();
  const sp = await searchParams;
  const done = sp?.show === 'done';
  let q = sb.from('assistant_uploads')
    .select('id, lesson_id, field, url, status, bonus, note, created_at, decided_at, lessons(title, position), subjects(name), staff:profiles!assistant_uploads_staff_id_fkey(id, full_name, avatar_path)');
  q = done ? q.neq('status', 'waiting').order('decided_at', { ascending: false }) : q.eq('status', 'waiting').order('created_at', { ascending: true });
  const { data: rows } = await q.limit(200);
  const kindName = (f) => (f === 'video' ? t('Solution video', 'فيديو حل') : f === 'solpdf' ? t('Solution PDF', 'PDF حل') : t('Lecture PDF', 'PDF محاضرة'));
  const openHref = (r) => r.url;
  const safe = (u) => (typeof u === 'string' && /^(https:\/\/|\/)/.test(u) && !u.startsWith('//') ? u : '#');
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <h2>{t('Assistant uploads', 'رفع المساعدين')}</h2>
      <p className="small mut">{t('When you switch on uploads for a science assistant, each lecture PDF, solution PDF or solution video they add comes here. Open it, check the quality, then write the bonus it deserves (any amount) or press No bonus. A bonus goes straight into their pay, and they see what you wrote.',
        'لما تفعّل الرفع لمساعد علمي، كل PDF محاضرة أو PDF حل أو فيديو حل يضيفه بيوصل هنا. افتحه وشوف جودته، واكتب المكافأة اللي يستاهلها (أي مبلغ) أو اختار «بدون مكافأة». المكافأة بتتضاف على حسابه علطول، وهو بيشوف اللي كتبته.')}</p>
      <div style={{ display: 'flex', gap: 8, margin: '10px 0 16px', flexWrap: 'wrap' }}>
        <Link className={`btn sm ${done ? 'ghost' : ''}`} href="/staff/uploads">{t('Waiting', 'في الانتظار')}</Link>
        <Link className={`btn sm ${done ? '' : 'ghost'}`} href="/staff/uploads?show=done">{t('Reviewed', 'تمت مراجعتها')}</Link>
      </div>
      {!rows?.length && <p className="panel mut">{done ? t('Nothing reviewed yet.', 'لم تتم مراجعة شيء بعد.') : t('No uploads waiting for you.', 'لا يوجد رفع ينتظر مراجعتك.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {(rows || []).map((r) => (
          <div className="panel" key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <Avatar id={r.staff?.id} path={r.staff?.avatar_path} name={r.staff?.full_name} size={44} />
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <b>{r.staff?.full_name || t('Assistant', 'مساعد')}</b> <span className="tag">{kindName(r.field)}</span>
              <div className="small">{r.subjects?.name}{r.lessons?.title ? ` · ${r.lessons.position ? r.lessons.position + '. ' : ''}${r.lessons.title}` : ''}</div>
              <div className="small mut">{t('Added', 'أُضيف')} {cairo(r.created_at, lang)}{r.decided_at ? ` · ${t('Reviewed', 'رُوجع')} ${cairo(r.decided_at, lang)}` : ''}</div>
              <a className="btn sm ghost" style={{ color: 'var(--ink)', marginTop: 6 }} href={safe(openHref(r))} target="_blank" rel="noopener noreferrer">{t('Open to check', 'افتح للمراجعة')}</a>
            </div>
            <div style={{ flex: '1 1 260px' }}>
              {r.status === 'waiting' ? <Decide id={r.id} /> : (
                <div>
                  {r.status === 'rewarded' ? <span className="tag ok"><b>{t('Bonus', 'مكافأة')} + {fmtEGP(r.bonus, lang)}</b></span> : <span className="tag">{t('No bonus', 'بدون مكافأة')}</span>}
                  {r.note && <p className="small mut" style={{ margin: '6px 0 0' }}>{r.note}</p>}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div></div>
  );
}
