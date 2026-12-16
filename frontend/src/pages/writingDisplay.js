export function isTelcB2Writing(exercise) {
  const base = exercise?.exercise_base || {};
  return String(base.exam_type || "").trim().toUpperCase() === "TELC"
    && String(base.level || "").trim().toUpperCase() === "B2";
}

export function isTelcC1Writing(exercise) {
  const base = exercise?.exercise_base || {};
  return String(base.exam_type || "").trim().toUpperCase() === "TELC"
    && String(base.level || "").trim().toUpperCase() === "C1";
}

export function writingCardContent(exercise) {
  return {
    title: String(exercise?.exercise_base?.title || "").trim(),
    preview: "",
  };
}

export function writingWordLimitLabel(exercise) {
  if (isTelcC1Writing(exercise)) return `最少 ${exercise?.words_limit || 350} 词`;
  if (isTelcB2Writing(exercise)) return `最少 ${exercise?.words_limit || 150} 词`;
  const value = String(exercise?.words_limit || "").trim();
  if (!value) return "字数不限";
  return /[A-Za-zÄÖÜäöüß]/.test(value) ? value : `${value} 词`;
}
