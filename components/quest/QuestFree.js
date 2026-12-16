'use client';
import QuestPlay from '@/components/quest/QuestPlay';

// The free game of a student with no course or pass: played as often as the admin allows (no questions, never ranked).
// The draw signup (paid entry, transfer numbers) is always on the game page under the game (#join).
export default function QuestFree({ world, pitch, joinHref = '#join', coursesHref = null }) {
  return <QuestPlay world={world} trial pitch={pitch} joinHref={joinHref} coursesHref={coursesHref} />;
}
