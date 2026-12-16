import { useState } from "react";
import { AnnotatableTextRegion } from "./ExamTextAnnotations.jsx";
import ExamVocabularyCard from "./ExamVocabularyCard.jsx";

export function TranslationVisibilityIcon() {
  return (
    <img className="translation-visibility-icon" src="/images/translate_icon.png" alt="" aria-hidden="true" />
  );
}

export function VocabularyCollapseIcon({ expanded }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={expanded ? "m6 10 6 6 6-6" : "m6 14 6-6 6 6"} />
    </svg>
  );
}

export function StoredLineBreaks({ text, fallback = "" }) {
  return String(text || fallback).split(/<br\s*\/?>|\r\n?|\n/gi).map((part, index) => (
    <span key={`${index}-${part}`}>
      {index > 0 ? <br /> : null}{part}
    </span>
  ));
}

function wordCount(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export default function WritingExerciseWorkspace({
  exercise,
  template,
  isTelcB2,
  isTelcC1 = false,
  showTranslations = true,
  showVocabulary = true,
  value,
  onChange,
  disabled = false,
  metaPanel = null,
  requestRef,
  taskRef,
  inputRef,
  requestClassName = "",
  taskClassName = "",
  inputClassName = "",
  requestRegionId = "task",
  promptRegionId = "prompt",
  inputHeaderAction = null,
}) {
  const [hiddenQuoteTranslations, setHiddenQuoteTranslations] = useState({});
  const presentation = template || {
    requestLayout: isTelcC1 ? "none" : isTelcB2 ? "announcement" : "email",
    requestHeading: isTelcB2 ? "Aushang" : "E-Mail",
    requestRecipient: "An: Prüfende",
    taskLayout: isTelcC1 ? "c1" : "default",
    taskHeading: "写作要求",
    showQuotes: isTelcC1,
    showVocabulary: isTelcC1,
    longInput: isTelcB2,
  };
  const usesAnnouncement = presentation.requestLayout === "announcement";
  const usesQuotes = presentation.showQuotes;
  const usesTranslationToggles = presentation.translationMode === "toggle";
  const [visibleTranslations, setVisibleTranslations] = useState({});
  const translationKey = (section) => `${exercise?.id || "exercise"}:${section}`;
  const isTranslationVisible = (section) => showTranslations && (
    !usesTranslationToggles || Boolean(visibleTranslations[translationKey(section)])
  );
  const translationToggle = (section, label, translation) => {
    if (!usesTranslationToggles || !showTranslations || !translation) return null;
    const key = translationKey(section);
    const visible = Boolean(visibleTranslations[key]);
    return (
      <button
        type="button"
        className="writing-detail-translation-toggle"
        aria-label={`${visible ? "隐藏" : "显示"} ${label} 中文翻译`}
        title="翻译"
        aria-pressed={visible}
        onClick={() => setVisibleTranslations((current) => ({
          ...current,
          [key]: !current[key],
        }))}
      >
        <TranslationVisibilityIcon />
      </button>
    );
  };
  const taskTranslation = exercise?.content?.task_translation_zh;
  const requestTranslation = exercise?.content?.request_translation_zh;
  const taskCard = (
    <article
      ref={taskRef}
      className={[
        "writing-detail-task-card",
        presentation.taskLayout === "c1" ? "writing-detail-task-card--c1" : "",
        presentation.taskLayout === "guestbook" ? "writing-detail-task-card--guestbook" : "",
        taskClassName,
      ].filter(Boolean).join(" ")}
    >
      {usesTranslationToggles && taskTranslation ? (
        <div className="writing-detail-task-card__heading">
          <h2>{presentation.taskHeading}</h2>
          {translationToggle("task", presentation.taskHeading, taskTranslation)}
        </div>
      ) : <h2>{presentation.taskHeading}</h2>}
      <AnnotatableTextRegion as="p" regionId={promptRegionId}>
        <StoredLineBreaks text={exercise?.task_text} fallback="请根据题目要求完成写作。" />
      </AnnotatableTextRegion>
      {isTranslationVisible("task") && !usesAnnouncement && !usesQuotes && taskTranslation ? <p className="writing-detail-translation-zh">{taskTranslation}</p> : null}
    </article>
  );

  return (
    <div className="writing-detail-content">
      {presentation.requestLayout !== "none" ? <section
        ref={requestRef}
        className={[
          "writing-detail-request-panel",
          `writing-detail-request-panel--${presentation.requestLayout}`,
          requestClassName,
        ].filter(Boolean).join(" ")}
      >
        {usesAnnouncement ? (
          <>
            <div className="writing-detail-request-panel__announcement-title">
              <h2>{presentation.requestHeading}</h2>
            </div>
            <div className="writing-detail-request-panel__announcement-sheet">
              <span className="writing-detail-request-panel__notice-pin" aria-hidden="true">📌</span>
              <AnnotatableTextRegion className="writing-detail-request-panel__body" as="p" regionId={requestRegionId}>
                <StoredLineBreaks text={exercise?.request_text} fallback="请阅读题目要求并完成写作。" />
              </AnnotatableTextRegion>
            </div>
          </>
        ) : presentation.requestLayout === "email" ? (
          <>
            <div className="writing-detail-request-panel__heading">
              <h2>{presentation.requestHeading}</h2>
              {translationToggle("request", presentation.requestHeading, requestTranslation)}
            </div>
            <div className="writing-detail-request-panel__recipient">{presentation.requestRecipient}</div>
            <AnnotatableTextRegion className="writing-detail-request-panel__body" as="p" regionId={requestRegionId}>
              <StoredLineBreaks text={exercise?.request_text} fallback="请阅读题目要求并完成写作。" />
            </AnnotatableTextRegion>
            {isTranslationVisible("request") && requestTranslation ? <p className="writing-detail-translation-zh">{requestTranslation}</p> : null}
          </>
        ) : (
          <>
            <div className="writing-detail-request-panel__heading">
              <h2>{presentation.requestHeading}</h2>
              {translationToggle("request", presentation.requestHeading, requestTranslation)}
            </div>
            <AnnotatableTextRegion className="writing-detail-request-panel__body" as="p" regionId={requestRegionId}>
              <StoredLineBreaks text={exercise?.request_text} fallback="请阅读题目要求并完成写作。" />
            </AnnotatableTextRegion>
            {isTranslationVisible("request") && requestTranslation ? <p className="writing-detail-translation-zh">{requestTranslation}</p> : null}
          </>
        )}
      </section> : null}

      {usesQuotes ? taskCard : null}

      {usesQuotes ? (
        <section className="writing-detail-c1-quotes" aria-label="引语">
          {(Array.isArray(exercise?.content?.quotes) ? exercise.content.quotes : []).map((quote, index) => {
            const quoteTitle = `Zitate ${index + 1}`;
            const translationVisible = showTranslations && !hiddenQuoteTranslations[index];
            return <article key={`${index}-${quote.text}`} className="writing-detail-c1-quote">
              <div className="writing-detail-c1-quote__header">
                <h2>{quoteTitle}</h2>
                {showTranslations && quote.translation_zh ? <button
                  type="button"
                  className="writing-detail-translation-toggle"
                  aria-label={`${translationVisible ? "隐藏" : "显示"} ${quoteTitle} 中文翻译`}
                  title="翻译"
                  onClick={() => setHiddenQuoteTranslations((current) => ({
                    ...current,
                    [index]: !current[index],
                  }))}
                >
                  <TranslationVisibilityIcon hidden={!translationVisible} />
                </button> : null}
              </div>
              <p>{quote.text}</p>
              {translationVisible && quote.translation_zh ? <p>{quote.translation_zh}</p> : null}
            </article>;
          })}
        </section>
      ) : null}

      {showVocabulary && presentation.showVocabulary && Array.isArray(exercise?.content?.vocabulary_pages) && exercise.content.vocabulary_pages.length ? (
        <VocabularyPages pages={exercise.content.vocabulary_pages} />
      ) : null}

      {metaPanel}

      <section className={[
        "writing-detail-workspace",
        usesQuotes ? "writing-detail-workspace--c1" : "",
        presentation.taskLayout === "guestbook" ? "writing-detail-workspace--matched" : "",
      ].filter(Boolean).join(" ")}>
        {!usesQuotes ? taskCard : null}

        <article
          ref={inputRef}
          className={[
            "writing-detail-input-card",
            presentation.longInput ? "writing-detail-input-card--long" : "",
            inputClassName,
          ].filter(Boolean).join(" ")}
        >
          <div className="writing-detail-input-card__header">
            <h2>我的作答</h2>
            {inputHeaderAction}
            <span>{wordCount(value)} 词</span>
          </div>
          <textarea
            className="writing-detail-textarea"
            wrap="soft"
            value={value}
            onChange={onChange}
            disabled={disabled}
            placeholder="请在这里输入你的写作内容..."
          />
        </article>
      </section>

    </div>
  );
}

export function VocabularyPages({ pages }) {
  const [pageIndex, setPageIndex] = useState(0);
  const [isExpanded, setIsExpanded] = useState(true);
  const page = pages[pageIndex] || {};
  const entries = Array.isArray(page) ? page : Array.isArray(page.entries) ? page.entries : [];
  return (
    <aside className="writing-detail-vocabulary" aria-label="词汇表">
      <div className="writing-detail-vocabulary__header">
        <strong>相关词汇</strong>
        <button
          type="button"
          aria-label={isExpanded ? "收起词汇表" : "展开词汇表"}
          title={isExpanded ? "收起词汇表" : "展开词汇表"}
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((expanded) => !expanded)}
        >
          <VocabularyCollapseIcon expanded={isExpanded} />
        </button>
      </div>
      {isExpanded ? (
        <>
          <div className="writing-detail-vocabulary__cards">
            {entries.map((entry, index) => <ExamVocabularyCard entry={entry} key={`${entry.card?.id || entry.word || entry.term || index}`} />)}
          </div>
          <footer className="writing-detail-vocabulary__pagination">
            <button type="button" onClick={() => setPageIndex((current) => Math.max(0, current - 1))} disabled={pageIndex === 0} aria-label="上一页">←</button>
            <span>{pageIndex + 1} / {pages.length}</span>
            <button type="button" onClick={() => setPageIndex((current) => Math.min(pages.length - 1, current + 1))} disabled={pageIndex >= pages.length - 1} aria-label="下一页">→</button>
          </footer>
        </>
      ) : null}
    </aside>
  );
}
