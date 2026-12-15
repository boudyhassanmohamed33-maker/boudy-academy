'use server';
import { revalidatePath } from 'next/cache';
import { requireTeacher } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { canManage } from '@/lib/staff';

// Real-life application: where a lesson's science is used in real life (the course's teacher or the admin).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (fd, k, n = 300) => String(fd.get(k) ?? '').trim().slice(0, n);

function refresh(sid) {
  revalidatePath(`/staff/subjects/${sid}/real`);
  revalidatePath(`/subjects/${sid}`);
  revalidatePath('/watch/[kind]/[id]', 'page');
  revalidatePath('/lesson/[id]/real', 'page');
}

export async function saveRealApp(_p, fd) {
  const { sb } = await requireTeacher();
  const { t } = await getT();
  const sid = String(fd.get('subject_id') || '');
  const id = String(fd.get('id') || '');
  if (!UUID.test(sid) || !(await canManage(sb, sid))) return { error: t('Not allowed.', 'غير مسموح.') };
  const title = str(fd, 'title', 160);
  if (!title) return { error: t('Write a title.', 'اكتب العنوان.') };
  const all = fd.get('scope') === 'all';
  const lessons = all ? [] : [...new Set(fd.getAll('lessons').map(String).filter((x) => UUID.test(x)))];
  if (!all && !lessons.length) return { error: t('Tick the lessons it belongs to, or choose "Every lesson in the course".', 'حدّد الدروس التي يخصها، أو اختر «كل دروس الكورس».') };
  let link = str(fd, 'link', 500);
  if (link && !/^https:\/\/[^\s]+$/i.test(link)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(link)) link = `https://${link}`;
    else return { error: t('The link must start with https://', 'يجب أن يبدأ الرابط بـ https://') };
  }
  const pic = str(fd, 'image', 200);
  const row = {
    subject_id: sid,
    lesson_ids: lessons,
    title,
    body: str(fd, 'body', 4000) || null,
    link: link || null,
    image_path: pic && pic.startsWith(`${sid}/`) && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i.test(pic) ? pic : null,
    live: fd.get('live') !== 'off',
  };
  const { error } = UUID.test(id)
    ? await sb.from('real_apps').update(row).eq('id', id).eq('subject_id', sid)
    : await sb.from('real_apps').insert(row);
  if (error) {
    if (/lesson not in course/.test(error.message)) return { error: t('One of the lessons is not in this course.', 'أحد الدروس ليس في هذا الكورس.') };
    return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  }
  refresh(sid);
  return { ok: t('Saved. Students see it with the lessons you chose.', 'تم الحفظ. يراه الطلاب مع الدروس التي اخترتها.') };
}

// show / hide / delete / move up or down
export async function realAppAction(fd) {
  const { sb } = await requireTeacher();
  const sid = String(fd.get('subject_id') || ''); const id = String(fd.get('id') || ''); const act = String(fd.get('act') || '');
  if (!UUID.test(sid) || !UUID.test(id) || !(await canManage(sb, sid))) return;
  if (act === 'del') await sb.from('real_apps').delete().eq('id', id).eq('subject_id', sid);
  else if (act === 'on' || act === 'off') await sb.from('real_apps').update({ live: act === 'on' }).eq('id', id).eq('subject_id', sid);
  else if (act === 'up' || act === 'down') {
    const { data } = await sb.from('real_apps').select('id, position').eq('subject_id', sid).order('position').order('created_at');
    const list = data || [];
    const i = list.findIndex((x) => x.id === id);
    const j = act === 'up' ? i - 1 : i + 1;
    if (i >= 0 && j >= 0 && j < list.length) {
      [list[i], list[j]] = [list[j], list[i]];
      await Promise.all(list.map((x, k) => (x.position === k + 1 ? null : sb.from('real_apps').update({ position: k + 1 }).eq('id', x.id))).filter(Boolean));
    }
  }
  refresh(sid);
}
