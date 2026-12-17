import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import ActForm from '@/components/ActForm';
import ImagePick from '@/components/ImagePick';
import ConfirmButton from '@/components/Confirm';
import { signMany } from '@/lib/media';
import { saveGameSettings } from '@/app/actions/gameSettings';
import { saveRival, rivalAction, saveQuestPrize, questPrizeAction } from '@/app/actions/quest';
import { ACADEMY } from '@/lib/quest/world';
import { DEFAULT_FACTS } from '@/lib/quest/facts';
import { trackName, sortTracks } from '@/lib/tracks';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Game settings' };

const COLS = 'quest_on, quest_free_on, quest_free_max, quest_facts_on, duels_all_on, quest_pass_on, quest_pass_price, quest_pass_wallet, quest_pass_proof, quest_pass_max, trial_lives, quest_points, quest_pitch, quest_prize, quest_prize_until, quest_prize_image, invite_on, invite_streaks, watch_points, homework_points, show_names';
const PLACES = [[1, '1st', 'الأول'], [2, '2nd', 'الثاني'], [3, '3rd', 'الثالث'], [4, '4th', 'الرابع'], [5, '5th', 'الخامس'], [6, '6th', 'السادس'], [7, '7th', 'السابع'], [8, '8th', 'الثامن'], [9, '9th', 'التاسع'], [10, '10th', 'العاشر']];

// Round 31: one page for every setting of the game (the admin only), in short groups:
// the switches, joining the draw, the rules and streaks, the prizes, the academy's rival and the facts.
// The payment numbers are not here: they live on «أرقام الدعم» and the game reads them from there.
export default async function GameSettings() {
  const { t } = await getT();
  const { sb, user } = await requireAdmin();
  const [{ data: fs, error }, { data: rivals0 }, { data: prizes0 }, { data: subs0 }, { data: tracks0 }, { data: top0 }, { data: pays0 }] = await Promise.all([
    sb.from('fun_settings').select(COLS).maybeSingle(),
    sb.from('quest_rivals').select('*').order('created_at').limit(20),
    sb.from('quest_prizes').select('*').order('subject_id', { nullsFirst: true }).order('place').order('created_at').limit(200),
    sb.from('subjects').select('id, name, university_id').order('name').limit(1000),
    sb.from('universities').select('id, name, short, kind, position').limit(200),
    sb.rpc('quest_top'),
    sb.from('support_contacts').select('kind').in('kind', ['wallet', 'instapay']),
  ]);
  const rivals = rivals0 || [];
  const prizes = prizes0 || [];
  const subs = subs0 || [];
  const tname = Object.fromEntries(sortTracks(tracks0 || []).map((u) => [u.id, trackName(u, t)]));
  const subName = Object.fromEntries(subs.map((s) => [s.id, s.name]));
  const worlds = [{ id: ACADEMY, name: t('BoUdy Academy (all students)', 'أكاديمية BoUdy (كل الطلاب)') }, ...subs.map((s) => ({ id: s.id, name: s.name, track: tname[s.university_id] }))];
  const leaderOf = (w) => Math.max(0, ...(Array.isArray(top0) ? top0 : []).filter((r) => r.world === w).map((r) => Number(r.score) || 0));
  const [pics, rivalPics] = await Promise.all([
    signMany('quest-media', [fs?.quest_prize_image, ...prizes.map((p) => p.image_path)].filter(Boolean), 3600),
    signMany('avatars', rivals.map((r) => r.avatar_path).filter(Boolean), 3600),
  ]);
  const facts = fs?.quest_pitch || DEFAULT_FACTS.map(([ar, en]) => `${ar} || ${en}`).join('\n');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const nWallet = (pays0 || []).filter((c) => c.kind === 'wallet').length;
  const nInsta = (pays0 || []).filter((c) => c.kind === 'instapay').length;
  const waiting = rivals.filter((r) => r.active && r.waiting).length;
  const place = (n) => PLACES[n - 1] || PLACES[0];

  const Hint = ({ en, ar }) => <small className="gs-hint">{t(en, ar)}</small>;
  const Switch = ({ k, en, ar, hen, har }) => (
    <label className="gs-sw"><input type="checkbox" name={k} defaultChecked={!!fs?.[k]} /><span><b>{t(en, ar)}</b><Hint en={hen} ar={har} /></span></label>
  );
  const Num = ({ k, en, ar, hen, har, min, max, d }) => (
    <label className="gs-num"><span>{t(en, ar)}</span><input name={k} type="number" inputMode="numeric" min={min} max={max} step="1" required defaultValue={fs?.[k] ?? d} dir="ltr" /><Hint en={hen} ar={har} /></label>
  );
  const Txt = ({ k, en, ar, hen, har }) => (
    <label className="gs-num"><span>{t(en, ar)}</span><input name={k} maxLength={300} defaultValue={fs?.[k] || ''} dir="auto" /><Hint en={hen} ar={har} /></label>
  );
  const Act = ({ id, act, label, ghost }) => (
    <form action={rivalAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="act" value={act} /><button className={`btn sm${ghost ? ' ghost' : ''}`}>{label}</button></form>
  );

  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 980 }}>
      <Link className="back" href="/staff" style={{ color: 'var(--mut)' }}>{t('‹ Dashboard', '‹ لوحة التحكم')}</Link>
      <h2 style={{ marginBottom: 4 }}>⚙️ {t('Game settings', 'إعدادات اللعبة')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Every setting of BoUdy Quest is on this page, in short groups. Questions and levels stay on the BoUdy Quest page.', 'كل إعدادات تحدّي BoUdy في هذه الصفحة، في مجموعات قصيرة. الأسئلة والمستويات في صفحة تحدّي BoUdy.')}</p>
      <nav className="gs-jump" aria-label={t('Sections', 'الأقسام')}>
        <a href="#gs-on">{t('Switches', 'التشغيل')}</a>
        <a href="#gs-join">{t('Joining the draw', 'الاشتراك في السحب')}</a>
        <a href="#gs-rules">{t('Rules and streaks', 'القواعد والاستريكات')}</a>
        <a href="#gs-prize">{t('Prizes', 'الجوائز')}</a>
        <a href="#gs-rival">⚡ {t('Academy rival', 'منافس الأكاديمية')}{waiting ? <span className="tag warn" style={{ marginInlineStart: 4 }}>{waiting}</span> : null}</a>
        <a href="#gs-facts">{t("Messages", "الرسائل")}</a>
      </nav>
      {waiting > 0 && <p className="gs-alert"><a href="#gs-rival">⚡ {t('The academy rival is waiting for you to press Continue ›', 'منافس الأكاديمية في انتظار أن تضغط «متابعة» ›')}</a></p>}

      {error || !fs ? <p className="err">{t('These settings are not ready yet. Run the round 30 SQL file first.', 'هذه الإعدادات غير جاهزة بعد. شغّل ملف SQL الخاص بالتحديث 30 أولًا.')}</p> : (
        <ActForm action={saveGameSettings} className="cform gs-form" submit={t('Save the settings', 'حفظ الإعدادات')} btn="btn gs-save" confirm={t('Save the game settings? Students see the changes right away.', 'حفظ إعدادات اللعبة؟ ستظهر التغييرات للطلاب فورًا.')}>
          <section className="panel gs-card" id="gs-on">
            <h3>{t('1. Switches', '١. التشغيل والإيقاف')}</h3>
            <div className="gs-sws">
              <Switch k="quest_on" en="The game is on" ar="اللعبة مفعّلة" hen="Off hides the game from everyone but the staff." har="الإيقاف يخفي اللعبة عن الجميع ما عدا الفريق." />
              <Switch k="quest_free_on" en="Free play" ar="اللعب المجاني" hen="Visitors play without streaks or ranking." har="الزوار يلعبون بدون استريكات أو ترتيب." />
              <Switch k="quest_pass_on" en="Joining the draw is open" ar="الاشتراك في السحب مفتوح" hen="Outsiders can pay and join." har="غير المشتركين يدفعون وينضمون." />
              <Switch k="quest_facts_on" en="Messages in the free game" ar="رسائل اللعبة المجانية" hen="One at a question door, each once, the door opens after 30 seconds." har="رسالة عند باب الأسئلة، كل رسالة مرة واحدة، ويفتح الباب بعد 30 ثانية." />
              <Switch k="duels_all_on" en="Duels" ar="التحديات بين الطلاب" hen="Each teacher also has a switch for their course." har="ولكل مدرس مفتاح لكورسه." />
              <Switch k="invite_on" en="Invite a friend" ar="«ادعُ صاحبك»" hen="Streaks when a friend's first course opens." har="استريكات عند فتح أول كورس للصديق." />
              <Switch k="show_names" en="First names in the rankings" ar="الأسماء الأولى في الترتيب" hen="Off shows student codes instead." har="الإيقاف يُظهر كود الطالب بدل الاسم." />
            </div>
          </section>

          <section className="panel gs-card" id="gs-join">
            <h3>{t('2. Joining the draw', '٢. الاشتراك في السحب')}</h3>
            <div className="gs-grid">
              <Num k="quest_pass_price" min={0} max={100000} d={30} en="Entry amount (EGP)" ar="مبلغ الاشتراك (جنيه)" hen="What an outsider pays." har="ما يدفعه غير المشترك." />
              <Num k="quest_pass_max" min={1} max={50} d={1} en="Entries per student" ar="مرات الدخول لكل طالب" hen="1 to 50." har="من 1 إلى 50." />
              <Txt k="quest_pass_proof" en="Where to send the receipt" ar="أين يُرسل إيصال التحويل" hen="A link or a number. Empty: the first WhatsApp number." har="رابط أو رقم. فارغ: أول رقم واتساب." />
              <Txt k="quest_pass_wallet" en="Extra payment note" ar="ملاحظة إضافية عن الدفع" hen="Optional, one line." har="اختياري، سطر واحد." />
            </div>
            <p className="gs-note">💳 {t(`Payment numbers come from Support numbers: ${nWallet} cash wallet(s), ${nInsta} InstaPay. `, `أرقام الدفع تُؤخذ من «أرقام الدعم»: ${nWallet} محفظة كاش، ${nInsta} إنستاباي. `)}<Link href="/staff/support">{t('Edit them ›', 'تعديلها ›')}</Link></p>
          </section>

          <section className="panel gs-card" id="gs-rules">
            <h3>{t('3. Rules and streaks', '٣. القواعد والاستريكات')}</h3>
            <div className="gs-grid">
              <Num k="trial_lives" min={1} max={10} d={3} en="Lives in free play" ar="المحاولات في اللعب المجاني" hen="1 to 10." har="من 1 إلى 10." />
              <Num k="quest_free_max" min={0} max={100} d={0} en="Free games per student" ar="مرات اللعب المجاني للطالب" hen="0 = no limit." har="0 = بلا حد." />
              <Num k="quest_points" min={0} max={1000} d={10} en="Streaks per right answer" ar="استريكات كل إجابة صحيحة" hen="A teacher can set their own." har="ويمكن للمدرس وضع رقم لكورسه." />
              <Num k="invite_streaks" min={0} max={10000} d={6000} en="Streaks per invited friend" ar="استريكات كل صديق مدعو" hen="Once, when the friend's first course opens." har="مرة واحدة عند فتح أول كورس للصديق." />
              <Num k="watch_points" min={0} max={1000} d={5} en="Streaks for watching a lesson" ar="استريكات مشاهدة الدرس" hen="First play of each lesson." har="أول تشغيل لكل درس." />
              <Num k="homework_points" min={0} max={1000} d={10} en="Streaks for a homework" ar="استريكات تسليم الواجب" hen="Each homework handed in." har="كل واجب يتم تسليمه." />
            </div>
          </section>

          <section className="panel gs-card" id="gs-prize">
            <h3>{t('4. The big prize', '٤. الجائزة الكبرى')}</h3>
            <div className="gs-grid gs-grid2">
              <label className="gs-num"><span>{t('The prize', 'الجائزة')}</span><input name="quest_prize" maxLength={300} defaultValue={fs.quest_prize || ''} dir="auto" /><Hint en="Goes to the first student in the ranking." ar="للطالب الأول في الترتيب." /></label>
              <label className="gs-num"><span>{t('End date', 'تاريخ الانتهاء')}</span><input name="quest_prize_until" type="date" defaultValue={fs.quest_prize_until || ''} dir="ltr" /><Hint en="Empty = no end date." ar="فارغ = بلا موعد انتهاء." /></label>
            </div>
            <ImagePick name="prize_image" bucket="quest-media" prefix="academy" label={t('Picture of the prize', 'صورة الجائزة')} initialPath={fs.quest_prize_image || ''} initialUrl={(fs.quest_prize_image && pics[fs.quest_prize_image]) || ''} />
          </section>

          <section className="panel gs-card" id="gs-facts">
            <h3>{t('5. Messages in the free game', '٥. رسائل اللعبة المجانية')}</h3>
            <p className="gs-note" style={{ marginTop: 0 }}>{t('A student without a course sees one message at a question door; the door opens after 30 seconds. Each message shows once to each student (on the same phone or browser). Always included, besides your lines: your word that quiz, midterm and final exams don\'t go outside our revisions (3 wordings), and how streaks are collected (3 messages).', 'الطالب غير المشترك يرى رسالة واحدة عند باب الأسئلة، ويفتح الباب بعد 30 ثانية. تظهر كل رسالة مرة واحدة لكل طالب (على نفس الهاتف أو المتصفح). تُضاف دائمًا إلى سطورك: كلمتك بأن امتحانات الكويزات والميدترم والفاينال لا تخرج عن مراجعاتنا (بثلاث صيغ)، وطريقة جمع الاستريكات (3 رسائل).')}</p>
            <details>
              <summary className="small">{t('Show and edit the facts', 'عرض المعلومات وتعديلها')}</summary>
              <Hint en="One message per line: Arabic || English. 30 lines at most, 220 letters each. Keep them true." ar="رسالة في كل سطر: عربي || English. 30 سطرًا كحد أقصى و220 حرفًا لكل سطر. اكتب معلومات صحيحة فقط." />
              <textarea name="quest_pitch" rows={10} defaultValue={facts} dir="auto" style={{ width: '100%', marginTop: 6 }} />
            </details>
          </section>
        </ActForm>
      )}

      <section className="panel gs-card" id="gs-prizes">
        <h3>🎁 {t('More prizes', 'جوائز أخرى')} <span className="tag">{prizes.length}</span></h3>
        <p className="gs-note" style={{ marginTop: 0 }}>{t('For the whole academy or for one course, and the place that wins it. A course prize is only for that course\'s students.', 'للأكاديمية كلها أو لكورس معيّن، والمركز الذي يفوز بها. جائزة الكورس لطلاب هذا الكورس فقط.')}</p>
        {prizes.map((p) => {
          const over = p.until && String(p.until) < today;
          return (
            <div className="gs-item" key={p.id} style={{ opacity: p.live && !over ? 1 : 0.7 }}>
              <div className="gs-itop">
                {p.image_path && pics[p.image_path] ? <img className="qav" src={pics[p.image_path]} alt="" /> : <span className="qav ini" aria-hidden="true">🎁</span>}
                <b dir="auto">{p.title}</b>
                <span className="tag">{p.subject_id ? <span dir="auto">{subName[p.subject_id] || t('A course', 'كورس')}</span> : t('All the academy', 'كل الأكاديمية')}</span>
                <span className="tag">{t(`${place(p.place)[1]} place`, `المركز ${place(p.place)[2]}`)}</span>
                <span className={`tag ${p.live && !over ? 'or' : ''}`}>{!p.live ? t('Hidden', 'مخفية') : over ? t('Ended', 'انتهت') : t('Shown', 'ظاهرة')}</span>
                <span className="gs-btns">
                  <form action={questPrizeAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="act" value={p.live ? 'off' : 'on'} /><button className="btn sm ghost">{p.live ? t('Hide', 'إخفاء') : t('Show', 'إظهار')}</button></form>
                  <form action={questPrizeAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="act" value="del" /><ConfirmButton msg={t('Delete this prize?', 'حذف هذه الجائزة؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
                </span>
              </div>
              <details><summary className="small">{t('Edit', 'تعديل')}</summary><PrizeForm p={p} /></details>
            </div>
          );
        })}
        <details className="gs-add" open={!prizes.length}>
          <summary><b>＋ {t('Add a prize', 'إضافة جائزة')}</b></summary>
          <PrizeForm />
        </details>
      </section>

      <section className="panel gs-card gs-rival" id="gs-rival">
        <h3>⚡ {t('The academy rival (the automatic contestant)', 'منافس الأكاديمية (المتسابق الآلي)')} <span className="tag">{rivals.length} / 2</span></h3>
        <p className="gs-note" style={{ marginTop: 0 }}>{t('Shows in the ranking with the code and photo you choose. When on, it climbs step by step up to a set margin above the best student, then waits until you press Continue. It never takes a prize, and under the ranking students see that the contest has rivals from the academy and the prize goes to the top enrolled student.', 'يظهر في الترتيب بالكود والصورة التي تختارها. عند تشغيله يرتفع خطوة بخطوة حتى يصبح أعلى من أفضل طالب بالفارق الذي تحدده، ثم يتوقف حتى تضغط «متابعة». لا يأخذ أي جائزة، وتحت الترتيب يرى الطلاب أن المسابقة فيها منافسون من الأكاديمية وأن الجائزة لأعلى طالب مشترك.')}</p>
        {rivals.map((r) => (
          <div className={`gs-item${r.active && r.waiting ? ' gs-wait' : ''}`} key={r.id}>
            <div className="gs-itop">
              {rivalPics[r.avatar_path] ? <img className="qav" src={rivalPics[r.avatar_path]} alt="" /> : <span className="qav ini" aria-hidden="true">⚡</span>}
              <b dir="ltr">{r.code}</b>{r.name ? <span className="mut small" dir="auto">{r.name}</span> : null}
              <span className="tag">{r.world === ACADEMY ? t('Academy game', 'لعبة الأكاديمية') : <span dir="auto">{subName[r.world] || t('Course game', 'لعبة كورس')}</span>}</span>
              <span className="small mut">{t(`Score ${r.score} · best student ${leaderOf(r.world)}`, `نتيجته ${r.score} · أعلى طالب ${leaderOf(r.world)}`)}</span>
              <span className={`tag ${r.active ? (r.waiting ? 'warn' : 'ok') : ''}`}>{!r.active ? t('Off', 'متوقف') : r.waiting ? t('Waiting for Continue', 'في انتظار «متابعة»') : t('On, climbing', 'يعمل ويرتفع')}</span>
              <span className="gs-btns">
                {!r.active && <Act id={r.id} act="on" label={t('Turn on', 'تشغيل')} />}
                {r.active && r.waiting && <Act id={r.id} act="go" label={t('Continue', 'متابعة')} />}
                {r.active && <Act id={r.id} act="off" label={t('Turn off', 'إيقاف')} ghost />}
                <form action={rivalAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="act" value="del" /><ConfirmButton msg={t('Delete this rival?', 'حذف هذا المنافس؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
              </span>
            </div>
            <details><summary className="small">{t('Edit the code, photo and pace', 'تعديل الكود والصورة والسرعة')}</summary><RivalForm r={r} /></details>
          </div>
        ))}
        {rivals.length < 2 ? (
          <details className="gs-add" open={!rivals.length}>
            <summary><b>＋ {t('Add a rival', 'إضافة منافس')}</b></summary>
            <RivalForm />
          </details>
        ) : <p className="gs-note">{t('Two rivals at most. Delete one to add another.', 'منافسان اثنان كحد أقصى. احذف واحدًا لإضافة غيره.')}</p>}
      </section>

      <section className="panel gs-card">
        <h3>{t('Other game pages', 'صفحات أخرى للعبة')}</h3>
        <div className="gs-links">
          <Link href="/staff/quest">🎮 {t('BoUdy Quest: questions, levels, ranking, trying the game', 'تحدّي BoUdy: الأسئلة والمستويات والترتيب وتجربة اللعبة')}</Link>
          <Link href="/staff/quest-pass">🎟️ {t('Draw entries waiting for approval', 'طلبات الاشتراك في السحب')}</Link>
          <Link href="/staff/fun">🔥 {t('Streaks shop and on or off per track', 'متجر الاستريكات والتشغيل لكل مسار')}</Link>
          <Link href="/staff/invite">🤝 {t('Invite a friend: who invited whom', 'ادعُ صاحبك: من دعا من')}</Link>
          <Link href="/staff/support">💳 {t('Support and payment numbers', 'أرقام الدعم والدفع')}</Link>
        </div>
      </section>
    </div></div>
  );

  function PrizeForm({ p }) {
    return (
      <ActForm action={saveQuestPrize} submit={p ? t('Save', 'حفظ') : t('Add the prize', 'إضافة الجائزة')}>
        {p && <input type="hidden" name="id" value={p.id} />}
        <div className="gs-grid">
          <label className="gs-num"><span>{t('For', 'لمن')}</span>
            <select name="scope" defaultValue={p?.subject_id || ''}>
              <option value="">{t('All the academy', 'كل الأكاديمية')}</option>
              {subs.map((s) => <option key={s.id} value={s.id}>{t('Only students of: ', 'طلاب كورس: ')}{s.name}{tname[s.university_id] ? ` · ${tname[s.university_id]}` : ''}</option>)}
            </select></label>
          <label className="gs-num"><span>{t('Which place wins it', 'المركز الذي يفوز بها')}</span>
            <select name="place" defaultValue={String(p?.place || 1)}>{PLACES.map(([n, en, ar]) => <option key={n} value={n}>{t(en, ar)}</option>)}</select></label>
          <label className="gs-num"><span>{t('End date', 'تاريخ الانتهاء')}</span><input name="until" type="date" defaultValue={p?.until || ''} dir="ltr" /></label>
          <label className="gs-num"><span>{t('Shown to students', 'ظاهرة للطلاب')}</span><select name="live" defaultValue={p && !p.live ? 'off' : 'on'}><option value="on">{t('Yes', 'نعم')}</option><option value="off">{t('No (hidden)', 'لا (مخفية)')}</option></select></label>
        </div>
        <label className="f">{t('The prize', 'الجائزة')}<input name="title" maxLength={160} required defaultValue={p?.title || ''} dir="auto" placeholder={t('Headphones for the top student of the course', 'سماعة لأول طالب في الكورس')} /></label>
        <label className="f">{t('Details (optional)', 'تفاصيل (اختياري)')}<textarea name="details" rows={2} maxLength={600} defaultValue={p?.details || ''} dir="auto" /></label>
        <ImagePick name="image" bucket="quest-media" prefix="academy" label={t('Picture of the prize', 'صورة الجائزة')} initialPath={p?.image_path || ''} initialUrl={(p?.image_path && pics[p.image_path]) || ''} />
      </ActForm>
    );
  }

  function RivalForm({ r }) {
    return (
      <ActForm action={saveRival} submit={r ? t('Save', 'حفظ') : t('Add the rival', 'إضافة المنافس')}>
        {r && <><input type="hidden" name="id" value={r.id} /><input type="hidden" name="score0" value={r.score} /></>}
        <div className="gs-grid">
          <label className="gs-num"><span>{t('Code shown in the ranking', 'الكود الظاهر في الترتيب')}</span><input name="code" required maxLength={30} defaultValue={r?.code || ''} dir="ltr" /></label>
          <label className="gs-num"><span>{t('Name (for you only)', 'الاسم (لك فقط)')}</span><input name="name" maxLength={60} defaultValue={r?.name || ''} dir="auto" /></label>
          <label className="gs-num"><span>{t('Game', 'اللعبة')}</span><select name="world" defaultValue={r?.world || ACADEMY}>{worlds.map((w) => <option key={w.id} value={w.id}>{w.name}{w.track ? ` · ${w.track}` : ''}</option>)}</select></label>
          <label className="gs-num"><span>{r ? t('Score now', 'النتيجة الآن') : t('Starting score', 'نتيجة البداية')}</span><input name="score" type="number" min="0" max="100000000" defaultValue={r ? r.score : Math.max(0, leaderOf(ACADEMY) - 100)} dir="ltr" /></label>
          <label className="gs-num"><span>{t('Margin above the best student', 'الفارق فوق أعلى طالب')}</span><input name="margin" type="number" min="0" max="100000" defaultValue={r?.margin ?? 150} dir="ltr" required /></label>
          <label className="gs-num"><span>{t('Step (points each time)', 'الخطوة (نقاط كل مرة)')}</span><input name="step" type="number" min="1" max="100000" defaultValue={r?.step ?? 50} dir="ltr" required /></label>
          <label className="gs-num"><span>{t('Every', 'كل')}</span>
            <select name="every" defaultValue={String(r?.every_min ?? 60)}>{[15, 30, 60, 120, 180, 360, 720, 1440].map((m) => <option key={m} value={m}>{m < 60 ? t(`${m} minutes`, `${m} دقيقة`) : t(`${m / 60} hour(s)`, `${m / 60} ساعة`)}</option>)}</select></label>
        </div>
        <ImagePick name="avatar" bucket="avatars" prefix={user.id} label={t('Photo above the code', 'الصورة فوق الكود')} initialPath={r?.avatar_path || ''} initialUrl={(r?.avatar_path && rivalPics[r.avatar_path]) || ''} />
      </ActForm>
    );
  }
}
