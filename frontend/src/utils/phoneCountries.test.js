import { describe, expect, it } from "vitest";

import {
  COUNTRY_CODE_OPTIONS,
  getPhoneLengthRule,
  isValidPhoneLength,
} from "./phoneCountries.js";

describe("phone country rules", () => {
  it("includes Brazil with country code +55", () => {
    expect(COUNTRY_CODE_OPTIONS).toContainEqual(
      expect.objectContaining({ value: "+55", label: "🇧🇷 巴西 +55" })
    );
  });

  it.each([
    ["+86", 11, 11],
    ["+49", 10, 12],
    ["+43", 7, 14],
    ["+41", 9, 10],
    ["+852", 8, 8],
    ["+853", 8, 8],
    ["+886", 9, 10],
    ["+65", 8, 8],
    ["+81", 10, 11],
    ["+82", 9, 11],
    ["+44", 10, 11],
    ["+33", 9, 10],
    ["+1", 10, 11],
    ["+61", 9, 10],
    ["+55", 10, 12],
  ])("uses the supported phone length range for %s", (countryCode, minLength, maxLength) => {
    expect(getPhoneLengthRule(countryCode)).toEqual({ minLength, maxLength });
    expect(isValidPhoneLength("1".repeat(minLength), countryCode)).toBe(true);
    expect(isValidPhoneLength("1".repeat(maxLength), countryCode)).toBe(true);
    expect(isValidPhoneLength("1".repeat(minLength - 1), countryCode)).toBe(false);
    expect(isValidPhoneLength("1".repeat(maxLength + 1), countryCode)).toBe(false);
  });
});
