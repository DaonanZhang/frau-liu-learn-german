import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { fetchWritingExercises } from "../api/exam_preparation/writingExercises.js";
import ExamPreparationWritingPage from "./ExamPreparationWritingPage.jsx";
import {
  writingCardContent,
  writingWordLimitLabel,
} from "./writingDisplay.js";

vi.mock("../api/exam_preparation/writingExercises.js", () => ({
  fetchWritingExercises: vi.fn(),
}));

vi.mock("../api/auth/useAuth.js", () => ({
  useAuth: () => ({ user: null }),
}));

describe("ExamPreparationWritingPage", () => {
  it("sorts completed writing exercises last and marks their cards", async () => {
    fetchWritingExercises.mockResolvedValue({
      results: [
        { id: 1, is_completed: true, exercise_base: { title: "Done" } },
        { id: 2, is_completed: false, exercise_base: { title: "Next" } },
      ],
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b1/schreiben"]}>
        <Routes>
          <Route path="/modules/exam-preparation/:level/schreiben" element={<ExamPreparationWritingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Next" });
    const cards = [...container.querySelectorAll(".writing-entry-card")];
    expect(cards.map((card) => card.querySelector("h2")?.textContent)).toEqual(["Next", "Done"]);
    expect(cards[1]).toHaveClass("writing-entry-card--completed");
    expect(cards[1]).toHaveTextContent("已完成");
    const toggle = screen.getByRole("button", { name: "仅看真题" });
    fireEvent.click(toggle);
    expect(screen.getByText("暂无真题")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByText("Next")).toBeInTheDocument();
  });

  it("uses the imported title and no article preview for TELC B2", () => {
    expect(writingCardContent({
      exercise_base: { title: "Hotelzimmer reklamieren", exam_type: "TELC", level: "B2" },
      request_text: "Langer Artikel",
    }, 0)).toEqual({ title: "Hotelzimmer reklamieren", preview: "" });
  });

  it("does not generate a numbered fallback title for TELC B2", () => {
    expect(writingCardContent({
      exercise_base: { title: "", exam_type: "TELC", level: "B2" },
      request_text: "Langer Artikel",
    }, 2)).toEqual({ title: "", preview: "" });
  });

  it("renders a B2 card with its imported title and without numbered or article copy", async () => {
    fetchWritingExercises.mockResolvedValue({
      count: 4,
      results: [{
        id: 122,
        exercise_base: {
          title: "Hotelzimmer reklamieren",
          exam_type: "TELC",
          level: "B2",
        },
        request_text: "Dieser Artikel darf nicht auf der Karte erscheinen.",
        time_limit_minutes: 30,
        words_limit: 150,
      }],
    });

    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b2/schreiben"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/schreiben"
            element={<ExamPreparationWritingPage />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Hotelzimmer reklamieren" })).toBeInTheDocument();
    expect(await screen.findByLabelText("4 道题目")).toBeInTheDocument();
    expect(screen.queryByText("写作练习 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Dieser Artikel darf nicht auf der Karte erscheinen.")).not.toBeInTheDocument();
  });

  it("falls back to the number of writing results when count is invalid", async () => {
    fetchWritingExercises.mockResolvedValue({ count: null, results: [{ id: 1 }, { id: 2 }] });

    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b1/schreiben"]}>
        <Routes>
          <Route path="/modules/exam-preparation/:level/schreiben" element={<ExamPreparationWritingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByLabelText("2 道题目")).toBeInTheDocument();
  });

  it("uses the imported title and no article preview for B1", () => {
    expect(writingCardContent({
      exercise_base: { title: "B1 title", exam_type: "TELC", level: "B1" },
      request_text: "Artikel",
    }, 1)).toEqual({ title: "B1 title", preview: "" });
  });

  it("labels the B2 writing target as a minimum", () => {
    expect(writingWordLimitLabel({
      exercise_base: { exam_type: "TELC", level: "B2" },
      words_limit: 150,
    })).toBe("最少 150 词");
  });

  it("keeps a Goethe word-limit sentence unchanged", () => {
    expect(writingWordLimitLabel({
      exercise_base: { exam_type: "GOETHE", level: "B1" },
      words_limit: "c.a. 80 Wörter",
    })).toBe("c.a. 80 Wörter");
  });

  it("loads Goethe B1 with its full scope and keeps Goethe links", async () => {
    fetchWritingExercises.mockResolvedValue({
      count: 1,
      results: [{
        id: 501,
        content: { writing_part: 2 },
        exercise_base: { title: "Umweltschutz", exam_type: "GOETHE", level: "B1" },
        time_limit_minutes: 25,
        words_limit: "c.a. 80 Wörter",
      }],
    });

    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/goethe/b1/schreiben/teil/2"]}>
        <Routes>
          <Route path="/modules/exam-preparation/:examType/:level/schreiben/teil/:writingPart" element={<ExamPreparationWritingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Umweltschutz" })).toBeInTheDocument();
    expect(screen.queryByText("仅看真题")).not.toBeInTheDocument();
    expect(fetchWritingExercises).toHaveBeenCalledWith({ examType: "GOETHE", level: "B1", levelPath: "b1" });
    expect(screen.getByText("Teil 2")).toBeInTheDocument();
    expect(screen.getByText("c.a. 80 Wörter")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Umweltschutz/ })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/schreiben/501",
    );
  });

  it("shows a three-card Teil router before Goethe B1 exercises", async () => {
    fetchWritingExercises.mockResolvedValue({
      count: 3,
      results: [
        { id: 501, content: { writing_part: 1 }, exercise_base: { title: "Private E-Mail", exam_type: "GOETHE", level: "B1" } },
        { id: 502, content: { writing_part: 2 }, exercise_base: { title: "Meinung", exam_type: "GOETHE", level: "B1" } },
        { id: 503, content: { writing_part: 3 }, exercise_base: { title: "Formelle E-Mail", exam_type: "GOETHE", level: "B1" } },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/goethe/b1/schreiben"]}>
        <Routes>
          <Route path="/modules/exam-preparation/:examType/:level/schreiben" element={<ExamPreparationWritingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("link", { name: /Teil 1/ })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/schreiben/teil/1",
    );
    expect(screen.getByRole("link", { name: /Teil 2/ })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/schreiben/teil/2",
    );
    expect(screen.getByRole("link", { name: /Teil 3/ })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/schreiben/teil/3",
    );
    expect(screen.queryByRole("heading", { name: "Private E-Mail" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Meinung" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Formelle E-Mail" })).not.toBeInTheDocument();
  });

  it("filters a Goethe writing Teil route to the selected part", async () => {
    fetchWritingExercises.mockResolvedValue({
      count: 3,
      results: [
        { id: 501, content: { writing_part: 1 }, exercise_base: { title: "Private E-Mail", exam_type: "GOETHE", level: "B1" } },
        { id: 502, content: { writing_part: 2 }, exercise_base: { title: "Meinung", exam_type: "GOETHE", level: "B1" } },
        { id: 503, content: { writing_part: 3 }, exercise_base: { title: "Formelle E-Mail", exam_type: "GOETHE", level: "B1" } },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/goethe/b1/schreiben/teil/2"]}>
        <Routes>
          <Route path="/modules/exam-preparation/:examType/:level/schreiben/teil/:writingPart" element={<ExamPreparationWritingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Meinung" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Private E-Mail" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Formelle E-Mail" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← 返回写作部分" })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/schreiben",
    );
    expect(screen.getByLabelText("1 道题目")).toBeInTheDocument();
  });

  it("keeps locked Goethe cards visible using unmasked Teil metadata", async () => {
    fetchWritingExercises.mockResolvedValue({
      count: 4,
      results: [
        { id: 501, writing_part: 2, content: { writing_part: 2 }, show_free_trial_badge: true, exercise_base: { title: "Thema 1", exam_type: "GOETHE", level: "B1" } },
        { id: 502, writing_part: 2, content: { writing_part: 2 }, show_free_trial_badge: true, exercise_base: { title: "Thema 2", exam_type: "GOETHE", level: "B1" } },
        { id: 503, writing_part: 2, content: { writing_part: 2 }, show_free_trial_badge: true, exercise_base: { title: "Thema 3", exam_type: "GOETHE", level: "B1" } },
        { id: 504, writing_part: 2, content: {}, is_locked: true, exercise_base: { title: "Thema 4", exam_type: "GOETHE", level: "B1" } },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/goethe/b1/schreiben/teil/2"]}>
        <Routes>
          <Route path="/modules/exam-preparation/:examType/:level/schreiben/teil/:writingPart" element={<ExamPreparationWritingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Thema 4" })).toBeInTheDocument();
    expect(screen.getAllByLabelText("免费试用")).toHaveLength(3);
    expect(screen.getByRole("button", { name: /Thema 4/ })).toHaveTextContent("购买后解锁");
    expect(screen.getByLabelText("4 道题目")).toBeInTheDocument();
  });
});
