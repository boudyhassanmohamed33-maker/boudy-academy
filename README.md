# BoUdy Academy

Video-lesson platform for high-school (Thanaweya Amma) and university students. UI in English (LTR) with a short Arabic helper line under each field (`components/Ar.js`).

- Next.js (App Router) + Supabase (auth, Postgres with RLS, private storage)
- Runs on free plans: Vercel Hobby (vercel.app address) + Supabase Free
- Video: free YouTube (unlisted) or Google Drive links, embedded only after a server-side access check; links live in staff-only tables
- Optional Bunny Stream (signed, expiring links) when the three BUNNY_* env vars are set
- Access by email (default): no payment screens; each course can show a display-only price (`month_price`). Two levels per student email (`/staff/students`, or the subject page): first the teacher opens entry to the subject (reviews and books open, lectures stay locked), then opens chosen lectures or all of them. A new account starts with everything locked; a locked subject shows only a notice. A lecture opens with its video, PDF, solution and solution video. Lessons marked free open for anyone who has entry
- Two tracks: `universities.kind` is `school` or `uni`; one seeded row "Thanaweya Amma" holds all high-school subjects. Visitors pick a track on the landing page and sign up into it; a Thanaweya Amma signup needs a parent/guardian mobile
- Signed-in layout: side menu (`components/AppShell.js`, `lib/nav.js`), student home at `/dashboard`, Light / Navy theme switch kept in localStorage (`ba-theme`, applied before paint in `app/layout.js`)
- Student profile (`/account`): photo (private `avatars` bucket, 2 MB, cropped to 512 px JPEG in the browser), mobile (set once), guardian details, school/faculty, grade, city. Staff see student photos in chats; every team reply shows the BoUdy avatar (`public/boudy-avatar.png`)
- Admin-only `/staff/accounts`: all student accounts with sign-in email, mobile, track and status, plus "Set new password" (service role, students only). Passwords are never stored or shown
- Staff roles (`profiles.role`): `admin`, `teacher` (with `staff_track` school/uni), `assistant`. Subject assignments live in `staff_subjects`. Admin manages staff at `/staff/team` (add by email, job, subjects, suspend, remove, reply stats). Teachers manage content and student access for their own subjects only; assistants only see student chats (assigned subjects, or all subjects when none are assigned). Only the admin creates/edits subjects and universities and bans students. Enforced in the UI and in RLS (`staff_has_subject`, `owns_subject`, `staff_can_chat`)
- Student chats (`chats`, `chat_messages`): a student names a chat per subject (only with subject entry), sends text, photos and voice notes; staff reply and end the session (`end_chat()`); ended chats stay read-only. Files go to the private `chats` bucket (5 MB limit; photos shrunk to 1280 px JPEG in the browser, voice capped at 2 min). Pages refresh every 10 s (no realtime). The old questions/answers tables are kept read-only (admin: `/staff/questions`)
- Ban: `profiles.blocked` bans a student or suspends a staff member; `proxy.js` sends them to `/blocked`, and RLS (`me_active()`) blocks all reads
- Daily keep-alive: `vercel.json` runs `/api/keepalive` once a day (Vercel Hobby allows daily crons). It does one tiny database read so the free Supabase project is not paused after a quiet week. Set `CRON_SECRET` so only Vercel can call it
- Optional payments (`ENABLE_PAYMENTS=on`): students pay by Vodafone Cash / InstaPay and send "I paid" with the sender number and a screenshot; the subject's teacher approves in `/staff/payments` (`approve_payment()` in the database checks ownership)
- Optional Paymob unified checkout (cards, wallets, kiosk) with HMAC-verified webhook, on only when all PAYMOB_* env vars are set
- PDFs, books and question banks: a Google Drive link (free) or an upload to the private Supabase bucket
- Exams per course (`/staff/exams`, `/exams`): auto-marked multiple choice, written answers marked by the team, timed attempts, optional hidden anti-copy line (`components/QuestionText.js`); marking runs in `submit_exam` / `grade_attempt` in the database
- Team scoping: teachers and assistants read only the student profiles tied to their own courses (`staff_sees_student` policy)
- Installable on phones (PWA): `app/manifest.js`, `public/sw.js` (caches only static assets; pages, videos, files and /api are never cached), install hint in `components/InstallApp.js`

Setup steps (Arabic): see `دليل_التشغيل.md`.

```
npm install
cp .env.example .env.local   # fill in the keys
npm run dev
```

Database: run `supabase/schema.sql` once in the Supabase SQL editor (new project). To upgrade a running project, run the `supabase/update_*.sql` files in date order before deploying the new code; each is idempotent. Run `update_2026-12-13e_round6.sql` after `13d`, and do not run `13d` again after `13e` (it would restore older exam policies; re-running `13e` fixes that). Then run `update_2026-12-13f_lang_signup.sql` (profile language, signup fields, visitor inquiries), then `update_2026-12-13g_round8.sql` (one-time student code welcome, admin test accounts, course covers).

PDFs open in the in-site reader (`/read/...`, pdf.js in `public/pdfjs`, bytes streamed in 1 MB ranges through `/api/pdf/...`) with a watermark of the student code; screenshots cannot be blocked by any website.
Teacher area: `/staff` (404 for everyone except teachers/admin). Make yourself admin with:
`update public.profiles set role='admin' where email='you@example.com';`
