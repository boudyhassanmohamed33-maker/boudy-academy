'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { isStaff } from '@/lib/roles';

const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);

// Student starts a new named chat in a subject that is opened for them (checked again in the database)
export async function createChat(_p, fd) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked) redirect('/login');
  if (profile.role !== 'student') return { error: 'الشات للطلبة بس.' };
  const subject_id = str(fd, 'subject_id', 60);
  const title = str(fd, 'title', 80);
  if (!subject_id) return { error: 'اختار المادة.' };
  if (!title) return { error: 'سمّي الشات، مثلًا: المحاضرة 1.' };
  const { data, error } = await sb.from('chats').insert({ student_id: user.id, subject_id, title }).select('id').single();
  if (error) {
    if (String(error.message).includes('too many')) return { error: 'عندك 10 شاتات مفتوحة. استنى لما فريقنا يقفل واحد منهم.' };
    return { error: 'مش هينفع تسأل في المادة دي دلوقتي. لازم المادة تكون مفتوحة لك.' };
  }
  revalidatePath('/ask');
  redirect(`/ask/${data.id}`);
}

// One message (text, photo or voice) from the student or from the team.
// Who is allowed to write, and on which side, is decided by the database, not by this form.
export async function sendMessage(_p, fd) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked) return { error: 'سجّل دخول الأول.' };
  const chat_id = str(fd, 'chat_id', 60);
  const kind = ['text', 'image', 'voice'].includes(fd.get('kind')) ? fd.get('kind') : 'text';
  const row = { chat_id, sender_id: user.id, kind };
  if (kind === 'text') {
    row.body = str(fd, 'body', 2000);
    if (!row.body) return { error: 'اكتب رسالتك.' };
  } else {
    const p = str(fd, 'file_path', 300);
    if (!p.startsWith(chat_id + '/') || p.includes('..')) return { error: 'الملف مش مقبول.' };
    row.file_path = p;
    if (kind === 'voice') row.duration_sec = Math.min(120, Math.max(0, Math.round(Number(fd.get('duration')) || 0)));
  }
  const { error } = await sb.from('chat_messages').insert(row);
  if (error) return { error: 'ما اتبعتتش. ممكن الجلسة اتقفلت أو المادة اتقفلت.' };
  revalidatePath(isStaff(profile) ? `/staff/chats/${chat_id}` : `/ask/${chat_id}`);
  return { ok: Date.now() };
}

// "End session": the team only (checked in the database)
export async function endChat(fd) {
  const { sb, user, profile } = await getMe();
  if (!user || !isStaff(profile)) return;
  const id = str(fd, 'chat_id', 60);
  await sb.rpc('end_chat', { p_chat: id });
  revalidatePath('/staff/chats');
  revalidatePath(`/staff/chats/${id}`);
}
