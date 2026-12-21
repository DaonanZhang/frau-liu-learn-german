import "./Navigator.css";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../api/auth";
import useMaxWidth from "../hooks/useMaxWidth.js";
import { EXAM_PREPARATION_MODULE } from "../pages/Homepage/homeShared.js";
import { hasModuleAccess } from "../utils/moduleAccess.js";
import { examPreparationPurchasePath, examPreparationScope } from "../utils/examPreparationScope.js";
import { useDictionaryPreference } from "./dictionary/DictionaryPreference.jsx";

const EXAM_EXERCISE_SECTIONS = new Set([
  "schreiben",
  "sprachbausteine/cloze-choice", "sprachbausteine/cloze-matching",
  "hoeren/short-text-prep", "hoeren/short-text-once", "hoeren/dialog-twice",
  "lesen/cloze-matching", "lesen/title-matching", "lesen/understanding", "lesen/ad-matching",
  "lesen/teil-1", "lesen/teil-5",
  "sprechen/teil-1", "sprechen/teil-2", "sprechen/teil-3",
]);

export default function Navigator() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { enabled: dictionaryEnabled, toggle: toggleDictionary } = useDictionaryPreference();

  const isMobileView = useMaxWidth(990);

  if (loading) {
    return null;
  }

  const displayName = user?.username || user?.telephone || "用户";

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const pathname = location.pathname;

  const isManualActive = pathname.startsWith("/manual");
  const isLearningRecordsActive = pathname.startsWith("/learning-records");
  const isLexiconActive = pathname.startsWith("/lexicon");
  const isFavoriteQuestionsActive = pathname.startsWith("/favorite-questions");
  const isProfileActive = pathname.startsWith("/profile");
  const isExamPreparationActive = pathname.startsWith("/modules/exam-preparation");
  const isExamPreparationPurchaseActive = pathname === "/modules/exam-preparation/purchase";
  const examPathMatch = pathname.match(/^\/modules\/exam-preparation\/(?:(telc|goethe)\/)?(b1|b2|c1)(?:\/|$)/i);
  const examTypePath = examPathMatch?.[1]?.toUpperCase() || "TELC";
  const examLevelPath = examPathMatch?.[2]?.toLowerCase() || null;
  const examScope = examPreparationScope(examLevelPath, examTypePath);
  const isExamPreparationRecordsActive = /^\/modules\/exam-preparation\/telc\/(b1|b2|c1)\/mock-exams(?:\/|$)/i.test(pathname);
  const exerciseSection = pathname.match(/^\/modules\/exam-preparation\/(?:(?:telc|goethe)\/)?(?:b1|b2|c1)\/(.+)\/\d+\/?$/i)?.[1]?.toLowerCase();
  const showDictionaryToggle = /^\/videos\/\d+\/?$/i.test(pathname)
    || EXAM_EXERCISE_SECTIONS.has(exerciseSection)
    || /^\/modules\/exam-preparation\/telc\/(?:b1|b2|c1)\/mock-exam\/?$/i.test(pathname);

  const titleText = isMobileView ? "符号刘" : "符号刘的德语素材库";
  const manualText = isMobileView ? "手册" : "操作手册";
  const learningRecordsText = isMobileView ? "记录" : "学习记录";
  const lexiconText = isMobileView ? "卡片" : "德语卡片";
  const favoriteQuestionsText = isMobileView ? "收藏题" : "收藏题目";
  const examRecordsText = isMobileView ? "考试记录" : "模拟考试记录";
  const redeemText = isMobileView ? "兑换" : "兑换码";
  const hasFullExamAccess = hasModuleAccess(user, EXAM_PREPARATION_MODULE);
  const examRenewText = hasFullExamAccess
    ? (isMobileView ? "续费" : "延长备考季")
    : (isMobileView ? "解锁" : "解锁备考季");

  return (
    <header className="navigator">
      <div className="nav-container">
        <div
          className="nav-left"
          role="button"
          tabIndex={0}
          onClick={() => {
            navigate("/");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              navigate("/");
            }
          }}
        >
          <img src="/images/icon.jpeg" alt="logo" className="nav-logo" />
          <span className="nav-title">{titleText}</span>
        </div>

        <nav className="nav-right">
          {showDictionaryToggle && toggleDictionary ? (
            <button
              type="button"
              role="switch"
              aria-checked={dictionaryEnabled}
              className="nav-btn nav-dictionarySwitch"
              onClick={toggleDictionary}
            >
              词典<span className="nav-dictionaryTrack" aria-hidden="true" />
            </button>
          ) : null}

          {isExamPreparationActive ? (
            <button
              className={[
                "nav-btn",
                "nav-btn--exam-renew",
                isExamPreparationPurchaseActive ? "nav-btn--active" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              type="button"
              onClick={() => {
                navigate(examPreparationPurchasePath(examScope));
              }}
            >
              {examRenewText}
            </button>
          ) : null}

          {isExamPreparationActive && hasFullExamAccess ? (
            <button
              className={["nav-btn", isExamPreparationRecordsActive ? "nav-btn--active" : ""].filter(Boolean).join(" ")}
              type="button"
              onClick={() => navigate(`/modules/exam-preparation/telc/${examLevelPath || "b1"}/mock-exams`)}
            >
              {examRecordsText}
            </button>
          ) : null}

          <button
            className={[
              "nav-btn",
              isManualActive ? "nav-btn--active" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            type="button"
            onClick={() => {
              navigate("/manual");
            }}
          >
            {manualText}
          </button>

          <button
            className={[
              "nav-btn",
              isLearningRecordsActive ? "nav-btn--active" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            type="button"
            onClick={() => {
              navigate("/learning-records");
            }}
          >
            {learningRecordsText}
          </button>

          <button
            className={["nav-btn", isLexiconActive ? "nav-btn--active" : ""]
              .filter(Boolean)
              .join(" ")}
            type="button"
            onClick={() => {
              navigate("/lexicon");
            }}
          >
            {lexiconText}
          </button>

          <button
            className={["nav-btn", isFavoriteQuestionsActive ? "nav-btn--active" : ""]
              .filter(Boolean)
              .join(" ")}
            type="button"
            onClick={() => {
              navigate(examScope ? `/favorite-questions?exam_type=${examScope.examType}&level=${examScope.level}` : "/favorite-questions");
            }}
          >
            {favoriteQuestionsText}
          </button>

          <div className="nav-user">
            <button
              className={[
                "nav-username",
                "nav-profileLink",
                isProfileActive ? "is-active" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              type="button"
              onClick={() => {
                navigate("/profile");
              }}
            >
              <svg
                className="nav-userIcon"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="nav-usernameLabel">{displayName}</span>
            </button>
            <button className="nav-btn" type="button" onClick={handleLogout}>
              登出
            </button>
            <button
              className="nav-btn nav-btn--gradient"
              type="button"
              onClick={() => {
                navigate("/redeem-code");
              }}
            >
              {redeemText}
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
}
