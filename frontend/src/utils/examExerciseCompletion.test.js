import { describe, expect, it } from "vitest";

import { hasCompleteGradedAttempt } from "./examExerciseCompletion.js";

describe("hasCompleteGradedAttempt", () => {
  it("treats a checked unanswered item as graded", () => {
    expect(hasCompleteGradedAttempt([
      { item: 1, answer_payload: { selected_ad_key: "" }, is_correct: false },
    ], 1)).toBe(true);
  });

  it("does not treat favorite-only or partial state as completed", () => {
    expect(hasCompleteGradedAttempt([{ item: 1, is_correct: null }], 1)).toBe(false);
    expect(hasCompleteGradedAttempt([{ item: 1, is_correct: true }], 2)).toBe(false);
  });
});
