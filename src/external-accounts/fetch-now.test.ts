import { describe, expect, it } from "vitest";
import type { ExternalAccount } from "@/external-accounts/api";
import {
  fetchAll,
  fetchable,
  fetchNote,
  lastFetch,
  showsFetchNow,
} from "@/external-accounts/fetch-now";

const account = (
  id: string,
  change: Partial<{
    status: string;
    target: string;
    folderId: string | null;
    lastRunAt: string | null;
    lastError: string | null;
  }> = {},
) =>
  ({
    id,
    status: "active" as const,
    target: "inbox" as const,
    folderId: null,
    lastRunAt: null,
    ...change,
  }) as unknown as ExternalAccount;

describe("Jetzt abrufen in der Liste", () => {
  it("ruft jedes Konto ab, nur nicht eins mit fehlgeschlagener Anmeldung", () => {
    const accounts = [
      account("a"),
      account("b", { status: "running" }),
      account("c", { status: "login-failed" }),
    ];
    expect(fetchable(accounts).map((a) => a.id)).toEqual(["a", "b"]);
  });

  it("steht im Posteingang, sobald ein Konto abrufbar ist", () => {
    expect(showsFetchNow([account("a")])).toBe(true);
    expect(showsFetchNow([account("c", { status: "login-failed" })])).toBe(false);
    expect(showsFetchNow([])).toBe(false);
  });

  it("steht in einem Ordner nur, wenn ein Konto dorthin abholt", () => {
    const accounts = [account("a"), account("b", { target: "folder", folderId: "f1" })];
    expect(showsFetchNow(accounts, "f1")).toBe(true);
    expect(showsFetchNow(accounts, "f2")).toBe(false);
    expect(
      showsFetchNow(
        [account("b", { target: "folder", folderId: "f1", status: "login-failed" })],
        "f1",
      ),
    ).toBe(false);
  });

  it("nennt den neuesten Abruf der abrufbaren Konten", () => {
    const accounts = [
      account("a", { lastRunAt: "2026-12-19T08:42:00.000Z" }),
      account("b", { lastRunAt: "2026-12-19T09:10:00.000Z", status: "login-failed" }),
      account("c", { lastRunAt: "2026-12-19T07:00:00.000Z" }),
      account("d"),
    ];
    expect(lastFetch(accounts)).toBe("2026-12-19T08:42:00.000Z");
    expect(lastFetch([account("d")])).toBeNull();
  });

  it("nennt das abrufbare Konto, zu dessen letztem Abruf es etwas zu sagen gab", () => {
    const accounts = [
      account("a"),
      account("b", { status: "login-failed", lastError: "Anmeldung abgelehnt" }),
      account("c", { lastError: "Zeitüberschreitung" }),
    ];
    expect(fetchNote(accounts)?.id).toBe("c");
    expect(fetchNote([account("a")])).toBeUndefined();
  });

  it("meldet keinen Fehler, wenn nur ein Konto abgelehnt wird und die anderen abrufen", async () => {
    const fetchOne = (id: string) =>
      id === "b" ? Promise.reject(new Error("Not found")) : Promise.resolve();
    await expect(fetchAll([account("a"), account("b")], fetchOne)).resolves.toBeUndefined();
  });

  it("meldet den Fehler, wenn kein Konto abgerufen werden konnte", async () => {
    const fetchOne = () => Promise.reject(new Error("Server nicht erreichbar"));
    await expect(fetchAll([account("a"), account("b")], fetchOne)).rejects.toThrow(
      "Server nicht erreichbar",
    );
  });
  it("ruft bei leerer Liste oder nur abgelehnten Anmeldungen nichts ab und meldet keinen Fehler", async () => {
    const called: string[] = [];
    const fetchOne = (id: string) => {
      called.push(id);
      return Promise.reject(new Error("Login failed"));
    };
    await expect(fetchAll([], fetchOne)).resolves.toBeUndefined();
    await expect(
      fetchAll([account("x", { status: "login-failed" })], fetchOne),
    ).resolves.toBeUndefined();
    expect(called).toEqual([]);
  });

  it("ruft nur die abrufbaren Konten ab, ohne fehlgeschlagene Anmeldung", async () => {
    const called: string[] = [];
    const fetchOne = async (id: string) => {
      called.push(id);
    };
    await fetchAll(
      [account("a"), account("b", { status: "login-failed" }), account("c", { status: "running" })],
      fetchOne,
    );
    expect(called).toEqual(["a", "c"]);
  });
});
