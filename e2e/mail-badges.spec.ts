import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  addMail,
  jmapAs,
  login,
  mailboxAccountId,
  mailsWithSubject,
  personalAccountId,
  unique,
} from "./helpers";

const NAMESPACE = "kontext.firsttris.github.io";
const METADATA = [
  "urn:ietf:params:jmap:core",
  "urn:ietf:params:jmap:mail",
  "urn:ietf:params:jmap:metadata",
];

/**
 * Das Abzeichen eines gemeinsamen Postfachs in „Alle Posteingänge“ (#562): Ein Screenreader liest,
 * welches Postfach es ist, und in voller Zeile bleibt der Name bis zum @,
 * statt bis aufs Symbol zu schrumpfen. Eine Kategorie dahinter kürzt sich dafür mit „…“, statt
 * mitten im Wort abgeschnitten zu werden (am Handy geprüft).
 */
const mailboxBadge = async (page: Page, narrowList: boolean) => {
  const subject = unique("Anfrage Wärmepumpe mit Speicher");
  const client = jmapAs("jonas");
  const info = await mailboxAccountId("jonas", "info");
  // Von jemandem, mit dem es noch keine Mails gab: Die Zeile trägt auch „Erster Kontakt“.
  const sender = { name: "Erika Test", email: `erika.${Date.now()}@example.test` };
  await addMail("jonas", "info", subject, sender, undefined, true);
  try {
    const [mail] = await mailsWithSubject(client, info, [subject], []);
    await client.call(
      "Email/set",
      {
        accountId: info,
        update: {
          [mail!.id]: {
            [`metadata/${NAMESPACE}`]: { assignee: await personalAccountId("anna") },
            "keywords/wartet-auf-antwort": true,
          },
        },
      },
      METADATA,
    );
    await login(page);
    // Die schmalste Liste neben einer offenen Mail.
    if (narrowList) await page.setViewportSize({ width: 800, height: 900 });
    await page.goto("/mail/all/inbox");
    const row = page
      .getByRole("list", { name: "Alle Posteingänge" })
      .getByRole("link", { name: /Gemeinsames Postfach info@weber-haustechnik\.test/ })
      .filter({ hasText: subject });
    await expect(row).toContainText("Erster Kontakt");
    await expect(row).toContainText("Anna");

    const kept = row.getByText("info@", { exact: true });
    const badge = kept.locator("..");
    const box = (locator: Locator) => locator.boundingBox().then((found) => found!);
    const [keptBox, badgeBox, rowBox] = await Promise.all([box(kept), box(badge), box(row)]);
    expect(keptBox.width).toBeGreaterThan(20);
    // Ganz im Abzeichen, und das Abzeichen in der Zeile, nicht an ihrem Ende abgeschnitten.
    expect(keptBox.x + keptBox.width).toBeLessThanOrEqual(badgeBox.x + badgeBox.width);
    expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);

    // Eine Adresse mit Bindestrich bleibt einzeilig. Kein Postfach der Testdaten hat einen, darum
    // bekommt der Name ihn hier von Hand.
    await kept.evaluate((name) => {
      name.textContent = "kunden-dienst-nord@";
    });
    const hyphened = await box(row.getByText("kunden-dienst-nord@", { exact: true }));
    expect(hyphened.height).toBe(keptBox.height);

    const category = row.getByText("Wartet auf Antwort", { exact: true });
    await expect(category).toBeAttached();
    // In der schmalsten Liste reicht neben „Erster Kontakt“ und „info@“ der Platz nicht
    // sicher für „● W…“: Dort schneidet die Zeile weiter ab (docs/internals/mail-ui.md).
    if (narrowList) return;
    // Sonst steht die Kategorie ganz in der Zeile, die sie abschneiden würde: gekürzt, nicht
    // angeschnitten.
    const overhang = await category.evaluate((name) => {
      const chip = name.closest(".rounded-full") ?? name;
      const above = (element: Element | null): Element[] =>
        element ? [element, ...above(element.parentElement)] : [];
      const clip = above(chip.parentElement).find(
        (element) => getComputedStyle(element).overflow === "hidden",
      );
      return chip.getBoundingClientRect().right - (clip?.getBoundingClientRect().right ?? Infinity);
    });
    expect(overhang).toBeLessThanOrEqual(0.5);
  } finally {
    const ids = (await mailsWithSubject(client, info, [subject], [])).map((found) => found.id);
    if (ids.length) await client.call("Email/set", { accountId: info, destroy: ids });
  }
};

test("Postfach-Abzeichen: vorgelesen und in voller Zeile nie nur das Symbol (#562)", async ({
  page,
}) => mailboxBadge(page, true));

test("Postfach-Abzeichen am Handy @phone", async ({ page }) => mailboxBadge(page, false));
