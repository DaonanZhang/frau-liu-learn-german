import { examPreparationScope } from "../../utils/examPreparationScope.js";
import { fetchExamPreparationContent } from "./contentText.js";

const BASE = "/exam_preparation";

function normalizeList(data) {
  if (Array.isArray(data)) {
    return { results: data, count: data.length };
  }
  if (data && Array.isArray(data.results)) {
    return { results: data.results, count: data.count ?? data.results.length };
  }
  return { results: [], count: 0 };
}

function readingUnderstandingScopeQuery(scope) {
  const normalized = examPreparationScope(scope?.level, scope?.examType);
  if (!normalized) return null;
  return `exam_type=${normalized.examType}&level=${normalized.level}`;
}

export async function fetchReadingUnderstandingExercises(scope, { externalIdPrefix = "" } = {}) {
  const query = readingUnderstandingScopeQuery(scope);
  if (!query) return { results: [], count: 0 };
  const prefixQuery = externalIdPrefix
    ? `&external_id_prefix=${encodeURIComponent(externalIdPrefix)}`
    : "";
  const data = await fetchExamPreparationContent(
    `${BASE}/reading-understanding-exercises/?${query}${prefixQuery}`,
  );
  const normalized = normalizeList(data);
  if (!externalIdPrefix) return normalized;
  return {
    ...normalized,
    results: [...normalized.results].sort((left, right) => {
      const leftId = String(left?.exercise_base?.external_id || "");
      const rightId = String(right?.exercise_base?.external_id || "");
      return leftId.localeCompare(rightId, undefined, { numeric: true });
    }),
  };
}

export function fetchReadingUnderstandingExerciseDetail(exerciseId, scope) {
  const query = readingUnderstandingScopeQuery(scope);
  if (!query) return Promise.reject(new Error("Invalid exam preparation scope"));
  return fetchExamPreparationContent(`${BASE}/reading-understanding-exercises/${exerciseId}/?${query}`);
}

