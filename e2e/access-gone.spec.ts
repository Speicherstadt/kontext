import { expect, test } from "@playwright/test";
import { applyDeputyPatches, loadDeputyObjects } from "../src/jmap/deputy";
import { type DeputyKind, grantPatches, revokePatches } from "../src/lib/deputy";
import {
  choose,
  findMails,
  jmapAs,
  login,
  personalAccountId,
  removeMails,
  revokeDeputy,
  unique,
} from "./helpers";
import { mailboxHeading, mailboxNav, openMailbox } from "./sidebar";

/** Sandra shares both with Max, or takes back only one kind; the other stays as it is. */
const shareWithMax = async (kinds: DeputyKind[], takeBack = false) => {
  const client = jmapAs("sandra");
  const [accountId, maxId] = [await personalAccountId("sandra"), await personalAccountId("max")];
  const objects = await loadDeputyObjects(client, accountId);
  const all = takeBack
    ? revokePatches(objects, maxId, [])
    : grantPatches(objects, maxId, "read", kinds);
  const none = { mailbox: {}, calendar: {}, addressBook: {} };
  const chosen = Object.fromEntries(kinds.map((kind) => [kind, all[kind]]));
  await applyDeputyPatches(client, accountId, { ...none, ...chosen });
};

test.describe("Zugriff entzogen, ohne neu zu laden", () => {
  test("nur den Kalender oder nur das Postfach; das andere bleibt", async ({ page, context }) => {
    test.setTimeout(60_000);
    const ownInbox = new RegExp(`/mail/${await personalAccountId("max")}/`);
    try {
      await shareWithMax(["mailbox", "calendar"]);
      await login(page, "max");
      await openMailbox(page, "sandra");
      const calendarTab = await context.newPage();
      await calendarTab.goto("/calendar");
      const calendar = calendarTab.getByRole("checkbox", { name: /Sandra Klein/ });
      await expect(calendar).toBeVisible();

      await shareWithMax(["calendar"], true);
      await expect(calendar).toHaveCount(0);
      await expect(mailboxNav(page, "sandra")).toBeVisible();

      await shareWithMax(["calendar"]);
      await expect(calendar).toBeVisible();
      await shareWithMax(["mailbox"], true);
      await expect(mailboxNav(page, "sandra")).toHaveCount(0);
      await expect(page).toHaveURL(ownInbox);
      await expect(calendar).toBeVisible();
    } finally {
      await revokeDeputy("sandra", "max");
    }
  });

  test("ein gemeinsames Postfach, während Max darin schreibt: die Mail bleibt und wird sein Entwurf", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const local = `projekt-${Date.now().toString(36)}`;
    const subject = unique("Angefangen");
    try {
      await login(page, "jonas");
      await page.goto("/settings?section=mailboxes");
      await page.getByRole("button", { name: "Postfach anlegen" }).click();
      const create = page.getByRole("dialog", { name: "Postfach anlegen" });
      await create.getByLabel("Name vor dem @").fill(local);
      await create.getByLabel("Bezeichnung").fill("Projekt");
      await choose(create.getByLabel("Zugriff für Max Becker"), "Lesen und senden");
      await create.getByRole("button", { name: "Anlegen" }).click();
      const row = page.getByRole("button", { name: new RegExp(`^${local}@`) });
      await expect(row).toContainText("Max");

      const max = await (await browser.newContext()).newPage();
      await login(max, "max");
      await openMailbox(max, local);
      await max.getByRole("link", { name: "Neue Mail" }).first().click();
      const field = max.getByRole("textbox", { name: "Betreff" });
      await field.fill(subject);
      await expect(max.getByText(/Entwurf gespeichert/)).toBeVisible();

      await row.click();
      const edit = page.getByRole("dialog", { name: "Postfach bearbeiten" });
      await choose(edit.getByLabel("Zugriff für Max Becker"), "Kein Zugriff");
      await edit.getByRole("button", { name: "Speichern" }).click();
      await expect(row).not.toContainText("Max");
      // Stalwart pushes no change of membership; the next request of his app tells it.
      await field.press("End");
      await field.pressSequentially(" weiter");
      await expect(mailboxHeading(max, local)).toHaveCount(0);
      await expect(field).toHaveValue(`${subject} weiter`);
      await max.getByRole("button", { name: "Schließen", exact: true }).click();
      await expect(max).toHaveURL(new RegExp(`/mail/${await personalAccountId("max")}/`));
      await expect
        .poll(async () =>
          (await findMails("max", "max", [`${subject} weiter`])).map(({ folder }) => folder),
        )
        .toEqual(["drafts"]);
    } finally {
      await removeMails("max", "max", [`${subject} weiter`]);
    }
  });
});
