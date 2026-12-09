import { useEffect } from "react";

export default function useExamPracticeTimerStatus({ loading, completed }) {
  useEffect(() => {
    if (loading) return;
    window.dispatchEvent(new CustomEvent("exam-practice-timer-status", {
      detail: { completed: Boolean(completed) },
    }));
  }, [completed, loading]);
}
