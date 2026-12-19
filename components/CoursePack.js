'use client';
import { useState } from 'react';
import { useT } from '@/components/LangCtx';
import { makeZip } from '@/lib/zipStore';

// Round 32, the admin only: «تحميل الكورس». Builds a zip on this device: one folder per lesson (in order), then the
// reviews and books, each with a links file, plus every file kept in the site's own storage, and an index.html at
// the top with everything clickable. YouTube videos and Google Drive files come as links (they cannot be copied).
const clean = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'بدون اسم';
const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export default function CoursePack({ id, name }) {
  const t = useT();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setMsg(t('Preparing…', 'جارٍ التجهيز…'));
    try {
      const r = await fetch(`/api/staff/course-pack?id=${id}`, { cache: 'no-store' });
      if (!r.ok) throw new Error('load');
      const pack = await r.json();
      const root = clean(pack.course || name);
      const files = [];
      let html = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>${esc(pack.course)}</title>`
        + '<style>body{font-family:system-ui,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;line-height:1.7}h2{margin-top:28px}a{word-break:break-all}</style>'
        + `<h1>${esc(pack.course)}</h1>${pack.teacher ? `<p>${esc(pack.teacher)}</p>` : ''}`;
      let got = 0, missed = 0;
      for (const p of pack.parts || []) {
        const folder = `${root}/${clean(p.folder)}`;
        const lines = [p.title, ''];
        html += `<h2>${esc(p.title)}</h2><ul>`;
        let n = 0;
        for (const e of p.entries || []) {
          if (e.kind === 'link') {
            lines.push(`${e.label}: ${e.url}`);
            html += `<li>${esc(e.label)}: <a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.url)}</a></li>`;
          } else {
            n += 1;
            const fname = `${clean(e.label)}${n > 1 ? ` ${n}` : ''}.${e.ext || 'pdf'}`;
            setMsg(t(`Downloading ${fname}…`, `جارٍ تنزيل ${fname}…`));
            try {
              const f = await fetch(e.url);
              if (!f.ok) throw new Error('file');
              files.push({ name: `${folder}/${fname}`, data: new Uint8Array(await f.arrayBuffer()) });
              lines.push(`${e.label}: ${fname}`);
              html += `<li>${esc(e.label)}: <a href="${esc(encodeURI(`${clean(p.folder)}/${fname}`))}">${esc(fname)}</a></li>`;
              got += 1;
            } catch { missed += 1; lines.push(`${e.label}: (تعذّر تنزيل الملف)`); }
          }
        }
        if (!(p.entries || []).length) { lines.push('لا يوجد محتوى بعد.'); html += '<li>لا يوجد محتوى بعد.</li>'; }
        html += '</ul>';
        files.push({ name: `${folder}/روابط.txt`, data: lines.join('\r\n') });
      }
      html += '<p style="color:#666">روابط يوتيوب وجوجل درايف تفتح من الإنترنت. الملفات المرفوعة على الموقع موجودة داخل المجلدات.</p></html>';
      files.unshift({ name: `${root}/index.html`, data: html });
      const blob = makeZip(files);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${root}.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      setMsg(missed ? t(`Done. ${missed} file(s) could not be downloaded; their names are in the links files.`, `تم. تعذّر تنزيل ${missed} ملف، وأسماؤها في ملفات الروابط.`)
        : t(`Done${got ? ` (${got} files)` : ''}.`, `تم${got ? ` (${got} ملف)` : ''}.`));
    } catch {
      setMsg(t('Could not prepare the download. Try again.', 'تعذّر تجهيز التحميل. حاول مرة أخرى.'));
    }
    setBusy(false);
  };
  return (
    <span className="cpack">
      <button type="button" className="btn sm" onClick={run} disabled={busy}>{t('Download course', 'تحميل الكورس')}</button>
      {msg && <span className="small mut">{msg}</span>}
    </span>
  );
}
