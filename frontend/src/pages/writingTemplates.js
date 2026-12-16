const EMAIL_TEMPLATE = {
  requestLayout: "email",
  requestHeading: "E-Mail",
  requestRecipient: "An: Prüfende",
  taskLayout: "default",
  taskHeading: "写作要求",
  showQuotes: false,
  showVocabulary: false,
  longInput: false,
  guide: "default",
  examplesPlacement: "after-check",
  wordLimitMode: "maximum",
};

const WRITING_TEMPLATES = {
  "TELC:B1": { ...EMAIL_TEMPLATE, key: "email" },
  "TELC:B2": {
    key: "announcement",
    requestLayout: "announcement",
    requestHeading: "Aushang",
    taskLayout: "default",
    taskHeading: "写作要求",
    showQuotes: false,
    showVocabulary: false,
    longInput: true,
    guide: "telc-b2",
    examplesPlacement: "after-check",
    wordLimitMode: "minimum",
  },
  "TELC:C1": {
    key: "quotes",
    requestLayout: "none",
    taskLayout: "c1",
    taskHeading: "写作要求",
    showQuotes: true,
    showVocabulary: true,
    longInput: false,
    guide: "default",
    examplesPlacement: "after-check",
    wordLimitMode: "minimum",
  },
  "GOETHE:B1:1": {
    ...EMAIL_TEMPLATE,
    key: "goethe-informal-email",
    translationMode: "toggle",
    requestHeading: "Private E-Mail",
    requestRecipient: "An: Freund/Freundin",
    wordLimitMode: "literal",
  },
  "GOETHE:B1:2": {
    ...EMAIL_TEMPLATE,
    key: "goethe-guestbook",
    translationMode: "toggle",
    requestLayout: "context",
    requestHeading: "Aufgabe",
    requestRecipient: "",
    taskLayout: "guestbook",
    taskHeading: "Online-Gästebuch",
    wordLimitMode: "literal",
  },
  "GOETHE:B1:3": {
    ...EMAIL_TEMPLATE,
    key: "goethe-formal-email",
    translationMode: "toggle",
    requestHeading: "Formelle E-Mail",
    requestRecipient: "An: Empfänger/in",
    wordLimitMode: "literal",
  },
};

export function resolveWritingTemplate(exercise) {
  const base = exercise?.exercise_base || {};
  const examType = String(base.exam_type || "").trim().toUpperCase();
  const level = String(base.level || "").trim().toUpperCase();
  const writingPart = Number(exercise?.content?.writing_part);
  const key = examType === "GOETHE"
    ? `${examType}:${level}:${writingPart}`
    : `${examType}:${level}`;
  const template = WRITING_TEMPLATES[key];
  if (!template) {
    throw new Error(`Unsupported writing template: ${key}`);
  }
  return template;
}
