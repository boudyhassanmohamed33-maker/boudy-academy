import { NextResponse } from 'next/server';
import { getMe } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f-]{36}$/i;
const ITEM = { video: 'فيديو', sheet: 'ملزمة', solution_pdf: 'ملف الحل', solution_video: 'فيديو الحل', questions: 'أسئلة', answers: 'إجابات' };
const REVIEW = { quiz: 'مراجعة كويز', mid: 'مراجعة ميدتيرم', final: 'مراجعة فاينل' };

// Round 32, the admin only: everything one course holds, for the «تحميل الكورس» zip made in the admin's browser.
// Links (YouTube, Google Drive) come as links; files kept in the site's own storage come with a short-lived link
// so the browser can put them in the zip.
export async function GET(request) {
  const { user, profile } = await getMe();
  if (!user || profile?.role !== 'admin' || profile.blocked) return new NextResponse('Not found', { status: 404 });
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!UUID.test(id)) return NextResponse.json({ error: 'bad id' }, { status: 400 });
  const ad = supabaseAdmin();
  const { data: s } = await ad.from('subjects').select('id, name, teacher:profiles!subjects_teacher_id_fkey(full_name)').eq('id', id).maybeSingle();
  if (!s) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const [{ data: lessons }, { data: reviews }, { data: materials }] = await Promise.all([
    ad.from('lessons').select('id, title, position, pdf_path, solution_path').eq('subject_id', id).order('position').limit(500),
    ad.from('reviews').select('id, title, kind, pdf_path').eq('subject_id', id).limit(200),
    ad.from('materials').select('id, title, kind, file_path').eq('subject_id', id).limit(200),
  ]);
  const L = lessons || [], R = reviews || [], M = materials || [];
  const lIds = L.map((x) => x.id), rIds = R.map((x) => x.id), mIds = M.map((x) => x.id);
  const or = [lIds.length && `lesson_id.in.(${lIds.join(',')})`, rIds.length && `review_id.in.(${rIds.join(',')})`, mIds.length && `material_id.in.(${mIds.join(',')})`].filter(Boolean).join(',');
  const [{ data: lv }, { data: rv }, { data: ml }, { data: items }] = await Promise.all([
    lIds.length ? ad.from('lesson_videos').select('lesson_id, video_url, solution_url, pdf_url, solution_pdf_url').in('lesson_id', lIds) : { data: [] },
    rIds.length ? ad.from('review_videos').select('review_id, video_url, pdf_url').in('review_id', rIds) : { data: [] },
    mIds.length ? ad.from('material_links').select('material_id, file_url').in('material_id', mIds) : { data: [] },
    or ? ad.from('content_items').select('id, kind, title, lesson_id, review_id, material_id, file_path, position').or(or).order('position').limit(3000) : { data: [] },
  ]);
  const I = items || [];
  const il = [];
  for (let i = 0; i < I.length; i += 300) {
    const { data } = await ad.from('content_item_links').select('item_id, url').in('item_id', I.slice(i, i + 300).map((x) => x.id));
    il.push(...(data || []));
  }
  const urlOf = Object.fromEntries(il.filter((x) => x.url).map((x) => [x.item_id, x.url]));
  // short-lived links to files in the site's own storage
  const paths = [...L.flatMap((x) => [x.pdf_path, x.solution_path]), ...R.map((x) => x.pdf_path), ...M.map((x) => x.file_path), ...I.map((x) => x.file_path)]
    .filter((p) => typeof p === 'string' && p && !p.includes('..'));
  const signed = {};
  for (let i = 0; i < paths.length; i += 100) {
    const { data } = await ad.storage.from('content').createSignedUrls(paths.slice(i, i + 100), 3600);
    for (const x of data || []) if (x?.signedUrl && x.path) signed[x.path] = x.signedUrl;
  }
  const file = (label, p) => (p && signed[p] ? [{ label, url: signed[p], ext: (String(p).split('.').pop() || 'pdf').toLowerCase().slice(0, 5) }] : []);
  const extra = (key, id) => I.filter((x) => x[key] === id).flatMap((x) => [
    ...(urlOf[x.id] ? [{ kind: 'link', label: x.title || ITEM[x.kind] || 'رابط', url: urlOf[x.id] }] : []),
    ...file(x.title || ITEM[x.kind] || 'ملف', x.file_path).map((f) => ({ kind: 'file', ...f })),
  ]);
  const link = (label, url) => (url ? [{ kind: 'link', label, url }] : []);
  const parts = [];
  L.forEach((l, i) => {
    const v = (lv || []).find((x) => x.lesson_id === l.id) || {};
    parts.push({ folder: `${String(i + 1).padStart(2, '0')} - ${l.title}`, title: l.title, entries: [
      ...link('فيديو الحصة', v.video_url), ...link('ملف الحصة', v.pdf_url), ...link('فيديو الحل', v.solution_url), ...link('ملف الحل', v.solution_pdf_url),
      ...file('ملف الحصة', l.pdf_path).map((f) => ({ kind: 'file', ...f })), ...file('ملف الحل', l.solution_path).map((f) => ({ kind: 'file', ...f })),
      ...extra('lesson_id', l.id)] });
  });
  R.forEach((r) => {
    const v = (rv || []).find((x) => x.review_id === r.id) || {};
    parts.push({ folder: `${REVIEW[r.kind] || 'مراجعة'} - ${r.title}`, title: `${REVIEW[r.kind] || 'مراجعة'}: ${r.title}`, entries: [
      ...link('الفيديو', v.video_url), ...link('الملف', v.pdf_url), ...file('الملف', r.pdf_path).map((f) => ({ kind: 'file', ...f })), ...extra('review_id', r.id)] });
  });
  M.forEach((m) => {
    parts.push({ folder: `${m.kind === 'bank' ? 'بنك أسئلة' : 'كتاب'} - ${m.title}`, title: m.title, entries: [
      ...link('الملف', (ml || []).find((x) => x.material_id === m.id)?.file_url), ...file('الملف', m.file_path).map((f) => ({ kind: 'file', ...f })), ...extra('material_id', m.id)] });
  });
  return NextResponse.json({ course: s.name, teacher: s.teacher?.full_name || '', parts }, { headers: { 'Cache-Control': 'no-store' } });
}
