/**
 * Notizen und Zuweisung beim Verschieben in ein freigegebenes Postfach (#870): Stalwart nimmt sie nur
 * mit, wo das Ziel `maySetMetadata` gibt. Neue Freigaben haben es, ältere nicht; dann fragt Kontext.
 */
import { type Browser, expect, type Page, test } from "@playwright/test";
import { assertSetOk, CAPABILITIES, createJmapClient } from "../src/jmap/client";
import { applyDeputyPatches, loadDeputyObjects } from "../src/jmap/deputy";
import { ASSIGNMENT_NAMESPACE } from "../src/lib/assignment";
import { deputyRights, revokePatches } from "../src/lib/deputy";
import { type MailNote, notePatch } from "../src/lib/mail-notes";
import { newEmployee, signInWith, stamp } from "./company-helpers";
import {
  addMail,
  address,
  choose,
  goOnToMail,
  jmapAs,
  login,
  mailboxAccountId,
  mailboxWithRole,
  mailsWithSubject,
  personalAccountId,
  removeMails,
  STALWART,
  unique,
} from "./helpers";
import { mailboxHeading, mailboxNav, openMailbox } from "./sidebar";

const USING = [CAPABILITIES.core, CAPABILITIES.mail, CAPABILITIES.metadata];
const NOTE = "Kulanz bis Freitag";

const metadataOf = async (
  client: ReturnType<typeof jmapAs>,
  accountId: string,
  subject: string,
) => {
  const [mail] = await mailsWithSubject<{ metadata: object }>(
    client,
    accountId,
    [subject],
    ["metadata"],
    { using: USING },
  );
  return mail && JSON.stringify(mail.metadata);
};

/** Eine Mail in info@, auf Wunsch mit Notiz und Zuweisung an Anna. */
const mailInInfo = async (subject: string, { marked = true } = {}) => {
  await addMail("jonas", "info", subject);
  const client = jmapAs("jonas");
  const accountId = await mailboxAccountId("jonas", "info");
  const anna = await personalAccountId("anna");
  const [mail] = await mailsWithSubject(client, accountId, [subject], ["subject"]);
  if (marked) {
    const note: MailNote = { id: "n1", by: anna, at: new Date().toISOString(), text: NOTE };
    const patch = {
      ...notePatch(note.id, note),
      [`metadata/${ASSIGNMENT_NAMESPACE}`]: { assignee: anna },
    };
    const update = { [mail!.id]: patch };
    assertSetOk(await client.call("Email/set", { accountId, update }, USING), "Email/set");
  }
  return { anna, stillThere: () => metadataOf(client, accountId, subject) };
};

/** Ein neues Konto, das nur dieser Test kennt; Jonas legt es an und bleibt angemeldet. */
const newColleague = async (jonas: Page, name: string) => {
  const local = `${name.toLowerCase()}-${stamp()}`;
  await login(jonas);
  const password = await newEmployee(jonas, local, `${name} Freigabe`);
  const credentials = { username: address(local), password };
  const client = createJmapClient({ origin: STALWART, credentials });
  const { accounts } = await client.getSession();
  const accountId = Object.entries(accounts).find(([, a]) => a.name === address(local))![0];
  const jonasId = await personalAccountId("jonas");
  /** Alle Ordner mit diesen Rechten für Jonas, wie sie eine frühere Version von Kontext vergab. */
  const shareWith = async (rights: object) => {
    const { mailbox } = await loadDeputyObjects(client, accountId);
    const update = Object.fromEntries(
      mailbox.map(({ id }) => [id, { [`shareWith/${jonasId}`]: rights }]),
    );
    assertSetOk(await client.call("Mailbox/set", { accountId, update }), "Mailbox/set");
  };
  return {
    local,
    password,
    accountId,
    shareWith,
    shareLikeBefore: () =>
      shareWith({ ...deputyRights("mailbox", "edit"), maySetMetadata: undefined }),
    inbox: () => mailboxWithRole(client, accountId, "inbox"),
    arrived: (subject: string) => metadataOf(client, accountId, subject),
    revoke: async () => {
      const now = await loadDeputyObjects(client, accountId);
      await applyDeputyPatches(client, accountId, revokePatches(now, jonasId, []));
    },
  };
};

type Colleague = Awaited<ReturnType<typeof newColleague>>;

const shareInSettings = async (browser: Browser, { local, password }: Colleague) => {
  const page = await (await browser.newContext()).newPage();
  await signInWith(page, address(local), password);
  await goOnToMail(page);
  await page.goto("/settings?section=deputy");
  const access = page
    .getByRole("list", { name: "Wer hat Zugriff" })
    .getByRole("listitem")
    .filter({ hasText: "Jonas Weber" });
  const share = async () => {
    await choose(page.getByLabel("Kollegin oder Kollege"), "Jonas Weber");
    await choose(page.getByLabel("Zugriff", { exact: true }), "Bearbeiten");
    await page.getByRole("button", { name: "Freigeben" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Freigegeben für Jonas Weber" }),
    ).toBeVisible();
  };
  return { access, share };
};

const rowIn = (page: Page, subject: string) =>
  page.getByRole("list", { name: "Posteingang" }).getByRole("link", { name: new RegExp(subject) });

/** Jonas verschiebt die Mail aus info@ über „Weitere Aktionen“ in den Posteingang der Person. */
const moveByMenu = async (page: Page, subject: string, { local }: Colleague) => {
  await rowIn(page, subject).click();
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  await pickTarget(page, local);
};

const pickTarget = async (page: Page, local: string) => {
  await page.getByRole("button", { name: "Weitere Aktionen" }).first().click();
  await page.getByRole("menuitem", { name: "Verschieben nach …" }).click();
  await page
    .getByRole("menu", { name: "Verschieben nach …" })
    .getByText(address(local))
    // Der Posteingang ist der erste Ordner unter dem Namen des Postfachs.
    .locator("xpath=following-sibling::*[@role='menuitem'][1]")
    .click();
};

const question = (page: Page) =>
  page.getByRole("alertdialog", { name: "Ohne interne Notizen und Zuweisung verschieben?" });
const moved = (page: Page, { local }: Colleague) =>
  page
    .getByRole("status")
    .filter({ hasText: `Nach „Posteingang“ in ${address(local)} verschoben` })
    .first();

test.describe("Verschieben in ein freigegebenes Postfach", () => {
  test.setTimeout(90_000);

  test("nimmt Notiz und Zuweisung mit, wo die Vertretung neu freigegeben ist", async ({
    page,
    browser,
  }) => {
    const subject = unique("Mit Notiz zur Vertretung");
    const vera = await newColleague(page, "Vera");
    try {
      const { anna, stillThere } = await mailInInfo(subject);
      await (await shareInSettings(browser, vera)).share();
      await page.goto("/mail");
      await expect(mailboxHeading(page, vera.local)).toBeVisible();
      await openMailbox(page, "info");
      await moveByMenu(page, subject, vera);
      await expect(moved(page, vera)).toBeVisible();
      await expect(question(page)).toHaveCount(0);
      const arrived = await vera.arrived(subject);
      expect(arrived).toContain(NOTE);
      expect(arrived).toContain(`"assignee":"${anna}"`);
      expect(await stillThere()).toBeUndefined();

      // Zuweisen und neue Notizen bleiben den gemeinsamen Postfächern vorbehalten.
      await openMailbox(page, vera.local);
      await rowIn(page, subject).click();
      await expect(
        page.getByRole("article").getByText(NOTE, { exact: true }).first(),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Zuweisen" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Interne Notiz" })).toHaveCount(0);
    } finally {
      await vera.revoke();
      await removeMails("jonas", "info", [subject]);
    }
  });

  test("fragt bei einer Freigabe von früher, bevor Notiz und Zuweisung verloren gehen", async ({
    page,
    browser,
  }) => {
    const subject = unique("Mit Notiz, alte Freigabe");
    const plain = unique("Ohne Notiz, alte Freigabe");
    const vera = await newColleague(page, "Vera");
    try {
      await vera.shareLikeBefore();
      const { stillThere } = await mailInInfo(subject);
      await mailInInfo(plain, { marked: false });
      const settings = await shareInSettings(browser, vera);
      await expect(settings.access).toContainText("Postfach: Bearbeiten");

      await page.goto("/mail");
      await openMailbox(page, "info");
      // Ohne Notiz und Zuweisung wie bisher.
      await moveByMenu(page, plain, vera);
      await expect(moved(page, vera)).toBeVisible();
      expect(await vera.arrived(plain)).toBeDefined();

      // „Abbrechen“ lässt die Mail offen und, wo sie ist.
      await moveByMenu(page, subject, vera);
      await expect(question(page)).toContainText(address(vera.local));
      await question(page).getByRole("button", { name: "Abbrechen" }).click();
      await expect(question(page)).toHaveCount(0);
      await expect(page.getByRole("heading", { name: subject })).toBeVisible();
      await expect(page.getByRole("button", { name: "Weitere Aktionen" }).first()).toBeFocused();
      expect(await stillThere()).toContain(NOTE);
      expect(await vera.arrived(subject)).toBeUndefined();

      // Ziehen fragt genauso.
      await mailboxHeading(page, vera.local).click();
      await rowIn(page, subject).dragTo(
        mailboxNav(page, vera.local).getByRole("link", { name: /^Posteingang/ }),
      );
      await question(page).getByRole("button", { name: "Abbrechen" }).click();
      expect(await stillThere()).toContain(NOTE);

      // Noch einmal freigegeben, geht beides mit.
      await settings.share();
      await pickTarget(page, vera.local);
      await expect.poll(stillThere).toBeUndefined();
      expect(await vera.arrived(subject)).toContain(NOTE);
    } finally {
      await vera.revoke();
      await removeMails("jonas", "info", [subject, plain]);
    }
  });

  test("gibt beim Austritt alle Rechte weiter, auch wer schon Vertretung war", async ({ page }) => {
    const subject = unique("Mit Notiz zur Übergabe");
    const karl = await newColleague(page, "Karl");
    await karl.shareLikeBefore();
    try {
      const answer = await page.request.post(
        `/api/company/employees/${encodeURIComponent(karl.accountId)}/offboarding`,
        {
          data: {
            handoverTo: await personalAccountId("jonas"),
            forwardTo: null,
            reply: null,
          },
        },
      );
      expect(answer.ok()).toBe(true);
      const { anna } = await mailInInfo(subject);
      await page.goto("/mail");
      await openMailbox(page, "info");
      await moveByMenu(page, subject, karl);
      await expect(moved(page, karl)).toBeVisible();
      await expect(question(page)).toHaveCount(0);
      // Karl ist gesperrt: Was ankam, liest Jonas.
      const arrived = await metadataOf(jmapAs("jonas"), karl.accountId, subject);
      expect(arrived).toContain(NOTE);
      expect(arrived).toContain(`"assignee":"${anna}"`);
    } finally {
      await removeMails("jonas", "info", [subject]);
    }
  });

  test("am Handy: fragt und verschiebt nach dem Ja @phone", async ({ page }) => {
    const subject = unique("Am Handy verschoben");
    const vera = await newColleague(page, "Vera");
    try {
      await vera.shareLikeBefore();
      const { stillThere } = await mailInInfo(subject);
      await page.goto(`/mail/${await mailboxAccountId("jonas", "info")}/inbox`);
      await moveByMenu(page, subject, vera);
      await question(page).getByRole("button", { name: "Trotzdem verschieben" }).tap();
      await expect(moved(page, vera)).toBeVisible();
      expect(await stillThere()).toBeUndefined();
      expect(await vera.arrived(subject)).toBe("{}");
    } finally {
      await vera.revoke();
      await removeMails("jonas", "info", [subject]);
    }
  });
});
