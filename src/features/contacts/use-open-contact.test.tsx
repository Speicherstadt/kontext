import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useOpenContact } from "./use-open-contact";

const stub = vi.hoisted(() => ({
  navigate: vi.fn(),
  restored: true,
  loaded: {} as Record<string, unknown>,
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => stub.navigate,
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { state: { restored: stub.restored }, search: {} } }),
}));
vi.mock("@/contacts-core/queries", () => ({ useContacts: () => stub.loaded }));

const petra = { id: "k1", accountId: "a" };
beforeEach(() => {
  stub.navigate.mockClear();
  stub.restored = true;
  stub.loaded = { data: [petra], books: [{ key: "a:b1" }], isPending: false, noAnswer: false };
});
afterEach(cleanup);

/** Was von der Adresse bleibt; null, wenn die Seite bleibt, wo sie ist. */
const left = (search: Parameters<typeof useOpenContact>[0]) => {
  renderHook(() => useOpenContact(search, "a"));
  const calls = stub.navigate.mock.calls;
  expect(calls.length).toBeLessThan(2);
  return calls[0] ? JSON.parse(JSON.stringify(calls[0][0].search(search))) : null;
};

it("bleibt beim Kontakt, den es noch gibt", () => {
  expect(left({ id: "k1", book: "a:b1" })).toBeNull();
});

it("führt zur Liste des Adressbuchs, wenn es den Kontakt nicht mehr gibt", () => {
  expect(left({ id: "weg", account: "a", book: "a:b1" })).toEqual({ book: "a:b1" });
});

it("führt zu allen Kontakten, wenn es das Adressbuch nicht mehr gibt, zuerst mit dem Kontakt", () => {
  stub.loaded.data = [];
  expect(left({ id: "k1", book: "a:weg" })).toEqual({ id: "k1" });
});

it.each([
  ["solange geladen wird", { isPending: true }],
  ["ohne Antwort vom Server", { noAnswer: true }],
])("bleibt %s", (_when, loaded) => {
  stub.loaded = { ...stub.loaded, data: [], books: [], ...loaded };
  expect(left({ id: "k1", book: "a:b1" })).toBeNull();
});

it("bleibt bei einem Link, den jemand eben geöffnet hat", () => {
  stub.restored = false;
  expect(left({ id: "weg" })).toBeNull();
});
