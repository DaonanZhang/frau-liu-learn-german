import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchGuideDetail,
  fetchGuides,
  guideMatchesLevel,
  setGuideLiked,
} from "../api/exam_preparation/guides.js";
import ExamPreparationGuideDetailPage from "./ExamPreparationGuideDetailPage.jsx";

vi.mock("../api/exam_preparation/guides.js", () => ({
  fetchGuideDetail: vi.fn(),
  fetchGuides: vi.fn(),
  guideMatchesLevel: vi.fn((item, level, examType = "TELC") => (
    item?.exam_scopes || []
  ).some((scope) => scope.toUpperCase() === `${examType} ${level}`.toUpperCase())),
  setGuideLiked: vi.fn(),
}));

const guide = {
  id: 3,
  title: "Telc B1 Lesen Teil 3",
  summary: "用硬性条件快速匹配广告。",
  author: "Frau Liu",
  cover_url: "/resources/ExamPreparation/exam_preparation_guide/Telc_B1_Lesen_Teil_3.png",
  badges: ["阅读技巧", "Lesen", "Teil 3"],
  exam_scopes: ["TELC B1"],
  body_markdown: [
    "## 核心方法",
    "",
    "请记住 **同义改写**，不要只找原词。",
    "",
    "| 项目 | 内容 |",
    "| --- | --- |",
    "| 题型 | 匹配 |",
  ].join("\n"),
  view_count: 28,
  like_count: 6,
  is_liked: false,
  published_at: "2026-10-29T08:30:00Z",
};

function renderPage(level = "b1", guideId = "3", examType = "") {
  const prefix = examType ? `${examType}/` : "";
  return render(
    <MemoryRouter initialEntries={[`/modules/exam-preparation/${prefix}${level}/tips/${guideId}`]}>
      <Routes>
        <Route
          path="/modules/exam-preparation/:level/tips/:guideId"
          element={<ExamPreparationGuideDetailPage />}
        />
        <Route
          path="/modules/exam-preparation/:examType/:level/tips/:guideId"
          element={<ExamPreparationGuideDetailPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ExamPreparationGuideDetailPage", () => {
  beforeEach(() => {
    fetchGuideDetail.mockReset();
    fetchGuides.mockReset();
    setGuideLiked.mockReset();
    guideMatchesLevel.mockClear();
    fetchGuideDetail.mockResolvedValue(guide);
    fetchGuides.mockResolvedValue({ results: [] });
    Object.defineProperty(window, "scrollTo", { configurable: true, value: vi.fn() });
  });

  it("retrieves the guide once and renders its cover, summary, Markdown body, and updated counters", async () => {
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("攻略加载中");
    expect(await screen.findByRole("heading", { name: guide.title, level: 1 })).toBeInTheDocument();
    expect(fetchGuideDetail).toHaveBeenCalledTimes(1);
    expect(fetchGuideDetail).toHaveBeenCalledWith("3");
    expect(screen.getByRole("img", { name: `${guide.title} 封面` })).toHaveAttribute("src", guide.cover_url);
    expect(screen.getByText(guide.summary)).toBeInTheDocument();
    expect(screen.getByText("Frau Liu")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "核心方法", level: 2 })).toBeInTheDocument();
    expect(screen.getByText("同义改写").tagName).toBe("STRONG");
    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "项目" })).toBeInTheDocument();
    expect(within(table).getByRole("cell", { name: "匹配" })).toBeInTheDocument();
    expect(screen.getByLabelText("观看 28 次")).toBeInTheDocument();
    expect(screen.getByLabelText("6 个赞")).toBeInTheDocument();
  });

  it.each([
    {
      level: "b2",
      title: "TELC B2 Sprechen",
      badges: ["Sprechen"],
      examScopes: ["TELC B2"],
      bvid: "BV1amsg67E5w",
    },
    {
      level: "c1",
      title: "TELC C1 HS Sprechen",
      badges: ["Sprechen"],
      examScopes: ["TELC C1"],
      bvid: "BV18Dsg6LEeR",
    },
  ])("embeds the $title Bilibili player", async ({ level, title, badges, examScopes, bvid }) => {
    fetchGuideDetail.mockResolvedValue({ ...guide, title, badges, exam_scopes: examScopes });

    renderPage(level);

    const player = await screen.findByTitle(`${title} 视频`);
    expect(player).toHaveAttribute("src", expect.stringContaining(`bvid=${bvid}`));
    expect(player).toHaveAttribute("allowFullScreen");
  });

  it("does not embed a player in other guides", async () => {
    renderPage();

    await screen.findByRole("heading", { name: guide.title, level: 1 });
    expect(screen.queryByTitle(/视频$/)).not.toBeInTheDocument();
  });

  it("shows only other guides in the current level with links under the current level path", async () => {
    fetchGuides.mockResolvedValue({
      results: [
        { id: "3", title: "Same guide", exam_scopes: ["TELC B1"] },
        { id: 8, title: "TELC B2 Lesen", exam_scopes: ["TELC B2"] },
        { id: 9, title: "TELC B1 Hören", exam_scopes: ["TELC B1"] },
      ],
    });
    renderPage();

    const section = await screen.findByRole("navigation", { name: "其他备考攻略" });
    expect(within(section).getByRole("link", { name: "TELC B1 Hören" })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/b1/tips/9",
    );
    expect(within(section).queryByText("Same guide")).not.toBeInTheDocument();
    expect(within(section).queryByText("TELC B2 Lesen")).not.toBeInTheDocument();
  });

  it("keeps Goethe related and back links inside the Goethe B1 guide route", async () => {
    const goetheGuide = { ...guide, id: 11, title: "Goethe B1 Lesen", exam_scopes: ["GOETHE B1"] };
    fetchGuideDetail.mockResolvedValue(goetheGuide);
    fetchGuides.mockResolvedValue({
      results: [
        goetheGuide,
        { ...goetheGuide, id: 12, title: "Goethe B1 Hören" },
        { ...guide, id: 13, title: "TELC B1 Hören", exam_scopes: ["TELC B1"] },
      ],
    });

    renderPage("b1", "11", "goethe");

    expect(await screen.findByRole("link", { name: "← 返回 Goethe B1 攻略" })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/tips",
    );
    expect(screen.getByRole("link", { name: "Goethe B1 Hören" })).toHaveAttribute(
      "href",
      "/modules/exam-preparation/goethe/b1/tips/12",
    );
    expect(screen.queryByText("TELC B1 Hören")).not.toBeInTheDocument();
  });

  it("returns to the top when opening another guide", async () => {
    fetchGuides.mockResolvedValue({
      results: [{ id: 9, title: "TELC B1 Hören", exam_scopes: ["TELC B1"] }],
    });
    fetchGuideDetail
      .mockResolvedValueOnce(guide)
      .mockResolvedValueOnce({ ...guide, id: 9, title: "TELC B1 Hören" });
    renderPage();

    await screen.findByRole("link", { name: "TELC B1 Hören" });
    window.scrollTo.mockClear();
    fireEvent.click(await screen.findByRole("link", { name: "TELC B1 Hören" }));

    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(await screen.findByRole("heading", { name: "TELC B1 Hören", level: 1 })).toBeInTheDocument();
    expect(fetchGuideDetail).toHaveBeenLastCalledWith("9");
  });

  it("keeps the article available when the related guide request fails", async () => {
    fetchGuides.mockRejectedValue(new Error("offline"));
    renderPage();

    expect(await screen.findByRole("heading", { name: guide.title, level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "其他备考攻略" })).not.toBeInTheDocument();
  });

  it("hides the related section when there are no other guides", async () => {
    fetchGuides.mockResolvedValue({ results: [{ ...guide, id: "3" }] });
    renderPage();

    await screen.findByRole("heading", { name: guide.title, level: 1 });
    expect(screen.queryByRole("navigation", { name: "其他备考攻略" })).not.toBeInTheDocument();
  });

  it("optimistically adds a like with feedback animation and removes it without animation", async () => {
    setGuideLiked
      .mockResolvedValueOnce({ ...guide, like_count: 7, is_liked: true })
      .mockResolvedValueOnce({ ...guide, like_count: 6, is_liked: false });
    renderPage();

    const likeButton = await screen.findByRole("button", { name: "点赞" });
    fireEvent.click(likeButton);

    await waitFor(() => expect(setGuideLiked).toHaveBeenCalledWith(3, true));
    expect(likeButton).toHaveAttribute("aria-pressed", "true");
    expect(likeButton).toHaveClass("is-celebrating");
    expect(screen.getByLabelText("7 个赞")).toBeInTheDocument();
    await waitFor(() => expect(likeButton).not.toBeDisabled());

    fireEvent.click(likeButton);

    await waitFor(() => expect(setGuideLiked).toHaveBeenLastCalledWith(3, false));
    expect(likeButton).toHaveAttribute("aria-pressed", "false");
    expect(likeButton).not.toHaveClass("is-celebrating");
    expect(screen.getByLabelText("6 个赞")).toBeInTheDocument();
  });

  it("rolls back an optimistic like when the request fails", async () => {
    setGuideLiked.mockRejectedValue(new Error("offline"));
    renderPage();

    const likeButton = await screen.findByRole("button", { name: "点赞" });
    fireEvent.click(likeButton);

    expect(await screen.findByRole("alert")).toHaveTextContent("点赞失败");
    expect(likeButton).toHaveAttribute("aria-pressed", "false");
    expect(likeButton).not.toHaveClass("is-celebrating");
    expect(screen.getByLabelText("6 个赞")).toBeInTheDocument();
  });

  it("keeps like failure feedback in the visible footer flow on desktop", () => {
    const css = readFileSync(resolve("src/pages/ExamPreparationGuideDetailPage.css"), "utf8");
    const errorRule = css.match(/\.exam-guide-detail__like-error\s*\{[^}]+\}/)?.[0] || "";

    expect(errorRule).toContain("position: static");
    expect(errorRule).not.toContain("bottom: -");
  });
});
