'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { sendMessage } from '@/app/actions/chat';

// Limits (kept small so the free storage lasts):
export const VOICE_MAX_SEC = 120;          // a voice note stops by itself at 2 minutes
const VOICE_MAX_BYTES = 3 * 1024 * 1024;   // ~0.5 MB is normal for 2 minutes
const IMG_MAX_SIDE = 1280;                 // photos are shrunk to 1280 px on the phone before upload
const IMG_MAX_BYTES = 1.5 * 1024 * 1024;   // after shrinking
const IMG_SOURCE_MAX = 20 * 1024 * 1024;   // the original photo the student picks

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
    const k = Math.min(1, IMG_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.72));
  } finally { URL.revokeObjectURL(url); }
}

function pickAudioType() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg']) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return '';
}

export default function ChatComposer({ chatId, lang = 'en' }) {
  const t = (en, a) => (lang === 'ar' ? a : en);
  const router = useRouter();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [rec, setRec] = useState(null); // { started }
  const [sec, setSec] = useState(0);
  const mr = useRef(null), chunks = useRef([]), timer = useRef(null), cancelled = useRef(false), startedAt = useRef(0);

  useEffect(() => () => { clearInterval(timer.current); mr.current?.stream?.getTracks().forEach((t) => t.stop()); }, []);

  async function send(fields) {
    const fd = new FormData();
    fd.set('chat_id', chatId);
    Object.entries(fields).forEach(([k, v]) => fd.set(k, String(v)));
    const r = await sendMessage(null, fd);
    if (r?.error) { setErr(r.error); return false; }
    router.refresh();
    return true;
  }

  async function upload(blob, ext, type) {
    const path = `${chatId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabaseBrowser().storage.from('chats').upload(path, blob, { contentType: type });
    if (error) { setErr(t('The file could not be uploaded. Please try again.', 'تعذر رفع الملف، برجاء المحاولة مرة أخرى.')); return null; }
    return path;
  }

  async function onText(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setErr(''); setBusy(t('Sending…', 'جارٍ الإرسال…'));
    if (await send({ kind: 'text', body })) setText('');
    setBusy('');
  }

  async function onPhoto(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErr('');
    if (!f.type.startsWith('image/')) { setErr(t('Please choose an image.', 'برجاء اختيار صورة.')); return; }
    if (f.size > IMG_SOURCE_MAX) { setErr(t('This image is too large.', 'هذه الصورة كبيرة جدًا.')); return; }
    setBusy(t('Preparing image…', 'جارٍ تجهيز الصورة…'));
    let blob;
    try { blob = await shrink(f); } catch { blob = null; }
    if (!blob) { setBusy(''); setErr(t('This image could not be opened. Please try a different photo or a screenshot.', 'تعذر فتح هذه الصورة، برجاء تجربة صورة أخرى أو لقطة شاشة.')); return; }
    if (blob.size > IMG_MAX_BYTES) { setBusy(''); setErr(t('This image is still too large after resizing.', 'الصورة ما زالت كبيرة بعد تصغيرها.')); return; }
    setBusy(t('Uploading image…', 'جارٍ رفع الصورة…'));
    const path = await upload(blob, 'jpg', 'image/jpeg');
    if (path) await send({ kind: 'image', file_path: path });
    setBusy('');
  }

  async function startRec() {
    setErr('');
    const type = pickAudioType();
    if (type === null || !navigator.mediaDevices?.getUserMedia) { setErr(t('This browser cannot record audio. Please use Chrome or Safari.', 'هذا المتصفح لا يدعم التسجيل الصوتي، برجاء استخدام Chrome أو Safari.')); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setErr(t('Please allow microphone access to record.', 'برجاء السماح باستخدام الميكروفون للتسجيل.')); return; }
    const m = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
    chunks.current = []; cancelled.current = false;
    m.ondataavailable = (ev) => { if (ev.data?.size) chunks.current.push(ev.data); };
    m.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      clearInterval(timer.current);
      const seconds = Math.min(VOICE_MAX_SEC, Math.round((Date.now() - startedAt.current) / 1000));
      setRec(null); setSec(0);
      if (cancelled.current || !chunks.current.length) return;
      const base = (m.mimeType || type || 'audio/webm').split(';')[0];
      const blob = new Blob(chunks.current, { type: base });
      if (blob.size > VOICE_MAX_BYTES) { setErr(t('This voice note is too large.', 'الرسالة الصوتية كبيرة جدًا.')); return; }
      setBusy(t('Uploading voice note…', 'جارٍ رفع الرسالة الصوتية…'));
      const ext = base.includes('mp4') ? 'm4a' : base.includes('ogg') ? 'ogg' : 'webm';
      const path = await upload(blob, ext, base);
      if (path) await send({ kind: 'voice', file_path: path, duration: seconds });
      setBusy('');
    };
    mr.current = m;
    startedAt.current = Date.now();
    m.start(1000);
    setRec({ started: startedAt.current }); setSec(0);
    timer.current = setInterval(() => {
      const s = Math.round((Date.now() - startedAt.current) / 1000);
      setSec(s);
      if (s >= VOICE_MAX_SEC && m.state === 'recording') m.stop();
    }, 500);
  }
  const stopRec = () => { if (mr.current?.state === 'recording') mr.current.stop(); };
  const cancelRec = () => { cancelled.current = true; stopRec(); };

  const mmss = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  return (
    <div className="composer">
      {err && <p className="err" style={{ margin: '0 0 6px' }}>{err}</p>}
      {busy && <p className="small mut" style={{ margin: '0 0 6px' }}>{busy}</p>}
      {rec ? (
        <div className="recbar">
          <span className="dot" aria-hidden="true" /> {t('Recording', 'جارٍ التسجيل')} <span dir="ltr">{mmss}</span> <small className="mut">{t('(max 2 min)', '(دقيقتان كحد أقصى)')}</small>
          <button type="button" className="btn sm" onClick={stopRec}>{t('Send', 'إرسال')}</button>
          <button type="button" className="btn sm del" onClick={cancelRec}>{t('Cancel', 'إلغاء')}</button>
        </div>
      ) : (
        <form onSubmit={onText} className="cbar">
          <label className="ibtn" aria-label={t('Send an image', 'إرسال صورة')} title={t('Image', 'صورة')}>
            📷<input type="file" accept="image/*" onChange={onPhoto} hidden disabled={!!busy} />
          </label>
          <button type="button" className="ibtn" onClick={startRec} disabled={!!busy} aria-label={t('Record a voice note', 'تسجيل رسالة صوتية')} title={t('Voice note', 'رسالة صوتية')}>🎤</button>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Type a message', 'اكتب رسالة')} dir="auto" rows={1} maxLength={2000} />
          <button className="btn sm" disabled={!!busy || !text.trim()}>{t('Send', 'إرسال')}</button>
        </form>
      )}
    </div>
  );
}
