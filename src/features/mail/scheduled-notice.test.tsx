import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HeldMail } from "@/jmap/submissions";
import { ScheduledNotice } from "./scheduled-notice";

const stub = vi.hoisted(() => ({
  held: [] as unknown[],
  times: new Map<string, string>(),
  refused: false,
}));
vi.mock("@/features/notifications/feed", () => ({
  useNow: () => new Date("2026-12-24T10:00:00Z"),
}));
vi.mock("./queries", () => ({
  useHeldMails: () => stub.held,
  useHeldRefused: () => stub.refused,
  useMailboxes: () => ({
    data: [
      { id: "plan", role: "scheduled" },
      { id: "drafts", role: "drafts" },
    ],
  }),
}));
vi.mock("./take-back", () => ({ useTakeBack: () => vi.fn() }));
vi.mock("../scheduled/queries", () => ({
  useSendTimes: (ids: string[]) => (ids.length ? stub.times : new Map()),
}));

const sendAt = "2026-12-28T07:00:00Z";
beforeEach(() => {
  stub.held = [];
  stub.refused = false;
  stub.times = new Map([["info/m1", sendAt]]);
});
afterEach(cleanup);

const show = (folder: string, keywords = {}) => {
  const email = { id: "m1", mailboxIds: { [folder]: true }, keywords };
  return render(<ScheduledNotice accountId="info" email={email} />);
};

it("nennt Mitgliedern die Zeit und bietet „Nicht senden“", () => {
  stub.held = [{ emailId: "m1", submissionId: "s", sendAt } as HeldMail];
  show("plan");
  expect(screen.getByText(/^Wird .* 08:00 gesendet/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Nicht senden" })).toBeTruthy();
});

it("nennt die Zeit auch, wer den Versand nicht sehen darf, ohne „Nicht senden“ und mit Grund", () => {
  stub.refused = true;
  show("plan");
  expect(screen.getByText(/^Wird .* 08:00 gesendet/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText(/wer aus diesem Postfach senden darf/)).toBeTruthy();
});

it("sagt bei der Kopie im eigenen Postfach, wo sich der Versand stoppen lässt", () => {
  show("plan", { "$kontext-copy-info-m7": true });
  expect(screen.getByText(/Kopie einer geplanten Mail/)).toBeTruthy();
});

it("schweigt bei einer zurückgeholten Mail, deren alte Zeit noch gespeichert ist", () => {
  const { container } = show("drafts");
  expect(container.textContent).toBe("");
});

it("erkennt die Mail wieder, wenn ihre Unterhaltung zusammengelegt wurde", () => {
  // Stalwart gab ihr eine neue Kennung, der Versand und die gemerkte Zeit haben die alte.
  stub.held = [{ emailId: "caaaaaar", submissionId: "s", sendAt } as HeldMail];
  const email = { id: "buaaaaar", mailboxIds: { plan: true }, keywords: {} };
  render(<ScheduledNotice accountId="info" email={email} />);
  expect(screen.getByText(/^Wird .* 08:00 gesendet/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Nicht senden" })).toBeTruthy();
});
