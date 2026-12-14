import { describe, expect, it } from "vitest";
import { parseSearch } from "@/lib/search-params";
import { mailSearchSchema } from "./search-params";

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
