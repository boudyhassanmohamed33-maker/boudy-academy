// BoUdy Quest: reading a question bank that the team pastes or uploads.
//
// 1) Text (paste or a .txt file): one question per block, with an empty line between questions.
//      The question on the first line
//      * the right answer (starts with *)
//      another choice
//      another choice
//      = an explanation (optional, starts with =)
//      time: 45 (optional, seconds to answer; الوقت: 45 works too)
//      picture: q1.jpg (optional; صورة: q1.jpg works too) a picture chosen with the import. With a picture the
//      question text may be left out: put the picture line first, then the choices.
//    Choices may also start with "- ", "a) ", "1) " or "أ) ".
// 2) A .csv file (Excel: Save as "CSV UTF-8"), one question per row, in this order:
//      question, right answer, wrong 1, wrong 2, wrong 3, wrong 4, explanation, seconds, picture file name
//    Wrong 2 to 4, the explanation, the seconds and the picture may stay empty. A first row of titles is skipped.
//    The right answer is put in a random place among the choices.

const clean = (s) => String(s ?? '').replace(/ /g, ' ').trim();
const picLine = /^(?:picture|image|photo|صورة|الصورة)\s*[:：]\s*(.+)$/i;
// a picture's file name as the team wrote it: only the name, lower case
export const picKey = (n) => clean(n).split(/[\\/]/).pop().toLowerCase();
const choiceMark = /^(?:[-•–]\s+|[a-fA-F][).]\s+|[1-6][).]\s+|[أبجدهو][).]\s+)/;

export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => clean(x)));
}

function check(item, where, errors) {
  const opts = item.options.map(clean).filter(Boolean);
  const image = item.image ? picKey(item.image) : '';
  if (clean(item.question).length < 2 && !image) { errors.push(`${where}: no question`); return null; }
  if (clean(item.question).length > 600) { errors.push(`${where}: question too long`); return null; }
  if (opts.length < 2) { errors.push(`${where}: fewer than 2 choices`); return null; }
  if (opts.length > 6) { errors.push(`${where}: more than 6 choices`); return null; }
  if (opts.some((o) => o.length > 300)) { errors.push(`${where}: a choice is too long`); return null; }
  if (item.answer < 0 || item.answer >= opts.length) { errors.push(`${where}: no right answer marked`); return null; }
  if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) { errors.push(`${where}: two choices are the same`); return null; }
  const sec = Number(item.seconds);
  return {
    question: clean(item.question), options: opts, answer: item.answer, image: image || null,
    explain: clean(item.explain).slice(0, 600) || null,
    seconds: Number.isFinite(sec) && sec > 0 ? Math.max(5, Math.min(300, Math.round(sec))) : null,
  };
}

function fromCsv(text, errors, rand) {
  const rows = parseCsv(text);
  const out = [];
  rows.forEach((r, i) => {
    const first = clean(r[0]).toLowerCase();
    if (i === 0 && (first === 'question' || first === 'السؤال' || first === 'سؤال')) return;
    const right = clean(r[1]);
    const wrong = r.slice(2, 6).map(clean).filter(Boolean);
    const options = [...wrong];
    const at = Math.floor(rand() * (wrong.length + 1));
    options.splice(at, 0, right);
    const ok = check({ question: r[0], options, answer: right ? at : -1, explain: r[6], seconds: r[7], image: r[8] }, `row ${i + 1}`, errors);
    if (ok) out.push(ok);
  });
  return out;
}

function fromBlocks(text, errors) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/);
  const out = []; let block = []; let start = 1;
  const flush = () => {
    if (!block.length) return;
    let image = '';
    const lines2 = block.filter((l) => { const m = picLine.exec(clean(l)); if (m) { image = m[1]; return false; } return true; });
    // with a picture and no text, the first line is already a choice
    const noText = image && lines2.length && (clean(lines2[0]).startsWith('*') || choiceMark.test(clean(lines2[0])));
    const [q, ...rest] = noText ? ['', ...lines2] : lines2;
    const options = []; let answer = -1; let explain = ''; let seconds = null;
    rest.forEach((l) => {
      const t = clean(l);
      const tm = /^(?:time|الوقت|وقت)\s*[:：]\s*(\d+)/i.exec(t);
      if (tm) { seconds = Number(tm[1]); return; }
      if (t.startsWith('=')) { explain = clean(t.slice(1)); return; }
      if (t.startsWith('*')) { answer = options.length; options.push(clean(t.slice(1)).replace(choiceMark, '')); return; }
      options.push(t.replace(choiceMark, ''));
    });
    const ok = check({ question: clean(q), options, answer, explain, seconds, image }, `line ${start}`, errors);
    if (ok) out.push(ok);
    block = [];
  };
  lines.forEach((l, i) => {
    if (!clean(l)) { flush(); start = i + 2; return; }
    if (!block.length) start = i + 1;
    block.push(l);
  });
  flush();
  return out;
}

// returns { items: [{ question, options, answer, explain, seconds }], errors: ['row 3: ...'] }
export function parseBank(text, fileName = '', rand = Math.random) {
  const errors = [];
  const name = String(fileName || '').toLowerCase();
  const firstLines = String(text || '').split(/\r?\n/).map(clean).filter(Boolean).slice(0, 5);
  const looksCsv = name.endsWith('.csv') || (!name.endsWith('.txt') && firstLines.length > 0
    && firstLines.every((l) => (l.match(/[,;\t]/g) || []).length >= 2) && !firstLines.some((l) => l.startsWith('*') || picLine.test(l)));
  const items = looksCsv ? fromCsv(text, errors, rand) : fromBlocks(text, errors);
  return { items, errors, kind: looksCsv ? 'csv' : 'text' };
}
