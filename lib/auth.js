import 'server-only';
import { redirect, notFound } from 'next/navigation';
import { supabaseServer } from './supabase/server';
import { isStaff, isTeacher, isAdmin } from './roles';

// Current user + profile (or nulls)
export async function getMe() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { sb, user: null, profile: null };
  const { data: profile } = await sb.from('profiles').select('*').eq('id', user.id).single();
  return { sb, user, profile };
}

// Pages for students: must be signed in and not banned
export async function requireStudent() {
  const me = await getMe();
  if (!me.user) redirect('/login');
  if (!me.profile || me.profile.blocked) redirect('/blocked');
  return me;
}

// Team area (teachers, assistants, the admin): anyone else gets a plain "page not found", so the area stays invisible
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

export async function requireAdmin() {
  const me = await getMe();
  if (!me.user || !isAdmin(me.profile)) notFound();
  return me;
}
