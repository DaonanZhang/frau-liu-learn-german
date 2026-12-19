import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { examPreparationScope, shouldShowRealExamBadge } from "../utils/examPreparationScope.js";
import {
  fetchReadingAdMatchingExerciseDetail,
} from "../api/exam_preparation/readingAdMatching.js";
import {
  fetchReadingAdMatchingItemStates,
  saveReadingAdMatchingItemState,
} from "../api/exam_preparation/userExerciseStates.js";
import { hasCompleteGradedAttempt } from "../utils/examExerciseCompletion.js";
import ExamActionButton from "../components/examPreparation/ExamActionButton.jsx";
import ExerciseResultSummary from "../components/examPreparation/ExerciseResultSummary.jsx";
import {
  AnnotatableTextRegion,
  ExamTextAnnotationProvider,
  examDictionaryCollectionKey,
  useExamTextAnnotations,
} from "../components/examPreparation/ExamTextAnnotations.jsx";
import ReadingAdMatchingWorkspace from "../components/examPreparation/ReadingAdMatchingWorkspace.jsx";
import { exerciseAnnotationScope } from "../utils/examTextAnnotations.js";
import useExamPracticeTimerStatus from "../hooks/useExamPracticeTimerStatus.js";
import "./ReadingAdMatchingPage.css";

const FALLBACK_INSTRUCTION =
  "Lesen sie die Situationen 1-10 und die Anzeigen a-l. Finden sie für jede die passende Anzeige. Sie können jede Anzeige nur einmal benutzen. Markieren sie Ihre Lösungen für die Aufgaben 1–10 auf dem Antwortbogen. Wenn Sie zu einer Situation keine Anzeige finden, markieren Sie x.";

function ReadingAdMatchingActions({ isChecked, items, answeredCount, handleCheck, onReset, allowUnanswered = false }) {
  const { clearAnnotations } = useExamTextAnnotations();

  return (
    <div className="reading-ad-actions">
      <ExamActionButton
        className="reading-ad-check-btn"
        disabled={isChecked || !items.length || (!allowUnanswered && answeredCount !== items.length)}
        onClick={handleCheck}
        label="Prüfen"
        icon="check"
      />
      {isChecked ? (
        <ExamActionButton
          className="reading-ad-reset-btn"
          onClick={() => {
            onReset();
            clearAnnotations();
          }}
          label="Wiederholen"
          icon="rotate"
        />
      ) : null}
    </div>
  );
}

export default function ReadingAdMatchingPage() {
  const { exerciseId } = useParams();
  const scope = examPreparationScope(useParams().level);
  const [exercise, setExercise] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [answers, setAnswers] = useState({});
  const [isChecked, setIsChecked] = useState(false);
  const [favoritedByItemId, setFavoritedByItemId] = useState({});
  const [favoritePendingByItemId, setFavoritePendingByItemId] = useState({});
  const [workspaceResetKey, setWorkspaceResetKey] = useState(0);
  useExamPracticeTimerStatus({ loading, completed: isChecked });

  useEffect(() => {
    let aborted = false;

    async function loadExercise() {
      try {
        setLoading(true);
        setErrorText("");

        if (!exerciseId) {
          throw new Error("No reading ad matching exercise selected.");
        }

        const detail = await fetchReadingAdMatchingExerciseDetail(exerciseId, scope);
        if (!aborted) {
          setExercise(detail || null);
          const stateData = await fetchReadingAdMatchingItemStates(exerciseId);
          if (aborted) {
            return;
          }
          const nextAnswers = {};
          const nextFavorited = {};
          const stateResults = Array.isArray(stateData?.results) ? stateData.results : [];
          stateResults.forEach((stateItem) => {
            const itemId = stateItem?.item;
            const selectedAdKey = stateItem?.answer_payload?.selected_ad_key;
            if (itemId && selectedAdKey) {
              nextAnswers[itemId] = selectedAdKey;
            }
            if (itemId) {
              nextFavorited[itemId] = Boolean(stateItem?.is_favorited);
            }
          });
          setFavoritedByItemId(nextFavorited);
          const itemCount = Array.isArray(detail?.items) ? detail.items.length : 0;
          setAnswers(nextAnswers);
          setIsChecked(hasCompleteGradedAttempt(stateResults, itemCount));
        }
      } catch (error) {
        if (!aborted) {
          setErrorText(error?.message || "Failed to load exercise.");
        }
      } finally {
        if (!aborted) {
          setLoading(false);
        }
      }
    }

    loadExercise();

    return () => {
      aborted = true;
    };
  }, [exerciseId]);

  const items = useMemo(() => {
    return Array.isArray(exercise?.items) ? exercise.items : [];
  }, [exercise]);
  const heroTitle = useMemo(() => {
    if (scope?.level === "C1" && exercise?.exercise_base?.title?.trim()) {
      return exercise.exercise_base.title.trim();
    }
    return `Übung ${exercise?.exercise_base?.external_id || exercise?.id || exerciseId || ""}`.trim();
  }, [exercise, exerciseId, scope?.level]);

  const answeredCount = useMemo(() => {
    return Object.values(answers).filter(Boolean).length;
  }, [answers]);
  const annotationScope = exercise
    ? exerciseAnnotationScope(exercise.exercise_base.exercise_type, exercise.id)
    : null;

  async function toggleFavorite(item) {
    const nextValue = !favoritedByItemId[item.id];
    setFavoritePendingByItemId((previous) => ({ ...previous, [item.id]: true }));
    try {
      await saveReadingAdMatchingItemState({
        item: item.id,
        is_favorited: nextValue,
        answer_payload: {
          selected_ad_key: answers[item.id] || "",
        },
        is_correct: answers[item.id] === item.correct_ad?.ad_key,
      });
      setFavoritedByItemId((previous) => ({ ...previous, [item.id]: nextValue }));
    } catch (error) {
      setErrorText(error?.message || "Favorit konnte nicht gespeichert werden.");
    } finally {
      setFavoritePendingByItemId((previous) => ({ ...previous, [item.id]: false }));
    }
  }

  async function handleCheck() {
    setIsChecked(true);

    try {
      await Promise.all(
        items.map((item) =>
          saveReadingAdMatchingItemState({
            item: item.id,
            is_favorited: Boolean(favoritedByItemId[item.id]),
            answer_payload: {
              selected_ad_key: answers[item.id] || "",
            },
            is_correct: answers[item.id] === item.correct_ad?.ad_key,
          })
        )
      );
    } catch (error) {
      setErrorText(error?.message || "Antworten konnten nicht gespeichert werden.");
    }
  }

  if (loading) {
    return (
      <div className="reading-ad-page">
        <div className="reading-ad-shell">
          <p className="reading-ad-loading">Loading reading ad matching exercise...</p>
        </div>
      </div>
    );
  }

  if (errorText) {
    return (
      <div className="reading-ad-page">
        <div className="reading-ad-shell">
          <p className="reading-ad-error">{errorText}</p>
        </div>
      </div>
    );
  }

  return (
    <ExamTextAnnotationProvider
      scope={annotationScope}
      dictionaryCollectionKey={examDictionaryCollectionKey(exercise, scope)}
      dictionaryEnabled={Boolean(examDictionaryCollectionKey(exercise, scope))}
    >
      <div className="reading-ad-page">
        <div className="reading-ad-shell">
        <div className="reading-ad-topbar">
          <Link to={`/modules/exam-preparation/${scope?.levelPath || "b1"}/lesen/ad-matching`} className="reading-ad-topbar__back">
            ← Zurück zu Lesen
          </Link>
          <span className="reading-ad-topbar__meta">
            {exercise?.exercise_base?.level || scope?.level} · {exercise?.exercise_base?.external_id || "001"}
          </span>
        </div>

        <section className="reading-ad-hero">
          <div className="reading-ad-hero__main">
            <h1 className="reading-ad-hero__title">{heroTitle}</h1>
          </div>
          {exercise?.exercise_base?.exam_type || exercise?.exercise_base?.level || scope?.level || exercise?.exercise_base?.difficulty || shouldShowRealExamBadge(exercise?.exercise_base) ? (
            <div className="reading-ad-hero__badges">
              {exercise?.exercise_base?.exam_type ? <span className="reading-ad-hero__badge reading-ad-hero__badge--exam-type">{exercise.exercise_base.exam_type}</span> : null}
              {exercise?.exercise_base?.level || scope?.level || exercise?.exercise_base?.difficulty ? (
                <span className="reading-ad-hero__badge">
                  难度：{exercise.exercise_base.level || scope?.level || exercise.exercise_base.difficulty}
                </span>
              ) : null}
              {shouldShowRealExamBadge(exercise?.exercise_base) ? (
                <span className="reading-ad-hero__badge reading-ad-hero__badge--real">
                  真题
                </span>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="reading-ad-instruction">
          <div className="reading-ad-instruction__header">
            <span className="reading-ad-instruction__label">Anleitung</span>
          </div>
          <AnnotatableTextRegion regionId="task" as="p">
            {scope?.level === "C1"
              ? "Lesen Sie den Text mit den Abschnitten A–E und ordnen Sie jeder Aussage den passenden Abschnitt zu. Ein Abschnitt kann mehrfach gewählt werden; Fragen können unbeantwortet bleiben."
              : exercise?.instruction || FALLBACK_INSTRUCTION}
          </AnnotatableTextRegion>
        </section>

        <ReadingAdMatchingWorkspace
          key={`${exercise?.id || "exercise"}-${workspaceResetKey}`}
          exercise={exercise}
          answers={answers}
          review={isChecked}
          annotationsEnabled
          allowRepeated={scope?.level === "C1"}
          showAllAds={scope?.level === "C1"}
          showVersion2Label={scope?.level === "C1"}
          onAnswer={(itemId, adKey) => {
            setAnswers((previous) => ({ ...previous, [itemId]: adKey }));
          }}
          favoriteFor={(item) => ({
            isFavorited: Boolean(favoritedByItemId[item.id]),
            pending: Boolean(favoritePendingByItemId[item.id]),
            onClick: () => toggleFavorite(item),
          })}
        />

        <ExerciseResultSummary
          visible={isChecked}
          items={items.map((item) => ({
            targetId: `exercise-result-reading-ad-${item.id}`,
            number: item.item_number,
            isCorrect: answers[item.id] === item.correct_ad?.ad_key,
            onNavigate: () => document.querySelector(`[data-reading-ad-item-id="${item.id}"]`)?.click(),
          }))}
        />

        <ReadingAdMatchingActions
          isChecked={isChecked}
          items={items}
          answeredCount={answeredCount}
          allowUnanswered={scope?.level === "C1"}
          handleCheck={handleCheck}
          onReset={() => {
            setAnswers({});
            setIsChecked(false);
            setWorkspaceResetKey((value) => value + 1);
          }}
        />
        </div>
      </div>
    </ExamTextAnnotationProvider>
  );
}
