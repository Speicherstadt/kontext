import { expect, test } from "@playwright/test";
import { listCalendars } from "../src/jmap/calendar";
import { createEvent, deleteEvent } from "../src/jmap/calendar-write";
import { createContact, deleteContact, listAddressBooks } from "../src/jmap/contacts";
import { applyDeputyPatches, loadDeputyObjects } from "../src/jmap/deputy";
import { CATCH_UP_AGAIN_MS } from "../src/jmap/push";
import { unpushedAccounts } from "../src/jmap/shared-states";
import { grantPatches } from "../src/lib/deputy";
import { named } from "./contacts-helpers";
import {
  addMail,
  choose,
  jmapAs,
  login,
  mailboxAccountId,
  personalAccountId,
  removeMails,
  revokeDeputy,
  unique,
} from "./helpers";
import { openMailbox } from "./sidebar";

/** Der Abstand der Nachfrage, wie in src/features/live/use-shared-accounts.ts. */
const SHARED_POLL_MS = 30_000;
/** Er und etwas Luft. */
const WITHIN = { timeout: SHARED_POLL_MS + 8_000 };

const berlinToday = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());

test.describe("Freigegebene Konten, ohne neu zu laden", () => {
  test("neue Mail, neuer Termin und neuer Kontakt von Sandra erscheinen bei Max", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const sandra = jmapAs("sandra");
    const accountId = await personalAccountId("sandra");
    const [subject, title, surname] = [unique("Neu"), unique("Vor Ort"), unique("Nachbar")];
    const cleanUp: (() => Promise<unknown>)[] = [
      () => revokeDeputy("sandra", "max"),
      () => removeMails("sandra", "sandra", [subject]),
    ];
    try {
      const objects = await loadDeputyObjects(sandra, accountId);
      const kinds = ["mailbox", "calendar", "addressBook"] as const;
      const patches = grantPatches(objects, await personalAccountId("max"), "read", [...kinds]);
      await applyDeputyPatches(sandra, accountId, patches);

      // Jede Ansicht für sich: Als Tabs belegten ihre Dauerverbindungen alle sechs, die Chromium
      // über HTTP/1.1 je Server öffnet, und keine Anfrage käme mehr durch.
      const signedIn = async () => {
        const page = await (await browser.newContext()).newPage();
        await page.clock.install();
        await login(page, "max");
        return page;
      };
      const [mail, calendar, contacts] = [await signedIn(), await signedIn(), await signedIn()];
      await openMailbox(mail, "sandra");
      await expect(mail.getByRole("list", { name: "Posteingang" })).toBeVisible();
      await calendar.goto(`/calendar?date=${berlinToday()}&view=week`);
      await expect(calendar.getByRole("checkbox", { name: /Sandra Klein/ })).toBeVisible();
      await contacts.goto("/contacts");
      await choose(contacts.getByLabel("Adressbuch", { exact: true }), /Sandra Klein/);
      // Nach dem Verbinden holt die App die Mails zweimal; erst danach zählt nur die Nachfrage.
      await contacts.waitForTimeout(CATCH_UP_AGAIN_MS + 2000);

      await addMail("sandra", "sandra", subject);
      const [own] = await listCalendars(sandra, accountId);
      const start = `${berlinToday()}T10:00:00`;
      const event = { title, start, timeZone: "Europe/Berlin", duration: "PT1H" };
      const eventId = await createEvent(sandra, accountId, own!.id, event);
      cleanUp.push(() => deleteEvent(sandra, accountId, eventId));
      const [book] = await listAddressBooks(sandra, accountId);
      const cardId = await createContact(sandra, accountId, book!.id, named("Nora", surname));
      cleanUp.push(() => deleteContact(sandra, accountId, cardId));

      // Vorgespult ist die nächste Nachfrage sofort dran; die Fristen unten reichen auch ohne.
      for (const page of [mail, calendar, contacts]) await page.clock.fastForward(SHARED_POLL_MS);
      // Jede für sich, damit ein Fehlschlag alle drei nennt.
      await Promise.all([
        expect.soft(mail.getByRole("listitem").filter({ hasText: subject })).toBeVisible(WITHIN),
        expect.soft(calendar.getByText(title).first()).toBeVisible(WITHIN),
        expect.soft(contacts.getByText(surname).first()).toBeVisible(WITHIN),
      ]);
    } finally {
      for (const step of cleanUp) await step();
    }
  });

  test("Stalwart nennt nur das Freigegebene so, nicht das eigene Konto und info@", async () => {
    const sandraId = await personalAccountId("sandra");
    const session = () => jmapAs("jonas").getSession();
    const before = unpushedAccounts(await session());
    expect(before).not.toContain(await personalAccountId("jonas"));
    expect(before).not.toContain(await mailboxAccountId("jonas", "info"));
    const sandra = jmapAs("sandra");
    const objects = await loadDeputyObjects(sandra, sandraId);
    try {
      const patches = grantPatches(objects, await personalAccountId("jonas"), "read", ["calendar"]);
      await applyDeputyPatches(sandra, sandraId, patches);
      await expect.poll(async () => unpushedAccounts(await session())).toContain(sandraId);
    } finally {
      await revokeDeputy("sandra", "jonas");
    }
    await expect.poll(async () => unpushedAccounts(await session())).toEqual(before);
  });
});
