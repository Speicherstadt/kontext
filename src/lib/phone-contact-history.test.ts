import { expect, it } from "vitest";
import type { PhoneCall } from "./phone";
import { callsForContact } from "./phone";

it("ordnet abgeschlossene Anrufe über alle Rufnummern zu, neueste zuerst", () => {
  const contact = {
    phones: { work: { number: "07223 81234" }, mobile: { number: "0171 7654321" } },
  };
  const entry = (
    id: string,
    remote: string,
    startedAt: string,
    state: PhoneCall["state"] = "ended",
  ) => ({ id, remote, startedAt, state }) as PhoneCall;
  const calls = [
    entry("früher", "+49722381234", "2026-12-01T10:00:00Z"),
    entry("fremd", "+49722381235", "2026-12-02T10:00:00Z"),
    entry("mobil", "+491717654321", "2026-12-02T11:00:00Z"),
    entry("aktiv", "+49722381234", "2026-12-02T12:00:00Z", "talking"),
    entry("anonym", "", "2026-12-02T12:00:00Z"),
  ];
  expect(callsForContact(calls, contact).map(({ id }) => id)).toEqual(["mobil", "früher"]);
  expect(callsForContact(calls, {})).toEqual([]);
});
