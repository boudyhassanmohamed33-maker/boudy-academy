'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { notFound } from 'next/navigation';
import { getMe, requireAdmin } from '@/lib/auth';
import { pushTo } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { cairoToISO } from '@/lib/cairoTime';
import { getT } from '@/lib/lang';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);

// who may give tasks: the admin (to anyone, with money); a teacher (only to the scientific team of their own courses, without money);
// the admin team (to the scientific team and the admin team, without money; the admin is told each time)
async function taskGiver() {
  const me = await getMe();
  const role = me.profile?.role;
  if (!me.user || !me.profile || me.profile.blocked || !['admin', 'teacher', 'manager'].includes(role)) notFound();
  return { ...me, admin: role === 'admin', mgr: role === 'manager' };
}

const refresh = () => { revalidatePath('/staff/work'); revalidatePath('/staff/tasks'); revalidatePath('/staff/pay'); };

// The admin gives one team member a task: what to do, how to hand it in, from when / until when.
// Its amount is set later, after the task is done (task_set_amount), and only then added to the person's dues.
export async function createTask(_p, fd) {
  const { sb, user, profile, admin, mgr } = await taskGiver();
  const { t } = await getT();
  const assignee = str(fd, 'assignee', 60);
  const title = str(fd, 'title', 160);
  const details = str(fd, 'details', 2000);
  const proof = ['link', 'file', 'none'].includes(fd.get('proof')) ? String(fd.get('proof')) : 'link';
  const lesson = str(fd, 'lesson_id', 60);
  const field = ['pdf', 'video', 'solpdf'].includes(fd.get('lesson_field')) ? String(fd.get('lesson_field')) : null;
  const grant = fd.get('grant_kind') === 'signups' ? 'signups' : null;
  const startsTxt = str(fd, 'starts_at', 20), dueTxt = str(fd, 'due_at', 20);
  const starts = startsTxt ? cairoToISO(startsTxt) : new Date().toISOString();
  const due = dueTxt ? cairoToISO(dueTxt) : null;
  if (!UUID.test(assignee)) return { error: t('Choose who does the task.', 'اختر عضو الفريق المكلّف بالمهمة.') };
  if (title.length < 2) return { error: t('Write the task title.', 'اكتب عنوان المهمة.') };
  if (!starts || (dueTxt && !due)) return { error: t('Check the dates.', 'راجع التواريخ.') };
  if (due && new Date(due) <= new Date(starts)) return { error: t('The end must be after the start.', 'يجب أن يكون الموعد النهائي بعد البداية.') };
  if (mgr) {
    const { data: okM } = await sb.rpc('manager_can_target', { p_staff: assignee });
    if (!okM) return { error: t('You can give tasks only to the scientific team and the admin team, not to yourself.', 'يمكنك إسناد المهام للتيم العلمي والتيم الإداري فقط، وليس لنفسك.') };
    if (grant) return { error: t('Not allowed.', 'غير مسموح.') };
  } else if (!admin) {
    const { data: okP } = await sb.rpc('teacher_can_task', { p_assignee: assignee });
    if (!okP) return { error: t('You can give tasks only to the scientific team of your own courses.', 'يمكنك إسناد المهام للتيم العلمي في موادك فقط.') };
    if (grant) return { error: t('Not allowed.', 'غير مسموح.') };
  }
  const { data: who } = admin ? await sb.from('profiles').select('id, role, full_name, blocked, removed_at').eq('id', assignee).maybeSingle() : { data: { role: 'assistant' } };
  if (!who || who.blocked || who.removed_at || !['teacher', 'assistant', 'manager', 'admin'].includes(who.role)) {
    return { error: t('This person is not an active team member.', 'هذا الشخص ليس عضوًا نشطًا في الفريق.') };
  }
  if (grant && who.role !== 'manager') return { error: t('Following sign-ups can be given to the admin team only.', 'متابعة التسجيلات تُسند لعضو في التيم الإداري فقط.') };
  if (grant && !due) return { error: t('Set an end date for following sign-ups.', 'حدد موعد انتهاء لمتابعة التسجيلات.') };
  let lesson_id = null, lesson_field = null;
  if (lesson) {
    if (!UUID.test(lesson)) return { error: t('Unknown lecture.', 'محاضرة غير معروفة.') };
    const { data: l } = await sb.from('lessons').select('id').eq('id', lesson).maybeSingle();
    if (!l) return { error: t('Unknown lecture.', 'محاضرة غير معروفة.') };
    lesson_id = l.id;
    // a link task on a lecture saves the link on that lecture when the person presses Done
    // (an admin-team task only points at the lecture; it never changes it)
    lesson_field = proof === 'link' && !mgr ? field : null;
  }
  const { data, error } = await sb.from('staff_tasks').insert({
    assignee, title, details: details || null, proof: grant ? 'none' : proof, lesson_id, lesson_field, grant_kind: grant,
    starts_at: starts, due_at: due, amount: 0, amount_pending: admin, created_by: user.id,
  }).select('id').single();
  if (error) return { error: t('Could not save the task: ', 'تعذر حفظ المهمة: ') + error.message };
  after(() => pushTo([assignee], { title: 'مهمة جديدة · New task', body: title.slice(0, 140), url: '/staff/tasks', tag: `task-${data.id}` }));
  // a task from the admin team: the admin gets a notification on the phone too (the home page alert is written by the database)
  if (mgr) after(async () => {
    const ad = supabaseAdmin();
    const [{ data: boss }, { data: to }] = await Promise.all([
      ad.from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5),
      ad.from('profiles').select('full_name, email').eq('id', assignee).maybeSingle(),
    ]);
    const by = profile.full_name || profile.email || '';
    await pushTo((boss || []).map((b) => b.id), { title: 'مهمة من التيم الإداري · Admin team task', body: `${by} ← ${to?.full_name || to?.email || ''}: ${title}`.slice(0, 160), url: `/staff/work?who=${assignee}`, tag: `mtask-${data.id}` });
  });
  refresh();
  return { ok: t('Task assigned.', 'تم إسناد المهمة.'), reset: true };
}

// the admin removes a task that is not finished yet
export async function deleteTask(fd) {
  const { sb } = await taskGiver();
  const id = str(fd, 'id', 60);
  if (!UUID.test(id)) return;
  await sb.from('staff_tasks').delete().eq('id', id).in('status', ['open', 'returned']);
  refresh();
}

// the admin changes the title or the details of a task that is not finished yet (also one the admin team gave)
export async function editTask(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const id = str(fd, 'id', 60);
  const title = str(fd, 'title', 160);
  const details = str(fd, 'details', 2000);
  if (!UUID.test(id)) return { error: t('Unknown task.', 'مهمة غير معروفة.') };
  if (title.length < 2) return { error: t('Write the task title.', 'اكتب عنوان المهمة.') };
  const { data, error } = await sb.from('staff_tasks').update({ title, details: details || null }).eq('id', id).in('status', ['open', 'returned']).select('id');
  if (error || !data?.length) return { error: t('Could not save.', 'تعذر الحفظ.') };
  refresh();
  return { ok: t('Saved.', 'تم الحفظ.') };
}

// the admin moves the end date of a task that is not finished yet (e.g. one more week of following sign-ups)
export async function moveTaskDue(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const id = str(fd, 'id', 60);
  const dueTxt = str(fd, 'due_at', 20);
  const due = dueTxt ? cairoToISO(dueTxt) : null;
  if (!UUID.test(id) || (dueTxt && !due)) return { error: t('Check the date.', 'راجع التاريخ.') };
  const { data: tk } = await sb.from('staff_tasks').select('starts_at, status, grant_kind').eq('id', id).maybeSingle();
  if (!tk || !['open', 'returned'].includes(tk.status)) return { error: t('This task is already finished.', 'هذه المهمة انتهت بالفعل.') };
  if (due && new Date(due) <= new Date(tk.starts_at)) return { error: t('The end must be after the start.', 'يجب أن يكون الموعد النهائي بعد البداية.') };
  if (tk.grant_kind && !due) return { error: t('Set an end date for following sign-ups.', 'حدد موعد انتهاء لمتابعة التسجيلات.') };
  const { error } = await sb.from('staff_tasks').update({ due_at: due }).eq('id', id);
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  refresh();
  return { ok: t('Saved.', 'تم الحفظ.') };
}

// "Done": the database checks the link or the uploaded file, records on time / late and adds the amount
export async function finishTask(id, url, path, name) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked) return { error: 'not allowed' };
  if (!UUID.test(String(id || ''))) return { error: 'not found' };
  const { data, error } = await sb.rpc('task_done', { p_id: id, p_url: url || null, p_path: path || null, p_name: name || null });
  if (error) {
    const m = String(error.message || '');
    return { error: m.includes('bad link') ? 'link' : m.includes('no file') ? 'file' : m.includes('already') ? 'done' : 'failed' };
  }
  after(async () => {
    const ad = supabaseAdmin();
    const [{ data: boss }, { data: tk }] = await Promise.all([
      ad.from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5),
      ad.from('staff_tasks').select('created_by').eq('id', id).maybeSingle(),
    ]);
    const to = new Set((boss || []).map((b) => b.id));
    if (tk?.created_by) to.add(tk.created_by);
    await pushTo([...to], { title: 'مهمة تمت · Task done', body: `${profile.full_name || ''}`.slice(0, 140), url: '/staff/work', tag: `task-${id}` });
  });
  refresh();
  return { ok: true, amount: Number(data || 0) };
}

// the admin accepts the work (setting its amount first if it has none yet; 0 is allowed),
// or sends it back with a note (an amount already added comes back off the balance)
export async function reviewTask(_p, fd) {
  const { sb } = await taskGiver();
  const { t } = await getT();
  const id = str(fd, 'id', 60);
  const ok = fd.get('ok') === '1';
  const note = str(fd, 'note', 500);
  if (!UUID.test(id)) return { error: t('Unknown task.', 'مهمة غير معروفة.') };
  if (!ok && !note) return { error: t('Write what needs fixing.', 'اكتب المطلوب تعديله.') };
  const { data: tk } = await sb.from('staff_tasks').select('assignee, title, amount_pending').eq('id', id).maybeSingle();
  let added = 0;
  if (ok && tk?.amount_pending) {
    const raw = str(fd, 'amount', 12).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const amount = Math.round(Number(raw) * 100) / 100;
    if (raw === '' || !Number.isFinite(amount) || amount < 0 || amount > 100000) return { error: t('Write the amount for this task (0 or more).', 'اكتب مبلغ المهمة (0 أو أكثر).') };
    const { error: e1 } = await sb.rpc('task_set_amount', { p_id: id, p_amount: amount });
    if (e1 && !String(e1.message || '').includes('already set')) return { error: t('Could not save the amount.', 'تعذر حفظ المبلغ.') };
    if (!e1) added = amount;
  }
  const { error } = await sb.rpc('task_review', { p_id: id, p_ok: ok, p_note: note || null });
  if (error) return { error: t('Could not save the review.', 'تعذر حفظ المراجعة.') };
  if (tk && added > 0) after(() => pushTo([tk.assignee], { title: 'أُضيف مبلغ مهمة · Task amount added', body: `${String(tk.title || '').slice(0, 120)} · ${added} ج.م`, url: '/staff/tasks', tag: `task-${id}` }));
  if (tk && !ok) after(() => pushTo([tk.assignee], { title: 'مهمة تحتاج تعديل · Task sent back', body: String(tk.title || '').slice(0, 140), url: '/staff/tasks', tag: `task-${id}` }));
  refresh();
  return { ok: ok ? t('Accepted.', 'تم القبول.') : t('Sent back for fixing.', 'أُعيدت للتعديل.') };
}
