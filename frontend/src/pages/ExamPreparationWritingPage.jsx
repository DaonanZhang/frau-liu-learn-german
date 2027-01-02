import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { fetchWritingExercises } from "../api/exam_preparation/writingExercises.js";
import { useAuth } from "../api/auth/useAuth.js";
import { showExamPreparationPurchasePrompt } from "../utils/examPreparationTrial.js";
import { examPreparationLevelPath, examPreparationScope } from "../utils/examPreparationScope.js";
import { isTelcC1Writing, writingCardContent, writingWordLimitLabel } from "./writingDisplay.js";
import RealExamFilter from "../components/examPreparation/RealExamFilter.jsx";
import ExamPreparationCountMeta from "../components/examPreparation/ExamPreparationCountMeta.jsx";
import "./ExamPreparationWritingPage.css";

const GOETHE_WRITING_PARTS = [
  { part: 1, title: "Private E-Mail", description: "根据情境完成一封私人邮件。" },
  { part: 2, title: "Meinung äußern", description: "在 Gästebuch 中表达并说明自己的观点。" },
  { part: 3, title: "Formelle E-Mail", description: "根据情境完成一封正式短邮件。" },
];

function getWritingPart(exercise) {
  return Number(exercise?.writing_part ?? exercise?.content?.writing_part);
}

export default function ExamPreparationWritingPage() {
  const { examType, level, writingPart } = useParams();
  const scope = useMemo(() => examPreparationScope(level, examType), [examType, level]);
  const navigate = useNavigate();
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
        const data = await fetchWritingExercises(scope);
        if (!aborted) {
          const results = Array.isArray(data?.results) ? data.results : [];
          setExercises([...results].sort(
            (left, right) => Number(Boolean(left?.is_completed)) - Number(Boolean(right?.is_completed)),
          ));
          setExerciseCount(Number.isFinite(data?.count) ? data.count : results.length);
        }
      } catch (error) {
        if (!aborted) {
          setErrorText(error?.message || "写作练习加载失败。");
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
  }, [scope]);

  if (!scope) return <Navigate to="/modules/exam-preparation" replace />;

  const isGoethe = scope.examType === "GOETHE";
  const selectedPart = writingPart ? Number(writingPart) : null;
  if (isGoethe && writingPart && ![1, 2, 3].includes(selectedPart)) {
    return <Navigate to={`${examPreparationLevelPath(scope)}/schreiben`} replace />;
  }

  const partExercises = isGoethe && selectedPart
    ? exercises.filter((exercise) => getWritingPart(exercise) === selectedPart)
    : exercises;
  const visibleExercises = realOnly
    ? partExercises.filter((exercise) => exercise.exercise_base?.is_real_exam)
    : partExercises;
  const visibleExerciseCount = realOnly || (isGoethe && selectedPart) ? visibleExercises.length : exerciseCount;
  const showsGoethePartRouter = isGoethe && !selectedPart;
  const backPath = selectedPart
    ? `${examPreparationLevelPath(scope)}/schreiben`
    : examPreparationLevelPath(scope);
  const backLabel = selectedPart ? "← 返回写作部分" : "← 返回备考季";

  return (
    <div className="writing-page">
      <div className="writing-topbar">
        <Link to={backPath} className="writing-topbar__back">
          {backLabel}
        </Link>
        {scope.examType === "TELC" && !loading && !errorText && exercises.length > 0 ? (
          <RealExamFilter active={realOnly} onChange={setRealOnly} />
        ) : null}
      </div>

      <section className="writing-hero">
        <div>
          <p className="writing-hero__eyebrow">Schreiben</p>
          <h1 className="writing-hero__title">
            {selectedPart ? `Schreiben Teil ${selectedPart}` : "写作模块"}
          </h1>
          <p className="writing-hero__copy">
            {scope.examType === "GOETHE"
              ? "练习私人邮件、观点表达和正式短邮件三个部分。"
              : scope.level === "C1" ? "根据两条引语完成一篇不少于 350 词的文章，限时 70 分钟。" : "考试时间 30 分钟。根据朋友或机构发来的电子邮件完成回复，必须涵盖题目给出的 4 个提示要点（Leitpunkte），并注意书信格式、恰当语体与逻辑连贯性。"}
          </p>
          {!loading && !errorText ? <ExamPreparationCountMeta items={[{ value: visibleExerciseCount, label: "道题目" }]} /> : null}
        </div>
      </section>

      {loading ? <p className="writing-state">写作练习加载中...</p> : null}
      {errorText ? <p className="writing-state writing-state--error">{errorText}</p> : null}

      {!loading && !errorText && showsGoethePartRouter ? (
        <section className="writing-part-grid" aria-label="Goethe B1 写作部分">
          {GOETHE_WRITING_PARTS.map((part) => {
            const count = exercises.filter(
              (exercise) => getWritingPart(exercise) === part.part,
            ).length;
            return (
              <Link
                key={part.part}
                to={`${examPreparationLevelPath(scope)}/schreiben/teil/${part.part}`}
                className="writing-part-card"
              >
                <span className="writing-part-card__eyebrow">Schreiben</span>
                <h2 className="writing-part-card__title">Teil {part.part}</h2>
                <strong className="writing-part-card__subtitle">{part.title}</strong>
                <p className="writing-part-card__description">{part.description}</p>
                <ExamPreparationCountMeta items={[{ value: count, label: "道题目" }]} />
                <span className="writing-part-card__cta">进入 Teil {part.part}</span>
              </Link>
            );
          })}
        </section>
      ) : null}

      {!loading && !errorText && !showsGoethePartRouter ? (
        <section className="writing-list-grid" aria-label="写作练习列表">
          {visibleExercises.map((exercise, index) => {
            const { title, preview } = writingCardContent(exercise);
            const timeLimit = exercise?.time_limit_minutes ? `${exercise.time_limit_minutes} 分钟` : isTelcC1Writing(exercise) ? "70 分钟" : "不限时";
            const wordsLimit = writingWordLimitLabel(exercise);
            const isLocked = Boolean(exercise?.is_locked);
            const isCompleted = Boolean(exercise?.is_completed);
            const showFreeTrialBadge = Boolean(exercise?.show_free_trial_badge);

            const cardContent = (
              <>
                <div className="writing-entry-card__top">
                  <div className="writing-entry-card__meta">
                    <div className="writing-entry-card__badges">
                      <span className="writing-entry-card__chip">
                        {getWritingPart(exercise) ? `Teil ${getWritingPart(exercise)}` : "写作任务"}
                      </span>
                      {showFreeTrialBadge ? (
                        <span className="writing-entry-card__trial-badge" aria-label="免费试用">
                          免费试用
                        </span>
                      ) : null}
                      {isCompleted ? <span className="writing-entry-card__completed-badge">已完成</span> : null}
                    </div>
                    <span className="writing-entry-card__focus">书面表达</span>
                  </div>
                  <h2 className="writing-entry-card__title">{title}</h2>
                </div>

                {isLocked ? (
                  <span className="writing-entry-card__lock" aria-hidden="true">🔒</span>
                ) : null}

                {preview ? <p className="writing-entry-card__description">{preview}</p> : null}

                <div className="writing-entry-card__facts">
                  <span className="writing-entry-card__fact">{timeLimit}</span>
                  <span className="writing-entry-card__fact">{wordsLimit}</span>
                </div>

                <div className="writing-entry-card__bottom">
                  <span className="writing-entry-card__cta">
                    {isLocked ? "购买后解锁" : "进入题目"}
                  </span>
                </div>
              </>
            );

            return isLocked ? (
              <button
                key={exercise.id || index}
                type="button"
                className={["writing-entry-card", "writing-entry-card--locked", isCompleted ? "writing-entry-card--completed" : ""].filter(Boolean).join(" ")}
                onClick={() => showExamPreparationPurchasePrompt(navigate, user, scope)}
              >
                {cardContent}
              </button>
            ) : (
              <Link
                key={exercise.id || index}
                to={`${examPreparationLevelPath(scope)}/schreiben/${exercise.id}`}
                className={["writing-entry-card", isCompleted ? "writing-entry-card--completed" : ""].filter(Boolean).join(" ")}
              >
                {cardContent}
              </Link>
            );
          })}
        </section>
      ) : null}

      {!loading && !errorText && !showsGoethePartRouter && visibleExercises.length === 0 ? (
        <p className="writing-state">{realOnly ? "暂无真题" : "暂时还没有可用的写作练习。"}</p>
      ) : null}
    </div>
  );
}
