'use client';
import { useEffect, useState } from 'react';
import { useT } from '@/components/LangCtx';
import { alertState, enablePush, savePush, pushOn, pushSupported, isIos, isStandalone, academyTone } from '@/lib/alertClient';
import { deniedText, focusNote } from '@/lib/pushHelp';

// A card at the bottom of the screen for every signed-in person (students and the whole team) whose device
// does not get notifications yet. One tap turns them on. It comes back on later visits until they are on;
// "Later" hides it for a few hours only. It never blocks the page.
// On phones the "Add to your phone" card comes first: on iPhone this card shows only inside the
// Home Screen app (Safari cannot get notifications); on Android once the app is added or that card is closed.
// It costs nothing on the server: one save of this device per visit, only when notifications are already allowed.
const LATER = 'baPushLater';
const SAVED = 'baPushSaved';
const HOURS = 3;
const get = (s, k) => { try { return s.getItem(k); } catch { return null; } };
const set = (s, k, v) => { try { s.setItem(k, v); } catch {} };

function installFirst() {
  const ua = navigator.userAgent;
  const phone = isIos() || /Android/i.test(ua);
  if (!phone || isStandalone()) return false;
  if (isIos()) return true; // Safari on iPhone: notifications work only in the Home Screen app
  // Android browser tab: the add-to-phone card first, unless it was added or closed
  return get(localStorage, 'boudyInstalled') !== '1' && get(sessionStorage, 'boudyInstallSkip') !== '1';
}

export default function PushPrompt() {
  const t = useT();
  const [st, setSt] = useState(null); // default | denied | failed | done
  const [where, setWhere] = useState({ ios: false, android: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pushOn() || !pushSupported()) return;
    let live = true;
    const snoozed = () => Number(get(localStorage, LATER) || 0) > Date.now();
    const check = () => {
      const p = alertState();
      if (p === 'granted') {
        // already allowed: keep this device saved (once per visit) and stay hidden unless saving fails
        if (get(sessionStorage, SAVED) === '1') return;
        savePush().then((r) => {
          if (!live) return;
          if (r === 'saved') set(sessionStorage, SAVED, '1');
          else if (r === 'error' && !snoozed()) setSt('failed');
        });
        return;
      }
      if (p !== 'default' && p !== 'denied') return;
      if (snoozed() || installFirst()) return;
      setWhere({ ios: isIos(), android: /Android/i.test(navigator.userAgent) });
      setSt(p);
    };
    const t0 = setTimeout(check, 1200); // after the page settles, so it never slows the first paint
    const onClosed = () => setTimeout(check, 400); // the add-to-phone card was closed or the app was added
    window.addEventListener('ba-install-closed', onClosed);
    return () => { live = false; clearTimeout(t0); window.removeEventListener('ba-install-closed', onClosed); };
  }, []);

  if (!st) return null;
  const later = () => { set(localStorage, LATER, String(Date.now() + HOURS * 3600000)); setSt(null); };
  const turnOn = async () => {
    setBusy(true);
    const p = await enablePush();
    if (p === 'granted') {
      const r = await savePush();
      if (r === 'saved') { set(sessionStorage, SAVED, '1'); academyTone(); setSt('done'); setTimeout(() => setSt((s) => (s === 'done' ? null : s)), 7000); }
      else setSt('failed');
    } else setSt(p === 'denied' ? 'denied' : 'default');
    setBusy(false);
  };

  let title, text;
  if (st === 'done') {
    title = t('Notifications are on', 'تم تفعيل الإشعارات');
    text = t('You will now get new messages and replies on this device, even when the site is closed.', 'ستصلك الرسائل والردود الجديدة على هذا الجهاز حتى والموقع مغلق.');
  } else if (st === 'denied') {
    title = t('Notifications are blocked on this device', 'الإشعارات مغلقة على هذا الجهاز');
    text = deniedText(t, where);
  } else if (st === 'failed') {
    title = t('Notifications could not be saved', 'لم يتم حفظ الإشعارات');
    text = t('Check the internet connection and tap the button again.', 'تأكد من الاتصال بالإنترنت ثم اضغط الزر مرة أخرى.');
  } else {
    title = t('Turn on notifications', 'فعّل الإشعارات');
    text = t('So you never miss a reply, a new lesson or a message from the academy.', 'حتى لا يفوتك أي رد أو درس جديد أو رسالة من الأكاديمية.');
  }

  return (
    <div className={`pushask ${st}`} role="dialog" aria-label={title}>
      <div className="phead">
        <span className="pbell" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z" /></svg>
        </span>
        <div className="ptitle">
          <b>{title}</b>
          <small>{text}</small>
        </div>
        {st !== 'done' && <button className="x" type="button" onClick={later} aria-label={t('Later', 'لاحقًا')}>×</button>}
      </div>
      {st !== 'done' && <p className="pnote">{focusNote(t)}</p>}
      <div className="pacts">
        {(st === 'default' || st === 'failed') && (
          <button type="button" className="btn" disabled={busy} onClick={turnOn}>{busy ? t('One moment…', 'لحظة…') : t('Turn on notifications', 'تفعيل الإشعارات')}</button>
        )}
        {st === 'denied' && (
          <button type="button" className="btn" onClick={() => location.reload()}>{t('I allowed them, check again', 'سمحت بها، تحقق مرة أخرى')}</button>
        )}
        {st === 'done'
          ? <button type="button" className="btn ghost" onClick={() => setSt(null)}>{t('OK', 'حسنًا')}</button>
          : <button type="button" className="btn ghost" onClick={later}>{t('Later', 'لاحقًا')}</button>}
      </div>
    </div>
  );
}
