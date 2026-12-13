import 'server-only';
import { cookies, headers } from 'next/headers';

export const DEVICE_COOKIE = 'ba_dev';

// "Chrome on Android", "Safari on iPhone", ... (only a name for the list; not used for any check)
export function deviceLabel(ua) {
  const s = String(ua || '');
  const os = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android'
    : /Windows/.test(s) ? 'Windows' : /Mac OS X|Macintosh/.test(s) ? 'Mac' : /CrOS/.test(s) ? 'Chromebook' : /Linux/.test(s) ? 'Linux' : 'device';
  const br = /Edg\//.test(s) ? 'Edge' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /OPR\/|Opera/.test(s) ? 'Opera'
    : /Firefox\/|FxiOS/.test(s) ? 'Firefox' : /Chrome\/|CriOS/.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : 'Browser';
  return `${br} on ${os}`;
}

// Students only: is this browser one of the student's allowed devices?
// 'ok' | 'limit' (already on the most devices allowed) | 'removed' (the admin removed this device)
export async function checkDevice(sb, profile) {
  if (!profile || profile.role !== 'student' || profile.blocked) return 'ok';
  const dev = (await cookies()).get(DEVICE_COOKIE)?.value || '';
  const ua = (await headers()).get('user-agent') || '';
  const { data, error } = await sb.rpc('register_device', { p_device: dev, p_label: deviceLabel(ua) });
  if (error) return 'ok'; // never lock everyone out if the check itself fails
  return data || 'ok';
}
