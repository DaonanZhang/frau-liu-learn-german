import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../api/auth/useAuth.js";
import { showExamPreparationPurchasePrompt } from "../utils/examPreparationTrial.js";
import { examPreparationScope, shouldShowRealExamBadge } from "../utils/examPreparationScope.js";
import RealExamFilter from "../components/examPreparation/RealExamFilter.jsx";
import ExamPreparationCountMeta from "../components/examPreparation/ExamPreparationCountMeta.jsx";
import "./ExerciseSelectionPage.css";

export default function ExerciseSelectionPage({
  backTo,
  backLabel,
  eyebrow,
  title,
  description,
  fetchExercises,
  buildExerciseHref,
  buildCardTitle,
  sortByExternalId = false,
  cardDescription = "Öffne diese Aufgabe und beginne direkt mit dem Training.",
  cardCta = "Übung öffnen",
  emptyMessage = "Zurzeit sind keine Aufgaben verfügbar.",
}) {
  const navigate = useNavigate();
  const { examType, level } = useParams();
  const scope = useMemo(() => examPreparationScope(level, examType), [examType, level]);
  const { user } = useAuth();
  const [realOnly, setRealOnly] = useState(false);
  const [exercises, setExercises] = useState([]);
  const [exerciseCount, setExerciseCount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    let aborted = false;

    async function loadExercises() {
      try {
        setLoading(true);
        setErrorText("");
        setExerciseCount(null);
        setRealOnly(false);
        if (!scope) return;
        const data = await fetchExercises(scope);
        if (!aborted) {
          const results = Array.isArray(data?.results) ? data.results : [];
          setExerciseCount(Number.isFinite(data?.count) ? data.count : results.length);
          setExercises([...results].sort(
            (left, right) => {
              const shouldSortByExternalId = typeof sortByExternalId === "function"
                ? sortByExternalId(scope)
                : sortByExternalId;
              const completionOrder = Number(Boolean(left?.is_completed)) - Number(Boolean(right?.is_completed));
              if (completionOrder !== 0) return completionOrder;
              const lockOrder = Number(Boolean(left?.is_locked)) - Number(Boolean(right?.is_locked));
              if (lockOrder !== 0) return lockOrder;
              if (shouldSortByExternalId) {
                const leftExternalId = Number(left?.exercise_base?.external_id);
                const rightExternalId = Number(right?.exercise_base?.external_id);
                if (Number.isFinite(leftExternalId) && Number.isFinite(rightExternalId)) {
                  return leftExternalId - rightExternalId;
                }
              }
              return 0;
            },
          ));
        }
      } catch (error) {
        if (!aborted) {
          setErrorText(error?.message || "Aufgaben konnten nicht geladen werden.");
        }
      } finally {
        if (!aborted) {
          setLoading(false);
        }
      }
    }

    loadExercises();
    return () => {
      aborted = true;
    };
  }, [fetchExercises, scope, sortByExternalId]);

  if (!scope) return <Navigate to="/modules/exam-preparation" replace />;

  const visibleCount = realOnly
    ? exercises.filter((exercise) => exercise.exercise_base?.is_real_exam).length
    : exerciseCount;

  return (
    <div className="exercise-selection-page">
      <div className="exercise-selection-topbar">
        <Link to={typeof backTo === "function" ? backTo(scope) : backTo} className="exercise-selection-topbar__back">
          {backLabel}
        </Link>
        {scope.examType === "TELC" && !loading && !errorText && exercises.length > 0 ? (
          <RealExamFilter active={realOnly} onChange={setRealOnly} />
        ) : null}
      </div>

      <section className="exercise-selection-hero">
        <div>
          <p className="exercise-selection-hero__eyebrow">{eyebrow}</p>
          <h1 className="exercise-selection-hero__title">{typeof title === "function" ? title(scope) : title}</h1>
          <p className="exercise-selection-hero__copy">
            {typeof description === "function" ? description(scope) : description}
          </p>
          {!loading && !errorText ? <ExamPreparationCountMeta items={[{ value: visibleCount, label: "道题目" }]} /> : null}
        </div>
      </section>

      {loading ? <p className="exercise-selection-state">Aufgaben werden geladen...</p> : null}
      {errorText ? <p className="exercise-selection-state exercise-selection-state--error">{errorText}</p> : null}

      {!loading && !errorText && visibleCount > 0 ? (
        <section className="exercise-selection-grid" aria-label="Aufgabenliste">
          {exercises.map((exercise, index) => {
            if (realOnly && !exercise.exercise_base?.is_real_exam) return null;
            const cardTitle =
              buildCardTitle?.(exercise, index, scope) ||
              exercise?.exercise_base?.title?.trim() ||
              `Übung ${index + 1}`;
            const isRealExam = shouldShowRealExamBadge(exercise?.exercise_base);
            const examType = exercise?.exercise_base?.exam_type?.trim();
            const isLocked = Boolean(exercise?.is_locked);
            const isCompleted = Boolean(exercise?.is_completed);
            const showFreeTrialBadge = Boolean(exercise?.show_free_trial_badge);

            const cardContent = (
              <>
                <div className="exercise-selection-card__top">
                  <div className="exercise-selection-card__meta">
                    <div className="exercise-selection-card__meta-left">
                      {examType ? (
                        <span
                          className="exercise-selection-card__badge exercise-selection-card__badge--exam-type"
                          title="Prüfungsformat"
                        >
                          {examType}
                        </span>
                      ) : null}
                      {isRealExam ? (
                        <span className="exercise-selection-card__badge exercise-selection-card__badge--real">
                          真题
                        </span>
                      ) : null}
                      {showFreeTrialBadge ? (
                        <span
                          className="exercise-selection-card__badge exercise-selection-card__badge--free-trial"
                          aria-label="免费试用"
                        >
                          免费试用
                        </span>
                      ) : null}
                      {isCompleted ? (
                        <span className="exercise-selection-card__badge exercise-selection-card__badge--completed">
                          已完成
                        </span>
                      ) : null}
                    </div>
                    <span className="exercise-selection-card__index">#{index + 1}</span>
                  </div>
                  <h2 className="exercise-selection-card__title">{cardTitle}</h2>
                </div>
                {isLocked ? (
                  <span className="exercise-selection-card__lock" aria-hidden="true">🔒</span>
                ) : null}
                <p className="exercise-selection-card__description">
                  {typeof cardDescription === "function" ? cardDescription(scope) : cardDescription}
                </p>
                <div className="exercise-selection-card__bottom">
                  <span className="exercise-selection-card__cta">
                    {isLocked ? "购买后解锁" : cardCta}
                  </span>
                </div>
              </>
            );

            return isLocked ? (
              <button
                key={exercise.id || index}
                type="button"
                className={["exercise-selection-card", "exercise-selection-card--locked", isCompleted ? "exercise-selection-card--completed" : ""].filter(Boolean).join(" ")}
                onClick={() => showExamPreparationPurchasePrompt(navigate, user, scope)}
              >
                {cardContent}
              </button>
            ) : (
              <Link
                key={exercise.id || index}
                to={buildExerciseHref(exercise, scope)}
                className={["exercise-selection-card", isCompleted ? "exercise-selection-card--completed" : ""].filter(Boolean).join(" ")}
              >
                {cardContent}
              </Link>
            );
          })}
        </section>
      ) : null}

      {!loading && !errorText && visibleCount === 0 ? (
        <p className="exercise-selection-state">{realOnly ? "暂无真题" : emptyMessage}</p>
      ) : null}
    </div>
  );
}
