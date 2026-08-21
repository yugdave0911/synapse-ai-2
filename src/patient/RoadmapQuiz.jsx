// src/patient/RoadmapQuiz.jsx — the milestone quiz overlay.
// A patient answers ~5 factual multiple-choice questions (generated server-side
// with guardrails) to earn a milestone badge. Pass → onPass(); they can retake
// with a fresh set if they fall short. Makes the roadmap interactive and fun.
import { useEffect, useState } from 'react';
import { getFreshToken } from '../lib/auth';
import Confetti from '../components/Confetti';

export default function RoadmapQuiz({ milestone, onPass, onClose }) {
  const [questions, setQuestions] = useState(null);
  const [pass, setPass] = useState(4);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState({}); // qIndex -> optionIndex
  const [submitted, setSubmitted] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    setSubmitted(false);
    setAnswers({});
    try {
      const token = await getFreshToken();
      const res = await fetch('/.netlify/functions/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({ topic: milestone.quizTopic, milestoneId: milestone.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setQuestions(data.questions);
      setPass(data.pass || Math.max(3, data.questions.length - 1));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const total = questions?.length || 0;
  const score = questions ? questions.reduce((s, q, i) => s + (answers[i] === q.answer ? 1 : 0), 0) : 0;
  const allAnswered = questions && Object.keys(answers).length === total;
  const passed = submitted && score >= pass;

  function choose(qi, oi) {
    if (submitted) return;
    setAnswers((prev) => ({ ...prev, [qi]: oi }));
  }

  function submit() {
    if (!allAnswered) return;
    setSubmitted(true);
  }

  return (
    <div className="sheet-overlay" onClick={onClose}>
      <div className="profile-screen quiz-screen" onClick={(e) => e.stopPropagation()}>
        <div className="profile-head">
          <span className="ct" style={{ margin: 0 }}>
            <span className="quiz-emoji">{milestone.emoji}</span>{milestone.name} quiz
          </span>
          <button className="coach-refresh" onClick={onClose} aria-label="Close"><i className="ti ti-x" /></button>
        </div>

        <div className="profile-body">
          {loading && (
            <div className="quiz-loading">
              <div className="coach-skel">Building your quiz…</div>
            </div>
          )}

          {!loading && error && (
            <>
              <div className="auth-msg err"><i className="ti ti-alert-circle" />{error}</div>
              <button className="bp2" style={{ marginTop: 12 }} onClick={load}><i className="ti ti-refresh" /> Try again</button>
            </>
          )}

          {!loading && !error && questions && (
            <>
              <div className="tip" style={{ marginBottom: 12 }}>
                <i className="ti ti-bulb" />Answer all {total} to earn your badge. You need {pass} correct. No pressure — retake it anytime.
              </div>

              {questions.map((q, qi) => {
                const picked = answers[qi];
                return (
                  <div key={q.id} className="quiz-q card">
                    <div className="quiz-q-stem"><span className="quiz-q-num">{qi + 1}</span>{q.q}</div>
                    <div className="quiz-opts">
                      {q.options.map((opt, oi) => {
                        const isPicked = picked === oi;
                        const isCorrect = oi === q.answer;
                        let cls = 'quiz-opt';
                        if (submitted) {
                          if (isCorrect) cls += ' correct';
                          else if (isPicked) cls += ' wrong';
                        } else if (isPicked) cls += ' picked';
                        return (
                          <button key={oi} className={cls} onClick={() => choose(qi, oi)} disabled={submitted}>
                            <span className="quiz-opt-mark">{String.fromCharCode(65 + oi)}</span>
                            <span className="quiz-opt-txt">{opt}</span>
                            {submitted && isCorrect && <i className="ti ti-check quiz-opt-ic" />}
                            {submitted && isPicked && !isCorrect && <i className="ti ti-x quiz-opt-ic" />}
                          </button>
                        );
                      })}
                    </div>
                    {submitted && q.explain && (
                      <div className="quiz-explain"><i className="ti ti-info-circle" />{q.explain}</div>
                    )}
                  </div>
                );
              })}

              {!submitted ? (
                <button className="bp2" onClick={submit} disabled={!allAnswered}>
                  {allAnswered ? 'Submit answers' : `Answer all ${total} questions`}
                </button>
              ) : passed ? (
                <div className="quiz-result pass">
                  <Confetti />
                  <div className="quiz-result-emoji">{milestone.emoji}🎉</div>
                  <div className="quiz-result-title">Badge earned!</div>
                  <div className="quiz-result-sub">You scored {score}/{total}. You're a {milestone.name}!</div>
                  <button className="bp2" style={{ marginTop: 14 }} onClick={() => onPass(score, total)}>
                    <i className="ti ti-award" /> Claim your badge
                  </button>
                </div>
              ) : (
                <div className="quiz-result fail">
                  <div className="quiz-result-emoji">💪</div>
                  <div className="quiz-result-title">So close — {score}/{total}</div>
                  <div className="quiz-result-sub">You needed {pass}. Review the answers above, then try a fresh set.</div>
                  <button className="bp2" style={{ marginTop: 14 }} onClick={load}><i className="ti ti-refresh" /> Try a new quiz</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
