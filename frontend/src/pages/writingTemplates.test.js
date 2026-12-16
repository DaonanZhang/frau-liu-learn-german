import { describe, expect, it } from "vitest";

import { resolveWritingTemplate } from "./writingTemplates.js";

describe("writing template registry", () => {
  it.each([
    ["TELC", "B1", undefined, "email"],
    ["TELC", "B2", undefined, "announcement"],
    ["TELC", "C1", undefined, "quotes"],
    ["Goethe", "B1", 1, "goethe-informal-email"],
    ["GOETHE", "b1", 2, "goethe-guestbook"],
    ["goethe", "B1", 3, "goethe-formal-email"],
  ])("resolves %s %s part %s to %s", (examType, level, writingPart, key) => {
    expect(resolveWritingTemplate({
      exercise_base: { exam_type: examType, level },
      content: writingPart ? { writing_part: writingPart } : {},
    }).key).toBe(key);
  });

  it("rejects an unmapped writing scope instead of silently choosing a layout", () => {
    expect(() => resolveWritingTemplate({
      exercise_base: { exam_type: "GOETHE", level: "B2" },
      content: {},
    })).toThrow("Unsupported writing template: GOETHE:B2:NaN");
  });
});
