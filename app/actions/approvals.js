'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, getMe } from '@/lib/auth';
import { payloadForm } from '@/lib/requests';
import { setAccessByEmail, setOverride, setBlocked } from './staff';
import { saveFees, saveDiscount, setDeviceLimit, removeDevice, resetDevices } from './manage';

// kind -> [action, takes (previousState, formData)?]
const RUN = {
  setAccessByEmail: [setAccessByEmail, true],
  setOverride: [setOverride, false],
  setBlocked: [setBlocked, false],
  saveFees: [saveFees, true],
  saveDiscount: [saveDiscount, true],
  setDeviceLimit: [setDeviceLimit, false],
  removeDevice: [removeDevice, false],
  resetDevices: [resetDevices, true],
};

// The admin approves (the change runs now, with the admin's rights) or rejects an admin-team request
export async function decideRequest(fd) {
  const { sb, user } = await requireAdmin();
  const id = String(fd.get('id') || '');
  const approve = fd.get('decision') === 'approve';
  const note = String(fd.get('note') || '').trim().slice(0, 300) || null;
  const { data: r } = await sb.from('change_requests').select('*').eq('id', id).eq('status', 'pending').maybeSingle();
  if (!r) return;
  if (approve) {
    const run = RUN[r.kind];
    let res = null;
    if (!run) res = { error: 'Unknown change.' };
    else {
      try { res = run[1] ? await run[0](null, payloadForm(r.payload)) : await run[0](payloadForm(r.payload)); }
      catch (e) { if (!String(e?.digest || '').startsWith('NEXT_REDIRECT')) res = { error: 'Something went wrong.' }; }
    }
    if (res?.error) {
      await sb.from('change_requests').update({ note: ('Not applied: ' + res.error).slice(0, 300) }).eq('id', id);
      revalidatePath('/staff/approvals');
      return;
    }
  }
  await sb.from('change_requests').update({
    status: approve ? 'approved' : 'rejected', decided_by: user.id, decided_at: new Date().toISOString(), note,
  }).eq('id', id);
  revalidatePath('/staff', 'layout');
}

// the admin-team member takes back a request that is still waiting
export async function withdrawRequest(fd) {
  const { sb, profile } = await getMe();
  if (profile?.role !== 'manager') return;
  await sb.from('change_requests').delete().eq('id', String(fd.get('id') || '')).eq('status', 'pending');
  revalidatePath('/staff/approvals');
}
