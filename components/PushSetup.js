'use client';
import { useEffect, useState } from 'react';
import { useT } from '@/components/LangCtx';
import { focusNote } from '@/lib/pushHelp';
import { alertState, enablePush, savePush, testPush, pushOn, pushSupported, isIos, isStandalone, academyTone } from '@/lib/alertClient';

// Phone notifications card (students and team). It always says where this device stands:
// on (with "Send a test notification"), off (with "Turn on notifications"), blocked (how to allow them),
// or why this browser cannot get them (iPhone: from the Home Screen app only).
// Every visit also saves this device again, so a phone that lost its subscription comes back by itself.
// compact: when notifications are on, show one short line only.
export default function PushSetup({ compact = false }) {
  const t = useT();
  const [st, setSt] = useState(null); // granted | default | denied | unsupported
  const [where, setWhere] = useState({ ios: false, app: false, android: false });
  const [saved, setSaved] = useState(null); // saved | error | ...
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState(null);

  useEffect(() => {
    const s = pushSupported() ? alertState() : 'unsupported';
    setSt(s);
    setWhere({ ios: isIos(), app: isStandalone(), android: /Android/i.test(navigator.userAgent) });
    if (s === 'granted' && pushOn()) savePush().then(setSaved);
  }, []);

  if (!st || !pushOn()) return null;
  const on = st === 'granted' && saved !== 'error' && saved !== 'unsupported';
  if (on && compact) {
    return <p className="pushline small"><span className="dot ok" aria-hidden="true" />{t('Notifications are on for this device.', 'الإشعارات مفعّلة على هذا الجهاز.')}</p>;
  }

  const turnOn = async () => {
    setBusy(true);
    const r = await enablePush();
    setSt(r);
    if (r === 'granted') { setSaved(await savePush()); academyTone(); }
    setBusy(false);
  };
  const runTest = async () => {
    setBusy(true); setTest(null);
    setTest(await testPush());
    setBusy(false);
  };

  const iosNeedsApp = where.ios && !where.app;
  let title, text;
  if (on) {
    title = t('Notifications are on for this device', 'الإشعارات مفعّلة على هذا الجهاز');
    text = t('You will get a notification for new messages even when the site is closed. Send a test to make sure.', 'هيوصلك إشعار بالرسائل الجديدة حتى والموقع مقفول. ابعت تجربة للتأكد.');
  } else if (iosNeedsApp) {
    title = t('Turn on notifications on iPhone', 'فعّل الإشعارات على الآيفون');
    text = t('iPhone sends notifications only to the Home Screen app: in Safari tap Share, then “Add to Home Screen”, open BoUdy Academy from the Home Screen, and tap “Turn on notifications” there.',
      'الآيفون بيبعت الإشعارات لتطبيق الشاشة الرئيسية بس: من Safari اضغط مشاركة ثم "إضافة إلى الشاشة الرئيسية"، افتح BoUdy Academy من الشاشة الرئيسية، واضغط "تفعيل الإشعارات" من هناك.');
  } else if (st === 'unsupported') {
    title = t('This browser cannot get notifications', 'المتصفح ده مش بيستقبل إشعارات');
    text = where.ios
      ? t('Update the iPhone to iOS 16.4 or later, then open the site from the Home Screen app.', 'حدّث الآيفون لإصدار iOS 16.4 أو أحدث، وافتح الموقع من تطبيق الشاشة الرئيسية.')
      : t('Open the site in Chrome to get notifications.', 'افتح الموقع من Chrome علشان توصلك الإشعارات.');
  } else if (st === 'denied') {
    title = t('Notifications are blocked on this device', 'الإشعارات مقفولة على الجهاز ده');
    text = where.ios
      ? t('Open iPhone Settings → Notifications → BoUdy Academy → Allow Notifications, then come back here.', 'افتح إعدادات الآيفون ← الإشعارات ← BoUdy Academy ← السماح بالإشعارات، وبعدين ارجع هنا.')
      : where.android
        ? t('Press and hold the BoUdy Academy icon → App info → Notifications → turn on. In Chrome: the lock next to the address → Permissions → Notifications → Allow.', 'اضغط مطولًا على أيقونة BoUdy Academy ← معلومات التطبيق ← الإشعارات ← تشغيل. ومن Chrome: القفل جنب العنوان ← الأذونات ← الإشعارات ← سماح.')
        : t('Click the lock next to the address → Notifications → Allow, then reload the page.', 'اضغط على القفل جنب العنوان ← الإشعارات ← سماح، وبعدين حدّث الصفحة.');
  } else if (st === 'granted') {
    title = t('Notifications could not be saved', 'لم يتم حفظ الإشعارات');
    text = t('Check the internet connection and tap “Turn on notifications” again.', 'اتأكد من الإنترنت واضغط "تفعيل الإشعارات" تاني.');
  } else {
    title = t('Turn on notifications', 'فعّل الإشعارات');
    text = t('Get a notification on this device for new messages and replies, even when the site is closed.', 'يوصلك إشعار على الجهاز ده بالرسائل والردود الجديدة، حتى والموقع مقفول.');
  }

  let testMsg = null;
  if (test) {
    if (test.ok) testMsg = <span className="okmsg">{t('Sent. The notification should appear within a few seconds.', 'تم الإرسال. الإشعار هيظهر خلال ثواني.')}</span>;
    else if (test.why === 'wait') testMsg = <span className="mut">{t('Please wait a few seconds before the next test.', 'استنى ثواني قبل التجربة الجاية.')}</span>;
    else if (test.why === 'off') testMsg = <span className="err">{t('Notifications are not set up on the server yet.', 'الإشعارات لسه مش متفعّلة على السيرفر.')}</span>;
    else if (test.devices === 0) testMsg = <span className="err">{t('This device is not saved yet. Tap “Turn on notifications”.', 'الجهاز ده لسه مش متسجّل. اضغط "تفعيل الإشعارات".')}</span>;
    else testMsg = <span className="err">{t(`The notification service refused it (code ${(test.failed || []).join(', ') || '?'}). Please send this code to the academy.`, `خدمة الإشعارات رفضته (كود ${(test.failed || []).join('، ') || '?'}). ابعت الكود ده للأكاديمية.`)}</span>;
  }

  return (
    <div className={`pushcard${on ? ' on' : ''}`}>
      <span className="pic" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z" /></svg>
      </span>
      <div className="ptxt">
        <b>{title}</b>
        <small>{text}</small>
        {testMsg && <small>{testMsg}</small>}
        {on && <small>{focusNote(t)}</small>}
      </div>
      <div className="pacts">
        {!on && !iosNeedsApp && st !== 'unsupported' && st !== 'denied' && (
          <button type="button" className="btn sm" disabled={busy} onClick={turnOn}>{t('Turn on notifications', 'تفعيل الإشعارات')}</button>
        )}
        {on && <button type="button" className="btn sm ghost" disabled={busy} onClick={runTest}>{t('Send a test notification', 'إرسال إشعار تجريبي')}</button>}
      </div>
    </div>
  );
}
