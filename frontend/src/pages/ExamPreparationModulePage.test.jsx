import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ExamPreparationModulePage from "./ExamPreparationModulePage.jsx";
import { EXAM_PREPARATION_MODULE } from "./Homepage/homeShared.js";
import {
  activeMockExamKey,
  deleteSavedMockExam,
  fetchSavedMockExams,
} from "../api/exam_preparation/mockExams.js";
import { mockAnnotationScope } from "../utils/examTextAnnotations.js";
import Swal from "sweetalert2";

const examPreparationModuleCss = readFileSync(resolve("src/pages/ExamPreparationModulePage.css"), "utf8");

const authMocks = vi.hoisted(() => ({ useAuth: vi.fn() }));
const statisticsMocks = vi.hoisted(() => ({ useExamPreparationStatistics: vi.fn() }));

vi.mock("../api/auth/useAuth.js", () => ({ useAuth: authMocks.useAuth }));
vi.mock("../hooks/useExamPreparationStatistics.js", () => ({
  useExamPreparationStatistics: statisticsMocks.useExamPreparationStatistics,
}));
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));

function entitledUser(releaseAccess = true, telephone = "13800138000") {
  return {
    id: 7,
    telephone,
    release_access: releaseAccess,
    entitlements: [{
      status: "active",
      module: { key: "exam_preparation" },
      starts_at: "2026-01-01T00:00:00Z",
      expires_at: "2027-01-01T00:00:00Z",
    }],
  };
}

vi.mock("../api/exam_preparation/mockExams.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, fetchSavedMockExams: vi.fn(), deleteSavedMockExam: vi.fn() };
});

function LocationProbe() {
  return <div data-testid="location">{useLocation().pathname}{useLocation().search}</div>;
}

function renderPage(level = "b1") {
  return render(
    <MemoryRouter initialEntries={[`/modules/exam-preparation/${level}`]}>
      <Routes>
        <Route path="/modules/exam-preparation/:level" element={<><ExamPreparationModulePage /><LocationProbe /></>} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderGoethePage() {
  return render(
    <MemoryRouter initialEntries={["/modules/exam-preparation/goethe/b1"]}>
      <Routes>
        <Route path="/modules/exam-preparation/:examType/:level" element={<><ExamPreparationModulePage /><LocationProbe /></>} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderLevelSelection() {
  return render(
    <MemoryRouter initialEntries={["/modules/exam-preparation"]}>
      <Routes>
        <Route path="/modules/exam-preparation" element={<ExamPreparationModulePage />} />
        <Route path="/modules/exam-preparation/b2" element={<LocationProbe />} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("exam preparation mock exam entry", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    authMocks.useAuth.mockReturnValue({ user: entitledUser() });
    statisticsMocks.useExamPreparationStatistics.mockReturnValue(null);
    Swal.fire.mockReset();
    deleteSavedMockExam.mockReset();
    fetchSavedMockExams.mockResolvedValue({
      count: 4,
      next: "/exam_preparation/saved-mock-exams/?scope=active&page=2&page_size=3",
      previous: null,
      results: [
        { id: 31, exam_type: "telc", level: "B1", progress: { phase: "writing" }, updated_at: "2026-09-26T10:00:00Z" },
        { id: 30, exam_type: "telc", level: "B1", progress: { phase: "listening" }, updated_at: "2026-09-25T10:00:00Z" },
        { id: 29, exam_type: "telc", level: "B1", progress: { phase: "reading" }, updated_at: "2026-09-24T10:00:00Z" },
      ],
    });
  });

  it("shows three unfinished exams and a link to the full history", async () => {
    renderPage();

    const unfinished = await screen.findByLabelText("未完成的模拟考试");
    expect(within(unfinished).getAllByRole("article")).toHaveLength(3);
    expect(within(unfinished).getByRole("link", { name: "查看更多未完成考试" })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/telc/b1/mock-exams",
    );
    expect(fetchSavedMockExams).toHaveBeenCalledWith("active", 1, 3, { examType: "TELC", level: "B1", levelPath: "b1" });
  });

  it("filters active records and displays their persisted scope on the B2 home", async () => {
    fetchSavedMockExams.mockResolvedValue({
      count: 1,
      results: [{ id: 35, exam_type: "telc", level: "B1", progress: { phase: "reading" }, updated_at: "2026-09-24T10:00:00Z" }],
    });
    renderPage("b2");

    const unfinished = await screen.findByLabelText("未完成的模拟考试");
    expect(fetchSavedMockExams).toHaveBeenCalledWith("active", 1, 3, { examType: "TELC", level: "B2", levelPath: "b2" });
    expect(within(unfinished).getByText(/TELC B1/)).toBeInTheDocument();
    fireEvent.click(within(unfinished).getByRole("button", { name: "继续考试" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/modules/exam-preparation/telc/b1/mock-exam?attempt=35");
  });

  it("clears only the deleted attempt annotations after a successful delete", async () => {
    sessionStorage.setItem(mockAnnotationScope(31), JSON.stringify({ version: 1, regions: { question: [{ start: 0, end: 1, highlight: true }] } }));
    sessionStorage.setItem(mockAnnotationScope(32), JSON.stringify({ version: 1, regions: { question: [{ start: 0, end: 1, underline: true }] } }));
    sessionStorage.setItem("exam-annotations:v1:exercise:other:1", JSON.stringify({ version: 1, regions: {} }));
    deleteSavedMockExam.mockResolvedValue({});
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    renderPage();

    const unfinished = await screen.findByLabelText("未完成的模拟考试");
    fireEvent.click(within(unfinished).getAllByRole("button", { name: "删除" })[0]);

    await waitFor(() => expect(deleteSavedMockExam).toHaveBeenCalledWith(31));
    expect(sessionStorage.getItem(mockAnnotationScope(31))).toBeNull();
    expect(sessionStorage.getItem(mockAnnotationScope(32))).not.toBeNull();
    expect(sessionStorage.getItem("exam-annotations:v1:exercise:other:1")).not.toBeNull();
  });

  it("keeps annotations when deleting an attempt fails", async () => {
    const annotation = JSON.stringify({ version: 1, regions: { question: [{ start: 0, end: 1, highlight: true }] } });
    sessionStorage.setItem(mockAnnotationScope(31), annotation);
    deleteSavedMockExam.mockRejectedValue(new Error("delete failed"));
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    renderPage();

    const unfinished = await screen.findByLabelText("未完成的模拟考试");
    fireEvent.click(within(unfinished).getAllByRole("button", { name: "删除" })[0]);

    await waitFor(() => expect(deleteSavedMockExam).toHaveBeenCalledWith(31));
    expect(sessionStorage.getItem(mockAnnotationScope(31))).toBe(annotation);
  });

  it("keeps annotations and skips the API when deletion is cancelled", async () => {
    const annotation = JSON.stringify({ version: 1, regions: { question: [{ start: 0, end: 1, highlight: true }] } });
    sessionStorage.setItem(mockAnnotationScope(31), annotation);
    Swal.fire.mockResolvedValue({ isConfirmed: false });
    renderPage();

    const unfinished = await screen.findByLabelText("未完成的模拟考试");
    fireEvent.click(within(unfinished).getAllByRole("button", { name: "删除" })[0]);

    await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
    expect(deleteSavedMockExam).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(mockAnnotationScope(31))).toBe(annotation);
  });

  it("uses the same description as the homepage entry", () => {
    renderPage();

    expect(screen.getByText(EXAM_PREPARATION_MODULE.description)).toBeInTheDocument();
  });

  it("adds a continue button that opens the most recently updated attempt", async () => {
    renderPage();

    const entry = await screen.findByLabelText("笔试模拟考试");
    fireEvent.click(within(entry).getByRole("button", { name: "继续考试" }));

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent(
        "/modules/exam-preparation/telc/b1/mock-exam?attempt=31",
      );
    });
  });

  it("allows an entitled user to open mock exams regardless of release access", async () => {
    authMocks.useAuth.mockReturnValue({ user: entitledUser(false) });
    renderPage();

    const entry = screen.getByLabelText("笔试模拟考试");
    fireEvent.click(within(entry).getByRole("button", { name: "开始新考试" }));

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent("/modules/exam-preparation/telc/b1/mock-exam");
    });
    expect(fetchSavedMockExams).toHaveBeenCalledWith("active", 1, 3, { examType: "TELC", level: "B1", levelPath: "b1" });
  });

  it("clears only the abandoned active attempt annotations when starting a new exam", async () => {
    localStorage.setItem(activeMockExamKey(7), "31");
    sessionStorage.setItem(mockAnnotationScope(31), JSON.stringify({ version: 1, regions: {} }));
    sessionStorage.setItem(mockAnnotationScope(32), JSON.stringify({ version: 1, regions: {} }));
    sessionStorage.setItem("exam-annotations:v1:exercise:other:1", JSON.stringify({ version: 1, regions: {} }));
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "开始新考试" }));

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent("/modules/exam-preparation/telc/b1/mock-exam");
    });
    expect(sessionStorage.getItem(mockAnnotationScope(31))).toBeNull();
    expect(sessionStorage.getItem(mockAnnotationScope(32))).not.toBeNull();
    expect(sessionStorage.getItem("exam-annotations:v1:exercise:other:1")).not.toBeNull();
    expect(localStorage.getItem(activeMockExamKey(7))).toBeNull();
  });

  it("keeps active attempt annotations when continuing an exam", async () => {
    sessionStorage.setItem(mockAnnotationScope(31), JSON.stringify({ version: 1, regions: {} }));
    renderPage();

    const entry = await screen.findByLabelText("笔试模拟考试");
    fireEvent.click(within(entry).getByRole("button", { name: "继续考试" }));

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent("/modules/exam-preparation/telc/b1/mock-exam?attempt=31");
    });
    expect(sessionStorage.getItem(mockAnnotationScope(31))).not.toBeNull();
  });

  it("keeps annotations when starting a new exam without an active attempt id", async () => {
    sessionStorage.setItem(mockAnnotationScope(31), JSON.stringify({ version: 1, regions: {} }));
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "开始新考试" }));

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent("/modules/exam-preparation/telc/b1/mock-exam");
    });
    expect(sessionStorage.getItem(mockAnnotationScope(31))).not.toBeNull();
  });

  it("does not clear an active attempt when the mock exam is locked", async () => {
    authMocks.useAuth.mockReturnValue({ user: { id: 7, telephone: "13800138000", entitlements: [] } });
    const annotation = JSON.stringify({ version: 1, regions: {} });
    localStorage.setItem(activeMockExamKey(7), "31");
    sessionStorage.setItem(mockAnnotationScope(31), annotation);
    Swal.fire.mockResolvedValue({ isConfirmed: false });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: /购买以解锁/ }));

    expect(sessionStorage.getItem(mockAnnotationScope(31))).toBe(annotation);
    expect(localStorage.getItem(activeMockExamKey(7))).toBe("31");
  });

  it("includes the active level in the checkout return path", () => {
    renderPage("b2");

    expect(screen.getByRole("link", { name: "延长有效期" })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/purchase?return_to=%2Fmodules%2Fexam-preparation%2Fb2",
    );
  });

  it("keeps the active level when the locked mock exam opens checkout", async () => {
    authMocks.useAuth.mockReturnValue({ user: { id: 7, telephone: "13800138000", entitlements: [] } });
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    renderPage("b2");

    fireEvent.click(screen.getByRole("button", { name: /购买以解锁/ }));

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(
      "/modules/exam-preparation/purchase?return_to=%2Fmodules%2Fexam-preparation%2Fb2",
    ));
  });

  it("shows the question-bank search only to telephone 110", () => {
    authMocks.useAuth.mockReturnValue({ user: entitledUser(true, "110") });
    const { unmount } = renderPage();

    expect(screen.getByRole("heading", { name: "题库搜索" })).toBeInTheDocument();
    unmount();

    authMocks.useAuth.mockReturnValue({
      user: {
        ...entitledUser(true, "119"),
        is_staff: true,
        is_superuser: true,
      },
    });
    renderPage();

    expect(screen.queryByRole("heading", { name: "题库搜索" })).not.toBeInTheDocument();
  });
});

describe("exam preparation level entry", () => {
  it("does not expose the retired TELC-only development notice", () => {
    expect(EXAM_PREPARATION_MODULE).not.toHaveProperty("purchaseNotice");
    renderPage("b1");
    expect(document.querySelector(".exam-module-hero__notice")).not.toBeInTheDocument();
  });

  it("separates the Goethe mock-exam badge from its description", () => {
    expect(examPreparationModuleCss).toMatch(
      /\.exam-module-mock\.is-coming-soon\s+\.exam-module-card__badge\s*\{[^}]*margin-top:\s*0\.78rem;/,
    );
  });

  it("lays out four level cards across desktop, tablet, and mobile widths", () => {
    expect(examPreparationModuleCss).toMatch(/\.exam-level-selection__grid\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*16rem\)\);/);
    expect(examPreparationModuleCss).toMatch(/@media\s*\(max-width:\s*1100px\)[^{]*\{\s*\.exam-level-selection__grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*18rem\)\);/);
    expect(examPreparationModuleCss).toMatch(/@media\s*\(min-width:\s*761px\)\s*\{\s*\.exam-level-selection__title\s*\{\s*white-space:\s*nowrap;/);
    expect(examPreparationModuleCss).toMatch(/@media\s*\(max-width:\s*760px\)\s*\{\s*\.exam-level-selection__grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/);
    expect(examPreparationModuleCss).toMatch(/@media\s*\(max-width:\s*430px\)[^{]*\{[^}]*\.exam-level-selection__grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*18rem\);/s);
  });

  beforeEach(() => {
    authMocks.useAuth.mockReturnValue({ user: entitledUser(true, "13800138000") });
    statisticsMocks.useExamPreparationStatistics.mockReturnValue(null);
    Swal.fire.mockReset();
    fetchSavedMockExams.mockReset();
    fetchSavedMockExams.mockResolvedValue({ count: 0, next: null, previous: null, results: [] });
  });

  it("keeps the TELC B2 level card as a normal link", () => {
    renderLevelSelection();

    fireEvent.click(screen.getByRole("link", { name: /TELC B2/ }));

    expect(screen.getByTestId("location")).toHaveTextContent(/^\/modules\/exam-preparation\/b2$/);
    expect(Swal.fire).not.toHaveBeenCalled();
  });

  it("uses the TELC C1 HS module name while keeping B1 and B2 unchanged", () => {
    fetchSavedMockExams.mockClear();
    render(
      <MemoryRouter initialEntries={["/modules/exam-preparation"]}>
        <Routes><Route path="/modules/exam-preparation" element={<ExamPreparationModulePage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: /TELC B1/ })).toHaveAttribute("href", "/modules/exam-preparation/b1");
    expect(screen.getByRole("link", { name: /TELC B2/ })).toHaveAttribute("href", "/modules/exam-preparation/b2");
    expect(screen.getByRole("link", { name: /TELC C1 HS/ })).toHaveAttribute("href", "/modules/exam-preparation/c1");
    expect(screen.getByRole("link", { name: /Goethe B1/ })).toHaveAttribute("href", "/modules/exam-preparation/goethe/b1");
    expect(fetchSavedMockExams).not.toHaveBeenCalled();
  });

  it("centers the content in every exam level card", () => {
    renderLevelSelection();

    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(examPreparationModuleCss).toMatch(
      /\.exam-level-selection__card\s*\{[^}]*align-items:\s*center;[^}]*text-align:\s*center;/,
    );
  });

  it("opens only the developed Goethe B1 modules", () => {
    renderGoethePage();

    expect(screen.getByRole("heading", { name: "Goethe B1" })).toBeInTheDocument();
    const skills = screen.getByRole("region", { name: "专项入口列表" });
    expect(within(skills).getAllByRole("link")).toHaveLength(4);
    expect(within(skills).getByRole("link", { name: /备考建议/ })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/tips",
    );
    expect(within(skills).getByRole("link", { name: /Schreiben/ })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/schreiben",
    );
    expect(within(skills).getByRole("link", { name: /Lesen/ })).toHaveAttribute("href", "/modules/exam-preparation/goethe/b1/lesen");
    expect(within(skills).getByText("Sprachbausteine").closest("article")).toHaveTextContent("即将开放");
    expect(within(skills).getByRole("link", { name: /Sprechen/ })).toHaveAttribute("href", "/modules/exam-preparation/goethe/b1/sprechen");
    expect(within(skills).getAllByText("即将开放")).toHaveLength(2);
    expect(within(screen.getByLabelText("笔试模拟考试")).getByText("即将开放")).toBeInTheDocument();
    expect(within(screen.getByLabelText("笔试模拟考试")).queryByRole("button")).not.toBeInTheDocument();
    expect(fetchSavedMockExams).not.toHaveBeenCalled();
  });

  it("shows Goethe B1 statistics only for its open modules", () => {
    statisticsMocks.useExamPreparationStatistics.mockReturnValue({
      byExamType: {
        GOETHE: {
          B1: {
            module_count: 3,
            exercise_count: 68,
            guide_count: 0,
            skills: {
              READING: { type_count: 2, exercise_count: 20 },
              SPRACHBAUSTEIN: { type_count: 2, exercise_count: 10 },
              WRITING: { type_count: 3, exercise_count: 48 },
              SPEAKING: { type_count: 2, exercise_count: 0 },
            },
          },
        },
      },
    });

    const { unmount } = renderLevelSelection();
    expect(screen.getByRole("link", { name: /Goethe B1/ }).querySelector(".exam-preparation-count-meta"))
      .toHaveTextContent(/3 个模块\s*·\s*68 道题目/);
    unmount();

    renderGoethePage();
    const skills = screen.getByRole("region", { name: "专项入口列表" });
    expect(within(skills).getByRole("link", { name: /Schreiben/ }).querySelector(".exam-preparation-count-meta"))
      .toHaveTextContent(/3 种题型\s*·\s*48 道题目/);
    expect(within(skills).getByRole("link", { name: /Lesen/ }).querySelector(".exam-preparation-count-meta"))
      .toHaveTextContent(/2 种题型\s*·\s*20 道题目/);
    expect(within(skills).getByText("Sprachbausteine").closest("article")).not.toHaveTextContent("种题型");
    expect(within(skills).getByText("Sprachbausteine").closest("article")).not.toHaveTextContent("道题目");
    expect(within(skills).getByText("Hören").closest("article")).not.toHaveTextContent("种题型");
    expect(within(skills).getByText("Hören").closest("article")).not.toHaveTextContent("道题目");
  });

  it("shows dynamic statistics on all three level cards, including zero values", () => {
    statisticsMocks.useExamPreparationStatistics.mockReturnValue({
      B1: { module_count: 2, exercise_count: 7 },
      B2: { module_count: 0, exercise_count: 0 },
      C1: { module_count: 4, exercise_count: 19 },
    });
    renderLevelSelection();

    expect(screen.getByRole("link", { name: /TELC B1/ }).querySelector(".exam-preparation-count-meta")).toHaveTextContent(/2 个模块\s*·\s*7 道题目/);
    expect(screen.getByRole("link", { name: /TELC B2/ }).querySelector(".exam-preparation-count-meta")).toHaveTextContent(/0 个模块\s*·\s*0 道题目/);
    expect(screen.getByRole("link", { name: /TELC C1 HS/ }).querySelector(".exam-preparation-count-meta")).toHaveTextContent(/4 个模块\s*·\s*19 道题目/);
  });

  it("shows the TELC C1 HS module name on the C1 home", () => {
    renderPage("c1");

    expect(screen.getByRole("heading", { name: "TELC C1 HS" })).toBeInTheDocument();
  });

  it("shows guide and mapped skill statistics on the C1 home", async () => {
    statisticsMocks.useExamPreparationStatistics.mockReturnValue({
      C1: {
        guide_count: 3,
        skills: {
          LISTENING: { type_count: 1, exercise_count: 2 },
          READING: { type_count: 2, exercise_count: 4 },
          SPRACHBAUSTEIN: { type_count: 3, exercise_count: 6 },
          WRITING: { type_count: 0, exercise_count: 0 },
          SPEAKING: { type_count: 1, exercise_count: 5 },
        },
      },
    });
    renderPage("c1");
    await waitFor(() => expect(fetchSavedMockExams).toHaveBeenCalled());

    const skills = screen.getByRole("region", { name: "专项入口列表" });
    expect(within(skills).getByRole("link", { name: /备考建议/ })).toHaveTextContent("3 篇文章");
    [
      ["进入听力模块", "1 种题型 · 2 道题目"],
      ["进入阅读模块", "2 种题型 · 4 道题目"],
      ["进入 Sprachbausteine", "3 种题型 · 6 道题目"],
      ["进入 Schreiben", "0 种题型 · 0 道题目"],
      ["进入 Sprechen", "1 种题型 · 5 道题目"],
    ].forEach(([name, expected]) => {
      expect(within(skills).getByRole("link", { name: new RegExp(name) }).querySelector(".exam-preparation-count-meta")).toHaveTextContent(new RegExp(expected.replace(" · ", "\\s*·\\s*")));
    });
  });

  it("omits statistics when the statistics hook returns null", () => {
    statisticsMocks.useExamPreparationStatistics.mockReturnValue(null);
    const { unmount } = renderLevelSelection();
    expect(document.querySelectorAll(".exam-preparation-count-meta")).toHaveLength(0);
    unmount();

    renderPage("b1");
    expect(document.querySelectorAll(".exam-preparation-count-meta")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "← 返回级别选择" })).toHaveAttribute("href", "/modules/exam-preparation");
  });

  it.each(["b1", "b2", "c1"])("shows the tips entry for %s", (level) => {
    renderPage(level);
    const tips = screen.getByRole("link", { name: /备考建议/ });
    expect(tips).toHaveAttribute("href", `/modules/exam-preparation/${level}/tips`);
    expect(within(tips).getByRole("heading", { name: "备考建议" })).toBeInTheDocument();
    expect(within(tips).getByText("Unsere Tipps", { selector: ".exam-module-card__kicker" })).toBeInTheDocument();
  });

  it("links all seven C1 entries and opens the C1 mock exam", async () => {
    authMocks.useAuth.mockReturnValue({ user: entitledUser(true, "13800138000") });
    fetchSavedMockExams.mockResolvedValue({
      count: 1,
      results: [{ id: 41, exam_type: "telc", level: "C1", progress: { phase: "reading" }, updated_at: "2026-10-01T10:00:00Z" }],
    });
    renderPage("c1");
    await waitFor(() => expect(fetchSavedMockExams).toHaveBeenCalledWith(
      "active",
      1,
      3,
      { examType: "TELC", level: "C1", levelPath: "c1" },
    ));
    expect(await screen.findByLabelText("未完成的模拟考试")).toBeInTheDocument();
    expect(within(screen.getByLabelText("笔试模拟考试")).getByRole("button", { name: "继续考试" })).toBeInTheDocument();
    const skills = screen.getByRole("region", { name: "专项入口列表" });
    const tips = within(skills).getByRole("link", { name: /备考建议/ });
    expect(tips).toHaveAttribute("href", "/modules/exam-preparation/c1/tips");
    expect(within(skills).getAllByRole("link")).toHaveLength(7);
    expect(within(skills).getByRole("link", { name: /Wortschatz/ })).toHaveAttribute("href", "/modules/exam-preparation/c1/wortschatz");
    expect(within(skills).queryAllByRole("button")).toHaveLength(0);
    [
      ["Hören", "/modules/exam-preparation/c1/hoeren", "进入听力模块"],
      ["Lesen", "/modules/exam-preparation/c1/lesen", "进入阅读模块"],
      ["Sprachbausteine", "/modules/exam-preparation/c1/sprachbausteine/cloze-choice", "进入 Sprachbausteine"],
      ["Schreiben", "/modules/exam-preparation/c1/schreiben", "进入 Schreiben"],
      ["Sprechen", "/modules/exam-preparation/c1/sprechen", "进入 Sprechen"],
    ].forEach(([name, href, cta]) => {
      const link = within(skills).getByRole("link", { name: new RegExp(name) });
      expect(link).toHaveAttribute("href", href);
      expect(within(link).getByText(cta)).toBeInTheDocument();
    });
    const mockEntry = screen.getByLabelText("笔试模拟考试");
    fireEvent.click(within(mockEntry).getByRole("button", { name: "开始新考试" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/modules/exam-preparation/telc/c1/mock-exam");
    expect(Swal.fire).not.toHaveBeenCalled();
  });

  it.each(["b1", "b2"])("does not show Wortschatz on %s", (level) => {
    renderPage(level);
    expect(screen.queryByRole("link", { name: /Wortschatz/ })).not.toBeInTheDocument();
  });

  it("lets a non-entitled non-110 user navigate to a C1 skill and purchase mock exam access", async () => {
    authMocks.useAuth.mockReturnValue({ user: { id: 7, telephone: "13800138000", entitlements: [] } });
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    const { unmount } = renderPage("c1");
    const skills = screen.getByRole("region", { name: "专项入口列表" });
    const entry = within(skills).getByRole("link", { name: /进入听力模块/ });
    expect(entry).toHaveAttribute("href", "/modules/exam-preparation/c1/hoeren");
    fireEvent.click(entry);
    expect(screen.getByTestId("location")).toHaveTextContent("/modules/exam-preparation/c1/hoeren");
    expect(Swal.fire).not.toHaveBeenCalled();

    unmount();
    renderPage("c1");
    fireEvent.click(screen.getByRole("button", { name: /购买以解锁/ }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(
      "/modules/exam-preparation/purchase?return_to=%2Fmodules%2Fexam-preparation%2Fc1",
    ));
    expect(Swal.fire).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(Swal.fire.mock.calls[0][0])).toMatch(/购买备考季以解锁笔试模拟/);
    expect(fetchSavedMockExams).not.toHaveBeenCalled();
  });

  it("keeps the C1 mock exam behind the existing purchase lock", async () => {
    authMocks.useAuth.mockReturnValue({ user: { id: 7, telephone: "13800138000", entitlements: [] } });
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    renderPage("c1");

    fireEvent.click(screen.getByRole("button", { name: /购买以解锁/ }));

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(
      "/modules/exam-preparation/purchase?return_to=%2Fmodules%2Fexam-preparation%2Fc1",
    ));
    expect(fetchSavedMockExams).not.toHaveBeenCalled();
  });

  it("keeps the active level on skill links in the reused level home", () => {
    renderPage("b2");
    expect(screen.getByRole("link", { name: "← 返回级别选择" })).toHaveAttribute(
      "href",
      "/modules/exam-preparation",
    );
    expect(screen.getByRole("link", { name: /进入听力模块/ })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/b2/hoeren",
    );
    expect(screen.getByRole("heading", { name: "备考季 · B2" })).toBeInTheDocument();
  });

  it("describes the B2 speaking module as presentation training", () => {
    renderPage("b2");

    const speakingCard = screen.getByRole("link", { name: /进入 Sprechen/ });
    expect(within(speakingCard).getByText(
      "通过主题展示、主题讨论和共同策划三部分训练，在真实搭档任务中练习提问、表达观点、协商与达成一致。",
    )).toBeInTheDocument();
    expect(within(speakingCard).queryByText(/互相认识/)).not.toBeInTheDocument();
  });

  it("keeps the B1 speaking module description", () => {
    renderPage("b1");

    const speakingCard = screen.getByRole("link", { name: /进入 Sprechen/ });
    expect(within(speakingCard).getByText(
      "通过互相认识、主题讨论和共同策划三部分训练，在真实搭档任务中练习提问、表达观点、协商与达成一致。",
    )).toBeInTheDocument();
  });
});
