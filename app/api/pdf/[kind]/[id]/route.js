import { NextResponse } from 'next/server';
import { getMe } from '@/lib/auth';
import { checkDevice } from '@/lib/devices';
import { courseFile } from '@/lib/files';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const CHUNK = 1024 * 1024; // 1 MB per request (the free hosting answers at most 4.5 MB at a time)
// Some file hosts (often Google Drive) ignore "send me only this part" and send the whole file every time.
// Then every 1 MB piece would download the file from the start again, which made big PDFs crawl.
// For those, the whole file is kept in this server's memory for a few minutes and the pieces come from there.
// (Each request is still checked: signed in, allowed device, allowed file.)
const KEEP_MS = 10 * 60 * 1000, KEEP_MAX = 60 * 1024 * 1024, KEEP_ALL = 160 * 1024 * 1024;
const kept = globalThis.__baPdfKeep ??= new Map(); // key -> { at, size, bytes }
function keep(key, bytes) {
  const now = Date.now();
  for (const [k, v] of kept) if (now - v.at > KEEP_MS) kept.delete(k);
  let sum = [...kept.values()].reduce((n, v) => n + v.size, 0);
  for (const [k, v] of kept) { if (sum + bytes.length <= KEEP_ALL) break; kept.delete(k); sum -= v.size; }
  kept.set(key, { at: now, size: bytes.length, bytes });
}
async function readAll(body, limit) {
  const reader = body.getReader();
  const parts = []; let got = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (got > limit) { reader.cancel().catch(() => {}); return null; }
  }
  const all = new Uint8Array(got); let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}
const piece = (buf, start, end, total) => new NextResponse(buf, {
  status: 206,
  headers: {
    'Content-Type': 'application/octet-stream',
    'Content-Range': `bytes ${start}-${start + buf.length - 1}/${total}`,
    'Content-Length': String(buf.length),
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex',
  },
});

const nf = (msg = 'Not found', status = 404) => new NextResponse(msg, { status, headers: { 'Cache-Control': 'no-store' } });

// Pieces of a course PDF for the in-site reader only. Never the whole file in one answer, never as a download,
// and only for someone who may open it, on one of their allowed devices.
export async function GET(req, { params }) {
  const { kind, id } = await params;
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked) return nf();
  if (profile.role === 'student' && (await checkDevice(sb, profile)) !== 'ok') return nf();
  const f = await courseFile(kind, id, user.id);
  if (!f.ok) return nf();

  const m = /^bytes=(\d{1,12})-(\d{0,12})$/.exec(req.headers.get('range') || '');
  if (!m) return nf('Open this file from the course page.', 400);
  const start = Number(m[1]);
  const end = Math.min(m[2] ? Number(m[2]) : start + CHUNK - 1, start + CHUNK - 1);
  if (end < start) return nf('Bad range', 416);

  const key = `${kind}:${id}`;
  const k = kept.get(key);
  if (k && Date.now() - k.at < KEEP_MS) {
    if (start >= k.bytes.length) return nf('Bad range', 416);
    return piece(k.bytes.subarray(start, Math.min(end + 1, k.bytes.length)), start, end, k.bytes.length);
  }

  let url;
  if (f.driveId) url = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(f.driveId)}&export=download&confirm=t`;
  else {
    const { data, error } = await supabaseAdmin().storage.from(f.bucket).createSignedUrl(f.path, 60);
    if (error || !data?.signedUrl) return nf();
    url = data.signedUrl;
  }

  let up;
  try {
    up = await fetch(url, { headers: { Range: `bytes=${start}-${end}` }, redirect: 'follow', cache: 'no-store' });
  } catch { return nf('The file could not be reached.', 502); }
  if (!up.ok) return nf(up.status === 416 ? 'Bad range' : 'The file could not be reached.', up.status === 416 ? 416 : 502);
  if ((up.headers.get('content-type') || '').includes('text/html')) {
    up.body?.cancel?.();
    // Google Drive answers with a web page when the file is not shared as "Anyone with the link"
    return nf('not-shared', 502);
  }

  let total = 0, buf;
  if (up.status === 206) {
    total = Number((up.headers.get('content-range') || '').split('/')[1]) || 0;
    buf = new Uint8Array(await up.arrayBuffer()).subarray(0, end - start + 1);
  } else if (Number(up.headers.get('content-length') || 0) <= KEEP_MAX) {
    // the host sent the whole file: keep it here so the next pieces don't download it again
    const all = await readAll(up.body, KEEP_MAX);
    if (all?.length) {
      if (String.fromCharCode(...all.subarray(0, 5)) === '%PDF-') keep(key, all);
      total = all.length;
      buf = all.subarray(start, Math.min(end + 1, all.length));
    }
  } else {
    // a very big file sent whole: read only up to the piece we need, then stop
    total = Number(up.headers.get('content-length')) || 0;
    const want = end + 1;
    const reader = up.body.getReader();
    const parts = []; let got = 0;
    while (got < want) {
      const { value, done } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
    }
    reader.cancel().catch(() => {});
    const all = new Uint8Array(got); let o = 0;
    for (const p of parts) { all.set(p, o); o += p.length; }
    if (!total && got < want) total = got; // reached the end of a file whose size was not given
    buf = all.subarray(start, Math.min(want, got));
  }
  if (!total || !buf?.length) return nf('The file could not be read.', 502);
  if (start === 0 && String.fromCharCode(...buf.subarray(0, 5)) !== '%PDF-') return nf('not-pdf', 502);

  return piece(buf, start, end, total);
}
