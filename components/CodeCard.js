// The student's academy code: used to find them quickly and printed on every PDF page they open.
export default function CodeCard({ code, style, lang = 'en' }) {
  if (!code) return null;
  const ar = lang === 'ar';
  return (
    <div className="codecard" style={style}>
      <span className="small mut">{ar ? 'كود الطالب الخاص بك' : 'Your student code'}</span>
      <span className="code" dir="ltr">{code}</span>
      <span className="small mut">{ar ? 'اذكر هذا الكود عند التواصل مع الأكاديمية.' : <>Give this code when you contact the academy. <small className="ar" lang="ar" dir="rtl">اذكر هذا الكود عند التواصل مع الأكاديمية</small></>}</span>
    </div>
  );
}
