'use client';
import { useEffect, useState } from 'react';
import { useT } from '@/components/LangCtx';
import { alertState, enablePush, pushOn, isIos, isStandalone, academyTone } from '@/lib/alertClient';

// A small card for students: "Get a notification when the team replies or the academy writes to you".
// Shown only while notifications are not on yet, so nobody is asked on their first page.
export default function PushSetup() {
  const t = useT();
  const [st, setSt] = useState(null);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setSt(alertState()); setIos(isIos() && !isStandalone()); }, []);
  const closed = pushOn();
  if (!st || st === 'granted' || (st === 'unsupported' && !(ios && closed))) return null;
  return (
    <div className="pushcard">
      <span className="pic" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z" /></svg>
      </span>
      <div className="ptxt">
        <b>{t('Know as soon as the team replies', 'اعرف أول ما الفريق يرد عليك')}</b>
        {ios && closed ? (
          <small>{t('On iPhone, add the site to your Home Screen first (Safari Share → Add to Home Screen), open it from there, then turn on notifications.', 'على الآيفون ضيف الموقع للشاشة الرئيسية الأول (زر المشاركة في Safari ← إضافة إلى الشاشة الرئيسية)، افتحه من هناك، وبعدين فعّل الإشعارات.')}</small>
        ) : st === 'denied' ? (
          <small>{t('Notifications are blocked in this browser. Allow them from the site settings (the lock next to the address).', 'الإشعارات مقفولة في المتصفح. اسمح بيها من إعدادات الموقع (القفل جنب العنوان).')}</small>
        ) : (
          <small>{closed ? t('Get a notification on this phone or computer for team replies and academy messages, even when the site is closed.', 'يوصلك إشعار على الموبايل أو الكمبيوتر ده لردود الفريق ورسائل الأكاديمية، حتى والموقع مقفول.')
            : t('Get a notification for team replies and academy messages while the site is open.', 'يوصلك إشعار لردود الفريق ورسائل الأكاديمية طول ما الموقع مفتوح.')}</small>
        )}
      </div>
      {st === 'default' && !(ios && closed) && (
        <button type="button" className="btn sm" disabled={busy} onClick={async () => { setBusy(true); const r = await enablePush(); setSt(r); setBusy(false); if (r === 'granted') academyTone(); }}>
          {t('Allow notifications', 'السماح بالإشعارات')}
        </button>
      )}
    </div>
  );
}
