import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { fetchListeningExerciseDetail } from "../api/exam_preparation/listeningExercises.js";
import {
  fetchListeningQuestionStates,
  saveListeningQuestionState,
} from "../api/exam_preparation/userExerciseStates.js";
import { reportAudioLoadError } from "../api/audioLoadErrors.js";
import ListeningExercisePage from "./ListeningExercisePage.jsx";

vi.mock("../components/examPreparation/DictionaryLookupOverlay.jsx", () => ({
  default: ({ collectionKey }) => <div data-testid="dictionary-overlay" data-collection-key={collectionKey} />,
}));

const listeningExerciseStyles = readFileSync(resolve("src/pages/ListeningExercisePage.css"), "utf8");

vi.mock("../api/exam_preparation/listeningExercises.js", () => ({
  fetchListeningExerciseDetail: vi.fn(),
}));

vi.mock("../api/exam_preparation/userExerciseStates.js", () => ({
  fetchListeningQuestionStates: vi.fn(),
  saveListeningQuestionState: vi.fn(),
}));

vi.mock("../api/audioLoadErrors.js", () => ({
  reportAudioLoadError: vi.fn().mockResolvedValue(undefined),
}));

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

function successfulAudioResponse(url) {
  const blob = new Blob(["audio"]);
  Object.defineProperty(blob, "sourceUrl", { value: url });
  return { ok: true, status: 200, blob: async () => blob };
}

beforeAll(() => {
  URL.createObjectURL = (blob) => `blob:${blob.sourceUrl}`;
  URL.revokeObjectURL = vi.fn();
});

afterAll(() => {
  if (originalCreateObjectURL) URL.createObjectURL = originalCreateObjectURL;
  else delete URL.createObjectURL;
  if (originalRevokeObjectURL) URL.revokeObjectURL = originalRevokeObjectURL;
  else delete URL.revokeObjectURL;
});

function renderExercise(listeningType, level = "b1") {
  return render(
    <MemoryRouter initialEntries={[`/exercise/${level}/17`]}>
      <Routes>
        <Route
          path="/exercise/:level/:exerciseId"
          element={<ListeningExercisePage listeningType={listeningType} />}
        />
      </Routes>
    </MemoryRouter>
  );
}

function createListeningExercise(overrides = {}) {
  return {
    id: 17,
    audio_file_url: "/teil2.m4a",
    exercise_base: {
      title: "Hören Teil 2",
      external_id: "17",
      exercise_type: "LISTENING_TEIL2",
    },
    questions: [
      {
        id: 41,
        question_number: 1,
        question_text: "Welche Aussage stimmt?",
        explanation: "Die erste Aussage passt zum Gespräch.",
        explanation_scope: "question",
        answer_options: [
          { id: 411, option_key: "A", option_text: "Die erste Aussage.", is_correct: true },
          { id: 412, option_key: "B", option_text: "Die zweite Aussage.", is_correct: false },
        ],
      },
    ],
    script: "Das ist der Hörtext.",
    ...overrides,
  };
}

describe("listening exercise audio loading", () => {
  beforeEach(() => {
    fetchListeningExerciseDetail.mockResolvedValue(createListeningExercise({ questions: [] }));
    fetchListeningQuestionStates.mockResolvedValue({ results: [] });
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    reportAudioLoadError.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps the original stream playable while the backup Blob downloads", async () => {
    const { container } = renderExercise("short_text_true_false_once");

    await waitFor(() => expect(container.querySelector("audio")).toHaveAttribute("src", "/teil2.m4a"));
    expect(screen.getByRole("button", { name: "Audio abspielen" })).toBeEnabled();
    expect(screen.queryByText("音频加载中…")).not.toBeInTheDocument();
  });

  it("renders each TELC C1 speaker as a question with statement choices a-j", async () => {
    fetchListeningExerciseDetail.mockResolvedValueOnce(createListeningExercise({
      exercise_base: { level: "C1", exam_type: "TELC", exercise_type: "LISTENING_TEIL1" },
      content: { format: "speaker_matching", statements: [
        { statement_number: 1, statement: "Aussage eins", speaker: "Sprecher/in 1" },
        { statement_number: 2, statement: "Aussage zwei", speaker: "Sprecher/in 2" },
        ...Array.from({ length: 8 }, (_, index) => ({
          statement_number: index + 3,
          statement: `Distraktor ${index + 3}`,
          speaker: "",
        })),
      ] },
      questions: [
        { id: 101, question_number: 1, question_key: "statement_1", question_text: "Aussage eins", explanation: "Diese Aussage passt zu Sprecher/in 1.", answer_options: [
          { id: 1001, option_key: "A", option_text: "Sprecher/in 1", is_correct: true },
          { id: 1002, option_key: "B", option_text: "Sprecher/in 2", is_correct: false },
        ] },
        { id: 102, question_number: 2, question_key: "statement_2", question_text: "Aussage zwei", explanation: "Diese Aussage passt zu Sprecher/in 2.", answer_options: [
          { id: 2001, option_key: "A", option_text: "Sprecher/in 1", is_correct: false },
          { id: 2002, option_key: "B", option_text: "Sprecher/in 2", is_correct: true },
        ] },
      ],
    }));
    renderExercise("short_text_true_false_with_prep", "c1");

    expect(await screen.findByText(/wählen Sie für jede Sprecherin bzw\. jeden Sprecher die passende Aussage a–j aus/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sprecher/-in 1" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sprecher/-in 2" })).toBeInTheDocument();
    const speaker1 = await screen.findByRole("combobox", { name: "Sprecher/-in 1" });
    const speaker2 = screen.getByRole("combobox", { name: "Sprecher/-in 2" });
    expect(within(speaker1).getAllByRole("option").map((option) => option.value).filter(Boolean)).toEqual([
      "a", "b", "c", "d", "e", "f", "g", "h", "i", "j",
    ]);
    expect(within(speaker1).getByRole("option", { name: "a. Aussage eins" })).toBeInTheDocument();
    expect(within(speaker1).getByRole("option", { name: "f. Distraktor 6" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "观点选项" })).not.toBeInTheDocument();
    expect(screen.queryByText("选择对应观点")).not.toBeInTheDocument();
    expect(listeningExerciseStyles).toMatch(/\.listening-exercise-c1-speaker-select::after\s*\{[^}]*right:\s*1\.35rem/);
    expect(listeningExerciseStyles).toMatch(/\.listening-exercise-c1-speaker-select select\s*\{[^}]*min-height:\s*3\.5rem/);
    fireEvent.change(speaker1, { target: { value: "a" } });
    fireEvent.change(speaker2, { target: { value: "b" } });
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(screen.getAllByText("Richtig")).toHaveLength(2);
    expect(screen.getAllByText(/Diese Aussage passt zu Sprecher\/in/)).toHaveLength(2);
    await waitFor(() => {
      expect(saveListeningQuestionState).toHaveBeenCalledWith(expect.objectContaining({
        question: 101,
        answer_payload: { selected_option_key: "a" },
        is_correct: true,
      }));
      expect(saveListeningQuestionState).toHaveBeenCalledWith(expect.objectContaining({
        question: 102,
        answer_payload: { selected_option_key: "b" },
        is_correct: true,
      }));
    });
  });

  it("saves Teil 1 answers by question ID and restores them with checked state", async () => {
    const detail = createListeningExercise({
      exercise_base: { level: "C1", exam_type: "TELC", exercise_type: "LISTENING_TEIL1" },
      content: { format: "speaker_matching", statements: [
        { statement_number: 1, statement: "Aussage eins", speaker: "Sprecher/in 1" },
      ] },
      questions: [{ id: 101, question_number: 1, question_key: "statement_1", question_text: "Aussage eins", answer_options: [
        { id: 1001, option_key: "A", option_text: "Sprecher/in 1", is_correct: true },
        { id: 1002, option_key: "B", option_text: "Sprecher/in 2", is_correct: false },
      ] }],
    });
    fetchListeningExerciseDetail.mockResolvedValue(detail);
    fetchListeningQuestionStates.mockResolvedValueOnce({ results: [] });
    renderExercise("short_text_true_false_with_prep", "c1");
    await screen.findByRole("option", { name: "a. Aussage eins" });
    fireEvent.change(screen.getByRole("combobox", { name: "Sprecher/-in 1" }), { target: { value: "a" } });
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));

    await waitFor(() => expect(saveListeningQuestionState).toHaveBeenCalledWith({
      question: 101,
      is_favorited: false,
      answer_payload: { selected_option_key: "a" },
      is_correct: true,
    }));

    cleanup();
    fetchListeningQuestionStates.mockResolvedValueOnce({ results: [{
      question: 101,
      answer_payload: { selected_option_key: "a" },
      is_correct: true,
    }] });
    renderExercise("short_text_true_false_with_prep", "c1");
    expect(await screen.findByRole("combobox", { name: "Sprecher/-in 1" })).toHaveValue("a");
    expect(screen.getByRole("button", { name: "Wiederholen" })).toBeInTheDocument();
  });

  it("saves Teil 3 notes by question ID and restores them with checked state", async () => {
    const detail = createListeningExercise({
      exercise_base: { level: "C1", exam_type: "TELC", exercise_type: "LISTENING_TEIL3" },
      content: { format: "presentation_notes", slides: [{ number: "1", text: "Notizen<br>{{blank_01}} und {{blank_02}}", answers: [
        { blank_id: "blank_01", answer: "Beispiel" },
        { blank_id: "blank_02", answer: "Zweiter Begriff" },
      ] }] },
      questions: [
        { id: 301, question_number: 1, question_key: "blank_01", question_type: "text_input", question_text: "Lücke 1", correct_answer: "Beispiel", answer_options: [] },
        { id: 302, question_number: 2, question_key: "blank_02", question_type: "text_input", question_text: "Lücke 2", correct_answer: "Zweiter Begriff", answer_options: [] },
      ],
    });
    fetchListeningExerciseDetail.mockResolvedValue(detail);
    fetchListeningQuestionStates.mockResolvedValueOnce({ results: [] });
    renderExercise("dialog_true_false_twice", "c1");
    const note = await screen.findByLabelText("Aufgabe 1");
    await act(async () => fireEvent.change(note, { target: { value: "Beispiel" } }));
    await act(async () => fireEvent.change(screen.getByLabelText("Aufgabe 2"), { target: { value: "Zweiter Begriff" } }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));

    await waitFor(() => {
      expect(saveListeningQuestionState).toHaveBeenCalledWith({
        question: 301,
        is_favorited: false,
        answer_payload: { answer_text: "Beispiel" },
        is_correct: true,
      });
      expect(saveListeningQuestionState).toHaveBeenCalledWith({
        question: 302,
        is_favorited: false,
        answer_payload: { answer_text: "Zweiter Begriff" },
        is_correct: true,
      });
    });

    cleanup();
    fetchListeningQuestionStates.mockResolvedValueOnce({ results: [
      { question: 301, answer_payload: { answer_text: "Beispiel" }, is_correct: true },
      { question: 302, answer_payload: { answer_text: "Zweiter Begriff" }, is_correct: true },
    ] });
    renderExercise("dialog_true_false_twice", "c1");
    expect(await screen.findByDisplayValue("Beispiel")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Zweiter Begriff")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wiederholen" })).toBeInTheDocument();
  });

  it("saves Teil 2 through question state only", async () => {
    fetchListeningExerciseDetail.mockResolvedValueOnce(createListeningExercise());
    renderExercise("short_text_true_false_once", "b1");
    fireEvent.click(await screen.findByRole("radio", { name: /Die erste Aussage/ }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));

    await waitFor(() => expect(saveListeningQuestionState).toHaveBeenCalled());
  });

  it("shows TELC C1 Teil 2 option explanations after checking", async () => {
    fetchListeningExerciseDetail.mockResolvedValueOnce(createListeningExercise({
      exercise_base: { level: "C1", exam_type: "TELC", exercise_type: "LISTENING_TEIL2" },
      questions: [{
        id: 41,
        question_number: 1,
        question_text: "Welche Aussage stimmt?",
        explanation_scope: "option",
        answer_options: [
          { id: 411, option_key: "A", option_text: "Die erste Aussage.", is_correct: true, explanation: "A passt zum Gespräch." },
          { id: 412, option_key: "B", option_text: "Die zweite Aussage.", is_correct: false, explanation: "B widerspricht dem Gespräch." },
        ],
      }],
    }));
    renderExercise("short_text_true_false_once", "c1");

    fireEvent.click(await screen.findByRole("radio", { name: /Die erste Aussage/ }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));

    expect(screen.getByText("A passt zum Gespräch.")).toBeInTheDocument();
    expect(screen.getByText("B widerspricht dem Gespräch.")).toBeInTheDocument();
  });

  it("renders TELC C1 presentation notes from slides and their answer fields", async () => {
    fetchListeningExerciseDetail.mockResolvedValueOnce(createListeningExercise({
      exercise_base: { level: "C1", exam_type: "TELC", exercise_type: "LISTENING_TEIL3" },
      content: { format: "presentation_notes", slides: [{ number: "1", text: "<bold><central>Wichtige Folie<\\central><\\bold><br>{{blank_01}}", answers: [
        { blank_id: "blank_01", answer: "Beispiel" },
        { blank_id: "blank_02", answer: "Ergänzung" },
      ] }] },
      questions: [
        { id: 301, question_number: 1, question_key: "blank_01", question_type: "text_input", correct_answer: "Beispiel", answer_options: [] },
        { id: 302, question_number: 2, question_key: "blank_02", question_type: "text_input", correct_answer: "Ergänzung", answer_options: [] },
      ],
    }));
    renderExercise("dialog_true_false_twice", "c1");

    const title = await screen.findByText("Wichtige Folie");
    expect(title.tagName).toBe("STRONG");
    expect(title.closest(".presentation-notes-content__center")).toBeInTheDocument();
    const presentation = title.closest(".listening-exercise-questions");
    expect(presentation).toHaveClass("listening-exercise-questions--presentation");
    expect(within(presentation).getByRole("heading", { name: "Präsentation" })).toBeInTheDocument();
    expect(title.closest(".listening-exercise-question-list")).toHaveClass("listening-exercise-question-list--slides");
    expect(listeningExerciseStyles).toMatch(/\.listening-exercise-c1-slide\s*\{[^}]*aspect-ratio:\s*4\s*\/\s*3/);
    expect(listeningExerciseStyles).toMatch(/\.listening-exercise-c1-slide\s*\{[^}]*border-radius:\s*0/);
    expect(listeningExerciseStyles).toMatch(/\.listening-exercise-c1-slide \.presentation-notes-content__blank\s*\{[^}]*background:\s*#dedede/);
    expect(screen.queryByText("多个答案请用分号分隔")).not.toBeInTheDocument();
    expect(screen.queryByText("Lücke 1")).not.toBeInTheDocument();
    expect(screen.queryByText(/blank_01/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Aufgabe 1"), { target: { value: "Beispiel" } });
      fireEvent.change(screen.getByLabelText("Aufgabe 2"), { target: { value: "Ergänzung" } });
    });
    expect(screen.getByLabelText("Aufgabe 1")).toHaveValue("Beispiel");
    expect(screen.getByLabelText("Aufgabe 2")).toHaveValue("Ergänzung");
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(screen.getByText("Beispiel")).toBeInTheDocument();
  });

  it("accepts C1 alternative and optional notes and prompts only for multi-part answers", async () => {
    fetchListeningExerciseDetail.mockResolvedValueOnce(createListeningExercise({
      exercise_base: { level: "C1", exam_type: "TELC", exercise_type: "LISTENING_TEIL3" },
      content: { format: "presentation_notes", slides: [{ number: "1", text: "Notizen<br>{{blank_01}}<br>{{blank_02}}", answers: [
        { blank_id: "blank_01", answer: "Bücher werden weiter(hin) <or> (immer) noch" },
        { blank_id: "blank_02", answer: "doppelsinnig;lustig" },
      ] }] },
      questions: [
        { id: 301, question_number: 1, question_key: "blank_01", question_type: "text_input", correct_answer: "Bücher werden weiter(hin) <or> (immer) noch", answer_options: [] },
        { id: 302, question_number: 2, question_key: "blank_02", question_type: "text_input", correct_answer: "doppelsinnig;lustig", answer_options: [] },
      ],
    }));
    renderExercise("dialog_true_false_twice", "c1");

    const alternative = await screen.findByLabelText("Aufgabe 1");
    const [firstNote, secondNote] = screen.getAllByRole("textbox").filter((input) => input.closest(".presentation-notes-content__blank"));
    expect(screen.getByText("多个答案请用分号分隔")).toBeInTheDocument();
    await act(async () => fireEvent.change(firstNote, { target: { value: "immer noch" } }));
    await act(async () => fireEvent.change(secondNote, { target: { value: "lustig; doppelsinnig" } }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));

    expect(alternative.closest("label").querySelector("strong")).toHaveClass("is-correct");
    expect(secondNote.closest("label").querySelector("strong")).toHaveClass("is-correct");
    expect(screen.getByText("Bücher werden weiter(hin) <or> (immer) noch")).toBeInTheDocument();
  });

  it("retries an initial stream load error without autoplaying a practice recording", async () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const { container } = renderExercise("short_text_true_false_once");
    const audio = await waitFor(() => {
      const element = container.querySelector("audio");
      expect(element).toHaveAttribute("src", "/teil2.m4a");
      return element;
    });

    fireEvent.error(audio);
    await act(async () => { await Promise.resolve(); });

    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(1);
    expect(playSpy).not.toHaveBeenCalled();
  });

  it("retries the Blob download after 1, 2, and 4 seconds and reports failure only if the stream also fails", async () => {
    vi.useFakeTimers();
    const request = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", request);
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new Error("stream failed"));

    renderExercise("short_text_true_false_once");
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("听力音频加载失败，请刷新页面后重试。")).not.toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(request).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("听力音频加载失败，请刷新页面后重试。")).not.toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(request).toHaveBeenCalledTimes(3);
    expect(screen.queryByText("听力音频加载失败，请刷新页面后重试。")).not.toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
    expect(request).toHaveBeenCalledTimes(4);
    expect(screen.queryByText("听力音频加载失败，请刷新页面后重试。")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Audio abspielen" }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(playSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByText("听力音频加载失败，请刷新页面后重试。")).toBeInTheDocument();
    expect(reportAudioLoadError).toHaveBeenCalledTimes(1);
    expect(reportAudioLoadError).toHaveBeenCalledWith(expect.objectContaining({
      audio_url: "/teil2.m4a",
      entry_point: "listening_exercise",
      backup_status: null,
      backup_error: "offline",
      media_error_message: "stream failed",
    }));

    fireEvent.click(screen.getByRole("button", { name: "Audio abspielen" }));
    await act(async () => { await Promise.resolve(); });
    expect(reportAudioLoadError).toHaveBeenCalledTimes(1);
  });

  it("keeps the failure UI when diagnostic reporting fails", async () => {
    vi.useFakeTimers();
    reportAudioLoadError.mockRejectedValueOnce(new Error("report unavailable"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new Error("decode failed"));

    renderExercise("short_text_true_false_once");
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
    fireEvent.click(screen.getByRole("button", { name: "Audio abspielen" }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByText("听力音频加载失败，请刷新页面后重试。")).toBeInTheDocument();
    expect(reportAudioLoadError).toHaveBeenCalledWith(expect.objectContaining({
      backup_status: 503,
      backup_error: "Audio request failed: 503",
    }));
  });

  it("reloads a failed stream once before waiting for the backup Blob", async () => {
    const loadSpy = vi.spyOn(HTMLMediaElement.prototype, "load");
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play")
      .mockRejectedValueOnce(new Error("stream failed"))
      .mockRejectedValueOnce(new Error("stream failed again"));
    renderExercise("short_text_true_false_once");
    await act(async () => { await Promise.resolve(); });

    fireEvent.click(await screen.findByRole("button", { name: "Audio abspielen" }));

    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(2));
    expect(loadSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText("正在切换备用音频…")).toBeInTheDocument();
  });

  it("continues from the same position when the backup Blob becomes ready", async () => {
    let finishDownload;
    vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve) => { finishDownload = resolve; })));
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play")
      .mockRejectedValueOnce(new Error("stream failed"))
      .mockRejectedValueOnce(new Error("stream failed again"))
      .mockResolvedValue(undefined);
    const { container } = renderExercise("short_text_true_false_once");
    const audio = await waitFor(() => {
      const element = container.querySelector("audio");
      expect(element).toHaveAttribute("src", "/teil2.m4a");
      return element;
    });
    audio.currentTime = 23;
    await act(async () => { await Promise.resolve(); });

    fireEvent.click(screen.getByRole("button", { name: "Audio abspielen" }));
    await waitFor(() => expect(screen.getByText("正在切换备用音频…")).toBeInTheDocument());
    await act(async () => { finishDownload(successfulAudioResponse("/teil2.m4a")); await Promise.resolve(); });
    const backupAudio = await waitFor(() => {
      const element = container.querySelector("audio");
      expect(element).toHaveAttribute("src", "blob:/teil2.m4a");
      return element;
    });
    fireEvent.canPlay(backupAudio);
    await act(async () => { await Promise.resolve(); });

    expect(backupAudio.currentTime).toBe(23);
    expect(playSpy).toHaveBeenCalledTimes(3);
  });
});

describe("listening exercise playback count", () => {
  let playSpy;

  beforeEach(() => {
    fetchListeningExerciseDetail.mockResolvedValue(createListeningExercise({ questions: [] }));
    fetchListeningQuestionStates.mockResolvedValue({ results: [] });
    playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async (url) => successfulAudioResponse(url)));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete window.Highlight;
    delete window.CSS;
  });

  it("automatically starts a second Teil 2 play without enabling an endless repeat", async () => {
    const { container } = renderExercise("short_text_true_false_once");
    const audio = await waitFor(() => {
      const element = container.querySelector("audio");
      expect(element).toHaveAttribute("src", "/teil2.m4a");
      return element;
    });

    expect(screen.queryByText("Repeat aktivieren")).not.toBeInTheDocument();
    fireEvent.ended(audio);
    expect(playSpy).toHaveBeenCalledTimes(1);

    fireEvent.ended(audio);
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("does not automatically replay TELC B2 Teil 2", async () => {
    const { container } = renderExercise("short_text_true_false_once", "b2");
    const audio = await waitFor(() => {
      const element = container.querySelector("audio");
      expect(element).toHaveAttribute("src", "/teil2.m4a");
      return element;
    });

    fireEvent.ended(audio);
    expect(playSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["Teil 1", "short_text_true_false_with_prep"],
    ["Teil 3", "dialog_true_false_twice"],
  ])("does not automatically replay %s", async (_label, listeningType) => {
    const { container } = renderExercise(listeningType);
    const audio = await waitFor(() => {
      const element = container.querySelector("audio");
      expect(element).toHaveAttribute("src", "/teil2.m4a");
      return element;
    });

    fireEvent.ended(audio);
    expect(playSpy).not.toHaveBeenCalled();
    expect(screen.getByText("Repeat aktivieren")).toBeInTheDocument();
  });

  it("uses the active B2 route level when exercise metadata omits its level", async () => {
    renderExercise("short_text_true_false_once", "b2");
    expect(await screen.findByText(/B2 · 17/)).toBeInTheDocument();
  });

  it("shows the TELC B2 Teil 1 Anleitung as one continuous paragraph", async () => {
    renderExercise("short_text_true_false_with_prep", "b2");

    expect(await screen.findByText(
      "Sie hören nun eine Nachrichtensendung. Dazu sollen Sie fünf Aufgaben lösen. Sie hören die Nachrichtensendung nur einmal. Entscheiden Sie beim Hören, ob die Aussagen 1–5 richtig oder falsch sind. Markieren Sie Ihre Lösungen auf dem Antwortbogen bei den Aufgaben 1–5. Markieren Sie PLUS (+) gleich richtig und MINUS (–) gleich falsch auf dem Antwortbogen. Lesen Sie jetzt die Aufgaben 1–5. Sie haben dazu 30 Sekunden Zeit.",
    )).toBeInTheDocument();
  });

  it("shows the TELC B2 Teil 2 Anleitung for a single playback", async () => {
    renderExercise("short_text_true_false_once", "b2");

    expect(await screen.findByText(
      "Sie hören nun ein Interview. Dazu sollen Sie 10 Aufgaben lösen. Sie hören das Gespräch nur einmal. Entscheiden Sie beim Hören, ob die Aussagen richtig oder falsch sind.",
    )).toBeInTheDocument();
  });
});

describe("listening exercise text annotations", () => {
  beforeEach(() => {
    window.Highlight = function FakeHighlight(...ranges) {
      this.ranges = ranges;
    };
    window.CSS = { highlights: new Map() };
    sessionStorage.clear();
    fetchListeningExerciseDetail.mockResolvedValue(createListeningExercise());
    fetchListeningQuestionStates.mockResolvedValue({ results: [] });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async (url) => successfulAudioResponse(url)));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete window.Highlight;
    delete window.CSS;
  });

  it("registers learning regions in the exercise scope and excludes controls", async () => {
    renderExercise("short_text_true_false_once");

    expect(await screen.findByText(/Sie hören nun ein Gespräch\./)).toHaveAttribute(
      "data-exam-annotation-region",
      "task",
    );
    expect(screen.getByTestId("dictionary-overlay")).toHaveAttribute("data-collection-key", "exam:TELC:B1");
    expect(screen.queryByText("Das ist der Hörtext.")).not.toBeInTheDocument();
    expect(screen.queryByText("Die erste Aussage passt zum Gespräch.")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Welche Aussage stimmt?" })).toHaveAttribute(
      "data-exam-annotation-region",
      "question:41",
    );
    expect(screen.getByText("Die erste Aussage.")).toHaveAttribute(
      "data-exam-annotation-region",
      "option:41:411",
    );
    expect(screen.getByRole("button", { name: "Audio abspielen" })).not.toHaveAttribute(
      "data-exam-annotation-region",
    );
    expect(screen.getByRole("button", { name: "Prüfen" })).not.toHaveAttribute(
      "data-exam-annotation-region",
    );
    expect(sessionStorage.getItem("exam-annotations:v1:exercise:LISTENING_TEIL2:17")).toBeNull();
  });

  it("keeps the dictionary disabled outside supported TELC levels", async () => {
    fetchListeningExerciseDetail.mockResolvedValue(createListeningExercise({
      exercise_base: { level: "A2", exam_type: "GOETHE", exercise_type: "LISTENING_TEIL2" },
    }));

    renderExercise("short_text_true_false_once");

    expect(await screen.findByText(/Sie hören nun ein Gespräch\./)).toBeInTheDocument();
    expect(screen.queryByTestId("dictionary-overlay")).not.toBeInTheDocument();
  });

  it("keeps ordinary option clicks and audio controls usable", async () => {
    const { container } = renderExercise("short_text_true_false_once");
    const option = await screen.findByRole("radio", { name: /Die erste Aussage/ });
    fireEvent.click(option);
    expect(option).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Audio abspielen" }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(container.querySelector("audio")).toBeInTheDocument();
  });

  it("keeps the correct option visibly marked after checking a wrong answer", async () => {
    renderExercise("short_text_true_false_once");
    const wrongOption = await screen.findByRole("radio", { name: /Die zweite Aussage/ });
    fireEvent.click(wrongOption);
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    await screen.findByRole("button", { name: "Wiederholen" });

    expect(wrongOption.closest("label")).toHaveClass("listening-exercise-option--wrong");
    expect(screen.getByText("Die erste Aussage.").closest("label")).toHaveClass(
      "listening-exercise-option--correct",
    );
  });

  it("preserves marks after Prüfen and clears the exercise scope on Wiederholen", async () => {
    renderExercise("short_text_true_false_once");
    const task = await screen.findByText(/Sie hören nun ein Gespräch\./);
    const range = document.createRange();
    range.setStart(task.firstChild, 0);
    range.setEnd(task.firstChild, 3);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
    fireEvent.click(await screen.findByRole("button", { name: "高亮" }));

    const option = screen.getByRole("radio", { name: /Die erste Aussage/ });
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    await screen.findByRole("button", { name: "Wiederholen" });

    const scopeKey = "exam-annotations:v1:exercise:LISTENING_TEIL2:17";
    expect(JSON.parse(sessionStorage.getItem(scopeKey)).regions.task).toHaveLength(1);
    expect(screen.getByText("Das ist der Hörtext.")).toHaveAttribute(
      "data-exam-annotation-region",
      "transcript:script",
    );
    const explanation = document.querySelector('[data-exam-annotation-region="explanation:41"]');
    expect(explanation).toHaveTextContent("Die erste Aussage passt zum Gespräch.");

    fireEvent.click(screen.getByRole("button", { name: "Wiederholen" }));
    expect(sessionStorage.getItem(scopeKey)).toBeNull();
    expect(screen.getAllByRole("radio").every((radio) => !radio.checked)).toBe(true);
    expect(screen.queryByText("Das ist der Hörtext.")).not.toBeInTheDocument();
  });
});
