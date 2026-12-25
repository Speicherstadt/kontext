/**
 * Lesen ohne Netz in der installierten App (#421), gegen die gebaute App mit ihrem Service Worker.
 * Installiert ist sie hier wie auf dem iPhone, über `navigator.standalone` (src/pwa/install.ts).
 */
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { addContacts, named, removeCards } from "./contacts-helpers";
import { addMail, address, jmapAs, login, personalAccountId, removeMails, unique } from "./helpers";

// Der Server nimmt Anmeldungen nur von seiner öffentlichen Adresse an; Vite liefert dort dist/ aus.
test.use({ baseURL: "http://localhost:5174" });
test.setTimeout(90_000);

const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];
const DB = "kontext-offline";

const install = (context: BrowserContext) =>
  context.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true }),
  );

/** Alles, was auf dem Gerät liegt, als Text; leer, wenn nichts da ist. */
const onDevice = (page: Page): Promise<string> =>
  page.evaluate(async (name) => {
    const known = await indexedDB.databases();
    if (!known.some((db) => db.name === name)) return "";
    const open = indexedDB.open(name);
    await new Promise((resolve, reject) => {
      open.onsuccess = resolve;
      open.onerror = reject;
    });
    const values = open.result.transaction("values").objectStore("values").getAll();
    await new Promise((resolve) => {
      values.onsuccess = resolve;
    });
    open.result.close();
    return (values.result as string[]).join("\n");
  }, DB);

const workerReady = async (page: Page) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
};

const bar = (page: Page) => page.getByRole("status").filter({ hasText: "Keine Verbindung." });
/** Eine Mail in HTML steht in ihrem eigenen Rahmen; in der Liste daneben steht nur die Vorschau. */
const mailText = (page: Page, text: string) =>
  page.locator("article iframe").first().contentFrame().getByText(text);
const row = (page: Page, subject: string) => page.getByRole("link").filter({ hasText: subject });

/** Ein Termin in einem neuen Kalender von Jonas, den Anna lesen darf. */
const sharedEvent = async (title: string, day: string) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const annaId = await personalAccountId("anna");
  const shareWith = { [annaId]: { mayReadItems: true, mayReadFreeBusy: true } };
  const calendars = await client.call<{ created: Record<string, { id: string }> }>(
    "Calendar/set",
    { accountId, create: { c: { name: unique("Netzlos"), shareWith } } },
    CALENDARS,
  );
  const calendarId = calendars.created.c!.id;
  await client.call(
    "CalendarEvent/set",
    {
      accountId,
      create: {
        e: {
          "@type": "Event",
          calendarIds: { [calendarId]: true },
          title,
          start: `${day}T10:00:00`,
          timeZone: "Europe/Berlin",
          duration: "PT1H",
        },
      },
    },
    CALENDARS,
  );
  const change = (own: object) =>
    client.call("Calendar/set", { accountId, onDestroyRemoveEvents: true, ...own }, CALENDARS);
  return {
    unshare: () => change({ update: { [calendarId]: { shareWith: {} } } }),
    remove: () => change({ destroy: [calendarId] }),
  };
};

test.describe("Lesen ohne Netz", () => {
  for (const [device, viewport] of [
    ["Desktop", { width: 1440, height: 900 }],
    ["Handy", { width: 412, height: 839 }],
  ] as const) {
    test(`Posteingang, geöffnete Mail, Termine und Kontakte, dann wieder mit Netz (${device})`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize(viewport);
      const opened = unique("Gerüst Nordseite");
      const unopened = unique("Lieferung Dachlatten");
      const late = unique("Nachtrag Fenster");
      const title = unique("Abnahme Keller");
      const surname = unique("Ohnenetz");
      await addMail("jonas", "jonas", unopened);
      await addMail("jonas", "jonas", opened, undefined, "<p>Das Gerüst steht ab Montag.</p>");
      await addContacts([named("Uwe", surname)]);
      const event = await sharedEvent(title, berlinDay(1));
      try {
        await install(context);
        await login(page);
        await workerReady(page);
        await row(page, opened).first().click();
        await expect(mailText(page, "Das Gerüst steht ab Montag.")).toBeVisible();
        for (const text of [title, surname, unopened, "<p>Das Gerüst steht"]) {
          await expect.poll(() => onDevice(page), { timeout: 20_000 }).toContain(text);
        }

        await context.setOffline(true);
        await page.goto("/mail");
        await expect(bar(page)).toContainText("Stand von");
        await expect(row(page, unopened).first()).toBeVisible();
        await row(page, opened).first().click();
        await expect(mailText(page, "Das Gerüst steht ab Montag.")).toBeVisible();

        await page.goto("/mail");
        await row(page, unopened).first().click();
        await expect(page.getByText("Diese Mail liegt nicht auf dem Gerät.")).toBeVisible();

        await page.goto(`/calendar?date=${berlinDay(1)}&view=agenda`);
        await expect(page.getByText(title).first()).toBeVisible();
        await expect(bar(page)).toContainText("Stand von");
        await page.goto(`/calendar?date=${berlinDay(60)}&view=agenda`);
        await expect(page.getByText(/Ohne Netz sind hier nur die Termine/)).toBeVisible();

        await page.goto(`/contacts?q=${encodeURIComponent(surname)}`);
        await expect(page.getByText(surname).first()).toBeVisible();

        await page.goto("/compose");
        await expect(page.getByText("Schreiben geht erst wieder mit Netz.")).toBeVisible();

        // Wieder mit Netz, ohne neu zu laden: Der Hinweis geht, Neues kommt, Schreiben geht.
        await addMail("jonas", "jonas", late);
        await page.evaluate(() => Object.assign(window, { stayed: true }));
        await context.setOffline(false);
        await expect(bar(page)).toHaveCount(0, { timeout: 20_000 });
        await expect(page.getByRole("form", { name: "Neue Mail" })).toBeVisible();
        await expect.poll(() => onDevice(page), { timeout: 20_000 }).toContain(late);
        expect(await page.evaluate(() => "stayed" in window)).toBe(true);
      } finally {
        await context.setOffline(false);
        await event.remove();
        await removeCards(surname);
        await removeMails("jonas", "jonas", [opened, unopened, late]);
      }
    });
  }

  test("lehnt Änderungen ab, ohne sie erst zu zeigen", async ({ page, context }) => {
    const subject = unique("Farbmuster Flur");
    await addMail("jonas", "jonas", subject);
    try {
      await install(context);
      await login(page);
      await workerReady(page);
      await row(page, subject).first().click();
      await expect(page.getByText("Eine Mail nur für diesen Test.")).toBeVisible();
      await context.setOffline(true);
      await expect(bar(page)).toBeVisible();
      await page.getByRole("button", { name: "Archivieren" }).first().click();
      await expect(page.getByText(/Das geht erst wieder mit Netz\./).first()).toBeVisible();
      await expect(row(page, subject).first()).toBeVisible();
    } finally {
      await context.setOffline(false);
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("nach dem Abmelden liegt nichts mehr da, auch ohne Netz nicht zu sehen", async ({
    page,
    context,
  }) => {
    const subject = unique("Angebot Treppe");
    await addMail("jonas", "jonas", subject);
    try {
      await install(context);
      await login(page);
      await workerReady(page);
      await expect.poll(() => onDevice(page), { timeout: 20_000 }).toContain(subject);

      await context.setOffline(true);
      await expect(bar(page)).toBeVisible();
      await page.getByRole("button", { name: address("jonas"), exact: true }).click();
      await page.getByRole("menuitem", { name: "Abmelden" }).click();
      await expect(page.getByRole("button", { name: "Anmelden", exact: true })).toBeVisible({
        timeout: 20_000,
      });
      expect(await onDevice(page)).toBe("");
      await page.goto("/mail");
      await expect(page.getByRole("button", { name: "Anmelden", exact: true })).toBeVisible();

      // Eine andere Person am selben Gerät: nichts von Jonas.
      await context.setOffline(false);
      await login(page, "anna");
      await expect.poll(() => onDevice(page), { timeout: 20_000 }).toContain("mailboxIds");
      expect(await onDevice(page)).not.toContain(subject);
    } finally {
      await context.setOffline(false);
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("ein nicht mehr geteilter Kalender geht auch vom Gerät", async ({ page, context }) => {
    const title = unique("Begehung Hof");
    const event = await sharedEvent(title, berlinDay(1));
    try {
      await install(context);
      await login(page, "anna");
      await workerReady(page);
      await expect.poll(() => onDevice(page), { timeout: 20_000 }).toContain(title);
      await context.setOffline(true);
      await expect(bar(page)).toBeVisible();
      await event.unshare();
      await context.setOffline(false);
      await expect.poll(() => onDevice(page), { timeout: 30_000 }).not.toContain(title);
    } finally {
      await context.setOffline(false);
      await event.remove();
    }
  });

  test("im Browser-Tab bleibt nichts auf dem Gerät", async ({ page, context }) => {
    await login(page);
    await workerReady(page);
    await expect(page.getByRole("main").first()).toBeVisible();
    await page.waitForTimeout(3_000);
    expect(await onDevice(page)).toBe("");
    await context.setOffline(true);
    await page.goto("/mail");
    await expect(page.getByRole("button", { name: "Anmelden", exact: true })).toBeVisible();
    await context.setOffline(false);
  });
});
