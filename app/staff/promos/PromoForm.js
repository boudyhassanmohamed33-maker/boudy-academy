'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { createPromo } from '@/app/actions/promos';
import DateTimePick from '@/components/DateTimePick';
import { useT } from '@/components/LangCtx';

// The admin's "New promo code" form: the code, the course, the discount, and who gets it.
export default function PromoForm({ courses, tracks = [] }) {
  const t = useT();
  const [st, act, pending] = useActionState(createPromo, null);
  const ref = useRef(null);
  const [target, setTarget] = useState('first');
  const [kind, setKind] = useState('percent');
  const [share, setShare] = useState('whatsapp');
  const [course, setCourse] = useState('');
  useEffect(() => { if (st?.reset) { ref.current?.reset(); setCourse(''); } }, [st]);
  return (
    <form ref={ref} action={act} className="panel workform">
      <h3 style={{ margin: 0 }}>{t('New promo code', 'كود خصم جديد')}</h3>
      <div className="row2">
        <label className="f">{t('Code (empty = made for you)', 'الكود (اتركه فارغًا ليُنشأ تلقائيًا)')}
          <input name="code" maxLength={16} dir="ltr" placeholder="BOUDY20" style={{ textTransform: 'uppercase' }} /></label>
        <label className="f">{t('Course', 'الكورس')}
          <select name="subject_id" value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="">{t('Any course', 'أي كورس')}</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}{c.uni ? ` · ${c.uni}` : ''}</option>)}
          </select></label>
      </div>
      <div className="row2">
        <div className="f">{t('Discount', 'الخصم')}
          <span className="seg">
            {[['percent', t('Percent %', 'نسبة ٪')], ['amount', t('Amount EGP', 'مبلغ بالجنيه')]].map(([k, label]) => (
              <label key={k} className={kind === k ? 'on' : ''}><input type="radio" name="discount_kind" value={k} checked={kind === k} onChange={() => setKind(k)} />{label}</label>
            ))}
          </span>
        </div>
        <label className="f">{kind === 'percent' ? t('Discount %', 'نسبة الخصم ٪') : t('Discount in EGP', 'قيمة الخصم بالجنيه')}
          <input name="discount" type="number" min="1" max={kind === 'percent' ? 100 : 100000} step="any" required dir="ltr" /></label>
      </div>
      <div className="f">{t('Who sees it', 'لمن يظهر')}
        <span className="seg">
          {[['first', t('First new students to sign up', 'أول الطلاب الجدد تسجيلًا')], ['draw', t('Random draw among registered students', 'سحب عشوائي على الطلاب المسجلين')], ['random', t('Random new students', 'طلاب جدد عشوائيًا')], ['people', t('Chosen people', 'أشخاص محددون')]].map(([k, label]) => (
            <label key={k} className={target === k ? 'on' : ''}><input type="radio" name="target" value={k} checked={target === k} onChange={() => setTarget(k)} />{label}</label>
          ))}
        </span>
      </div>
      {target === 'people' ? (
        <label className="f">{t('Codes, emails or mobile numbers (one per line)', 'الكود أو البريد أو رقم الهاتف (واحد في كل سطر)')}
          <textarea name="people" rows={4} dir="ltr" placeholder={'BA7K2M9Q\nname@gmail.com\n01012345678'} />
          <span className="small mut">{t('Registered students see it now; the others see it when they sign up with this email or number.', 'يظهر للطلاب المسجلين فورًا، وللباقين عند التسجيل بنفس البريد أو الرقم.')}</span></label>
      ) : target === 'draw' ? (
        <div className="row2">
          <label className="f">{t('How many students win', 'عدد الفائزين')}<input name="winners" type="number" min="1" max="1000" defaultValue="20" dir="ltr" required /></label>
          {course ? (
            <div className="f">{t('Who can win', 'من يدخل السحب')}<span className="small mut">{t('Students of this course\'s track who don\'t have it open yet.', 'طلاب مسار هذا الكورس الذين لم يُفتح لهم بعد.')}</span></div>
          ) : (
            <label className="f">{t('Who can win', 'من يدخل السحب')}
              <select name="draw_track" defaultValue="">
                <option value="">{t('All registered students', 'كل الطلاب المسجلين')}</option>
                {tracks.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select></label>
          )}
          <span className="small mut" style={{ gridColumn: '1 / -1' }}>{t('The site picks the winners at random when you save, with no repeats. Test, blocked and not-yet-approved accounts never win. You can draw more later from the code.', 'يختار الموقع الفائزين عشوائيًا عند الحفظ دون تكرار. الحسابات التجريبية والمحظورة وغير المقبولة بعد لا تدخل السحب. يمكنك سحب المزيد لاحقًا من خانة الكود.')}</span>
        </div>
      ) : target === 'first' ? (
        <label className="f">{t('How many new students get it', 'عدد الطلاب الجدد الذين يحصلون عليه')}<input name="random_left" type="number" min="1" max="10000" defaultValue="20" dir="ltr" />
          <span className="small mut">{t('Every student who signs up from now on gets it, in sign-up order, until this number is used up. Then it stops by itself. Students who signed up before you save the code don\'t get it.', 'كل طالب يسجّل من الآن يحصل عليه بترتيب التسجيل حتى ينتهي العدد، ثم يتوقف تلقائيًا. الطلاب المسجلون قبل حفظ الكود لا يحصلون عليه.')}</span></label>
      ) : (
        <div className="row2">
          <label className="f">{t('How many students get it', 'عدد الطلاب الذين يحصلون عليه')}<input name="random_left" type="number" min="1" max="10000" defaultValue="10" dir="ltr" /></label>
          <label className="f">{t('Chance at each sign-up %', 'فرصة الظهور عند كل تسجيل ٪')}<input name="chance" type="number" min="1" max="100" defaultValue="50" dir="ltr" /></label>
        </div>
      )}
      <div className="f">{t('Where the student sends the screenshot', 'أين يرسل الطالب صورة الشاشة')}
        <span className="seg">
          {[['whatsapp', t('Academy WhatsApp', 'واتساب الأكاديمية')], ['group', t('A group', 'جروب')], ['post', t('A post mentioning my page', 'منشور مع منشن لصفحتي')], ['comment', t('A comment on a post', 'كومنت على منشور')]].map(([k, label]) => (
            <label key={k} className={share === k ? 'on' : ''}><input type="radio" name="share_kind" value={k} checked={share === k} onChange={() => setShare(k)} />{label}</label>
          ))}
        </span>
      </div>
      {share === 'whatsapp' ? (
        <p className="small mut" style={{ margin: 0 }}>{t('The card shows a WhatsApp button when you add a WhatsApp number in Support numbers; until then it says to send it through Messages.', 'يظهر في الكارت زر واتساب عند إضافة رقم واتساب في أرقام الدعم، وحتى ذلك الحين يطلب إرسالها من خلال الرسائل.')}</p>
      ) : (
        <label className="f">{share === 'group' ? t('Group link (WhatsApp, Telegram or Facebook)', 'رابط الجروب (واتساب أو تليجرام أو فيسبوك)') : share === 'post' ? t('Your page link (they mention it in their post)', 'رابط صفحتك (يعمل الطالب منشن لها في منشوره)') : t('The post link (they put the screenshot in a comment)', 'رابط المنشور (يضع الطالب الصورة في كومنت)')}
          <input name="share_link" type="url" dir="ltr" required maxLength={500} placeholder={share === 'group' ? 'https://chat.whatsapp.com/...' : 'https://www.facebook.com/...'} /></label>
      )}
      <div className="row2">
        <div className="f">{t('Ends on (recommended)', 'ينتهي في (يُنصح بتحديده)')}<DateTimePick name="expires_at" />
          <span className="small mut">{t('The student sees this date clearly with a countdown. Without a date, the code stays on their page until the course is opened for them.', 'يرى الطالب هذا التاريخ بوضوح مع عدّ تنازلي. بدون تاريخ يظل الكود ظاهرًا عنده حتى يُفتح له الكورس.')}</span></div>
        <label className="f">{t('Note for you (optional)', 'ملاحظة لك (اختياري)')}<input name="note" maxLength={300} /></label>
      </div>
      {st && (st.error || st.ok) && <p className={st.error ? 'err' : 'okmsg'} style={{ margin: '6px 0' }}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save code', 'حفظ الكود')}</button>
    </form>
  );
}
