import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ReadingAdMatchingPage from "./ReadingAdMatchingPage.jsx";

import { fetchReadingAdMatchingExerciseDetail } from "../api/exam_preparation/readingAdMatching.js";
import {
  fetchReadingAdMatchingItemStates,
  saveReadingAdMatchingItemState,
} from "../api/exam_preparation/userExerciseStates.js";
import { exerciseAnnotationScope } from "../utils/examTextAnnotations.js";

vi.mock("../api/exam_preparation/readingAdMatching.js", () => ({
  fetchReadingAdMatchingExerciseDetail: vi.fn(),
}));

vi.mock("../api/exam_preparation/userExerciseStates.js", () => ({
  fetchReadingAdMatchingItemStates: vi.fn(),
  saveReadingAdMatchingItemState: vi.fn(),
}));

const detail = {
  id: 77,
  exercise_base: {
    exercise_type: "READING_AD_MATCHING",
    level: "B1",
    external_id: "ad-77",
    exam_type: "telc",
  },
  instruction: "Lesen Sie die Situationen.",
  ads: [
    { id: 11, ad_key: "a", ad_text_markdown: "Anzeige A\nText A" },
    { id: 12, ad_key: "b", ad_text_markdown: "Anzeige B\nText B" },
  ],
  items: [{
    id: 21,
    item_number: 1,
    item_text: "Situation eins",
    correct_ad: { ad_key: "a" },
    explanation: "Erklärung eins",
  }],
};

function FakeHighlight(...ranges) {
  this.ranges = ranges;
}

function selectText(element, start, end) {
  const range = document.createRange();
  range.setStart(element.firstChild, start);
  range.setEnd(element.firstChild, end);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
}

function renderPage(level = "") {
  const initialPath = level ? `/reading/ad/${level}/77` : "/reading/ad/77";
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/reading/ad/:exerciseId" element={<ReadingAdMatchingPage />} />
        <Route path="/reading/ad/:level/:exerciseId" element={<ReadingAdMatchingPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ReadingAdMatchingPage annotations", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.Highlight = FakeHighlight;
    window.CSS = { highlights: new Map() };
    fetchReadingAdMatchingExerciseDetail.mockResolvedValue(detail);
    fetchReadingAdMatchingItemStates.mockResolvedValue({ results: [] });
    saveReadingAdMatchingItemState.mockResolvedValue({});
  });

  afterEach(() => {
    document.body.replaceChildren();
    delete window.Highlight;
    delete window.CSS;
  });

  it("mounts one exercise-scoped provider and excludes application controls", async () => {
    renderPage();
    await screen.findByText("Lesen Sie die Situationen.");

    expect(document.querySelector('[data-exam-annotation-region="task"]')).toHaveTextContent("Lesen Sie");
    expect(document.querySelector('[data-exam-annotation-region="ad:11"]')).toBeInTheDocument();
    expect(document.querySelector('[data-exam-annotation-region="item:21"]')).toHaveTextContent("Situation eins");
    expect(document.querySelector('[data-exam-annotation-region="option:21:11"]')).toHaveTextContent("A");
    expect(screen.getByRole("link", { name: /Zurück zu Lesen/ }).closest("[data-exam-annotation-region]")).toBeNull();
    expect(screen.getByRole("button", { name: "Prüfen" }).closest("[data-exam-annotation-region]")).toBeNull();
    expect(screen.getByText("telc").closest("[data-exam-annotation-region]")).toBeNull();

    const scope = exerciseAnnotationScope(detail.exercise_base.exercise_type, detail.id);
    expect(scope).toBe("exam-annotations:v1:exercise:READING_AD_MATCHING:77");

    const task = document.querySelector('[data-exam-annotation-region="task"]');
    selectText(task, 0, 5);
    expect(await screen.findByRole("button", { name: "查词" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prüfen" })).toBeInTheDocument();
  });

  it("keeps selection lookup disabled for an unsupported exam collection", async () => {
    fetchReadingAdMatchingExerciseDetail.mockResolvedValue({
      ...detail,
      exercise_base: { ...detail.exercise_base, level: "A2" },
    });
    renderPage();
    const task = await screen.findByText("Lesen Sie die Situationen.");

    selectText(task, 0, 5);

    expect(await screen.findByRole("button", { name: "高亮" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "查词" })).not.toBeInTheDocument();
  });

  it("creates a mark in the current scope, preserves it through checking, and clears only it on Wiederholen", async () => {
    renderPage();
    await screen.findByText("Lesen Sie die Situationen.");

    const task = document.querySelector('[data-exam-annotation-region="task"]');
    selectText(task, 0, 5);
    fireEvent.click(await screen.findByRole("button", { name: "高亮" }));

    const scope = exerciseAnnotationScope(detail.exercise_base.exercise_type, detail.id);
    const markedState = JSON.parse(sessionStorage.getItem(scope));
    expect(markedState.regions.task).toEqual([{ start: 0, end: 5, highlight: true, underline: false }]);

    fireEvent.click(screen.getAllByRole("radio")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText(/Erklärung:/)).toBeInTheDocument();
    expect(document.querySelector('[data-exam-annotation-region="explanation:21"]')).toHaveTextContent("Erklärung eins");
    expect(JSON.parse(sessionStorage.getItem(scope)).regions.task).toEqual(markedState.regions.task);
    expect(screen.getByText("Richtig").closest("[data-exam-annotation-region]")).toBeNull();
    expect(screen.getByRole("button", { name: "收藏题目" }).closest("[data-exam-annotation-region]")).toBeNull();
    expect(screen.getByRole("button", { name: "Wiederholen" }).closest("[data-exam-annotation-region]")).toBeNull();

    const unrelatedScope = "exam-annotations:v1:exercise:READING_UNDERSTANDING:88";
    sessionStorage.setItem(unrelatedScope, JSON.stringify({ version: 1, regions: {} }));
    fireEvent.click(screen.getByRole("button", { name: "Wiederholen" }));
    await waitFor(() => expect(sessionStorage.getItem(scope)).toBeNull());
    expect(sessionStorage.getItem(unrelatedScope)).not.toBeNull();
    expect(screen.queryByText(/Erklärung:/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("radio")[0]).not.toBeChecked();
  });

  it("restores a C1 attempt with an intentionally unanswered graded item as completed", async () => {
    fetchReadingAdMatchingExerciseDetail.mockResolvedValue({
      ...detail,
      exercise_base: { ...detail.exercise_base, level: "C1", exam_type: "TELC" },
    });
    fetchReadingAdMatchingItemStates.mockResolvedValue({
      results: [{
        item: 21,
        answer_payload: { selected_ad_key: "" },
        is_correct: false,
      }],
    });
    const timerStatusListener = vi.fn();
    window.addEventListener("exam-practice-timer-status", timerStatusListener);

    renderPage("c1");

    expect(await screen.findByRole("button", { name: "Wiederholen" })).toBeInTheDocument();
    await waitFor(() => expect(timerStatusListener).toHaveBeenLastCalledWith(
      expect.objectContaining({ detail: { completed: true } }),
    ));
    window.removeEventListener("exam-practice-timer-status", timerStatusListener);
  });

  it("switches the reading carousel before highlighting the selected wrong item", async () => {
    const secondItem = {
      id: 22,
      item_number: 2,
      item_text: "Situation zwei",
      correct_ad: { ad_key: "b" },
      explanation: "Erklärung zwei",
    };
    fetchReadingAdMatchingExerciseDetail.mockResolvedValue({
      ...detail,
      items: [...detail.items, secondItem],
    });
    fetchReadingAdMatchingItemStates.mockResolvedValue({
      results: [
        { item: 21, answer_payload: { selected_ad_key: "b" }, is_correct: false },
        { item: 22, answer_payload: { selected_ad_key: "a" }, is_correct: false },
      ],
    });
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "定位到错题 2" }));

    await waitFor(() => expect(document.getElementById("exercise-result-reading-ad-22"))
      .toHaveClass("exercise-result-target--highlighted"));
    expect(screen.getByText("Situation zwei")).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("lets C1 learners check with an unanswered question", async () => {
    fetchReadingAdMatchingExerciseDetail.mockResolvedValue({
      ...detail,
      exercise_base: { ...detail.exercise_base, level: "C1" },
      items: [
        ...detail.items,
        { ...detail.items[0], id: 22, item_number: 2, item_text: "Situation zwei" },
      ],
    });
    renderPage("c1");

    expect(await screen.findByText("Situation eins")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prüfen" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("未作答")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wiederholen" })).toBeInTheDocument();
  });

  it("shows the exercise title on the C1 detail page", async () => {
    fetchReadingAdMatchingExerciseDetail.mockResolvedValue({
      ...detail,
      exercise_base: { ...detail.exercise_base, level: "C1", title: "Studieren mal anders" },
    });
    renderPage("c1");

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Studieren mal anders");
    expect(screen.queryByRole("heading", { level: 1, name: "Übung ad-77" })).not.toBeInTheDocument();
  });

  it("uses the two-column article layout and allows the same paragraph for multiple C1 questions", async () => {
    fetchReadingAdMatchingExerciseDetail.mockResolvedValue({
      ...detail,
      exercise_base: { ...detail.exercise_base, level: "C1" },
      items: [
        ...detail.items,
        { ...detail.items[0], id: 22, item_number: 2, item_text: "Situation zwei" },
      ],
    });
    renderPage("c1");

    expect(await screen.findByText("Situation eins")).toBeInTheDocument();
    const workspace = document.querySelector(".reading-ad-workspace");
    expect(workspace).toHaveClass("reading-ad-workspace--c1");
    expect(workspace.querySelector(".reading-ad-carousel-controls")).not.toBeInTheDocument();
    expect(workspace.querySelector("[aria-label='Abschnitt A']")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lesetext" })).toBeInTheDocument();
    expect(screen.getByText("Aussage")).toBeInTheDocument();
    expect(workspace.querySelector(".reading-ad-carousel").compareDocumentPosition(
      workspace.querySelector(".reading-ad-pagination"),
    ) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(workspace.querySelector(".reading-ad-carousel").compareDocumentPosition(
      workspace.querySelector(".reading-ad-question-card"),
    ) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Situation zwei")).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("radio")[0]);
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(screen.getByText("Situation zwei")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("radio")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));

    await waitFor(() => expect(saveReadingAdMatchingItemState).toHaveBeenCalledTimes(2));
    expect(saveReadingAdMatchingItemState).toHaveBeenCalledWith(expect.objectContaining({
      item: 21,
      answer_payload: { selected_ad_key: "a" },
    }));
    expect(saveReadingAdMatchingItemState).toHaveBeenCalledWith(expect.objectContaining({
      item: 22,
      answer_payload: { selected_ad_key: "a" },
    }));
    expect(workspace.querySelector("[aria-label='Abschnitt A']")).not.toHaveClass("reading-ad-card--selected");
  });

  it("shows all seven C1 practice situations and labels only the version 2 backup", async () => {
    fetchReadingAdMatchingExerciseDetail.mockResolvedValue({
      ...detail,
      exercise_base: { ...detail.exercise_base, level: "C1" },
      items: Array.from({ length: 7 }, (_, index) => ({
        ...detail.items[0],
        id: 21 + index,
        item_number: index + 1,
        item_text: index === 6 ? "( Version2 ) Eine weitere Situation." : `Situation ${index + 1}`,
        is_version2: index === 6,
      })),
    });
    renderPage("c1");

    expect(await screen.findByText("Situation 1")).toBeInTheDocument();
    expect(document.querySelector(".reading-ad-question-card__progress")).toHaveTextContent("1 / 7");
    expect(screen.getAllByRole("button", { name: /^[1-7]$/ })).toHaveLength(7);
    expect(screen.queryByText("备用题 · Version 2")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "7" }));

    expect(screen.getByText("Eine weitere Situation.")).toBeInTheDocument();
    expect(screen.getByText("备用题 · Version 2")).toBeInTheDocument();
    expect(screen.queryByText(/\(\s*Version2\s*\)/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByRole("button", { name: "Wiederholen" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Wiederholen" }));
    expect(await screen.findByText("Situation 1")).toBeInTheDocument();
  });
});
