import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { examPreparationLevelPath, examPreparationScope, shouldShowRealExamBadge } from "../utils/examPreparationScope.js";
import {
  fetchClozeMatchingExerciseDetail,
} from "../api/exam_preparation/clozeExercises.js";
import {
  fetchClozeMatchingBlankStates,
  saveClozeMatchingBlankState,
} from "../api/exam_preparation/userExerciseStates.js";
import { hasCompleteGradedAttempt } from "../utils/examExerciseCompletion.js";
import ExamActionButton from "../components/examPreparation/ExamActionButton.jsx";
import ExerciseResultSummary from "../components/examPreparation/ExerciseResultSummary.jsx";
import ExerciseFavoriteButton from "../components/examPreparation/ExerciseFavoriteButton.jsx";
import FormattedExplanation from "../components/examPreparation/FormattedExplanation.jsx";
import {
  AnnotatableTextRegion,
  ExamTextAnnotationProvider,
  examDictionaryCollectionKey,
  useExamTextAnnotations,
} from "../components/examPreparation/ExamTextAnnotations.jsx";
import { exerciseAnnotationScope } from "../utils/examTextAnnotations.js";
import { stopDownwardScrollChainAtBottom } from "../utils/scrollBoundary.js";
import { useClozeAnnotationLayout } from "./clozeAnnotationLayout.js";
import useExamPracticeTimerStatus from "../hooks/useExamPracticeTimerStatus.js";
import "./ClozeExercisePage.css";

const FALLBACK_INSTRUCTION =
  "Lesen Sie den folgenden Text. Welcher Ausdruck passt am besten in die Lücken?";

function renderParts(content) {
  return String(content || "").split(/(\{\{blank_\d+\}\})/g).filter(Boolean);
}

function renderParagraphs(content) {
  return String(content || "")
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => renderParts(paragraph));
}

function extractBlankKey(token) {
  return token.replace(/[{}]/g, "");
}

function findPointerDropTarget(clientX, clientY) {
  const target = document.elementFromPoint(clientX, clientY);
  const blankElement = target?.closest("[data-cloze-blank-key]");
  return {
    blankKey: blankElement?.dataset.clozeBlankKey || "",
    isPool: Boolean(target?.closest("[data-cloze-pool]")),
  };
}

function ClozeMatchingResetAction({ onReset }) {
  const { clearAnnotations } = useExamTextAnnotations();

  return (
    <ExamActionButton
      className="cloze-reset-btn"
      onClick={() => {
        onReset();
        clearAnnotations();
      }}
      label="Wiederholen"
      icon="rotate"
    />
  );
}

export default function ClozeMatchingPage() {
  const { examType, exerciseId, level } = useParams();
  const scope = useMemo(() => examPreparationScope(level, examType), [examType, level]);
  const [exercise, setExercise] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [answers, setAnswers] = useState({});
  const [isChecked, setIsChecked] = useState(false);
  const [favoritedByBlankId, setFavoritedByBlankId] = useState({});
  const [favoritePendingByBlankId, setFavoritePendingByBlankId] = useState({});
  const [saveStateText, setSaveStateText] = useState("");
  const [draggedOptionKey, setDraggedOptionKey] = useState("");
  const [dragSourceBlankKey, setDragSourceBlankKey] = useState("");
  const [activeDropBlankKey, setActiveDropBlankKey] = useState("");
  const [activeBlankKey, setActiveBlankKey] = useState("");
  const [isPoolDropActive, setIsPoolDropActive] = useState(false);
  const [touchDragPosition, setTouchDragPosition] = useState(null);
  const touchDragRef = useRef(null);
  useExamPracticeTimerStatus({ loading, completed: isChecked });

  useEffect(() => {
    let aborted = false;

    async function loadExercise() {
      try {
        setLoading(true);
        setErrorText("");
        setSaveStateText("");
        if (!exerciseId) {
          throw new Error("No cloze matching exercise selected.");
        }
        const detail = await fetchClozeMatchingExerciseDetail(exerciseId, scope);
        if (!aborted) {
          setExercise(detail || null);
          const stateData = await fetchClozeMatchingBlankStates(exerciseId);
          if (aborted) {
            return;
          }
          const nextAnswers = {};
          const nextFavorited = {};
          const stateResults = Array.isArray(stateData?.results) ? stateData.results : [];
          stateResults.forEach((stateItem) => {
            const blankId = stateItem?.blank;
            const selectedOptionKey = stateItem?.answer_payload?.selected_option_key;
            const blank = (detail?.blank_answers || []).find((item) => item.id === blankId);
            if (blank?.blank_key && selectedOptionKey) {
              nextAnswers[blank.blank_key] = selectedOptionKey;
            }
            if (blankId) {
              nextFavorited[blankId] = Boolean(stateItem?.is_favorited);
            }
          });
          setFavoritedByBlankId(nextFavorited);
          const blankCount = Array.isArray(detail?.blank_answers) ? detail.blank_answers.length : 0;
          const hasCompleteSavedAttempt = hasCompleteGradedAttempt(stateResults, blankCount);
          setAnswers(nextAnswers);
          setIsChecked(hasCompleteSavedAttempt);
          if (hasCompleteSavedAttempt) {
            setSaveStateText("已恢复上次批改后的作答状态。");
          }
        }
      } catch (error) {
        if (!aborted) {
          setErrorText(error?.message || "Failed to load cloze matching exercise.");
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
  }, [exerciseId, scope]);

  const options = useMemo(() => Array.isArray(exercise?.options) ? exercise.options : [], [exercise]);
  const blankAnswers = useMemo(() => Array.isArray(exercise?.blank_answers) ? exercise.blank_answers : [], [exercise]);
  const blankMap = useMemo(
    () => Object.fromEntries(blankAnswers.map((blank) => [blank.blank_key, blank])),
    [blankAnswers]
  );
  const heroTitle = useMemo(() => {
    const title = exercise?.exercise_base?.title?.trim();
    if (title) {
      return title;
    }
    return `题目 ${exercise?.exercise_base?.external_id || exerciseId || ""}`.trim();
  }, [exercise, exerciseId]);
  const optionMap = useMemo(
    () => Object.fromEntries(options.map((option) => [option.option_key, option])),
    [options]
  );
  const answeredCount = useMemo(() => Object.values(answers).filter(Boolean).length, [answers]);
  const paragraphs = useMemo(() => renderParagraphs(exercise?.content_with_placeholders), [exercise]);
  const assignedOptionKeys = useMemo(
    () => new Set(Object.values(answers).filter(Boolean)),
    [answers]
  );
  const poolOptions = useMemo(
    () => options.filter((option) => !assignedOptionKeys.has(option.option_key)),
    [options, assignedOptionKeys]
  );
  const c1ExampleBlank = scope?.level === "C1"
    ? blankAnswers.find((blank) => Number(blank.blank_number) === 0) || blankAnswers[0]
    : null;
  const c1ExampleBlankKey = c1ExampleBlank?.blank_key || "";
  const c1ExampleOptionKey = c1ExampleBlank?.correct_option?.option_key || "";
  const c1ExampleAnswered = Boolean(answers[c1ExampleBlankKey]);
  const nextC1Blank = scope?.level === "C1"
    ? blankAnswers
      .filter((blank) => Number(blank.blank_number) >= 1)
      .sort((left, right) => Number(left.blank_number) - Number(right.blank_number))
      .find((blank) => !answers[blank.blank_key])
    : null;
  const activeC1BlankKey = activeBlankKey || c1ExampleBlankKey || blankAnswers[0]?.blank_key || "";
  const visiblePoolOptions = scope?.level === "C1"
    ? poolOptions.filter((option) => activeC1BlankKey === c1ExampleBlankKey
      ? option.option_key === c1ExampleOptionKey
      : option.option_key !== c1ExampleOptionKey)
    : poolOptions;
  const shouldPromptNextC1Blank = scope?.level === "C1"
    && c1ExampleAnswered
    && Boolean(nextC1Blank)
    && !visiblePoolOptions.length;

  const {
    annotationLayout,
    clozeTextRef,
    blankRefs,
    detailsRefs,
  } = useClozeAnnotationLayout({ blanks: blankAnswers, isChecked, paragraphs });

  function assignOptionToBlank(blankKey, optionKey, sourceBlankKey = "") {
    if (!blankKey || !optionKey) {
      return;
    }
    if (scope?.level === "C1") {
      if ((blankKey === c1ExampleBlankKey) !== (optionKey === c1ExampleOptionKey)) return;
    }
    setAnswers((previous) => {
      const nextAnswers = { ...previous };
      const occupantBlankKey = Object.entries(nextAnswers).find(
        ([candidateBlankKey, candidateOptionKey]) =>
          candidateBlankKey !== blankKey && candidateOptionKey === optionKey
      )?.[0];

      if (occupantBlankKey) {
        nextAnswers[occupantBlankKey] = "";
      }

      if (sourceBlankKey && sourceBlankKey !== blankKey) {
        nextAnswers[sourceBlankKey] = "";
      }

      nextAnswers[blankKey] = optionKey;
      return nextAnswers;
    });
  }

  function clearBlankAssignment(blankKey) {
    if (!blankKey) {
      return;
    }
    setAnswers((previous) => ({
      ...previous,
      [blankKey]: "",
    }));
  }

  function handleDragStart(optionKey, sourceBlankKey = "") {
    setDraggedOptionKey(optionKey);
    setDragSourceBlankKey(sourceBlankKey);
    if (isChecked) {
      setIsChecked(false);
    }
    setSaveStateText("");
  }

  function handleDragEnd() {
    setDraggedOptionKey("");
    setDragSourceBlankKey("");
    setActiveDropBlankKey("");
    setIsPoolDropActive(false);
    setTouchDragPosition(null);
  }

  function handlePointerDragStart(event, optionKey, sourceBlankKey = "") {
    if (event.pointerType === "mouse" || isChecked) {
      return;
    }
    event.preventDefault();
    touchDragRef.current = {
      pointerId: event.pointerId,
      optionKey,
      sourceBlankKey,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setTouchDragPosition({ x: event.clientX, y: event.clientY });
    handleDragStart(optionKey, sourceBlankKey);
  }

  function handlePointerDragMove(event) {
    const touchDrag = touchDragRef.current;
    if (!touchDrag || touchDrag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    setTouchDragPosition({ x: event.clientX, y: event.clientY });
    const dropTarget = findPointerDropTarget(event.clientX, event.clientY);
    setActiveDropBlankKey(dropTarget.blankKey);
    setIsPoolDropActive(dropTarget.isPool && Boolean(touchDrag.sourceBlankKey));
  }

  function handlePointerDragEnd(event, cancelled = false) {
    const touchDrag = touchDragRef.current;
    if (!touchDrag || touchDrag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    if (!cancelled) {
      const dropTarget = findPointerDropTarget(event.clientX, event.clientY);
      if (dropTarget.blankKey) {
        assignOptionToBlank(
          dropTarget.blankKey,
          touchDrag.optionKey,
          touchDrag.sourceBlankKey
        );
        setSaveStateText("");
      } else if (dropTarget.isPool && touchDrag.sourceBlankKey) {
        clearBlankAssignment(touchDrag.sourceBlankKey);
        setSaveStateText("");
      }
    }
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    touchDragRef.current = null;
    handleDragEnd();
  }

  async function toggleFavorite(blank) {
    const nextValue = !favoritedByBlankId[blank.id];
    setFavoritePendingByBlankId((previous) => ({ ...previous, [blank.id]: true }));
    try {
      await saveClozeMatchingBlankState({
        blank: blank.id,
        is_favorited: nextValue,
        answer_payload: {
          selected_option_key: answers[blank.blank_key] || "",
        },
        is_correct: blank.correct_option?.option_key === answers[blank.blank_key],
      });
      setFavoritedByBlankId((previous) => ({ ...previous, [blank.id]: nextValue }));
    } catch (error) {
      setErrorText(error?.message || "Favorit konnte nicht gespeichert werden.");
    } finally {
      setFavoritePendingByBlankId((previous) => ({ ...previous, [blank.id]: false }));
    }
  }

  async function handleCheck() {
    setIsChecked(true);
    setSaveStateText("正在保存作答状态...");

    try {
      await Promise.all(
        blankAnswers.map((blank) =>
          saveClozeMatchingBlankState({
            blank: blank.id,
            is_favorited: Boolean(favoritedByBlankId[blank.id]),
            answer_payload: {
              selected_option_key: answers[blank.blank_key] || "",
            },
            is_correct: blank.correct_option?.option_key === answers[blank.blank_key],
          })
        )
      );
      setSaveStateText("已保存本次批改结果。");
    } catch (error) {
      setErrorText(error?.message || "状态保存失败。");
      setSaveStateText("");
    }
  }

  if (loading) {
    return <div className="cloze-page"><div className="cloze-shell"><p className="cloze-loading">练习加载中...</p></div></div>;
  }

  if (errorText) {
    return <div className="cloze-page"><div className="cloze-shell"><p className="cloze-error">{errorText}</p></div></div>;
  }

  return (
    <ExamTextAnnotationProvider
      scope={exerciseAnnotationScope(exercise.exercise_base.exercise_type, exercise.id)}
      dictionaryCollectionKey={examDictionaryCollectionKey(exercise, scope)}
      dictionaryEnabled={Boolean(examDictionaryCollectionKey(exercise, scope))}
    >
      <div className="cloze-page">
        <div className={`cloze-shell${scope?.level === "C1" ? " cloze-shell--c1" : ""}`}>
        <div className="cloze-topbar">
          <Link to={`${examPreparationLevelPath(scope)}/${scope?.level === "C1" ? "lesen" : "sprachbausteine"}/cloze-matching`} className="cloze-topbar__back">
            {scope?.level === "C1" ? "← Zurück zu Lesen Teil 1" : "← Zurück zu Sprachbausteine"}
          </Link>
          <span className="cloze-topbar__meta">
            {exercise?.exercise_base?.level || scope?.level} · {exercise?.exercise_base?.external_id || "001"}
          </span>
        </div>

        <section className="cloze-hero">
          <h1 className="cloze-hero__title">{heroTitle}</h1>
          {exercise?.exercise_base?.exam_type || exercise?.exercise_base?.level || scope?.level || exercise?.exercise_base?.difficulty || shouldShowRealExamBadge(exercise?.exercise_base) ? (
            <div className="cloze-hero__badges">
              {exercise?.exercise_base?.exam_type ? <span className="cloze-hero__badge cloze-hero__badge--exam-type">{exercise.exercise_base.exam_type}</span> : null}
              {exercise?.exercise_base?.level || scope?.level || exercise?.exercise_base?.difficulty ? (
                <span className="cloze-hero__badge">
                  难度：{exercise.exercise_base.level || scope?.level || exercise.exercise_base.difficulty}
                </span>
              ) : null}
              {shouldShowRealExamBadge(exercise?.exercise_base) ? (
                <span className="cloze-hero__badge cloze-hero__badge--real">
                  真题
                </span>
              ) : null}
            </div>
          ) : null}
        </section>

          <section className="cloze-instruction">
            <span className="cloze-section-label">Beschreibung</span>
            <AnnotatableTextRegion as="p" regionId="task">
              {FALLBACK_INSTRUCTION}
            </AnnotatableTextRegion>
          </section>

        <section className="cloze-pool-panel">
          <div className="cloze-section-heading">
            <span className="cloze-section-label">选项区</span>
            <span className="cloze-section-meta">拖动到对应空格中</span>
          </div>
          <div
            data-cloze-pool
            className={[
              "cloze-pool",
              isPoolDropActive ? "cloze-pool--drop-active" : "",
            ].filter(Boolean).join(" ")}
            onDragOver={(event) => {
              if (!draggedOptionKey) {
                return;
              }
              event.preventDefault();
              setIsPoolDropActive(true);
            }}
            onDragLeave={() => {
              setIsPoolDropActive(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragSourceBlankKey) {
                clearBlankAssignment(dragSourceBlankKey);
              }
              setSaveStateText("");
              handleDragEnd();
            }}
          >
            {visiblePoolOptions.map((option) => {
              const optionButton = (
              <button
                key={option.id}
                type="button"
                data-dictionary-region="cloze-matching-option"
                className={[
                  "cloze-pool-chip",
                  !isChecked ? "cloze-draggable-chip" : "",
                  option.is_extra ? "cloze-pool-chip--extra" : "",
                ].filter(Boolean).join(" ")}
                draggable={!isChecked}
                onDragStart={() => handleDragStart(option.option_key, "")}
                onDragEnd={handleDragEnd}
                onPointerDown={(event) => {
                  handlePointerDragStart(event, option.option_key, "");
                }}
                onPointerMove={handlePointerDragMove}
                onPointerUp={handlePointerDragEnd}
                onPointerCancel={(event) => {
                  handlePointerDragEnd(event, true);
                }}
                onClick={scope?.level === "C1" ? () => {
                  const targetBlankKey = activeC1BlankKey;
                  if (targetBlankKey) {
                    assignOptionToBlank(targetBlankKey, option.option_key);
                    setActiveBlankKey(blankAnswers.find((blank) => blank.blank_key !== targetBlankKey)?.blank_key || targetBlankKey);
                  }
                } : undefined}
                aria-label={scope?.level === "C1" ? `选择“${option.option_text}”并填入当前空格` : undefined}
              >
                <span>
                  {option.option_text}
                </span>
              </button>
              );
              return scope?.level === "C1" && option.option_key === c1ExampleOptionKey && !c1ExampleAnswered ? (
                <div className="cloze-c1-example-guide" key={option.id}>
                  <span className="cloze-c1-example-guide__callout">将 Beispiel 拖到标有 0 的空格中</span>
                  {optionButton}
                </div>
              ) : <Fragment key={option.id}>{optionButton}</Fragment>;
            })}
            {shouldPromptNextC1Blank ? (
              <span className="cloze-pool__empty">请点击下一个绿色空格继续选择</span>
            ) : !poolOptions.length ? (
              <span className="cloze-pool__empty">Alle Optionen sind gerade in Lücken platziert.</span>
            ) : null}
          </div>
        </section>

          <section
            className="cloze-text-panel"
            onWheel={scope?.level === "C1" ? stopDownwardScrollChainAtBottom : undefined}
          >
            <div className="cloze-text" ref={clozeTextRef}>
            {paragraphs.map((parts, paragraphIndex) => (
              <p key={`paragraph-${paragraphIndex}`} className="cloze-text__paragraph">
                {parts.map((part, index) => {
                  if (!/^\{\{blank_\d+\}\}$/.test(part)) {
                    if (/^\{\{blank_\d+\}\}$/.test(parts[index - 1] || "")) {
                      return null;
                    }
                    return (
                      <AnnotatableTextRegion
                        key={`${paragraphIndex}-${part}-${index}`}
                        as="span"
                        regionId={`source:${paragraphIndex}:${index}`}
                        flowId={`cloze-matching:paragraph:${paragraphIndex}`}
                      >
                        {part}
                      </AnnotatableTextRegion>
                    );
                  }
                  const blankKey = extractBlankKey(part);
                  const blank = blankMap[blankKey];
                  const correctOption = blank?.correct_option;
                  const selectedKey = answers[blankKey] || "";
                  const isCorrect = !!correctOption && selectedKey === correctOption.option_key;
                  const followingText = parts[index + 1] && !/^\{\{blank_\d+\}\}$/.test(parts[index + 1])
                    ? parts[index + 1]
                    : "";
                  const previousParts = paragraphs.slice(0, paragraphIndex).flat().concat(parts.slice(0, index));
                  const occurrenceIndex = previousParts.filter((candidate) => candidate === part).length;
                  const occurrenceCount = paragraphs.flat().filter((candidate) => candidate === part).length;
                  const isLastOccurrence = occurrenceIndex === occurrenceCount - 1;

                  return (
                    <Fragment key={`${blankKey}:${paragraphIndex}:${index}`}>
                    <span
                      id={isLastOccurrence ? `exercise-result-cloze-matching-${blank.id}` : undefined}
                      ref={(node) => {
                        blankRefs.current[blankKey] = node;
                      }}
                      className="cloze-blank-inline"
                    >
                      <span
                        data-cloze-blank-key={blankKey}
                        className={[
                          "cloze-drop-slot",
                          !selectedKey ? "cloze-drop-slot--empty" : "",
                          selectedKey ? "cloze-drop-slot--selected" : "",
                          selectedKey && !isChecked ? "cloze-select--selected" : "",
                          isChecked && isCorrect ? "cloze-select--correct" : "",
                          isChecked && selectedKey && !isCorrect ? "cloze-select--wrong" : "",
                          activeDropBlankKey === blankKey ? "cloze-drop-slot--active" : "",
                          c1ExampleAnswered && blankKey === nextC1Blank?.blank_key ? "cloze-drop-slot--guided" : "",
                        ].filter(Boolean).join(" ")}
                        onDragOver={(event) => {
                          if (!draggedOptionKey) {
                            return;
                          }
                          event.preventDefault();
                          setActiveDropBlankKey(blankKey);
                        }}
                        onDragLeave={() => {
                          setActiveDropBlankKey((previous) => (previous === blankKey ? "" : previous));
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          if (draggedOptionKey) {
                            assignOptionToBlank(blankKey, draggedOptionKey, dragSourceBlankKey);
                          }
                          setSaveStateText("");
                          handleDragEnd();
                        }}
                        onClick={scope?.level === "C1" ? () => setActiveBlankKey(blankKey) : undefined}
                        aria-label={scope?.level === "C1" ? `空格 ${blank?.blank_number ?? ""}；点击选为填入位置` : undefined}
                      >
                        {selectedKey ? (
                          <button
                            type="button"
                            data-dictionary-region="cloze-matching-selected-option"
                            className={[
                              "cloze-drop-slot__chip",
                              !isChecked ? "cloze-draggable-chip" : "",
                              isChecked && isCorrect ? "cloze-drop-slot__chip--correct" : "",
                              isChecked && selectedKey && !isCorrect ? "cloze-drop-slot__chip--wrong" : "",
                            ].filter(Boolean).join(" ")}
                            draggable={!isChecked}
                            onDragStart={() => handleDragStart(selectedKey, blankKey)}
                            onDragEnd={handleDragEnd}
                            onPointerDown={(event) => {
                              handlePointerDragStart(event, selectedKey, blankKey);
                            }}
                            onPointerMove={handlePointerDragMove}
                            onPointerUp={handlePointerDragEnd}
                            onPointerCancel={(event) => {
                              handlePointerDragEnd(event, true);
                            }}
                          >
                            <span>
                              {optionMap[selectedKey]?.option_text || selectedKey}
                            </span>
                          </button>
                        ) : (
                          <span className="cloze-drop-slot__placeholder">
                            {blank?.blank_number ?? ""}
                          </span>
                        )}
                      </span>
                      {isChecked ? (
                        <span
                          className="cloze-blank-inline__annotation"
                          style={annotationLayout[blankKey] ? {
                            "--cloze-annotation-reserve-height": `${annotationLayout[blankKey].reserveHeight}px`,
                          } : undefined}
                        >
                          <span
                            ref={(node) => {
                              detailsRefs.current[blankKey] = node;
                            }}
                            className="cloze-choice-inline-details"
                            style={annotationLayout[blankKey] ? {
                              "--cloze-annotation-x-offset": `${annotationLayout[blankKey].xOffset}px`,
                              "--cloze-annotation-lane-offset": `${annotationLayout[blankKey].laneOffset}px`,
                              ...(annotationLayout[blankKey].width > 0
                                ? { width: `${annotationLayout[blankKey].width}px` }
                                : {}),
                            } : undefined}
                          >
                            <span className="cloze-choice-inline-result">
                              <span
                                className={[
                                  "cloze-inline-feedback",
                                  isCorrect ? "cloze-inline-feedback--correct" : "cloze-inline-feedback--answer",
                                ].join(" ")}
                              >
                                {isCorrect
                                  ? "Richtig"
                                  : `Richtig: ${optionMap[correctOption?.option_key]?.option_text || correctOption?.option_text || "-"}`}
                              </span>
                              <ExerciseFavoriteButton
                                isFavorited={Boolean(favoritedByBlankId[blank.id])}
                                pending={Boolean(favoritePendingByBlankId[blank.id])}
                                onClick={() => {
                                  toggleFavorite(blank);
                                }}
                              />
                            </span>
                            {String(blank.explanation || "").trim() ? (
                              <span className="cloze-choice-inline-explanation">
                                Erklärung:{" "}
                                <span>
                                  <FormattedExplanation text={blank.explanation} />
                                </span>
                              </span>
                            ) : null}
                          </span>
                        </span>
                      ) : null}
                    </span>
                    {followingText ? (
                      <AnnotatableTextRegion
                        as="span"
                        regionId={`blank-context:${blank.id}`}
                        flowId={`cloze-matching:paragraph:${paragraphIndex}`}
                      >
                        {followingText}
                      </AnnotatableTextRegion>
                    ) : null}
                    </Fragment>
                  );
                })}
              </p>
            ))}
            </div>
          </section>

        {touchDragPosition && draggedOptionKey ? (
          <div
            className="cloze-touch-drag-preview"
            style={{ left: touchDragPosition.x, top: touchDragPosition.y }}
            aria-hidden="true"
          >
            {optionMap[draggedOptionKey]?.option_text || draggedOptionKey}
          </div>
        ) : null}

        <ExerciseResultSummary
          visible={isChecked}
          items={blankAnswers
            .filter((blank) => Number(blank.blank_number) !== 0)
            .map((blank) => ({
              targetId: `exercise-result-cloze-matching-${blank.id}`,
              number: blank.blank_number,
              isCorrect: answers[blank.blank_key] === blank.correct_option?.option_key,
            }))}
        />
        <section className="cloze-actions">
          <div className="cloze-actions__buttons">
            <ExamActionButton
              className="cloze-check-btn"
              disabled={isChecked || !blankAnswers.length || answeredCount !== blankAnswers.length}
              onClick={handleCheck}
              label="Prüfen"
              icon="check"
            />
            {isChecked ? (
              <ClozeMatchingResetAction
                onReset={() => {
                  setAnswers({});
                  setIsChecked(false);
                  setSaveStateText("");
                }}
              />
            ) : null}
          </div>
        </section>
        {scope?.level !== "C1" && saveStateText ? <p className="cloze-state-note">{saveStateText}</p> : null}
        </div>
      </div>
    </ExamTextAnnotationProvider>
  );
}
