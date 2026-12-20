import { Link, Navigate, useParams } from "react-router-dom";
import { READING_TYPES, examPreparationTypeDescription, examPreparationTypesForLevel } from "./examPreparationTypeContent.js";
import "./ExamPreparationReadingPage.css";
import { examPreparationLevelPath, examPreparationScope } from "../utils/examPreparationScope.js";
import { useExamPreparationStatistics } from "../hooks/useExamPreparationStatistics.js";
import ExamPreparationCountMeta from "../components/examPreparation/ExamPreparationCountMeta.jsx";

export default function ExamPreparationReadingPage() {
  const { examType, level } = useParams();
  const scope = examPreparationScope(level, examType);
  const statistics = useExamPreparationStatistics();
  if (!scope) return <Navigate to="/modules/exam-preparation" replace />;
  const isGoethe = scope.examType === "GOETHE";
  const typeCounts = isGoethe
    ? statistics?.byExamType?.GOETHE?.[scope.level]?.types
    : statistics?.[scope.level]?.types;
  const readingTypes = isGoethe
    ? [
      { key: "teil-1", title: "Teil 1", description: "Lies kurze Texte und entscheide, ob die Aussagen richtig oder falsch sind.", countKey: "GOETHE_READING_TEIL1" },
      { key: "teil-5", title: "Teil 5", description: "Lies einen Regel- oder Informationstext und wähle für jede Aufgabe die passende Antwort.", countKey: "GOETHE_READING_TEIL5" },
    ]
    : examPreparationTypesForLevel(READING_TYPES, scope.level);
  return (
    <div className="exam-reading-page">
      <div className="exam-reading-topbar">
        <Link to={examPreparationLevelPath(scope)} className="exam-reading-topbar__back">
          ← 返回备考季
        </Link>
      </div>

      <section className="exam-reading-hero">
        <div>
          <p className="exam-reading-hero__eyebrow">Lesen</p>
          <h1 className="exam-reading-hero__title">阅读模块</h1>
          <p className="exam-reading-hero__copy">
            {isGoethe ? "练习 Goethe B1 Lesen 已开放的 Teil 1 和 Teil 5。" : scope.level === "C1" ? "完成选词填空、分类广告匹配和长文理解。" : `训练 ${scope.examType} ${scope.level} 阅读的三个部分：短文本标题匹配、长文理解选择，以及生活情境与分类广告匹配。`}
          </p>
        </div>
      </section>

      <section className="exam-reading-type-grid" aria-label="阅读题型列表">
        {readingTypes.map((item, index) => {
          const countKey = item.countKey || (scope.level === "C1"
            ? { "title-matching": "CLOZE_MATCHING", "ad-matching": "READING_AD_MATCHING", understanding: "READING_UNDERSTANDING" }[item.key]
            : ["READING_TITLE_MATCHING", "READING_UNDERSTANDING", "READING_AD_MATCHING"][index]);
          const content = (
            <>
              <div className="exam-reading-type__top">
                <h2 className="exam-reading-type__title">{item.title}</h2>
              </div>
              <p className="exam-reading-type__description">{isGoethe ? item.description : examPreparationTypeDescription(item, scope.level)}</p>
              <ExamPreparationCountMeta items={[{ value: typeCounts?.[countKey], label: "道题目" }]} />
              <div className="exam-reading-type__bottom">
                {isGoethe || item.to ? (
                  <span className="exam-reading-type__cta">{item.cta || "进入这一题型"}</span>
                ) : (
                  <span className="exam-reading-type__soon">即将开放</span>
                )}
              </div>
            </>
          );

          if (isGoethe || item.to) {
            return (
              <Link key={item.key} to={isGoethe
                ? `${examPreparationLevelPath(scope)}/lesen/${item.key}`
                : item.to.replace("/modules/exam-preparation/", `/modules/exam-preparation/${scope.levelPath}/`)} className="exam-reading-type exam-reading-type--link">
                {content}
              </Link>
            );
          }

          return (
            <article key={item.key} className="exam-reading-type exam-reading-type--muted">
              {content}
            </article>
          );
        })}
      </section>
    </div>
  );
}
