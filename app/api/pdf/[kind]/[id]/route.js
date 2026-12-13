import { NextResponse } from 'next/server';
import { getMe } from '@/lib/auth';
import { checkDevice } from '@/lib/devices';
import { courseFile } from '@/lib/files';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const CHUNK = 1024 * 1024; // 1 MB per request (the free hosting answers at most 4.5 MB at a time)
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
  } else {
    // the server sent the whole file: read only up to the piece we need, then stop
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
  if (!total || !buf.length) return nf('The file could not be read.', 502);
  if (start === 0 && String.fromCharCode(...buf.subarray(0, 5)) !== '%PDF-') return nf('not-pdf', 502);

  const last = start + buf.length - 1;
  return new NextResponse(buf, {
    status: 206,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Range': `bytes ${start}-${last}/${total}`,
      'Content-Length': String(buf.length),
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}
