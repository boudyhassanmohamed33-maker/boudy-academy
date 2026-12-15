import Link from 'next/link';
import Avatar from '@/components/Avatar';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { isTeacher, isAdmin } from '@/lib/roles';
import { getT } from '@/lib/lang';
import { scopeSubjects } from '@/lib/staff';
import { trackName, sortTracks } from '@/lib/tracks';
import { ACADEMY, worldOf, worldParam } from '@/lib/quest/world';
import { THEMES, THEME_LABEL } from '@/lib/quest/engine';
import { saveQuestion, deleteQuestion, importQuestions, saveQuestLevel, deleteQuestLevel, moveQuestLevel, saveQuestSettings, saveRival, rivalAction, saveQuestPrize, questPrizeAction, saveCourseStreaks } from '@/app/actions/quest';
import ActForm from '@/components/ActForm';
import ImagePick from '@/components/ImagePick';
import QuestPics from '@/components/quest/QuestPics';
import { signMany } from '@/lib/media';
import ConfirmButton from '@/components/Confirm';
import { announceWinner, hideWinner } from '@/app/actions/mail';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'BoUdy Quest' };

const SHOW = 80;

// BoUdy Quest for the team: the admin runs the academy world (and sets the points and the prize);
// each teacher runs a world for each of his courses: its question bank, its hand-made levels and its top players.
export default async function QuestAdmin({ searchParams }) {
  const { t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !(isTeacher(profile) || isAdmin(profile))) notFound();
  const admin = isAdmin(profile);
  const sp = await searchParams;
  const [{ data: subs }, { data: tracks0 }, { data: fs }, { data: top0 }, { data: rivals0 }, { data: wins0 }, { data: prizes0 }] = await Promise.all([
    scopeSubjects(sb.from('subjects').select('id, name, university_id').order('name').limit(1000), sb, user, profile),
    sb.from('universities').select('id, name, short, kind, position').limit(200),
    admin ? sb.from('fun_settings').select('quest_points, quest_prize, quest_prize_until, quest_prize_image').maybeSingle() : { data: null },
    sb.rpc('quest_top'),
    admin ? sb.from('quest_rivals').select('*').order('created_at') : { data: [] },
    admin ? sb.from('quest_winners').select('id, world, code, avatar_path, score, prize, note, shown, created_at').order('created_at', { ascending: false }).limit(10) : { data: [] },
    admin ? sb.from('quest_prizes').select('*').order('subject_id', { nullsFirst: true }).order('place').order('created_at').limit(200) : { data: [] },
  ]);
  const prizes = prizes0 || [];
  const prizePics = admin ? await signMany('quest-media', [fs?.quest_prize_image, ...prizes.map((p) => p.image_path)], 3600) : {};
  const subName = Object.fromEntries((subs || []).map((s) => [s.id, s.name]));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const PLACES = [[1, '1st', 'الأول'], [2, '2nd', 'الثاني'], [3, '3rd', 'الثالث'], [4, '4th', 'الرابع'], [5, '5th', 'الخامس'], [6, '6th', 'السادس'], [7, '7th', 'السابع'], [8, '8th', 'الثامن'], [9, '9th', 'التاسع'], [10, '10th', 'العاشر']];
  const rivals = rivals0 || [];
  const rivalPics = await signMany('avatars', rivals.map((r) => r.avatar_path), 3600);
  const leaderOf = (w) => Math.max(0, ...(Array.isArray(top0) ? top0 : []).filter((r) => r.world === w).map((r) => Number(r.score) || 0));
  const tracks = sortTracks(tracks0 || []);
  const tname = Object.fromEntries(tracks.map((u) => [u.id, trackName(u, t)]));
  const worlds = [...(admin ? [{ id: ACADEMY, name: t('BoUdy Academy (all students)', 'أكاديمية BoUdy (كل الطلاب)') }] : []),
    ...(subs || []).map((s) => ({ id: s.id, name: s.name, track: tname[s.university_id] }))];
  const head = (
    <>
      <Link className="back" href="/staff" style={{ color: 'var(--mut)' }}>{t('‹ Dashboard', '‹ لوحة التحكم')}</Link>
      <h2>{t('BoUdy Quest', 'تحدّي BoUdy')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('A jump-and-climb game with no end. Question doors stop the student along the way; a wrong or late answer, a fall, fire or an enemy sends them back to the start of the same level, and they lose that level\'s points. The score comes from the questions: each right answer in time gives 10, up to 5 more for a fast answer and 1 more for each level above 1 (up to 10). Levels get longer and harder by themselves; you add the questions and, if you like, your own first levels.', 'لعبة قفز وتسلّق بلا نهاية. تظهر أبواب الأسئلة للطالب أثناء اللعب، والإجابة الخاطئة أو المتأخرة أو السقوط أو النار أو الوحوش تعيده إلى بداية نفس المستوى ويخسر نقاط هذا المستوى. النتيجة من الأسئلة: كل إجابة صحيحة في الوقت = 10، وحتى 5 زيادة للإجابة السريعة، و1 زيادة عن كل مستوى بعد الأول (حتى 10). المستويات تطول وتصعب تلقائيًا، وأنت تضيف الأسئلة، ويمكنك إضافة مستوياتك الأولى بنفسك.')}</p>
    </>
  );
  if (!worlds.length) return <div className="band"><div className="wrap" style={{ maxWidth: 960 }}>{head}<p className="panel mut">{t('You have no courses yet.', 'لا توجد لديك كورسات بعد.')}</p></div></div>;
  const want = worldOf(sp?.w);
  const cur = worlds.find((w) => w.id === want) || worlds[0];
  const wq = worldParam(cur.id);
  const academy = cur.id === ACADEMY;
  const scope = (q) => (academy ? q.is('subject_id', null) : q.eq('subject_id', cur.id));
  const [{ data: qs, count }, { data: levels }] = await Promise.all([
    scope(sb.from('quest_questions').select('id, question, image, options, answer, explain, seconds, active, asked, right_n, university_id', { count: 'exact' }))
      .order('created_at', { ascending: false }).limit(SHOW),
    scope(sb.from('quest_levels').select('id, position, title, theme, difficulty, question_id, active')).order('position').order('created_at').order('id'),
  ]);
  const questions = qs || [];
  // round 28: this course's streaks and duels (null when the SQL file has not run yet)
  const { data: cst } = academy ? { data: null } : await sb.from('subjects').select('quest_streaks, duels_on, duel_streaks').eq('id', cur.id).maybeSingle();
  const folder = academy ? 'academy' : cur.id;
  const pics = await signMany('quest-media', questions.map((q) => q.image), 3600);
  const top = (Array.isArray(top0) ? top0 : []).filter((r) => r.world === cur.id);
  const W = <input type="hidden" name="world" value={cur.id} />;
  const wins = (wins0 || []).filter((w) => w.world === cur.id);
  const winPics = await signMany('avatars', wins.map((w) => w.avatar_path), 3600);
  // the prize for the student in this place of this world (the big prize for 1st in the academy world), to fill the form
  const prizeFor = (i) => {
    const p = prizes.find((x) => x.live && (x.subject_id || null) === (academy ? null : cur.id) && x.place === i + 1);
    if (p) return p.title;
    return academy && i === 0 ? (fs?.quest_prize || '') : '';
  };
  const Announce = ({ r, i }) => (
    <details className="qannounce">
      <summary className="btn sm">{t('Announce', 'إعلان فائز')}</summary>
      <ActForm action={announceWinner} submit={t('Announce the winner', 'إعلان الفائز')} confirm={t('Announce this student as the winner? Everyone on the site will see it.', 'إعلان هذا الطالب فائزًا؟ سيظهر لكل من على الموقع.')}>
        {W}<input type="hidden" name="student" value={r.student_id} />
        <p className="small" style={{ margin: 0 }}><code dir="ltr">{r.code || '—'}</code> · <b dir="ltr">{r.score}</b> {t('pts', 'نقطة')}</p>
        <label className="f">{t('Prize', 'الجائزة')}<input name="prize" maxLength={300} defaultValue={prizeFor(i)} dir="auto" list="qprizelist" /></label>
        <label className="f">{t('Note (optional)', 'ملاحظة (اختياري)')}<input name="note" maxLength={300} dir="auto" /></label>
        <label className="chk"><input type="checkbox" name="email" /> {t('Also prepare an e-mail to everyone registered', 'تجهيز رسالة بريد لكل المسجلين أيضًا')}</label>
      </ActForm>
    </details>
  );
  const TrackSel = ({ v }) => academy ? (
    <label className="f">{t('For which students', 'لأي طلاب')}
      <select name="track" defaultValue={v || ''}><option value="">{t('All tracks', 'كل المسارات')}</option>{tracks.map((u) => <option key={u.id} value={u.id}>{trackName(u, t)}</option>)}</select></label>
  ) : null;
  const QForm = ({ q }) => {
    const opts = [...(q?.options || []), '', '', '', '', '', ''].slice(0, 6);
    return (
      <ActForm action={saveQuestion} submit={q ? t('Save', 'حفظ') : t('Add question', 'إضافة السؤال')}>
        {W}{q && <input type="hidden" name="id" value={q.id} />}
        <label className="f">{t('Question (text, a picture, or both)', 'السؤال (نص أو صورة أو الاثنان)')}<textarea name="question" maxLength={600} rows={2} defaultValue={q?.question || ''} dir="auto" /></label>
        <ImagePick name="image" bucket="quest-media" prefix={folder} label={t('Question picture', 'صورة السؤال')} initialPath={q?.image || ''} initialUrl={(q?.image && pics[q.image]) || ''} />
        <p className="small mut" style={{ margin: '4px 0' }}>{t('Choices (2 to 6). Tick the right one.', 'الاختيارات (من 2 إلى 6). حدّد الإجابة الصحيحة.')}</p>
        <div className="qchoices">
          {opts.map((o, i) => (
            <label key={i} className="qchoice">
              <input type="radio" name="answer" value={i} defaultChecked={q ? q.answer === i : i === 0} aria-label={t(`Choice ${i + 1} is right`, `الاختيار ${i + 1} صحيح`)} />
              <input name={`opt${i}`} defaultValue={o} maxLength={300} required={i < 2} placeholder={t(`Choice ${i + 1}`, `الاختيار ${i + 1}`)} dir="auto" />
            </label>
          ))}
        </div>
        <div className="row2">
          <label className="f">{t('Explanation after answering (optional)', 'الشرح بعد الإجابة (اختياري)')}<input name="explain" defaultValue={q?.explain || ''} maxLength={600} dir="auto" /></label>
          <label className="f">{t('Time to answer (seconds)', 'وقت الإجابة (بالثواني)')}<input name="seconds" type="number" min="5" max="300" defaultValue={q?.seconds || 30} required dir="ltr" /></label>
        </div>
        <div className="row2">
          <TrackSel v={q?.university_id} />
          <label className="f">{t('Used in the game', 'مستخدم في اللعبة')}<select name="active" defaultValue={q && !q.active ? 'off' : 'on'}><option value="on">{t('Yes', 'نعم')}</option><option value="off">{t('No (hidden)', 'لا (مخفي)')}</option></select></label>
        </div>
      </ActForm>
    );
  };
  const PrizeForm = ({ p }) => (
    <ActForm action={saveQuestPrize} submit={p ? t('Save', 'حفظ') : t('Add the prize', 'إضافة الجائزة')}>
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="row2">
        <label className="f">{t('For', 'لمن')}
          <select name="scope" defaultValue={p?.subject_id || ''}>
            <option value="">{t('All the academy (BoUdy Academy world)', 'كل الأكاديمية (عالم أكاديمية BoUdy)')}</option>
            {(subs || []).map((s) => <option key={s.id} value={s.id}>{t('Only students of: ', 'طلاب كورس: ')}{s.name}{tname[s.university_id] ? ` · ${tname[s.university_id]}` : ''}</option>)}
          </select></label>
        <label className="f">{t('Which place wins it', 'المركز الذي يفوز بها')}
          <select name="place" defaultValue={String(p?.place || 1)}>{PLACES.map(([n, en, ar]) => <option key={n} value={n}>{t(en, ar)}</option>)}</select></label>
      </div>
      <label className="f">{t('The prize', 'الجائزة')}<input name="title" maxLength={160} required defaultValue={p?.title || ''} dir="auto" placeholder={t('Headphones for the top student of the course', 'سماعة لأول طالب في الكورس')} /></label>
      <label className="f">{t('Details (optional)', 'تفاصيل (اختياري)')}<textarea name="details" rows={2} maxLength={600} defaultValue={p?.details || ''} dir="auto" /></label>
      <div className="row2">
        <label className="f">{t('End date (empty = no end)', 'تاريخ الانتهاء (فارغ = بلا نهاية)')}<input name="until" type="date" defaultValue={p?.until || ''} dir="ltr" /></label>
        <label className="f">{t('Shown to students', 'ظاهرة للطلاب')}<select name="live" defaultValue={p && !p.live ? 'off' : 'on'}><option value="on">{t('Yes', 'نعم')}</option><option value="off">{t('No (hidden)', 'لا (مخفية)')}</option></select></label>
      </div>
      <ImagePick name="image" bucket="quest-media" prefix="academy" label={t('Picture of the prize', 'صورة الجائزة')} initialPath={p?.image_path || ''} initialUrl={(p?.image_path && prizePics[p.image_path]) || ''} />
    </ActForm>
  );
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 960 }}>
      {head}

      {admin && (
        <details className="panel" open={!fs?.quest_prize}>
          <summary><b>🏆 {t('Streaks and the big prize', 'الاستريكات والجائزة الكبرى')}</b></summary>
          <ActForm action={saveQuestSettings} submit={t('Save', 'حفظ')}>
            <div className="row2">
              <label className="f">{t('🔥 Streaks for each question a student answers right (once per question; a course can set its own)', '🔥 استريكات كل سؤال يجيبه الطالب صح (مرة واحدة لكل سؤال، ويمكن لكل كورس تحديد رقمه)')}<input name="quest_points" type="number" min="0" max="1000" defaultValue={fs?.quest_points ?? 10} dir="ltr" /></label>
              <label className="f">{t('Prize end date (empty = no end)', 'تاريخ انتهاء الجائزة (فارغ = بلا نهاية)')}<input name="prize_until" type="date" defaultValue={fs?.quest_prize_until || ''} dir="ltr" /></label>
            </div>
            <label className="f">{t('The big prize, shown to every student (empty = none)', 'الجائزة الكبرى الظاهرة لكل الطلاب (فارغ = بلا جائزة)')}
              <input name="prize" maxLength={300} defaultValue={fs?.quest_prize || ''} dir="auto" placeholder={t('A big prize for the highest score this month!', 'جائزة كبيرة لصاحب أعلى نتيجة هذا الشهر!')} /></label>
            <ImagePick name="prize_image" bucket="quest-media" prefix="academy" label={t('Picture of the big prize', 'صورة الجائزة الكبرى')} initialPath={fs?.quest_prize_image || ''} initialUrl={(fs?.quest_prize_image && prizePics[fs.quest_prize_image]) || ''} />
            <p className="small mut" style={{ margin: '4px 0 0' }}>{t('Every student sees it above the game as the big prize, with a line that it goes to the enrolled student with the highest score in the BoUdy Academy world across the whole academy, and who leads now. The game has no end, so word the prize for the highest score, not for finishing.', 'يراها كل الطلاب أعلى اللعبة كجائزة كبرى، مع سطر يوضح أنها للطالب المشترك صاحب أعلى نتيجة في عالم أكاديمية BoUdy على مستوى الأكاديمية كلها، ومن يتصدر الآن. اللعبة بلا نهاية، لذلك اجعل الجائزة لأعلى نتيجة وليس لإنهاء اللعبة.')}</p>
          </ActForm>
        </details>
      )}

      {admin && (
        <details className="panel">
          <summary><b>🎁 {t('More prizes (for the academy or for one course)', 'جوائز أخرى (للأكاديمية أو لكورس معيّن)')}</b> <span className="tag">{prizes.length}</span></summary>
          <p className="small mut" style={{ margin: '4px 0 8px' }}>{t('Add as many prizes as you like. Choose "All the academy" or one course, and the place that wins it. Every student sees every prize on the game page; a course prize says it is only for that course\'s students, and only students who have that course open can win it (it goes by the ranking of that course\'s world, so the course needs game questions).', 'أضف الجوائز التي تريدها. اختر «كل الأكاديمية» أو كورسًا معيّنًا، والمركز الذي يفوز بها. كل الطلاب يرون كل الجوائز في صفحة اللعبة، وجائزة الكورس مكتوب عليها أنها خاصة بطلاب هذا الكورس فقط، ولا يفوز بها إلا من لديه الكورس مفتوحًا (حسب ترتيب عالم هذا الكورس، لذلك يحتاج الكورس إلى أسئلة في اللعبة).')}</p>
          {prizes.map((p) => {
            const over = p.until && String(p.until) < today;
            return (
              <div className="panel" key={p.id} style={{ margin: '8px 0', opacity: p.live && !over ? 1 : 0.7 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                  {p.image_path && prizePics[p.image_path] ? <img className="qav" src={prizePics[p.image_path]} alt="" /> : <span className="qav ini" aria-hidden="true">🎁</span>}
                  <b dir="auto">{p.title}</b>
                  <span className="tag">{p.subject_id ? <span dir="auto">{subName[p.subject_id] || t('A course', 'كورس')}</span> : t('All the academy', 'كل الأكاديمية')}</span>
                  <span className="tag">{t(`${(PLACES[p.place - 1] || PLACES[0])[1]} place`, `المركز ${(PLACES[p.place - 1] || PLACES[0])[2]}`)}</span>
                  <span className={`tag ${p.live && !over ? 'or' : ''}`}>{!p.live ? t('Hidden', 'مخفية') : over ? t('Ended', 'انتهت') : t('Shown', 'ظاهرة')}</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                  <form action={questPrizeAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="act" value={p.live ? 'off' : 'on'} /><button className="btn sm ghost">{p.live ? t('Hide', 'إخفاء') : t('Show', 'إظهار')}</button></form>
                  <form action={questPrizeAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="act" value="del" /><ConfirmButton msg={t('Delete this prize?', 'حذف هذه الجائزة؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
                </div>
                <details><summary className="small">{t('Edit', 'تعديل')}</summary><PrizeForm p={p} /></details>
              </div>
            );
          })}
          <details className="panel" open={!prizes.length}>
            <summary><b>{t('Add a prize', 'إضافة جائزة')}</b></summary>
            <PrizeForm />
          </details>
        </details>
      )}

      {admin && (
        <details className="panel" open={rivals.some((r) => r.waiting)}>
          <summary><b>⚡ {t('The academy\'s rival (up to 2)', 'منافس الأكاديمية (حتى 2)')}</b>{rivals.some((r) => r.waiting) && <span className="tag or" style={{ marginInlineStart: 6 }}>{t('Waiting for Continue', 'في انتظار «متابعة»')}</span>}</summary>
          <p className="small mut" style={{ margin: '4px 0 8px' }}>{t('A rival with the code, name and photo you choose, to push the top students. When on, it climbs by "step" points every N minutes (worked out when students open the ranking) up to "margin" points above the best real student, then waits until you press Continue. Its row looks like any other; under the ranking students see one general line: the contest has rivals from the academy, and the prize goes to the highest enrolled student. It never takes the prize, never appears in the top players list, and cannot be picked as the winner.',
            'منافس بالكود والاسم والصورة التي تختارها، لتحفيز أعلى الطلاب. عند تشغيله يرتفع بعدد نقاط «الخطوة» كل عدد من الدقائق (يُحسب عندما يفتح الطلاب الترتيب) حتى يصبح أعلى من أفضل طالب بمقدار «الفارق»، ثم يتوقف حتى تضغط «متابعة». يظهر صفه مثل أي طالب، وتحت الترتيب يرى الطلاب سطرًا عامًا واحدًا: المسابقة فيها منافسون من الأكاديمية للتحدي، والجائزة لأعلى طالب مشترك. لا يأخذ الجائزة أبدًا، ولا يظهر في قائمة أفضل اللاعبين، ولا يمكن اختياره كفائز.')}</p>
          {rivals.map((r) => (
            <div className="panel" key={r.id} style={{ margin: '8px 0' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                {rivalPics[r.avatar_path] ? <img className="qav" src={rivalPics[r.avatar_path]} alt="" /> : <span className="qav ini" aria-hidden="true">⚡</span>}
                <b dir="ltr">{r.code}</b>{r.name ? <span className="mut">· <span dir="auto">{r.name}</span></span> : null}
                <span className="tag">{t(`Score ${r.score}`, `النتيجة ${r.score}`)}</span>
                <span className="small mut">{t(`Best student now: ${leaderOf(r.world)}`, `أعلى طالب الآن: ${leaderOf(r.world)}`)}</span>
                <span className={`tag ${r.active ? 'or' : ''}`}>{!r.active ? t('Off (hidden)', 'متوقف (مخفي)') : r.waiting ? t('Waiting for Continue', 'في انتظار «متابعة»') : t('On, climbing', 'يعمل ويرتفع')}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                {!r.active && <form action={rivalAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="act" value="on" /><button className="btn sm">{t('Turn on', 'تشغيل')}</button></form>}
                {r.active && r.waiting && <form action={rivalAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="act" value="go" /><button className="btn sm">{t('Continue', 'متابعة')}</button></form>}
                {r.active && <form action={rivalAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="act" value="off" /><button className="btn sm ghost">{t('Turn off (hide)', 'إيقاف (إخفاء)')}</button></form>}
                <form action={rivalAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="act" value="del" /><ConfirmButton msg={t('Delete this rival?', 'حذف هذا المنافس؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
              </div>
              <RivalForm r={r} />
            </div>
          ))}
          {rivals.length < 2 && (
            <details className="panel">
              <summary><b>{t('Add a rival', 'إضافة منافس')}</b></summary>
              <RivalForm />
            </details>
          )}
        </details>
      )}

      {admin && <datalist id="qprizelist">{[fs?.quest_prize, ...prizes.map((p) => p.title)].filter(Boolean).map((x, k) => <option key={k} value={x} />)}</datalist>}
      <nav className="qworlds" aria-label={t('Worlds', 'العوالم')}>
        {worlds.map((w) => (
          <Link key={w.id} href={`/staff/quest?w=${worldParam(w.id)}`} className={`tag ${w.id === cur.id ? 'or' : ''}`} aria-current={w.id === cur.id ? 'page' : undefined}>{w.name}{w.track ? ` · ${w.track}` : ''}</Link>
        ))}
      </nav>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '10px 0' }}>
        <h3 style={{ margin: 0 }}>{cur.name}</h3>
        <Link className="btn sm ghost" href={`/staff/quest/try?w=${wq}`}>{t('Try the game', 'جرّب اللعبة')}</Link>
      </div>
      {!academy && cst && (
        <details className="panel">
          <summary><b>🔥 {t('Streaks and duels for this course', 'الاستريكات والتحديات لهذا الكورس')}</b></summary>
          <ActForm action={saveCourseStreaks} submit={t('Save', 'حفظ')}>
            {W}
            <div className="row2">
              <label className="f">{t('Streaks for each right game answer (empty = the academy number)', 'استريكات كل إجابة صحيحة في اللعبة (فارغ = رقم الأكاديمية)')}<input name="quest_streaks" type="number" min="0" max="1000" defaultValue={cst.quest_streaks ?? ''} dir="ltr" /></label>
              <label className="f">{t('Streaks for winning a duel', 'استريكات الفوز في التحدي')}<input name="duel_streaks" type="number" min="0" max="1000" defaultValue={cst.duel_streaks ?? 5} dir="ltr" /></label>
            </div>
            <label className="chk"><input type="checkbox" name="duels_on" defaultChecked={!!cst.duels_on} /> {t('Open student duels for this course (uses this question bank)', 'فتح التحديات بين الطلاب لهذا الكورس (من بنك الأسئلة هذا)')}</label>
            <p className="small mut" style={{ margin: '4px 0 0' }}>{t('Streaks for mid-lesson questions are set on each question in the lesson; streaks for an exam are set in the exam settings.', 'استريكات أسئلة منتصف الدرس تُحدد في كل سؤال داخل الدرس، واستريكات الامتحان تُحدد في إعدادات الامتحان.')}</p>
          </ActForm>
        </details>
      )}
      {!academy && (count || 0) === 0 && <p className="panel mut">{t('Students see this course\'s world only after you add at least one question.', 'يرى الطلاب عالم هذا الكورس بعد أن تضيف سؤالًا واحدًا على الأقل.')}</p>}

      <h3>{t('Top players', 'أفضل اللاعبين')}</h3>
      {!top.length ? <p className="panel mut">{t('No one has played yet.', 'لم يلعب أحد بعد.')}</p> : (
        <div style={{ overflowX: 'auto' }}><table className="acct"><thead><tr>
          <th>#</th><th>{t('Code', 'الكود')}</th><th>{t('Student', 'الطالب')}</th>{academy && <th>{t('Track', 'المسار')}</th>}<th>{t('Best score', 'أعلى نتيجة')}</th><th>{t('Best level', 'أعلى مستوى')}</th><th>{t('Games', 'المحاولات')}</th>{admin && <th>{t('Winner', 'الفائز')}</th>}
        </tr></thead><tbody>
          {top.map((r, i) => (
            <tr key={r.student_id}><td>{i + 1}</td><td><Link href={`/staff/students/${r.student_id}`} className="plink qcode"><Avatar id={r.student_id} path={r.avatar} name={r.name} size={28} /><code dir="ltr">{r.code || '—'}</code></Link></td><td><Link href={`/staff/students/${r.student_id}`}>{r.name || '—'}</Link></td>{academy && <td>{r.track || '—'}</td>}<td dir="ltr"><b>{r.score}</b></td><td dir="ltr">{r.best}</td><td dir="ltr">{r.runs}</td>{admin && <td><Announce r={r} i={i} /></td>}</tr>
          ))}
        </tbody></table></div>
      )}

      {admin && wins.length > 0 && (
        <details className="panel">
          <summary><b>{t('Announced winners', 'الفائزون المعلنون')}</b> <span className="tag">{wins.length}</span></summary>
          <ul className="qwins">
            {wins.map((w) => (
              <li key={w.id}>
                {w.avatar_path && winPics[w.avatar_path] ? <img src={winPics[w.avatar_path]} alt="" className="qav" /> : <span className="qav ini" aria-hidden="true">🏆</span>}
                <span><code dir="ltr">{w.code || '—'}</code> · <span dir="ltr">{w.score}</span> {t('pts', 'نقطة')}{w.prize ? ` · ${w.prize}` : ''}<br /><span className="small mut" dir="ltr">{new Date(w.created_at).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo' })}</span></span>
                {w.shown ? (
                  <form action={hideWinner}><input type="hidden" name="id" value={w.id} /><button className="btn sm ghost">{t('Stop showing', 'إيقاف العرض')}</button></form>
                ) : <span className="tag">{t('Hidden', 'مخفي')}</span>}
              </li>
            ))}
          </ul>
          <p className="small mut" style={{ margin: '6px 0 0' }}>{t('Everyone signed in sees the newest shown winner once as a celebration (for 30 days), and it stays on the game page.', 'يرى كل من يدخل الموقع أحدث فائز معروض مرة واحدة كاحتفال (لمدة 30 يومًا)، ويبقى ظاهرًا في صفحة اللعبة.')}</p>
        </details>
      )}

      <h3>{t('Question bank', 'بنك الأسئلة')} <span className="tag">{count || 0}</span></h3>
      <details className="panel">
        <summary><b>{t('Add one question', 'إضافة سؤال')}</b></summary>
        <QForm />
      </details>
      <details className="panel">
        <summary><b>{t('Add many questions (paste or file)', 'إضافة أسئلة كثيرة (لصق أو ملف)')}</b></summary>
        <ActForm action={importQuestions} submit={t('Add the questions', 'إضافة الأسئلة')}>
          {W}
          <div className="qformat small">
            <p style={{ margin: '0 0 4px' }}><b>{t('Text: ', 'نص: ')}</b>{t('one question per block, with an empty line between questions. First line = the question; then one choice per line; put * before the right choice. Optional: a line "= explanation", a line "time: 45" and a line "picture: q1.jpg" for a picture you choose below (with a picture, the question text may be left out).', 'كل سؤال في مجموعة أسطر، وسطر فارغ بين كل سؤال والذي بعده. السطر الأول = السؤال، ثم كل اختيار في سطر، وضع * قبل الإجابة الصحيحة. اختياري: سطر «= الشرح» وسطر «الوقت: 45» وسطر «صورة: q1.jpg» لصورة تختارها بالأسفل (مع الصورة يمكن ترك نص السؤال).')}</p>
            <pre dir="auto">{t('What is the unit of force?\n- Joule\n* Newton\n- Watt\n= Force is measured in newtons.\ntime: 30\n\npicture: circuit1.jpg\n* 5 ohm\n- 10 ohm', 'ما وحدة قياس القوة؟\n- جول\n* نيوتن\n- وات\n= القوة تقاس بالنيوتن.\nالوقت: 30\n\nصورة: circuit1.jpg\n* 5 أوم\n- 10 أوم')}</pre>
            <p style={{ margin: '6px 0 4px' }}><b>{t('CSV / Excel: ', 'ملف CSV / إكسل: ')}</b>{t('save the sheet as CSV with these columns in order: question, right answer, wrong 1, wrong 2, wrong 3, wrong 4, explanation, seconds, picture file name. Empty cells are fine; a header row is skipped.', 'احفظ الشيت بصيغة CSV بهذه الأعمدة بالترتيب: السؤال، الإجابة الصحيحة، خطأ 1، خطأ 2، خطأ 3، خطأ 4، الشرح، الثواني، اسم ملف الصورة. الخانات الفارغة مقبولة، وصف العناوين يتم تخطيه.')}</p>
          </div>
          <label className="f">{t('Paste here', 'الصق هنا')}<textarea name="text" rows={6} dir="auto" /></label>
          <div className="row2">
            <label className="f">{t('Or choose a file (.txt or .csv, up to 2 MB)', 'أو اختر ملفًا (‎.txt أو ‎.csv، حتى 2 ميجابايت)')}<input name="file" type="file" accept=".csv,.txt,text/csv,text/plain" /></label>
            <label className="f">{t('Time for questions without a time (seconds)', 'الوقت للأسئلة التي ليس لها وقت (بالثواني)')}<input name="seconds" type="number" min="5" max="300" defaultValue={30} required dir="ltr" /></label>
          </div>
          <QuestPics folder={folder} />
          <TrackSel />
        </ActForm>
      </details>
      {questions.length > 0 && (
        <div style={{ display: 'grid', gap: 8 }}>
          {count > questions.length && <p className="small mut" style={{ margin: 0 }}>{t(`Showing the newest ${questions.length} of ${count}.`, `يظهر أحدث ${questions.length} من ${count}.`)}</p>}
          {questions.map((q) => (
            <details className="panel" key={q.id} style={{ opacity: q.active ? 1 : 0.6 }}>
              <summary>
                {q.image && <span aria-label={t('Picture question', 'سؤال بصورة')}>🖼️ </span>}<span dir="auto">{q.question || t('(picture only)', '(صورة فقط)')}</span>{' '}
                <span className="small mut">· ✓ <span dir="auto">{q.options?.[q.answer]}</span> · ⏱ <span dir="ltr">{q.seconds}s</span>
                  {q.asked > 0 && <> · {t(`${q.right_n}/${q.asked} right`, `${q.right_n}/${q.asked} صحيحة`)}</>}
                  {academy && q.university_id && <> · {tname[q.university_id] || ''}</>}
                  {!q.active && <> · {t('hidden', 'مخفي')}</>}</span>
              </summary>
              <QForm q={q} />
              <form action={deleteQuestion} style={{ marginTop: 6 }}>{W}<input type="hidden" name="id" value={q.id} />
                <ConfirmButton msg={t('Delete this question?', 'حذف هذا السؤال؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
            </details>
          ))}
        </div>
      )}

      <h3>{t('Your own levels (optional)', 'مستوياتك الخاصة (اختياري)')}</h3>
      <p className="small mut" style={{ marginTop: 0 }}>{t('These come first, in this order. After them the game makes new levels by itself, each longer and harder than the last, with no end.', 'تأتي هذه المستويات أولًا بهذا الترتيب، وبعدها تصنع اللعبة مستويات جديدة تلقائيًا، كل مستوى أطول وأصعب من الذي قبله، بلا نهاية.')}</p>
      {(levels || []).map((l, i) => (
        <div className="panel" key={l.id}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
            <b>{t(`Level ${i + 1}`, `المستوى ${i + 1}`)}</b>
            <form action={moveQuestLevel}>{W}<input type="hidden" name="id" value={l.id} /><input type="hidden" name="dir" value="up" /><button className="btn sm ghost" disabled={i === 0} aria-label={t('Move up', 'تحريك لأعلى')}>▲</button></form>
            <form action={moveQuestLevel}>{W}<input type="hidden" name="id" value={l.id} /><input type="hidden" name="dir" value="down" /><button className="btn sm ghost" disabled={i === levels.length - 1} aria-label={t('Move down', 'تحريك لأسفل')}>▼</button></form>
            <Link className="btn sm ghost" href={`/staff/quest/try?w=${wq}&n=${i + 1}`}>{t('Try', 'جرّب')}</Link>
            <form action={deleteQuestLevel}>{W}<input type="hidden" name="id" value={l.id} /><ConfirmButton msg={t('Delete this level?', 'حذف هذا المستوى؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
          </div>
          <LevelForm l={l} />
        </div>
      ))}
      <details className="panel">
        <summary><b>{t('Add a level', 'إضافة مستوى')}</b></summary>
        <LevelForm />
      </details>
    </div></div>
  );

  function RivalForm({ r }) {
    return (
      <ActForm action={saveRival} submit={r ? t('Save', 'حفظ') : t('Add rival', 'إضافة المنافس')}>
        {r && <><input type="hidden" name="id" value={r.id} /><input type="hidden" name="score0" value={r.score} /></>}
        <div className="row2">
          <label className="f">{t('Code shown in the ranking', 'الكود الظاهر في الترتيب')}<input name="code" required maxLength={30} defaultValue={r?.code || ''} dir="ltr" /></label>
          <label className="f">{t('Name (for you only)', 'الاسم (لك فقط)')}<input name="name" maxLength={60} defaultValue={r?.name || ''} dir="auto" /></label>
        </div>
        <ImagePick name="avatar" bucket="avatars" prefix={user.id} label={t('Photo above the code', 'الصورة فوق الكود')} initialPath={r?.avatar_path || ''} initialUrl={(r?.avatar_path && rivalPics[r.avatar_path]) || ''} />
        <div className="row2">
          <label className="f">{t('World', 'العالم')}<select name="world" defaultValue={r?.world || ACADEMY}>{worlds.map((w) => <option key={w.id} value={w.id}>{w.name}{w.track ? ` · ${w.track}` : ''}</option>)}</select></label>
          <label className="f">{r ? t('Score now (change only to set it)', 'النتيجة الآن (غيّرها فقط لتحديدها)') : t('Starting score', 'نتيجة البداية')}<input name="score" type="number" min="0" max="100000000" defaultValue={r ? r.score : Math.max(0, leaderOf(ACADEMY) - 100)} dir="ltr" /></label>
        </div>
        <div className="row2">
          <label className="f">{t('Margin above the best student', 'الفارق فوق أعلى طالب')}<input name="margin" type="number" min="0" max="100000" defaultValue={r?.margin ?? 150} dir="ltr" required /></label>
          <label className="f">{t('Step (points each time)', 'الخطوة (نقاط كل مرة)')}<input name="step" type="number" min="1" max="100000" defaultValue={r?.step ?? 50} dir="ltr" required /></label>
        </div>
        <label className="f">{t('Every how many minutes', 'كل كم دقيقة')}
          <select name="every" defaultValue={String(r?.every_min ?? 60)}>{[15, 30, 60, 120, 180, 360, 720, 1440].map((m) => <option key={m} value={m}>{m < 60 ? t(`${m} minutes`, `${m} دقيقة`) : t(`${m / 60} hour(s)`, `${m / 60} ساعة`)}</option>)}</select></label>
      </ActForm>
    );
  }

  function LevelForm({ l }) {
    return (
      <ActForm action={saveQuestLevel} submit={l ? t('Save', 'حفظ') : t('Add level', 'إضافة المستوى')}>
        {W}{l && <input type="hidden" name="id" value={l.id} />}
        <div className="row2">
          <label className="f">{t('Level name', 'اسم المستوى')}<input name="title" required maxLength={80} defaultValue={l?.title || ''} dir="auto" /></label>
          <label className="f">{t('Place', 'المكان')}<select name="theme" defaultValue={l?.theme || 'grass'}>{THEMES.map((k) => <option key={k} value={k}>{THEME_LABEL[k][0]} {t(THEME_LABEL[k][1], THEME_LABEL[k][2])}</option>)}</select></label>
        </div>
        <div className="row2">
          <label className="f">{t('Difficulty (1 easy to 10 hardest)', 'الصعوبة (1 سهل إلى 10 الأصعب)')}<input name="difficulty" type="number" min="1" max="10" defaultValue={l?.difficulty || 1} required dir="ltr" /></label>
          <label className="f">{t('First question of this level (optional)', 'أول سؤال في هذا المستوى (اختياري)')}
            <select name="question_id" defaultValue={l?.question_id || ''}><option value="">{t('Random from the bank', 'عشوائي من البنك')}</option>
              {questions.map((q) => <option key={q.id} value={q.id}>{(q.image ? '🖼️ ' : '') + (String(q.question || '').slice(0, 70) || t('Picture question', 'سؤال بصورة'))}</option>)}</select></label>
        </div>
      </ActForm>
    );
  }
}
