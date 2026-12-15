// Shown to a teacher whose courses the academy opens for students (he does not take the money himself)
export default function NoOpenNote({ t, style }) {
  return (
    <div className="panel" style={style}>
      <b>{t('Opening for students', 'الفتح للطلاب')}</b>
      <p className="small mut" style={{ margin: '6px 0 0' }}>{t('The academy opens your courses and lectures for students after they pay, and your share is recorded on My earnings. You can see who is enrolled and what is open for each student.',
        'تفتح الأكاديمية كورساتك ومحاضراتك للطلاب بعد الدفع، ويُسجَّل نصيبك في صفحة «أرباحي». يمكنك رؤية المشتركين وما هو مفتوح لكل طالب.')}</p>
    </div>
  );
}
