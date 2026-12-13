import 'server-only';
import crypto from 'node:crypto';

const LIB = () => process.env.BUNNY_LIBRARY_ID;

// Bunny is optional. It is used only when all three keys are set.
export const bunnyEnabled = () => !!(process.env.BUNNY_LIBRARY_ID && process.env.BUNNY_API_KEY && process.env.BUNNY_TOKEN_KEY);

// Signed player link that expires (default 4h), so a copied link stops working
export function bunnyEmbedUrl(videoId, { seconds = 4 * 3600, startAt = 0 } = {}) {
  const expires = Math.floor(Date.now() / 1000) + seconds;
  const token = crypto.createHash('sha256').update(process.env.BUNNY_TOKEN_KEY + videoId + expires).digest('hex');
  const p = new URLSearchParams({ token, expires: String(expires), autoplay: 'false', preload: 'true', showSpeed: 'true', rememberPosition: 'true' });
  if (startAt) p.set('t', String(startAt));
  return `https://player.mediadelivery.net/embed/${LIB()}/${videoId}?${p}`;
}

// Teacher upload: create the video slot, then sign a resumable (TUS) upload that lasts 24h (6-hour files are big)
export async function bunnyCreateUpload(title) {
  const res = await fetch(`https://video.bunnycdn.com/library/${LIB()}/videos`, {
    method: 'POST',
    headers: { AccessKey: process.env.BUNNY_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ title: title || 'lesson' }),
  });
  if (!res.ok) throw new Error('Bunny: could not create video (' + res.status + ')');
  const v = await res.json();
  const expire = Math.floor(Date.now() / 1000) + 24 * 3600;
  const signature = crypto.createHash('sha256').update(LIB() + process.env.BUNNY_API_KEY + expire + v.guid).digest('hex');
  return { videoId: v.guid, libraryId: LIB(), expire, signature, endpoint: 'https://video.bunnycdn.com/tusupload' };
}

export async function bunnyVideoInfo(videoId) {
  const res = await fetch(`https://video.bunnycdn.com/library/${LIB()}/videos/${videoId}`, {
    headers: { AccessKey: process.env.BUNNY_API_KEY, Accept: 'application/json' }, cache: 'no-store',
  });
  if (!res.ok) return null;
  return res.json(); // status 4 = finished, length = seconds, height = resolution
}
