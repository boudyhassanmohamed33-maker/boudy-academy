'use client';
import QuestPlay from '@/components/quest/QuestPlay';

// The free game of a student with no course: play until the lives run out or they leave.
// The contest signup (paid entry, transfer numbers) is always on the game page under the game (#join).
export default function QuestFree({ world, pitch }) {
  return <QuestPlay world={world} trial pitch={pitch} />;
}
