// Students' access requests: labels and the one-line "what was asked for"
export const REQ_STATUS = {
  new: ['New', 'جديد', 'or'],
  contacted: ['Contacted', 'تم التواصل', ''],
  approved: ['Approved', 'تمت الموافقة', 'ok'],
  declined: ['Declined', 'مرفوض', 'lockred'],
};
export const reqItem = (r, t) => {
  const course = r.subjects?.name || t('Course', 'كورس');
  if (r.lessons?.title) return `${course} · ${t('Lecture', 'محاضرة')}: ${r.lessons.title}`;
  if (r.reviews?.title) return `${course} · ${t('Review', 'مراجعة')}: ${r.reviews.title}`;
  return `${course} · ${t('Whole course', 'الكورس كامل')}`;
};
// a WhatsApp message to the student, ready to send
export const reqWaText = (lang, name, item) => (lang === 'ar'
  ? `أهلاً ${name || ''}، معك فريق BoUdy Academy بخصوص طلبك لفتح: ${item}`
  : `Hello ${name || ''}, this is the BoUdy Academy team about your request to open: ${item}`);
