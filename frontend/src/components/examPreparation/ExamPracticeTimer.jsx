import { useEffect, useState } from "react";
import "./ExamPracticeTimer.css";

const PRACTICE_EXERCISE_PATH = /^\/modules\/exam-preparation\/(b1|b2|c1)\/(schreiben|sprachbausteine\/(?:cloze-choice|cloze-matching)|hoeren\/(?:short-text-prep|short-text-once|dialog-twice)|lesen\/(?:cloze-matching|title-matching|understanding|ad-matching)|sprechen\/teil-[1-3])\/\d+\/?$/i;

function shouldShowExamPracticeTimer(pathname) {
  const match = String(pathname || "").match(PRACTICE_EXERCISE_PATH);
  if (!match) return false;
  const level = match[1].toLowerCase();
  const section = match[2].toLowerCase();
  if (section === "schreiben") return false;
  return !(level === "c1" && ["sprechen/teil-1", "sprechen/teil-2"].includes(section));
}

function formatElapsed(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return [hours, minutes, rest]
    .filter((_, index) => hours > 0 || index > 0)
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export default function ExamPracticeTimer({ pathname }) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [statusReady, setStatusReady] = useState(false);
  const visible = shouldShowExamPracticeTimer(pathname);

  useEffect(() => {
    function handleStatus(event) {
      const nextCompleted = Boolean(event.detail?.completed);
      setStatusReady(true);
      setCompleted(nextCompleted);
      setRunning(!nextCompleted);
      if (!nextCompleted) setElapsedSeconds(0);
    }
    window.addEventListener("exam-practice-timer-status", handleStatus);
    return () => window.removeEventListener("exam-practice-timer-status", handleStatus);
  }, []);

  useEffect(() => {
    if (!visible || !running) return undefined;
    const timerId = window.setInterval(() => setElapsedSeconds((seconds) => seconds + 1), 1000);
    return () => window.clearInterval(timerId);
  }, [running, visible]);

  if (!visible) return null;

  return (
    <aside className="exam-practice-timer" aria-label="练习计时器">
      <div>
        <span className="exam-practice-timer__label">练习用时</span>
        <strong className="exam-practice-timer__time" role="timer" aria-live="off">
          {formatElapsed(elapsedSeconds)}
        </strong>
      </div>
      <div className="exam-practice-timer__actions">
        <button
          type="button"
          aria-label={running ? "暂停计时" : "继续计时"}
          title={running ? "暂停计时" : "继续计时"}
          disabled={!statusReady || completed}
          onClick={() => setRunning((value) => !value)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d={running ? "M7 5h4v14H7zM15 5h4v14h-4z" : "m7 4 13 8-13 8z"} fill="currentColor" />
          </svg>
        </button>
        <button type="button" aria-label="重置计时" title="重置计时" disabled={!statusReady || completed} onClick={() => setElapsedSeconds(0)}>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M4 12a8 8 0 1 0 2.34-5.66L4 8.7M4 4v4.7h4.7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </aside>
  );
}
