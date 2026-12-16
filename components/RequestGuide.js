import { getT } from '@/lib/lang';

// "What to do" under each kind of request, for the admin assistant (and anyone on the team who decides requests).
// Short, numbered steps. kind: prep | school | uni | quest | access | print | views | approvals | late
const GUIDES = {
  prep: {
    title: ['3rd prep sign-up', 'تسجيل طالب الصف الثالث الإعدادي'],
    steps: [
      ['Call the parent on the guardian number in the request.', 'اتصل بولي الأمر على الرقم المسجل في الطلب.'],
      ['Confirm the student’s name, school and grade with the parent.', 'تأكد من اسم الطالب والمدرسة والصف مع ولي الأمر.'],
      ['Ask for the parent’s e-mail and add it in the student’s profile (exam results and late notices go there).', 'اطلب بريد ولي الأمر وأضفه في ملف الطالب (تصله نتائج الامتحانات وتنبيهات التأخير).'],
      ['Then approve. If the data is wrong or the parent does not confirm, decline.', 'بعد ذلك اضغط «قبول». إذا كانت البيانات غير صحيحة أو لم يؤكد ولي الأمر، اضغط «رفض».'],
    ],
  },
  school: {
    title: ['Thanaweya Amma sign-up', 'تسجيل طالب الثانوية العامة'],
    steps: [
      ['Call the student or the guardian on the number in the request.', 'اتصل بالطالب أو ولي الأمر على الرقم المسجل في الطلب.'],
      ['Confirm the name, school, year and city.', 'تأكد من الاسم والمدرسة والسنة الدراسية والمدينة.'],
      ['Add the parent’s e-mail in the student’s profile if they give it.', 'أضف بريد ولي الأمر في ملف الطالب إن توفر.'],
      ['Approve, or decline if the data is not correct.', 'اضغط «قبول»، أو «رفض» إذا كانت البيانات غير صحيحة.'],
    ],
  },
  uni: {
    title: ['University sign-up', 'تسجيل طالب جامعي'],
    steps: [
      ['Check the university, faculty and year match the courses the student asks for.', 'تأكد أن الجامعة والكلية والفرقة تطابق الكورسات المطلوبة.'],
      ['If anything is unclear, message the student on WhatsApp before deciding.', 'إذا كان هناك أي غموض راسل الطالب على واتساب قبل القرار.'],
      ['Approve, or decline with a short reason.', 'اضغط «قبول»، أو «رفض» مع ذكر السبب باختصار.'],
    ],
  },
  quest: {
    title: ['Game entry without a subscription', 'دخول المسابقة بدون اشتراك'],
    steps: [
      ['Open the payment screenshot the student sent to the place set on the Game settings page.', 'افتح صورة التحويل التي أرسلها الطالب إلى المكان المحدد في صفحة إعدادات اللعبة.'],
      ['Check the amount, the date and the number it was sent to (cash wallet or InstaPay).', 'تأكد من المبلغ والتاريخ والرقم المحوَّل إليه (محفظة أو إنستاباي).'],
      ['Make sure the same screenshot was not used before.', 'تأكد أن نفس صورة التحويل لم تُستخدم من قبل.'],
      ['If everything matches, approve. If there is a problem, decline, or suspend the account if it looks like fraud.', 'إذا تطابق كل شيء اضغط «قبول». إذا وُجدت مشكلة اضغط «رفض»، أو أوقف الحساب إذا بدا أنه تحايل.'],
    ],
  },
  access: {
    title: ['Course access request', 'طلب فتح كورس'],
    steps: [
      ['Check the payment or the reason the student gives.', 'راجع الدفع أو السبب الذي ذكره الطالب.'],
      ['Open the course (or the lessons) that were paid for only.', 'افتح الكورس (أو الحصص) المدفوعة فقط.'],
      ['If payment is missing, decline and tell the student how to pay.', 'إذا لم يتم الدفع اضغط «رفض» ووضّح للطالب طريقة الدفع.'],
    ],
  },
  print: {
    title: ['Print request', 'طلب طباعة'],
    steps: [
      ['Check the file belongs to a course the student has.', 'تأكد أن الملف من كورس مشترك فيه الطالب.'],
      ['One approval allows printing that file once.', 'الموافقة الواحدة تسمح بطباعة الملف مرة واحدة فقط.'],
      ['School and 3rd prep students print freely and do not send requests.', 'طلاب المدارس والصف الثالث الإعدادي يطبعون مباشرة دون طلب.'],
    ],
  },
  views: {
    title: ['Extra video views', 'مشاهدات إضافية'],
    steps: [
      ['Look at how far the student is (Students > the student).', 'راجع مستوى متابعة الطالب (الطلاب ← الطالب).'],
      ['If the reason is fair (a weak connection, revising before an exam), approve 1 or 2 views.', 'إذا كان السبب مقبولًا (ضعف الإنترنت، مراجعة قبل الامتحان) وافق على مشاهدة أو اثنتين.'],
      ['Many requests from the same student may mean the account is shared: decline and tell the admin.', 'كثرة الطلبات من نفس الطالب قد تعني مشاركة الحساب: ارفض وأبلغ المدير.'],
    ],
  },
  approvals: {
    title: ['Your requests to the admin', 'طلباتك للمدير'],
    steps: [
      ['Every change you make waits here for the admin.', 'كل تعديل تقوم به ينتظر هنا موافقة المدير.'],
      ['Write a clear reason so the admin can decide quickly.', 'اكتب سببًا واضحًا ليتمكن المدير من القرار بسرعة.'],
    ],
  },
  late: {
    title: ['Account on hold for being late', 'حساب موقوف بسبب التأخير'],
    steps: [
      ['Wait for the parent to contact the academy.', 'انتظر تواصل ولي الأمر مع الأكاديمية.'],
      ['Explain which lesson was missed and agree on a new date.', 'وضّح الحصة المتأخرة واتفق على موعد جديد.'],
      ['Then press «Reopen the account».', 'بعد ذلك اضغط «إعادة فتح الحساب».'],
    ],
  },
};

export default async function RequestGuide({ kind, open = false }) {
  const g = GUIDES[kind];
  if (!g) return null;
  const { t } = await getT();
  return (
    <details className="reqguide" open={open}>
      <summary>📋 {t('What to do', 'المطلوب منك')}: {t(...g.title)}</summary>
      <ol>{g.steps.map((s, i) => <li key={i}>{t(...s)}</li>)}</ol>
    </details>
  );
}
