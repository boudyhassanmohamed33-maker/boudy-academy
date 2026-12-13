import 'server-only';
import { redirect, notFound } from 'next/navigation';
import { supabaseServer } from './supabase/server';

// Current user + profile (or nulls)
export async function getMe() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { sb, user: null, profile: null };
  const { data: profile } = await sb.from('profiles').select('*').eq('id', user.id).single();
  return { sb, user, profile };
}

// Pages for students: must be signed in and not blocked
export async function requireStudent() {
  const me = await getMe();
  if (!me.user) redirect('/login');
  if (!me.profile || me.profile.blocked) redirect('/blocked');
  return me;
}

// Teacher area: anyone else gets a plain "page not found", so the area stays invisible
export async function requireStaff() {
  const me = await getMe();
  if (!me.user || !me.profile || me.profile.blocked || !['teacher', 'admin'].includes(me.profile.role)) notFound();
  return me;
}

export async function requireAdmin() {
  const me = await requireStaff();
  if (me.profile.role !== 'admin') notFound();
  return me;
}
