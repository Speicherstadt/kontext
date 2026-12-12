// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseEvents } from "./jmap";

// Nach dem HTML Living Standard (Server-sent events, „Interpreting an event stream“): ohne Feld
// `event` heißt das Ereignis „message“, ein späteres `event` gilt, `data`-Zeilen verbindet "\n".
describe("parseEvents", () => {
  it("names an event without its own type message, the last type counts", () => {
    const { events, rest } = parseEvents("data: a\n\nevent: ping\nevent: state\ndata: b\n\n");
    expect(events).toEqual([
      { type: "message", data: "a" },
      { type: "state", data: "b" },
    ]);
    expect(rest).toBe("");
  });

  it("joins the data lines of one event, also with CRLF line ends", () => {
    const { events } = parseEvents("event: state\r\ndata: eins\r\ndata: zwei\r\n\r\n");
    expect(events).toEqual([{ type: "state", data: "eins\nzwei" }]);
  });
});
