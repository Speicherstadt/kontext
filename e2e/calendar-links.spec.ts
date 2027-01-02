/** Links für Externe (x:CalendarLink, Stalwart 1.4.0) gegen den echten Stalwart (#871). */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { STALWART_ADMIN } from "../dev/config";
import { createEvent } from "../src/jmap/calendar-write";
import { createJmapClient } from "../src/jmap/client";
import { berlinDay } from "./berlin";
import { address, jmapAs, loginAt, mailboxAccountId, STALWART, unique } from "./helpers";

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

/** Schaltet die Links in Stalwart für alle an oder ab (`publishEnable`), wie sein Administrator. */
const publish = (publishEnable: boolean) => {
  const { user: username, password } = STALWART_ADMIN;
  return createJmapClient({ origin: STALWART, credentials: { username, password } }).request(
    [
      ["x:Calendar/set", { update: { singleton: { publishEnable } } }, "0"],
      ["x:Action/set", { create: { r: { "@type": "ReloadSettings" } } }, "1"],
    ],
    ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"],
  );
};

/** Ein eigener Kalender des Tests mit einem Termin, der alles hat, was ein Link verraten könnte. */
const calendarWithEvent = async (mailbox: string, name: string) => {
  const client = jmapAs("jonas");
  const accountId = await mailboxAccountId("jonas", mailbox);
  const { created } = await client.call<{ created: Record<string, { id: string }> }>(
    "Calendar/set",
    { accountId, create: { c: { name } } },
    USING,
  );
  const id = created.c!.id;
  await createEvent(
    client,
    accountId,
    id,
    {
      title: "Angebot Hoffmann",
      start: `${berlinDay(1)}T10:00:00`,
      timeZone: "Europe/Berlin",
      duration: "PT1H",
      description: "Rabatt besprechen",
      locations: { a: { "@type": "Location", name: "Hauptstraße 41" } },
      participants: {
        o: {
          "@type": "Participant",
          calendarAddress: `mailto:${address(mailbox)}`,
          participationStatus: "accepted",
          roles: { owner: true, attendee: true },
        },
        g: {
          "@type": "Participant",
          name: "Petra Gast",
          calendarAddress: "mailto:petra.gast@example.test",
          roles: { attendee: true },
        },
      },
    },
    { sendSchedulingMessages: false },
  );
  const remove = () =>
    client.call("Calendar/set", { accountId, destroy: [id], onDestroyRemoveEvents: true }, USING);
  return { remove };
};

/** Die Datei zu einer Adresse, ohne Anmeldung; Caddys Weg dorthin prüft deploy/caddy.test.ts. */
const fetchFeed = async (url: string) => {
  const response = await fetch(STALWART + new URL(url).pathname);
  return {
    status: response.status,
    type: response.headers.get("content-type"),
    text: await response.text(),
  };
};

const copyAddress = async (page: Page, dialog: Locator, label: string) => {
  await dialog.getByRole("button", { name: `Adresse kopieren: ${label}` }).click();
  await expect(page.getByRole("status").last()).toHaveText("Adresse kopiert");
  return page.evaluate(() => navigator.clipboard.readText());
};

const createLink = async (dialog: Locator, label: string) => {
  await dialog.getByLabel("Bezeichnung").fill(label);
  await dialog.getByRole("button", { name: "Link anlegen" }).click();
  await expect(dialog.getByRole("listitem").filter({ hasText: label })).toBeVisible();
};

const openFromMenu = async (page: Page, calendar: string) => {
  await page.getByText(calendar, { exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Link für Externe" }).click();
  return page.getByRole("dialog", { name: `Link für Externe zu „${calendar}“` });
};

test.describe("Link für Externe", () => {
  test.beforeEach(({ context }) => context.grantPermissions(["clipboard-read", "clipboard-write"]));

  for (const mailbox of ["jonas", "info"]) {
    test(`an einem Kalender von ${mailbox}@: anlegen, kopieren, erneuern und löschen`, async ({
      page,
    }) => {
      const name = unique("Extern");
      const { remove } = await calendarWithEvent(mailbox, name);
      try {
        await loginAt(page, "/calendar");
        const dialog = await openFromMenu(page, name);
        await createLink(dialog, "Steuerberater");
        const row = dialog.getByRole("listitem").filter({ hasText: "Steuerberater" });
        await expect(row).toContainText("Nur belegt · noch nicht abgerufen");

        const first = await copyAddress(page, dialog, "Steuerberater");
        const busy = await fetchFeed(first);
        expect(busy).toMatchObject({ status: 200, type: expect.stringContaining("text/calendar") });
        expect(busy.text).toContain("BEGIN:VEVENT");
        for (const secret of ["Hoffmann", "Rabatt", "Hauptstraße", "Gast", "ATTENDEE", name])
          expect(busy.text).not.toContain(secret);

        await dialog.getByRole("button", { name: "Neue Adresse: Steuerberater" }).click();
        await page
          .getByRole("alertdialog", { name: "Neue Adresse für „Steuerberater“?" })
          .getByRole("button", { name: "Neue Adresse" })
          .click();
        await expect(page.getByRole("status").last()).toHaveText("Neue Adresse vergeben");
        await expect(row).toContainText("zuletzt abgerufen");
        await expect(row).not.toContainText(new URL(first).pathname);
        const second = await copyAddress(page, dialog, "Steuerberater");
        expect((await fetchFeed(first)).status).toBe(404);
        expect((await fetchFeed(second)).status).toBe(200);

        await dialog.getByRole("button", { name: "Link löschen: Steuerberater" }).click();
        await page
          .getByRole("alertdialog", { name: "Link „Steuerberater“ löschen?" })
          .getByRole("button", { name: "Link löschen" })
          .click();
        await expect(row).toHaveCount(0);
        expect((await fetchFeed(second)).status).toBe(404);
      } finally {
        await remove();
      }
    });
  }

  test("„Mit Details“ nennt Titel und Ort, aber keine Teilnehmer, und merkt sich den letzten Tag", async ({
    page,
  }) => {
    const name = unique("Details");
    const { remove } = await calendarWithEvent("jonas", name);
    try {
      await loginAt(page, "/calendar");
      const dialog = await openFromMenu(page, name);
      await dialog.getByRole("combobox", { name: "Zeigt" }).click();
      await page.getByRole("option", { name: "Mit Details" }).click();
      const lastDay = berlinDay(30).split("-").reverse().join(".");
      await dialog.getByRole("combobox", { name: /^Gültig bis/ }).fill(lastDay);
      await createLink(dialog, "Familie");
      await expect(dialog.getByRole("listitem")).toContainText(
        `Mit Details · gültig bis ${lastDay}`,
      );
      const { text } = await fetchFeed(await copyAddress(page, dialog, "Familie"));
      for (const detail of ["Angebot Hoffmann", "Hauptstraße 41", "Rabatt besprechen"])
        expect(text).toContain(detail);
      for (const guest of ["Petra", "petra.gast", "ATTENDEE"]) expect(text).not.toContain(guest);
    } finally {
      await remove();
    }
  });

  test("fehlt, wenn Stalwart die Links abgeschaltet hat; der Rest des Menüs bleibt", async ({
    page,
  }) => {
    const asked = page.waitForResponse((response) =>
      Boolean(response.request().postData()?.includes("x:CalendarLink/set")),
    );
    await publish(false);
    try {
      await loginAt(page, "/calendar");
      await asked;
      await page.getByText("Mein Kalender", { exact: true }).click({ button: "right" });
      await expect(page.getByRole("menuitem")).toHaveText([
        "Name und Farbe",
        "Teilen",
        "Erinnerung",
        "Als .ics exportieren",
      ]);
    } finally {
      await publish(true);
    }
  });

  test("am Handy über „Kalender verwalten“; der Name des Kalenders bleibt lesbar @phone", async ({
    page,
  }) => {
    const name = unique("Dienstplan");
    const { remove } = await calendarWithEvent("jonas", name);
    try {
      await loginAt(page, "/calendar");
      await page.getByRole("button", { name: "Kalender verwalten" }).click();
      const manage = page.getByRole("dialog", { name: "Kalender verwalten" });
      const label = manage.getByText(name, { exact: true });
      await expect(label).toBeVisible();
      expect(await label.evaluate((text) => text.scrollWidth <= text.clientWidth)).toBe(true);
      await manage.getByRole("button", { name: `Link für Externe: ${name}` }).tap();
      const dialog = page.getByRole("dialog", { name: `Link für Externe zu „${name}“` });
      await createLink(dialog, "Familie");
      expect((await fetchFeed(await copyAddress(page, dialog, "Familie"))).status).toBe(200);
    } finally {
      await remove();
    }
  });
});
