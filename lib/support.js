// Support numbers set by the admin on /staff/support (table support_contacts, readable by everyone).
const digits = (n) => String(n || '').replace(/[^\d+]/g, '');

// Egyptian numbers like 010… become 2010… for WhatsApp
export const waNumber = (n) => {
  let d = digits(n).replace(/^\+/, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '20' + d.slice(1);
  return d;
};

export const waLink = (n, text) => `https://wa.me/${waNumber(n)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

// the first WhatsApp number in the admin's order, or null while none is set
export async function firstWhatsApp(sb) {
  const { data } = await sb.from('support_contacts').select('number').eq('kind', 'whatsapp')
    .order('position').order('created_at').limit(1);
  const n = data?.[0]?.number;
  return n && waNumber(n).length >= 8 ? n : null;
}

// the message a student sends to ask for a course (or a paid lecture, review or book) to be opened
export const openCourseText = (lang, course, code, kind = 'course') => {
  const ar = lang === 'ar';
  const what = ar
    ? { course: 'كورس', lesson: 'محاضرة', review: 'مراجعة', material: 'ملف' }[kind] || 'كورس'
    : { course: 'the course', lesson: 'the lecture', review: 'the review', material: 'the file' }[kind] || 'the course';
  return ar
    ? `مرحبًا، أريد فتح ${what} «${course}».${code ? `\nكود الطالب: ${code}` : ''}\nسؤالي: `
    : `Hello, I'd like to open ${what} "${course}".${code ? `\nMy student code: ${code}` : ''}\nMy question: `;
};
