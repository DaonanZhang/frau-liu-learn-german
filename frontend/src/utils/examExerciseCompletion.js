export function hasCompleteGradedAttempt(states, expectedCount) {
  if (!expectedCount) return false;
  return states.filter((state) => state?.is_correct !== null && state?.is_correct !== undefined).length === expectedCount;
}
