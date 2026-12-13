import Link from 'next/link';
import { getT } from '@/lib/lang';
import { supabaseAdmin } from '@/lib/supabase/admin';
import Icon from '@/components/Icon';
import PriceTag from '@/components/PriceTag';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'What we offer' };

// a fitting line icon from the course name
const iconFor = (n) => {
  const s = String(n || '').toLowerCase();
  if (/phys|فيزي/.test(s)) return 'atom';
  if (/chem|كيمي/.test(s)) return 'flask';
  if (/math|calc|algebra|رياض|جبر|تفاضل/.test(s)) return 'calc';
  if (/english|arab|french|german|ital|span|lang|لغة|إنجليز|عربي|فرنس|ألمان/.test(s)) return 'globe';
  if (/bio|أحياء|احياء/.test(s)) return 'flask';
  if (/circuit|electr|control|signal|program|computer|دوائر|حاسب|برمج/.test(s)) return 'grid';
  return 'book';
};

// Public page: what the academy really offers today, and the courses that are open now.
export default async function Offer() {
  const { lang, t } = await getT();
  const ad = supabaseAdmin();
  const [{ data: unis }, { data: subs }] = await Promise.all([
    ad.from('universities').select('id, name, short, kind').order('name'),
    ad.from('subjects').select('id, university_id, name, name_en, color, month_price, discount_on, discount_price, lessons(count)').eq('published', true).order('name'),
  ]);
  const groups = (unis || [])
    .map((u) => ({ u, list: (subs || []).filter((s) => s.university_id === u.id) }))
    .filter((g) => g.list.length)
    .sort((a, b) => (a.u.kind === 'school' ? -1 : b.u.kind === 'school' ? 1 : 0));
  const feats = [
    ['video', t('Recorded lessons', 'شروحات مسجلة'), t('Watch any lesson, any time.', 'شاهد أي درس في أي وقت.')],
    ['file', t('PDF notes', 'مذكرات PDF'), t('Notes and model solutions, marked with your student code.', 'مذكرات وحلول نموذجية تحمل كود الطالب الخاص بك.')],
    ['exam', t('Online exams', 'اختبارات إلكترونية'), t('Multiple choice marked at once, written answers marked by the team.', 'أسئلة اختيار من متعدد تُصحح فورًا، وأسئلة مقالية يصححها الفريق.')],
    ['headset', t('Academic support', 'دعم أكاديمي'), t('Chat with the teaching team about any lesson.', 'تواصل مع فريق التدريس بخصوص أي درس.')],
    ['chart', t('Your progress', 'متابعة تقدمك'), t('Your dashboard shows what you watched and your results.', 'لوحتك تعرض ما شاهدته ونتائجك.')],
    ['phone', t('Support numbers', 'أرقام الدعم'), t('Call or WhatsApp the academy when you need help.', 'اتصل بالأكاديمية أو راسلها على واتساب عند الحاجة.')],
  ];
  const lessons = (s) => s.lessons?.[0]?.count || 0;
  return (
    <>
      <section className="band offerhero">
        <div className="wrap grid2">
          <div>
            <span className="eyebrow">{t('What we offer', 'ماذا نقدم')}</span>
            <h1>{t('Your courses,', 'موادك كاملة')} <em>{t('ready for you.', 'جاهزة لك.')}</em></h1>
            <p className="lead">{t('Recorded explanations, notes, exams and follow-up from the teaching team, for Thanaweya Amma and university students.', 'شرح مسجل، ومذكرات، واختبارات، ومتابعة من فريق التدريس لطلاب الثانوية العامة والجامعات.')}</p>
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
          <h2 className="ctr"><Icon n="book" /> {t('Courses open now', 'الكورسات المتاحة الآن')}</h2>
          {!groups.length && <div className="panel"><p className="mut" style={{ margin: 0 }}>{t('Courses will appear here soon.', 'ستظهر الكورسات هنا قريبًا.')}</p></div>}
          {groups.map(({ u, list }) => (
            <div key={u.id} className="ogroup">
              <h3>{u.kind === 'school' ? t('Thanaweya Amma', 'الثانوية العامة') : `${u.name}${u.short ? ` (${u.short})` : ''}`}{u.kind === 'school' && lang !== 'ar' && <small lang="ar" className="arinline"> ثانوية عامة</small>}</h3>
              <div className="ocards">
                {list.map((s) => (
                  <div key={s.id} className="ocard">
                    <span className="oic" style={{ color: s.color || 'var(--or)' }}><Icon n={iconFor(`${s.name} ${s.name_en || ''}`)} /></span>
                    <b>{s.name}</b>
                    {s.name_en && s.name_en !== s.name && <span className="small mut">{s.name_en}</span>}
                    <span className="small mut">{lessons(s)} {t(lessons(s) === 1 ? 'lesson' : 'lessons', 'درس')}</span>
                    <PriceTag s={s} lang={lang} suffix={t(' / month', ' / شهر')} />
                  </div>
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
