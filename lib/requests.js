import 'server-only';
import { revalidatePath } from 'next/cache';
import { getMe } from './auth';
import { isManager } from './roles';
import { supabaseAdmin } from './supabase/admin';

// The admin team (role "manager") sees everything but changes nothing directly:
// each change they make is saved here as a request, and runs only when the admin approves it.
export const REQUEST_KINDS = {
  setAccessByEmail: 'Open or lock courses by email',
  setOverride: "Change a student's access",
  setBlocked: 'Ban or lift a ban',
  saveFees: 'Record fees paid',
  saveDiscount: 'Course discount',
  setDeviceLimit: 'Device limit',
  removeDevice: 'Remove a device',
  resetDevices: 'Reset all devices',
};

// kinds older requests may still carry, but the admin team can no longer send
export const MONEY_KINDS = new Set(['saveFees']);

function payloadOf(fd) {
  const o = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith('$') || typeof v !== 'string' || !/^[a-z_]{1,40}$/.test(k)) continue;
    (o[k] ??= []).push(v.slice(0, 4000));
  }
  return o;
}
const one = (p, k) => (p[k] || [])[0] || '';

async function describe(kind, p) {
  const ad = supabaseAdmin();
  const student = async (id) => {
    if (!/^[0-9a-f-]{36}$/.test(id)) return 'a student';
    const { data } = await ad.from('profiles').select('full_name, student_code, email').eq('id', id).maybeSingle();
    return data ? `${data.full_name || data.email} (${data.student_code})` : 'a student';
  };
  const course = async (id) => {
    if (!/^[0-9a-f-]{36}$/.test(id)) return 'a course';
    const { data } = await ad.from('subjects').select('name, universities(name, kind)').eq('id', id).maybeSingle();
    return data ? `${data.name} (${data.universities?.kind === 'school' ? 'Thanaweya Amma' : data.universities?.name || ''})` : 'a course';
  };
  switch (kind) {
    case 'setAccessByEmail': {
      const emails = one(p, 'emails').split(/[\s,;،]+/).filter(Boolean);
      const scope = { some: `${(p.lesson_id || []).length} chosen lecture(s)`, all: 'all lectures' }[one(p, 'scope')] || 'the course';
      return `${one(p, 'action') === 'lock' ? 'Lock' : 'Open'} ${scope} of ${await course(one(p, 'subject_id'))} for ${emails.length} student(s): ${emails.slice(0, 6).join(', ')}${emails.length > 6 ? ' ...' : ''}`;
    }
    case 'setOverride': {
      const st = one(p, 'state') || 'default';
      let what = await course(one(p, 'subject_id'));
      if (one(p, 'lesson_id')) {
        const { data: l } = await ad.from('lessons').select('title').eq('id', one(p, 'lesson_id')).maybeSingle();
        what = `lecture "${l?.title || '?'}" in ${what}`;
      }
      return `Set ${what} to "${{ open: 'Open', all: 'All lessons', locked: 'Locked', '': 'Locked' }[st] ?? st}" for ${await student(one(p, 'student_id'))}`;
    }
    case 'setBlocked':
      return `${one(p, 'blocked') === 'true' ? 'Ban' : 'Lift the ban on'} ${await student(one(p, 'student_id'))}`;
    case 'saveFees':
      return `Fees for ${await student(one(p, 'student_id'))} in ${await course(one(p, 'subject_id'))}: total ${one(p, 'total') || 0}, paid ${one(p, 'paid') || 0}`;
    case 'saveDiscount':
      return one(p, 'discount_on') === 'on'
        ? `Discount on ${await course(one(p, 'subject_id'))}: new price ${one(p, 'discount_price')}`
        : `Remove the discount on ${await course(one(p, 'subject_id'))}`;
    case 'setDeviceLimit':
      return `Device limit for ${await student(one(p, 'student_id'))}: ${one(p, 'max_devices')}`;
    case 'removeDevice':
      return `${one(p, 'mode') === 'forget' ? 'Forget' : 'Remove'} a device of ${await student(one(p, 'student_id'))}`;
    case 'resetDevices':
      return `Reset all devices of ${await student(one(p, 'student_id'))} (they sign in again fresh)`;
    default:
      return kind;
  }
}

// Returns null for everyone except the admin team. For them it saves the request and returns a message.
export async function managerRequest(kind, fd) {
  const { sb, user, profile } = await getMe();
  if (!isManager(profile)) return null;
  // money is the admin's alone: the admin team can't even ask to change student fees
  if (!REQUEST_KINDS[kind] || MONEY_KINDS.has(kind)) return { error: 'This change is for the admin only.' };
  const payload = payloadOf(fd);
  const summary = (await describe(kind, payload)).slice(0, 600);
  const { error } = await sb.from('change_requests').insert({ requested_by: user.id, kind, payload, summary });
  if (error) return { error: 'Could not send the request. Please try again.' };
  revalidatePath('/staff', 'layout');
  return { ok: 'Sent to the admin for approval. Nothing changes until the admin approves it.', pending: true };
}

export const payloadForm = (payload) => {
  const f = new FormData();
  for (const [k, vs] of Object.entries(payload || {})) for (const v of [].concat(vs)) f.append(k, String(v));
  return f;
};
