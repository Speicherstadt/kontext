import { afterEach, expect, it, vi } from "vitest";
import { markSeen } from "@/features/notifications/device-settings";
import { rememberSearch } from "@/lib/search-suggestions";
import { forgetAccountData } from "./account-data";
import { deviceCopy } from "./device-copy";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("vergisst, was der Browser zum Konto gespeichert hat, und lässt die Einstellungen", async () => {
  const remove = vi.fn(async () => true);
  vi.stubGlobal("caches", { delete: remove });
  rememberSearch("von:anna");
  markSeen(1, ["einladung"], ["aufgabe"]);
  for (const key of ["contactsIgnored", "mail.sidebar.toggled"]) {
    localStorage.setItem(`kontext.${key}`, '["a:1"]');
  }
  const settings = [
    "kontext.hiddenCalendars",
    "kontext.language",
    "kontext.mail.sort",
    "kontext.theme",
  ];
  for (const key of settings) localStorage.setItem(key, "x");
  await forgetAccountData();
  expect(Object.keys(localStorage).sort()).toEqual(settings);
  expect(remove).toHaveBeenCalledWith("kontext-share");
});

it("beendet die Mitteilungen des Kontos auf diesem Gerät, auch ohne Netz", async () => {
  const unsubscribe = vi.fn(async () => true);
  const close = vi.fn();
  const registration = {
    getNotifications: async () => [{ close }],
    pushManager: { getSubscription: async () => ({ unsubscribe }) },
  };
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => registration } });
  const fetch = vi.fn(() => new Promise<never>(() => {}));
  vi.stubGlobal("fetch", fetch);
  await forgetAccountData();
  expect(unsubscribe).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
});

it("geht auch ohne Speicher im Browser", async () => {
  const removeItem = () => {
    throw new DOMException("gesperrt", "SecurityError");
  };
  vi.stubGlobal("localStorage", { removeItem, clear: () => {} });
  await expect(forgetAccountData()).resolves.toBeUndefined();
});

it("leert die Kopie für die Zeit ohne Netz", async () => {
  const tidy = vi.spyOn(deviceCopy, "tidy");
  await forgetAccountData();
  expect(tidy).toHaveBeenCalledOnce();
});
