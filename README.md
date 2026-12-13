# BoUdy Academy

Video-lesson platform for university students (Arabic, RTL).

- Next.js (App Router) + Supabase (auth, Postgres with RLS, private storage)
- Runs on free plans: Vercel Hobby (vercel.app address) + Supabase Free
- Video: free YouTube (unlisted) or Google Drive links, embedded only after a server-side access check; links live in staff-only tables
- Optional Bunny Stream (signed, expiring links) when the three BUNNY_* env vars are set
- Access by email (default): no payment screens; each course can show a display-only price (`month_price`). The teacher opens or locks a whole subject, or chosen lectures, for students by their account email (`/staff/students`, or the subject page); a new account starts with everything locked except lessons marked free. A lecture opens with its video, PDF, solution and solution video; reviews and books need the whole subject
- Daily keep-alive: `vercel.json` runs `/api/keepalive` once a day (Vercel Hobby allows daily crons). It does one tiny database read so the free Supabase project is not paused after a quiet week. Set `CRON_SECRET` so only Vercel can call it
- Optional payments (`ENABLE_PAYMENTS=on`): students pay by Vodafone Cash / InstaPay and send "I paid" with the sender number and a screenshot; the subject's teacher approves in `/staff/payments` (`approve_payment()` in the database checks ownership)
- Optional Paymob unified checkout (cards, wallets, kiosk) with HMAC-verified webhook, on only when all PAYMOB_* env vars are set
- PDFs, books and question banks: a Google Drive link (free) or an upload to the private Supabase bucket
- Installable on phones (PWA): `app/manifest.js`, `public/sw.js` (caches only static assets; pages, videos, files and /api are never cached), install hint in `components/InstallApp.js`

Setup steps (Arabic): see `دليل_التشغيل.md`.

```
npm install
cp .env.example .env.local   # fill in the keys
npm run dev
```

Database: run `supabase/schema.sql` once in the Supabase SQL editor.
Teacher area: `/staff` (404 for everyone except teachers/admin). Make yourself admin with:
`update public.profiles set role='admin' where email='you@example.com';`
