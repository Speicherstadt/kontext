import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { expect, it } from "vitest";
import { asOf } from "./as-of";

const setup = (entries: [unknown[], number][]) => {
  const queryClient = new QueryClient();
  for (const [queryKey, updatedAt] of entries) {
    queryClient.setQueryData(queryKey, [], { updatedAt });
  }
  return queryClient;
};
const show = (queryClient: QueryClient, queryKey: unknown[]) =>
  new QueryObserver(queryClient, { queryKey, staleTime: Number.POSITIVE_INFINITY }).subscribe(
    () => undefined,
  );

it("nennt den ältesten Stand der Mails, die gerade zu sehen sind", () => {
  const list = ["me", "emails", { mailboxId: "in" }, false, []];
  const queryClient = setup([
    [list, 50],
    [["me", "email", "m1"], 30],
    [["me", "email", "m2"], 10],
  ]);
  show(queryClient, list);
  show(queryClient, ["me", "email", "m1"]);
  expect(asOf(queryClient, "/mail/me/inbox")).toBe(30);
});

it("nimmt je Kalender das neueste Fenster", () => {
  const queryClient = setup([
    [["me", "events", "c1", "device", "2026-12-23", "2027-01-07"], 10],
    [["me", "events", "c1", "device", "2026-12-24", "2027-01-08"], 40],
    [["me", "events", "c2", "device", "2026-12-24", "2027-01-08"], 45],
    [["me", "events", "c1", "2026-01-01", "2026-01-31"], 5],
  ]);
  expect(asOf(queryClient, "/calendar")).toBe(40);
});

it("nennt keinen, wo nichts auf dem Gerät liegt", () => {
  expect(asOf(setup([[["me", "emails", "x"], 1]]), "/tasks")).toBeNull();
  expect(asOf(setup([]), "/contacts")).toBeNull();
});
