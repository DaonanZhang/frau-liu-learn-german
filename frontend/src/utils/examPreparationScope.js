const EXAM_TYPE = "TELC";
const GOETHE_EXAM_TYPE = "GOETHE";
const TELC_C1_HS_MODULE_NAME = "TELC C1 HS";

export function examPreparationScope(levelParam, examTypeParam = EXAM_TYPE) {
  const level = String(levelParam || "").toUpperCase();
  const examType = String(examTypeParam || EXAM_TYPE).toUpperCase();
  if (examType === GOETHE_EXAM_TYPE) {
    return level === "B1" ? { examType, level, levelPath: "b1" } : null;
  }
  if (examType !== EXAM_TYPE || !["B1", "B2", "C1"].includes(level)) return null;
  return { examType, level, levelPath: level.toLowerCase() };
}

export function examPreparationModuleName(scopeOrLevel) {
  const scope = typeof scopeOrLevel === "object"
    ? examPreparationScope(scopeOrLevel?.level, scopeOrLevel?.examType)
    : examPreparationScope(scopeOrLevel);
  if (!scope) return "";
  if (scope.examType === GOETHE_EXAM_TYPE) return "Goethe B1";
  return scope.level === "C1" ? TELC_C1_HS_MODULE_NAME : `${scope.examType} ${scope.level}`;
}

export function examPreparationLevelPath(scope) {
  const normalized = examPreparationScope(scope?.level, scope?.examType);
  if (!normalized) return "/modules/exam-preparation";
  const examTypePath = normalized.examType === GOETHE_EXAM_TYPE ? "goethe/" : "";
  return `/modules/exam-preparation/${examTypePath}${normalized.levelPath}`;
}

export function shouldShowRealExamBadge(exerciseBase) {
  return Boolean(exerciseBase?.is_real_exam)
    && String(exerciseBase?.exam_type || "").trim().toUpperCase() !== GOETHE_EXAM_TYPE;
}

export function examPreparationScopeQuery(scope) {
  const normalized = examPreparationScope(scope?.level, scope?.examType);
  if (!normalized || scope?.examType !== EXAM_TYPE) return null;
  return `exam_type=${normalized.examType}&level=${normalized.level}`;
}

export function examPreparationScopeFromSearchParams(searchParams) {
  const examType = String(searchParams?.get?.("exam_type") || "").toUpperCase();
  const scope = examPreparationScope(searchParams?.get?.("level"));
  return examType === EXAM_TYPE ? scope : null;
}

export function examPreparationFavoriteQuery(scope) {
  return examPreparationScopeQuery(scope);
}

export function examPreparationPurchasePath(scope) {
  const normalized = examPreparationScope(scope?.level);
  if (!normalized || (scope?.examType && String(scope.examType).toUpperCase() !== EXAM_TYPE)) {
    return "/modules/exam-preparation/purchase";
  }
  const returnTo = `/modules/exam-preparation/${normalized.levelPath}`;
  return `/modules/exam-preparation/purchase?return_to=${encodeURIComponent(returnTo)}`;
}

export function examPreparationReturnPath(value, fallback = "/modules/exam-preparation") {
  return ["/modules/exam-preparation/b1", "/modules/exam-preparation/b2", "/modules/exam-preparation/c1"].includes(value)
    ? value
    : fallback;
}
