import { describe, expect, it } from "vitest";
import { parseSearch } from "@/lib/search-params";
import { composeSource, mailSearchSchema } from "./search-params";

describe("mailSearchSchema", () => {
  it("leaves out invalid values instead of failing", () => {
    const search = parseSearch(
      "?email=true&account=false&compose=antworten&emails=true&to=true&cc=true&subject=true" +
        "&body=true&shared=true&q=true&unread=ja&assigned=alle&scheduled=1&folders=nein",
    );
    expect(mailSearchSchema.parse(search)).toEqual({});
  });

  it("keeps the valid values next to an invalid one", () => {
    expect(mailSearchSchema.parse(parseSearch("?email=m1&compose=reply&unread=1"))).toEqual({
      email: "m1",
      compose: "reply",
    });
  });
});

describe("composeSource", () => {
  it("antwortet auf `source`, wenn gesetzt, und lässt die offene Mail gewählt", () => {
    expect(composeSource({ compose: "reply", email: "m1", source: "m3" })).toBe("m3");
    expect(composeSource({ compose: "forward", email: "m1" })).toBe("m1");
  });

  it("nimmt für einen Entwurf oder eine .eml immer die offene Mail, nie ein altes `source`", () => {
    expect(composeSource({ compose: "draft", email: "d1", source: "m3" })).toBe("d1");
    expect(composeSource({ compose: "forwardEml", email: "m1", source: "m3" })).toBe("m1");
  });

  it("hat für eine neue Mail keine", () => {
    expect(composeSource({ compose: "new", email: "m1", source: "m3" })).toBeUndefined();
  });
});
