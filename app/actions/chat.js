'use server';
import { getT } from '@/lib/lang';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { isStaff } from '@/lib/roles';
import { after } from 'next/server';
import { pushChat } from '@/lib/push';

const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);

// Student starts a new named chat in a subject that is opened for them (checked again in the database)
export async function createChat(_p, fd) {
  const { t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked) redirect('/login');
  if (profile.role !== 'student') return { error: 'Chats are for students only.' };
  const subject_id = str(fd, 'subject_id', 60);
  const title = str(fd, 'title', 80);
  if (!subject_id) return { error: t('Please select a course.', 'برجاء اختيار الكورس.') };
  if (!title) return { error: t('Please give the chat a title, e.g. Lecture 1.', 'برجاء كتابة عنوان للمحادثة، مثل: المحاضرة 1.') };
  const { data, error } = await sb.from('chats').insert({ student_id: user.id, subject_id, title }).select('id').single();
  if (error) {
    if (String(error.message).includes('too many')) return { error: t('You have 10 open chats. Please wait until one is closed.', 'لديك 10 محادثات مفتوحة، برجاء الانتظار حتى تُغلق إحداها.') };
    return { error: t('You can only ask in courses that are open to you.', 'يمكنك السؤال فقط في الكورسات المتاحة لك.') };
  }
  revalidatePath('/ask');
  redirect(`/ask/${data.id}`);
}

// One message (text, photo or voice) from the student or from the team.
// Who is allowed to write, and on which side, is decided by the database, not by this form.
export async function sendMessage(_p, fd) {
  const { t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked) return { error: t('Please sign in first.', 'برجاء تسجيل الدخول أولًا.') };
  const chat_id = str(fd, 'chat_id', 60);
  const kind = ['text', 'image', 'voice'].includes(fd.get('kind')) ? fd.get('kind') : 'text';
  const row = { chat_id, sender_id: user.id, kind };
  if (kind === 'text') {
    row.body = str(fd, 'body', 2000);
    if (!row.body) return { error: t('Please type a message.', 'برجاء كتابة رسالة.') };
  } else {
    const p = str(fd, 'file_path', 300);
    if (!p.startsWith(chat_id + '/') || p.includes('..')) return { error: t('This file cannot be used.', 'لا يمكن استخدام هذا الملف.') };
    row.file_path = p;
    if (kind === 'voice') row.duration_sec = Math.min(120, Math.max(0, Math.round(Number(fd.get('duration')) || 0)));
  }
  const { error } = await sb.from('chat_messages').insert(row);
  if (error) return { error: t('The message was not sent. The session or course may have been closed.', 'لم تُرسل الرسالة، ربما تم إغلاق المحادثة أو الكورس.') };
  const staff = isStaff(profile);
  const preview = kind === 'text' ? row.body.slice(0, 80) : kind === 'image' ? t('Photo', 'صورة') : t('Voice note', 'رسالة صوتية');
  after(() => pushChat(chat_id, staff, preview));
  revalidatePath(staff ? `/staff/chats/${chat_id}` : `/ask/${chat_id}`);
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
  // a closed chat is gone for the science assistant, so take him back to the waiting list
  if (profile.role === 'assistant') redirect(`/staff/chats?ended=${encodeURIComponent(id)}`);
}
