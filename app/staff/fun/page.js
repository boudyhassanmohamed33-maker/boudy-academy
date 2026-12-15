import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { isTeacher, isAdmin } from '@/lib/roles';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import { trackName, sortTracks } from '@/lib/tracks';
import { savePrize, deletePrize, decideRedeem, saveFunSettings, setTrackFun } from '@/app/actions/fun';
import ActForm from '@/components/ActForm';
import ConfirmButton from '@/components/Confirm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Fun learning' };

// Fun learning for the team: each teacher sets his own prizes and their price in points and hands them over;
// the admin also switches fun learning on or off per track and sets the points rules.
export default async function FunAdmin() {
  const { lang, t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !(isTeacher(profile) || isAdmin(profile))) notFound();
  const admin = isAdmin(profile);
  const [{ data: prizes }, { data: reqs }, { data: settings }, { data: tracks }, people] = await Promise.all([
    (admin ? sb.from('fun_prizes').select('id, teacher_id, title, details, cost, stock, active, created_at') : sb.from('fun_prizes').select('id, teacher_id, title, details, cost, stock, active, created_at').eq('teacher_id', user.id))
      .order('active', { ascending: false }).order('cost').limit(300),
    sb.rpc('fun_requests'),
    admin ? sb.from('fun_settings').select('show_names, watch_points, homework_points').maybeSingle() : { data: null },
    admin ? sb.from('universities').select('id, name, short, kind, position, fun_off').limit(200) : { data: [] },
    admin ? sb.from('profiles').select('id, full_name, email').in('role', ['teacher', 'admin']).limit(300) : { data: [] },
  ]);
  const nameOf = Object.fromEntries((people?.data || []).map((p) => [p.id, p.full_name || p.email]));
  const all = Array.isArray(reqs) ? reqs : [];
  const waiting = all.filter((r) => r.status === 'waiting');
  const done = all.filter((r) => r.status !== 'waiting').slice(0, 40);
  const mine = (prizes || []).filter((p) => p.teacher_id === user.id);
  const others = admin ? (prizes || []).filter((p) => p.teacher_id !== user.id) : [];
  const ai = !!process.env.GEMINI_API_KEY;
  const PrizeRow = ({ p, owner }) => (
    <div className="panel" style={{ opacity: p.active ? 1 : 0.65 }}>
      {owner && <p className="small mut" style={{ margin: '0 0 6px' }}>{t('Teacher', 'المدرس')}: {nameOf[p.teacher_id] || '—'}</p>}
      <ActForm action={savePrize}>
        <input type="hidden" name="id" value={p.id} />
        <div className="row2">
          <label className="f">{t('Prize', 'الجائزة')}<input name="title" defaultValue={p.title} required maxLength={120} /></label>
          <label className="f">{t('Price in streaks', 'السعر بالاستريكات')}<input name="cost" type="number" min="1" defaultValue={p.cost} required dir="ltr" /></label>
        </div>
        <div className="row2">
          <label className="f">{t('Details (optional)', 'التفاصيل (اختياري)')}<input name="details" defaultValue={p.details || ''} maxLength={500} /></label>
          <label className="f">{t('How many left (empty = no limit)', 'الكمية المتبقية (فارغ = بلا حد)')}<input name="stock" type="number" min="0" defaultValue={p.stock ?? ''} dir="ltr" /></label>
        </div>
        <label className="f" style={{ maxWidth: 220 }}>{t('Shown to students', 'ظاهرة للطلاب')}
          <select name="active" defaultValue={p.active ? 'on' : 'off'}><option value="on">{t('Yes', 'نعم')}</option><option value="off">{t('No (hidden)', 'لا (مخفية)')}</option></select></label>
      </ActForm>
      {p.active && <form action={deletePrize} style={{ marginTop: 6 }}><input type="hidden" name="id" value={p.id} /><ConfirmButton msg={t('Hide this prize from students?', 'إخفاء هذه الجائزة عن الطلاب؟')}>{t('Hide', 'إخفاء')}</ConfirmButton></form>}
    </div>
  );
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 960 }}>
      <Link className="back" href="/staff" style={{ color: 'var(--mut)' }}>{t('‹ Dashboard', '‹ لوحة التحكم')}</Link>
      <h2>{t('Fun learning & prizes', 'التعلم الممتع والجوائز')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Students win streaks in your courses by answering the lesson activities, watching lessons and handing in homework. They spend the streaks on your prizes. No prize shows to students until you add one.', 'يكسب الطلاب نقاطًا في كورساتك بالإجابة على أنشطة الدروس ومشاهدة الدروس وتسليم الواجبات، ويستخدمون الاستريكات في جوائزك. لا تظهر أي جائزة للطلاب حتى تضيفها.')}</p>

      <h3>{t('Prize requests', 'طلبات الجوائز')} {waiting.length > 0 && <span className="tag or">{waiting.length} {t('waiting', 'في الانتظار')}</span>}</h3>
      {!waiting.length && <p className="panel mut">{t('No requests waiting.', 'لا توجد طلبات في الانتظار.')}</p>}
      <div style={{ display: 'grid', gap: 8 }}>
        {waiting.map((r) => (
          <div className="panel" key={r.id}>
            <p style={{ margin: '0 0 6px' }}><b>{r.prize_title}</b> · 🔥 {r.cost} · <Link href={`/staff/students/${r.student_id}`}>{r.student_name || t('Student', 'طالب')}</Link>{r.student_code ? <> · <code dir="ltr">{r.student_code}</code></> : null}{admin && r.teacher_name ? <> · {t('Teacher', 'المدرس')}: {r.teacher_name}</> : null} · <span className="mut small">{cairo(r.created_at, lang)}</span></p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <ActForm action={decideRedeem} submit={t('Handed over', 'تم التسليم')} style={{ display: 'flex', gap: 6, alignItems: 'end' }}>
                <input type="hidden" name="id" value={r.id} /><input type="hidden" name="ok" value="1" />
              </ActForm>
              <ActForm action={decideRedeem} submit={t('Decline (streaks back)', 'رفض (إرجاع الاستريكات)')} btn="btn sm ghost" style={{ display: 'flex', gap: 6, alignItems: 'end' }}>
                <input type="hidden" name="id" value={r.id} /><input type="hidden" name="ok" value="0" />
                <input name="note" maxLength={300} placeholder={t('Reason (optional)', 'السبب (اختياري)')} style={{ flex: 1 }} />
              </ActForm>
            </div>
          </div>
        ))}
      </div>
      {done.length > 0 && (
        <details style={{ marginTop: 10 }}><summary>{t('Earlier requests', 'طلبات سابقة')} ({done.length})</summary>
          <table className="acct"><thead><tr><th>{t('Prize', 'الجائزة')}</th><th>{t('Student', 'الطالب')}</th><th>{t('Points', 'الاستريكات')}</th><th>{t('Result', 'النتيجة')}</th></tr></thead>
            <tbody>{done.map((r) => <tr key={r.id}><td>{r.prize_title}</td><td>{r.student_name}{r.student_code ? ` · ${r.student_code}` : ''}</td><td dir="ltr">{r.cost}</td><td><span className={`tag ${r.status === 'approved' ? 'ok' : 'bad'}`}>{r.status === 'approved' ? t('Handed over', 'تم التسليم') : t('Declined', 'مرفوض')}</span>{r.note ? ` ${r.note}` : ''}</td></tr>)}</tbody></table>
        </details>
      )}

      <h3 style={{ marginTop: 22 }}>{t('My prizes', 'جوائزي')}</h3>
      <div style={{ display: 'grid', gap: 10 }}>{mine.map((p) => <PrizeRow key={p.id} p={p} />)}</div>
      <div className="panel" style={{ marginTop: 10 }}>
        <h4 style={{ marginTop: 0 }}>{t('Add a prize', 'إضافة جائزة')}</h4>
        <ActForm action={savePrize} submit={t('Add prize', 'إضافة الجائزة')}>
          <div className="row2">
            <label className="f">{t('Prize', 'الجائزة')}<input name="title" required maxLength={120} placeholder={t('e.g. A printed summary', 'مثال: ملخص مطبوع')} /></label>
            <label className="f">{t('Price in streaks', 'السعر بالاستريكات')}<input name="cost" type="number" min="1" required dir="ltr" placeholder="200" /></label>
          </div>
          <div className="row2">
            <label className="f">{t('Details (optional)', 'التفاصيل (اختياري)')}<input name="details" maxLength={500} /></label>
            <label className="f">{t('How many (empty = no limit)', 'الكمية (فارغ = بلا حد)')}<input name="stock" type="number" min="0" dir="ltr" /></label>
          </div>
        </ActForm>
      </div>
      {others.length > 0 && (
        <details style={{ marginTop: 14 }}><summary>{t('Other teachers\' prizes', 'جوائز المدرسين الآخرين')} ({others.length})</summary>
          <div style={{ display: 'grid', gap: 10, marginTop: 8 }}>{others.map((p) => <PrizeRow key={p.id} p={p} owner />)}</div>
        </details>
      )}

      {admin && (
        <>
          <h3 style={{ marginTop: 26 }}>{t('Settings (admin)', 'الإعدادات (المدير)')}</h3>
          <div className="panel">
            <ActForm action={saveFunSettings}>
              <div className="row2">
                <label className="f">{t('Streaks for watching a lesson (first play)', 'استريكات مشاهدة الدرس (أول تشغيل)')}<input name="watch_points" type="number" min="0" max="1000" defaultValue={settings?.watch_points ?? 5} dir="ltr" /></label>
                <label className="f">{t('Streaks for a homework hand-in', 'استريكات تسليم الواجب')}<input name="homework_points" type="number" min="0" max="1000" defaultValue={settings?.homework_points ?? 10} dir="ltr" /></label>
              </div>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="show_names" defaultChecked={!!settings?.show_names} />{t('Show first names in the weekly ranking (otherwise student codes)', 'إظهار الأسماء الأولى في ترتيب الأسبوع (وإلا يظهر كود الطالب)')}</label>
            </ActForm>
          </div>
          <div className="panel" style={{ marginTop: 10 }}>
            <h4 style={{ marginTop: 0 }}>{t('On or off per track', 'تشغيل أو إيقاف لكل مسار')}</h4>
            <div style={{ display: 'grid', gap: 6 }}>
              {sortTracks(tracks || []).map((u) => (
                <form key={u.id} action={setTrackFun} style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>{u.short || trackName(u, t)} <span className={`tag ${u.fun_off ? 'bad' : 'ok'}`}>{u.fun_off ? t('Off', 'متوقف') : t('On', 'مفعل')}</span></span>
                  <input type="hidden" name="id" value={u.id} /><input type="hidden" name="off" value={u.fun_off ? '0' : '1'} />
                  <button className="btn sm ghost">{u.fun_off ? t('Switch on', 'تشغيل') : t('Switch off', 'إيقاف')}</button>
                </form>
              ))}
            </div>
          </div>
          <div className="panel" style={{ marginTop: 10 }}>
            <h4 style={{ marginTop: 0 }}>{t('Questions by AI', 'الأسئلة بالذكاء الاصطناعي')} <span className={`tag ${ai ? 'ok' : ''}`}>{ai ? t('On', 'مفعلة') : t('Off (no key)', 'متوقفة (بدون مفتاح)')}</span></h4>
            <p className="small" style={{ margin: 0 }}>{ai
              ? t('Teachers see "Draft questions with AI" in each lesson\'s activities. Drafts stay hidden until the teacher checks them.', 'يرى المدرسون زر «اكتب أسئلة بالذكاء الاصطناعي» في أنشطة كل درس، وتبقى المسودات مخفية حتى يراجعها المدرس.')
              : t('Off, so the site makes no AI calls and costs nothing. To switch it on later: open aistudio.google.com, press Get API key, copy the key, then in Vercel > Settings > Environment Variables add GEMINI_API_KEY (Production, Sensitive) and redeploy.', 'متوقفة، لذلك لا يرسل الموقع أي طلبات للذكاء الاصطناعي ولا تكلفة. لتشغيلها لاحقًا: افتح aistudio.google.com واضغط Get API key وانسخ المفتاح، ثم في Vercel > Settings > Environment Variables أضف GEMINI_API_KEY (Production و Sensitive) ثم أعد النشر.')}</p>
          </div>
        </>
      )}
    </div></div>
  );
}
