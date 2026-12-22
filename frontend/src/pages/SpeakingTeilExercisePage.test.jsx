import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchSpeakingTeilExerciseDetail } from "../api/exam_preparation/speakingExercises.js";
import {
  fetchSpeakingTurnStates,
  saveSpeakingTurnState,
} from "../api/exam_preparation/userExerciseStates.js";
import SpeakingTeilExercisePage from "./SpeakingTeilExercisePage.jsx";

vi.mock("../components/examPreparation/DictionaryLookupOverlay.jsx", () => ({
  default: ({ collectionKey }) => <div data-testid="dictionary-overlay" data-collection-key={collectionKey} />,
}));

vi.mock("../api/exam_preparation/speakingExercises.js", () => ({
  fetchSpeakingTeilExerciseDetail: vi.fn(),
}));

vi.mock("../api/exam_preparation/userExerciseStates.js", () => ({
  fetchSpeakingTurnStates: vi.fn(),
  saveSpeakingTurnState: vi.fn(),
}));

vi.mock("../components/examPreparation/SpeakingPracticeRecorder.jsx", () => ({
  default: ({ recordingId, audioUrl, trailingControl, showSampleAudio = true }) => <div className="shadowing-practice-buttons"><button type="button" aria-label={`record ${recordingId}`} data-audio-url={audioUrl}>record</button><button type="button" aria-label="播放录音">play recording</button><button type="button" aria-label="重新录制">rerecord</button>{showSampleAudio ? <button type="button" aria-label="朗读">play sample</button> : null}{trailingControl}</div>,
}));

vi.mock("../components/examPreparation/ExerciseFavoriteButton.jsx", () => ({
  default: ({ onClick, isFavorited }) => <button type="button" aria-label="收藏句子" aria-pressed={isFavorited} onClick={onClick}>favorite</button>,
}));

function FakeHighlight(...ranges) {
  this.ranges = ranges;
}

const teil2Exercise = {
  id: 45,
  exercise_base: {
    level: "B1",
    title: "Über ein Thema sprechen",
    exam_type: "telc",
    exercise_type: "SPEAKING_TEIL2",
  },
  instruction: "Ordnen Sie die Gesprächsteile.",
  content: {
    task: "Sprechen Sie über das Thema Urlaub.",
    cards: [{ id: "anna", participant: "Anna", title: "Urlaub", content: "Ich fahre gern ans Meer." }],
    dialogue: [
      { id: "first", sequence: 1, role: "TN1", text: "Was möchtest du im Urlaub machen?" },
      { id: "second", sequence: 2, role: "TN2", text: "Ich möchte wandern." },
    ],
  },
};

const teil1Exercise = {
  id: 47,
  exercise_base: {
    level: "B1",
    title: "Einander kennenlernen",
    exam_type: "telc",
    exercise_type: "SPEAKING_TEIL1",
  },
  instruction: "Stellen Sie sich vor.",
  content: {
    task: "Sprechen Sie über sich.",
    topics: ["Name", "Wohnort"],
    dialogue: [],
  },
};

const goetheTeil2PresentationExercise = {
  id: 49,
  task: "Präsentieren Sie das Thema Reisen.",
  exercise_base: {
    level: "B1",
    title: "Reisen",
    exam_type: "GOETHE",
    exercise_type: "SPEAKING_TEIL2",
  },
  instruction: "Präsentieren Sie ein aktuelles Thema anhand der fünf Folien.",
  content: {
    format: "goethe_b1_presentation",
    duration: "3–4 Minuten",
    slides: Array.from({ length: 5 }, (_, index) => ({
      id: `Folie_0${index + 1}`,
      number: index + 1,
      description: `Aufgabe für Folie ${index + 1}`,
      content: `<central><bold>Inhalt ${index + 1}</bold></central>`,
    })),
    dialogue: [
      ...Array.from({ length: 5 }, (_, index) => ({
        id: `slide-${index + 1}`,
        sequence: index + 1,
        role: "TN1",
        task: `Folie_0${index + 1}`,
        text: `Beispiel für Folie ${index + 1}`,
        audio_url: `/audio/goethe-${index + 1}.mp3`,
      })),
      { id: "follow-up", sequence: 6, role: "TN2", task: "Antwort/Frage", text: "Vielen Dank für die Präsentation.", audio_url: "/audio/goethe-6.mp3" },
    ],
  },
};

const teil3MultiSectionExercise = {
  id: 46,
  exercise_base: {
    level: "B1",
    title: "Mehrere Gespräche planen",
    exam_type: "telc",
    exercise_type: "SPEAKING_TEIL3",
  },
  instruction: "Ordnen Sie die Gespräche.",
  content: {
    task: "Planen Sie zwei Termine.",
    sections: [
      {
        id: "first-section",
        type: "Erster Termin",
        turns: [
          { id: "first-a", sequence: 1, role: "TN1", text: "Wann treffen wir uns?" },
          { id: "first-b", sequence: 2, role: "TN2", text: "Am Montag." },
        ],
      },
      {
        id: "second-section",
        type: "Zweiter Termin",
        turns: [
          { id: "second-a", sequence: 1, role: "TN1", text: "Wo treffen wir uns?" },
          { id: "second-b", sequence: 2, role: "TN2", text: "Am Bahnhof." },
        ],
      },
    ],
  },
};

const b2Teil3DirectExercise = {
  id: 48,
  exercise_base: {
    level: "B2",
    title: "Gemeinsam etwas planen",
    exam_type: "TELC",
    exercise_type: "SPEAKING_TEIL3",
  },
  instruction: "Sprechen Sie gemeinsam über die Planung.",
  content: {
    task: "Planen Sie gemeinsam.",
    sections: [
      {
        type: "Reise",
        turns: [
          { id: "travel-1", sequence: 1, role: "TN1", text: "Wohin fahren wir?", sentence_type: "Reise", audio_url: "/audio/48-1.mp3" },
          { id: "travel-3", sequence: 3, role: "TN1", text: "Wie lange bleiben wir?", sentence_type: "Reise", audio_url: "/audio/48-3.mp3" },
        ],
      },
      {
        type: "Termin",
        turns: [
          { id: "date-2", sequence: 2, role: "TN2", text: "Am Montag.", sentence_type: "Termin", audio_url: "/audio/48-2.mp3" },
          { id: "date-4", sequence: 4, role: "TN2", text: "Das passt gut.", sentence_type: "Termin", audio_url: "/audio/48-4.mp3" },
        ],
      },
    ],
    dialogue: [
      { id: "travel-1", sequence: 1, role: "TN1", text: "Wohin fahren wir?", sentence_type: "Reise", audio_url: "/audio/48-1.mp3" },
      { id: "date-2", sequence: 2, role: "TN2", text: "Am Montag.", sentence_type: "Termin", audio_url: "/audio/48-2.mp3" },
      { id: "travel-3", sequence: 3, role: "TN1", text: "Wie lange bleiben wir?", sentence_type: "Reise", audio_url: "/audio/48-3.mp3" },
      { id: "date-4", sequence: 4, role: "TN2", text: "Das passt gut.", sentence_type: "Termin", audio_url: "/audio/48-4.mp3" },
    ],
  },
};

describe("SpeakingTeilExercisePage text annotations", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.Highlight = FakeHighlight;
    window.CSS = { highlights: new Map() };
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addListener: vi.fn(), removeListener: vi.fn() });
    fetchSpeakingTurnStates.mockResolvedValue({ results: [] });
    saveSpeakingTurnState.mockResolvedValue({});
    vi.clearAllMocks();
  });

  afterEach(() => {
    delete window.Highlight;
    delete window.CSS;
  });

  function renderPage(teil, exerciseId) {
    return render(
      <MemoryRouter initialEntries={[`/exercise/${exerciseId}`]}>
        <Routes>
          <Route path="/exercise/:exerciseId" element={<SpeakingTeilExercisePage teil={teil} />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("renders Goethe B1 Teil 2 as a five-slide presentation instead of a dialogue-order task", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...goetheTeil2PresentationExercise,
      content: {
        ...goetheTeil2PresentationExercise.content,
        slides: goetheTeil2PresentationExercise.content.slides.map((slide, index) => index === 0
          ? {
            ...slide,
            description: "Erklären Sie das Thema.<br>Nennen Sie ein Beispiel.",
            content: "<central><bold>Inhalt 1</bold><br>Vor- und Nachteile & Meinung</central>",
          }
          : slide),
      },
    });
    const { container } = renderPage(2, 49);

    expect(await screen.findByRole("heading", { name: "Ein Thema präsentieren" })).toBeInTheDocument();
    const slidePrompt = container.querySelector(".speaking-detail-goethe-slide__prompt");
    expect(slidePrompt).toHaveTextContent("Erklären Sie das Thema.Nennen Sie ein Beispiel.");
    expect(slidePrompt?.querySelectorAll("br")).toHaveLength(2);
    expect(screen.getByText("Inhalt 1")).toBeInTheDocument();
    const centeredSlideText = screen.getByText("Inhalt 1").closest(".presentation-notes-content__center");
    expect(centeredSlideText).toHaveTextContent("Inhalt 1Vor- und Nachteile & Meinung");
    expect(centeredSlideText?.querySelectorAll("br")).toHaveLength(2);
    expect(screen.getByText("Beispiel für Folie 1")).toBeInTheDocument();
    expect(screen.queryByText("Beispiel für Folie 2")).not.toBeInTheDocument();
    expect(screen.getByText("Vielen Dank für die Präsentation.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "对话排序" })).not.toBeInTheDocument();
    expect(screen.getByText("Dauer: 3–4 Minuten")).toBeInTheDocument();
    expect(container.querySelector(".speaking-detail-goethe-slide__canvas"))
      .toHaveAttribute("data-exam-annotation-region", "slide:Folie_01:content");
    expect(slidePrompt)
      .toHaveAttribute("data-exam-annotation-region", "slide:Folie_01:description");
    expect(container.querySelector(".speaking-detail-b1-layout"))
      .toHaveClass("speaking-detail-b1-layout--goethe-presentation");
    expect(screen.getByTestId("dictionary-overlay"))
      .toHaveAttribute("data-collection-key", "exam:GOETHE:B1");

    fireEvent.click(screen.getByRole("button", { name: "Folie 2 anzeigen" }));
    expect(screen.getByText("Aufgabe für Folie 2")).toBeInTheDocument();
    expect(screen.getByText("Inhalt 2")).toBeInTheDocument();
    expect(screen.getByText("Beispiel für Folie 2")).toBeInTheDocument();
    expect(screen.queryByText("Beispiel für Folie 1")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByRole("button", { name: "Wiederholen" })).toBeInTheDocument();
    await waitFor(() => expect(saveSpeakingTurnState).toHaveBeenCalledWith({
      exercise: 49,
      turn_key: "exercise-completion",
      answer_payload: { is_checked: true },
      is_correct: true,
    }));
  });

  it.each([
    [1, "03:00"],
    [2, "03:00"],
  ])("requires an independent timed recording before revealing C1 Teil %s answers", async (teil, duration) => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 80 + teil,
      exercise_base: { level: "C1", title: "C1 Vortrag", exam_type: "TELC", exercise_type: `SPEAKING_TEIL${teil}` },
      instruction: "Halten Sie einen Vortrag.",
      content: {
        outline: ["Ausgangslage"],
        dialogue: [{ sequence: 1, role: "TN1", text: "Referenzantwort", audio_url: "/audio/reference.mp3" }],
      },
    });
    renderPage(teil, 80 + teil);

    expect(await screen.findByRole("heading", { name: "参考提纲" })).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(duration);
    expect(screen.getByRole("button", { name: `record c1-attempt-${teil}-${80 + teil}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "播放录音" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新录制" })).toBeInTheDocument();
    expect(screen.queryByText("Referenzantwort")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Beispielantwort" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "完成并查看参考答案" }));

    expect(screen.getByText("Referenzantwort")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "朗读" })).toBeInTheDocument();
    await waitFor(() => expect(saveSpeakingTurnState).toHaveBeenCalledWith({
      exercise: 80 + teil,
      turn_key: "exercise-completion",
      answer_payload: { is_checked: true },
    }));
  });

  it("starts, pauses, and resets the C1 Teil 1A timer", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 90,
      exercise_base: { level: "C1", title: "C1 Vortrag", exam_type: "TELC", exercise_type: "SPEAKING_TEIL1" },
      instruction: "Halten Sie einen Vortrag.",
      content: { outline: ["Ausgangslage"] },
    });
    renderPage(1, 90);
    await screen.findByRole("timer");
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("button", { name: "开始计时" }));
      expect(screen.getByRole("button", { name: "暂停计时" })).toHaveAttribute("title", "暂停计时");
      expect(screen.getByRole("button", { name: "暂停计时" }).querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.getByRole("timer")).toHaveTextContent("02:59");
      fireEvent.click(screen.getByRole("button", { name: "暂停计时" }));
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.getByRole("timer")).toHaveTextContent("02:59");
      fireEvent.click(screen.getByRole("button", { name: "重新计时" }));
      expect(screen.getByRole("button", { name: "重新计时" })).toHaveAttribute("title", "重新计时");
      expect(screen.getByRole("button", { name: "开始计时" })).toHaveAttribute("title", "开始计时");
      expect(screen.getByRole("timer")).toHaveTextContent("03:00");
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts the C1 Teil 1B timer at three minutes", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 92,
      exercise_base: { level: "C1", title: "C1 Zusammenfassung", exam_type: "TELC", exercise_type: "SPEAKING_TEIL2" },
      instruction: "Fassen Sie zusammen.",
      content: { outline: ["Ausgangslage"] },
    });
    renderPage(2, 92);
    await screen.findByRole("timer");
    expect(screen.getByRole("timer")).toHaveTextContent("03:00");
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("button", { name: "开始计时" }));
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.getByRole("timer")).toHaveTextContent("02:59");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    [1, "The C1 presentation sample.", "sample-1a.mp3"],
    [2, "The C1 summary sample.", "sample-1b.mp3"],
  ])("renders C1 Teil %s answer audio turns for shadowing", async (teil, text, audioUrl) => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 70 + teil,
      exercise_base: { level: "C1", title: "C1 practice", exam_type: "TELC", exercise_type: `SPEAKING_TEIL${teil}` },
      instruction: "Üben Sie die Antwort.",
      content: {
        teil: teil === 1 ? "1A" : "1B",
        outline: ["Point one"],
        sample_de: text,
        dialogue: [{ sequence: 1, role: "TN1", text, translation_zh: "不应显示的翻译", audio_url: audioUrl }],
      },
    });
    const { container } = renderPage(teil, 70 + teil);

    await screen.findByRole("heading", { name: "参考提纲" });
    expect(screen.queryByText(text)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "完成并查看参考答案" }));
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `record c1-teil-${teil}-${70 + teil}-1` })).toHaveAttribute("data-audio-url", audioUrl);
    expect(screen.getByRole("button", { name: "隐藏答案" })).toHaveAttribute("title", "隐藏答案");
    expect(screen.queryByText("不应显示的翻译")).not.toBeInTheDocument();
    const turn = container.querySelector(".speaking-detail-turn");
    const practice = turn.querySelector(".speaking-detail-turn__practice");
    const controls = practice.querySelector(".shadowing-practice-buttons");
    const recorder = within(practice).getByRole("button", { name: `record c1-teil-${teil}-${70 + teil}-1` });
    const sampleAudio = within(controls).getByRole("button", { name: "朗读" });
    const translationToggle = within(practice).getByRole("button", { name: "显示中文翻译" });
    const favorite = within(practice).getByRole("button", { name: "收藏句子" });
    expect(translationToggle.querySelector('img[src="/images/translate_icon.png"]')).toBeInTheDocument();
    expect(translationToggle).toHaveAttribute("title", "翻译");
    expect(translationToggle).toHaveAttribute("aria-pressed", "false");
    expect(controls).toContainElement(translationToggle);
    expect(sampleAudio.compareDocumentPosition(translationToggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(recorder.compareDocumentPosition(translationToggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(translationToggle.compareDocumentPosition(favorite) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(translationToggle);
    expect(turn).toHaveTextContent("不应显示的翻译");
    const hideTranslation = within(practice).getByRole("button", { name: "隐藏中文翻译" });
    expect(hideTranslation.querySelector('img[src="/images/translate_icon.png"]')).toBeInTheDocument();
    expect(hideTranslation).toHaveAttribute("title", "翻译");
    expect(hideTranslation).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(hideTranslation);
    expect(screen.queryByText("不应显示的翻译")).not.toBeInTheDocument();
    expect(container.querySelector(".speaking-detail-c1-translation-actions")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prüfen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wiederholen" })).not.toBeInTheDocument();
  });

  it("shows the C1 Teil 1A outline beside the sample answer", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 71,
      exercise_base: { level: "C1", title: "C1 Vortrag", exam_type: "TELC", exercise_type: "SPEAKING_TEIL1" },
      instruction: "Halten Sie einen Vortrag.",
      content: {
        teil: "1A",
        topic: "Nachhaltige Mobilität",
        outline: ["Ausgangslage", "Mögliche Lösungen\nund ihre Folgen"],
        dialogue: [{ sequence: 1, role: "TN1", text: "Zuerst möchte ich die Situation beschreiben.", audio_url: "/audio/c1-vortrag.mp3" }],
      },
    });
    renderPage(1, 71);

    const outline = await screen.findByRole("heading", { name: "参考提纲" });
    expect(screen.queryByText("Zuerst möchte ich die Situation beschreiben.")).not.toBeInTheDocument();
    expect(screen.getByTestId("dictionary-overlay")).toHaveAttribute("data-collection-key", "exam:TELC:C1");
    fireEvent.click(screen.getByRole("button", { name: "完成并查看参考答案" }));
    expect(screen.getByTestId("dictionary-overlay")).toHaveAttribute("data-collection-key", "exam:TELC:C1");
    const answer = screen.getByText("Zuerst möchte ich die Situation beschreiben.");
    expect(outline.closest(".speaking-detail-card").parentElement).toBe(answer.closest(".speaking-detail-card").parentElement);
    expect(answer.closest(".speaking-detail-card")).toHaveClass("speaking-detail-c1-answer");
    expect(screen.getByText("Nachhaltige Mobilität")).toBeInTheDocument();
    expect(screen.getByText("Ausgangslage")).toBeInTheDocument();
    const outlineContent = screen.getByText((_, element) => element?.classList.contains("speaking-detail-c1-outline__content"));
    expect(Array.from(outlineContent.querySelectorAll("p"), (point) => point.textContent)).toContain("Mögliche Lösungen\nund ihre Folgen");
    expect(screen.getByRole("button", { name: "record c1-teil-1-71-1" })).toHaveAttribute("data-audio-url", "/audio/c1-vortrag.mp3");
    expect(screen.getByRole("button", { name: "隐藏参考提纲" })).toHaveAttribute("title", "隐藏参考提纲");
    expect(screen.getByRole("button", { name: "隐藏答案" })).toHaveAttribute("title", "隐藏答案");
    expect(screen.queryByRole("button", { name: "Prüfen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wiederholen" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "隐藏参考提纲" }));
    expect(screen.getByRole("heading", { name: "参考提纲" })).toBeInTheDocument();
    expect(screen.queryByText("Ausgangslage")).not.toBeInTheDocument();
    expect(screen.getByText("Zuerst möchte ich die Situation beschreiben.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "显示参考提纲" })).toHaveAttribute("title", "显示参考提纲");

    fireEvent.click(screen.getByRole("button", { name: "显示参考提纲" }));
    expect(screen.getByText("Ausgangslage")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "隐藏答案" }));
    expect(screen.getByTestId("dictionary-overlay")).toHaveAttribute("data-collection-key", "exam:TELC:C1");
    expect(screen.getByRole("heading", { name: "Beispielantwort" })).toBeInTheDocument();
    expect(screen.queryByText("Zuerst möchte ich die Situation beschreiben.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "record c1-teil-1-71-1" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "收藏句子" })).not.toBeInTheDocument();
    expect(screen.getByText("Ausgangslage")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "显示答案" })).toHaveAttribute("title", "显示答案");

    fireEvent.click(screen.getByRole("button", { name: "显示答案" }));
    expect(screen.getByTestId("dictionary-overlay")).toHaveAttribute("data-collection-key", "exam:TELC:C1");
    expect(screen.getByText("Zuerst möchte ich die Situation beschreiben.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "record c1-teil-1-71-1" })).toBeInTheDocument();
    expect(screen.getByText("Ausgangslage")).toBeInTheDocument();
  });

  it("renders complete C1 Teil 1B content vertically with plain-text line breaks", async () => {
    fetchSpeakingTurnStates.mockResolvedValue({ results: [{ turn_key: "turn:8", is_favorited: true }] });
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 75,
      exercise_base: { level: "C1", title: "C1 Vortrag", exam_type: "TELC", exercise_type: "SPEAKING_TEIL2" },
      instruction: "Halten Sie einen Vortrag.",
      content: {
        teil: "1B",
        topic: "Digitales Lernen",
        outline: ["Vorteile", "Herausforderungen"],
        dialogue: [
          { sequence: 1, turn_key: "turn:source:71:4", source_teil: 1, source_exercise_id: 71, source_sequence: 4, role: "TN1", text: "Zunächst möchte ich das Thema vorstellen.<br />Danach nenne ich Vorteile.", audio_url: "/audio/c1-1b-1.mp3" },
          { sequence: 2, turn_key: "turn:8", source_teil: 2, source_exercise_id: 75, source_sequence: 8, role: "TN2", text: "Welche Vorteile sind besonders wichtig?", audio_url: "/audio/c1-1b-2.mp3" },
          { sequence: 3, turn_key: "turn:9", source_teil: 2, source_exercise_id: 75, source_sequence: 9, role: "TN1", text: "Vor allem die zeitliche Flexibilität.", audio_url: "/audio/c1-1b-3.mp3" },
        ],
      },
    });
    renderPage(2, 75);

    const taskCard = (await screen.findByRole("heading", { name: "Teil 1a + Teil 1b" })).closest(".speaking-detail-card");
    fireEvent.click(screen.getByRole("button", { name: "完成并查看参考答案" }));
    const answerCard = screen.getByRole("heading", { name: "Beispielantwort" }).closest(".speaking-detail-card");
    const layout = taskCard.parentElement;
    expect(layout).toHaveClass("speaking-detail-c1-layout--teil-2");
    expect(layout).not.toHaveClass("speaking-detail-c1-layout--teil-1");
    const speakingCss = readFileSync("src/pages/SpeakingTeilExercisePage.css", "utf8");
    expect(speakingCss).toMatch(/\.speaking-detail-c1-layout--teil-2\s*\{\s*display:\s*flex;\s*flex-direction:\s*column;\s*gap:\s*1rem;\s*\}/);
    expect(taskCard.compareDocumentPosition(answerCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(taskCard).getByText("Digitales Lernen")).toBeInTheDocument();
    expect(within(taskCard).getByRole("heading", { name: "参考提纲" })).toBeInTheDocument();

    const turns = Array.from(answerCard.querySelectorAll(".speaking-detail-turn"));
    expect(turns.map((turn) => turn.querySelector(".speaking-detail-turn__role").textContent)).toEqual(["TN1", "TN2", "TN1"]);
    const firstTurnText = turns[0].querySelector("p").textContent;
    expect(firstTurnText).toBe("Zunächst möchte ich das Thema vorstellen.\nDanach nenne ich Vorteile.");
    expect(firstTurnText).not.toContain("<br");
    expect(screen.getAllByRole("button", { name: /^record c1-teil-/ }).map((button) => button.getAttribute("aria-label"))).toEqual([
      "record c1-teil-1-71-4",
      "record c1-teil-2-75-8",
      "record c1-teil-2-75-9",
    ]);
    const favorites = within(answerCard).getAllByRole("button", { name: "收藏句子" });
    expect(favorites).toHaveLength(3);
    expect(favorites.map((button) => button.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    fireEvent.click(favorites[0]);
    fireEvent.click(favorites[1]);
    fireEvent.click(favorites[2]);
    await waitFor(() => {
      expect(saveSpeakingTurnState).toHaveBeenCalledWith({ exercise: 75, turn_key: "turn:source:71:4", is_favorited: true });
      expect(saveSpeakingTurnState).toHaveBeenCalledWith({ exercise: 75, turn_key: "turn:8", is_favorited: false });
      expect(saveSpeakingTurnState).toHaveBeenCalledWith({ exercise: 75, turn_key: "turn:9", is_favorited: true });
    });

    fireEvent.click(screen.getByRole("button", { name: "隐藏参考提纲" }));
    expect(within(taskCard).queryByText("Vorteile")).not.toBeInTheDocument();
    expect(within(answerCard).getByText(/Zunächst möchte ich/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "显示参考提纲" }));
    expect(within(taskCard).getByText("Vorteile")).toBeInTheDocument();
  });

  it("converts legacy breaks in displayed C1 model translations to newlines", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 76,
      exercise_base: { level: "C1", title: "C1 Diskussion", exam_type: "TELC", exercise_type: "SPEAKING_TEIL3" },
      instruction: "Diskutieren Sie.",
      content: {
        dialogue: [{ sequence: 1, role: "TN1", text: "Ich stimme zu.", translation_zh: "我同意。<BR/>这是我的理由。", audio_url: "/audio/c1-teil2-1.mp3" }],
      },
    });
    renderPage(3, 76);

    fireEvent.click(await screen.findByRole("button", { name: "显示中文翻译" }));
    const translation = screen.getByText((_, element) => element?.classList.contains("speaking-detail-turn__translation"));
    expect(translation.textContent).toBe("我同意。\n这是我的理由。");
    expect(translation.textContent).not.toContain("<BR");
  });

  it.each([
    ["missing", undefined],
    ["empty string", ""],
    ["empty array", []],
  ])("does not render C1 outline controls for a %s outline", async (_, outline) => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 74,
      exercise_base: { level: "C1", title: "C1 Vortrag", exam_type: "TELC", exercise_type: "SPEAKING_TEIL1" },
      instruction: "Halten Sie einen Vortrag.",
      content: outline === undefined ? {} : { outline },
    });
    renderPage(1, 74);

    await screen.findByRole("heading", { name: "Teil 1A" });
    expect(screen.queryByRole("heading", { name: "参考提纲" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "隐藏参考提纲" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "显示参考提纲" })).not.toBeInTheDocument();
  });

  it("preserves line breaks in a string C1 outline", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 72,
      exercise_base: { level: "C1", title: "C1 Vortrag", exam_type: "TELC", exercise_type: "SPEAKING_TEIL1" },
      instruction: "Halten Sie einen Vortrag.",
      content: { outline: "Erster Punkt\nZweiter Punkt", sample_de: "Beispielantwort" },
    });
    renderPage(1, 72);

    const outlineContent = await screen.findByText((_, element) => element?.classList.contains("speaking-detail-c1-outline__content"));
    expect(outlineContent.textContent).toBe("Erster Punkt\nZweiter Punkt");
    expect(outlineContent).toHaveClass("speaking-detail-c1-outline__content");
    expect(screen.queryByRole("button", { name: "Prüfen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wiederholen" })).not.toBeInTheDocument();
  });

  it("renders translated C1 Teil 2 quotation and audio controls for every model turn", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      id: 73,
      exercise_base: { level: "C1", title: "C1 Diskussion", exam_type: "TELC", exercise_type: "SPEAKING_TEIL3" },
      instruction: "Diskutieren Sie über das Zitat.",
      content: {
        quotes: [{ text: "Bildung ist die mächtigste Waffe.", translation_zh: "教育是最强大的武器。" }],
        dialogue: [
          { sequence: 1, role: "TN1", text: "Ich stimme diesem Zitat zu.", translation_zh: "我赞同这句引言。", audio_url: "/audio/c1-diskussion-1.mp3" },
          { sequence: 2, role: "TN2", text: "Das sehe ich etwas anders.", translation_zh: "我的看法有些不同。", audio_url: "/audio/c1-diskussion-2.mp3" },
        ],
      },
    });
    const { container } = renderPage(3, 73);

    expect(await screen.findByText("Bildung ist die mächtigste Waffe.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "record c1-teil-3-73-1" })).toHaveAttribute("data-audio-url", "/audio/c1-diskussion-1.mp3");
    expect(screen.getByRole("button", { name: "record c1-teil-3-73-2" })).toHaveAttribute("data-audio-url", "/audio/c1-diskussion-2.mp3");
    expect(container.querySelector(".speaking-detail-c1-quote")).toBeInTheDocument();
    expect(screen.queryByText("对话排序")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "隐藏答案" })).toBeInTheDocument();
    expect(screen.queryByText("我赞同这句引言。")).not.toBeInTheDocument();
    expect(screen.queryByText("我的看法有些不同。")).not.toBeInTheDocument();
    const answerContent = container.querySelector(".speaking-detail-c1-answer__content");
    const turns = Array.from(answerContent.querySelectorAll(".speaking-detail-turn"));
    const translationToggles = turns.map((turn) => within(turn.querySelector(".speaking-detail-turn__practice")).getByRole("button", { name: "显示中文翻译" }));
    expect(translationToggles).toHaveLength(2);
    translationToggles.forEach((toggle, index) => {
      const practice = turns[index].querySelector(".speaking-detail-turn__practice");
      const controls = practice.querySelector(".shadowing-practice-buttons");
      const sampleAudio = within(controls).getByRole("button", { name: "朗读" });
      const favorite = within(practice).getByRole("button", { name: "收藏句子" });
      expect(toggle.querySelector('img[src="/images/translate_icon.png"]')).toBeInTheDocument();
      expect(toggle).toHaveAttribute("aria-pressed", "false");
      expect(toggle).toHaveAttribute("title", "翻译");
      expect(controls).toContainElement(toggle);
      expect(sampleAudio.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(toggle.compareDocumentPosition(favorite) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    expect(container.querySelector(".speaking-detail-c1-translation-actions")).not.toBeInTheDocument();

    fireEvent.click(translationToggles[0]);
    expect(turns[0]).toHaveTextContent("我赞同这句引言。");
    expect(turns[1]).not.toHaveTextContent("我的看法有些不同。");

    fireEvent.click(translationToggles[1]);
    expect(turns[0]).toHaveTextContent("我赞同这句引言。");
    expect(turns[1]).toHaveTextContent("我的看法有些不同。");

    const hideFirstTranslation = within(turns[0]).getByRole("button", { name: "隐藏中文翻译" });
    expect(hideFirstTranslation).toHaveAttribute("title", "翻译");
    fireEvent.click(hideFirstTranslation);
    expect(turns[0]).not.toHaveTextContent("我赞同这句引言。");
    expect(turns[1]).toHaveTextContent("我的看法有些不同。");

    fireEvent.click(screen.getByRole("button", { name: "隐藏答案" }));
    fireEvent.click(screen.getByRole("button", { name: "显示答案" }));
    expect(screen.queryByText("我赞同这句引言。")).not.toBeInTheDocument();
    expect(screen.getByText("我的看法有些不同。")).toBeInTheDocument();
    fireEvent.click(within(screen.getByText("我的看法有些不同。").closest(".speaking-detail-turn")).getByRole("button", { name: "隐藏中文翻译" }));
    expect(screen.queryByText("我的看法有些不同。")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prüfen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wiederholen" })).not.toBeInTheDocument();
  });

  it("hides only the task text for TELC B2 Sprechen Teil 1", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...teil1Exercise,
      exercise_base: { ...teil1Exercise.exercise_base, level: " b2 ", exam_type: " TELC " },
    });
    renderPage(1, 47);

    expect(await screen.findByText("Stellen Sie sich vor.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Präsentation" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Einander kennenlernen" })).not.toBeInTheDocument();
    expect(screen.queryByText("Sprechen Sie über sich.")).not.toBeInTheDocument();
    expect(screen.getByText("Name")).toBeInTheDocument();
  });

  it("keeps the Aufgabe metadata and shows only the answer for TELC B1 Sprechen Teil 1", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...teil1Exercise,
      content: {
        ...teil1Exercise.content,
        dialogue: [{ sequence: 1, role: "TN1", text: "Ich heiße Anna.", audio_url: "/audio/b1-teil1.mp3" }],
      },
    });
    const { container } = renderPage(1, 47);

    expect(await screen.findByText("Ich heiße Anna.")).toHaveAttribute("data-exam-annotation-region", "turn:1");
    expect(container.querySelector(".speaking-detail-b1-layout")).toBeInTheDocument();
    expect(screen.getByTestId("dictionary-overlay")).toHaveAttribute("data-collection-key", "exam:TELC:B1");
    expect(screen.getByRole("button", { name: "record teil-1-47-1" })).toHaveAttribute("data-audio-url", "/audio/b1-teil1.mp3");
    expect(screen.getByText("Stellen Sie sich vor.")).toBeInTheDocument();
    expect(screen.getByText("Sprechen Sie über sich.")).toBeInTheDocument();
    expect(screen.getByText("Aufgabe")).toBeInTheDocument();
    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prüfen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wiederholen" })).not.toBeInTheDocument();
  });

  it("reuses the TELC B1 Teil 3 planning UI on the Goethe B1 Teil 1 route", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...teil3MultiSectionExercise,
      exercise_base: {
        ...teil3MultiSectionExercise.exercise_base,
        exam_type: "GOETHE",
        exercise_type: "SPEAKING_TEIL1",
      },
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/goethe/b1/sprechen/teil-1/47"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:examType/:level/sprechen/teil-1/:exerciseId"
            element={<SpeakingTeilExercisePage teil={1} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { level: 2, name: "Erster Termin" })).toBeInTheDocument();
    expect(fetchSpeakingTeilExerciseDetail).toHaveBeenCalledWith("47", {
      examType: "GOETHE",
      level: "B1",
      levelPath: "b1",
    }, 1);
    expect(container.querySelector(".speaking-detail-b1-layout")).toBeInTheDocument();
    expect(screen.getByTestId("dictionary-overlay"))
      .toHaveAttribute("data-collection-key", "exam:GOETHE:B1");
    expect(screen.getByRole("heading", { level: 2, name: "Gemeinsam etwas planen" })).toBeInTheDocument();
    expect(screen.getByText("Planen Sie zwei Termine.")).toBeInTheDocument();
    expect(screen.getByText("Wo treffen wir uns?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "record teil-1-47-1-1" })).toBeInTheDocument();
    expect(screen.queryByText("Einander kennenlernen")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Zurück zu Sprechen Teil 1" })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/sprechen/teil-1",
    );
  });

  it("enables the Goethe B1 dictionary collection", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...teil1Exercise,
      exercise_base: { ...teil1Exercise.exercise_base, exam_type: "Goethe" },
    });
    renderPage(1, 47);

    expect(await screen.findByText("Stellen Sie sich vor.")).toBeInTheDocument();
    expect(screen.getByTestId("dictionary-overlay"))
      .toHaveAttribute("data-collection-key", "exam:GOETHE:B1");
  });

  it("hides the task text for TELC B2 Sprechen Teil 2", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...teil2Exercise,
      exercise_base: { ...teil2Exercise.exercise_base, level: "B2", exam_type: "TELC" },
    });
    renderPage(2, 45);

    expect(await screen.findByText("Ordnen Sie die Gesprächsteile.")).toBeInTheDocument();
    expect(screen.queryByText("Sprechen Sie über das Thema Urlaub.")).not.toBeInTheDocument();
  });

  it("shows the B2 Teil 2 introduction before the dialogue practice", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...teil2Exercise,
      exercise_base: { ...teil2Exercise.exercise_base, level: "B2", exam_type: "TELC" },
      content: { ...teil2Exercise.content, source_text: "Einleitung\nBitte lesen Sie den Text." },
    });
    const { container } = renderPage(2, 45);

    expect(await screen.findByText("Einleitung")).toBeInTheDocument();
    expect(container.querySelector(".speaking-detail-introduction__text").textContent).toBe("Einleitung\nBitte lesen Sie den Text.");
    const intro = container.querySelector(".speaking-detail-introduction");
    const practice = container.querySelector(".speaking-detail-example");
    expect(intro.compareDocumentPosition(practice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("does not show the introduction for B1 or empty source text", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...teil2Exercise,
      content: { ...teil2Exercise.content, source_text: "B1 source" },
    });
    const { container, unmount } = renderPage(2, 45);
    expect(await screen.findByText("Was möchtest du im Urlaub machen?")).toBeInTheDocument();
    expect(container.querySelector(".speaking-detail-introduction")).toBeNull();
    unmount();

    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...teil2Exercise,
      exercise_base: { ...teil2Exercise.exercise_base, level: "B2", exam_type: "TELC" },
      content: { ...teil2Exercise.content, source_text: "  " },
    });
    const emptyPage = renderPage(2, 45);
    expect(await screen.findByText("Ordnen Sie die Gesprächsteile.")).toBeInTheDocument();
    expect(emptyPage.container.querySelector(".speaking-detail-introduction")).toBeNull();
  });

  it("shows TELC B2 Teil 2 examiner turns above and excludes them from sorting", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue({
      ...teil2Exercise,
      exercise_base: { ...teil2Exercise.exercise_base, level: "B2", exam_type: "TELC" },
      content: {
        ...teil2Exercise.content,
        dialogue: [
          { id: "examiner", sequence: 1, role: "Prüfer/in", text: "Sprechen Sie über das Thema." },
          { id: "first", sequence: 2, role: "TN1", text: "Was möchtest du im Urlaub machen?" },
          { id: "second", sequence: 3, role: "TN2", text: "Ich möchte wandern." },
        ],
      },
    });
    const { container } = renderPage(2, 45);

    expect(await screen.findByText("Sprechen Sie über das Thema.")).toBeInTheDocument();
    expect(container.querySelector(".speaking-detail-examiner-turns")).toHaveTextContent("Prüfer/in");
    expect(screen.getByText("0 / 2")).toBeInTheDocument();
    expect(screen.getAllByText("Prüfer/in")).toHaveLength(1);
    expect(container.querySelector(".speaking-dialogue-pools")).not.toHaveTextContent("Prüfer/in");
  });

  it("hides the task text for TELC B2 Sprechen Teil 3", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue(b2Teil3DirectExercise);
    renderPage(3, 48);

    expect(await screen.findByText("Sprechen Sie gemeinsam über die Planung.")).toBeInTheDocument();
    expect(screen.getByTestId("dictionary-overlay")).toHaveAttribute("data-collection-key", "exam:TELC:B2");
    expect(screen.queryByText("Planen Sie gemeinsam.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prüfen" })).not.toBeInTheDocument();
    expect(screen.queryByText("对话排序")).not.toBeInTheDocument();
    expect(screen.getAllByText("Wohin fahren wir?")).toHaveLength(1);
    expect(screen.getAllByText("Am Montag.")).toHaveLength(1);
    expect(screen.getAllByText("Wie lange bleiben wir?")).toHaveLength(1);
    expect(screen.getAllByText("Das passt gut.")).toHaveLength(1);
    expect(screen.getAllByText("Reise")).toHaveLength(2);
    expect(screen.getAllByText("Termin")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "record teil-3-48-0-1" })).toHaveAttribute("data-audio-url", "/audio/48-1.mp3");
    expect(screen.getByRole("button", { name: "record teil-3-48-1-2" })).toHaveAttribute("data-audio-url", "/audio/48-2.mp3");
    expect(screen.getByRole("button", { name: "record teil-3-48-0-3" })).toHaveAttribute("data-audio-url", "/audio/48-3.mp3");
    expect(screen.getByRole("button", { name: "record teil-3-48-1-4" })).toHaveAttribute("data-audio-url", "/audio/48-4.mp3");
    const texts = Array.from(document.querySelectorAll(".speaking-detail-turn p")).map((element) => element.textContent);
    expect(texts).toEqual(["Wohin fahren wir?", "Am Montag.", "Wie lange bleiben wir?", "Das passt gut."]);
  });

  it("shows the TELC B1 Teil 2 answer directly with annotations, recording, and favorites", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue(teil2Exercise);
    const { container } = renderPage(2, 45);

    const firstText = await screen.findByText("Was möchtest du im Urlaub machen?");
    const secondText = screen.getByText("Ich möchte wandern.");
    expect(firstText).toHaveAttribute("data-exam-annotation-region", "turn:first");
    expect(secondText).toHaveAttribute("data-exam-annotation-region", "turn:second");
    expect(container.querySelector(".speaking-detail-b1-layout")).toBeInTheDocument();
    expect(Array.from(document.querySelectorAll(".speaking-detail-turn p")).map((element) => element.textContent))
      .toEqual(["Was möchtest du im Urlaub machen?", "Ich möchte wandern."]);
    expect(screen.getByRole("button", { name: "record teil-2-45-1" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "收藏句子" })).toHaveLength(2);
    expect(screen.getByText("Ordnen Sie die Gesprächsteile.")).toBeInTheDocument();
    expect(screen.getByText("Sprechen Sie über das Thema Urlaub.")).toBeInTheDocument();
    expect(screen.getByText("Ich fahre gern ans Meer.")).toBeInTheDocument();
    expect(screen.queryByText("对话排序")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prüfen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wiederholen" })).not.toBeInTheDocument();
  });

  it("shows all TELC B1 Teil 3 section answers directly in source order", async () => {
    fetchSpeakingTeilExerciseDetail.mockResolvedValue(teil3MultiSectionExercise);
    const { container } = renderPage(3, 46);

    expect(await screen.findByRole("heading", { level: 2, name: "Erster Termin" })).toHaveAttribute("data-exam-annotation-region", "section:first-section");
    expect(container.querySelector(".speaking-detail-b1-layout")).toBeInTheDocument();
    const speakingCss = readFileSync("src/pages/SpeakingTeilExercisePage.css", "utf8");
    expect(speakingCss).toMatch(/\.speaking-detail-b1-layout\s*\{\s*display:\s*flex;\s*flex-direction:\s*column;\s*gap:\s*1rem;\s*\}/);
    expect(screen.getByRole("heading", { level: 2, name: "Zweiter Termin" })).toHaveAttribute("data-exam-annotation-region", "section:second-section");
    expect(Array.from(document.querySelectorAll(".speaking-detail-turn p")).map((element) => element.textContent))
      .toEqual(["Wann treffen wir uns?", "Am Montag.", "Wo treffen wir uns?", "Am Bahnhof."]);
    expect(screen.getByText("Wo treffen wir uns?")).toHaveAttribute("data-exam-annotation-region", "turn:second-a");
    expect(screen.getByRole("button", { name: "record teil-3-46-1-1" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "收藏句子" })).toHaveLength(4);
    expect(screen.getByText("Ordnen Sie die Gespräche.")).toBeInTheDocument();
    expect(screen.getByText("Planen Sie zwei Termine.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prüfen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wiederholen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /进入第/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "展示全部完整对话" })).not.toBeInTheDocument();
  });
});
