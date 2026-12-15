import Link from 'next/link';
import { getT } from '@/lib/lang';
import { worldParam } from '@/lib/quest/world';

const PLACE = [
  ['1st', 'الأول'], ['2nd', 'الثاني'], ['3rd', 'الثالث'], ['4th', 'الرابع'], ['5th', 'الخامس'],
  ['6th', 'السادس'], ['7th', 'السابع'], ['8th', 'الثامن'], ['9th', 'التاسع'], ['10th', 'العاشر'],
];
const initials = (s) => String(s || '?').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '?';

// BoUdy Quest prizes for everyone: the big prize on top, then the academy's other prizes and each course's prizes
// (a course prize says which course it is for). rows = quest_prize_list(); pics = signed links for the prize pictures;
// avs = signed links for the leaders' photos; worlds = the world ids this student can play (a link to that world).
export default async function QuestPrizes({ rows = [], pics = {}, avs = {}, worlds = [] }) {
  const { t } = await getT();
  if (!rows.length) return null;
  const placeOf = (n) => t(...(PLACE[(Number(n) || 1) - 1] || PLACE[0]));
  const Leader = ({ r }) => (
    <div className="qlead small">
      {r.leader_code ? (
        <>
          {r.leader_avatar && avs[r.leader_avatar] ? <img src={avs[r.leader_avatar]} alt="" className="qav" loading="lazy" /> : <span className="qav ini" aria-hidden="true">{initials(r.leader_code)}</span>}
          <span>{t(`In ${placeOf(r.place)} place now:`, `في المركز ${placeOf(r.place)} الآن:`)} <code dir="ltr">{r.leader_code}</code> · <b dir="ltr">{r.leader_score}</b> {t('points', 'نقطة')}{r.mine ? <b className="qme"> · {t('That is you!', 'هذا أنت!')}</b> : null}</span>
        </>
      ) : <span>{t(`No one is in ${placeOf(r.place)} place yet. It could be you!`, `لا أحد في المركز ${placeOf(r.place)} بعد. قد تكون أنت!`)}</span>}
    </div>
  );
  const Until = ({ r }) => (r.until ? <span className="small mut"> {t('Until', 'حتى')} <span dir="ltr">{String(r.until)}</span></span> : null);
  const main = rows.find((r) => r.main);
  const rest = rows.filter((r) => !r.main);
  return (
    <section className="qprizes" aria-label={t('Prizes', 'الجوائز')}>
      {main && (
        <div className="qbig">
          {main.image && pics[main.image] ? <img src={pics[main.image]} alt="" className="qbigimg" /> : <span className="qbigic" aria-hidden="true">🏆</span>}
          <div className="qbigtx">
            <span className="tag or">{t('The big prize', 'الجائزة الكبرى')}</span>
            <b dir="auto" className="qbigt">{main.title}</b>
            <p className="small" style={{ margin: '2px 0 0' }}>{t('For the enrolled student with the highest score in the BoUdy Academy world, across the whole academy.', 'للطالب المشترك صاحب أعلى نتيجة في عالم أكاديمية BoUdy على مستوى الأكاديمية كلها.')}<Until r={main} /></p>
            <Leader r={main} />
          </div>
        </div>
      )}
      {rest.length > 0 && (
        <div className="qpgrid">
          {rest.map((r) => (
            <div className={`qpcard ${r.subject_id ? 'course' : ''}`} key={r.id}>
              {r.image && pics[r.image] ? <img src={pics[r.image]} alt="" className="qpimg" loading="lazy" /> : <span className="qpic" aria-hidden="true">🎁</span>}
              <div className="qptx">
                <span className={`tag ${r.subject_id ? 'qcourse' : 'or'}`}>{r.subject_id
                  ? <>{t('Only for students of', 'خاصة بطلاب كورس')} <span dir="auto">{r.course}</span></>
                  : t('For all the academy\'s students', 'لكل طلاب الأكاديمية')}</span>
                <b dir="auto">{r.title}</b>
                <span className="small">{t(`For ${placeOf(r.place)} place`, `للمركز ${placeOf(r.place)}`)}{r.subject_id ? t(' in this course\'s world', ' في عالم هذا الكورس') : t(' in the BoUdy Academy world', ' في عالم أكاديمية BoUdy')}.<Until r={r} /></span>
                {r.details && <span className="small" dir="auto">{r.details}</span>}
                <Leader r={r} />
                {r.subject_id && worlds.includes(r.subject_id) && <Link className="btn sm" href={`/quest?w=${worldParam(r.subject_id)}`}>{t('Play this course\'s world', 'العب في عالم الكورس')}</Link>}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
