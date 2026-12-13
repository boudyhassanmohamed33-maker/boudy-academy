import { paymentsEnabled } from '@/lib/site';

export const studentNav = () => [
  { href: '/dashboard', label: 'Home', icon: 'home' },
  { href: '/subjects', label: 'Courses', icon: 'book' },
  { href: '/ask', label: 'Questions', icon: 'chat' },
  { href: '/account', label: 'Profile', icon: 'user' },
];

export function staffNav(p) {
  const role = p?.role;
  const teacher = role === 'teacher' || role === 'admin';
  return [
    { href: '/staff', label: 'Overview', icon: 'grid' },
    teacher && { href: '/staff/subjects', label: role === 'admin' ? 'Courses' : 'My courses', icon: 'layers' },
    teacher && paymentsEnabled() && { href: '/staff/payments', label: 'Payments', icon: 'money' },
    teacher && { href: '/staff/students', label: 'Students', icon: 'users' },
    { href: '/staff/chats', label: 'Chats', icon: 'chat' },
    role === 'admin' && { href: '/staff/accounts', label: 'Accounts', icon: 'key' },
    role === 'admin' && { href: '/staff/team', label: 'Team', icon: 'team' },
  ].filter(Boolean);
}
