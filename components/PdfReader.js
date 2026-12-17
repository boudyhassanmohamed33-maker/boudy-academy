'use client';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { requestPrint, spendPrint } from '@/app/actions/print';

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

// The academy logo, fixed at the top-left of every page (on screen and when printed)
let logoP = null;
function loadLogo() {
  if (!logoP) logoP = new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = '/logo-word-pen.png'; });
  return logoP;
}
async function drawLogo(ctx, w, h) {
  const im = await loadLogo();
  if (!im) return;
  const lw = Math.max(40, Math.round(Math.min(w, h) * 0.17));
  const lh = Math.round(lw * im.height / im.width);
  const m = Math.round(Math.min(w, h) * 0.022);
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.drawImage(im, m, m, lw, lh);
  ctx.restore();
}

// fetch [from, to) in 1 MB pieces, a few at a time; onPiece(begin, data) for each
async function getRange(src, from, to, onPiece, parallel = 4) {
  const starts = [];
  for (let b = from; b < to; b += PIECE) starts.push(b);
  let i = 0;
  const worker = async () => {
    while (i < starts.length) {
      const b = starts[i++];
      const p = await getPiece(src, b, Math.min(to, b + PIECE));
      onPiece(b, p.data);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, starts.length) }, worker));
}

const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;

export default function PdfReader({ src, mark, title, driveId, lang = 'en', print = null, back = '' }) {
  const ar = lang === 'ar';
  const t = (en, a) => (ar ? a : en);
  const canvas = useRef(null);
  const box = useRef(null);
  const shell = useRef(null);
  const docRef = useRef(null);
  const taskRef = useRef(null);
  const touch = useRef(null);
  const [state, setState] = useState('loading'); // loading | ready | error | fallback
  const [stage, setStage] = useState('lib'); // lib | file | page
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState('');
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [fit, setFit] = useState('width'); // page = the whole page fits the screen; width = as wide as the screen
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(true); // opens covering the whole screen
  const [drawn, setDrawn] = useState(false);
  const [pageInput, setPageInput] = useState('1');
  const [pstatus, setPstatus] = useState(print?.can ? 'approved' : print?.status || null);
  const [pmsg, setPmsg] = useState('');
  const [printing, setPrinting] = useState(0); // pages made so far while getting the print ready
  const [asking, startAsk] = useTransition();
  const canPrint = !!print && pstatus === 'approved';

  // open the document: the reader library and the first piece of the file load at the same time
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const [lib, first] = await Promise.all([
          import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${location.origin}/pdfjs/pdf.min.mjs`).then((l) => { if (!dead) setStage('file'); return l; }),
          getPiece(src, 0, PIECE),
        ]);
        lib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
        const total = first.total;
        const opts = {
          cMapUrl: CDN + 'cmaps/', cMapPacked: true, standardFontDataUrl: CDN + 'standard_fonts/', wasmUrl: CDN + 'wasm/',
          isEvalSupported: false,
        };
        let doc;
        if (total <= first.data.length) {
          // a small file came whole in the first answer
          if (!dead) { setStage('page'); setPct(100); }
          doc = await lib.getDocument({ ...opts, data: first.data.subarray(0, total) }).promise;
        } else {
          // bigger files: the reader asks only for the parts the first page needs, shows it at once,
          // and quietly brings the rest down in the background
          const tr = new lib.PDFDataRangeTransport(total, first.data);
          let got = first.data.length;
          tr.requestDataRange = (begin, end) => {
            getRange(src, begin, end, (b, d) => {
              tr.onDataRange(b, d);
              got += d.length;
              if (!dead) setPct(Math.min(99, Math.round((got / total) * 100)));
            }).catch(() => {});
          };
          if (!dead) { setStage('page'); setPct(Math.round((got / total) * 100)); }
          doc = await lib.getDocument({ ...opts, range: tr, length: total, rangeChunkSize: PIECE, disableStream: true, disableAutoFetch: false }).promise;
        }
        if (dead) { doc.destroy?.(); return; }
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
    const w = wrap.clientWidth - 12, h = wrap.clientHeight - 12;
    const byWidth = w / base.width;
    const fitScale = Math.max(0.2, fit === 'width' || h < 120 ? byWidth : Math.min(byWidth, h / base.height));
    const scale = fitScale * zoom;
    // sharp on phones, but never a giant canvas that makes the phone stall (about 8 million pixels at most)
    const cssW = base.width * scale, cssH = base.height * scale;
    const ratio = Math.max(0.75, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(8e6 / Math.max(1, cssW * cssH))));
    const vp = pg.getViewport({ scale: scale * ratio });
    cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    cv.style.width = `${Math.floor(vp.width / ratio)}px`; cv.style.height = `${Math.floor(vp.height / ratio)}px`;
    const ctx = cv.getContext('2d');
    const task = pg.render({ canvasContext: ctx, canvas: cv, viewport: vp });
    taskRef.current = task;
    try { await task.promise; } catch { return; }
    stamp(ctx, cv.width, cv.height, mark, false);
    await drawLogo(ctx, cv.width, cv.height);
    setDrawn(true);
    wrap.scrollTop = 0;
    // get the next page ready so it opens at once
    if (page < doc.numPages) doc.getPage(page + 1).catch(() => {});
  }, [page, zoom, fit, mark]);

  useEffect(() => { if (state === 'ready') draw(); }, [state, draw, full]);
  useEffect(() => {
    if (state !== 'ready') return;
    let tm; const on = () => { clearTimeout(tm); tm = setTimeout(draw, 150); };
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('resize', on); clearTimeout(tm); };
  }, [state, draw]);
  useEffect(() => { setPageInput(String(page)); }, [page]);

  // full screen: the browser's own full screen where it exists (computers, Android); on iPhone the reader covers the page
  useEffect(() => {
    const on = () => { if (!fsEl()) setFull(false); };
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => { document.removeEventListener('fullscreenchange', on); document.removeEventListener('webkitfullscreenchange', on); };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('rnoscroll', full);
    return () => document.documentElement.classList.remove('rnoscroll');
  }, [full]);
  const toggleFull = async () => {
    const el = shell.current;
    if (full) {
      try { if (fsEl()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {}
      setFull(false);
      return;
    }
    setFull(true);
    try { await (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el); } catch {}
  };

  // every page drawn sharp with the academy logo (and, for university files, the student code), then the browser's print window
  const doPrint = async () => {
    const doc = docRef.current;
    if (!doc || !canPrint || printing) return;
    const n = Math.min(doc.numPages, 400);
    const holder = document.createElement('div');
    holder.className = 'rprintbox';
    holder.setAttribute('aria-hidden', 'true');
    try {
      setPrinting(1);
      for (let i = 1; i <= n; i++) {
        const pg = await doc.getPage(i);
        const vp = pg.getViewport({ scale: 1.6 });
        const cv = document.createElement('canvas');
        cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
        const ctx = cv.getContext('2d');
        await pg.render({ canvasContext: ctx, canvas: cv, viewport: vp }).promise;
        stamp(ctx, cv.width, cv.height, mark, false);
        await drawLogo(ctx, cv.width, cv.height);
        const img = document.createElement('img');
        img.src = cv.toDataURL('image/jpeg', 0.88);
        img.alt = '';
        holder.appendChild(img);
        cv.width = 0; cv.height = 0;
        setPrinting(i);
      }
      // one approval = one print: it is spent here, just before the print window opens
      const u = await spendPrint(print?.kind, print?.id);
      if (!u?.ok) {
        holder.remove();
        if (print?.free) { setPmsg(t('Printing did not work. Please try again.', 'لم تنجح الطباعة، برجاء المحاولة مرة أخرى.')); return; }
        setPstatus('used');
        setPmsg(t('This print approval has already been used. Ask again to print once more.', 'تم استخدام موافقة الطباعة هذه بالفعل. اطلب مرة أخرى لتطبع مرة جديدة.'));
        return;
      }
      if (!print?.free) {
        setPstatus('used');
        setPmsg(t('This approval was for one print. To print again, send a new request.', 'هذه الموافقة لطباعة واحدة. للطباعة مرة أخرى أرسل طلبًا جديدًا.'));
      }
      document.body.appendChild(holder);
      document.documentElement.classList.add('rprinting');
      await new Promise((r) => setTimeout(r, 300));
      const done = () => { document.documentElement.classList.remove('rprinting'); holder.remove(); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
      setTimeout(done, 60000);
    } catch {
      document.documentElement.classList.remove('rprinting'); holder.remove();
      setPmsg(t('Printing did not work. Please try again.', 'لم تنجح الطباعة، برجاء المحاولة مرة أخرى.'));
    } finally { setPrinting(0); }
  };
  const askPrint = () => startAsk(async () => {
    const r = await requestPrint(print?.kind, print?.id);
    if (r?.status) { setPstatus(r.status); setPmsg(r.status === 'pending' ? t('Request sent. You will be able to print once it is approved.', 'تم إرسال الطلب، ويمكنك الطباعة بعد الموافقة.') : ''); }
    else setPmsg(t('The request was not sent. Please try again.', 'لم يُرسل الطلب، برجاء المحاولة مرة أخرى.'));
  });

  const go = (n) => setPage((p) => Math.min(Math.max(1, typeof n === 'function' ? n(p) : n), pages || 1));

  // no saving, printing or right-click inside the reader (a screenshot can't be stopped by any website)
  useEffect(() => {
    const key = (e) => {
      const k = e.key?.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ['s', 'p'].includes(k)) {
        e.preventDefault(); e.stopPropagation();
        if (k === 'p' && canPrint && state === 'ready') doPrint();
      }
      if (state === 'ready' && !['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) {
        if (k === 'arrowright' || k === 'pagedown') go((p) => p + 1);
        if (k === 'arrowleft' || k === 'pageup') go((p) => p - 1);
        if (k === 'escape' && full && !fsEl()) setFull(false);
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  // swipe left / right on a phone to turn the page (only when the page is not zoomed in)
  const onTouchStart = (e) => { if (e.touches.length === 1) touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e) => {
    const s = touch.current; touch.current = null;
    if (!s || zoom > 1) return;
    const p = e.changedTouches[0], dx = p.clientX - s.x, dy = p.clientY - s.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go((n) => n + (dx < 0 ? 1 : -1));
  };

  const block = (e) => e.preventDefault();
  const label = stage === 'lib' ? t('Getting the reader ready…', 'جارٍ تجهيز القارئ…')
    : stage === 'file' ? t('Loading the file…', 'جارٍ تحميل الملف…')
    : t('Preparing the first page…', 'جارٍ تجهيز الصفحة الأولى…');
  return (
    <div ref={shell} className={`reader${full ? ' rfull' : ''}`} dir="ltr" onContextMenu={block} onDragStart={block} onCopy={block}>
      <div className="rbar">
        {full && back && <a className="btn sm ghost rback" href={back} aria-label={t('Back to course', 'العودة إلى الكورس')}>{ar ? '›' : '‹'}</a>}
        <b className="rtitle" dir="auto">{title}</b>
        {state === 'ready' && (
          <span className="rtools">
            <button type="button" className="btn sm ghost" onClick={() => go((p) => p - 1)} disabled={page <= 1} aria-label={t('Previous page', 'الصفحة السابقة')}>‹</button>
            <form onSubmit={(e) => { e.preventDefault(); go(Number(pageInput) || 1); }} className="rpage">
              <input inputMode="numeric" value={pageInput} onChange={(e) => setPageInput(e.target.value.replace(/\D/g, '').slice(0, 5))} aria-label={t('Page number', 'رقم الصفحة')} />
              <span>/ {pages}</span>
            </form>
            <button type="button" className="btn sm ghost" onClick={() => go((p) => p + 1)} disabled={page >= pages} aria-label={t('Next page', 'الصفحة التالية')}>›</button>
            <button type="button" className="btn sm ghost" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label={t('Zoom out', 'تصغير')}>−</button>
            <button type="button" className="btn sm ghost" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))} aria-label={t('Zoom in', 'تكبير')}>+</button>
            <button type="button" className="btn sm ghost rfit" onClick={() => { setZoom(1); setFit((f) => (f === 'page' ? 'width' : 'page')); }}>
              {fit === 'page' ? t('Fit width', 'بعرض الشاشة') : t('Whole page', 'الصفحة كاملة')}
            </button>
            <button type="button" className="btn sm rfs" onClick={toggleFull} aria-label={full ? t('Exit full screen', 'الخروج من ملء الشاشة') : t('Full screen', 'ملء الشاشة')}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>
              <span>{full ? t('Exit', 'خروج') : t('Full screen', 'ملء الشاشة')}</span>
            </button>
            {print && (canPrint ? (
              <button type="button" className="btn sm ghost rprint" onClick={doPrint} disabled={!!printing}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" /></svg>
                <span>{printing ? t(`Preparing ${printing}/${pages}`, `تجهيز ${printing}/${pages}`) : t('Print', 'طباعة')}</span>
              </button>
            ) : pstatus === 'pending' ? (
              <span className="rpstate">{t('Print request pending', 'طلب الطباعة قيد المراجعة')}</span>
            ) : (
              <button type="button" className="btn sm ghost rprint" onClick={askPrint} disabled={asking}>
                {pstatus === 'rejected' ? t('Declined · ask again', 'مرفوض · اطلب مرة أخرى') : pstatus === 'used' ? t('Printed · ask to print again', 'تمت الطباعة · اطلب طباعة أخرى') : t('Ask to print this file', 'طلب طباعة هذا الملف')}
              </button>
            ))}
          </span>
        )}
      </div>
      {pmsg && <p className="rpmsg small" role="status" dir="auto">{pmsg}</p>}
      <div className={`rpage-wrap${fit === 'width' || zoom > 1 ? ' scroll' : ''}`} ref={box} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {(state === 'loading' || (state === 'ready' && !drawn)) && (
          <div className="rload" role="status" aria-live="polite">
            <span className="rspin" aria-hidden="true" />
            <b dir="auto">{state === 'ready' ? t('Preparing the first page…', 'جارٍ تجهيز الصفحة الأولى…') : label}</b>
            {state === 'loading' && stage !== 'lib' && pct > 0 && (
              <span className="rprog" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
            )}
            {state === 'loading' && stage !== 'lib' && pct > 0 && <small dir="ltr">{pct}%</small>}
          </div>
        )}
        {state === 'error' && <p className="err" style={{ margin: 20 }}>{err}</p>}
        {state === 'ready' && <canvas ref={canvas} className={`rcanvas${drawn ? '' : ' hidden'}`} />}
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
