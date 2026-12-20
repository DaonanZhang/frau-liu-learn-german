import { Link, Navigate, useParams } from "react-router-dom";
import { examPreparationTypeDescription, SPEAKING_TYPES, examPreparationTypesForLevel } from "./examPreparationTypeContent.js";
import "./ExamPreparationSpeakingPage.css";
import { examPreparationLevelPath, examPreparationScope } from "../utils/examPreparationScope.js";
import { useExamPreparationStatistics } from "../hooks/useExamPreparationStatistics.js";
import ExamPreparationCountMeta from "../components/examPreparation/ExamPreparationCountMeta.jsx";

export default function ExamPreparationSpeakingPage() {
  const { examType, level } = useParams();
  const scope = examPreparationScope(level, examType);
  const statistics = useExamPreparationStatistics();
  if (!scope) return <Navigate to="/modules/exam-preparation" replace />;
  const isGoethe = scope.examType === "GOETHE";
  const typeCounts = isGoethe
    ? statistics?.byExamType?.GOETHE?.[scope.level]?.types
    : statistics?.[scope.level]?.types;
  const speakingTypes = isGoethe
    ? SPEAKING_TYPES.slice(0, 2)
    : examPreparationTypesForLevel(SPEAKING_TYPES, scope.level);
  return (
    <div className="exam-speaking-page">
      <div className="exam-speaking-topbar">
        <Link to={examPreparationLevelPath(scope)} className="exam-speaking-topbar__back">
          ← 返回备考季
        </Link>
      </div>

      <section className="exam-speaking-hero">
        <div>
          <p className="exam-speaking-hero__eyebrow">Sprechen</p>
          <h1 className="exam-speaking-hero__title">口语模块</h1>
          <p className="exam-speaking-hero__copy">
            {isGoethe ? "练习共同策划和五张 Folien 主题展示，并结合示例音频进行口语训练。" : scope.level === "C1" ? "练习主题展示、概述与讨论，参考范文并跟读音频。" : "Vorbereitungszeit: 20 Min. 在单独的准备室，可查阅空白纸张做笔记，但不能使用手机或词典。"}
          </p>
          <p className="exam-speaking-hero__copy">
            {isGoethe
              ? "目前开放 Teil 1 和 Teil 2。"
              : scope.level === "C1"
              ? "第一部分包括主题展示和回应，第二部分围绕引语展开讨论。"
              : scope.level === "B2"
              ? "随后完成做Pre、主题讨论和共同策划三个部分。"
              : "随后完成互相认识、主题讨论和共同策划三个部分。"}
          </p>
        </div>
      </section>

      <section className="exam-speaking-type-grid" aria-label="口语题型列表">
        {speakingTypes.map((item) => (
          <Link key={item.key} to={isGoethe
            ? `${examPreparationLevelPath(scope)}/sprechen/${item.key.replace("teil", "teil-")}`
            : item.to.replace("/modules/exam-preparation/", `/modules/exam-preparation/${scope.levelPath}/`)} className="exam-speaking-type exam-speaking-type--link">
            <div className="exam-speaking-type__top">
              <h2 className="exam-speaking-type__title">{item.title}</h2>
            </div>
            <p className="exam-speaking-type__description">
              {isGoethe && item.key === "teil1"
                ? "与搭档共同策划一项活动，提出建议、回应并达成一致。"
                : isGoethe && item.key === "teil2"
                  ? "根据五张 Folien 完成主题展示，并练习展示后的问答。"
                  : examPreparationTypeDescription(item, scope.level)}
            </p>
            <ExamPreparationCountMeta items={[{ value: typeCounts?.[`SPEAKING_${item.key.toUpperCase()}`], label: "道题目" }]} />
            <div className="exam-speaking-type__bottom">
              <span className="exam-speaking-type__cta">{item.cta}</span>
            </div>
          </Link>
        ))}
      </section>
    </div>
  );
}
