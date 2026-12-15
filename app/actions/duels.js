'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { pushTo } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { signMany } from '@/lib/media';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function student() {
  const me = await getMe();
  if (!me.user || me.profile?.role !== 'student' || me.profile.blocked) return null;
  return me;
}
const notify = (ids, title, body, url, tag) => after(async () => { try { await pushTo(ids, { title, body, url, tag }); } catch {} });

// challenge a classmate by his student code, or post an open challenge for the whole course
export async function createDuel(_p, fd) {
  const me = await student();
  const { t } = await getT();
  if (!me) return { error: t('Not allowed.', 'غير مسموح.') };
  const subject = String(fd.get('subject') || '');
  const code = String(fd.get('code') || '').trim().toUpperCase().slice(0, 16);
  if (!UUID.test(subject)) return { error: t('Choose the course again.', 'اختر الكورس مرة أخرى.') };
  const { data: id, error } = await me.sb.rpc('duel_create', { p_subject: subject, p_code: code || null });
  if (error) {
    const m = error.message || '';
    return { error: m.includes('no classmate') ? t('No classmate in this course has this code.', 'لا يوجد زميل في هذا الكورس بهذا الكود.')
      : m.includes('few questions') ? t('This course needs more game questions before duels can start. Your teacher will add them.', 'هذا الكورس يحتاج أسئلة أكثر قبل بدء التحديات، وسيضيفها المدرس.')
      : m.includes('too many') ? t('You already have 5 open challenges. Wait for one to be taken.', 'لديك 5 تحديات مفتوحة بالفعل. انتظر حتى يقبل أحد واحدًا منها.')
      : t('Could not start the duel.', 'تعذر بدء التحدي.') };
  }
  if (code) {
    const { data: opp } = await supabaseAdmin().from('profiles').select('id').eq('student_code', code).maybeSingle();
    if (opp?.id) notify([opp.id], 'تحدٍّ جديد ⚔️ · New duel', `${(me.profile.full_name || '').split(' ')[0] || 'A classmate'} يتحداك. اقبل التحدي خلال 24 ساعة.`, `/duels/${subject}`, `duel-${id}`);
  }
  redirect(`/duels/play/${id}`);
}

export async function acceptDuel(fd) {
  const me = await student();
  if (!me) return;
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return;
  const { error } = await me.sb.rpc('duel_accept', { p_id: id });
  if (error) { revalidatePath('/duels', 'layout'); return; }
  const { data: d } = await supabaseAdmin().from('duels').select('a').eq('id', id).maybeSingle();
  if (d?.a) notify([d.a], 'تم قبول التحدي ⚔️ · Duel accepted', `${(me.profile.full_name || '').split(' ')[0] || ''} قبل تحديك. النتيجة تظهر بعد أن ينهي الاثنان.`, `/duels/play/${id}`, `duel-${id}`);
  redirect(`/duels/play/${id}`);
}

export async function declineDuel(fd) {
  const me = await student();
  if (!me) return;
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return;
  await me.sb.rpc('duel_decline', { p_id: id });
  revalidatePath('/duels', 'layout');
}

// the game itself (called from the duel screen)
export async function duelNext(id) {
  const me = await student();
  if (!me || !UUID.test(String(id))) return { error: 'not allowed' };
  const { data, error } = await me.sb.rpc('duel_next', { p_id: id });
  if (error) return { error: 'not yours' };
  const img = data?.question?.img;
  if (img) data.question.img = (await signMany('quest-media', [img], 600))[img] || null;
  return data || {};
}

export async function duelAnswer(id, index, pick) {
  const me = await student();
  if (!me || !UUID.test(String(id))) return { error: 'not allowed' };
  const { data, error } = await me.sb.rpc('duel_answer', { p_id: id, p_index: Number(index) | 0, p_pick: pick == null ? null : Number(pick) | 0 });
  if (error) return { error: 'late' };
  if (data?.done) {
    const { data: d } = await supabaseAdmin().from('duels').select('a, b, status, subject_id').eq('id', id).maybeSingle();
    if (d?.status === 'done') notify([d.a, d.b], 'نتيجة التحدي ظهرت ⚔️ · Duel result', 'انتهى الاثنان. افتح التحدي لترى الفائز.', `/duels/play/${id}`, `duel-${id}`);
  }
  return data || {};
}
