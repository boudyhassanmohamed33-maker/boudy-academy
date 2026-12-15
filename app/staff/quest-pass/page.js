import Link from 'next/link';
import RequestGuide from '@/components/RequestGuide';
import { requireAdminOrManager } from '@/lib/auth';
import { isAdmin } from '@/lib/roles';
import { decideQuestPass, saveQuestPassSettings } from '@/app/actions/quest';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import Avatar from '@/components/Avatar';
import ActForm from '@/components/ActForm';
import { saveJoinSettings } from '@/app/actions/quest';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Game entry requests' };

// Paid entry to BoUdy Quest for students with no course. The student transfers the amount, presses "I sent the transfer"
// and sends the screenshot; the admin or the admin team checks it here and opens the game with questions (and the prize draw).
export default async function QuestPasses({ searchParams }) {
  const { sb, profile } = await requireAdminOrManager();
  const admin = isAdmin(profile);
  const { lang, t } = await getT();
  const sp = await searchParams;
  const show = ['approved', 'rejected'].includes(sp?.show) ? sp.show : 'pending';
  const [{ data: rows }, { data: fs }] = await Promise.all([
    sb.from('quest_passes')
      .select('id, status, amount, ref, until, created_at, decided_at, student:profiles!quest_passes_student_id_fkey(id, full_name, student_code, avatar_path, phone, whatsapp, email)')
      .eq('status', show).order('created_at', { ascending: show === 'pending' }).limit(300),
    sb.from('fun_settings').select('quest_pass_on, quest_pass_price, quest_pass_wallet, quest_pass_proof, quest_pass_max, quest_prize_until').eq('id', true).maybeSingle(),
  ]);
  const { data: r28 } = admin ? await sb.from('fun_settings').select('pay_cash, pay_instapay, quest_pitch, trial_lives').eq('id', true).maybeSingle() : { data: null };
  const tabs = [['pending', t('Waiting', 'في الانتظار')], ['approved', t('Opened', 'تم الفتح')], ['rejected', t('Declined', 'المرفوضة')]];
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <Link className="back" href="/staff" style={{ color: 'var(--mut)' }}>{t('‹ Dashboard', '‹ لوحة التحكم')}</Link>
      <h2>{t('Game entry requests', 'طلبات دخول اللعبة')}</h2>
      <RequestGuide kind="quest" />
      <p className="small mut">{t('Students with no course can pay to play BoUdy Quest with questions and enter the prize draw. Check the transfer screenshot, then press Open. The entry lasts until the prize end date set at that time (no date = no end). Click the student to see the full profile.',
        'يمكن للطلاب غير المشتركين في أي كورس الدفع للعب تحدّي BoUdy بالأسئلة ودخول السحب على الجائزة. راجع صورة التحويل ثم اضغط «فتح». يستمر الدخول حتى تاريخ انتهاء الجائزة المحدد وقتها (بدون تاريخ = بلا نهاية). اضغط على الطالب لعرض بياناته كاملة.')}</p>
      {!fs?.quest_pass_on && <p className="panel mut">{t('Paid entry is off now: students do not see it.', 'الدخول المدفوع متوقف الآن: لا يظهر للطلاب.')}</p>}

      {admin && (
        <details className="panel" open={!fs?.quest_pass_on}>
          <summary><b>{t('Settings', 'الإعدادات')}</b></summary>
          <ActForm action={saveQuestPassSettings} submit={t('Save', 'حفظ')}>
            <label className="f" style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" name="on" defaultChecked={!!fs?.quest_pass_on} style={{ width: 'auto' }} /> {t('Show paid entry to students with no course', 'إظهار الدخول المدفوع للطلاب غير المشتركين')}</label>
            <div className="row2">
              <label className="f">{t('Amount (EGP)', 'المبلغ (جنيه)')}<input name="price" type="number" min="0" max="100000" defaultValue={fs?.quest_pass_price ?? 30} dir="ltr" required /></label>
              <label className="f">{t('Times one student may pay', 'عدد مرات الدفع المسموح بها للطالب')}<input name="max" type="number" min="1" max="50" defaultValue={fs?.quest_pass_max ?? 1} dir="ltr" required /></label>
            </div>
            <label className="f">{t('InstaPay / wallet number(s) to transfer to', 'رقم (أرقام) إنستاباي أو المحفظة للتحويل')}<input name="wallet" maxLength={300} defaultValue={fs?.quest_pass_wallet || ''} dir="auto" /></label>
            <label className="f">{t('Where to send the screenshot: a WhatsApp number or a link (empty = the first support WhatsApp number)', 'مكان إرسال صورة التحويل: رقم واتساب أو رابط (فارغ = أول رقم واتساب في أرقام الدعم)')}<input name="proof" maxLength={300} defaultValue={fs?.quest_pass_proof || ''} dir="auto" /></label>
            <p className="small mut" style={{ margin: '4px 0 0' }}>{t(`Entries opened now last until the prize end date: ${fs?.quest_prize_until || 'no end date'}. Change it from BoUdy Quest settings.`, `الدخول الذي يُفتح الآن يستمر حتى تاريخ انتهاء الجائزة: ${fs?.quest_prize_until || 'بلا تاريخ انتهاء'}. يمكن تغييره من إعدادات تحدّي BoUdy.`)}</p>
          </ActForm>
        </details>
      )}

      {admin && (
        <details className="panel">
          <summary><b>{t('Transfer numbers and the free game', 'أرقام التحويل واللعب المجاني')}</b></summary>
          {!r28 ? <p className="err">{t('Run the round 28 SQL file first.', 'شغّل ملف SQL الخاص بالتحديث 28 أولًا.')}</p> : (
            <ActForm action={saveJoinSettings} submit={t('Save', 'حفظ')}>
              <div className="row2">
                <label className="f">{t('Cash wallet numbers', 'أرقام محافظ الكاش')}<input name="pay_cash" maxLength={300} defaultValue={r28.pay_cash || ''} dir="auto" placeholder="01xxxxxxxxx (Vodafone Cash)" /></label>
                <label className="f">{t('InstaPay address or number', 'عنوان أو رقم إنستاباي')}<input name="pay_instapay" maxLength={300} defaultValue={r28.pay_instapay || ''} dir="auto" placeholder="name@instapay" /></label>
              </div>
              <p className="small mut" style={{ margin: '0 0 10px' }}>{t('Shown to students in the game entry and on the Support page.', 'تظهر للطلاب في دخول اللعبة وفي صفحة الدعم.')}</p>
              <label className="f">{t('Lives in the free game', 'عدد الأرواح في اللعب المجاني')}<input name="trial_lives" type="number" min="1" max="10" defaultValue={r28.trial_lives ?? 3} dir="ltr" style={{ maxWidth: 120 }} /></label>
              <label className="f">{t('Lines at the doors of the free game (one per line; empty = the academy\'s default lines)', 'سطور تظهر عند أبواب اللعب المجاني (سطر لكل باب، فارغ = السطور الافتراضية)')}
                <textarea name="pitch" rows={5} maxLength={2000} defaultValue={r28.quest_pitch || ''} dir="auto" placeholder={'مراجعاتنا توقعت معظم أسئلة الامتحانات.\nللطلاب كوبونات وخصومات من وقت لآخر.'} /></label>
            </ActForm>
          )}
        </details>
      )}

      <div style={{ display: 'flex', gap: 8, margin: '10px 0 16px', flexWrap: 'wrap' }}>
        {tabs.map(([k, l]) => <Link key={k} className={`btn sm ${show === k ? '' : 'ghost'}`} href={k === 'pending' ? '/staff/quest-pass' : `/staff/quest-pass?show=${k}`}>{l}</Link>)}
      </div>
      {!rows?.length && <p className="panel mut">{show === 'pending' ? t('No requests right now.', 'لا توجد طلبات الآن.') : t('Nothing here.', 'لا يوجد شيء هنا.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {(rows || []).map((r) => (
          <div className="panel" key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Link href={`/staff/students/${r.student?.id}`} aria-label={t('Full profile', 'البيانات كاملة')}><Avatar id={r.student?.id} path={r.student?.avatar_path} name={r.student?.full_name} size={44} /></Link>
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <Link href={`/staff/students/${r.student?.id}`} className="plink"><b>{r.student?.full_name || t('Student', 'طالب')}</b></Link> <code className="small" dir="ltr">{r.student?.student_code}</code>
              {(r.student?.phone || r.student?.whatsapp) && <div className="small mut" dir="ltr">{r.student?.phone}{r.student?.whatsapp ? ` · WhatsApp ${r.student.whatsapp}` : ''}</div>}
              <div className="small"><b dir="ltr">{r.amount} {t('EGP', 'ج')}</b>{r.ref ? <> · {t('Transfer note:', 'بيانات التحويل:')} <span dir="auto">{r.ref}</span></> : null}</div>
              <div className="small mut">{t('Asked', 'طلب')} {cairo(r.created_at, lang)}{r.decided_at ? ` · ${t('Decided', 'تم القرار')} ${cairo(r.decided_at, lang)}` : ''}{r.status === 'approved' ? ` · ${t('Until', 'حتى')} ${r.until || t('no end', 'بلا نهاية')}` : ''}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {r.status !== 'approved' && (
                <form action={decideQuestPass}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="approved" />
                  <button className="btn sm" type="submit">{t('Open the game', 'فتح اللعبة')}</button></form>
              )}
              {r.status !== 'rejected' && (
                <form action={decideQuestPass}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="rejected" />
                  <button className="btn sm ghost" type="submit">{r.status === 'approved' ? t('Close it', 'إغلاق') : t('Decline', 'رفض')}</button></form>
              )}
            </div>
          </div>
        ))}
      </div>
    </div></div>
  );
}
