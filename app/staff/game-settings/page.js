import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import ActForm from '@/components/ActForm';
import ImagePick from '@/components/ImagePick';
import { signMany } from '@/lib/media';
import { saveGameSettings } from '@/app/actions/gameSettings';
import { rivalAction } from '@/app/actions/quest';
import { ACADEMY } from '@/lib/quest/world';
import { DEFAULT_FACTS } from '@/lib/quest/facts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Game settings' };

const COLS = 'quest_on, quest_free_on, quest_free_max, quest_facts_on, duels_all_on, quest_pass_on, quest_pass_price, quest_pass_wallet, quest_pass_proof, quest_pass_max, pay_cash, pay_instapay, trial_lives, quest_points, quest_pitch, quest_prize, quest_prize_until, quest_prize_image, invite_on, invite_streaks, watch_points, homework_points, show_names';

// One place for every setting of the game (the admin only). Each line has a short hint under it.
export default async function GameSettings() {
  const { t } = await getT();
  const { sb } = await requireAdmin();
  const [{ data: fs, error }, { data: rivals0 }] = await Promise.all([
    sb.from('fun_settings').select(COLS).maybeSingle(),
    sb.from('quest_rivals').select('id, world, code, name, score, active, waiting').order('created_at').limit(20),
  ]);
  const rivals = rivals0 || [];
  const pics = fs?.quest_prize_image ? await signMany('quest-media', [fs.quest_prize_image], 3600) : {};
  const facts = fs?.quest_pitch || DEFAULT_FACTS.map(([ar, en]) => `${ar} || ${en}`).join('\n');

  const Hint = ({ en, ar }) => <small className="mut" style={{ display: 'block', fontWeight: 400 }}>{t(en, ar)}</small>;
  const Switch = ({ k, en, ar, hen, har }) => (
    <label className="chk gsrow"><input type="checkbox" name={k} defaultChecked={!!fs?.[k]} /> <span><b>{t(en, ar)}</b><Hint en={hen} ar={har} /></span></label>
  );
  const Num = ({ k, en, ar, hen, har, min, max, d }) => (
    <label className="f">{t(en, ar)}<Hint en={hen} ar={har} /><input name={k} type="number" inputMode="numeric" min={min} max={max} step="1" required defaultValue={fs?.[k] ?? d} dir="ltr" style={{ maxWidth: 160 }} /></label>
  );
  const Txt = ({ k, en, ar, hen, har }) => (
    <label className="f">{t(en, ar)}<Hint en={hen} ar={har} /><input name={k} maxLength={300} defaultValue={fs?.[k] || ''} dir="auto" /></label>
  );

  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 860 }}>
      <Link className="back" href="/staff" style={{ color: 'var(--mut)' }}>{t('‹ Dashboard', '‹ لوحة التحكم')}</Link>
      <h2>⚙️ {t('Game settings', 'إعدادات اللعبة')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Every setting of BoUdy Quest, the draw, the free game and the streaks is here. The boxes show the values in use now. Change what you need, then press Save once at the end.', 'كل إعدادات تحدّي BoUdy والسحب واللعب المجاني والاستريكات هنا. الخانات تعرض القيم المستخدمة الآن. عدّل ما تريد ثم اضغط حفظ مرة واحدة في النهاية.')}</p>
      {error || !fs ? <p className="err">{t('These settings are not ready yet. Run the round 30 SQL file first.', 'هذه الإعدادات غير جاهزة بعد. شغّل ملف SQL الخاص بالتحديث 30 أولًا.')}</p> : (
        <ActForm action={saveGameSettings} submit={t('Save all settings', 'حفظ كل الإعدادات')} btn="btn" confirm={t('Save the game settings? Students see the changes right away.', 'حفظ إعدادات اللعبة؟ ستظهر التغييرات للطلاب فورًا.')}>
          <fieldset className="panel gsec">
            <legend><b>{t('1. Switches', '١. التشغيل والإيقاف')}</b></legend>
            <Switch k="quest_on" en="The game is on" ar="اللعبة مفعّلة" hen="Off hides BoUdy Quest from everyone except the staff." har="الإيقاف يخفي تحدّي BoUdy عن الجميع ما عدا الفريق." />
            <Switch k="quest_free_on" en="Free play is on" ar="اللعب المجاني مفعّل" hen="Visitors and students outside the draw can play without streaks or ranking." har="الزوار والطلاب غير المشتركين في السحب يلعبون بدون استريكات أو ترتيب." />
            <Switch k="quest_pass_on" en="Joining the draw is open" ar="الاشتراك في السحب مفتوح" hen="Shows the amount and the transfer numbers so outsiders can pay and join." har="يُظهر المبلغ وأرقام التحويل ليدفع غير المشتركين وينضموا." />
            <Switch k="quest_facts_on" en="Show facts about the academy" ar="إظهار معلومات عن الأكاديمية" hen="The short facts below rotate at each level of the free game." har="المعلومات القصيرة بالأسفل تتغير مع كل مرحلة في اللعب المجاني." />
            <Switch k="duels_all_on" en="Duels are on" ar="التحديات بين الطلاب مفعّلة" hen="Off closes duels on all courses. Each teacher still has a switch for their course." har="الإيقاف يغلق التحديات في كل الكورسات. ولكل مدرس مفتاح لكورسه." />
            <Switch k="invite_on" en="Invite a friend is on" ar="«ادعُ صاحبك» مفعّل" hen="Students share their link and get streaks when a friend joins a course." har="يشارك الطلاب رابطهم ويحصلون على استريكات عند اشتراك صديقهم في كورس." />
            <Switch k="show_names" en="Show first names in the rankings" ar="إظهار الأسماء الأولى في الترتيب" hen="Off shows student codes instead of names." har="الإيقاف يُظهر كود الطالب بدل الاسم." />
          </fieldset>

          <fieldset className="panel gsec">
            <legend><b>{t('2. Money and joining the draw', '٢. المبلغ والاشتراك في السحب')}</b></legend>
            <Num k="quest_pass_price" min={0} max={100000} d={30} en="Entry amount (EGP)" ar="مبلغ الاشتراك (جنيه)" hen="What an outsider pays to join the draw. 0 to 100000." har="ما يدفعه غير المشترك لدخول السحب. من 0 إلى 100000." />
            <Num k="quest_pass_max" min={1} max={50} d={1} en="Entries per student" ar="عدد مرات الدخول لكل طالب" hen="How many paid entries one student may have. 1 to 50." har="عدد مرات الاشتراك المدفوع للطالب الواحد. من 1 إلى 50." />
            <Txt k="pay_cash" en="Cash wallet numbers" ar="أرقام المحافظ (كاش)" hen="Shown to students with the amount." har="تظهر للطلاب مع المبلغ." />
            <Txt k="pay_instapay" en="InstaPay" ar="إنستاباي" hen="The InstaPay address or number shown to students." har="عنوان أو رقم إنستاباي الذي يظهر للطلاب." />
            <Txt k="quest_pass_wallet" en="Extra payment note" ar="ملاحظة إضافية عن الدفع" hen="Any other way to pay, in one line." har="أي طريقة دفع أخرى في سطر واحد." />
            <Txt k="quest_pass_proof" en="How to send the receipt" ar="طريقة إرسال إيصال التحويل" hen="For example: send a screenshot in the support chat." har="مثال: أرسل صورة التحويل في محادثة الدعم." />
          </fieldset>

          <fieldset className="panel gsec">
            <legend><b>{t('3. Rules and streaks', '٣. القواعد والاستريكات')}</b></legend>
            <Num k="trial_lives" min={1} max={10} d={3} en="Lives in the free game" ar="عدد المحاولات في اللعب المجاني" hen="Falls allowed before a free game ends. 1 to 10." har="عدد مرات السقوط قبل انتهاء اللعبة المجانية. من 1 إلى 10." />
            <Num k="quest_free_max" min={0} max={100} d={0} en="Free games per student" ar="عدد مرات اللعب المجاني لكل طالب" hen="0 means no limit. Visitors without an account are not counted." har="0 يعني بلا حد. الزوار بدون حساب لا يُحسبون." />
            <Num k="quest_points" min={0} max={1000} d={10} en="Streaks per right answer" ar="استريكات كل إجابة صحيحة" hen="For students in the draw. A course teacher can set their own number." har="للطلاب المشتركين في السحب. ويمكن لمدرس الكورس وضع رقم خاص بكورسه." />
            <Num k="invite_streaks" min={0} max={1000} d={20} en="Streaks per invited friend" ar="استريكات كل صديق مدعو" hen="Given once, when the friend joins a course." har="تُمنح مرة واحدة عند اشتراك الصديق في كورس." />
            <Num k="watch_points" min={0} max={1000} d={5} en="Streaks for watching a lesson" ar="استريكات مشاهدة الدرس" hen="Given on the first play of each lesson." har="تُمنح عند أول تشغيل لكل درس." />
            <Num k="homework_points" min={0} max={1000} d={10} en="Streaks for a homework" ar="استريكات تسليم الواجب" hen="Given for each homework handed in." har="تُمنح عن كل واجب يتم تسليمه." />
          </fieldset>

          <fieldset className="panel gsec">
            <legend><b>{t('4. The big prize and the facts', '٤. الجائزة الكبرى والمعلومات')}</b></legend>
            <label className="f">{t('The big prize', 'الجائزة الكبرى')}<Hint en="Shown at the top of the game. It goes to the first student in the ranking." ar="تظهر أعلى صفحة اللعبة، وتذهب للطالب الأول في الترتيب." /><input name="quest_prize" maxLength={300} defaultValue={fs.quest_prize || ''} dir="auto" /></label>
            <label className="f">{t('Prize end date', 'تاريخ انتهاء الجائزة')}<Hint en="Leave empty for no end date." ar="اتركه فارغًا إن لم يكن هناك موعد انتهاء." /><input name="quest_prize_until" type="date" defaultValue={fs.quest_prize_until || ''} dir="ltr" style={{ maxWidth: 200 }} /></label>
            <ImagePick name="prize_image" bucket="quest-media" prefix="academy" label={t('Picture of the prize', 'صورة الجائزة')} initialPath={fs.quest_prize_image || ''} initialUrl={(fs.quest_prize_image && pics[fs.quest_prize_image]) || ''} />
            <label className="f">{t('Facts about the academy', 'معلومات عن الأكاديمية')}<Hint en="One fact per line: Arabic || English. 30 lines at most, 220 letters each. Keep them true." ar="معلومة في كل سطر: عربي || English. 30 سطرًا كحد أقصى و220 حرفًا لكل سطر. اكتب معلومات صحيحة فقط." /><textarea name="quest_pitch" rows={10} defaultValue={facts} dir="auto" /></label>
          </fieldset>
        </ActForm>
      )}

      {rivals.length > 0 && (
        <div className="panel gsec" style={{ marginTop: 14 }}>
          <h3 style={{ marginTop: 0 }}>{t('Academy rivals', 'منافسو الأكاديمية')}</h3>
          <p className="small mut" style={{ marginTop: 0 }}>{t('Turn each rival on or off, or let a waiting rival continue. Edit them on the BoUdy Quest page.', 'شغّل أو أوقف كل منافس، أو اسمح للمنافس المتوقف بالمتابعة. التعديل من صفحة تحدّي BoUdy.')}</p>
          <div style={{ display: 'grid', gap: 8 }}>
            {rivals.map((r) => (
              <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span><code dir="ltr">{r.code}</code> {r.name ? <span dir="auto">{r.name}</span> : null} · <span className="mut small">{r.world === ACADEMY ? t('Academy game', 'لعبة الأكاديمية') : t('Course game', 'لعبة كورس')} · {r.score}</span>
                  {' '}<span className={`tag ${r.active ? (r.waiting ? 'warn' : 'ok') : ''}`}>{r.active ? (r.waiting ? t('Waiting for you', 'في انتظارك') : t('On', 'يعمل')) : t('Off', 'متوقف')}</span></span>
                <span style={{ display: 'flex', gap: 6 }}>
                  {!r.active && <form action={rivalAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="act" value="on" /><button className="btn sm">{t('Turn on', 'تشغيل')}</button></form>}
                  {r.active && r.waiting && <form action={rivalAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="act" value="go" /><button className="btn sm">{t('Continue', 'متابعة')}</button></form>}
                  {r.active && <form action={rivalAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="act" value="off" /><button className="btn sm ghost">{t('Turn off', 'إيقاف')}</button></form>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="panel" style={{ marginTop: 14 }}>
        <h3 style={{ marginTop: 0 }}>{t('Other game pages', 'صفحات أخرى للعبة')}</h3>
        <ul className="small" style={{ margin: 0, paddingInlineStart: 18, lineHeight: 1.9 }}>
          <li><Link href="/staff/quest">{t('BoUdy Quest: questions, levels, course prizes and rivals', 'تحدّي BoUdy: الأسئلة والمراحل وجوائز الكورسات والمنافسون')}</Link></li>
          <li><Link href="/staff/quest-pass">{t('Draw entries waiting for approval', 'طلبات الاشتراك في السحب المنتظرة للموافقة')}</Link></li>
          <li><Link href="/staff/game">{t('Try the game and see the ranking', 'جرّب اللعبة وشاهد الترتيب')}</Link></li>
          <li><Link href="/staff/fun">{t('Streaks shop and on or off per track', 'متجر الاستريكات والتشغيل لكل مسار')}</Link></li>
          <li><Link href="/staff/invite">{t('Invite a friend: who invited whom', 'ادعُ صاحبك: من دعا من')}</Link></li>
        </ul>
      </div>
    </div></div>
  );
}
