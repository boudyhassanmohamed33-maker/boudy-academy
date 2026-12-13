import Link from 'next/link';
import { getT } from '@/lib/lang';
import { supabaseAdmin } from '@/lib/supabase/admin';
import Icon from '@/components/Icon';
import { sortTracks, trackName } from '@/lib/tracks';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'What we offer' };


// Public page: what the academy offers. Visitors see ONLY the names of the universities and tracks
// that have courses open now. No course names, prices or lesson counts appear for visitors
// (those are shown to signed-in students only).
export default async function Offer() {
  const { t } = await getT();
  const ad = supabaseAdmin();
  const [{ data: unis }, { data: subs }] = await Promise.all([
    ad.from('universities').select('id, name, short, kind, position').order('position').order('name'),
    // only which tracks have published courses; nothing else about a course is read here
    ad.from('subjects').select('university_id').eq('published', true),
  ]);
  const open = new Set((subs || []).map((s) => s.university_id));
  // MUST, Thanaweya Amma, 3rd prep, then the other universities
  const tracks = sortTracks(unis).filter((u) => open.has(u.id));
  // two clear groups: universities first, then school (Thanaweya Amma, 3rd Preparatory)
  const groups = [
    { key: 'uni', icon: 'cap', title: t('Universities', 'مرحلة الجامعات'), list: tracks.filter((u) => u.kind === 'uni') },
    { key: 'school', icon: 'school', title: t('School', 'مرحلة المدرسة'), sub: t('Thanaweya Amma and 3rd Preparatory', 'الثانوية العامة والثالث الإعدادي'), list: tracks.filter((u) => u.kind !== 'uni') },
  ].filter((g) => g.list.length);
  const goFor = (u) => (u.kind === 'school' ? 'school' : u.kind === 'prep' ? 'prep' : 'uni');
  const iconFor = (u) => (u.kind === 'school' ? 'school' : u.kind === 'prep' ? 'book' : 'cap');
  const feats = [
    ['video', t('Recorded lessons', 'شروحات مسجلة'), t('Watch any lesson, any time.', 'شاهد أي درس في أي وقت.')],
    ['file', t('PDF notes', 'مذكرات PDF'), t('Notes and model solutions, marked with your student code.', 'مذكرات وحلول نموذجية تحمل كود الطالب الخاص بك.')],
    ['exam', t('Online exams', 'اختبارات إلكترونية'), t('Multiple choice marked at once, written answers marked by the team.', 'أسئلة اختيار من متعدد تُصحح فورًا، وأسئلة مقالية يصححها الفريق.')],
    ['headset', t('Academic support', 'دعم أكاديمي'), t('Chat with the teaching team about any lesson.', 'تواصل مع فريق التدريس بخصوص أي درس.')],
    ['chart', t('Your progress', 'متابعة تقدمك'), t('Your dashboard shows what you watched and your results.', 'لوحتك تعرض ما شاهدته ونتائجك.')],
    ['phone', t('Support numbers', 'أرقام الدعم'), t('Call or WhatsApp the academy when you need help.', 'اتصل بالأكاديمية أو راسلها على واتساب عند الحاجة.')],
  ];
  return (
    <>
      <section className="band offerhero">
        <div className="wrap grid2">
          <div>
            <span className="eyebrow">{t('What we offer', 'ماذا نقدم')}</span>
            <h1>{t('Your courses,', 'موادك كاملة')} <em>{t('ready for you.', 'جاهزة لك.')}</em></h1>
            <p className="lead">{t('Recorded explanations, notes, exams and follow-up from the teaching team, for university, Thanaweya Amma and 3rd preparatory students.', 'شرح مسجل، ومذكرات، واختبارات، ومتابعة من فريق التدريس لطلاب الجامعات والثانوية العامة والثالث الإعدادي.')}</p>
            <div className="acts">
              <Link className="btn big" href="/signup">{t('Create an account', 'أنشئ حسابك')}</Link>
              <Link className="btn big ghost" href="/support">{t('Contact us', 'تواصل معنا')}</Link>
            </div>
          </div>
          <div className="fcards">
            {feats.slice(0, 4).map(([ic, h, p]) => <div key={h} className="fcard"><span className="fic"><Icon n={ic} /></span><b>{h}</b><span>{p}</span></div>)}
          </div>
        </div>
      </section>

      <section className="band" style={{ background: 'var(--soft)' }}>
        <div className="wrap">
          <h2 className="ctr"><Icon n="cap" /> {t('Universities and tracks open now', 'الجامعات والمراحل المتاحة الآن')}</h2>
          {!tracks.length && <div className="panel"><p className="mut" style={{ margin: 0 }}>{t('Courses will appear here soon.', 'ستظهر الكورسات هنا قريبًا.')}</p></div>}
          {groups.map((g) => (
            <div key={g.key} className={`unigroup ${g.key}`}>
              <div className="unisep">
                <span className="unisepic"><Icon n={g.icon} /></span>
                <h3>{g.title}</h3>
                {g.sub && <span className="mut small">{g.sub}</span>}
              </div>
              <div className="unicards">
                {g.list.map((u) => (
                  <Link key={u.id} className={`unicard${u.kind === 'uni' ? '' : ' alt'}`} href={`/signup?track=${goFor(u)}`}>
                    <span className="uic"><Icon n={iconFor(u)} /></span>
                    <span className="uname">
                      {u.kind === 'uni' && u.short ? <b className="ushort" dir="ltr">{u.short}</b> : null}
                      <b className="ufull" dir={u.kind === 'uni' ? 'auto' : undefined}>{u.kind === 'uni' ? u.name : trackName(u, t)}</b>
                    </span>
                    <span className="ugo">{t('Sign up', 'سجّل الآن')} <Icon n="arrow" className="i flipx" /></span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="pcards">
            <div className="pcard">
              <h3><Icon n="school" /> {t('Thanaweya Amma', 'الثانوية العامة')}</h3>
              <ul><li>{t('Lessons for your grade', 'شروحات لصفك الدراسي')}</li><li>{t('PDF notes and solutions', 'مذكرات وحلول PDF')}</li><li>{t('Exams with results', 'اختبارات بالنتائج')}</li><li>{t('Your parent or guardian stays in touch with the academy', 'ولي الأمر على تواصل مع الأكاديمية')}</li></ul>
            </div>
            <div className="pcard">
              <h3><Icon n="book" /> {t('3rd Preparatory', 'الثالث الإعدادي')}</h3>
              <ul><li>{t('Every subject of the year', 'كل مواد السنة')}</li><li>{t('PDF notes and solutions', 'مذكرات وحلول PDF')}</li><li>{t('Exams with results', 'اختبارات بالنتائج')}</li><li>{t('Your parent or guardian stays in touch with the academy', 'ولي الأمر على تواصل مع الأكاديمية')}</li></ul>
            </div>
            <div className="pcard">
              <h3><Icon n="cap" /> {t('University', 'الجامعة')}</h3>
              <ul><li>{t('Courses arranged by your university', 'مواد مرتبة حسب جامعتك')}</li><li>{t('Recorded lectures and revisions', 'محاضرات ومراجعات مسجلة')}</li><li>{t('Questions to the teaching team', 'أسئلة لفريق التدريس')}</li><li>{t('Exams before your finals', 'اختبارات قبل الامتحانات النهائية')}</li></ul>
            </div>
            <div className="pcard">
              <h3><Icon n="shield" /> BoUdy Academy</h3>
              <ul>{feats.slice(4).map(([, h, p]) => <li key={h}><b>{h}:</b> {p}</li>)}<li>{t('Your own account on your own devices', 'حساب خاص بك على أجهزتك')}</li></ul>
            </div>
          </div>
          <div className="ctr" style={{ marginTop: 24 }}><Link className="btn big" href="/signup">{t('Start now', 'ابدأ الآن')} <Icon n="arrow" className="i flipx" /></Link></div>
        </div>
      </section>
    </>
  );
}
