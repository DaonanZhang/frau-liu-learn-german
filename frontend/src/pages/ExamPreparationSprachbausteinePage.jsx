import { Link, Navigate, useParams } from "react-router-dom";
import { SPRACHBAUSTEINE_TYPES, examPreparationTypesForLevel } from "./examPreparationTypeContent.js";
import "./ExamPreparationSprachbausteinePage.css";
import { examPreparationLevelPath, examPreparationScope } from "../utils/examPreparationScope.js";
import { useExamPreparationStatistics } from "../hooks/useExamPreparationStatistics.js";
import ExamPreparationCountMeta from "../components/examPreparation/ExamPreparationCountMeta.jsx";

export default function ExamPreparationSprachbausteinePage() {
  const { examType, level } = useParams();
  const scope = examPreparationScope(level, examType);
  const statistics = useExamPreparationStatistics();
  if (!scope) return <Navigate to="/modules/exam-preparation" replace />;
  const isGoethe = scope.examType === "GOETHE";
  const typeCounts = isGoethe
    ? statistics?.byExamType?.GOETHE?.[scope.level]?.types
    : statistics?.[scope.level]?.types;
  if (scope.level === "C1") {
    return <Navigate to={`/modules/exam-preparation/${scope.levelPath}/sprachbausteine/cloze-choice`} replace />;
  }
  return (
    <div className="exam-sprach-page">
      <div className="exam-sprach-topbar">
        <Link to={examPreparationLevelPath(scope)} className="exam-sprach-topbar__back">
          ← 返回备考季
        </Link>
      </div>

      <section className="exam-sprach-hero">
        <div>
          <p className="exam-sprach-hero__eyebrow">Sprachbausteine</p>
          <h1 className="exam-sprach-hero__title">语法模块</h1>
          <p className="exam-sprach-hero__copy">
            {scope.level === "C1"
              ? `训练 ${scope.examType} ${scope.level} Sprachbausteine，通过语法选择巩固词汇搭配与上下文理解。`
              : `训练 ${scope.examType} ${scope.level} Sprachbausteine 的两个部分，通过语法选择和备选词填空巩固语法结构、词汇搭配与上下文理解。`}
          </p>
        </div>
      </section>

      <section className="exam-sprach-type-grid" aria-label="语法题型列表">
        {examPreparationTypesForLevel(SPRACHBAUSTEINE_TYPES, scope.level).map((item, index) => (
          <Link key={item.key} to={isGoethe
            ? `${examPreparationLevelPath(scope)}/sprachbausteine/${item.key}`
            : item.to.replace("/modules/exam-preparation/", `/modules/exam-preparation/${scope.levelPath}/`)} className="exam-sprach-type exam-sprach-type--link">
            <div className="exam-sprach-type__top">
              <h2 className="exam-sprach-type__title">{item.title}</h2>
            </div>
            <p className="exam-sprach-type__description">{item.description}</p>
            <ExamPreparationCountMeta items={[{ value: typeCounts?.[["CLOZE_CHOICE", "CLOZE_MATCHING"][index]], label: "道题目" }]} />
            <div className="exam-sprach-type__bottom">
              <span className="exam-sprach-type__cta">{item.cta}</span>
            </div>
          </Link>
        ))}
      </section>
    </div>
  );
}
