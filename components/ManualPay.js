'use client';
import { useActionState, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { requestManualPayment } from '@/app/actions/student';

function Copy({ text }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn sm ghost copy" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch {}
    }}>{done ? 'اتنسخ ✓' : 'انسخ'}</button>
  );
}

// Pay by Vodafone Cash or InstaPay, then send "I paid" with the sender number and a screenshot.
export default function ManualPay({ subjectId, userId, monthPrice, termPrice, termLabel, oldTerm, settings }) {
  const [state, act, pending] = useActionState(requestManualPayment, null);
  const [plan, setPlan] = useState('month');
  const [path, setPath] = useState('');
  const [preview, setPreview] = useState('');
  const [up, setUp] = useState('');
  const amount = plan === 'term' ? termPrice : monthPrice;

  async function onFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { setUp('ارفع صورة بس.'); return; }
    if (f.size > 8 * 1024 * 1024) { setUp('الصورة أكبر من 8 ميجا.'); return; }
    setPreview(URL.createObjectURL(f)); setUp('بنرفع الصورة...');
    const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const p = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabaseBrowser().storage.from('receipts').upload(p, f, { contentType: f.type });
    if (error) { setUp('الصورة ما اترفعتش، جرّب تاني.'); setPath(''); return; }
    setPath(p); setUp('');
  }

  if (state?.ok) return <div className="panel okbox"><b>✓ {state.ok}</b></div>;

  return (
    <form action={act} className="subBox mpay">
      <input type="hidden" name="subject_id" value={subjectId} />
      <input type="hidden" name="receipt_path" value={path} />
      <label className="opt">
        <input type="radio" name="plan" value="month" checked={plan === 'month'} onChange={() => setPlan('month')} /> <b>اشتراك شهر</b>
        <div className="p">{monthPrice}</div>
      </label>
      <label className="opt">
        <input type="radio" name="plan" value="term" checked={plan === 'term'} onChange={() => setPlan('term')} /> <b>{termLabel}</b>
        <div className="p">{termPrice}</div>
        {oldTerm && <div className="small">{oldTerm}</div>}
      </label>

      <div className="steps">
        <div className="st"><span className="n">1</span>
          <div>حوّل <b>{amount}</b> على:
            {settings.vodafone_cash && <div className="acct"><span>📱 فودافون كاش</span><b dir="ltr">{settings.vodafone_cash}</b><Copy text={settings.vodafone_cash} /></div>}
            {settings.instapay && <div className="acct"><span>🏦 إنستاباي</span><b dir="ltr">{settings.instapay}</b><Copy text={settings.instapay} /></div>}
            {settings.note && <div className="small mut">{settings.note}</div>}
          </div>
        </div>
        <div className="st"><span className="n">2</span>
          <div style={{ flex: 1 }}>
            <label className="f">الرقم أو الاسم اللي حوّلت منه<input name="sender" dir="auto" placeholder="مثلًا 010xxxxxxxx" required /></label>
            <label className="drop sm">
              {preview ? <img src={preview} alt="صورة التحويل" /> : <span>📷 ارفع صورة التحويل (سكرين شوت)</span>}
              <input type="file" accept="image/*" onChange={onFile} />
            </label>
            {up && <p className="small mut">{up}</p>}
          </div>
        </div>
      </div>
      {state?.error && <p className="err">{state.error}</p>}
      <div className="act">
        <span className="small mut">المادة بتتفتح أول ما المدرس يتأكد من التحويل.</span>
        <button className="btn" type="submit" disabled={pending || up === 'بنرفع الصورة...'}>{pending ? 'بنبعت...' : 'أنا حوّلت ✓'}</button>
      </div>
    </form>
  );
}
