'use client';
import { useEffect, useState } from 'react';
import { useT } from '@/components/LangCtx';
import { beep, notify, alertState, enablePush, savePush, pushOn, isIos, isStandalone } from '@/lib/alertClient';

// On the assistant's home: turn on alerts for new student messages, and try them once.
export default function AlertsPanel() {
  const t = useT();
  const [st, setSt] = useState('default');
  const [push, setPush] = useState(false);
  const [iosHint, setIosHint] = useState(false);
  useEffect(() => { const a = alertState(); setSt(a); setPush(pushOn()); setIosHint(pushOn() && isIos() && !isStandalone()); if (a === 'granted') savePush(); }, []);
  const test = () => { beep(1); notify(t('New student question', 'سؤال جديد من طالب'), t('This is how an alert looks.', 'هكذا يظهر التنبيه.')); };
  return (
    <div className="panel alertsbox">
      <h3 style={{ marginTop: 0 }}>{t('Alerts for new messages', 'تنبيهات الرسائل الجديدة')}</h3>
      <p className="small mut" style={{ marginTop: 0 }}>
        {push
          ? t('When a student writes, you get a notification on this phone or computer, even when the site is closed. With the site open you also hear a sound.',
            'لما طالب يكتب، يوصلك إشعار على الموبايل أو الكمبيوتر ده حتى لو الموقع مقفول، ولو الموقع مفتوح هتسمع صوت كمان.')
          : t('When a student writes, you hear a sound and get a notification on this phone or computer, as long as the site is open in a tab (it can be in the background).',
            'لما طالب يكتب، هتسمع صوت ويوصلك إشعار على الموبايل أو الكمبيوتر ده، طول ما الموقع مفتوح في أي تاب (حتى لو في الخلفية).')}
      </p>
      {st === 'granted' && <p className="okmsg" style={{ margin: '0 0 10px' }}>{t('Alerts are on.', 'التنبيهات مفعّلة.')}</p>}
      {st === 'denied' && <p className="err" style={{ margin: '0 0 10px' }}>{t('Alerts are blocked in this browser. Open the site settings in the browser (the lock next to the address) and allow Notifications.', 'التنبيهات مقفولة في المتصفح. افتح إعدادات الموقع من القفل جنب العنوان واسمح بالإشعارات.')}</p>}
      {st === 'unsupported' && <p className="small mut" style={{ margin: '0 0 10px' }}>{t('This browser cannot show notifications; you will still hear the sound. On iPhone, add the site to the Home Screen first.', 'المتصفح ده مش بيعرض إشعارات، بس هتسمع الصوت. على الآيفون ضيف الموقع للشاشة الرئيسية الأول.')}</p>}
      {iosHint && <p className="small mut" style={{ margin: '0 0 10px' }}>{t('iPhone: add the site to your Home Screen first (Safari Share → Add to Home Screen), open it from there, then turn on alerts.', 'آيفون: ضيف الموقع للشاشة الرئيسية الأول (زر المشاركة في Safari ← إضافة إلى الشاشة الرئيسية)، افتحه من هناك، وبعدين فعّل التنبيهات.')}</p>}
      <div className="acts" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {st === 'default' && <button type="button" className="btn" onClick={async () => setSt(await enablePush())}>{t('Turn on alerts', 'تفعيل التنبيهات')}</button>}
        <button type="button" className="btn ghost" onClick={test}>{t('Try the sound', 'جرّب الصوت')}</button>
      </div>
    </div>
  );
}
