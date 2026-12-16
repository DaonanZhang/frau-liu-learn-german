import { examPreparationScope } from "../../utils/examPreparationScope.js";
import { fetchExamPreparationContent } from "./contentText.js";

const BASE = "/exam_preparation";

function writingScopeQuery(scope) {
  const normalized = examPreparationScope(scope?.level, scope?.examType);
  if (!normalized) return null;
  return `exam_type=${normalized.examType}&level=${normalized.level}`;
}

function normalizeList(data) {
  if (Array.isArray(data)) {
    return { results: data, count: data.length };
  }
  if (data && Array.isArray(data.results)) {
    return { results: data.results, count: data.count ?? data.results.length };
  }
  return { results: [], count: 0 };
}

export async function fetchWritingExercises(scope) {
  const query = writingScopeQuery(scope);
  if (!query) return { results: [], count: 0 };
  const data = await fetchExamPreparationContent(`${BASE}/writing-exercises/?${query}`);
  return normalizeList(data);
}

export function fetchWritingExerciseDetail(exerciseId, scope) {
  const query = writingScopeQuery(scope);
  if (!query) return Promise.reject(new Error("Invalid exam preparation scope"));
  return fetchExamPreparationContent(`${BASE}/writing-exercises/${exerciseId}/?${query}`);
}
