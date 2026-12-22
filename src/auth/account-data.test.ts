import { afterEach, expect, it, vi } from "vitest";
import { markSeen } from "@/features/notifications/device-settings";
import { rememberSearch } from "@/lib/search-suggestions";
import { forgetAccountData } from "./account-data";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("vergisst, was der Browser zum Konto gespeichert hat, und lässt die Einstellungen", async () => {
  const remove = vi.fn(async () => true);
  vi.stubGlobal("caches", { delete: remove });
  rememberSearch("von:anna");
  markSeen(1, ["einladung"], ["aufgabe"]);
  for (const key of ["contactsIgnored", "hiddenCalendars", "mail.sidebar.toggled"]) {
    localStorage.setItem(`kontext.${key}`, '["a:1"]');
  }
  const settings = ["kontext.language", "kontext.mail.sort", "kontext.theme"];
  for (const key of settings) localStorage.setItem(key, "x");
  await forgetAccountData();
  expect(Object.keys(localStorage).sort()).toEqual(settings);
  expect(remove).toHaveBeenCalledWith("kontext-share");
});

it("geht auch ohne Speicher im Browser", async () => {
  const removeItem = () => {
    throw new DOMException("gesperrt", "SecurityError");
  };
  vi.stubGlobal("localStorage", { removeItem, clear: () => {} });
  await expect(forgetAccountData()).resolves.toBeUndefined();
});
