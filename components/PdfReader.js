'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

const CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/';
const PIECE = 1024 * 1024;

// Ask the site for one piece of the file (the site never hands out the whole file at once)
async function getPiece(src, begin, end) {
  const r = await fetch(src, { headers: { Range: `bytes=${begin}-${end - 1}` }, cache: 'no-store', credentials: 'same-origin' });
  if (r.status !== 206) {
    const t = await r.text().catch(() => '');
    const e = new Error(t || 'failed'); e.code = t; throw e;
  }
  const total = Number((r.headers.get('content-range') || '').split('/')[1]) || 0;
  return { total, data: new Uint8Array(await r.arrayBuffer()) };
}

// Draws the student's code and part of the email across the whole page, at an angle, many times
function stamp(ctx, w, h, mark, dark) {
  if (!mark) return;
  ctx.save();
  const size = Math.max(12, Math.round(w / 34));
  ctx.font = `600 ${size}px system-ui, -apple-system, Segoe UI, sans-serif`;
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.13)' : 'rgba(20,40,90,0.13)';
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 6);
  const step = ctx.measureText(mark).width + size * 4;
  const diag = Math.sqrt(w * w + h * h);
  for (let y = -diag / 2, row = 0; y < diag / 2; y += size * 5, row++) {
    for (let x = -diag / 2 - (row % 2) * step / 2; x < diag / 2; x += step) ctx.fillText(mark, x, y);
  }
  ctx.restore();
}

export default function PdfReader({ src, mark, title, driveId, lang = 'en' }) {
  const ar = lang === 'ar';
  const t = (en, a) => (ar ? a : en);
  const canvas = useRef(null);
  const box = useRef(null);
  const docRef = useRef(null);
  const taskRef = useRef(null);
  const [state, setState] = useState('loading'); // loading | ready | error | fallback
  const [err, setErr] = useState('');
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(0); // 0 = fit to width
  const [pageInput, setPageInput] = useState('1');

  // open the document through pieces
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const lib = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${location.origin}/pdfjs/pdf.min.mjs`);
        lib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
        const first = await getPiece(src, 0, PIECE);
        const t = new lib.PDFDataRangeTransport(first.total, first.data);
        t.requestDataRange = (begin, end) => {
          (async () => {
            for (let b = begin; b < end; b += PIECE) {
              const e = Math.min(end, b + PIECE);
              const p = await getPiece(src, b, e);
              t.onDataRange(b, p.data);
            }
          })().catch(() => {});
        };
        const doc = await lib.getDocument({
          range: t, length: first.total, rangeChunkSize: 65536 * 4, disableAutoFetch: true, disableStream: true,
          cMapUrl: CDN + 'cmaps/', cMapPacked: true, standardFontDataUrl: CDN + 'standard_fonts/', wasmUrl: CDN + 'wasm/',
          isEvalSupported: false,
        }).promise;
        if (dead) return;
        docRef.current = doc;
        setPages(doc.numPages);
        setState('ready');
      } catch (e) {
        if (dead) return;
        const c = String(e?.code || e?.message || '');
        if (driveId && c !== 'not-pdf') { setState('fallback'); return; }
        setErr(c === 'not-shared' ? t('This file is not shared yet. Please tell the team.', 'هذا الملف غير متاح بعد، برجاء إبلاغ الفريق.') : c === 'not-pdf' ? t('This file is not a PDF.', 'هذا الملف ليس بصيغة PDF.') : t('The file could not be opened. Please try again.', 'تعذر فتح الملف، برجاء المحاولة مرة أخرى.'));
        setState('error');
      }
    })();
    return () => { dead = true; docRef.current?.destroy?.(); };
  }, [src, driveId]);

  const draw = useCallback(async () => {
    const doc = docRef.current, cv = canvas.current, wrap = box.current;
    if (!doc || !cv || !wrap) return;
    taskRef.current?.cancel?.();
    const pg = await doc.getPage(page);
    const base = pg.getViewport({ scale: 1 });
    const fit = Math.max(0.3, (wrap.clientWidth - 8) / base.width);
    const scale = zoom ? fit * zoom : fit;
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    const vp = pg.getViewport({ scale: scale * ratio });
    cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    cv.style.width = `${Math.floor(vp.width / ratio)}px`; cv.style.height = `${Math.floor(vp.height / ratio)}px`;
    const ctx = cv.getContext('2d');
    const task = pg.render({ canvasContext: ctx, canvas: cv, viewport: vp });
    taskRef.current = task;
    try { await task.promise; } catch { return; }
    stamp(ctx, cv.width, cv.height, mark, false);
  }, [page, zoom, mark]);

  useEffect(() => { if (state === 'ready') draw(); }, [state, draw]);
  useEffect(() => {
    if (state !== 'ready') return;
    let t; const on = () => { clearTimeout(t); t = setTimeout(draw, 150); };
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('resize', on); clearTimeout(t); };
  }, [state, draw]);
  useEffect(() => { setPageInput(String(page)); }, [page]);

  const go = (n) => setPage((p) => Math.min(Math.max(1, typeof n === 'function' ? n(p) : n), pages || 1));

  // no saving, printing or right-click inside the reader (a screenshot can't be stopped by any website)
  useEffect(() => {
    const key = (e) => {
      const k = e.key?.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ['s', 'p'].includes(k)) { e.preventDefault(); e.stopPropagation(); }
      if (state === 'ready' && !['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) {
        if (k === 'arrowright' || k === 'pagedown') go((p) => p + 1);
        if (k === 'arrowleft' || k === 'pageup') go((p) => p - 1);
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const block = (e) => e.preventDefault();
  return (
    <div className="reader" dir="ltr" onContextMenu={block} onDragStart={block} onCopy={block}>
      <div className="rbar">
        <b className="rtitle" dir="auto">{title}</b>
        {state === 'ready' && (
          <span className="rtools">
            <button type="button" className="btn sm ghost" onClick={() => go((p) => p - 1)} disabled={page <= 1} aria-label={t('Previous page', 'الصفحة السابقة')}>‹</button>
            <form onSubmit={(e) => { e.preventDefault(); go(Number(pageInput) || 1); }} className="rpage">
              <input inputMode="numeric" value={pageInput} onChange={(e) => setPageInput(e.target.value.replace(/\D/g, '').slice(0, 5))} aria-label={t('Page number', 'رقم الصفحة')} />
              <span>/ {pages}</span>
            </form>
            <button type="button" className="btn sm ghost" onClick={() => go((p) => p + 1)} disabled={page >= pages} aria-label={t('Next page', 'الصفحة التالية')}>›</button>
            <button type="button" className="btn sm ghost" onClick={() => setZoom((z) => Math.max(0.5, +((z || 1) - 0.25).toFixed(2)))} aria-label={t('Zoom out', 'تصغير')}>−</button>
            <button type="button" className="btn sm ghost" onClick={() => setZoom(0)}>{t('Fit', 'ملاءمة')}</button>
            <button type="button" className="btn sm ghost" onClick={() => setZoom((z) => Math.min(4, +((z || 1) + 0.25).toFixed(2)))} aria-label={t('Zoom in', 'تكبير')}>+</button>
          </span>
        )}
      </div>
      <div className="rpage-wrap" ref={box}>
        {state === 'loading' && <p className="mut" style={{ textAlign: 'center', padding: 40 }}>{t('Opening the file…', 'جارٍ فتح الملف…')}</p>}
        {state === 'error' && <p className="err" style={{ margin: 20 }}>{err}</p>}
        {state === 'ready' && <canvas ref={canvas} className="rcanvas" />}
        {state === 'fallback' && (
          <div className="rfallback">
            <iframe src={`https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`} title={title} allow="autoplay" />
            <div className="rguard" aria-hidden="true" />
            <div className="rmark" aria-hidden="true">{Array.from({ length: 40 }, (_, i) => <span key={i}>{mark}</span>)}</div>
          </div>
        )}
      </div>
      {state === 'ready' && pages > 1 && (
        <div className="rfoot">
          <button type="button" className="btn ghost" onClick={() => go((p) => p - 1)} disabled={page <= 1}>‹ {t('Previous', 'السابق')}</button>
          <span className="mut small">{t(`Page ${page} of ${pages}`, `صفحة ${page} من ${pages}`)}</span>
          <button type="button" className="btn ghost" onClick={() => go((p) => p + 1)} disabled={page >= pages}>{t('Next', 'التالي')} ›</button>
        </div>
      )}
    </div>
  );
}
