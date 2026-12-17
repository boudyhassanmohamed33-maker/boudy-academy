'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { pick } from '@/lib/i18n';

// A note at the top of the page for a student whose profile is not complete (no mobile number, no photo, no
// guardian number for school students, or no university ID for MUST students). It shows every time the site is
// opened; "Later" hides it until the next visit only. It blocks nothing by itself: it tells the student that the
// academy may stop an account whose details stay incomplete (the admin decides, with «حظر»).
const KEY = 'baProfileLater';
const NAMES = {
  phone: ['your mobile number', 'رقم هاتفك'],
  photo: ['your photo', 'صورتك الشخصية'],
  guardian: ['your parent or guardian mobile', 'رقم هاتف ولي الأمر'],
  mustid: ['your university ID', 'الرقم الجامعي'],
};

export default function ProfileNudge({ missing = [], lang = 'en' }) {
  const t = pick(lang);
  const path = usePathname();
  const [hide, setHide] = useState(true);
  useEffect(() => {
    let later = false;
    try { later = sessionStorage.getItem(KEY) === '1'; } catch {}
    const id = setTimeout(() => setHide(later), 0);
    return () => clearTimeout(id);
  }, []);
  if (hide || !missing.length || path?.startsWith('/account')) return null;
  const list = missing.filter((k) => NAMES[k]).map((k) => t(...NAMES[k]));
  const later = () => { try { sessionStorage.setItem(KEY, '1'); } catch {} setHide(true); };
  return (
    <div className="pnudge" role="note">
      <span className="pnicon" aria-hidden="true">👤</span>
      <div className="pntext">
        <b>{t('Your details must be complete', 'يجب استكمال بياناتك')}</b>
        <small>{t(`Please add ${list.join(', ')}. The academy may stop accounts whose details stay incomplete.`, `برجاء إضافة ${list.join('، ')}. قد توقف الأكاديمية الحسابات التي تظل بياناتها غير مكتملة.`)}</small>
      </div>
      <span className="pnacts">
        <Link className="btn sm" href="/account">{t('Complete now', 'أكمل الآن')}</Link>
        <button type="button" className="btn sm ghost" onClick={later}>{t('Later', 'لاحقًا')}</button>
      </span>
    </div>
  );
}
