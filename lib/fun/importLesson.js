// Round 32: many questions for the stops inside a lesson video at once (paste or a file), in the same format as the
// game's question bank, plus the stop time:
// 1) Text: one question per block, an empty line between questions; a line "عند: 05:30" (or "at: 05:30") gives the
//    minute and second where the video stops. Questions with the same time form one stop: the first is the first
//    try, the next ones are the 2nd and 3rd tries. A question with no time goes after the video.
// 2) CSV (Excel "CSV UTF-8"): question, right answer, wrong 1, wrong 2, wrong 3, wrong 4, explanation, seconds,
//    picture, stop time (mm:ss). Explanation, seconds and picture are not used for lesson questions.
import { parseBank, parseCsv } from '@/lib/quest/importText';

const clean = (s) => String(s ?? '').replace(/\u00a0/g, ' ').trim();
const AT = /^(?:at|stop|عند|التوقيت|توقف|الوقف)\s*[:：]\s*(\d{1,3})\s*[:：.]\s*(\d{1,2})\s*$/i;
const toSec = (m, s) => Number(m) * 60 + Number(s);
const mmssOf = (v) => { const x = /^(\d{1,3})\s*[:：.]\s*(\d{1,2})$/.exec(clean(v)); return x && Number(x[2]) < 60 ? toSec(x[1], x[2]) : null; };

// returns { stops: [{ at_sec, items: [{ q, options, answer }] }], after: [{ q, options, answer }], errors: [] }
export function parseLessonBank(text, fileName = '', rand = Math.random) {
  const errors = [];
  const byAt = new Map();
  const after = [];
  const add = (at, it) => {
    const item = { q: it.question, options: it.options, answer: it.answer };
    if (at == null) { after.push(item); return; }
    if (!byAt.has(at)) byAt.set(at, []);
    byAt.get(at).push(item);
  };
  const name = String(fileName || '').toLowerCase();
  const probe = parseBank(text, fileName, rand);
  if (probe.kind === 'csv' || name.endsWith('.csv')) {
    const rows = parseCsv(text);
    rows.forEach((r, i) => {
      const first = clean(r[0]).toLowerCase();
      if (i === 0 && (first === 'question' || first === 'السؤال' || first === 'سؤال')) return;
      const one = parseBank([r.slice(0, 6).map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')].join('\n'), 'x.csv', rand);
      if (!one.items.length) { errors.push(`row ${i + 1}: ${(one.errors[0] || '').replace(/^row \d+: /, '') || 'could not be read'}`); return; }
      const atRaw = clean(r[9]);
      const at = atRaw ? mmssOf(atRaw) : null;
      if (atRaw && (at == null || at < 1)) { errors.push(`row ${i + 1}: stop time "${atRaw}" is not mm:ss after 0:00`); return; }
      add(at, one.items[0]);
    });
  } else {
    const lines = String(text || '').replace(/^\ufeff/, '').split(/\r?\n/);
    let block = []; let start = 1;
    const flush = () => {
      if (!block.length) return;
      let at = null; let badAt = '';
      const rest = block.filter((l) => {
        const m = AT.exec(clean(l));
        if (m) { if (Number(m[2]) < 60 && toSec(m[1], m[2]) >= 1) at = toSec(m[1], m[2]); else badAt = clean(l); return false; }
        return true;
      });
      if (badAt) { errors.push(`line ${start}: stop time "${badAt}" is not mm:ss after 0:00`); block = []; return; }
      const one = parseBank(rest.join('\n'), 'x.txt', rand);
      if (!one.items.length) errors.push(`line ${start}: ${(one.errors[0] || '').replace(/^line \d+: /, '') || 'could not be read'}`);
      else add(at, one.items[0]);
      block = [];
    };
    lines.forEach((l, i) => {
      if (!clean(l)) { flush(); start = i + 2; return; }
      if (!block.length) start = i + 1;
      block.push(l);
    });
    flush();
  }
  const stops = [...byAt.entries()].sort((a, b) => a[0] - b[0]).map(([at_sec, items]) => ({ at_sec, items }));
  return { stops, after, errors };
}
