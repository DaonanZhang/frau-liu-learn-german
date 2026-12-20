import { examPreparationScope } from "../../utils/examPreparationScope.js";
import { fetchExamPreparationContent } from "./contentText.js";

const BASE = "/exam_preparation";

function speakingScopeQuery(scope) {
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

function isGoetheB1Teil1Alias(teil, scope) {
  const normalized = examPreparationScope(scope?.level, scope?.examType);
  return Number(teil) === 1
    && normalized?.examType === "GOETHE"
    && normalized?.level === "B1";
}

function asGoetheB1Teil1(exercise) {
  if (!exercise?.exercise_base) return exercise;
  return {
    ...exercise,
    exercise_base: {
      ...exercise.exercise_base,
      exam_type: "GOETHE",
      exercise_type: "SPEAKING_TEIL1",
    },
  };
}

export async function fetchSpeakingTeilExercises(teil, scope) {
  const usesTeil1Alias = isGoetheB1Teil1Alias(teil, scope);
  const requestScope = usesTeil1Alias ? { examType: "TELC", level: "B1" } : scope;
  const requestTeil = usesTeil1Alias ? 3 : teil;
  const scopeQuery = speakingScopeQuery(requestScope);
  if (!scopeQuery) return { results: [], count: 0 };
  const query = `?${scopeQuery}${requestTeil ? `&exercise_base__exercise_type=SPEAKING_TEIL${encodeURIComponent(requestTeil)}` : ""}`;
  const data = await fetchExamPreparationContent(`${BASE}/speaking-teil-exercises/${query}`);
  const normalized = normalizeList(data);
  return usesTeil1Alias
    ? { ...normalized, results: normalized.results.map(asGoetheB1Teil1) }
    : normalized;
}

export async function fetchSpeakingTeilExerciseDetail(exerciseId, scope, teil = null) {
  const usesTeil1Alias = isGoetheB1Teil1Alias(teil, scope);
  const requestScope = usesTeil1Alias ? { examType: "TELC", level: "B1" } : scope;
  const query = speakingScopeQuery(requestScope);
  if (!query) return Promise.reject(new Error("Invalid exam preparation scope"));
  const exercise = await fetchExamPreparationContent(`${BASE}/speaking-teil-exercises/${exerciseId}/?${query}`);
  return usesTeil1Alias ? asGoetheB1Teil1(exercise) : exercise;
}
