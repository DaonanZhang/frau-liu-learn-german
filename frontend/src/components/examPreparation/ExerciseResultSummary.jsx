import { useEffect, useMemo, useRef, useState } from "react";
import "./ExerciseResultSummary.css";

export default function ExerciseResultSummary({ items = [], visible = false }) {
  const highlightTimerRef = useRef(null);
  const navigationTimerRef = useRef(null);
  const [activeTargetId, setActiveTargetId] = useState("");
  const scoredItems = useMemo(() => items.filter((item) => item?.targetId), [items]);
  const correctCount = scoredItems.filter((item) => item.isCorrect).length;
  const wrongItems = scoredItems.filter((item) => !item.isCorrect);
  const accuracy = scoredItems.length ? ((correctCount / scoredItems.length) * 100).toFixed(2) : "0.00";

  useEffect(() => () => {
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    if (navigationTimerRef.current) window.clearTimeout(navigationTimerRef.current);
  }, []);

  function highlight(item) {
    const target = document.getElementById(item.targetId);
    if (!target) return;
    document.querySelectorAll(".exercise-result-target--highlighted").forEach((node) => {
      node.classList.remove("exercise-result-target--highlighted");
    });
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    target.classList.add("exercise-result-target--highlighted");
    setActiveTargetId(item.targetId);
    highlightTimerRef.current = window.setTimeout(() => {
      target.classList.remove("exercise-result-target--highlighted");
      setActiveTargetId((current) => current === item.targetId ? "" : current);
    }, 1800);
  }

  function navigateTo(item) {
    item.onNavigate?.();
    if (document.getElementById(item.targetId)) {
      highlight(item);
      return;
    }
    if (navigationTimerRef.current) window.clearTimeout(navigationTimerRef.current);
    navigationTimerRef.current = window.setTimeout(() => highlight(item), 0);
  }

  if (!visible || !scoredItems.length) return null;

  return (
    <section className="exercise-result-summary" aria-label="练习结果">
      <div className="exercise-result-summary__scores">
        <strong>正确 {correctCount}/{scoredItems.length}</strong>
        <span>正确率 {accuracy}%</span>
      </div>
      {wrongItems.length ? (
        <div className="exercise-result-summary__wrong">
          <span>错题</span>
          <div className="exercise-result-summary__wrong-list">
            {wrongItems.map((item) => (
              <button
                key={item.targetId}
                type="button"
                aria-label={`定位到错题 ${item.number}`}
                aria-current={activeTargetId === item.targetId ? "true" : undefined}
                title={`跳转到第 ${item.number} 题`}
                onClick={() => navigateTo(item)}
              >
                {item.number}
              </button>
            ))}
          </div>
        </div>
      ) : <span className="exercise-result-summary__perfect">全部正确</span>}
    </section>
  );
}
