import 'server-only';
import { cache } from 'react';
import { cleanName } from './util';
import { redirect, notFound } from 'next/navigation';
import { supabaseServer } from './supabase/server';
import { isStaff, isTeacher, isAdmin, isViewer, isSales, isManager } from './roles';
import { checkDevice } from './devices';

// Current user + profile (or nulls). Asked once per page view: the layout and the page share the answer
// (React cache works only while a page is drawn; server actions always read fresh).
export const getMe = cache(readMe);
async function readMe() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { sb, user: null, profile: null };
  const { data: profile } = await sb.from('profiles').select('*').eq('id', user.id).single();
  if (profile?.full_name) profile.full_name = cleanName(profile.full_name);
  return { sb, user, profile };
}

// Pages for students: signed in, not banned, and on one of their allowed devices
export async function requireStudent() {
  const me = await getMe();
  if (!me.user) redirect('/login');
  if (!me.profile || me.profile.blocked) redirect('/blocked');
  if (isSales(me.profile)) redirect('/sales');
  // the science assistant sees only the students' messages, never the student pages
  if (me.profile.role === 'assistant') redirect('/staff');
  // school and preparatory sign-ups wait for the academy to approve them
  if (me.profile.role === 'student' && me.profile.approval && me.profile.approval !== 'approved') redirect('/waiting');
  // late on a lesson past the warning: a parent must contact the academy (the staff reopen it)
  if (me.profile.role === 'student' && me.profile.late_hold) redirect('/on-hold');
  const dev = await checkDevice(me.sb, me.profile);
  if (dev === 'removed') redirect('/auth/device-out');
  if (dev === 'limit') redirect('/device');
  return me;
}

// Team area (teachers, assistants, admin team, the admin): anyone else gets a plain "page not found", so the area stays invisible
export async function requireStaff() {
  const me = await getMe();
  if (!me.user || !isStaff(me.profile)) notFound();
  return me;
}

// Content and student access: teachers and the admin only (assistants answer chats only)
export async function requireTeacher() {
  const me = await getMe();
  if (!me.user || !isTeacher(me.profile)) notFound();
  return me;
}

// Looking only: teachers, the admin, and the admin team (who sees everything but changes nothing directly)
export async function requireViewer() {
  const me = await getMe();
  if (!me.user || !isViewer(me.profile)) notFound();
  return me;
}

export async function requireAdmin() {
  const me = await getMe();
  if (!me.user || !isAdmin(me.profile)) notFound();
  return me;
}

// the admin, or the admin team (read only)
export async function requireAdminOrManager() {
  const me = await getMe();
  if (!me.user || !(isAdmin(me.profile) || isManager(me.profile))) notFound();
  return me;
}

// Sales area: the sales team, the admin, and the admin team (read only)
export async function requireSalesArea() {
  const me = await getMe();
  if (!me.user || !(isSales(me.profile) || isAdmin(me.profile) || isManager(me.profile))) notFound();
  return me;
}

// Exam marking: teachers and the admin; an assistant with "grade essays" switched on; the admin team looks only
export async function requireGrader() {
  const me = await getMe();
  if (!me.user || !me.profile || me.profile.blocked) notFound();
  if (isViewer(me.profile)) return me;
  if (me.profile.role === 'assistant') {
    const { data } = await me.sb.from('staff_permissions').select('can_grade').eq('staff_id', me.user.id).maybeSingle();
    if (data?.can_grade) return me;
  }
  notFound();
}
