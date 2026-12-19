'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, requireStaff } from '@/lib/auth';
import { managerRequest } from '@/lib/requests';
import { parseVideoUrl, parseDriveFile, driveFileUrl } from '@/lib/video';
import { after } from 'next/server';
import { pushTo } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { MGR_PERMS } from '@/lib/mgr';
import { getT } from '@/lib/lang';

const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);
const money = (fd, k) => { const n = Number(String(fd.get(k) ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : 0; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------- fees per student per course (display only: the site takes no money) ----------
export async function saveFees(_p, fd) {
  const asked = await managerRequest('saveFees', fd);
  if (asked) return asked;
  const { sb, user } = await requireAdmin();
  const student_id = str(fd, 'student_id', 60), subject_id = str(fd, 'subject_id', 60);
  if (!UUID.test(student_id) || !UUID.test(subject_id)) return { error: 'Choose a course.' };
  const total = money(fd, 'total'), paid = money(fd, 'paid');
  if (fd.get('clear') === '1') {
    await sb.from('student_course_payments').delete().eq('student_id', student_id).eq('subject_id', subject_id);
  } else {
    const { error } = await sb.from('student_course_payments').upsert({
      student_id, subject_id, total, paid, note: str(fd, 'note', 200) || null, updated_by: user.id, updated_at: new Date().toISOString(),
    });
    if (error) return { error: 'Could not save: ' + error.message };
  }
  revalidatePath('/staff/students');
  return { ok: 'Saved.' };
}

// ---------- course discount (old price crossed out) ----------
export async function saveDiscount(_p, fd) {
  const asked = await managerRequest('saveDiscount', fd);
  if (asked) return asked;
  const { sb } = await requireAdmin();
  const id = str(fd, 'subject_id', 60);
  const on = fd.get('discount_on') === 'on';
  const price = str(fd, 'discount_price', 12) ? money(fd, 'discount_price') : null;
  const { data: s } = await sb.from('subjects').select('month_price').eq('id', id).maybeSingle();
  if (!s) return { error: 'Course not found.' };
  if (on && !(price !== null && price < Number(s.month_price))) return { error: 'The discounted price must be lower than the course price.' };
  const { error } = await sb.from('subjects').update({ discount_on: on, discount_price: price }).eq('id', id);
  if (error) return { error: 'Could not save: ' + error.message };
  revalidatePath('/staff', 'layout');
  revalidatePath('/subjects', 'layout');
  return { ok: on ? 'Discount is on.' : 'Discount is off.' };
}

// ---------- devices ----------
export async function setDeviceLimit(fd) {
  if (await managerRequest('setDeviceLimit', fd)) return;
  const { sb } = await requireAdmin();
  const n = Math.min(10, Math.max(1, Math.round(Number(fd.get('max_devices')) || 2)));
  await sb.from('profiles').update({ max_devices: n }).eq('id', str(fd, 'student_id', 60)).eq('role', 'student');
  revalidatePath('/staff/students');
}

// remove = sign that device out and keep it out; forget = delete it from the list (it may sign in again if there is room)
export async function removeDevice(fd) {
  if (await managerRequest('removeDevice', fd)) return;
  const { sb } = await requireAdmin();
  const id = str(fd, 'id', 60), student_id = str(fd, 'student_id', 60);
  if (fd.get('mode') === 'forget') await sb.from('student_devices').delete().eq('id', id).eq('student_id', student_id);
  else await sb.from('student_devices').update({ revoked: true }).eq('id', id).eq('student_id', student_id);
  revalidatePath('/staff/students');
}

// reset = clear every device of this student and end their sign-ins, so they sign in again fresh (admin; the admin team sends a request)
export async function resetDevices(_p, fd) {
  const asked = await managerRequest('resetDevices', fd);
  if (asked) return asked;
  const { t } = await getT();
  const { sb } = await requireAdmin();
  const student_id = str(fd, 'student_id', 60);
  if (!UUID.test(student_id)) return { error: t('Student not found.', 'الطالب غير موجود.') };
  const { data, error } = await sb.rpc('reset_devices', { p_student: student_id });
  if (error) return { error: t('Could not reset the devices. Please try again.', 'تعذرت إعادة ضبط الأجهزة. حاول مرة أخرى.') };
  revalidatePath('/staff/students');
  revalidatePath('/staff/accounts');
  const n = Number(data?.devices) || 0;
  return { ok: data?.signed_out
    ? t(`Done: ${n} device(s) cleared and the student was signed out everywhere. They can sign in again now.`, `تم: مُسح ${n} جهاز وخرج الطالب من كل الأجهزة. يمكنه تسجيل الدخول من جديد الآن.`)
    : t(`Done: ${n} device(s) cleared. They can sign in again now.`, `تم: مُسح ${n} جهاز. يمكنه تسجيل الدخول من جديد الآن.`) };
}

export async function markAlertsSeen() {
  const { sb } = await requireAdmin();
  await sb.from('admin_alerts').update({ seen: true }).eq('seen', false);
  revalidatePath('/staff');
}

// ---------- what each assistant may do (admin) ----------
export async function savePermissions(fd) {
  const { sb } = await requireAdmin();
  const staff_id = str(fd, 'staff_id', 60);
  const { data: t } = await sb.from('profiles').select('role').eq('id', staff_id).maybeSingle();
  if (t?.role !== 'assistant') return;
  await sb.from('staff_permissions').upsert({
    staff_id, can_upload_pdf: fd.get('can_upload_pdf') === 'on', can_grade: fd.get('can_grade') === 'on',
    can_upload_video: fd.get('can_upload_video') === 'on', updated_at: new Date().toISOString(),
  });
  revalidatePath('/staff/team');
}

// ---------- the admin opens or closes each part for an admin assistant (what is off disappears from his menu) ----------
export async function saveManagerPerms(fd) {
  const { sb } = await requireAdmin();
  const staff_id = str(fd, 'staff_id', 60);
  const { data: who } = await sb.from('profiles').select('role').eq('id', staff_id).maybeSingle();
  if (who?.role !== 'manager') return;
  const perms = Object.fromEntries(MGR_PERMS.map((p) => [p.key, fd.get(`p_${p.key}`) === 'on']));
  await sb.from('manager_perms').upsert({ staff_id, perms, updated_at: new Date().toISOString() });
  revalidatePath('/staff/team');
  revalidatePath('/staff', 'layout');
}

// the admin gives the admin assistant his one view of every lesson again
export async function resetManagerLessons(fd) {
  const { sb } = await requireAdmin();
  const staff_id = str(fd, 'staff_id', 60);
  if (!/^[0-9a-f-]{36}$/i.test(staff_id)) return;
  await sb.rpc('manager_lesson_reset', { p_staff: staff_id });
  revalidatePath('/staff/team');
}

// ---------- an assistant with the switch on: lesson PDF (Google Drive) or homework solution video (YouTube) ----------
export async function setLessonLink(_p, fd) {
  const { sb, profile } = await requireStaff();
  const lesson = str(fd, 'lesson_id', 60);
  const f0 = fd.get('field');
  const field = f0 === 'video' ? 'video' : f0 === 'solpdf' ? 'solpdf' : 'pdf';
  const raw = str(fd, 'url', 500);
  let url = null;
  if (raw) {
    if (field === 'video') {
      const v = parseVideoUrl(raw);
      if (v?.provider !== 'youtube') return { error: 'Paste a YouTube link (upload the video to YouTube as Unlisted first).' };
      url = `https://youtu.be/${v.id}`;
    } else {
      const id = parseDriveFile(raw);
      if (!id) return { error: 'Paste a Google Drive file link (shared as "Anyone with the link").' };
      url = driveFileUrl(id);
    }
  }
  const { error } = await sb.rpc('set_lesson_link', { p_lesson: lesson, p_field: field, p_url: url });
  if (error) return { error: 'Not saved: this is not switched on for you in this course.' };
  revalidatePath('/staff/tasks');
  revalidatePath('/staff/uploads');
  if (url && profile.role === 'assistant') {
    after(async () => {
      const ad = supabaseAdmin();
      const { data: boss } = await ad.from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5);
      const what = field === 'video' ? 'Solution video · فيديو حل' : field === 'solpdf' ? 'Solution PDF · PDF حل' : 'Lecture PDF · PDF محاضرة';
      await pushTo((boss || []).map((b) => b.id), { title: 'رفع جديد للمراجعة · New upload to review', body: `${profile.full_name || ''} · ${what}`, url: '/staff/uploads', tag: 'uploads' });
    });
  }
  return { ok: url ? 'Saved. Students with access see it now. The admin reviews it and may add a bonus.' : 'Removed.' };
}

// ---------- the admin reviews a science assistant's upload and writes a bonus (or none) ----------
export async function decideUpload(_p, fd) {
  const { sb } = await requireAdmin();
  const id = str(fd, 'id', 60);
  if (!UUID.test(id)) return { error: 'Not found.' };
  const noBonus = fd.get('choice') === 'none';
  const amount = noBonus ? 0 : Number(String(fd.get('amount') ?? '').replace(/[^\d.]/g, ''));
  if (!noBonus && (!Number.isFinite(amount) || amount <= 0 || amount > 100000)) return { error: 'Write the bonus amount (a number above 0), or press No bonus.' };
  const note = str(fd, 'note', 300) || null;
  const { error } = await sb.rpc('reward_upload', { p_id: id, p_amount: Math.round(amount * 100) / 100, p_note: note });
  if (error) return { error: /already/.test(error.message) ? 'This upload was already decided.' : 'Not saved: ' + error.message };
  const { data: row } = await sb.from('assistant_uploads').select('staff_id').eq('id', id).maybeSingle();
  if (row?.staff_id) {
    after(() => pushTo([row.staff_id], noBonus
      ? { title: 'مراجعة الرفع · Upload reviewed', body: 'Reviewed, no bonus this time · تمت المراجعة بدون مكافأة', url: '/staff/tasks', tag: 'uploads' }
      : { title: 'مكافأة جديدة · New bonus', body: `+${amount} · ${note || ''}`, url: '/staff/tasks', tag: 'uploads' }));
  }
  revalidatePath('/staff/uploads');
  revalidatePath('/staff/pay');
  revalidatePath('/staff/tasks');
  return { ok: noBonus ? 'Saved: no bonus.' : `Saved: bonus ${amount} added to the team member's pay.` };
}

// ---------- support numbers shown to students (admin) ----------
export async function addSupport(_p, fd) {
  const { sb } = await requireAdmin();
  const k = fd.get('kind');
  const kind = ['phone', 'instapay', 'wallet'].includes(k) ? k : 'whatsapp';
  let number;
  if (kind === 'instapay') {
    // round 31: an InstaPay payment link (https://…), an InstaPay address (name@instapay) or a phone number
    number = String(fd.get('number') ?? '').trim();
    if (number.length > 300) return { error: 'The InstaPay link is too long (300 characters at most). · رابط إنستاباي أطول من 300 حرف.' };
    let good = /^https:\/\/[^\s]+$/i.test(number);
    if (good) { try { good = new URL(number).protocol === 'https:'; } catch { good = false; } }
    if (!good && /^[A-Za-z0-9._-]{2,64}@instapay$/i.test(number)) good = true;
    if (!good && /^\+?[0-9 ]{6,20}$/.test(number)) good = true;
    if (!good) return { error: 'Paste the full InstaPay link (starting with https://) or an address like name@instapay. · الصق رابط إنستاباي كاملًا (يبدأ بـ https://) أو اكتب عنوانًا مثل name@instapay.' };
  } else {
    number = str(fd, 'number', 24).replace(/[^\d+ ]/g, '');
    if (!/^\+?[0-9 ]{6,20}$/.test(number)) return { error: 'Enter a phone number (digits only, e.g. 01012345678). · اكتب رقم هاتف بالأرقام فقط، مثل 01012345678.' };
  }
  const { error } = await sb.from('support_contacts').insert({ kind, number, label: str(fd, 'label', 60) || null, position: Math.round(Number(fd.get('position')) || 0) });
  if (error) return { error: /check/i.test(error.message) ? 'Could not save. Run the round 31 SQL file first. · تعذر الحفظ. شغّل ملف SQL الخاص بالتحديث 31 أولًا.' : 'Could not save: ' + error.message };
  for (const p of ['/staff/support', '/support', '/quest']) revalidatePath(p);
  return { ok: 'Added. · تمت الإضافة.' };
}
export async function deleteSupport(fd) {
  const { sb } = await requireAdmin();
  await sb.from('support_contacts').delete().eq('id', str(fd, 'id', 60));
  for (const p of ['/staff/support', '/support', '/quest']) revalidatePath(p);
}
