'use client';
import { useMemo, useState } from 'react';
import { useT } from '@/components/LangCtx';
import { parseBank } from '@/lib/quest/importText';
import { parseLessonBank } from '@/lib/fun/importLesson';

// Round 32: the paste box and file picker for a question bank, with a preview before saving: how many questions
// were read and, line by line, what could not be read. mode 'game' (BoUdy Quest) or 'lesson' (stops in a video).
export default function BankField({ mode = 'game' }) {
  const t = useT();
  const [text, setText] = useState('');
  const [fileText, setFileText] = useState('');
  const [fileName, setFileName] = useState('');
  const src = fileText || text;
  const prev = useMemo(() => {
    if (!src.trim()) return null;
    try {
      if (mode === 'lesson') {
        const r = parseLessonBank(src, fileName, () => 0.5);
        return { n: r.stops.reduce((a, s) => a + s.items.length, 0) + r.after.length, stops: r.stops, after: r.after.length, errors: r.errors, sample: r.stops[0]?.items[0] || null };
      }
      const r = parseBank(src, fileName, () => 0.5);
      return { n: r.items.length, errors: r.errors, sample: r.items[0] ? { q: r.items[0].question, options: r.items[0].options, answer: r.items[0].answer } : null };
    } catch { return { n: 0, errors: [t('The text could not be read.', 'تعذرت قراءة النص.')] }; }
  }, [src, fileName, mode, t]);
  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) { setFileText(''); setFileName(''); return; }
    setFileName(f.name || '');
    f.text().then(setFileText).catch(() => setFileText(''));
  };
  // the reader's notes, in the page's language
  const AR = [[/^row (\d+)/, 'الصف $1'], [/^line (\d+)/, 'السطر $1'], [/no question$/, 'لا يوجد سؤال'], [/question too long$/, 'السؤال طويل جدًا'],
    [/fewer than 2 choices$/, 'أقل من اختيارين'], [/more than 6 choices$/, 'أكثر من 6 اختيارات'], [/a choice is too long$/, 'اختيار طويل جدًا'],
    [/no right answer marked$/, 'لم تُحدد الإجابة الصحيحة (ضع * قبلها)'], [/two choices are the same$/, 'اختياران متطابقان'],
    [/stop time "(.+)" is not mm:ss after 0:00$/, 'وقت التوقف «$1» لازم يكون دقائق:ثواني بعد 0:00'], [/could not be read$/, 'تعذرت قراءته']];
  const say = (e) => t(e, AR.reduce((x, [re, to]) => x.replace(re, to), String(e)));
  const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  return (
    <>
      <label className="f">{t('Paste here', 'الصق هنا')}<textarea name="text" rows={7} dir="auto" value={text} onChange={(e) => setText(e.target.value)} /></label>
      <label className="f">{t('Or choose a file (.txt or .csv, up to 2 MB)', 'أو اختر ملفًا (‎.txt أو ‎.csv، حتى 2 ميجابايت)')}<input name="file" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={onFile} /></label>
      {prev && (
        <div className="bankprev small" role="status">
          <b>{t(`Read ${prev.n} question(s).`, `تمت قراءة ${prev.n} سؤال.`)}</b>
          {mode === 'lesson' && prev.stops && <> {t(`${prev.stops.length} stop(s) inside the video${prev.stops.length ? ` (${prev.stops.map((s) => `${mmss(s.at_sec)}: ${s.items.length}`).join(' · ')})` : ''}, ${prev.after} after it.`, `${prev.stops.length} نقطة توقف داخل الفيديو${prev.stops.length ? ` (${prev.stops.map((s) => `${mmss(s.at_sec)}: ${s.items.length}`).join(' · ')})` : ''}، و${prev.after} بعد الفيديو.`)}</>}
          {prev.sample && <div className="mut" style={{ marginTop: 4 }}>{t('First question:', 'أول سؤال:')} <span dir="auto">{prev.sample.q}</span> · ✓ <span dir="auto">{prev.sample.options?.[prev.sample.answer]}</span></div>}
          {prev.errors?.length > 0 && (
            <>
              <div className="err" style={{ marginTop: 6 }}>{t(`${prev.errors.length} could not be read and will be skipped:`, `${prev.errors.length} لم تُقرأ وسيتم تخطيها:`)}</div>
              <ul>{prev.errors.slice(0, 12).map((e, i) => <li key={i} dir="auto">{say(e)}</li>)}</ul>
            </>
          )}
        </div>
      )}
    </>
  );
}
