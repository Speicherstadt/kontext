import { expect, type Page, test } from "@playwright/test";
import {
  addMail,
  address,
  findMails,
  jmapAs,
  login,
  mailsWithSubject,
  personalAccountId,
  unique,
} from "./helpers";
import { deliverMail } from "./protocols";
import { openMailbox } from "./sidebar";

const NAMESPACE = "kontext.firsttris.github.io";

/** The account and inbox of a shared mailbox, as `user` sees them. */
const sharedInbox = async (user: string, mailbox: string) => {
  const client = jmapAs(user);
  const session = await client.getSession();
  const accountId = Object.entries(session.accounts).find(
    ([, a]) => a.name === address(mailbox),
  )![0];
  const { list } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  return { accountId, inboxId: list.find((box) => box.role === "inbox")!.id };
};

/** Kontext's metadata on the mail with this subject, as stored in Stalwart. */
const assignmentOn = async (user: string, mailbox: string, subject: string) => {
  const { accountId } = await sharedInbox(user, mailbox);
  const [email] = await mailsWithSubject<{ metadata?: Record<string, unknown> }>(
    jmapAs(user),
    accountId,
    [subject],
    [`metadata/${NAMESPACE}`],
    {
      using: [
        "urn:ietf:params:jmap:core",
        "urn:ietf:params:jmap:mail",
        "urn:ietf:params:jmap:metadata",
      ],
    },
  );
  return email?.metadata?.[NAMESPACE] ?? null;
};

/** Gives the mail with this subject to `assignee` (a principal id), as „Zuweisen“ stores it. */
const assign = async (user: string, mailbox: string, subject: string, assignee: string) => {
  const { accountId } = await sharedInbox(user, mailbox);
  const client = jmapAs(user);
  const [email] = await mailsWithSubject(client, accountId, [subject], []);
  await client.call(
    "Email/set",
    { accountId, update: { [email!.id]: { [`metadata/${NAMESPACE}`]: { assignee } } } },
    ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail", "urn:ietf:params:jmap:metadata"],
  );
};

/** „Alle mir zugewiesenen“ in der Seitenleiste (nicht der Filter „Mir zugewiesen“ im Ordner). */
// Über Rolle und Namen: Der Zurück-Link fürs Handy zeigt dort auf dieselbe Seite und ist auf dem
// Desktop nur ausgeblendet (#561).
const allAssigned = (page: Page) =>
  page.getByRole("link", { name: /^Alle mir zugewiesenen\s*\d*$/ });

const inbox = (page: Page) => page.getByRole("list", { name: "Posteingang" });
const filters = (page: Page) => page.getByRole("navigation", { name: "Filter" });

/** How many lines an element's text takes. */
const lines = (element: Element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
};

test.describe("Mails zuweisen", () => {
  test("in info@ an Anna zuweisen; sie findet sie unter „Mir zugewiesen“ und erledigt sie", async ({
    page,
    browser,
  }) => {
    const subject = unique("Heizung tropft");
    await addMail("jonas", "info", subject);
    await login(page, "jonas");
    await openMailbox(page, "info");
    // Every filter on one line ("Mir zugewiesen" broke in two in the list's width).
    for (const chip of await filters(page).getByRole("link").all()) {
      expect(await chip.evaluate(lines)).toBe(1);
    }
    await inbox(page).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();

    await page.getByRole("button", { name: "Zuweisen", exact: true }).click();
    await page.getByRole("menuitemradio", { name: "Anna Weber" }).click();
    await expect(page.getByRole("article")).toContainText("Zugewiesen an Anna Weber");
    await expect(inbox(page).getByRole("link", { name: new RegExp(subject) })).toContainText(
      "Anna",
    );
    const anna = await personalAccountId("anna");
    await expect.poll(() => assignmentOn("jonas", "info", subject)).toEqual({ assignee: anna });

    // Anna sees it among her open mails, marks it done; then it is in neither filter.
    const annaPage = await (await browser.newContext()).newPage();
    await login(annaPage, "anna");
    await openMailbox(annaPage, "info");
    await filters(annaPage).getByRole("link", { name: "Mir zugewiesen" }).click();
    await expect(inbox(annaPage).getByText(subject)).toBeVisible();
    // Dort sind alle ihre: Keine Zeile trägt die Marke.
    await expect(
      inbox(annaPage).getByRole("link", { name: new RegExp(subject) }),
    ).not.toContainText("Zugewiesen an");
    await inbox(annaPage).getByText(subject).click();
    await annaPage.getByRole("button", { name: "Zuweisen", exact: true }).click();
    await annaPage.getByRole("menuitemcheckbox", { name: "Erledigt" }).click();
    await annaPage.keyboard.press("Escape");
    await expect(annaPage.getByRole("article")).toContainText("Erledigt · Anna Weber");
    await expect
      .poll(() => assignmentOn("anna", "info", subject))
      .toEqual({ assignee: anna, state: "done" });
    await expect(inbox(annaPage).getByText(subject)).toBeHidden();
    await filters(annaPage).getByRole("link", { name: "Offen" }).click();
    await expect(inbox(annaPage).getByText(subject)).toBeHidden();
    await filters(annaPage).getByRole("link", { name: "Alle" }).click();
    await expect(inbox(annaPage).getByRole("link", { name: new RegExp(subject) })).toContainText(
      "Erledigt",
    );

    // Given to nobody again, the mail is open and unassigned.
    await page.reload();
    await page.getByRole("button", { name: "Zuweisen", exact: true }).click();
    await page.getByRole("menuitemcheckbox", { name: "Erledigt" }).click();
    await page.getByRole("menuitemradio", { name: "Niemandem" }).click();
    await expect.poll(() => assignmentOn("jonas", "info", subject)).toBeNull();
    await expect(page.getByRole("article")).not.toContainText("Zugewiesen");
  });

  test("„Mir zugewiesen“ zeigt keine wieder vorgelegte Mail, die niemandem gehört", async ({
    page,
  }) => {
    // Wiedervorlage in info@: the mail is back in the inbox, unread, with Kontext's keyword.
    const subject = unique("Wieder vorgelegt, niemandem");
    await addMail("jonas", "info", subject);
    const { accountId } = await sharedInbox("jonas", "info");
    const id = (await findMails("jonas", "info", [subject]))[0]!.id;
    await jmapAs("jonas").call("Email/set", {
      accountId,
      update: { [id]: { "keywords/$seen": null, "keywords/kontext.resurfaced": true } },
    });
    await login(page, "jonas");
    await openMailbox(page, "info");
    await expect(inbox(page).getByText(subject)).toBeVisible();
    await filters(page).getByRole("link", { name: "Mir zugewiesen" }).click();
    await expect(page).toHaveURL(/assigned=mine/);
    await expect(inbox(page).getByText(subject)).toBeHidden();
  });

  test("bietet nur die Mitglieder des Postfachs an", async ({ page }) => {
    // rechnung@: Jonas and Anna; Sandra is only in info@, Max in neither.
    const subject = unique("Rechnung offen");
    await addMail("jonas", "rechnung", subject);
    await login(page, "jonas");
    await openMailbox(page, "rechnung");
    await inbox(page).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await page.getByRole("button", { name: "Zuweisen", exact: true }).click();
    await expect(page.getByRole("menuitemradio", { name: "Anna Weber" })).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "Mir zuweisen" })).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "Sandra Klein" })).toHaveCount(0);
    await expect(page.getByRole("menuitemradio", { name: "Max Becker" })).toHaveCount(0);
  });

  test("wer ein gemeinsames Postfach nur liest, bekommt kein „Zuweisen“", async ({ page }) => {
    // rechnung@ shared with Max "Nur lesen" (server/company/sharing.ts READ_ONLY): Stalwart gives
    // maySetKeywords but not maySetMetadata, and refuses the assignment ("forbidden").
    const subject = unique("Nur gelesen");
    await addMail("jonas", "rechnung", subject);
    const { accountId, inboxId } = await sharedInbox("jonas", "rechnung");
    const max = await personalAccountId("max");
    const share = (rights: Record<string, boolean> | null) =>
      jmapAs("jonas").call("Mailbox/set", {
        accountId,
        update: { [inboxId]: { [`shareWith/${max}`]: rights } },
      });
    await share({ mayReadItems: true, maySetSeen: true });
    try {
      await login(page, "max");
      await page.goto(`/mail/${accountId}/${inboxId}`);
      await inbox(page).getByText(subject).click();
      await expect(page.getByRole("heading", { name: subject })).toBeVisible();
      await expect(page.getByRole("button", { name: "Zuweisen", exact: true })).toHaveCount(0);
    } finally {
      await share(null);
    }
  });

  test("in einer Unterhaltung mit mehreren Namen bleibt ihre Zahl neben dem Abzeichen", async ({
    page,
  }) => {
    const subject = unique("Heizlast Dachgeschoss");
    const first = `${crypto.randomUUID()}@kunde.test`;
    for (const [index, fromName] of [
      "Paula Kremer",
      "Maximilian Lang",
      "Friederike Roth",
    ].entries())
      await deliverMail({
        from: `person${index}@kunde.test`,
        fromName,
        to: address("info"),
        subject: index ? `Re: ${subject}` : subject,
        body: "Wann kommen Sie?",
        ...(index ? { inReplyTo: first } : { messageId: first }),
      });
    const { accountId } = await sharedInbox("jonas", "info");
    const client = jmapAs("jonas");
    const mails = () => mailsWithSubject(client, accountId, [subject, `Re: ${subject}`], []);
    await expect.poll(async () => (await mails()).length).toBe(3);
    // Markiert und zugewiesen: Flagge und Abzeichen nehmen den Namen Platz.
    const marked = {
      "keywords/$flagged": true,
      [`metadata/${NAMESPACE}`]: { assignee: await personalAccountId("jonas") },
    };
    await client.call(
      "Email/set",
      { accountId, update: Object.fromEntries((await mails()).map(({ id }) => [id, marked])) },
      ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail", "urn:ietf:params:jmap:metadata"],
    );
    await login(page);
    await page.evaluate(() => window.localStorage.setItem("kontext.mail.threads", "on"));
    await page.reload();
    await openMailbox(page, "info");
    const line = inbox(page).getByRole("link", { name: new RegExp(subject) });
    await expect(line).toContainText("Zugewiesen an Jonas Weber");
    await expect(line).toContainText("3 Mails in dieser Unterhaltung");
    // Lange Namen kürzen sich, die Zahl nicht: ganz zu sehen, nicht abgeschnitten.
    await expect(line.getByText("3", { exact: true })).toBeInViewport({ ratio: 1 });
  });

  test("im eigenen Postfach gibt es nichts zuzuweisen", async ({ page }) => {
    const subject = unique("Nur für mich");
    await addMail("jonas", "jonas", subject);
    await login(page, "jonas");
    await inbox(page).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await expect(page.getByRole("button", { name: "Zuweisen", exact: true })).toHaveCount(0);
    await expect(filters(page).getByRole("link", { name: "Mir zugewiesen" })).toHaveCount(0);
  });
});

test.describe("Mails zuweisen am Handy @phone", () => {
  test("nimmt eine Mail aus info@ und findet sie unter „Mir zugewiesen“ @phone", async ({
    page,
  }) => {
    const subject = unique("Rückruf Wartung");
    await addMail("sandra", "info", subject);
    const { accountId, inboxId } = await sharedInbox("sandra", "info");
    await login(page, "sandra");
    await page.goto(`/mail/${accountId}/${inboxId}`);
    await inbox(page).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await page.getByRole("button", { name: "Zuweisen", exact: true }).click();
    await page.getByRole("menuitemradio", { name: "Mir zuweisen" }).click();
    await expect(page.getByRole("article")).toContainText("Zugewiesen an Sandra Klein");
    await page.getByRole("button", { name: "Zurück" }).click();
    await filters(page).getByRole("link", { name: "Mir zugewiesen" }).click();
    await expect(inbox(page).getByText(subject)).toBeVisible();
    const width = page.viewportSize()?.width ?? 0;
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });

  test("Archivieren hakt ab, „Rückgängig“ öffnet die Zuweisung wieder @phone", async ({ page }) => {
    const subject = unique("Archiviert Handy");
    await addMail("sandra", "info", subject);
    const sandra = await personalAccountId("sandra");
    await assign("sandra", "info", subject, sandra);
    const { accountId, inboxId } = await sharedInbox("sandra", "info");
    await login(page, "sandra");
    await page.goto(`/mail/${accountId}/${inboxId}`);
    await inbox(page).getByText(subject).click();
    await page.getByRole("button", { name: "Archivieren", exact: true }).click();
    await expect(page.getByText("Archiviert und erledigt")).toBeVisible();
    await expect
      .poll(() => assignmentOn("sandra", "info", subject))
      .toEqual({ assignee: sandra, state: "done" });
    await page.getByRole("status").getByRole("button", { name: "Rückgängig" }).click();
    await expect(inbox(page).getByText(subject)).toBeVisible();
    await expect.poll(() => assignmentOn("sandra", "info", subject)).toEqual({ assignee: sandra });
  });

  test("„Alle mir zugewiesenen“ am Handy @phone", async ({ page }) => {
    const subject = unique("Zugewiesen Handy");
    await addMail("sandra", "info", subject);
    await assign("sandra", "info", subject, await personalAccountId("sandra"));
    await login(page, "sandra");
    await page
      .getByRole("link", { name: /sandra@/ })
      .first()
      .click();
    await allAssigned(page).click();
    const row = page
      .getByRole("list", { name: "Alle mir zugewiesenen" })
      .getByRole("link", { name: new RegExp(subject) });
    await expect(row.getByText("info@weber-haustechnik.test", { exact: true })).toBeVisible();
    await row.click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  });
});

test.describe("Alle mir zugewiesenen", () => {
  test("„Alle mir zugewiesenen“: aus info@ und rechnung@, geöffnet im Postfach", async ({
    page,
  }) => {
    const fromInfo = unique("Zugewiesen info");
    const fromInvoices = unique("Zugewiesen rechnung");
    const toAnna = unique("Zugewiesen Anna");
    await addMail("jonas", "info", fromInfo);
    await addMail("jonas", "rechnung", fromInvoices);
    await addMail("jonas", "info", toAnna);
    const jonas = await personalAccountId("jonas");
    await assign("jonas", "info", fromInfo, jonas);
    await assign("jonas", "rechnung", fromInvoices, jonas);
    await assign("jonas", "info", toAnna, await personalAccountId("anna"));
    await login(page, "jonas");
    // Der Zähler nennt die offenen Zuweisungen (andere Tests geben Jonas weitere).
    await expect(allAssigned(page)).toHaveText(/Alle mir zugewiesenen\s*[1-9]\d*$/);
    await allAssigned(page).click();
    await expect(allAssigned(page)).toHaveAttribute("aria-current", "page");
    const list = page.getByRole("list", { name: "Alle mir zugewiesenen" });
    const row = list.getByRole("link", { name: new RegExp(fromInfo) });
    await expect(row.getByText("info@weber-haustechnik.test", { exact: true })).toBeVisible();
    await expect(
      list
        .getByRole("link", { name: new RegExp(fromInvoices) })
        .getByText("rechnung@weber-haustechnik.test", { exact: true }),
    ).toBeVisible();
    await expect(list.getByText(toAnna)).toHaveCount(0);
    await expect(row).not.toContainText("Zugewiesen an");
    await row.click();
    await expect(page.getByRole("heading", { name: fromInfo })).toBeVisible();
    await expect(page.getByRole("article")).toContainText("Zugewiesen an Jonas Weber");

    // Erledigt fällt sie heraus, wie im Filter des Ordners.
    await page.getByRole("button", { name: "Zuweisen", exact: true }).click();
    await page.getByRole("menuitemcheckbox", { name: "Erledigt" }).click();
    await page.keyboard.press("Escape");
    await expect
      .poll(() => assignmentOn("jonas", "info", fromInfo))
      .toMatchObject({
        state: "done",
      });
    await page.reload();
    await expect(list.getByText(fromInvoices)).toBeVisible();
    await expect(list.getByText(fromInfo)).toHaveCount(0);
  });

  test("Archivieren hakt ab, „Rückgängig“ öffnet die Zuweisung wieder", async ({ page }) => {
    const subject = unique("Archiviert erledigt");
    await addMail("jonas", "info", subject);
    const jonas = await personalAccountId("jonas");
    await assign("jonas", "info", subject, jonas);
    await login(page, "jonas");
    await openMailbox(page, "info");
    await inbox(page).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await page.keyboard.press("e");
    await expect(page.getByText("Archiviert und erledigt")).toBeVisible();
    await expect
      .poll(() => assignmentOn("jonas", "info", subject))
      .toEqual({ assignee: jonas, state: "done" });
    await page.keyboard.press("z");
    await expect(inbox(page).getByText(subject)).toBeVisible();
    await expect.poll(() => assignmentOn("jonas", "info", subject)).toEqual({ assignee: jonas });
  });

  test("Archivieren beim Anlegen einer Aufgabe lässt die Zuweisung offen", async ({ page }) => {
    const subject = unique("Archiviert mit Aufgabe");
    await addMail("jonas", "info", subject);
    const jonas = await personalAccountId("jonas");
    await assign("jonas", "info", subject, jonas);
    await login(page, "jonas");
    await openMailbox(page, "info");
    await inbox(page).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await page.keyboard.press("t");
    const dialog = page.getByRole("dialog", { name: "Aufgabe aus dieser Mail" });
    await dialog.getByLabel("Mail danach archivieren").check();
    await dialog.getByRole("button", { name: "Aufgabe erstellen" }).click();
    await expect(dialog).toBeHidden();
    // Aus der Liste ist sie sofort; „Rückgängig“ kommt erst, wenn der Server geantwortet hat.
    await expect(page.getByRole("button", { name: "Rückgängig" })).toBeVisible();
    await expect(inbox(page).getByText(subject)).toHaveCount(0);
    expect(await assignmentOn("jonas", "info", subject)).toEqual({ assignee: jonas });
  });

  test("„Alle mir zugewiesenen“ heißt anders als der Filter „Mir zugewiesen“ im Ordner", async ({
    page,
  }) => {
    await login(page, "jonas");
    await openMailbox(page, "info");
    await expect(filters(page).getByRole("link", { name: "Mir zugewiesen" })).toBeVisible();
    await expect(allAssigned(page)).toBeVisible();
    await expect(page.getByRole("link", { name: /^Mir zugewiesen\s*\d*$/ })).toHaveCount(1);
  });
});
