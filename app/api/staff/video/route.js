import { NextResponse } from 'next/server';
import { getMe } from '@/lib/auth';
import { bunnyCreateUpload, bunnyVideoInfo, bunnyEnabled } from '@/lib/bunny';

const staffOnly = async () => {
  const { profile } = await getMe();
  return bunnyEnabled() && profile && !profile.blocked && profile.role === 'admin';
};

// The admin asks for an upload slot (round 32: teachers add YouTube / Google Drive links only); gets a signed, resumable upload good for 24 hours
export async function POST(request) {
  if (!(await staffOnly())) return new NextResponse('Not found', { status: 404 });
  const { title } = await request.json().catch(() => ({}));
  try {
    return NextResponse.json(await bunnyCreateUpload(String(title || 'lesson').slice(0, 150)));
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 502 });
  }
}

// Processing state of an uploaded video (Bunny status 4 = ready)
export async function GET(request) {
  if (!(await staffOnly())) return new NextResponse('Not found', { status: 404 });
  const id = new URL(request.url).searchParams.get('id');
  const v = id ? await bunnyVideoInfo(id) : null;
  if (!v) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json({ status: v.status, length: v.length, height: v.height, progress: v.encodeProgress });
}
