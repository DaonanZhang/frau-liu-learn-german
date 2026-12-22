import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { examPreparationLevelPath, examPreparationScope, shouldShowRealExamBadge } from "../utils/examPreparationScope.js";
import { fetchSpeakingTeilExerciseDetail } from "../api/exam_preparation/speakingExercises.js";
import { fetchSpeakingTurnStates, saveSpeakingTurnState } from "../api/exam_preparation/userExerciseStates.js";
import ExamActionButton from "../components/examPreparation/ExamActionButton.jsx";
import ExerciseResultSummary from "../components/examPreparation/ExerciseResultSummary.jsx";
import ExerciseFavoriteButton from "../components/examPreparation/ExerciseFavoriteButton.jsx";
import {
  AnnotatableTextRegion,
  ExamTextAnnotationProvider,
  examDictionaryCollectionKey,
  useExamTextAnnotations,
} from "../components/examPreparation/ExamTextAnnotations.jsx";
import SpeakingPracticeRecorder from "../components/examPreparation/SpeakingPracticeRecorder.jsx";
import SpeakingTaskBox from "../components/examPreparation/SpeakingTaskBox.jsx";
import PresentationNotesContent from "../components/examPreparation/PresentationNotesContent.jsx";
import { exerciseAnnotationScope } from "../utils/examTextAnnotations.js";
import { EyeIcon } from "./LexiconPage/components/Icons.jsx";
import useExamPracticeTimerStatus from "../hooks/useExamPracticeTimerStatus.js";
import "./SpeakingTeilExercisePage.css";

const TITLES = { 1: "Einander kennenlernen", 2: "Über ein Thema sprechen", 3: "Gemeinsam etwas planen" };
const C1_SPEAKING_SECONDS = { 1: 3 * 60, 2: 3 * 60 };
const formatCountdown = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
const turnKey = (turn) => typeof turn?.turn_key === "string" && turn.turn_key.trim() ? turn.turn_key : `turn:${turn.sequence}`;
const c1RecorderId = (turn, teil, exerciseId) => {
  const source = [turn?.source_teil, turn?.source_exercise_id, turn?.source_sequence];
  return source.every((value) => value != null && String(value).trim())
    ? `c1-teil-${source[0]}-${source[1]}-${source[2]}`
    : `c1-teil-${teil}-${exerciseId}-${turn.sequence}`;
};
const orderStateKey = (key) => key === "all" ? "dialogue-order:all" : `dialogue-order:section:${key}`;
const speakingRoleKind = (role) => String(role || "TN1").trim().toLowerCase() === "tn2" ? "tn2" : "tn1";
const isExaminerTurn = (turn) => /^(?:prüfer|pruefer)(?:in|\/in)?\b/i.test(String(turn?.role || "").trim());
const replaceLegacyLineBreaks = (text) => String(text || "").replace(/<br\s*\/?>/gi, "\n");

function isTelcB2Exercise(exercise) {
  const base = exercise?.exercise_base || {};
  return String(base.level || "").trim().toUpperCase() === "B2"
    && String(base.exam_type || "").trim().toUpperCase() === "TELC";
}

function isTelcB1Exercise(exercise) {
  const base = exercise?.exercise_base || {};
  return String(base.level || "").trim().toUpperCase() === "B1"
    && String(base.exam_type || "").trim().toUpperCase() === "TELC";
}

function isTelcC1Exercise(exercise) {
  const base = exercise?.exercise_base || {};
  return String(base.level || "").trim().toUpperCase() === "C1"
    && String(base.exam_type || "").trim().toUpperCase() === "TELC";
}

function isGoetheB1Exercise(exercise) {
  const base = exercise?.exercise_base || {};
  return String(base.level || "").trim().toUpperCase() === "B1"
    && String(base.exam_type || "").trim().toUpperCase() === "GOETHE";
}

function stableContentKey(value, fallback = "") {
  if (value == null) return fallback;
  if (typeof value !== "object") return String(value);
  return String(value.id ?? value.key ?? value.slug ?? value.sequence ?? value.participant ?? value.type ?? value.title ?? fallback);
}

function sectionKey(section) {
  return stableContentKey(section, "section");
}

function regionContentKey(value, section = null) {
  const explicitKey = value && typeof value === "object"
    ? value.id ?? value.key ?? value.slug
    : null;
  if (explicitKey != null) return String(explicitKey);
  const fallbackKey = stableContentKey(value, "content");
  return section ? `${section}:${fallbackKey}` : fallbackKey;
}

function turnAnnotationId(turn, section = null) {
  return `turn:${regionContentKey(turn, section)}`;
}

function materialAnnotationId(value, fallback = "material") {
  return `material:${stableContentKey(value, fallback)}`;
}

function explanationAnnotationId(turn, section = null, purpose = "") {
  return `explanation:${purpose ? `${purpose}:` : ""}${regionContentKey(turn, section)}`;
}

function SpeakingResetAction({ onReset }) {
  const { clearAnnotations } = useExamTextAnnotations();

  return (
    <ExamActionButton
      className="speaking-detail-reset-btn"
      label="Wiederholen"
      icon="rotate"
      onClick={() => {
        onReset();
        clearAnnotations();
      }}
    />
  );
}

function SectionArrowNavigation({ activeSection, sectionCount, onSelect, position }) {
  return (
    <div className={`speaking-detail-carousel-nav speaking-detail-carousel-nav--${position}`}>
      <button
        type="button"
        onClick={() => onSelect(activeSection - 1)}
        disabled={activeSection === 0}
      >
        ← Zurück
      </button>
      <button
        type="button"
        className="speaking-detail-carousel-next"
        onClick={() => onSelect(activeSection + 1)}
        disabled={activeSection === sectionCount - 1}
      >
        Weiter →
      </button>
    </div>
  );
}

function shuffledTurns(turns) {
  if (turns.length < 2) return [...turns];
  const next = [...turns].reverse();
  return next.every((turn, index) => turn.sequence === turns[index].sequence)
    ? [...turns.slice(1), turns[0]]
    : next;
}

function isCorrectOrder(turns, correctTurns) {
  return turns.length === correctTurns.length
    && turns.every((turn, index) => turn.sequence === correctTurns[index].sequence);
}

function restoreOrder(turns, state) {
  const turnByKey = new Map(turns.map((turn) => [turnKey(turn), turn]));
  const savedKeys = Array.isArray(state?.answer_payload?.ordered_turn_keys)
    ? state.answer_payload.ordered_turn_keys
    : [];
  return savedKeys.map((key) => turnByKey.get(key)).filter(Boolean);
}

function DialogueTurn({ turn, topic = "", recorderId, showPractice = false, favoriteProps = null, annotationRegionId = null, translationVisible = false, onToggleTranslation = null, showTranslationToggle = false }) {
  const role = turn.role || "TN1";
  const roleKind = role.startsWith("Prüfer") ? "examiner" : role.toLowerCase();
  const text = replaceLegacyLineBreaks(turn.text);
  const translation = replaceLegacyLineBreaks(turn.translation_zh).trim();
  return (
    <article className={`speaking-detail-turn speaking-detail-turn--${roleKind}`}>
      <div className={`speaking-detail-turn__heading${topic ? " speaking-detail-turn__heading--with-topic" : ""}`}>
        {topic ? <span className="speaking-detail-turn__topic">{topic}</span> : null}
        <span className="speaking-detail-turn__role">{role}</span>
      </div>
      {annotationRegionId ? (
        <AnnotatableTextRegion as="p" regionId={annotationRegionId}>{text}</AnnotatableTextRegion>
      ) : <p>{text}</p>}
      {translationVisible && translation ? (
        annotationRegionId ? (
          <AnnotatableTextRegion as="p" className="speaking-detail-turn__translation" regionId={`${annotationRegionId}:translation`}>{translation}</AnnotatableTextRegion>
        ) : <p className="speaking-detail-turn__translation">{translation}</p>
      ) : null}
      {showPractice ? (
        <div className="speaking-detail-turn__practice">
          <SpeakingPracticeRecorder
            key={recorderId}
            language="zh"
            recordingId={recorderId}
            audioUrl={turn.audio_url}
            trailingControl={showTranslationToggle && translation ? (
            <button
              type="button"
              className="speaking-detail-c1-translation-toggle"
              aria-label={translationVisible ? "隐藏中文翻译" : "显示中文翻译"}
              title="翻译"
              aria-pressed={translationVisible}
              onClick={onToggleTranslation}
            ><img src="/images/translate_icon.png" alt="" aria-hidden="true" /></button>
            ) : null}
          />
          {favoriteProps ? <ExerciseFavoriteButton {...favoriteProps} /> : null}
        </div>
      ) : null}
    </article>
  );
}

function DialogueBuilder({ turns, value, onChange, checked, recorderPrefix, favoriteForTurn, dialogLabel = "Dialog", annotationSectionKey = null }) {
  const touchDragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const boardRef = useRef(null);
  const [draggedKey, setDraggedKey] = useState("");
  const [selectedKey, setSelectedKey] = useState("");
  const [activeDropIndex, setActiveDropIndex] = useState(null);
  const [poolDropActive, setPoolDropActive] = useState(false);
  const [touchPosition, setTouchPosition] = useState(null);
  const shuffledPool = useMemo(() => shuffledTurns(turns), [turns]);
  const boardKeys = new Set(value.map(turnKey));
  const availableTurns = shuffledPool.filter((turn) => !boardKeys.has(turnKey(turn)));
  const tn1Pool = availableTurns.filter((turn) => speakingRoleKind(turn.role) === "tn1");
  const tn2Pool = availableTurns.filter((turn) => speakingRoleKind(turn.role) === "tn2");
  const draggedTurn = turns.find((turn) => turnKey(turn) === draggedKey);
  const selectedTurn = turns.find((turn) => turnKey(turn) === selectedKey);
  const orderIsCorrect = checked && isCorrectOrder(value, turns);

  function insertTurn(key, requestedIndex) {
    const turn = turns.find((item) => turnKey(item) === key);
    if (!turn) return;
    const currentIndex = value.findIndex((item) => turnKey(item) === key);
    const next = value.filter((item) => turnKey(item) !== key);
    let insertIndex = Math.max(0, Math.min(Number(requestedIndex), value.length));
    if (currentIndex >= 0 && currentIndex < insertIndex) insertIndex -= 1;
    next.splice(Math.min(insertIndex, next.length), 0, turn);
    onChange(next);
    setSelectedKey("");
  }

  function returnToPool(key) {
    onChange(value.filter((turn) => turnKey(turn) !== key));
  }

  function move(index, delta) {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= value.length) return;
    const next = [...value];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    onChange(next);
  }

  function finishDrag() {
    touchDragRef.current = null;
    setDraggedKey("");
    setActiveDropIndex(null);
    setPoolDropActive(false);
    setTouchPosition(null);
  }

  function dropIndexAtPoint(clientX, clientY) {
    const target = document.elementFromPoint(clientX, clientY);
    const boardItem = target?.closest?.("[data-speaking-board-item-index]");
    if (boardItem) {
      const index = Number(boardItem.dataset.speakingBoardItemIndex);
      const rect = boardItem.getBoundingClientRect();
      return clientY < rect.top + rect.height / 2 ? index : index + 1;
    }
    const dropZone = target?.closest?.("[data-speaking-drop-index]");
    if (dropZone) return Number(dropZone.dataset.speakingDropIndex);
    if (target?.closest?.("[data-speaking-board]")) return value.length;
    return null;
  }

  function handlePointerDown(event, key) {
    if (
      checked
      || event.pointerType === "mouse"
      || event.target.closest("button")
    ) return;
    event.preventDefault();
    touchDragRef.current = {
      pointerId: event.pointerId,
      key,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event) {
    const drag = touchDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      setDraggedKey(drag.key);
    }
    setTouchPosition({ x: event.clientX, y: event.clientY });
    const edgeSize = 88;
    if (event.clientY < edgeSize) window.scrollBy({ top: -18, behavior: "auto" });
    else if (event.clientY > window.innerHeight - edgeSize) window.scrollBy({ top: 18, behavior: "auto" });
    const target = document.elementFromPoint(event.clientX, event.clientY);
    const dropIndex = dropIndexAtPoint(event.clientX, event.clientY);
    const pool = target?.closest?.("[data-speaking-pool]");
    setActiveDropIndex(dropIndex);
    setPoolDropActive(Boolean(pool));
  }

  function handlePointerUp(event, cancelled = false) {
    const drag = touchDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    if (!cancelled && !drag.moved) {
      suppressClickRef.current = true;
      const turn = turns.find((item) => turnKey(item) === drag.key);
      if (turn) selectTurn(turn);
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    } else if (!cancelled) {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const dropIndex = dropIndexAtPoint(event.clientX, event.clientY);
      const pool = target?.closest?.("[data-speaking-pool]");
      if (dropIndex !== null) insertTurn(drag.key, dropIndex);
      else if (pool) returnToPool(drag.key);
    }
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    finishDrag();
  }

  function draggableProps(turn) {
    const key = turnKey(turn);
    return {
      draggable: !checked,
      onDragStart: (event) => {
        if (event.target.closest?.("[data-speaking-card-text]")) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", key);
        setDraggedKey(key);
      },
      onDragEnd: finishDrag,
      onPointerDown: (event) => handlePointerDown(event, key),
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: (event) => handlePointerUp(event, true),
    };
  }

  function selectTurn(turn) {
    if (checked) return;
    const key = turnKey(turn);
    setSelectedKey((current) => current === key ? "" : key);
    if (window.matchMedia("(max-width: 680px)").matches) {
      window.requestAnimationFrame(() => {
        boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  function renderPool(role, poolTurns) {
    return (
      <section
        className={`speaking-dialogue-pool speaking-dialogue-pool--${role.toLowerCase()}${poolDropActive ? " is-drop-active" : ""}`}
        data-speaking-pool={role}
        onDragOver={(event) => {
          if (!checked) {
            event.preventDefault();
            setPoolDropActive(true);
          }
        }}
        onDragLeave={() => setPoolDropActive(false)}
        onDrop={(event) => {
          event.preventDefault();
          returnToPool(event.dataTransfer.getData("text/plain"));
          finishDrag();
        }}
      >
        <h3>{role}</h3>
        <div className="speaking-dialogue-pool__cards">
          {poolTurns.map((turn) => (
            <article
              key={turnKey(turn)}
              className={`speaking-dialogue-card speaking-dialogue-card--${speakingRoleKind(role)}${draggedKey === turnKey(turn) ? " is-dragging" : ""}${selectedKey === turnKey(turn) ? " is-selected" : ""}`}
              role="button"
              tabIndex={checked ? -1 : 0}
              aria-pressed={selectedKey === turnKey(turn)}
              onClick={() => {
                if (!suppressClickRef.current) selectTurn(turn);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  selectTurn(turn);
                }
              }}
            >
              <span
                className="speaking-dialogue-card__handle"
                data-speaking-drag-handle="true"
                style={{ touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}
                {...draggableProps(turn)}
              >
                {role}
              </span>
              <AnnotatableTextRegion
                as="p"
                className="speaking-dialogue-card__text"
                data-speaking-card-text="true"
                regionId={turnAnnotationId(turn, annotationSectionKey)}
                style={{ userSelect: "text", WebkitUserSelect: "text", touchAction: "auto", cursor: "text" }}
              >
                {turn.text}
              </AnnotatableTextRegion>
            </article>
          ))}
          {!poolTurns.length ? <p className="speaking-dialogue-pool__empty">已全部放入对话区</p> : null}
        </div>
      </section>
    );
  }

  function renderDropZone(index) {
    return (
      <div
        key={`drop-${index}`}
        data-speaking-drop-index={index}
        className={`speaking-dialogue-board__drop${activeDropIndex === index ? " is-active" : ""}`}
        onDragOver={(event) => {
          if (!checked) {
            event.preventDefault();
            setActiveDropIndex(index);
          }
        }}
        onDragLeave={() => setActiveDropIndex((current) => current === index ? null : current)}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          insertTurn(event.dataTransfer.getData("text/plain"), index);
          finishDrag();
        }}
        onClick={() => {
          if (selectedKey && !checked) insertTurn(selectedKey, index);
        }}
      >
        <span>{selectedKey ? "点击放在这里" : value.length ? "插入这里" : "请拖拽上面的对话到此处"}</span>
      </div>
    );
  }

  return (
    <div className={`speaking-dialogue-builder${selectedKey ? " has-selected-turn" : ""}`}>
      <div className="speaking-dialogue-pools" aria-label="对话卡片池">
        {renderPool("TN1", tn1Pool)}
        {renderPool("TN2", tn2Pool)}
      </div>
      <section
        ref={boardRef}
        className={`speaking-dialogue-board${checked ? orderIsCorrect ? " is-correct" : " is-wrong" : ""}`}
        aria-label={checked ? orderIsCorrect ? "对话排序正确" : "对话排序错误" : "对话排序区"}
        data-speaking-board
        onDragOver={(event) => {
          if (checked) return;
          event.preventDefault();
          setActiveDropIndex(dropIndexAtPoint(event.clientX, event.clientY));
        }}
        onDrop={(event) => {
          if (checked) return;
          event.preventDefault();
          const index = dropIndexAtPoint(event.clientX, event.clientY);
          insertTurn(event.dataTransfer.getData("text/plain"), index ?? value.length);
          finishDrag();
        }}
      >
        {selectedTurn ? (
          <div className={`speaking-dialogue-board__selected speaking-dialogue-board__selected--${speakingRoleKind(selectedTurn.role)}`}>
            <div>
              <span>{selectedTurn.role || "TN1"}</span>
              <p>{selectedTurn.text}</p>
            </div>
            <button type="button" onClick={() => setSelectedKey("")} aria-label="取消选择">×</button>
          </div>
        ) : null}
        <div className="speaking-dialogue-board__header">
          <h3>{dialogLabel}</h3>
          <span>{value.length} / {turns.length}</span>
        </div>
        <div className="speaking-dialogue-board__list">
          {renderDropZone(0)}
          {value.map((turn, index) => (
            <div key={turnKey(turn)} className="speaking-dialogue-board__item">
              <article
                className={`speaking-dialogue-card speaking-dialogue-card--${speakingRoleKind(turn.role)} speaking-dialogue-card--placed${draggedKey === turnKey(turn) ? " is-dragging" : ""}`}
                data-speaking-board-item-index={index}
                onDragOver={(event) => {
                  if (checked) return;
                  event.preventDefault();
                  event.stopPropagation();
                  const rect = event.currentTarget.getBoundingClientRect();
                  setActiveDropIndex(event.clientY < rect.top + rect.height / 2 ? index : index + 1);
                }}
                onDrop={(event) => {
                  if (checked) return;
                  event.preventDefault();
                  event.stopPropagation();
                  const rect = event.currentTarget.getBoundingClientRect();
                  const dropIndex = event.clientY < rect.top + rect.height / 2 ? index : index + 1;
                  insertTurn(event.dataTransfer.getData("text/plain"), dropIndex);
                  finishDrag();
                }}
              >
                <div className="speaking-dialogue-card__heading">
                  <span
                    className="speaking-dialogue-card__handle"
                    data-speaking-drag-handle="true"
                    style={{ touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}
                    {...draggableProps(turn)}
                  >
                    {turn.role || "TN1"}
                  </span>
                  {!checked ? (
                    <div className="speaking-dialogue-card__actions">
                      <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="向上移动">↑</button>
                      <button type="button" onClick={() => move(index, 1)} disabled={index === value.length - 1} aria-label="向下移动">↓</button>
                      <button type="button" onClick={() => returnToPool(turnKey(turn))} aria-label="移回卡片池">×</button>
                    </div>
                  ) : null}
                </div>
                <AnnotatableTextRegion
                  as="p"
                  className="speaking-dialogue-card__text"
                  data-speaking-card-text="true"
                  regionId={turnAnnotationId(turn, annotationSectionKey)}
                  style={{ userSelect: "text", WebkitUserSelect: "text", touchAction: "auto", cursor: "text" }}
                >
                  {turn.text}
                </AnnotatableTextRegion>
              </article>
              {renderDropZone(index + 1)}
            </div>
          ))}
        </div>
      </section>
      {touchPosition && draggedTurn ? (
        <div className="speaking-dialogue-drag-preview" style={{ left: touchPosition.x, top: touchPosition.y }}>
          <span>{draggedTurn.role || "TN1"}</span>
          <p>{draggedTurn.text}</p>
        </div>
      ) : null}
      {checked ? (
        <div className="speaking-detail-answer">
          <h3>Richtige Reihenfolge</h3>
          <div className="speaking-detail-dialogue">
            {turns.map((turn) => (
              <DialogueTurn
                key={turnKey(turn)}
                turn={turn}
                showPractice
                recorderId={`${recorderPrefix}-${turn.sequence}`}
                favoriteProps={favoriteForTurn(turn)}
                annotationRegionId={explanationAnnotationId(turn, annotationSectionKey)}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function SpeakingTeilExercisePage({ teil }) {
  const { examType, exerciseId, level } = useParams();
  const scope = useMemo(() => examPreparationScope(level, examType), [examType, level]);
  const [exercise, setExercise] = useState(null);
  const [error, setError] = useState("");
  const [orders, setOrders] = useState({});
  const [checked, setChecked] = useState({});
  const [activeSection, setActiveSection] = useState(0);
  const [activeSlide, setActiveSlide] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [favorites, setFavorites] = useState({});
  const [favoritePending, setFavoritePending] = useState({});
  const [showC1Outline, setShowC1Outline] = useState(true);
  const [showC1Answer, setShowC1Answer] = useState(true);
  const [c1AttemptComplete, setC1AttemptComplete] = useState(false);
  const [c1RemainingSeconds, setC1RemainingSeconds] = useState(0);
  const [c1TimerRunning, setC1TimerRunning] = useState(false);
  const [visibleC1QuoteTranslations, setVisibleC1QuoteTranslations] = useState({});
  const [visibleC1Translations, setVisibleC1Translations] = useState({});
  const [presentationChecked, setPresentationChecked] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([fetchSpeakingTeilExerciseDetail(exerciseId, scope, teil), fetchSpeakingTurnStates(exerciseId)])
      .then(([data, stateData]) => {
        if (!active) return;
        setExercise(data);
        setActiveSlide(0);
        setShowC1Outline(true);
        const speakingSeconds = isTelcC1Exercise(data) ? C1_SPEAKING_SECONDS[Number(teil)] || 0 : 0;
        const stateResults = stateData?.results || [];
        const statesByKey = new Map(stateResults.map((item) => [item.turn_key, item]));
        const c1AttemptWasCompleted = Boolean(statesByKey.get("exercise-completion")?.answer_payload?.is_checked);
        setShowC1Answer(speakingSeconds === 0 || c1AttemptWasCompleted);
        setC1AttemptComplete(c1AttemptWasCompleted);
        setC1RemainingSeconds(speakingSeconds);
        setC1TimerRunning(false);
        setVisibleC1QuoteTranslations({});
        setVisibleC1Translations({});
        const content = data?.content || {};
        const usesGoethePresentation = isGoetheB1Exercise(data)
          && Number(teil) === 2
          && content.format === "goethe_b1_presentation";
        setPresentationChecked(Boolean(
          statesByKey.get("exercise-completion")?.answer_payload?.is_checked,
        ));
        if (Number(teil) === 2 && !usesGoethePresentation) {
          const allTurns = Array.isArray(content.dialogue) ? content.dialogue : [];
          const turns = isTelcB2Exercise(data) ? allTurns.filter((turn) => !isExaminerTurn(turn)) : allTurns;
          const state = statesByKey.get(orderStateKey("all"));
          const restored = restoreOrder(turns, state);
          setOrders({ all: restored });
          setChecked({ all: Boolean(state?.answer_payload?.is_checked) && restored.length === turns.length });
        }
        const contentTeil = Number(teil) === 1 && isGoetheB1Exercise(data) ? 3 : Number(teil);
        if (contentTeil === 3) {
          const nextOrders = {};
          const nextChecked = {};
          (content.sections || []).forEach((section, index) => {
            const turns = Array.isArray(section.turns) ? section.turns : [];
            const state = statesByKey.get(orderStateKey(index));
            const restored = restoreOrder(turns, state);
            nextOrders[index] = restored;
            nextChecked[index] = Boolean(state?.answer_payload?.is_checked) && restored.length === turns.length;
          });
          setOrders(nextOrders);
          setChecked(nextChecked);
        }
        setFavorites(Object.fromEntries(
          stateResults
            .filter((item) => String(item.turn_key).startsWith("turn:"))
            .map((item) => [item.turn_key, Boolean(item.is_favorited)])
        ));
      })
      .catch((err) => { if (active) setError(err?.message || "练习加载失败。"); });
    return () => { active = false; };
  }, [exerciseId, scope, teil]);

  useEffect(() => {
    if (!c1TimerRunning) return undefined;
    const timer = window.setInterval(() => {
      setC1RemainingSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [c1TimerRunning]);

  useEffect(() => {
    if (c1RemainingSeconds === 0) setC1TimerRunning(false);
  }, [c1RemainingSeconds]);

  const content = exercise?.content || {};
  const cards = Array.isArray(content.cards) ? content.cards : [];
  const dialogue = useMemo(() => Array.isArray(content.dialogue) ? content.dialogue : [], [content.dialogue]);
  const sections = useMemo(() => Array.isArray(content.sections) ? content.sections : [], [content.sections]);
  const slides = useMemo(() => Array.isArray(content.slides) ? content.slides : [], [content.slides]);
  const topics = Array.isArray(content.topics) ? content.topics : [];
  const hasC1Outline = Array.isArray(content.outline)
    ? content.outline.length > 0
    : typeof content.outline === "string" && content.outline.trim().length > 0;
  const base = exercise?.exercise_base || {};
  const dictionaryCollectionKey = examDictionaryCollectionKey(exercise, scope);
  const isB1Telc = isTelcB1Exercise(exercise);
  const usesB1Layout = isB1Telc || isGoetheB1Exercise(exercise);
  const usesB1PlanningTemplate = (isB1Telc && Number(teil) === 3)
    || (isGoetheB1Exercise(exercise) && Number(teil) === 1);
  const usesGoethePresentationTemplate = isGoetheB1Exercise(exercise)
    && Number(teil) === 2
    && content.format === "goethe_b1_presentation";
  const isB2Telc = isTelcB2Exercise(exercise);
  const isC1Telc = isTelcC1Exercise(exercise);
  const c1SpeakingSeconds = isC1Telc ? C1_SPEAKING_SECONDS[Number(teil)] || 0 : 0;
  const isC1SpeakingAttempt = c1SpeakingSeconds > 0;
  const examinerTurns = isB2Telc && Number(teil) === 2
    ? dialogue.filter(isExaminerTurn)
    : [];
  const sortableDialogue = isB2Telc && Number(teil) === 2
    ? dialogue.filter((turn) => !isExaminerTurn(turn))
    : dialogue;
  const taskTitle = isC1Telc
    ? ["Teil 1A", "Teil 1a + Teil 1b", "Teil 2"][Number(teil) - 1]
    : isB2Telc && Number(teil) === 1
      ? "Präsentation"
      : usesGoethePresentationTemplate
        ? "Ein Thema präsentieren"
      : usesB1PlanningTemplate
        ? TITLES[3]
        : TITLES[teil];
  const hideB2Task = isB2Telc;
  const isB2Teil3 = isB2Telc && Number(teil) === 3;
  const directTeil3Dialogue = useMemo(() => {
    if (!isB2Teil3) return [];
    return dialogue.map((turn) => {
      const sentenceType = String(turn.sentence_type || "").trim();
      const sectionIndex = sentenceType
        ? sections.findIndex((section) => String(section.type || "").trim() === sentenceType)
        : sections.findIndex((section) => (section.turns || []).some((sectionTurn) => sectionTurn === turn || (
          sectionTurn.sequence === turn.sequence && sectionTurn.text === turn.text
        )));
      return {
        turn,
        topic: sentenceType || (sectionIndex >= 0 ? sections[sectionIndex].type : ""),
        sectionIndex: sectionIndex >= 0 ? sectionIndex : 0,
      };
    });
  }, [dialogue, isB2Teil3, sections]);
  const isTeil3Complete = sections.length > 0 && sections.every((section, index) => {
    const sectionTurns = Array.isArray(section.turns) ? section.turns : [];
    return sectionTurns.length > 0
      && (orders[index] || []).length === sectionTurns.length
      && Boolean(checked[index]);
  });
  const currentSlide = slides[activeSlide];
  const currentSlideTurns = currentSlide
    ? dialogue.filter((turn) => turn.task === currentSlide.id)
    : [];
  const presentationFollowUpTurns = usesGoethePresentationTemplate
    ? dialogue.filter((turn) => turn.task === "Antwort/Frage")
    : [];
  useExamPracticeTimerStatus({
    loading: !exercise,
    completed: c1AttemptComplete || Object.values(checked).some(Boolean),
  });
  async function toggleFavorite(turn) {
    const key = turnKey(turn);
    const nextValue = !favorites[key];
    setFavoritePending((previous) => ({ ...previous, [key]: true }));
    try {
      await saveSpeakingTurnState({ exercise: exercise.id, turn_key: key, is_favorited: nextValue });
      setFavorites((previous) => ({ ...previous, [key]: nextValue }));
    } catch (err) {
      setError(err?.message || "收藏保存失败。");
    } finally {
      setFavoritePending((previous) => ({ ...previous, [key]: false }));
    }
  }

  const favoriteForTurn = (turn) => ({
    isFavorited: Boolean(favorites[turnKey(turn)]),
    pending: Boolean(favoritePending[turnKey(turn)]),
    onClick: () => toggleFavorite(turn),
  });

  async function checkSection(key, turns) {
    const value = orders[key] || [];
    const isCorrect = isCorrectOrder(value, turns);
    setChecked((previous) => ({ ...previous, [key]: true }));
    try {
      await saveSpeakingTurnState({
        exercise: exercise.id,
        turn_key: orderStateKey(key),
        answer_payload: {
          ordered_turn_keys: value.map(turnKey),
          is_checked: true,
        },
        is_correct: isCorrect,
      });
    } catch (err) {
      setError(err?.message || "作答结果保存失败。");
    }
  }

  async function resetSection(key) {
    setShowAll(false);
    setOrders((previous) => ({ ...previous, [key]: [] }));
    setChecked((previous) => ({ ...previous, [key]: false }));
    try {
      await saveSpeakingTurnState({
        exercise: exercise.id,
        turn_key: orderStateKey(key),
        answer_payload: {
          ordered_turn_keys: [],
          is_checked: false,
        },
        is_correct: null,
      });
    } catch (err) {
      setError(err?.message || "作答状态重置失败。");
    }
  }

  async function completeC1Attempt() {
    setC1TimerRunning(false);
    setC1AttemptComplete(true);
    setShowC1Answer(true);
    try {
      await saveSpeakingTurnState({
        exercise: exercise.id,
        turn_key: "exercise-completion",
        answer_payload: { is_checked: true },
      });
    } catch (err) {
      setError(err?.message || "完成状态保存失败。");
    }
  }

  async function setPresentationCompletion(isChecked) {
    setPresentationChecked(isChecked);
    try {
      await saveSpeakingTurnState({
        exercise: exercise.id,
        turn_key: "exercise-completion",
        answer_payload: { is_checked: isChecked },
        is_correct: isChecked ? true : null,
      });
    } catch (err) {
      setError(err?.message || "完成状态保存失败。");
    }
  }

  if (error) return <div className="speaking-detail-state speaking-detail-state--error">{error}</div>;
  if (!exercise) return <div className="speaking-detail-state">练习加载中...</div>;
  const currentSection = sections[activeSection];

  return (
    <ExamTextAnnotationProvider
      scope={exerciseAnnotationScope(exercise.exercise_base.exercise_type, exercise.id)}
      dictionaryCollectionKey={dictionaryCollectionKey}
      dictionaryEnabled={Boolean(dictionaryCollectionKey)}
    >
    <div className="speaking-detail-page">
      <div className="speaking-detail-topbar"><Link to={`${examPreparationLevelPath(scope)}/sprechen/teil-${teil}`} className="speaking-detail-back">← Zurück zu Sprechen {isC1Telc ? taskTitle : ["Teil 1", "Teil 2", "Teil 3"][Number(teil) - 1]}</Link></div>
      <header className="speaking-detail-hero">
        <p className="speaking-detail-hero__eyebrow">Sprechen · {taskTitle}</p>
        <div className="speaking-detail-hero__title-row"><h1>{base.title || taskTitle}</h1>{base.exam_type ? <span className="speaking-detail-title-badge">{base.exam_type}</span> : null}</div>
        <div className="speaking-detail-badges"><span>{base.level || scope?.level}</span>{shouldShowRealExamBadge(base) ? <span className="speaking-detail-badge--exam">真题</span> : null}</div>
      </header>
      <div className={isC1Telc
        ? `speaking-detail-c1-layout speaking-detail-c1-layout--teil-${teil}`
        : usesB1Layout
          ? `speaking-detail-b1-layout${usesGoethePresentationTemplate ? " speaking-detail-b1-layout--goethe-presentation" : ""}`
          : undefined}>
      <section className={`speaking-detail-card speaking-detail-task${isC1Telc && [1, 2].includes(Number(teil)) ? " speaking-detail-task--c1-topic" : ""}`}>
        <p className="speaking-detail-card__eyebrow">Aufgabe</p><h2>{taskTitle}</h2>
        <AnnotatableTextRegion as="p" className="speaking-detail-task__instruction" regionId="task">{exercise.instruction}</AnnotatableTextRegion>
        {!hideB2Task ? <SpeakingTaskBox text={replaceLegacyLineBreaks(
          usesGoethePresentationTemplate ? exercise.task : content.task,
        )} /> : null}
        {Number(teil) === 1 && topics.length ? <div className="speaking-detail-topic-list">{topics.map((topic) => <AnnotatableTextRegion as="span" key={stableContentKey(topic, topic.de || "topic")} regionId={materialAnnotationId(topic, "topic")}>{typeof topic === "string" ? topic : `${topic.de || ""}${topic.zh ? ` · ${topic.zh}` : ""}`}</AnnotatableTextRegion>)}</div> : null}
        {Number(teil) === 2 && cards.length ? <div className="speaking-detail-opinion-grid">{cards.map((card) => <AnnotatableTextRegion as="article" className="speaking-detail-opinion" key={stableContentKey(card, "card")} regionId={materialAnnotationId(card, "card")}><span>{card.participant}</span><h3>{card.title}</h3><p>{card.content}</p></AnnotatableTextRegion>)}</div> : null}
        {isC1Telc && [1, 2].includes(Number(teil)) && String(content.topic || "").trim() ? <p className="speaking-detail-c1-topic">{content.topic}</p> : null}
        {isC1SpeakingAttempt ? <div className="speaking-detail-c1-attempt">
          <div className="speaking-detail-c1-timer">
            <div><span>作答时间</span><strong role="timer" aria-live="off">{formatCountdown(c1RemainingSeconds)}</strong></div>
            <div className="speaking-detail-c1-timer__actions">
              <button type="button" aria-label={c1TimerRunning ? "暂停计时" : "开始计时"} title={c1TimerRunning ? "暂停计时" : "开始计时"} onClick={() => setC1TimerRunning((running) => !running)} disabled={c1RemainingSeconds === 0}>
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d={c1TimerRunning ? "M7 5h4v14H7zM15 5h4v14h-4z" : "m7 4 13 8-13 8z"} fill="currentColor" /></svg>
              </button>
              <button type="button" aria-label="重新计时" title="重新计时" onClick={() => { setC1TimerRunning(false); setC1RemainingSeconds(c1SpeakingSeconds); }}>
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.34-5.66L4 8.7M4 4v4.7h4.7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </div>
          </div>
          <SpeakingPracticeRecorder language="zh" recordingId={`c1-attempt-${teil}-${exerciseId}`} showSampleAudio={false} />
          {!c1AttemptComplete ? <button type="button" className="speaking-detail-c1-finish" onClick={completeC1Attempt}>完成并查看参考答案</button> : null}
        </div> : null}
        {isC1Telc && [1, 2].includes(Number(teil)) && hasC1Outline ? <div className="speaking-detail-c1-outline"><div className="speaking-detail-c1-section-header"><h3>参考提纲</h3><button type="button" className="speaking-detail-c1-visibility" aria-label={showC1Outline ? "隐藏参考提纲" : "显示参考提纲"} title={showC1Outline ? "隐藏参考提纲" : "显示参考提纲"} aria-expanded={showC1Outline} onClick={() => setShowC1Outline((visible) => !visible)}><EyeIcon isHidden={!showC1Outline} /></button></div>{showC1Outline ? <AnnotatableTextRegion as="div" className="speaking-detail-c1-outline__content" regionId="material:outline">{Array.isArray(content.outline) ? content.outline.map((point, index) => <p key={index}>{typeof point === "string" ? point : point.text || point.title}</p>) : content.outline}</AnnotatableTextRegion> : null}</div> : null}
        {isC1Telc && Number(teil) === 3 && Array.isArray(content.quotes) ? <div className="speaking-detail-c1-quotes">
          {content.quotes.map((quote, index) => {
            const translationVisible = Boolean(visibleC1QuoteTranslations[index]);
            return <blockquote className="speaking-detail-c1-quote" key={`${index}-${quote.text}`}><div className="speaking-detail-c1-quote__row"><p>{quote.text}</p>{quote.translation_zh ? <button type="button" className="speaking-detail-c1-translation-toggle" aria-label={translationVisible ? "隐藏中文翻译" : "显示中文翻译"} title="翻译" aria-pressed={translationVisible} onClick={() => setVisibleC1QuoteTranslations((previous) => ({ ...previous, [index]: !previous[index] }))}><img src="/images/translate_icon.png" alt="" aria-hidden="true" /></button> : null}</div>{translationVisible && quote.translation_zh ? <p className="speaking-detail-c1-quote__translation">{quote.translation_zh}</p> : null}</blockquote>;
          })}
        </div> : null}
      </section>
      {isC1Telc && (!isC1SpeakingAttempt || c1AttemptComplete) ? (
        <section className="speaking-detail-card speaking-detail-example speaking-detail-c1-answer">
          <div className="speaking-detail-c1-section-header"><h3>Beispielantwort</h3><button type="button" className="speaking-detail-c1-visibility" aria-label={showC1Answer ? "隐藏答案" : "显示答案"} title={showC1Answer ? "隐藏答案" : "显示答案"} aria-expanded={showC1Answer} onClick={() => setShowC1Answer((visible) => !visible)}><EyeIcon isHidden={!showC1Answer} /></button></div>
          {showC1Answer ? <div className="speaking-detail-c1-answer__content">
            {dialogue.length ? <div className="speaking-detail-dialogue speaking-detail-dialogue--flush">{dialogue.map((turn) => {
              const key = turnKey(turn);
              return <DialogueTurn key={key} turn={turn} showPractice recorderId={c1RecorderId(turn, teil, exerciseId)} favoriteProps={favoriteForTurn(turn)} annotationRegionId={turnAnnotationId(turn)} translationVisible={Boolean(visibleC1Translations[key])} showTranslationToggle onToggleTranslation={() => setVisibleC1Translations((previous) => ({ ...previous, [key]: !previous[key] }))} />;
            })}</div> : <article className="speaking-detail-c1-sample"><AnnotatableTextRegion as="p" regionId="reference-answer:de">{content.sample_de}</AnnotatableTextRegion>{content.sample_zh ? <AnnotatableTextRegion as="p" regionId="reference-answer:zh">{content.sample_zh}</AnnotatableTextRegion> : null}</article>}
          </div> : null}
        </section>
      ) : null}
      {isB2Telc && Number(teil) === 2 && String(content.source_text || "").trim() ? (
        <section className="speaking-detail-card speaking-detail-introduction">
          <p className="speaking-detail-card__eyebrow">Einleitung</p>
          <AnnotatableTextRegion as="p" className="speaking-detail-introduction__text" regionId="material:source-text">{content.source_text}</AnnotatableTextRegion>
        </section>
      ) : null}
      {!isC1Telc && Number(teil) === 1 && !usesB1PlanningTemplate ? (
        <section className="speaking-detail-card speaking-detail-example"><div className="speaking-detail-dialogue speaking-detail-dialogue--flush">{dialogue.map((turn) => <DialogueTurn key={turnKey(turn)} turn={turn} showPractice recorderId={`teil-1-${exerciseId}-${turn.sequence}`} annotationRegionId={turnAnnotationId(turn)} />)}</div></section>
      ) : null}
      {isB1Telc && Number(teil) === 2 ? (
        <section className="speaking-detail-card speaking-detail-example">
          <div className="speaking-detail-dialogue speaking-detail-dialogue--flush">
            {dialogue.map((turn) => (
              <DialogueTurn
                key={turnKey(turn)}
                turn={turn}
                showPractice
                recorderId={`teil-2-${exerciseId}-${turn.sequence}`}
                favoriteProps={favoriteForTurn(turn)}
                annotationRegionId={turnAnnotationId(turn)}
              />
            ))}
          </div>
        </section>
      ) : null}
      {usesGoethePresentationTemplate && currentSlide ? (
        <>
          <section className="speaking-detail-card speaking-detail-goethe-presentation">
            <header className="speaking-detail-goethe-presentation__header">
              <div>
                <p className="speaking-detail-card__eyebrow">Präsentation</p>
                <h2>Folie {activeSlide + 1} von {slides.length}</h2>
              </div>
              {content.duration ? (
                <span className="speaking-detail-goethe-presentation__duration">
                  Dauer: {content.duration}
                </span>
              ) : null}
            </header>
            <nav className="speaking-detail-goethe-presentation__tabs" aria-label="Foliennavigation">
              {slides.map((slide, index) => (
                <button
                  key={slide.id}
                  type="button"
                  className={index === activeSlide ? "is-active" : ""}
                  aria-current={index === activeSlide ? "step" : undefined}
                  aria-label={`Folie ${index + 1} anzeigen`}
                  onClick={() => setActiveSlide(index)}
                >
                  {index + 1}
                </button>
              ))}
            </nav>
            <article className="speaking-detail-goethe-slide">
              <AnnotatableTextRegion
                as="div"
                className="speaking-detail-goethe-slide__prompt"
                regionId={`slide:${currentSlide.id}:description`}
              >
                <PresentationNotesContent
                  text={currentSlide.description}
                  questions={[]}
                  values={{}}
                  onChange={() => {}}
                />
              </AnnotatableTextRegion>
              <AnnotatableTextRegion
                as="div"
                className="speaking-detail-goethe-slide__canvas"
                regionId={`slide:${currentSlide.id}:content`}
              >
                <PresentationNotesContent
                  text={currentSlide.content}
                  questions={[]}
                  values={{}}
                  onChange={() => {}}
                />
              </AnnotatableTextRegion>
            </article>
            {currentSlideTurns.length ? (
              <div className="speaking-detail-goethe-presentation__example">
                <h3>Beispiel</h3>
                <div className="speaking-detail-dialogue speaking-detail-dialogue--flush">
                  {currentSlideTurns.map((turn) => (
                    <DialogueTurn
                      key={turnKey(turn)}
                      turn={turn}
                      showPractice
                      recorderId={`goethe-teil-2-${exerciseId}-${turn.sequence}`}
                      favoriteProps={favoriteForTurn(turn)}
                      annotationRegionId={turnAnnotationId(turn, currentSlide.id)}
                    />
                  ))}
                </div>
              </div>
            ) : null}
            <SectionArrowNavigation
              activeSection={activeSlide}
              sectionCount={slides.length}
              onSelect={setActiveSlide}
              position="bottom"
            />
          </section>
          {presentationFollowUpTurns.length ? (
            <section className="speaking-detail-card speaking-detail-goethe-follow-up">
              <p className="speaking-detail-card__eyebrow">Nach der Präsentation</p>
              <h2>Antworten und Fragen</h2>
              <div className="speaking-detail-dialogue speaking-detail-dialogue--flush">
                {presentationFollowUpTurns.map((turn) => (
                  <DialogueTurn
                    key={turnKey(turn)}
                    turn={turn}
                    showPractice
                    recorderId={`goethe-teil-2-${exerciseId}-${turn.sequence}`}
                    favoriteProps={favoriteForTurn(turn)}
                    annotationRegionId={turnAnnotationId(turn, "follow-up")}
                  />
                ))}
              </div>
            </section>
          ) : null}
          <section className="speaking-detail-card speaking-detail-goethe-completion">
            <div className="speaking-detail-actions">
              <ExamActionButton
                className="speaking-detail-check-btn"
                label="Prüfen"
                icon="check"
                disabled={presentationChecked}
                onClick={() => setPresentationCompletion(true)}
              />
              {presentationChecked ? (
                <SpeakingResetAction onReset={() => setPresentationCompletion(false)} />
              ) : null}
            </div>
          </section>
        </>
      ) : null}
      {!isC1Telc && !isB1Telc && !usesGoethePresentationTemplate && Number(teil) === 2 ? (
        <section className="speaking-detail-card speaking-detail-example">
          {examinerTurns.length ? (
            <div className="speaking-detail-dialogue speaking-detail-dialogue--flush speaking-detail-examiner-turns">
              {examinerTurns.map((turn) => (
                <DialogueTurn
                  key={turnKey(turn)}
                  turn={turn}
                  showPractice
                  recorderId={`teil-2-${exerciseId}-${turn.sequence}`}
                  favoriteProps={favoriteForTurn(turn)}
                  annotationRegionId={turnAnnotationId(turn)}
                />
              ))}
            </div>
          ) : null}
          <p className="speaking-detail-card__eyebrow">Reihenfolge</p><h2>对话排序</h2>
          <div id="exercise-result-speaking-order-all">
            <DialogueBuilder turns={sortableDialogue} value={orders.all || []} onChange={(value) => { setOrders({ all: value }); setChecked({ all: false }); }} checked={Boolean(checked.all)} recorderPrefix={`teil-2-${exerciseId}`} favoriteForTurn={favoriteForTurn} />
          </div>
          <ExerciseResultSummary
            visible={Boolean(checked.all)}
            items={[{
              targetId: "exercise-result-speaking-order-all",
              number: 1,
              isCorrect: isCorrectOrder(orders.all || [], sortableDialogue),
            }]}
          />
          <div className="speaking-detail-actions"><ExamActionButton className="speaking-detail-check-btn" label="Prüfen" icon="check" disabled={Boolean(checked.all) || !sortableDialogue.length || (orders.all || []).length !== sortableDialogue.length} onClick={() => checkSection("all", sortableDialogue)} />{checked.all ? <SpeakingResetAction onReset={() => resetSection("all")} /> : null}</div>
        </section>
      ) : null}
      {!isC1Telc && isB2Teil3 ? (
        <section className="speaking-detail-card speaking-detail-example">
          <div className="speaking-detail-dialogue speaking-detail-dialogue--flush">
            {directTeil3Dialogue.map(({ turn, topic, sectionIndex }) => (
              <DialogueTurn
                key={turnKey(turn)}
                turn={turn}
                topic={topic}
                showPractice
                recorderId={`teil-3-${exerciseId}-${sectionIndex}-${turn.sequence}`}
                annotationRegionId={turnAnnotationId(turn)}
              />
            ))}
          </div>
        </section>
      ) : null}
      {usesB1PlanningTemplate ? (
        <section className="speaking-detail-card speaking-detail-example">
          {sections.map((section, sectionIndex) => {
            const key = sectionKey(section);
            return <section key={key}>
              <AnnotatableTextRegion as="h2" regionId={`section:${key}`}>{section.type}</AnnotatableTextRegion>
              <div className="speaking-detail-dialogue speaking-detail-dialogue--flush">
                {(section.turns || []).map((turn) => (
                  <DialogueTurn
                    key={turnKey(turn)}
                    turn={turn}
                    showPractice
                    recorderId={`teil-${teil}-${exerciseId}-${sectionIndex}-${turn.sequence}`}
                    favoriteProps={favoriteForTurn(turn)}
                    annotationRegionId={turnAnnotationId(turn, key)}
                  />
                ))}
              </div>
            </section>;
          })}
        </section>
      ) : null}
      {!isC1Telc && !isB1Telc && Number(teil) === 3 && !isB2Teil3 && currentSection ? (
        <section className="speaking-detail-card speaking-detail-example">
          <div className="speaking-detail-carousel-header">
            <h2 className="speaking-detail-carousel-title">
              <AnnotatableTextRegion
                as="span"
                regionId={`section:${sectionKey(currentSection)}`}
                style={{ color: "inherit", fontSize: "inherit", fontWeight: "inherit" }}
              >
                {currentSection.type}
              </AnnotatableTextRegion>
              <span>{activeSection + 1} / {sections.length}</span>
            </h2>
          </div>
          <SectionArrowNavigation activeSection={activeSection} sectionCount={sections.length} onSelect={setActiveSection} position="top" />
          <nav className="speaking-detail-section-nav" aria-label="对话段落导航">
            {sections.map((section, index) => (
              <button
                key={`${section.type}-${index}`}
                type="button"
                className={index === activeSection ? "is-active" : ""}
                aria-current={index === activeSection ? "step" : undefined}
                aria-label={`进入第 ${index + 1} 个对话段落：${section.type}`}
                title={section.type}
                onClick={() => setActiveSection(index)}
              >
                {index + 1}
              </button>
            ))}
          </nav>
          <div id={`exercise-result-speaking-order-${activeSection}`}>
            <DialogueBuilder key={activeSection} turns={currentSection.turns || []} value={orders[activeSection] || []} onChange={(value) => { setShowAll(false); setOrders((previous) => ({ ...previous, [activeSection]: value })); setChecked((previous) => ({ ...previous, [activeSection]: false })); }} checked={Boolean(checked[activeSection])} recorderPrefix={`teil-3-${exerciseId}-${activeSection}`} favoriteForTurn={favoriteForTurn} annotationSectionKey={sectionKey(currentSection)} />
          </div>
          <SectionArrowNavigation activeSection={activeSection} sectionCount={sections.length} onSelect={setActiveSection} position="bottom" />
          <ExerciseResultSummary
            visible={Boolean(checked[activeSection])}
            items={[{
              targetId: `exercise-result-speaking-order-${activeSection}`,
              number: activeSection + 1,
              isCorrect: isCorrectOrder(orders[activeSection] || [], currentSection.turns || []),
            }]}
          />
          <div className="speaking-detail-actions"><ExamActionButton className="speaking-detail-check-btn" label="Prüfen" icon="check" disabled={Boolean(checked[activeSection]) || !(currentSection.turns || []).length || (orders[activeSection] || []).length !== (currentSection.turns || []).length} onClick={() => checkSection(activeSection, currentSection.turns || [])} />{checked[activeSection] ? <SpeakingResetAction onReset={() => resetSection(activeSection)} /> : null}<button type="button" className="speaking-detail-toggle-all" disabled={!isTeil3Complete} onClick={() => setShowAll((value) => !value)}>{showAll ? "完整对话收起" : "展示全部完整对话"}</button></div>
          {showAll ? <div className="speaking-detail-full-dialogue"><h3>Vollständiger Dialog</h3>{sections.map((section) => { const key = sectionKey(section); return <section key={key}><AnnotatableTextRegion as="h4" regionId={`explanation:section:${key}`}>{section.type}</AnnotatableTextRegion><div className="speaking-detail-dialogue">{(section.turns || []).map((turn) => <DialogueTurn key={turnKey(turn)} turn={turn} annotationRegionId={explanationAnnotationId(turn, key, "full")} />)}</div></section>; })}</div> : null}
        </section>
      ) : null}
      </div>
    </div>
    </ExamTextAnnotationProvider>
  );
}
