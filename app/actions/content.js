'use server';
import { findPerson } from '@/lib/people';
import { revalidatePath } from 'next/cache';
import { parseVideoUrl, parseDriveFile, driveFileUrl } from '@/lib/video';
import { requireTeacher } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { priceFields } from '@/lib/price';

// Extra content under a lecture, a review or a book: any number of videos, sheets (PDF),
// solution PDFs and videos, question and answer PDFs. Row-level security makes sure only the
// course's teacher (or the admin) can change them.

const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);
const VIDEO_KINDS = ['video', 'solution_video', 'homework_video'];
const PDF_KINDS = ['sheet', 'solution_pdf', 'questions', 'answers', 'homework', 'homework_solution'];
const PARENT = { lesson: ['lessons', 'lesson_id'], review: ['reviews', 'review_id'], material: ['materials', 'material_id'] };
const KIND_FOR = {
  lesson: ['video', 'sheet', 'homework', 'homework_solution', 'homework_video', 'solution_pdf', 'solution_video'],
  review: ['video', 'sheet', 'questions', 'answers', 'solution_video', 'solution_pdf'],
  material: ['sheet', 'video', 'solution_pdf', 'solution_video'],
};
// a file uploaded by the browser to the 'content' bucket: <folder>/<uuid>-<name>
const okPath = (p) => !!p && !p.includes('..') && /^[A-Za-z0-9_-]{1,60}\/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,80}$/.test(p);

function editPath(type, parentId, subjectId) {
  if (type === 'lesson') return `/staff/lesson/${parentId}`;
  if (type === 'review') return `/staff/content/review/${parentId}`;
  if (type === 'material') return `/staff/content/material/${parentId}`;
  return `/staff/subjects/${subjectId}`;
}

async function parentRow(sb, type, id) {
  const p = PARENT[type];
  if (!p || !id) return null;
  const { data } = await sb.from(p[0]).select('id, subject_id').eq('id', id).maybeSingle();
  return data || null;
}

export async function addContentItem(_p, fd) {
  const { sb, profile } = await requireTeacher();
  const { t } = await getT();
  const type = str(fd, 'parent_type', 20), parentId = str(fd, 'parent_id', 60);
  const parent = await parentRow(sb, type, parentId);
  if (!parent) return { error: t('This item was not found.', 'لم يتم العثور على هذا العنصر.') };
  const kind = str(fd, 'kind', 30);
  if (!KIND_FOR[type].includes(kind)) return { error: t('Choose what you are adding.', 'اختر ما تريد إضافته.') };
  const title = str(fd, 'title', 120) || null;
  let url = null, file_path = null;
  if (VIDEO_KINDS.includes(kind)) {
    const raw = str(fd, 'video_url', 500);
    if (!parseVideoUrl(raw)) return { error: t('Paste a YouTube or Google Drive video link.', 'الصق رابط فيديو من يوتيوب أو Google Drive.') };
    url = raw;
  } else {
    const raw = str(fd, 'file_url', 500);
    const fp = str(fd, 'file_path', 300);
    if (raw) {
      const id = parseDriveFile(raw);
      if (!id) return { error: t('This is not a Google Drive file link.', 'هذا ليس رابط ملف على Google Drive.') };
      url = driveFileUrl(id);
    } else if (okPath(fp) && profile?.role === 'admin') file_path = fp; // round 32: uploads are for the admin only
    else return { error: t('Paste a Google Drive file link.', 'الصق رابط ملف على Google Drive.') };
  }
  const col = PARENT[type][1];
  const { data: last } = await sb.from('content_items').select('position').eq(col, parentId).order('position', { ascending: false }).limit(1);
  const { data: it, error } = await sb.from('content_items')
    .insert({ [col]: parentId, kind, title, file_path, position: (last?.[0]?.position || 0) + 1 }).select('id').single();
  if (error) return { error: t('Could not add it: ', 'تعذّرت الإضافة: ') + error.message };
  if (url) {
    const { error: e2 } = await sb.from('content_item_links').insert({ item_id: it.id, url });
    if (e2) {
      await sb.from('content_items').delete().eq('id', it.id);
      return { error: t('Could not save the link: ', 'تعذّر حفظ الرابط: ') + e2.message };
    }
  }
  revalidatePath(editPath(type, parentId, parent.subject_id));
  revalidatePath(`/staff/subjects/${parent.subject_id}`);
  revalidatePath(`/subjects/${parent.subject_id}`);
  return { ok: true, n: Date.now() };
}

export async function removeContentItem(fd) {
  const { sb } = await requireTeacher();
  const id = str(fd, 'id', 60);
  const { data: it } = await sb.from('content_items').select('id, lesson_id, review_id, material_id, file_path').eq('id', id).maybeSingle();
  if (!it) return;
  const { error } = await sb.from('content_items').delete().eq('id', id);
  if (!error && it.file_path) await sb.storage.from('content').remove([it.file_path]).catch(() => {});
  const type = it.lesson_id ? 'lesson' : it.review_id ? 'review' : 'material';
  revalidatePath(editPath(type, it.lesson_id || it.review_id || it.material_id));
  revalidatePath('/staff', 'layout');
  revalidatePath('/subjects', 'layout');
}

export async function moveContentItem(fd) {
  const { sb } = await requireTeacher();
  const id = str(fd, 'id', 60), dir = fd.get('dir') === 'up' ? -1 : 1;
  const { data: it } = await sb.from('content_items').select('id, lesson_id, review_id, material_id').eq('id', id).maybeSingle();
  if (!it) return;
  const col = it.lesson_id ? 'lesson_id' : it.review_id ? 'review_id' : 'material_id';
  const { data: all } = await sb.from('content_items').select('id, position').eq(col, it[col]).order('position').order('created_at');
  const list = all || [];
  const i = list.findIndex((x) => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  // renumber so equal positions can't get stuck
  const order = list.map((x) => x.id);
  [order[i], order[j]] = [order[j], order[i]];
  await Promise.all(order.map((x, k) => sb.from('content_items').update({ position: k + 1 }).eq('id', x)));
  const type = col === 'lesson_id' ? 'lesson' : col === 'review_id' ? 'review' : 'material';
  revalidatePath(editPath(type, it[col]));
}

export async function updateReview(_p, fd) {
  const { sb } = await requireTeacher();
  const { t } = await getT();
  const id = str(fd, 'id', 60);
  const r = await parentRow(sb, 'review', id);
  if (!r) return { error: t('This review was not found.', 'لم يتم العثور على هذه المراجعة.') };
  const title = str(fd, 'title', 200);
  if (!title) return { error: t('Enter a review title.', 'اكتب عنوان المراجعة.') };
  const kind = ['quiz', 'mid', 'final'].includes(fd.get('kind')) ? fd.get('kind') : 'quiz';
  const { error } = await sb.from('reviews').update({ title, kind, free: fd.get('free') === 'on', ...priceFields(fd) }).eq('id', id);
  if (error) return { error: t('Could not save: ', 'تعذّر الحفظ: ') + error.message };
  revalidatePath(`/staff/content/review/${id}`);
  revalidatePath(`/staff/subjects/${r.subject_id}`);
  revalidatePath(`/subjects/${r.subject_id}`);
  return { ok: t('Saved.', 'تم الحفظ.') };
}

export async function updateMaterial(_p, fd) {
  const { sb } = await requireTeacher();
  const { t } = await getT();
  const id = str(fd, 'id', 60);
  const m = await parentRow(sb, 'material', id);
  if (!m) return { error: t('This file was not found.', 'لم يتم العثور على هذا الملف.') };
  const title = str(fd, 'title', 200);
  if (!title) return { error: t('Enter a title.', 'اكتب العنوان.') };
  const kind = fd.get('kind') === 'bank' ? 'bank' : 'book';
  const { error } = await sb.from('materials').update({ title, kind }).eq('id', id);
  if (error) return { error: t('Could not save: ', 'تعذّر الحفظ: ') + error.message };
  revalidatePath(`/staff/content/material/${id}`);
  revalidatePath(`/staff/subjects/${m.subject_id}`);
  return { ok: t('Saved.', 'تم الحفظ.') };
}

// open or lock one review for one student (after payment), or put it back to the default
export async function setReviewAccess(fd) {
  const { sb } = await requireTeacher();
  const review_id = str(fd, 'review_id', 60), student_id = str(fd, 'student_id', 60);
  const state = str(fd, 'state', 10);
  const r = await parentRow(sb, 'review', review_id);
  if (!r || !student_id) return;
  if (state === 'clear') await sb.from('review_access').delete().eq('review_id', review_id).eq('student_id', student_id);
  else if (['open', 'locked'].includes(state)) await sb.from('review_access').upsert({ review_id, student_id, state });
  revalidatePath(`/staff/content/review/${review_id}`);
  revalidatePath('/staff/students');
}

// open a review for a student by email (from the review's page)
export async function openReviewByEmail(_p, fd) {
  const { sb } = await requireTeacher();
  const { t } = await getT();
  const review_id = str(fd, 'review_id', 60);
  const r = await parentRow(sb, 'review', review_id);
  if (!r) return { error: t('This review was not found.', 'لم يتم العثور على هذه المراجعة.') };
  const q = str(fd, 'who', 200).toLowerCase();
  if (!q) return { error: t('Enter the student code, email or mobile.', 'اكتب كود الطالب أو بريده أو رقمه.') };
  // the lookup runs with full rights, like opening a course for a student
  const { person } = await findPerson(q, { roles: ['student'] });
  const s = person ? [person] : [];
  if (s.length !== 1) return { error: t('No student with this code, email or mobile.', 'لا يوجد طالب بهذا الكود أو البريد أو الرقم.') };
  const state = fd.get('state') === 'locked' ? 'locked' : 'open';
  const { error } = await sb.from('review_access').upsert({ review_id, student_id: s[0].id, state });
  if (error) return { error: /row-level security|policy/i.test(error.message) ? t('The academy opens your reviews for students after they pay.', 'تفتح الأكاديمية مراجعاتك للطلاب بعد الدفع.') : t('Could not save: ', 'تعذّر الحفظ: ') + error.message };
  revalidatePath(`/staff/content/review/${review_id}`);
  return { ok: (state === 'open' ? t('Opened for ', 'تم الفتح لـ ') : t('Locked for ', 'تم الإغلاق لـ ')) + (s[0].full_name || q) };
}
