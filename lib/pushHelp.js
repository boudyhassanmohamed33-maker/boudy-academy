// Shared wording for the notification cards: how to allow notifications again on each kind of device,
// and the note that Focus or silent mode can hide them. Used by PushSetup and PushPrompt.
export function deniedText(t, where) {
  if (where.ios) return t('Open iPhone Settings → Notifications → BoUdy Academy → Allow Notifications, then come back here.', 'افتح إعدادات الآيفون ← الإشعارات ← BoUdy Academy ← السماح بالإشعارات، ثم عُد إلى هنا.');
  if (where.android) return t('Press and hold the BoUdy Academy icon → App info → Notifications → turn on. In Chrome: the lock next to the address → Permissions → Notifications → Allow.', 'اضغط مطولًا على أيقونة BoUdy Academy ← معلومات التطبيق ← الإشعارات ← تشغيل. ومن Chrome: القفل بجوار العنوان ← الأذونات ← الإشعارات ← سماح.');
  return t('Click the lock next to the address → Notifications → Allow, then reload the page.', 'اضغط على القفل بجوار العنوان ← الإشعارات ← سماح، ثم أعد تحميل الصفحة.');
}

export const focusNote = (t) => t(
  'If Focus, Do Not Disturb or silent mode is on, notifications may arrive without showing. Allow BoUdy Academy in Focus settings.',
  'عند تشغيل وضع التركيز أو عدم الإزعاج أو الوضع الصامت قد تصل الإشعارات دون أن تظهر. اسمح لـ BoUdy Academy في إعدادات التركيز.'
);
