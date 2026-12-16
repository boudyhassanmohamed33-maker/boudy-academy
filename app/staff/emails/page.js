import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import { mailReady } from '@/lib/mail';
import { saveMailSettings, sendTestMail, createCampaign, sendCampaignBatch, deleteCampaign } from '@/app/actions/mail';
import ActForm from '@/components/ActForm';
import PendingButton from '@/components/PendingButton';
import ConfirmButton from '@/components/Confirm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Academy e-mails' };

// E-mails from the academy: announcements to everyone registered (sent in batches, each with a stop link)
// and the parents' exam cards. Sending goes through a free mail service (Brevo) set up once in Vercel.
export default async function Emails() {
  const { sb } = await requireAdmin();
  const { lang, t } = await getT();
  const ready = mailReady();
  const { data: lateRow } = await sb.from('fun_settings').select('late_grace_hours').eq('id', true).maybeSingle();
  const [{ data: fs }, { data: camps }, { count: nStudents }, { count: nAll }, { count: nParents }] = await Promise.all([
    sb.from('fun_settings').select('parent_mail_on, parent_cheer_pct').eq('id', true).maybeSingle(),
    sb.from('email_campaigns').select('id, subject, body, audience, sent, failed, done, last_at, created_at, winner_id').order('created_at', { ascending: false }).limit(30),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student').eq('blocked', false).eq('email_optout', false).is('removed_at', null).eq('is_test', false),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('blocked', false).eq('email_optout', false).is('removed_at', null).eq('is_test', false),
    sb.from('profiles').select('id', { count: 'exact', head: true }).not('parent_email', 'is', null).eq('parent_optout', false),
  ]);
  const aud = { students: [t('Students', 'الطلاب'), nStudents || 0], everyone: [t('Everyone registered', 'كل المسجلين'), nAll || 0] };
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
      <Link className="back" href="/staff" style={{ color: 'var(--mut)' }}>{t('‹ Dashboard', '‹ لوحة التحكم')}</Link>
      <h2>{t('Academy e-mails', 'رسائل البريد')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Send an important announcement (like the game winner) to the e-mail of everyone registered, and send each school student\'s exam grade to the parent\'s e-mail. Every e-mail has a link to stop these e-mails.',
        'أرسل إعلانًا مهمًا (مثل فائز اللعبة) إلى بريد كل المسجلين، وأرسل درجة امتحان طالب المدرسة إلى بريد ولي الأمر. كل رسالة فيها رابط لإيقاف هذه الرسائل.')}</p>

      {!ready ? (
        <div className="panel">
          <b>{t('E-mail is not set up yet: one-time setup (free)', 'البريد غير مُعد بعد: إعداد مرة واحدة (مجاني)')}</b>
          <ol className="small" style={{ margin: '8px 0 0', paddingInlineStart: 20, display: 'grid', gap: 4 }}>
            <li>{t('Create a free account at brevo.com.', 'أنشئ حسابًا مجانيًا على brevo.com.')}</li>
            <li>{t('Senders & IP › Senders › Add a sender: the academy e-mail you want to send from, then confirm the code Brevo sends to it.', 'Senders & IP › Senders › Add a sender: بريد الأكاديمية الذي تريد الإرسال منه، ثم أكّد الكود الذي يرسله Brevo إليه.')}</li>
            <li>{t('SMTP & API › API Keys › Generate a new API key, and copy it. Do not send it in any chat.', 'SMTP & API › API Keys › Generate a new API key وانسخه. لا ترسله في أي محادثة.')}</li>
            <li>{t('In Vercel › the boudy-academy project › Settings › Environment Variables, add: BREVO_API_KEY = the key (tick Sensitive), EMAIL_FROM = the sender e-mail, and if you like EMAIL_FROM_NAME = BoUdy Academy.', 'في Vercel › مشروع boudy-academy › Settings › Environment Variables أضف: BREVO_API_KEY = المفتاح (فعّل Sensitive)، وEMAIL_FROM = بريد المرسل، واختياريًا EMAIL_FROM_NAME = BoUdy Academy.')}</li>
            <li>{t('Deployments › the latest › Redeploy. Then come back here and press "Send me a test".', 'Deployments › الأحدث › Redeploy. ثم ارجع هنا واضغط «أرسل لي رسالة تجربة».')}</li>
          </ol>
          <p className="small mut" style={{ margin: '8px 0 0' }}>{t('The free plan sends up to about 300 e-mails a day, so big announcements go out in batches of 250 (press Send again the next day). From a Gmail sender some e-mails may land in spam.', 'الخطة المجانية ترسل حتى 300 رسالة تقريبًا في اليوم، لذلك تُرسل الإعلانات الكبيرة على دفعات من 250 (اضغط «إرسال» مرة أخرى في اليوم التالي). عند الإرسال من بريد Gmail قد تصل بعض الرسائل إلى الرسائل غير المرغوب فيها.')}</p>
        </div>
      ) : (
        <div className="panel">
          <p className="okmsg" style={{ margin: '0 0 6px' }}>{t('E-mail is set up.', 'البريد جاهز للإرسال.')}</p>
          <ActForm action={sendTestMail} submit={t('Send me a test', 'أرسل لي رسالة تجربة')} btn="btn sm ghost"><span /></ActForm>
          <p className="small mut" style={{ margin: '6px 0 0' }}>{t('The free plan sends up to about 300 e-mails a day, so each press sends up to 250.', 'الخطة المجانية ترسل حتى 300 رسالة تقريبًا في اليوم، لذلك كل ضغطة ترسل حتى 250.')}</p>
        </div>
      )}

      <h3>{t('Parents\' exam cards', 'كروت ولي الأمر')}</h3>
      <div className="panel">
        <p className="small" style={{ marginTop: 0 }}>{t(`When a student with a parent e-mail finishes an exam, the parent gets a card with the name, the exam and the grade (exams with written answers: after marking). From the mark you set it is a celebration card. Students with a parent e-mail now: ${nParents || 0}. You and the admin team add it in the student's profile.`,
          `عندما ينهي طالب له بريد ولي أمر أي امتحان، يصل لولي الأمر كارت فيه الاسم والامتحان والدرجة (الامتحانات ذات الإجابات المكتوبة: بعد التصحيح). ومن الدرجة التي تحددها يكون الكارت كارت احتفال. عدد الطلاب الذين لهم بريد ولي أمر الآن: ${nParents || 0}. تضيفه أنت والتيم الإداري من ملف الطالب.`)}</p>
        <ActForm action={saveMailSettings} submit={t('Save', 'حفظ')}>
          <label className="chk"><input type="checkbox" name="on" defaultChecked={fs?.parent_mail_on !== false} /> {t('Send exam cards to parents', 'إرسال كروت الامتحانات لأولياء الأمور')}</label>
          <label className="f">{t('Celebration card from (%)', 'كارت الاحتفال من (%)')}<input name="cheer" type="number" min={1} max={100} defaultValue={fs?.parent_cheer_pct ?? 90} dir="ltr" style={{ maxWidth: 120 }} /></label>
          <label className="f">{t('Late watching: hours from the warning to the hold', 'التأخر في المشاهدة: عدد الساعات من التحذير حتى إيقاف الحساب')}<input name="late_hours" type="number" min={1} max={336} defaultValue={lateRow?.late_grace_hours ?? 24} dir="ltr" style={{ maxWidth: 120 }} /></label>
          <p className="small mut">{t('When a lesson\'s watch deadline passes and the student has not finished it, the student gets a warning and the parent gets an e-mail; after these hours the account is held until you or the team reopen it from the student\'s profile.', 'عندما ينتهي موعد مشاهدة الحصة ولم يكملها الطالب، يصله تحذير ويصل لولي الأمر بريد؛ وبعد هذه الساعات يتوقف الحساب حتى تعيد فتحه أنت أو الفريق من ملف الطالب.')}</p>
        </ActForm>
      </div>

      <h3>{t('Announcements', 'الإعلانات')}</h3>
      <details className="panel" open={!camps?.length}>
        <summary><b>{t('New announcement', 'إعلان جديد')}</b></summary>
        <ActForm action={createCampaign} submit={t('Save the announcement', 'حفظ الإعلان')}>
          <label className="f">{t('Subject', 'العنوان')}<input name="subject" maxLength={150} required dir="auto" /></label>
          <label className="f">{t('Message', 'الرسالة')}<textarea name="body" maxLength={5000} rows={6} required dir="auto" /></label>
          <label className="f">{t('Send to', 'إرسال إلى')}
            <select name="audience" defaultValue="students">
              {Object.entries(aud).map(([k, [n, c]]) => <option key={k} value={k}>{`${n} (${c})`}</option>)}
            </select></label>
        </ActForm>
      </details>
      {!camps?.length ? <p className="panel mut">{t('No announcements yet.', 'لا توجد إعلانات بعد.')}</p> : (
        <ul className="list" style={{ display: 'grid', gap: 10, listStyle: 'none', padding: 0 }}>
          {camps.map((c) => (
            <li key={c.id} className="panel" style={{ margin: 0 }}>
              <b dir="auto">{c.winner_id ? '🏆 ' : ''}{c.subject}</b>
              <p className="small" dir="auto" style={{ whiteSpace: 'pre-wrap', margin: '4px 0' }}>{c.body.length > 300 ? `${c.body.slice(0, 300)}…` : c.body}</p>
              <p className="small mut" style={{ margin: '4px 0' }}>
                {(aud[c.audience] || aud.students)[0]} · {t('Sent', 'أُرسل')} <span dir="ltr">{c.sent}</span>
                {c.failed ? <> · {t('Failed', 'فشل')} <span dir="ltr">{c.failed}</span></> : null}
                {c.last_at ? <> · {t('Last', 'آخر إرسال')} <span dir="ltr">{cairo(c.last_at, lang)}</span></> : null}
                {c.done ? <> · <span className="tag">{t('Done', 'اكتمل')}</span></> : null}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!c.done && ready && (
                  <form action={sendCampaignBatch}><input type="hidden" name="id" value={c.id} />
                    <PendingButton confirm={t('Send this announcement now?', 'إرسال هذا الإعلان الآن؟')}>{c.sent ? t('Send the next batch (up to 250)', 'إرسال الدفعة التالية (حتى 250)') : t('Send (up to 250)', 'إرسال (حتى 250)')}</PendingButton>
                  </form>
                )}
                <form action={deleteCampaign}><input type="hidden" name="id" value={c.id} />
                  <ConfirmButton msg={t('Delete this announcement from the list?', 'حذف هذا الإعلان من القائمة؟')}>{t('Delete', 'حذف')}</ConfirmButton>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div></div>
  );
}
