import Link from 'next/link';
import { Logo } from './Marks';
import Icon from './Icon';
import { pick } from '@/lib/i18n';
import { supabaseServer } from '@/lib/supabase/server';

const digits = (n) => String(n).replace(/[^\d+]/g, '');
const wa = (n) => { let d = digits(n).replace(/^\+/, ''); if (d.startsWith('0')) d = '20' + d.slice(1); return `https://wa.me/${d}`; };

// Public footer: short about line, quick links, and the academy's support numbers.
export default async function Footer({ lang = 'en' }) {
  const t = pick(lang);
  const sb = await supabaseServer();
  const { data } = await sb.from('support_contacts').select('id, kind, label, number').in('kind', ['whatsapp', 'phone']).order('position').order('created_at').limit(4);
  const list = data || [];
  return (
    <footer className="band pubfoot">
      <div className="wrap fgrid">
        <div>
          <Logo href="/" className="onDark" />
          <p className="small" style={{ marginTop: 10, maxWidth: 320 }}>{t('Recorded lessons, notes, exams and direct support from the teaching team, for Thanaweya Amma and university students.', 'شروحات مسجلة، ومذكرات، واختبارات، ودعم مباشر من فريق التدريس لطلاب الثانوية العامة والجامعات.')}</p>
        </div>
        <div>
          <h4>{t('Quick links', 'روابط سريعة')}</h4>
          <ul className="flinks">
            <li><Link href="/">{t('Home', 'الرئيسية')}</Link></li>
            <li><Link href="/offer">{t('What we offer', 'ماذا نقدم')}</Link></li>
            <li><Link href="/signup">{t('Create account', 'إنشاء حساب')}</Link></li>
            <li><Link href="/login">{t('Sign in', 'تسجيل الدخول')}</Link></li>
          </ul>
        </div>
        <div>
          <h4>{t('Contact us', 'تواصل معنا')}</h4>
          <ul className="flinks">
            {list.filter((c) => c.kind === 'whatsapp' || c.kind === 'phone').map((c) => (
              <li key={c.id}>
                <a href={c.kind === 'whatsapp' ? wa(c.number) : `tel:${digits(c.number)}`} target={c.kind === 'whatsapp' ? '_blank' : undefined} rel="noopener noreferrer">
                  <Icon n={c.kind === 'whatsapp' ? 'whatsapp' : 'phone'} /> <span dir="ltr">{c.number}</span>
                </a>
              </li>
            ))}
            <li><Link href="/support">{t('All support numbers', 'كل أرقام الدعم')}</Link></li>
          </ul>
        </div>
      </div>
      <div className="wrap small fcopy">© {new Date().getFullYear()} BoUdy Academy. {t('All rights reserved.', 'جميع الحقوق محفوظة.')}</div>
    </footer>
  );
}
