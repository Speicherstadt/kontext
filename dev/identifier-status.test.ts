import { describe, expect, it } from "vitest";
import { parseAllowed } from "./identifier-status";

describe("parseAllowed", () => {
  it("reads code points and ranges marked Allowed, without what Chromium takes out", () => {
    const allowed = parseAllowed(
      [
        "# IdentifierStatus.txt",
        "0061..0063    ; Allowed    # 1.1    [3] LATIN SMALL LETTER A..LATIN SMALL LETTER C",
        "00E4          ; Allowed    # 1.1        LATIN SMALL LETTER A WITH DIAERESIS",
        "0138          ; Allowed    # 1.1        LATIN SMALL LETTER KRA",
        "1E9E          ; Allowed    # 5.1        LATIN CAPITAL LETTER SHARP S",
        "1E0C..1E0D    ; Allowed    # 1.1    [2] LATIN CAPITAL LETTER D WITH DOT BELOW..",
        "0251          ; Restricted # 1.1        LATIN SMALL LETTER ALPHA",
      ].join("\n"),
    );
    // U+0138 and Latin Extended Additional up to U+1E9B: SetAllowedUnicodeSet in Chromium.
    expect([...allowed].sort((a, b) => a - b)).toEqual([0x61, 0x62, 0x63, 0xe4, 0x1e9e]);
  });
});
