import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "../client";
import {
  fetchGuideDetail,
  fetchGuides,
  guideMatchesLevel,
  setGuideLiked,
} from "./guides.js";

vi.mock("../client", () => ({ apiFetch: vi.fn() }));

describe("exam preparation guide API", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("normalizes unpaginated and paginated guide lists", async () => {
    apiFetch.mockResolvedValueOnce([{ id: 1 }, { id: 2 }]);

    await expect(fetchGuides()).resolves.toEqual({
      results: [{ id: 1 }, { id: 2 }],
      count: 2,
    });
    expect(apiFetch).toHaveBeenLastCalledWith("/exam_preparation/guides/");

    apiFetch.mockResolvedValueOnce({ count: 8, next: null, results: [{ id: 8 }] });

    await expect(fetchGuides()).resolves.toEqual({
      count: 8,
      next: null,
      results: [{ id: 8 }],
    });
  });

  it("fetches a detail and toggles its like endpoint with the requested method", async () => {
    apiFetch.mockResolvedValue({ id: 7 });

    await fetchGuideDetail(7);
    await setGuideLiked(7, true);
    await setGuideLiked(7, false);

    expect(apiFetch).toHaveBeenNthCalledWith(1, "/exam_preparation/guides/7/");
    expect(apiFetch).toHaveBeenNthCalledWith(2, "/exam_preparation/guides/7/like/", { method: "POST" });
    expect(apiFetch).toHaveBeenNthCalledWith(3, "/exam_preparation/guides/7/like/", { method: "DELETE" });
  });

  it("deduplicates concurrent detail requests so StrictMode records one view", async () => {
    let resolveDetail;
    apiFetch.mockReturnValueOnce(new Promise((resolve) => {
      resolveDetail = resolve;
    }));

    const firstRequest = fetchGuideDetail(12);
    const repeatedRequest = fetchGuideDetail(12);

    expect(repeatedRequest).toBe(firstRequest);
    expect(apiFetch).toHaveBeenCalledTimes(1);

    resolveDetail({ id: 12, view_count: 1 });
    await firstRequest;

    apiFetch.mockResolvedValueOnce({ id: 12, view_count: 2 });
    await fetchGuideDetail(12);
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["B1", { exam_scopes: ["TELC B1"], badges: ["阅读技巧"] }, true],
    ["b1", { exam_scopes: ["TELC C1"], title: "Telc B1 Schreiben" }, false],
    ["B2", { exam_scopes: ["TELC B1"] }, false],
    ["B2", { exam_scopes: ["TELC B2"] }, true],
    ["C1", { exam_scopes: ["TELC C1"] }, true],
    ["c1", { exam_scopes: ["TELC B1"], title: "Telc C1 HS Lesen Teil 3" }, false],
    ["C1", { exam_scopes: [] }, false],
  ])("matches %s guides without confusing neighboring levels", (level, guide, expected) => {
    expect(guideMatchesLevel(guide, level)).toBe(expected);
  });

  it("matches Goethe B1 guides without leaking TELC B1 guides", () => {
    expect(guideMatchesLevel({ exam_scopes: ["GOETHE B1"], badges: ["Lesen"] }, "B1", "GOETHE")).toBe(true);
    expect(guideMatchesLevel({ exam_scopes: ["GOETHE B1"] }, "b1", "goethe")).toBe(true);
    expect(guideMatchesLevel({ exam_scopes: ["TELC B1"] }, "B1", "GOETHE")).toBe(false);
    expect(guideMatchesLevel({ exam_scopes: ["GOETHE B1"] }, "B1", "TELC")).toBe(false);
  });

  it("allows one guide in multiple explicit exam scopes", () => {
    const guide = {
      exam_scopes: ["TELC B1", "TELC C1"],
      badges: ["长难句", "阅读技巧", "语法拆解"],
    };

    expect(guideMatchesLevel(guide, "B1")).toBe(true);
    expect(guideMatchesLevel(guide, "C1")).toBe(true);
    expect(guideMatchesLevel(guide, "B2")).toBe(false);
  });
});
