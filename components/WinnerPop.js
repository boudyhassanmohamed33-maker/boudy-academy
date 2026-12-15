'use client';
import { useEffect, useState } from 'react';
import { useT } from '@/components/LangCtx';
import { Confetti } from '@/components/RequestButton';

// A celebration card for the announced winner, shown once on each device (closing it remembers this winner).
export default function WinnerPop({ id, code, prize, note, score, photo }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let seen = '';
    try { seen = localStorage.getItem('baWinner') || ''; } catch { /* private mode */ }
    if (seen === id) return undefined;
    const k = setTimeout(() => setOpen(true), 600);
    return () => clearTimeout(k);
  }, [id]);
  if (!open) return null;
  const close = () => { try { localStorage.setItem('baWinner', id); } catch { /* private mode */ } setOpen(false); };
  return (
    <div className="winpop" role="dialog" aria-modal="true" aria-label={t('Winner', 'الفائز')} onClick={close}>
      <div className="wincard" onClick={(e) => e.stopPropagation()} dir="auto">
        <Confetti />
        <div className="wintrophy" aria-hidden="true">🏆</div>
        <p className="small" style={{ margin: 0 }}>{t('BoUdy Quest winner', 'فائز تحدّي BoUdy')}</p>
        {photo ? <img src={photo} alt="" className="winphoto" /> : <span className="winphoto ini" aria-hidden="true">⭐</span>}
        <h2 dir="ltr" style={{ margin: '6px 0 0' }}>{code}</h2>
        <p className="small" style={{ margin: '2px 0 0' }}>{t(`${score} points`, `${score} نقطة`)}</p>
        {prize && <p className="winprize">{prize}</p>}
        {note && <p className="small" style={{ margin: '4px 0 0' }}>{note}</p>}
        <p className="small" style={{ margin: '10px 0 0' }}>{t('Congratulations! Play BoUdy Quest and be the next winner.', 'مبروك! العب تحدّي BoUdy وكن الفائز القادم.')}</p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap' }}>
          <a className="btn" href="/quest" onClick={close}>{t('Play now', 'العب الآن')}</a>
          <button type="button" className="btn ghost" onClick={close}>{t('Close', 'إغلاق')}</button>
        </div>
      </div>
    </div>
  );
}
