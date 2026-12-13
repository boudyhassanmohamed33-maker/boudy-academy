// The site's own address. Set NEXT_PUBLIC_SITE_URL, or on Vercel's free plan leave it empty
// and the project's own address (something.vercel.app) is used.
export function siteUrl() {
  const set = (process.env.NEXT_PUBLIC_SITE_URL || '').trim().replace(/\/$/, '');
  if (set) return set;
  const v = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return v ? `https://${v}` : 'http://localhost:3000';
}

// Subscriptions and payments are OFF unless ENABLE_PAYMENTS=on is set (Vercel > Environment Variables).
// While off, the site shows no prices or payment screens: the teacher opens and locks lessons
// for each student by email from "Students".
export function paymentsEnabled() {
  return (process.env.ENABLE_PAYMENTS || '').trim().toLowerCase() === 'on';
}
