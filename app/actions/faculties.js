'use server';
import { revalidatePath, updateTag } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';

const done = () => { updateTag('faculties'); revalidatePath('/staff/faculties'); revalidatePath('/signup'); };

// The admin adds a faculty (track inside the universities); it shows in sign-up and in the faculty switcher.
export async function addFaculty(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const name_en = String(fd.get('name_en') || '').trim().slice(0, 60);
  const name_ar = String(fd.get('name_ar') || '').trim().slice(0, 60);
  let key = String(fd.get('key') || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20);
  if (!key) key = name_en.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20);
  if (!name_en || !name_ar) return { error: t('Write the name in English and in Arabic.', 'اكتب الاسم بالإنجليزية وبالعربية.') };
  if (!/^[a-z0-9_]{2,20}$/.test(key)) return { error: t('Write a short code in English letters, e.g. pharmacy.', 'اكتب رمزًا قصيرًا بحروف إنجليزية، مثل pharmacy.') };
  const { count } = await sb.from('faculties').select('key', { count: 'exact', head: true });
  const { error } = await sb.from('faculties').insert({ key, name_en, name_ar, position: (count || 0) + 1 });
  if (error) return { error: error.code === '23505' ? t('This code is already used by another faculty.', 'هذا الرمز مستخدم لكلية أخرى.') : t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  done();
  return { ok: t('Faculty added. It now shows in sign-up and in the switcher.', 'تمت إضافة الكلية، وأصبحت تظهر في التسجيل وفي التنقل بين الكليات.') };
}

// rename, reorder, or hide / show a faculty (a hidden one stays on its students and courses)
export async function saveFaculty(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const key = String(fd.get('key') || '');
  const name_en = String(fd.get('name_en') || '').trim().slice(0, 60);
  const name_ar = String(fd.get('name_ar') || '').trim().slice(0, 60);
  const position = Math.max(0, Math.min(999, Math.round(Number(fd.get('position')) || 0)));
  if (!/^[a-z0-9_]{2,20}$/.test(key) || !name_en || !name_ar) return { error: t('Write the name in English and in Arabic.', 'اكتب الاسم بالإنجليزية وبالعربية.') };
  const { error } = await sb.from('faculties').update({ name_en, name_ar, position, active: fd.get('active') === 'on' }).eq('key', key);
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  done();
  return { ok: t('Saved.', 'تم الحفظ.') };
}
