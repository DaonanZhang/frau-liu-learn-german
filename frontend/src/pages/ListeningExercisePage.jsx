import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { examPreparationScope, shouldShowRealExamBadge } from "../utils/examPreparationScope.js";
import {
  fetchListeningExerciseDetail,
} from "../api/exam_preparation/listeningExercises.js";
import {
  fetchListeningQuestionStates,
  saveListeningQuestionState,
} from "../api/exam_preparation/userExerciseStates.js";
import { hasCompleteGradedAttempt } from "../utils/examExerciseCompletion.js";
import { reportAudioLoadError } from "../api/audioLoadErrors.js";
import ExamActionButton from "../components/examPreparation/ExamActionButton.jsx";
import ExerciseResultSummary from "../components/examPreparation/ExerciseResultSummary.jsx";
import ExerciseFavoriteButton from "../components/examPreparation/ExerciseFavoriteButton.jsx";
import {
  AnnotatableTextRegion,
  ExamTextAnnotationProvider,
  examDictionaryCollectionKey,
  useExamTextAnnotations,
} from "../components/examPreparation/ExamTextAnnotations.jsx";
import ListeningTranscript from "../components/examPreparation/ListeningTranscript.jsx";
import PresentationNotesContent from "../components/examPreparation/PresentationNotesContent.jsx";
import SpeakerMatchingExercise from "../components/examPreparation/SpeakerMatchingExercise.jsx";
import ScopedExplanation from "../components/examPreparation/ScopedExplanation.jsx";
import { hasScopedExplanation } from "../components/examPreparation/explanationVisibility.js";
import { exerciseAnnotationScope } from "../utils/examTextAnnotations.js";
import { answerMatchesExpected, expectedHasMultipleAnswers } from "../utils/c1AnswerMatcher.js";
import { buildSpeakerMatchingRows, speakerMatchingAnswerIsCorrect } from "../utils/speakerMatching.js";
import useReliableAudioSources, { AUDIO_LOAD_ERROR } from "../hooks/useReliableAudioSources.js";
import useExamPracticeTimerStatus from "../hooks/useExamPracticeTimerStatus.js";
import {
  TELC_B2_LISTENING_TEIL2_INSTRUCTION,
  TELC_C1_LISTENING_INSTRUCTION_BY_FORMAT,
} from "./examPreparationTypeContent.js";
import "./ListeningExercisePage.css";

const INSTRUCTION_BY_TYPE = {
  short_text_true_false_with_prep:
    "Sie hören nun fünf kurze Texte. Dazu sollen Sie fünf Aufgaben lösen. Sie hören diese Texte nur einmal. Entscheiden Sie beim Hören, ob die Aussagen 1 - 5 richtig oder falsch sind. Lesen Sie jetzt die Aufgaben 1 - 5. Sie haben dazu 30 Sekunden Zeit.",
  short_text_true_false_once:
    "Sie hören nun ein Gespräch. Dazu sollen Sie 10 Aufgaben lösen. Sie hören das Gespräch zweimal. Entscheiden Sie beim Hören, ob die Aussagen richtig oder falsch sind.",
  dialog_true_false_twice:
    "Sie hören nun fünf kurze Texte. Dazu sollen Sie fünf Aufgaben lösen. Sie hören diese Texte nur einmal. Entscheiden Sie beim Hören, ob die Aussagen richtig oder falsch sind.",
};

const TELC_B2_TEIL1_INSTRUCTION = "Sie hören nun eine Nachrichtensendung. Dazu sollen Sie fünf Aufgaben lösen. Sie hören die Nachrichtensendung nur einmal. Entscheiden Sie beim Hören, ob die Aussagen 1–5 richtig oder falsch sind. Markieren Sie Ihre Lösungen auf dem Antwortbogen bei den Aufgaben 1–5. Markieren Sie PLUS (+) gleich richtig und MINUS (–) gleich falsch auf dem Antwortbogen. Lesen Sie jetzt die Aufgaben 1–5. Sie haben dazu 30 Sekunden Zeit.";

const EYEBROW_BY_TYPE = {
  short_text_true_false_with_prep: "Hören · Teil 1",
  short_text_true_false_once: "Hören · Teil 2",
  dialog_true_false_twice: "Hören · Teil 3",
};

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

function formatAudioTime(seconds) {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function ListeningResetButton({ onReset }) {
  const { clearAnnotations } = useExamTextAnnotations();

  return (
    <ExamActionButton
      className="listening-exercise-reset-btn"
      onClick={() => {
        clearAnnotations();
        onReset();
      }}
      label="Wiederholen"
      icon="rotate"
    />
  );
}

export default function ListeningExercisePage({
  listeningType,
  backTo = "/modules/exam-preparation/hoeren",
}) {
  const { exerciseId } = useParams();
  const scope = examPreparationScope(useParams().level);
  const audioRef = useRef(null);
  const teil2CompletedPlaysRef = useRef(0);
  const streamRetriedRef = useRef(false);
  const recoveryPositionRef = useRef(0);
  const playIntentRef = useRef(false);
  const lastMediaErrorRef = useRef(null);
  const reportedAudioFailureRef = useRef("");
  const [exercise, setExercise] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [answers, setAnswers] = useState({});
  const [c1Notes, setC1Notes] = useState({});
  const [isChecked, setIsChecked] = useState(false);
  const [favoritedByQuestionId, setFavoritedByQuestionId] = useState({});
  const [favoritePendingByQuestionId, setFavoritePendingByQuestionId] = useState({});
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [repeatEnabled, setRepeatEnabled] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const isTeil2 = listeningType === "short_text_true_false_once";
  const isTelcB2 = scope?.examType === "TELC" && scope.level === "B2";
  const isTelcC1 = scope?.examType === "TELC" && scope.level === "C1";
  const c1Format = exercise?.content?.format;
  const audioUrls = useMemo(() => [exercise?.audio_file_url].filter(Boolean), [exercise?.audio_file_url]);
  const {
    sources: audioSources,
    statuses: audioStatuses,
    errors: audioErrors,
  } = useReliableAudioSources(audioUrls);
  const audioUrl = exercise?.audio_file_url || "";
  const backupAudioSource = audioSources[audioUrl] || "";
  const backupAudioStatus = audioUrl ? (audioStatuses[audioUrl] || "loading") : "error";
  const backupAudioError = audioErrors[audioUrl] || null;
  const [audioMode, setAudioMode] = useState("stream");
  const [audioRecoveryState, setAudioRecoveryState] = useState("idle");
  useExamPracticeTimerStatus({ loading, completed: isChecked });
  const audioSource = audioMode === "blob" ? backupAudioSource : audioUrl;
  const audioFailed = audioRecoveryState === "error"
    || (audioRecoveryState === "switching" && backupAudioStatus === "error");
  const audioLoading = audioRecoveryState === "recovering"
    || (audioRecoveryState === "switching" && backupAudioStatus === "loading");

  useEffect(() => {
    let aborted = false;

    async function loadExercise() {
      try {
        setLoading(true);
        setErrorText("");

        if (!exerciseId) {
          throw new Error("No listening exercise selected.");
        }

        const detail = await fetchListeningExerciseDetail(exerciseId, scope);
        if (!aborted) {
          setExercise(detail || null);
          setC1Notes({});
          const stateData = await fetchListeningQuestionStates(exerciseId);
          if (aborted) {
            return;
          }
          const nextAnswers = {};
          const nextNotes = {};
          const nextFavorited = {};
          const stateResults = Array.isArray(stateData?.results) ? stateData.results : [];
          stateResults.forEach((stateItem) => {
            const questionId = stateItem?.question;
            const payload = stateItem?.answer_payload || {};
            const selectedOptionKey = payload.selected_option_key;
            const answerText = payload.answer_text;
            if (questionId && selectedOptionKey) {
              nextAnswers[questionId] = selectedOptionKey;
            }
            if (questionId && typeof answerText === "string" && answerText) {
              nextNotes[questionId] = answerText;
            }
            if (questionId) {
              nextFavorited[questionId] = Boolean(stateItem?.is_favorited);
            }
          });
          setFavoritedByQuestionId(nextFavorited);
          const detailQuestions = Array.isArray(detail?.questions) ? detail.questions : [];
          setAnswers(nextAnswers);
          setC1Notes(nextNotes);
          setIsChecked(hasCompleteGradedAttempt(stateResults, detailQuestions.length));
        }
      } catch (error) {
        if (!aborted) {
          setErrorText(error?.message || "Failed to load listening exercise.");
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

  useEffect(() => {
    const audioElement = audioRef.current;
    if (!audioElement) {
      return undefined;
    }

    audioElement.playbackRate = playbackRate;
    audioElement.loop = !isTeil2 && repeatEnabled;
    return undefined;
  }, [audioSource, isTeil2, playbackRate, repeatEnabled]);

  useEffect(() => {
    streamRetriedRef.current = false;
    recoveryPositionRef.current = 0;
    playIntentRef.current = false;
    lastMediaErrorRef.current = null;
    reportedAudioFailureRef.current = "";
    setAudioMode("stream");
    setAudioRecoveryState("idle");
    resetAudioProgress();
  }, [audioUrl]);

  useEffect(() => {
    if (!audioFailed || !audioUrl || reportedAudioFailureRef.current === audioUrl) return;
    reportedAudioFailureRef.current = audioUrl;
    const mediaError = lastMediaErrorRef.current;
    reportAudioLoadError({
      audio_url: audioUrl,
      page_url: typeof window === "undefined" ? "" : window.location.href,
      entry_point: "listening_exercise",
      backup_status: backupAudioError?.status ?? null,
      backup_error: backupAudioError?.message || "",
      media_error_code: Number.isInteger(mediaError?.code) ? mediaError.code : null,
      media_error_message: mediaError?.message || "",
    }).catch(() => {});
  }, [audioFailed, audioUrl, backupAudioError]);

  useEffect(() => {
    if (audioRecoveryState === "switching" && backupAudioStatus === "ready") {
      setAudioMode("blob");
    }
  }, [audioRecoveryState, backupAudioStatus]);

  function syncAudioProgress(audioElement) {
    setCurrentTime(Number.isFinite(audioElement.currentTime) ? audioElement.currentTime : 0);
    setDuration(Number.isFinite(audioElement.duration) ? audioElement.duration : 0);
  }

  function resetAudioProgress() {
    teil2CompletedPlaysRef.current = 0;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }

  const questions = useMemo(() => {
    return Array.isArray(exercise?.questions) ? exercise.questions : [];
  }, [exercise]);
  const c1Slides = isTelcC1 && c1Format === "presentation_notes" && Array.isArray(exercise?.content?.slides)
    ? exercise.content.slides
    : [];
  const c1SpeakerRows = isTelcC1 && c1Format === "speaker_matching"
    ? buildSpeakerMatchingRows(exercise)
    : [];
  const areC1NotesIncomplete = c1Slides.some((slide) => (slide.answers || []).some((answer) => {
    const question = questions.find((item) => item.question_key === answer.blank_id);
    return !question || !String(c1Notes[question.id] || "").trim();
  }));
  const instruction = isTelcC1 && TELC_C1_LISTENING_INSTRUCTION_BY_FORMAT[c1Format]
    ? TELC_C1_LISTENING_INSTRUCTION_BY_FORMAT[c1Format]
    : isTelcB2 && listeningType === "short_text_true_false_with_prep"
    ? TELC_B2_TEIL1_INSTRUCTION
    : isTelcB2 && listeningType === "short_text_true_false_once"
      ? TELC_B2_LISTENING_TEIL2_INSTRUCTION
      : INSTRUCTION_BY_TYPE[listeningType] || INSTRUCTION_BY_TYPE.short_text_true_false_once;
  const heroTitle = useMemo(() => {
    const title = exercise?.exercise_base?.title?.trim();
    if (title) {
      return title;
    }
    return `题目 ${exercise?.exercise_base?.external_id || exerciseId || ""}`.trim();
  }, [exercise, exerciseId]);

  const answeredCount = useMemo(() => {
    return Object.values(answers).filter(Boolean).length;
  }, [answers]);

  async function togglePlayback() {
    const audioElement = audioRef.current;
    if (!audioElement) {
      return;
    }

    if (audioElement.paused) {
      playIntentRef.current = true;
      try {
        await audioElement.play();
      } catch (error) {
        await recoverAudioPlayback(error);
      }
      return;
    }

    playIntentRef.current = false;
    audioElement.pause();
  }

  async function recoverAudioPlayback(error, shouldPlay = true) {
    const audioElement = audioRef.current;
    if (!audioElement || error?.name === "NotAllowedError") {
      setErrorText(error?.message || "Audio playback failed.");
      return;
    }
    lastMediaErrorRef.current = {
      code: Number.isInteger(error?.code) ? error.code : null,
      message: String(error?.message || "Audio playback failed").slice(0, 1000),
    };
    recoveryPositionRef.current = Number.isFinite(audioElement.currentTime) ? audioElement.currentTime : 0;
    setIsPlaying(false);
    if (audioMode === "stream" && !streamRetriedRef.current) {
      streamRetriedRef.current = true;
      setAudioRecoveryState("recovering");
      audioElement.load();
      try { audioElement.currentTime = recoveryPositionRef.current; } catch { /* restore after media is ready */ }
      if (!shouldPlay) {
        setAudioRecoveryState("idle");
        return;
      }
      try {
        await audioElement.play();
        setAudioRecoveryState("idle");
        return;
      } catch (retryError) {
        lastMediaErrorRef.current = {
          code: Number.isInteger(retryError?.code) ? retryError.code : null,
          message: String(retryError?.message || "Audio playback failed").slice(0, 1000),
        };
        if (retryError?.name === "NotAllowedError") {
          setAudioRecoveryState("idle");
          setErrorText(retryError.message || "Audio playback failed.");
          return;
        }
      }
    }
    if (audioMode === "blob") {
      setAudioRecoveryState("error");
      return;
    }
    setAudioRecoveryState(backupAudioStatus === "error" ? "error" : "switching");
    if (backupAudioStatus === "ready") setAudioMode("blob");
  }

  async function resumeBackupPlayback(event) {
    if (audioMode !== "blob" || audioRecoveryState !== "switching") return;
    event.currentTarget.currentTime = recoveryPositionRef.current;
    try {
      await event.currentTarget.play();
      setAudioRecoveryState("idle");
    } catch (error) {
      await recoverAudioPlayback(error);
    }
  }

  function restartAudio() {
    const audioElement = audioRef.current;
    if (!audioElement) {
      return;
    }
    teil2CompletedPlaysRef.current = 0;
    playIntentRef.current = true;
    audioElement.currentTime = 0;
    setCurrentTime(0);
    audioElement.play().catch((error) => {
      recoverAudioPlayback(error);
    });
  }

  async function handleAudioEnded(event) {
    const audioElement = event.currentTarget;
    if (isTeil2 && !isTelcB2 && teil2CompletedPlaysRef.current === 0) {
      teil2CompletedPlaysRef.current = 1;
      audioElement.currentTime = 0;
      setCurrentTime(0);
      try {
        await audioElement.play();
      } catch (error) {
        await recoverAudioPlayback(error);
      }
      return;
    }

    teil2CompletedPlaysRef.current = 0;
    playIntentRef.current = false;
    setIsPlaying(false);
    syncAudioProgress(audioElement);
  }

  function seekAudio(event) {
    const audioElement = audioRef.current;
    if (!audioElement) {
      return;
    }

    const nextTime = Number(event.target.value);
    audioElement.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  async function toggleFavorite(question) {
    if (isTelcC1 && c1Format === "speaker_matching") return;
    const nextValue = !favoritedByQuestionId[question.id];
    setFavoritePendingByQuestionId((previous) => ({ ...previous, [question.id]: true }));
    try {
      const selectedOptionKey = answers[question.id] || "";
      const selectedOption = (question.answer_options || []).find(
        (option) => option.option_key === selectedOptionKey
      );
      await saveListeningQuestionState({
        question: question.id,
        is_favorited: nextValue,
        answer_payload: {
          selected_option_key: selectedOptionKey,
        },
        is_correct: selectedOption ? Boolean(selectedOption.is_correct) : null,
      });
      setFavoritedByQuestionId((previous) => ({ ...previous, [question.id]: nextValue }));
    } catch (error) {
      setErrorText(error?.message || "Favorit konnte nicht gespeichert werden.");
    } finally {
      setFavoritePendingByQuestionId((previous) => ({ ...previous, [question.id]: false }));
    }
  }

  async function handleCheck() {
    setIsChecked(true);
    try {
      await Promise.all(
        questions.map((question) => {
          if (question.question_type === "text_input") {
            const answerText = c1Notes[question.id] || "";
            return saveListeningQuestionState({
              question: question.id,
              is_favorited: Boolean(favoritedByQuestionId[question.id]),
              answer_payload: { answer_text: answerText },
              is_correct: answerMatchesExpected(answerText, question.correct_answer),
            });
          }
          const selectedOptionKey = answers[question.id] || "";
          const speakerRow = c1SpeakerRows.find((row) => row.question.id === question.id);
          const selectedOption = (question.answer_options || []).find(
            (option) => option.option_key === selectedOptionKey
          );
          return saveListeningQuestionState({
            question: question.id,
            is_favorited: Boolean(favoritedByQuestionId[question.id]),
            answer_payload: {
              selected_option_key: selectedOptionKey,
            },
            is_correct: speakerRow
              ? speakerMatchingAnswerIsCorrect(speakerRow, selectedOptionKey)
              : selectedOption ? Boolean(selectedOption.is_correct) : false,
          });
        })
      );
      const completedExercise = await fetchListeningExerciseDetail(exerciseId, scope);
      setExercise(completedExercise || exercise);
    } catch (error) {
      setErrorText(error?.message || "Antworten konnten nicht gespeichert werden.");
    }
  }

  if (loading) {
    return (
      <div className="listening-exercise-page">
        <div className="listening-exercise-shell">
          <p className="listening-exercise-loading">Übung wird geladen...</p>
        </div>
      </div>
    );
  }

  if (errorText && !exercise) {
    return (
      <div className="listening-exercise-page">
        <div className="listening-exercise-shell">
          <p className="listening-exercise-error">{errorText}</p>
        </div>
      </div>
    );
  }

  const dictionaryCollectionKey = examDictionaryCollectionKey(exercise, scope);
  return (
    <ExamTextAnnotationProvider
      scope={exerciseAnnotationScope(exercise.exercise_base.exercise_type, exercise.id)}
      dictionaryCollectionKey={dictionaryCollectionKey}
      dictionaryEnabled={Boolean(dictionaryCollectionKey)}
    >
      <div className="listening-exercise-page">
      <div className="listening-exercise-shell">
        <div className="listening-exercise-topbar">
          <Link to={typeof backTo === "function" ? backTo(scope) : backTo} className="listening-exercise-topbar__back">
            ← Zurück zu Hören
          </Link>
          <span className="listening-exercise-topbar__meta">
            {exercise?.exercise_base?.level || scope?.level} · {exercise?.exercise_base?.external_id || "001"}
          </span>
        </div>

        <section className="listening-exercise-hero">
          <div className="listening-exercise-hero__main">
            <p className="listening-exercise-audio-panel__eyebrow">
              {EYEBROW_BY_TYPE[listeningType] || "Hören"}
            </p>
            <h1 className="listening-exercise-hero__title">{heroTitle}</h1>
          </div>
          {exercise?.exercise_base?.exam_type || exercise?.exercise_base?.level || scope?.level || exercise?.exercise_base?.difficulty || shouldShowRealExamBadge(exercise?.exercise_base) ? (
            <div className="listening-exercise-hero__badges">
              {exercise?.exercise_base?.exam_type ? <span className="listening-exercise-hero__badge listening-exercise-hero__badge--exam-type">{exercise.exercise_base.exam_type}</span> : null}
              {exercise?.exercise_base?.level || scope?.level || exercise?.exercise_base?.difficulty ? (
                <span className="listening-exercise-hero__badge">
                  难度：{exercise.exercise_base.level || scope?.level || exercise.exercise_base.difficulty}
                </span>
              ) : null}
              {shouldShowRealExamBadge(exercise?.exercise_base) ? (
                <span className="listening-exercise-hero__badge listening-exercise-hero__badge--real">
                  真题
                </span>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="listening-exercise-instruction">
          <div className="listening-exercise-instruction__header">
            <span className="listening-exercise-instruction__label">Anleitung</span>
          </div>
          <AnnotatableTextRegion regionId="task" as="p">
            {instruction}
          </AnnotatableTextRegion>
        </section>

        <section className="listening-exercise-audio-panel">
          <div className="listening-exercise-audio-panel__header">
            <div>
              <p className="listening-exercise-audio-panel__eyebrow">Audio</p>
              <h2 className="listening-exercise-audio-panel__title">Hören und steuern</h2>
            </div>
            <span className="listening-exercise-audio-panel__status">
              {audioLoading ? "Wird geladen" : isPlaying ? "Wird abgespielt" : audioFailed ? "Fehler" : "Bereit"}
            </span>
          </div>

          <div className="listening-exercise-audio-player">
            <audio
              key={audioSource || "no-audio"}
              ref={audioRef}
              src={audioSource || undefined}
              preload="metadata"
              onLoadedMetadata={(event) => {
                syncAudioProgress(event.currentTarget);
              }}
              onCanPlay={resumeBackupPlayback}
              onDurationChange={(event) => {
                syncAudioProgress(event.currentTarget);
              }}
              onTimeUpdate={(event) => {
                syncAudioProgress(event.currentTarget);
              }}
              onSeeked={(event) => {
                syncAudioProgress(event.currentTarget);
              }}
              onPlay={() => {
                setIsPlaying(true);
              }}
              onPause={() => {
                setIsPlaying(false);
              }}
              onEnded={handleAudioEnded}
              onError={(event) => { recoverAudioPlayback(event.currentTarget.error, playIntentRef.current); }}
              onContextMenu={(event) => {
                event.preventDefault();
              }}
              onDragStart={(event) => {
                event.preventDefault();
              }}
            />
            <button
              type="button"
              className="listening-exercise-timeline__play"
              onClick={togglePlayback}
              aria-label={isPlaying ? "Audio pausieren" : "Audio abspielen"}
              title={isPlaying ? "Pause" : "Abspielen"}
              disabled={!audioSource || audioLoading || audioFailed}
            >
              <span
                className={isPlaying ? "" : "listening-exercise-timeline__play-icon"}
                aria-hidden="true"
              >
                {isPlaying ? "Ⅱ" : "▶"}
              </span>
            </button>
            <label className="listening-exercise-timeline" htmlFor="listening-audio-position">
              <span className="listening-exercise-timeline__meta">
                <span>Wiedergabeposition</span>
                <span>{formatAudioTime(currentTime)} / {formatAudioTime(duration)}</span>
              </span>
              <input
                id="listening-audio-position"
                type="range"
                min="0"
                max={duration || 0}
                step="0.1"
                value={Math.min(currentTime, duration || 0)}
                disabled={!duration}
                onChange={seekAudio}
                aria-label="Wiedergabeposition"
                style={{
                  "--listening-audio-progress": `${Math.min(100, duration ? (currentTime / duration) * 100 : 0)}%`,
                }}
              />
            </label>
            {audioLoading ? (
              <div className="listening-exercise-audio-message is-loading" role="status">
                <span className="listening-exercise-audio-spinner" aria-hidden="true" />
                {audioRecoveryState === "switching" ? "正在切换备用音频…" : "正在恢复音频播放…"}
              </div>
            ) : null}
            {audioFailed ? (
              <div className="listening-exercise-audio-message is-error" role="alert">{AUDIO_LOAD_ERROR}</div>
            ) : null}
          </div>

          <div className="listening-exercise-controls" aria-label="Audiosteuerung">
            <button
              type="button"
              className="listening-exercise-control-btn listening-exercise-control-btn--secondary"
              onClick={restartAudio}
              disabled={!audioSource || audioLoading || audioFailed}
            >
              Wieder abspielen
            </button>
            <label className="listening-exercise-select" htmlFor="listening-playback-rate">
              <span className="listening-exercise-control-label">Geschwindigkeit</span>
              <select
                id="listening-playback-rate"
                value={playbackRate}
                onChange={(event) => {
                  setPlaybackRate(Number(event.target.value));
                }}
              >
                {SPEEDS.map((speed) => (
                  <option key={speed} value={speed}>
                    {speed}x
                  </option>
                ))}
              </select>
            </label>
            {!isTeil2 ? (
              <label className="listening-exercise-repeat" htmlFor="listening-repeat">
                <input
                  id="listening-repeat"
                  type="checkbox"
                  checked={repeatEnabled}
                  onChange={(event) => {
                    setRepeatEnabled(event.target.checked);
                  }}
                />
                <span>Repeat aktivieren</span>
              </label>
            ) : null}
          </div>
        </section>

        {isChecked ? (
          <ListeningTranscript
            script={exercise?.script}
            annotationRegionPrefix="transcript"
            annotationsEnabled
          />
        ) : null}

        <section className={`listening-exercise-questions${c1Slides.length ? " listening-exercise-questions--presentation" : ""}`}>
          <div className="listening-exercise-questions__header">
            <div>
              <h2>{c1Slides.length ? "Präsentation" : "Aufgaben"}</h2>
              <p className="listening-exercise-questions__sub">
                {c1Slides.length
                  ? "Ergänze die fehlenden Angaben direkt in den Folien."
                  : "Wähle pro Aufgabe genau eine Antwort aus."}
              </p>
            </div>
          </div>

          <div className={`listening-exercise-question-list${c1Slides.length ? " listening-exercise-question-list--slides" : ""}`}>
            {c1Slides.length ? c1Slides.map((slide, slideIndex) => (
              <article className="listening-exercise-question-card listening-exercise-c1-slide" key={`${slide.number}-${slideIndex}`}>
                <h3>Folie {slide.number}</h3>
                <PresentationNotesContent
                  text={slide.text}
                  questions={questions}
                  expectedQuestionKeys={(slide.answers || []).map((answer) => answer.blank_id)}
                  values={c1Notes}
                  disabled={isChecked}
                  review={isChecked}
                  onChange={(question, value) => {
                    setC1Notes((previous) => ({ ...previous, [question.id]: value }));
                  }}
                  answerIsCorrect={(question, value) => answerMatchesExpected(value, question.correct_answer)}
                  hasMultipleAnswers={expectedHasMultipleAnswers}
                  questionTargetIdFor={(question) => `exercise-result-listening-${question.id}`}
                />
              </article>
            )) : null}
            {isTelcC1 && c1Format === "speaker_matching" ? <SpeakerMatchingExercise
              exercise={exercise}
              valueFor={(question) => answers[question.id]}
              disabled={isChecked}
              review={isChecked}
              onChange={(question, value) => {
                if (isChecked) setIsChecked(false);
                setAnswers((previous) => ({ ...previous, [question.id]: value }));
              }}
              annotationRegionPrefix="speaker-matching"
              questionTargetIdFor={(question) => `exercise-result-listening-${question.id}`}
            /> : null}
            {c1Format !== "speaker_matching" ? questions.filter((question) => question.question_type !== "text_input").map((question) => {
              const selectedOption = (question.answer_options || []).find(
                (option) => option.option_key === answers[question.id]
              );
              const correctOption = (question.answer_options || []).find((option) => option.is_correct);
              const isQuestionCorrect = !!selectedOption?.is_correct;

              return (
                <article
                  key={question.id}
                  id={`exercise-result-listening-${question.id}`}
                  className="listening-exercise-question-card"
                >
                  <div className="listening-exercise-question-card__header">
                    <div className="listening-exercise-question-card__titleWrap">
                      <span className="listening-exercise-question-card__number">
                        Aufgabe {question.question_number}
                      </span>
                      <AnnotatableTextRegion regionId={`question:${question.id}`} as="h3">
                        {question.question_text}
                      </AnnotatableTextRegion>
                    </div>
                  </div>

                  <div className="listening-exercise-option-grid">
                    {(question.answer_options || []).map((option) => {
                      const checked = answers[question.id] === option.option_key;
                      const isWrongSelected = isChecked && checked && !option.is_correct;
                      const shouldRevealCorrect = isChecked && option.is_correct;

                      return (
                        <label
                          key={option.id}
                          className={[
                            "listening-exercise-option",
                            checked && !isChecked ? "listening-exercise-option--selected" : "",
                            shouldRevealCorrect ? "listening-exercise-option--correct" : "",
                            isWrongSelected ? "listening-exercise-option--wrong" : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <input
                            type="radio"
                            name={`listening-question-${question.id}`}
                            value={option.option_key}
                            checked={checked}
                            onChange={() => {
                              if (isChecked) {
                                setIsChecked(false);
                              }
                              setAnswers((previous) => ({
                                ...previous,
                                [question.id]: option.option_key,
                              }));
                            }}
                          />
                          <AnnotatableTextRegion
                            regionId={`option:${question.id}:${option.id ?? option.option_key}`}
                            className="listening-exercise-option__key"
                          >
                            {option.option_text}
                          </AnnotatableTextRegion>
                        </label>
                      );
                    })}
                  </div>

                  {isChecked ? (
                    <div
                      className={[
                        "listening-exercise-feedback",
                        isQuestionCorrect ? "listening-exercise-feedback--correct" : "listening-exercise-feedback--wrong",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <div className="listening-exercise-feedback__header">
                        <strong className="listening-exercise-feedback__title">
                          {isQuestionCorrect ? "Richtig" : "Falsch"}
                        </strong>
                        {!isTelcC1 || c1Format !== "speaker_matching" ? <ExerciseFavoriteButton
                          isFavorited={Boolean(favoritedByQuestionId[question.id])}
                          pending={Boolean(favoritePendingByQuestionId[question.id])}
                          onClick={() => {
                            toggleFavorite(question);
                          }}
                        /> : null}
                      </div>
                      <p className="listening-exercise-feedback__line">
                        Richtige Antwort: {correctOption?.option_text || "-"}
                      </p>
                      {hasScopedExplanation(question.explanation, question.answer_options || []) ? (
                        <p className="listening-exercise-feedback__line">
                          Erklärung:{" "}
                          <AnnotatableTextRegion regionId={`explanation:${question.id}`}>
                            <ScopedExplanation
                              explanation={question.explanation}
                              explanationScope={question.explanation_scope}
                              options={question.answer_options || []}
                            />
                          </AnnotatableTextRegion>
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            }) : null}
          </div>

          <ExerciseResultSummary
            visible={isChecked}
            items={questions.map((question) => {
              const speakerRow = c1SpeakerRows.find((row) => row.question.id === question.id);
              const selectedOption = (question.answer_options || []).find(
                (option) => option.option_key === answers[question.id],
              );
              return {
                targetId: `exercise-result-listening-${question.id}`,
                number: question.question_number,
                isCorrect: question.question_type === "text_input"
                  ? answerMatchesExpected(c1Notes[question.id], question.correct_answer)
                  : speakerRow
                    ? speakerMatchingAnswerIsCorrect(speakerRow, answers[question.id])
                    : Boolean(selectedOption?.is_correct),
              };
            })}
          />

          <div className="listening-exercise-actions">
            <ExamActionButton
              className="listening-exercise-check-btn"
              disabled={isChecked || (c1Slides.length
                ? areC1NotesIncomplete
                : c1Format === "speaker_matching"
                  ? !c1SpeakerRows.length || c1SpeakerRows.some((row) => !answers[row.question.id])
                  : !questions.length || answeredCount !== questions.length)}
              onClick={handleCheck}
              label="Prüfen"
              icon="check"
            />
            {isChecked ? (
              <ListeningResetButton
                onReset={() => {
                  setAnswers({});
                  setC1Notes({});
                  setIsChecked(false);
                  setErrorText("");
                }}
              />
            ) : null}
          </div>
        </section>
      </div>
      </div>
    </ExamTextAnnotationProvider>
  );
}
