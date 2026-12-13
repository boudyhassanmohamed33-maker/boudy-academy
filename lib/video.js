// Works on both server and browser: understands YouTube and Google Drive links.
const YT = /^[A-Za-z0-9_-]{11}$/;
export function parseVideoUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let u;
  try { u = new URL(s.startsWith('http') ? s : 'https://' + s); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') {
    const id = u.pathname.split('/')[1];
    return YT.test(id || '') ? { provider: 'youtube', id } : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    const v = u.searchParams.get('v');
    if (v && YT.test(v)) return { provider: 'youtube', id: v };
    const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/);
    return m ? { provider: 'youtube', id: m[1] } : null;
  }
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const m = u.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{20,})/);
    const id = m ? m[1] : u.searchParams.get('id');
    return id && /^[A-Za-z0-9_-]{20,}$/.test(id) ? { provider: 'drive', id } : null;
  }
  return null;
}

// api: let the page hear play / pause from the YouTube player (for watch counts); origin = this site's address
export function embedUrl(v, startAt = 0, { api = false, origin = '' } = {}) {
  if (v.provider === 'youtube') {
    const p = new URLSearchParams({ rel: '0', modestbranding: '1', playsinline: '1', iv_load_policy: '3', disablekb: '0' });
    if (startAt) p.set('start', String(startAt));
    if (api) { p.set('enablejsapi', '1'); if (origin) p.set('origin', origin); }
    return `https://www.youtube-nocookie.com/embed/${v.id}?${p}`;
  }
  if (v.provider === 'drive') return `https://drive.google.com/file/d/${v.id}/preview`;
  return null;
}

export const thumbUrl = (v) => (v?.provider === 'youtube' ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` : null);
export const PROVIDER_NAME = { youtube: 'YouTube', drive: 'Google Drive' };

// A Google Drive file link (PDF, book, question bank). Returns the file id or null.
export function parseDriveFile(raw) {
  const v = parseVideoUrl(raw);
  if (v?.provider === 'drive') return v.id;
  const s = String(raw || '').trim();
  try {
    const u = new URL(s.startsWith('http') ? s : 'https://' + s);
    if (u.hostname !== 'docs.google.com') return null;
    const m = u.pathname.match(/^\/(?:document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]{20,})/);
    return m ? m[1] : null;
  } catch { return null; }
}
// always rebuilt from the id, never the pasted text
export const driveFileUrl = (id) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
