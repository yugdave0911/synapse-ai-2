// src/patient/Roadmap.jsx — transition-readiness milestones, gamified.
// Check off the self-reflection tasks, then PASS A SHORT QUIZ to earn the
// milestone badge. A milestone unlocks only once the previous one is earned.
// (Offline / no-Supabase demo keeps the old behavior: finishing the tasks earns
// the badge, since the quiz needs the server-side LLM.)
import { useEffect, useRef, useState } from 'react';
import { useKeyValueRow } from '../lib/store';
import { isSupabaseConfigured } from '../lib/supabase';
import { MILESTONES } from './data/wellness';
import RoadmapQuiz from './RoadmapQuiz';
import Confetti from '../components/Confetti';
import ScreenSkeleton from '../components/ScreenSkeleton';

const quizKey = (msId) => `quiz_${msId}`;

export default function Roadmap() {
  const [progress, setProgress, loading] = useKeyValueRow('roadmapProgress', 'roadmap_progress');
  const [quizFor, setQuizFor] = useState(null); // milestone object or null
  const [celebrate, setCelebrate] = useState(false);
  const [openMs, setOpenMs] = useState(0); // which milestone accordion is open

  const quizRequired = isSupabaseConfigured;

  const doneCount = (ms) => ms.tasks.filter((t) => progress[t.id]).length;
  const tasksComplete = (ms) => doneCount(ms) === ms.tasks.length;
  // "Earned" = the badge is yours. Needs the quiz when the server is available;
  // offline it falls back to just finishing the tasks.
  const isEarned = (ms) => (quizRequired ? !!progress[quizKey(ms.id)] : tasksComplete(ms));

  const toggle = (taskId, unlocked) => {
    if (!unlocked) return;
    setProgress((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const onQuizPass = (ms) => {
    setProgress((prev) => ({ ...prev, [quizKey(ms.id)]: true }));
    setQuizFor(null);
  };

  function reset() {
    if (confirm('Reset all roadmap progress and badges?')) setProgress({});
  }

  const totalTasks = MILESTONES.reduce((s, ms) => s + ms.tasks.length, 0);
  const totalDone = MILESTONES.reduce((s, ms) => s + doneCount(ms), 0);
  const earnedCount = MILESTONES.filter(isEarned).length;
  const allDone = earnedCount === MILESTONES.length;
  const current = allDone ? MILESTONES[MILESTONES.length - 1] : MILESTONES[earnedCount];
  const pct = Math.round((totalDone / totalTasks) * 100);

  // Celebrate the moment a new badge is earned (quiz pass or offline task-earn).
  const prevEarned = useRef(earnedCount);
  useEffect(() => {
    if (earnedCount > prevEarned.current) setCelebrate(true);
    prevEarned.current = earnedCount;
  }, [earnedCount]);

  // Once progress loads, auto-open the milestone the patient is working on.
  const syncedOpen = useRef(false);
  useEffect(() => {
    if (syncedOpen.current || !Object.keys(progress).length) return;
    syncedOpen.current = true;
    const cur = MILESTONES.findIndex((ms) => !isEarned(ms));
    setOpenMs(cur === -1 ? MILESTONES.length - 1 : cur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress]);

  if (loading) return <ScreenSkeleton rows={4} />;

  return (
    <div className="sec active">
      {celebrate && <Confetti onDone={() => setCelebrate(false)} />}
      <div className="tip">
        <i className="ti ti-rocket" />Complete each milestone's tasks, then pass a quick quiz to earn its badge. Earn a badge to unlock the next milestone.
      </div>

      <div className="rm-hero">
        <div className="rm-hero-row">
          <div className="rm-hero-txt">
            <div className="rm-hero-eyebrow">{allDone ? 'All milestones earned 🎉' : `Level ${earnedCount + 1} · ${current.name}`}</div>
            <div className="rm-hero-big">{pct}<span>%</span></div>
            <div className="rm-hero-sub">ready for adult care</div>
          </div>
          <span className="rm-hero-badge">{allDone ? '🏆' : current.emoji}</span>
        </div>
        <div className="rm-hero-bar"><span style={{ width: `${pct}%` }} /></div>
        <div className="rm-hero-foot">{earnedCount}/{MILESTONES.length} badges · {totalDone}/{totalTasks} steps done</div>
      </div>

      {/* Earned badges showcase */}
      <div className="card">
        <div className="ct"><i className="ti ti-award" />Your badges</div>
        <div className="badge-row">
          {MILESTONES.map((ms) => {
            const earned = isEarned(ms);
            return (
              <div key={ms.id} className={`badge-chip ${earned ? 'earned' : 'locked'}`} style={{ '--ms': ms.color }}>
                <span className="badge-emoji">{earned ? ms.emoji : '🔒'}</span>
                <span className="badge-name">{ms.name}</span>
              </div>
            );
          })}
        </div>
      </div>

      {MILESTONES.map((ms, i) => {
        const done = doneCount(ms);
        const tasksDone = tasksComplete(ms);
        const earned = isEarned(ms);
        const unlocked = i === 0 || isEarned(MILESTONES[i - 1]);
        const mpct = Math.round((done / ms.tasks.length) * 100);
        const showQuizCta = quizRequired && unlocked && tasksDone && !earned;
        const open = openMs === i;
        return (
          <div key={ms.id} className={`card ms-card ${unlocked ? '' : 'locked'} ${open ? 'open' : ''}`} style={{ '--ms': ms.color }}>
            <button className="ms-head-btn" onClick={() => setOpenMs(open ? -1 : i)}>
              <span className="ms-emoji">{unlocked ? ms.emoji : '🔒'}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="ms-level">{ms.level}{earned && <span className="ms-done"><i className="ti ti-circle-check" /> Earned</span>}</div>
                <div className="ms-name">{ms.name}</div>
              </div>
              <div className="ms-prog">{done}/{ms.tasks.length}</div>
              <i className="ti ti-chevron-down ms-chev" />
            </button>
            <div className="bw" style={{ marginTop: 10, marginBottom: open ? 12 : 0 }}>
              <div className="bf" style={{ width: `${mpct}%`, background: ms.color }} />
            </div>

            {open && (
              <div className="ms-body">
                <div className="ms-sub">{ms.subtitle}</div>
                {unlocked ? (
                  <>
                    {ms.tasks.map((t) => (
                      <div key={t.id} className={`qi ${progress[t.id] ? 'dq' : ''}`} onClick={() => toggle(t.id, unlocked)} style={{ cursor: 'pointer' }}>
                        <div className={`qc ${progress[t.id] ? 'ck' : ''}`} style={progress[t.id] ? { background: ms.color, borderColor: ms.color } : undefined}>
                          {progress[t.id] && <i className="ti ti-check" style={{ fontSize: 'var(--fs-3)' }} />}
                        </div>
                        <span className="qt">{t.text}</span>
                      </div>
                    ))}

                    {showQuizCta && (
                      <button className="bp2 quiz-cta" style={{ background: ms.color }} onClick={() => setQuizFor(ms)}>
                        <i className="ti ti-target-arrow" /> Take the quiz to earn your badge
                      </button>
                    )}
                    {earned && (
                      <div className="quiz-earned"><span>{ms.emoji}</span> Badge earned — nice work!{' '}
                        <button className="quiz-retake" onClick={() => setQuizFor(ms)}>Retake quiz</button>
                      </div>
                    )}
                    {quizRequired && !tasksDone && (
                      <div className="em" style={{ padding: '6px 0 0' }}>Check off all tasks to unlock the quiz.</div>
                    )}
                  </>
                ) : (
                  <div className="em" style={{ padding: '8px 0' }}>Earn the {MILESTONES[i - 1].name} badge to unlock</div>
                )}
              </div>
            )}
          </div>
        );
      })}

      <div style={{ paddingBottom: 8 }}>
        <button className="bs" onClick={reset}><i className="ti ti-trash" /> Reset roadmap progress</button>
      </div>

      {quizFor && (
        <RoadmapQuiz
          milestone={quizFor}
          onPass={() => onQuizPass(quizFor)}
          onClose={() => setQuizFor(null)}
        />
      )}
    </div>
  );
}
