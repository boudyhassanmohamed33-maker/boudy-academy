import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { createTestAccount, deleteTestAccount, switchToTest, resetTestWelcome, setTestScope } from '@/app/actions/testmode';
import Icon from '@/components/Icon';
import { getT } from '@/lib/lang';
import TestScope from './TestScope';
import { trackName, sortTracks } from '@/lib/tracks';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Test mode' };

const KINDS = [
  { k: 'student', role: 'student', icon: 'user', title: ['Test student', 'طالب تجريبي'], text: ['See exactly what a student of the chosen track sees. Give it access to a course, then switch and check what opens.', 'شاهد بالضبط ما يراه طالب في المسار الذي تختاره. افتح له كورسًا ثم ادخل وتأكد مما يُفتح.'] },
  { k: 'teacher', role: 'teacher', icon: 'book', title: ['Test teacher', 'مدرس تجريبي'], text: ['A Thanaweya Amma or university teacher with the courses you pick: their lessons, exams and chats.', 'مدرس ثانوية عامة أو جامعة بالكورسات التي تختارها: دروسه واختباراته ومحادثاته.'] },
  { k: 'assistant', role: 'assistant', icon: 'chat', title: ['Test scientific team member', 'عضو تجريبي في التيم العلمي'], text: ['Answers chats, grades and uploads, on the courses you pick. Every switch starts on; change them on the Team page.', 'يرد على المحادثات ويصحح ويرفع الملفات في الكورسات التي تختارها. كل الصلاحيات مفعّلة، ويمكنك تغييرها من صفحة الفريق.'] },
  { k: 'manager', role: 'manager', icon: 'team', title: ['Test admin team', 'فريق إدارة تجريبي'], text: ['Sees the management parts you switch on for the admin team (Team page); every change becomes a request for your approval.', 'يرى أقسام الإدارة التي تفتحها للتيم الإداري من صفحة الفريق، وكل تغيير يصبح طلبًا ينتظر موافقتك.'] },
];
const SCOPED = ['student', 'teacher', 'assistant'];

// Admin only: real test accounts, one per role, that never count in stats, pay, alerts or lists.
export default async function TestMode({ searchParams }) {
  const { t } = await getT();
  const { user } = await requireAdmin();
  const sp = await searchParams;
  const ad = supabaseAdmin();
  const [{ data }, { data: unis }, { data: subs }] = await Promise.all([
    ad.from('profiles').select('id, role, full_name, student_code, code_seen, university_id, created_at, test_owner').eq('is_test', true).is('removed_at', null).order('created_at'),
    ad.from('universities').select('id, name, short, kind, position').order('name'),
    ad.from('subjects').select('id, name, university_id').order('name'),
  ]);
  // the admin's own test account of each kind first, else any test account of that kind (same rule as the actions)
  const byRole = {};
  for (const p of data || []) if (!byRole[p.role] || (p.test_owner === user.id && byRole[p.role].test_owner !== user.id)) byRole[p.role] = p;
  const ids = (data || []).filter((p) => ['teacher', 'assistant'].includes(p.role)).map((p) => p.id);
  const { data: ss } = ids.length ? await ad.from('staff_subjects').select('staff_id, subject_id').in('staff_id', ids) : { data: [] };
  const subsOf = (id) => (ss || []).filter((x) => x.staff_id === id).map((x) => x.subject_id);
  const uniName = (id) => { const u = (unis || []).find((x) => x.id === id); return u ? (trackName(u, t)) : null; };
  const subName = Object.fromEntries((subs || []).map((s) => [s.id, s.name]));
  const uniList = sortTracks(unis);
  return (
    <div className="wrap" style={{ padding: '24px 0 60px' }}>
      <h1 style={{ marginBottom: 6 }}>{t('Test mode', 'وضع التجربة')}</h1>
      <p className="mut" style={{ maxWidth: 720 }}>{t('Switch into a test account to see the site as that person. A bar at the top of every page shows that you are in test mode, with a Back to admin button. Test accounts never appear in stats, pay, alerts or the student and team counts, and their passwords are random and never shown.', 'ادخل إلى حساب تجريبي لترى الموقع كما يراه هذا الشخص. يظهر شريط أعلى كل صفحة يوضح أنك في وضع التجربة، مع زر «العودة إلى حساب المدير». الحسابات التجريبية لا تظهر أبدًا في الإحصائيات أو المستحقات أو التنبيهات أو أعداد الطلاب والفريق، وكلمات مرورها عشوائية ولا تُعرض.')}</p>
      {sp?.e && <p className="err" role="alert">{t('The switch did not work. Please press it once more.', 'لم ينجح التبديل، برجاء الضغط مرة أخرى.')}</p>}
      <div className="testgrid">
        {KINDS.map((x) => {
          const p = byRole[x.role];
          const scoped = SCOPED.includes(x.k);
          const mySubs = p ? subsOf(p.id) : [];
          return (
            <section key={x.k} className="panel testcard">
              <div className="tchead"><span className="fic"><Icon n={x.icon} /></span><h3>{t(...x.title)}</h3>{p && <span className="tag test">TEST</span>}</div>
              <p className="small mut">{t(...x.text)}</p>
              {p ? (
                <>
                  {scoped && (
                    <p className="small">
                      {t('Track:', 'المسار:')} <b>{uniName(p.university_id) || (x.k === 'assistant' ? t('All tracks', 'كل المسارات') : t('Not set', 'غير محدد'))}</b>
                      {x.k !== 'student' && <><br />{t('Courses:', 'الكورسات:')} {mySubs.length ? mySubs.map((id) => subName[id]).filter(Boolean).join('، ') : t('none', 'لا يوجد')}</>}
                    </p>
                  )}
                  {x.k === 'student' && <p className="small">{t('Student code:', 'كود الطالب:')} <b dir="ltr">{p.student_code}</b>{p.code_seen ? '' : t(' · welcome not shown yet', ' · لم تظهر رسالة الترحيب بعد')}</p>}
                  <div className="acts">
                    <form action={switchToTest}><input type="hidden" name="kind" value={x.k} /><button className="btn sm" type="submit">{t('Switch to this account', 'الدخول بهذا الحساب')}</button></form>
                    {x.k === 'student' && <Link className="btn sm ghost" href={`/staff/students?s=${p.id}`}>{t('Manage its access', 'إدارة الوصول')}</Link>}
                    {x.k === 'student' && p.code_seen && <form action={resetTestWelcome}><button className="btn sm ghost" type="submit">{t('Show the welcome again', 'إظهار الترحيب مرة أخرى')}</button></form>}
                    <form action={deleteTestAccount}><input type="hidden" name="kind" value={x.k} /><button className="btn sm del" type="submit">{t('Delete', 'حذف')}</button></form>
                  </div>
                  {scoped && (
                    <details className="tchange">
                      <summary className="small">{t('Change track and courses', 'تغيير المسار والكورسات')}</summary>
                      <TestScope kind={x.k} unis={uniList} subjects={subs || []} uniId={p.university_id || ''} chosen={mySubs} action={setTestScope} submit={t('Save', 'حفظ')} />
                    </details>
                  )}
                </>
              ) : scoped ? (
                <TestScope kind={x.k} unis={uniList} subjects={subs || []} action={createTestAccount} submit={t('Create the test account', 'إنشاء الحساب التجريبي')} />
              ) : (
                <form action={createTestAccount}><input type="hidden" name="kind" value={x.k} /><button className="btn sm" type="submit">{t('Create the test account', 'إنشاء الحساب التجريبي')}</button></form>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
