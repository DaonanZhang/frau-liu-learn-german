import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import ExerciseSelectionPage from "./ExerciseSelectionPage.jsx";

vi.mock("../api/auth/useAuth.js", () => ({
  useAuth: () => ({ user: null }),
}));

describe("ExerciseSelectionPage", () => {
  it("passes the Goethe B1 route scope to a reused exercise selection page", async () => {
    const fetchExercises = vi.fn().mockResolvedValue({ results: [] });

    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/goethe/b1/sprechen/teil-1"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:examType/:level/sprechen/teil-1"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/goethe/b1"
                backLabel="Zurück"
                eyebrow="Sprechen"
                title="Teil 1"
                description="Beschreibung"
                fetchExercises={fetchExercises}
                buildExerciseHref={(exercise) => `/exercise/${exercise.id}`}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Zurzeit sind keine Aufgaben verfügbar.")).toBeInTheDocument();
    expect(fetchExercises).toHaveBeenCalledWith({ examType: "GOETHE", level: "B1", levelPath: "b1" });
  });

  it("hides the real-exam badge for Goethe while keeping it for TELC", async () => {
    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b1/schreiben"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/schreiben"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/b1"
                backLabel="Zurück"
                eyebrow="Schreiben"
                title="Aufgaben"
                description="Beschreibung"
                fetchExercises={vi.fn().mockResolvedValue({ results: [
                  { id: 1, exercise_base: { title: "Goethe", exam_type: "GOETHE", is_real_exam: true } },
                  { id: 3, exercise_base: { title: "Practice", is_real_exam: false } },
                  { id: 2, exercise_base: { title: "TELC", exam_type: "TELC", is_real_exam: true } },
                ] })}
                buildExerciseHref={(exercise) => `/exercise/${exercise.id}`}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    const goetheCard = (await screen.findByRole("heading", { name: "Goethe" })).closest(".exercise-selection-card");
    const telcCard = screen.getByRole("heading", { name: "TELC" }).closest(".exercise-selection-card");
    expect(goetheCard).not.toHaveTextContent("真题");
    expect(telcCard).toHaveTextContent("真题");

    const toggle = screen.getByRole("button", { name: "仅看真题", pressed: false });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Practice")).not.toBeInTheDocument();
    expect(goetheCard).toBeInTheDocument();
    expect(telcCard).toHaveTextContent("#3");
    fireEvent.click(toggle);
    expect(screen.getByText("Practice")).toBeInTheDocument();
  });

  it("sorts completed exercises behind unfinished exercises and marks their cards", async () => {
    const results = [
      { id: 1, is_completed: true, exercise_base: { title: "Done" } },
      { id: 2, is_completed: false, exercise_base: { title: "Next" } },
      { id: 3, is_completed: true, exercise_base: { title: "Also done" } },
    ];

    const { container } = render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b1/lesen/understanding"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/lesen/understanding"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/b1/lesen"
                backLabel="Zurück"
                eyebrow="Lesen"
                title="Teil 2"
                description="Beschreibung"
                fetchExercises={vi.fn().mockResolvedValue({ results })}
                buildExerciseHref={(exercise) => `/exercise/${exercise.id}`}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Next" });
    const cards = [...container.querySelectorAll(".exercise-selection-card")];
    expect(cards.map((card) => card.querySelector("h2")?.textContent)).toEqual(["Next", "Done", "Also done"]);
    expect(cards[0]).not.toHaveClass("exercise-selection-card--completed");
    expect(cards[1]).toHaveClass("exercise-selection-card--completed");
    expect(cards[2]).toHaveClass("exercise-selection-card--completed");
    expect(cards[1]).toHaveTextContent("已完成");
    expect(cards[2]).toHaveTextContent("已完成");
  });

  it.each([
    ["试用", [false, false, true, true, true, false], ["1", "2", "6", "3", "4", "5"]],
    ["已解锁", [false, false, false, false, false, false], ["1", "2", "3", "4", "5", "6"]],
  ])("按预期排列%s题目", async (_state, lockedStates, expectedOrder) => {
    const results = lockedStates.map((isLocked, index) => ({
      id: index + 1,
      is_locked: isLocked,
      exercise_base: { external_id: String(index + 1) },
    }));

    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b2/lesen/understanding"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/lesen/understanding"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/b2/lesen"
                backLabel="Zurück"
                eyebrow="Lesen"
                title="Teil 2"
                description="Beschreibung"
                fetchExercises={vi.fn().mockResolvedValue({ results })}
                buildExerciseHref={(exercise) => `/exercise/${exercise.id}`}
                buildCardTitle={(exercise) => exercise.exercise_base.external_id}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    const cardTitles = await screen.findAllByRole("heading", { level: 2 });
    expect(cardTitles.map((heading) => heading.textContent)).toEqual(expectedOrder);
  });

  it("shows unlocked C1 ad-matching titles first, then sorts each group by external id", async () => {
    const results = [
      { id: 90, is_locked: false, exercise_base: { title: "002", external_id: "2" } },
      { id: 10, is_locked: false, exercise_base: { title: "001", external_id: "1" } },
      { id: 20, is_locked: false, exercise_base: { title: "004", external_id: "4" } },
      { id: 15, is_locked: true, exercise_base: { title: "003", external_id: "3" } },
      { id: 30, is_locked: true, exercise_base: { title: "005", external_id: "5" } },
    ];

    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/c1/lesen/ad-matching"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/lesen/ad-matching"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/c1/lesen"
                backLabel="Zurück"
                eyebrow="Lesen"
                title="Teil 3"
                description="Beschreibung"
                fetchExercises={vi.fn().mockResolvedValue({ results })}
                buildExerciseHref={(exercise) => `/exercise/${exercise.id}`}
                buildCardTitle={(exercise, _index, scope) => scope?.level === "C1"
                  ? exercise.exercise_base.title
                  : `Übung ${exercise.exercise_base.external_id}`}
                sortByExternalId={(scope) => scope.level === "C1"}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    const cardTitles = await screen.findAllByRole("heading", { level: 2 });
    expect(cardTitles.map((heading) => heading.textContent)).toEqual([
      "001",
      "002",
      "004",
      "003",
      "005",
    ]);
  });

  it("keeps B2 ad-matching titles as Übung external_id", async () => {
    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b2/lesen/ad-matching"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/lesen/ad-matching"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/b2/lesen"
                backLabel="Zurück"
                eyebrow="Lesen"
                title="Teil 3"
                description="Beschreibung"
                fetchExercises={vi.fn().mockResolvedValue({ results: [
                  { id: 8, exercise_base: { title: "Änderung", external_id: "23" } },
                ] })}
                buildExerciseHref={(exercise) => `/exercise/${exercise.id}`}
                buildCardTitle={(exercise, _index, scope) => scope?.level === "C1"
                  ? exercise.exercise_base.title
                  : `Übung ${exercise.exercise_base.external_id}`}
                sortByExternalId={(scope) => scope.level === "C1"}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { level: 2 })).toHaveTextContent("Übung 23");
  });

  it("resolves a scoped description from the active exam level", async () => {
    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b2/sprechen/teil-1"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/sprechen/teil-1"
            element={(
              <ExerciseSelectionPage
                backTo={(scope) => `/modules/exam-preparation/${scope.levelPath}/sprechen`}
                backLabel="Zurück"
                eyebrow="Sprechen"
                title="Teil 1"
                description={(scope) => `Präsentation ${scope.level}`}
                fetchExercises={vi.fn().mockResolvedValue({ results: [] })}
                buildExerciseHref={() => "/exercise/1"}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Präsentation B2")).toBeInTheDocument();
  });

  it("resolves the corrected C1 ad-matching heading while keeping the B2 part number", async () => {
    const view = (level) => render(
      <MemoryRouter initialEntries={[`/modules/exam-preparation/${level}/lesen/ad-matching`]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/lesen/ad-matching"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/lesen"
                backLabel="Zurück"
                eyebrow="Lesen"
                title={(scope) => scope.level === "C1" ? "Teil 2" : "Teil 3"}
                description={(scope) => scope.level === "C1" ? "A–E 段落匹配" : "B2 Anzeigen"}
                fetchExercises={vi.fn().mockResolvedValue({ results: [] })}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    const c1 = view("c1");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Teil 2");
    expect(screen.getByText("A–E 段落匹配")).toBeInTheDocument();
    c1.unmount();

    view("b2");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Teil 3");
    expect(screen.getByText("B2 Anzeigen")).toBeInTheDocument();
  });

  it("resolves card copy from the active exam level", async () => {
    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b2/hoeren/short-text-once"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/hoeren/short-text-once"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/b2/hoeren"
                backLabel="Zurück"
                eyebrow="Hören"
                title="Teil 2"
                description="Beschreibung"
                fetchExercises={vi.fn().mockResolvedValue({
                  results: [{ id: 1, exercise_base: { title: "Interview" } }],
                })}
                buildExerciseHref={() => "/exercise/1"}
                cardDescription={(scope) => `${scope.level}: nur einmal hören`}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("B2: nur einmal hören")).toBeInTheDocument();
  });

  it("shows the API count below the hero description", async () => {
    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b1/lesen/understanding"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/lesen/understanding"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/b1/lesen"
                backLabel="Zurück"
                eyebrow="Lesen"
                title="Teil 2"
                description="Beschreibung"
                fetchExercises={vi.fn().mockResolvedValue({ count: 17, results: [{ id: 1 }] })}
                buildExerciseHref={() => "/exercise/1"}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByLabelText("17 道题目")).toBeInTheDocument();
  });

  it.each([
    ["falls back to the result count", { results: [{ id: 1 }, { id: 2 }] }, "2 道题目"],
    ["shows zero for an empty list", { count: "invalid", results: [] }, "0 道题目"],
  ])("%s", async (_name, response, expectedCount) => {
    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation/b1/lesen/understanding"]}>
        <Routes>
          <Route
            path="/modules/exam-preparation/:level/lesen/understanding"
            element={(
              <ExerciseSelectionPage
                backTo="/modules/exam-preparation/b1/lesen"
                backLabel="Zurück"
                eyebrow="Lesen"
                title="Teil 2"
                description="Beschreibung"
                fetchExercises={vi.fn().mockResolvedValue(response)}
                buildExerciseHref={() => "/exercise/1"}
              />
            )}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByLabelText(expectedCount)).toBeInTheDocument();
  });
});
