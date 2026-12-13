import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { accessState } from '@/lib/access';
import { startPayment } from '@/app/actions/student';
import { paymobEnabled } from '@/lib/paymob';
import { paymentsEnabled } from '@/lib/site';
import ManualPay from '@/components/ManualPay';
import { Wm, Seal } from '@/components/Marks';
import { fmtEGP, fmtDur, initials, termPrice, KIND, cairoDate } from '@/lib/util';

export const dynamic = 'force-dynamic';

const TABS = [['L', 'Lessons'], ['Q', 'Quiz revisions'], ['M', 'Midterm revision'], ['F', 'Final revision'], ['B', 'Books & question banks']];
const Lock = () => <span className="lock">🔒 Locked</span>;

export default async function SubjectPage({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp?.tab) ? sp.tab : 'L';
  const { sb, user, profile } = await requireStudent();
  const paid = paymentsEnabled();
  const { data: s } = await sb.from('subjects').select('*').eq('id', id).single();
  if (!s) notFound();
  const ad = supabaseAdmin();
  const [{ data: teacher }, { data: lessons }, { data: reviews }, { data: mats }, acc] = await Promise.all([
    subjectTeacher(ad, s),
    sb.from('lessons').select('id, position, title, description, duration_min, bunny_video_id, solution_video_id, pdf_path, solution_path, free_preview').eq('subject_id', id).order('position'),
    sb.from('reviews').select('id, kind, title, bunny_video_id, pdf_path').eq('subject_id', id).order('created_at'),
    sb.from('materials').select('id, kind, title, file_path').eq('subject_id', id).order('created_at'),
    accessState(user.id, id),
  ]);
  // which lessons / reviews have a video (read on the server; the links themselves never reach this page)
  const [{ data: lv }, { data: rv }, { data: ml }, { data: paySet }, { data: myPays }] = await Promise.all([
    ad.from('lesson_videos').select('lesson_id, video_url, solution_url, pdf_url, solution_pdf_url').in('lesson_id', (lessons || []).map((l) => l.id)),
    ad.from('review_videos').select('review_id, video_url, pdf_url').in('review_id', (reviews || []).map((r) => r.id)),
    ad.from('material_links').select('material_id, file_url').in('material_id', (mats || []).map((m) => m.id)),
    paid ? ad.from('pay_settings').select('vodafone_cash, instapay, note').eq('teacher_id', s.teacher_id).maybeSingle() : { data: null },
    paid ? ad.from('payments').select('id, status, plan, amount, review_note, created_at').eq('student_id', user.id).eq('subject_id', id)
      .eq('method', 'manual').order('created_at', { ascending: false }).limit(1) : { data: null },
  ]);
  const mOf = Object.fromEntries((ml || []).map((x) => [x.material_id, x]));
  const lastPay = myPays?.[0];
  const online = paymobEnabled();
  const vOf = Object.fromEntries((lv || []).map((x) => [x.lesson_id, x]));
  const rOf = Object.fromEntries((rv || []).map((x) => [x.review_id, x]));
  const tp = termPrice(s);
  const full = Number(s.month_price) * s.term_months;
  const extrasOpen = acc.subjectOpen;
  const revOf = (k) => (reviews || []).filter((r) => r.kind === k);
  const openCount = (lessons || []).filter((l) => acc.lessonOpen(l)).length;

  return (
    <>
      <div className="band subHead wz">
        <Wm kind="tile" style={{ color: '#fff', opacity: 0.05 }} />
        <Seal style={{ color: '#fc7300', opacity: 0.25, width: 150, height: 150, top: -30, left: '4%', transform: 'rotate(-12deg)' }} />
        <div className="wrap">
          <Link className="back" href="/subjects">‹ All courses</Link>
          <div className="row">
            <div className="ic" style={{ background: s.color }}>{initials(s)}</div>
            <div>
              <h2 style={{ margin: 0 }}>{s.name}</h2>
              {s.name_en && <div className="en">{s.name_en}</div>}
              {teacher?.full_name && <div className="small" style={{ color: '#c9dde4' }}>Taught by {teacher.full_name}</div>}
              {!paid && Number(s.month_price) > 0 && <div className="small" style={{ color: '#ffd9b8' }}>Course fee: {fmtEGP(s.month_price)}</div>}
            </div>
            <span style={{ marginInlineStart: 'auto' }}>
              {paid && acc.sub ? <span className="tag ok">Subscribed until {cairoDate(acc.sub.ends_at)}</span>
                : !acc.subjectOpen ? <span className="tag or">{paid ? 'Not subscribed' : 'Locked'}</span>
                : acc.allLessons || openCount === (lessons?.length || 0) ? <span className="tag ok">Full access</span>
                : <span className="tag ok">{openCount} of {lessons.length} lessons open</span>}
            </span>
          </div>
        </div>
      </div>
      <div className="band">
        <div className="wrap">
          {sp?.pay === 'error' && <p className="err">The payment page could not be opened. Please try again later.</p>}
          {!paid && !acc.subjectOpen && acc.subjOv !== 'locked' && (
            <div className="panel">
              <b>🔒 This course is not open to you yet</b><br />
              <span className="small">Access is granted to your account email: <b>{profile?.email}</b></span>
            </div>
          )}
          {acc.subjectOpen && profile?.role === 'student' && (
            <p><Link className="btn sm dark" href={`/ask?s=${s.id}`}>Ask a question</Link></p>
          )}
          {!paid && acc.subjectOpen && !acc.allLessons && openCount === 0 && !!lessons?.length && (
            <div className="panel">
              <b>🔓 Course access granted</b><br />
              <span className="small">Lessons will open as they are released to you.</span>
            </div>
          )}
          {paid && !acc.subjectOpen && acc.subjOv !== 'locked' && Number(s.month_price) > 0 && !online && (
            lastPay?.status === 'pending' ? (
              <div className="panel waitbox"><b>⏳ Subscription request received</b><br /><span className="small mut">{lastPay.plan === 'term' ? 'Term' : 'Monthly'} subscription, {fmtEGP(lastPay.amount)}. The course opens once the transfer is confirmed.</span></div>
            ) : !paySet || (!paySet.vodafone_cash && !paySet.instapay) ? (
              <p className="panel mut">Online subscription is not available for this course.</p>
            ) : (
              <>
                {lastPay?.status === 'rejected' && <p className="panel err">Your previous transfer was not confirmed{lastPay.review_note ? `: ${lastPay.review_note}` : '.'} Please resend with the correct number and a receipt.</p>}
                <ManualPay subjectId={s.id} userId={user.id} settings={paySet}
                  monthPrice={fmtEGP(s.month_price)} termPrice={fmtEGP(tp)} termLabel={`Term subscription (${s.term_months} months)`}
                  oldTerm={s.term_discount > 0 ? `Instead of ${fmtEGP(full)} · ${s.term_discount}% off` : null} />
              </>
            )
          )}
          {paid && !acc.subjectOpen && acc.subjOv !== 'locked' && Number(s.month_price) > 0 && online && (
            <form action={startPayment} className="subBox">
              <input type="hidden" name="subject_id" value={s.id} />
              <label className="opt">
                <input type="radio" name="plan" value="month" defaultChecked /> <b>Monthly</b>
                <div className="p">{fmtEGP(s.month_price)}</div>
                <div className="small mut">All lessons, solutions and revisions for one month</div>
              </label>
              <label className="opt">
                <input type="radio" name="plan" value="term" /> <b>Term ({s.term_months} months)</b>
                <div className="p">{fmtEGP(tp)}</div>
                {s.term_discount > 0 && <div className="small"><span className="old">{fmtEGP(full)}</span> · {s.term_discount}% off</div>}
              </label>
              <div className="act">
                <span className="small mut">Card, wallet or Fawry. Access starts once payment is complete.</span>
                <button className="btn" type="submit">Subscribe and pay</button>
              </div>
            </form>
          )}
          {acc.subjOv === 'locked' && <p className="panel err">This course has been locked on your account.</p>}

          {acc.subjectOpen && (<>
          <div className="tabs" role="tablist">
            {TABS.map(([k, t]) => <Link key={k} href={`?tab=${k}`} role="tab" aria-selected={tab === k} className={tab === k ? 'btn sm' : 'btn sm ghost'} style={tab === k ? undefined : { color: 'var(--ink)', borderWidth: 1 }}>{t}</Link>)}
          </div>

          {tab === 'L' && (
            <div>
              {!lessons?.length && <p className="mut">No lessons yet.</p>}
              {(lessons || []).map((l, i) => {
                const open = acc.lessonOpen(l);
                return (
                  <div className="lesson" key={l.id}>
                    <div className="n">{i + 1}</div>
                    <div>
                      <div className="t">{l.title} {!acc.allLessons && open && l.free_preview && <span className="tag ok">Free</span>}</div>
                      <div className="d">{fmtDur(l.duration_min)}{l.description ? ` · ${l.description}` : ''}</div>
                    </div>
                    <div className="res">
                      {!open ? <Lock /> : (
                        <>
                          {(vOf[l.id]?.video_url || l.bunny_video_id) && <Link href={`/watch/lesson/${l.id}`}>▶ Lesson</Link>}
                          {(l.pdf_path || vOf[l.id]?.pdf_url) && <a href={`/api/file/lesson-pdf/${l.id}`} target="_blank" rel="noopener">Lesson PDF</a>}
                          {(l.solution_path || vOf[l.id]?.solution_pdf_url) && <a href={`/api/file/lesson-sol/${l.id}`} target="_blank" rel="noopener">Solution</a>}
                          {(vOf[l.id]?.solution_url || l.solution_video_id) && <Link href={`/watch/solution/${l.id}`}>▶ Solution video</Link>}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {['Q', 'M', 'F'].includes(tab) && (() => {
            const list = revOf({ Q: 'quiz', M: 'mid', F: 'final' }[tab]);
            return (
              <div className="revs">
                {!list.length && <p className="mut">No revisions yet.</p>}
                {list.map((r) => (
                  <div className="rev" key={r.id}>
                    <div className="k">{KIND[r.kind]}</div>
                    <h3>{r.title}</h3>
                    <div className="res">
                      {!extrasOpen ? <Lock /> : (
                        <>
                          {(rOf[r.id]?.video_url || r.bunny_video_id) && <Link href={`/watch/review/${r.id}`}>▶ Video</Link>}
                          {(r.pdf_path || rOf[r.id]?.pdf_url) && <a href={`/api/file/review/${r.id}`} target="_blank" rel="noopener">PDF</a>}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}

          {tab === 'B' && (
            <div className="revs">
              {!mats?.length && <p className="mut">No books or question banks yet.</p>}
              {(mats || []).map((m) => (
                <div className="rev" key={m.id}>
                  <div className="k">{KIND[m.kind]}</div>
                  <h3>{m.title}</h3>
                  <div className="res">{!extrasOpen ? <Lock /> : (m.file_path || mOf[m.id]?.file_url) && <a href={`/api/file/material/${m.id}`} target="_blank" rel="noopener">Open file</a>}</div>
                </div>
              ))}
            </div>
          )}
          </>)}
        </div>
      </div>
    </>
  );
}

// the teacher's name shown to students: a teacher the admin assigned to the subject, else the subject's main teacher
async function subjectTeacher(ad, s) {
  const { data: links } = await ad.from('staff_subjects').select('staff_id').eq('subject_id', s.id);
  const ids = [...new Set([...(links || []).map((l) => l.staff_id), s.teacher_id])];
  const { data: people } = await ad.from('profiles').select('id, full_name, role, blocked').in('id', ids);
  const pick = (people || []).find((p) => p.role === 'teacher' && !p.blocked) || (people || []).find((p) => p.id === s.teacher_id);
  return { data: pick ? { full_name: pick.full_name } : null };
}
