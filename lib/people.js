import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { normPhone, okPhone, okEmail, toEnDigits } from '@/lib/phone';
import { getMe } from '@/lib/auth';

// One way to name a person everywhere on the staff pages: their account code (BA + 6), their email,
// or their mobile number. Works for students, teachers and assistants alike.
const CODE = /^BA[0-9A-Z]{6}$/;

// Splits what was typed into tokens and sorts each one: { emails, codes, phones, bad }.
export function readTokens(raw, max = 200) {
  const emails = new Set(), codes = new Set(), phones = new Set(), bad = [];
  toEnDigits(raw).split(/[\s,;،]+/).map((x) => x.trim()).filter(Boolean).slice(0, max).forEach((x) => {
    if (x.includes('@')) { if (okEmail(x)) emails.add(x.toLowerCase()); else bad.push(x); return; }
    const up = x.toUpperCase();
    if (CODE.test(up)) { codes.add(up); return; }
    const p = normPhone(x);
    if (okPhone(p)) phones.add(p); else bad.push(x);
  });
  return { emails: [...emails], codes: [...codes], phones: [...phones], bad };
}

// Looks the tokens up with full rights (the caller has already checked who may act).
// roles: optional list to keep. Returns { found: [{id, email, phone, student_code, full_name, role, token}], missing: [token] }.
export async function findPeople(raw, { roles = null, max = 200, fields = '' } = {}) {
  const { emails, codes, phones, bad } = readTokens(raw, max);
  const cols = 'id, email, phone, student_code, full_name, role, removed_at, is_test, hidden' + (fields ? ', ' + fields : '');
  // round 31: the real admin team never finds test accounts (the admin and test accounts still do)
  const { profile: me } = await getMe();
  const hideTest = me?.role === 'manager' && !me.is_test;
  // round 32: a hidden student is found by the admin only
  const hideHidden = me?.role !== 'admin';
  const ad = supabaseAdmin();
  const runs = [];
  if (emails.length) runs.push(ad.from('profiles').select(cols).in('email', emails));
  if (codes.length) runs.push(ad.from('profiles').select(cols).in('student_code', codes));
  if (phones.length) runs.push(ad.from('profiles').select(cols).in('phone', phones));
  const res = await Promise.all(runs);
  if (res.some((r) => r.error)) return { error: true, found: [], missing: [] };
  const byId = new Map();
  res.forEach((r) => (r.data || []).forEach((p) => {
    if (roles && !roles.includes(p.role)) return;
    if (p.removed_at) return;
    if (hideTest && p.is_test) return;
    if (hideHidden && p.hidden) return;
    byId.set(p.id, p);
  }));
  const found = [...byId.values()];
  const has = (tok) => found.some((p) => (p.email || '').toLowerCase() === tok || p.student_code === tok || p.phone === tok);
  const missing = [...bad, ...[...emails, ...codes, ...phones].filter((tok) => !has(tok))];
  return { found, missing };
}

// One person from one typed value (code, email or mobile).
export async function findPerson(raw, opts = {}) {
  const first = String(raw || '').trim().split(/[\s,;،]+/)[0] || '';
  if (!first) return { person: null };
  const { found, error } = await findPeople(first, { ...opts, max: 1 });
  if (error) return { error: true, person: null };
  return { person: found.length === 1 ? found[0] : null };
}
