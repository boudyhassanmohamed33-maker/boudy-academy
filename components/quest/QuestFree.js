'use client';
import { useState } from 'react';
import { useT } from '@/components/LangCtx';
import QuestPlay from '@/components/quest/QuestPlay';

// The free game of a visitor (no course): play until the lives run out or he leaves. The ways to join
// (the contest entry without a course, the transfer numbers) open under the game once the free game ends.
export default function QuestFree({ world, pitch, children }) {
  const t = useT();
  const [ended, setEnded] = useState(false);
  return (
    <>
      <QuestPlay world={world} trial pitch={pitch} onTrialEnd={() => setEnded(true)} />
      {ended && children ? (
        <details className="panel qjoin" open>
          <summary><b>{t('Join the contest without subscribing', 'المشاركة في المسابقة بدون اشتراك')}</b></summary>
          {children}
        </details>
      ) : null}
    </>
  );
}
