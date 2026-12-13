'use client';
import { useActionState, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { requestManualPayment } from '@/app/actions/student';
import { useT } from '@/components/LangCtx';

function Copy({ text }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn sm ghost copy" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch {}
    }}>{done ? 'Copied ✓' : 'Copy'}</button>
  );
}

// Pay by Vodafone Cash or InstaPay, then send "I paid" with the sender number and a screenshot.
export default function ManualPay({ subjectId, userId, monthPrice, termPrice, termLabel, oldTerm, settings }) {
  const t = useT();
  const [state, act, pending] = useActionState(requestManualPayment, null);
  const [plan, setPlan] = useState('month');
  const [path, setPath] = useState('');
  const [preview, setPreview] = useState('');
  const [up, setUp] = useState('');
  const amount = plan === 'term' ? termPrice : monthPrice;

  async function onFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { setUp('Please choose an image.'); return; }
    if (f.size > 8 * 1024 * 1024) { setUp('The image is larger than 8 MB.'); return; }
    setPreview(URL.createObjectURL(f)); setUp('Uploading…');
    const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const p = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabaseBrowser().storage.from('receipts').upload(p, f, { contentType: f.type });
    if (error) { setUp('The image could not be uploaded. Please try again.'); setPath(''); return; }
    setPath(p); setUp('');
  }

  if (state?.ok) return <div className="panel okbox"><b>✓ {state.ok}</b></div>;

  return (
    <form action={act} className="subBox mpay">
      <input type="hidden" name="subject_id" value={subjectId} />
      <input type="hidden" name="receipt_path" value={path} />
      <label className="opt">
        <input type="radio" name="plan" value="month" checked={plan === 'month'} onChange={() => setPlan('month')} /> <b>{t('Monthly', 'شهري')}</b>
        <div className="p">{monthPrice}</div>
      </label>
      <label className="opt">
        <input type="radio" name="plan" value="term" checked={plan === 'term'} onChange={() => setPlan('term')} /> <b>{termLabel}</b>
        <div className="p">{termPrice}</div>
        {oldTerm && <div className="small">{oldTerm}</div>}
      </label>

      <div className="steps">
        <div className="st"><span className="n">1</span>
          <div>{t('Transfer', 'تحويل')}{' '}<b>{amount}</b> to:
            {settings.vodafone_cash && <div className="acct"><span>{t('Vodafone Cash', 'فودافون كاش')}</span><b>{settings.vodafone_cash}</b><Copy text={settings.vodafone_cash} /></div>}
            {settings.instapay && <div className="acct"><span>{t('InstaPay', 'إنستاباي')}</span><b>{settings.instapay}</b><Copy text={settings.instapay} /></div>}
            {settings.note && <div className="small mut">{settings.note}</div>}
          </div>
        </div>
        <div className="st"><span className="n">2</span>
          <div style={{ flex: 1 }}>
            <label className="f">{t('Sent from (number or name)', 'تم التحويل من (رقم أو اسم)')}<input name="sender" dir="auto" placeholder={t('e.g. 010xxxxxxxx', 'مثال: 010xxxxxxxx')} required /></label>
            <label className="drop sm">
              {preview ? <img src={preview} alt="Transfer receipt" /> : <span>{t('Upload the transfer receipt (screenshot)', 'ارفع إيصال التحويل (لقطة شاشة)')}</span>}
              <input type="file" accept="image/*" onChange={onFile} />
            </label>
            {up && <p className="small mut">{up}</p>}
          </div>
        </div>
      </div>
      {state?.error && <p className="err">{state.error}</p>}
      <div className="act">
        <span className="small mut">{t('The course opens once the transfer is confirmed.', 'يُفتح الكورس بعد تأكيد التحويل.')}</span>
        <button className="btn" type="submit" disabled={pending || up === 'Uploading…'}>{pending ? 'Sending…' : 'I have transferred'}</button>
      </div>
    </form>
  );
}
