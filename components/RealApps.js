import { getT } from '@/lib/lang';

// "Real-life application" cards under a lesson: where the lesson's science is used in real life.
// rows = my_lesson_real(); pics = signed links for the pictures; bare = no heading (the team's preview).
export default async function RealApps({ rows = [], pics = {}, bare = false }) {
  const { t } = await getT();
  if (!rows.length) return null;
  return (
    <section className="realapps" id="real" aria-label={t('Real-life application', 'التطبيق في الحياة الواقعية')}>
      {!bare && <h3>🌍 {t('Real-life application', 'التطبيق في الحياة الواقعية')}</h3>}
      {rows.map((r) => (
        <article className="realcard" key={r.id}>
          {r.image && pics[r.image] ? <img src={pics[r.image]} alt="" className="realimg" loading="lazy" /> : null}
          <div className="realtx">
            <b dir="auto">{r.title}</b>
            {r.body ? <p dir="auto">{r.body}</p> : null}
            {r.link ? <a className="btn sm" href={r.link} target="_blank" rel="noopener noreferrer nofollow">{t('Watch or read more', 'شاهد أو اقرأ المزيد')} ↗</a> : null}
          </div>
        </article>
      ))}
    </section>
  );
}
