import Link from 'next/link';
import { requireViewer } from '@/lib/auth';
import { scopeSubjects } from '@/lib/staff';
import { paymentsEnabled } from '@/lib/site';
import { fmtEGP, termPrice, initials } from '@/lib/util';
import PriceTag from '@/components/PriceTag';
import { getT } from '@/lib/lang';

const OK = { new: ['Course added.', 'تمت إضافة الكورس.'], edit: ['Changes saved.', 'تم حفظ التغييرات.'] };

export default async function StaffSubjects({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, user, profile } = await requireViewer();
  const looker = profile.role === 'manager';
  const sp = await searchParams;
  let q = sb.from('subjects').select('*, universities(name, kind), lessons(count)').order('created_at', { ascending: false });
  q = await scopeSubjects(q, sb, user, profile);
  const { data: subs } = await q;
  const paid = paymentsEnabled();
  const admin = profile.role === 'admin';
  const all = admin || looker;
  // admin: every university gets its own section (even empty ones); teachers: only the universities of their courses
  const { data: unis } = all ? await sb.from('universities').select('id, name, short, kind').order('name') : { data: null };
  const { data: links } = all ? await sb.from('staff_subjects').select('subject_id, profiles(full_name, role)') : { data: null };
  const teachersOf = (sid) => (links || []).filter((l) => l.subject_id === sid && l.profiles?.role === 'teacher').map((l) => l.profiles.full_name);
  const groups = new Map();
  for (const u of unis || []) groups.set(u.id, { u, list: [] });
  for (const s of subs || []) {
    if (!groups.has(s.university_id)) groups.set(s.university_id, { u: { id: s.university_id, name: s.universities?.name, kind: s.universities?.kind }, list: [] });
    groups.get(s.university_id).list.push(s);
  }
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
  const grouped = [...groups.values()].map((g) => ({ ...g, list: g.list.sort(byName) }));
  const uniGroups = grouped.filter((g) => g.u.kind !== 'school').sort((a, b) => byName(a.u, b.u));
  const schoolGroups = grouped.filter((g) => g.u.kind === 'school');
  const card = (s) => (
    <div className="sub" key={s.id}>
      <i className="wmk mk" aria-hidden="true" />
      <span className="ic" style={{ background: s.color }}>{initials(s)}</span>
      <h3 style={{ margin: 0 }}>{s.name}</h3>
      <span className="small mut">{all ? (teachersOf(s.id).length ? t('Teacher: ', 'المدرس: ') + teachersOf(s.id).join('، ') : t('No teacher yet', 'لا يوجد مدرس بعد')) : ''}{s.published ? '' : (all ? ' · ' : '') + t('Hidden from students', 'مخفي عن الطلاب')}</span>
      <span className="meta"><span>{s.lessons?.[0]?.count || 0} {t('lessons', 'درس')}</span>{paid ? <><span className="tag or">{fmtEGP(s.month_price, lang)} {t('/ month', '/ شهر')}</span><span className="tag">{t('Term', 'الترم')} {fmtEGP(termPrice(s), lang)}</span></> : <PriceTag s={s} lang={lang} />}</span>
      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        {!looker && <Link className="btn sm" href={`/staff/lesson/new?subject=${s.id}`}>{t('Add lesson', 'إضافة درس')}</Link>}
        <Link className="btn sm dark" href={`/staff/subjects/${s.id}`}>{looker ? t('View', 'عرض') : t('Content & students', 'المحتوى والطلاب')}</Link>
        <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/exams?subject=${s.id}`}>{t('Exams', 'الاختبارات')}</Link>
        {admin && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/subjects/${s.id}/edit`}>{paid ? t('Price & details', 'السعر والتفاصيل') : t('Details', 'التفاصيل')}</Link>}
      </span>
    </div>
  );
  const section = (g, title) => (
    <section className="cgroup" key={g.u.id}>
      <div className="chead"><h3>{title || g.u.name}</h3><span className="tag">{g.list.length} {g.list.length === 1 ? 'course' : 'courses'}</span></div>
      {g.list.length ? <div className="grid">{g.list.map(card)}</div> : <p className="mut small">No courses here yet.{admin && <> <Link href="/staff/subjects/new">{t('Add one', 'أضف واحدًا')}</Link></>}</p>}
    </section>
  );
  return (
    <div className="band"><div className="wrap">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>{all ? t('Courses', 'الكورسات') : t('My courses', 'كورساتي')}</h2>
        {admin && <Link className="btn" href="/staff/subjects/new">{t('New course', 'كورس جديد')}</Link>}
      </div>
      {OK[sp?.ok] && <p className="okmsg">{t(...OK[sp.ok])}</p>}
      {!subs?.length ? (
        <div className="empty" style={{ marginTop: 18 }}><div className="em">📚</div><h3>{t('No courses yet', 'لا توجد كورسات بعد')}</h3>{admin ? <Link className="btn big" href="/staff/subjects/new">{t('Add a course', 'إضافة كورس')}</Link> : <p className="mut">{t('Courses are assigned by the admin.', 'المدير هو من يسند الكورسات.')}</p>}</div>
      ) : (
        <>
          {uniGroups.length > 0 && <h2 className="ghead">{t('Universities', 'الجامعات')}</h2>}
          {uniGroups.map((g) => section(g))}
          {schoolGroups.length > 0 && <h2 className="ghead">{t('Thanaweya Amma', 'الثانوية العامة')}</h2>}
          {schoolGroups.map((g) => section(g, t('Thanaweya Amma subjects', 'مواد الثانوية العامة')))}
        </>
      )}
    </div></div>
  );
}
