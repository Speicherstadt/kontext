import { expect, type Page, test } from "@playwright/test";
import { assertSetOk } from "../src/jmap/client";
import {
  address,
  jmapAs,
  loginAt,
  mailboxWithRole,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";

/** Einen Entwurf öffnen, den jemand anders angelegt hat, etwa ein Assistent über MCP. */

const LONG_ADDRESS = "buchhaltung-und-einkauf@enno-und-jens-haustechnik.example";

/** Eine Antwort als Entwurf: oben der eigene Text, darunter ein Zitat, das nicht auf den Bildschirm passt. */
const addReplyDraft = async (subject: string) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const drafts = await mailboxWithRole(client, accountId, "drafts");
  const quote = Array.from({ length: 60 }, (_, line) => `<p>Zitat ${line + 1}</p>`).join("");
  const result = await client.call("Email/set", {
    accountId,
    create: {
      m: {
        mailboxIds: { [drafts]: true },
        keywords: { $draft: true, $seen: true },
        from: [{ name: "Jonas Weber", email: address("jonas") }],
        to: [{ name: null, email: LONG_ADDRESS }],
        subject,
        inReplyTo: ["anfrage@example.test"],
        bodyValues: { b: { value: `<p>Gern, bis morgen.</p><blockquote>${quote}</blockquote>` } },
        htmlBody: [{ partId: "b", type: "text/html" }],
      },
    },
  });
  assertSetOk(result, "Email/set");
  return { accountId, drafts };
};

const openDraft = async (page: Page, subject: string) => {
  const { accountId, drafts } = await addReplyDraft(subject);
  await loginAt(page, `/mail/${accountId}/${drafts}`);
  await page.getByRole("list", { name: "Entwürfe" }).getByText(subject).click();
  const form = page.getByRole("form", { name: "Neue Mail" });
  await expect(form.getByLabel("Betreff")).toHaveValue(subject);
  const text = form.getByRole("textbox", { name: "Ihre Nachricht …" });
  await expect(text).toContainText("Zitat 60");
  return { form, text };
};

test("am Handy öffnet ein Entwurf oben und ohne Tastatur @phone", async ({ page }) => {
  const subject = unique("Partner werden");
  try {
    const { form, text } = await openDraft(page, subject);
    await expect(form).toBeFocused();
    await expect(text.getByText("Gern, bis morgen.")).toBeInViewport();
  } finally {
    await removeMails("jonas", "jonas", [subject]);
  }
});

test("am Handy steht die Adresse in einer Zeile mit „An“ und „Cc / Bcc“ @phone", async ({
  page,
}) => {
  const subject = unique("Partner werden");
  try {
    const { form } = await openDraft(page, subject);
    const middle = async (locator: ReturnType<Page["locator"]>) => {
      const box = (await locator.boundingBox())!;
      return box.y + box.height / 2;
    };
    const chip = await middle(form.getByTitle(LONG_ADDRESS));
    const field = form.getByRole("combobox", { name: "An", exact: true });
    for (const other of [
      field,
      form.getByText("An", { exact: true }),
      form.getByRole("button", { name: "Cc / Bcc" }),
    ])
      expect(Math.abs((await middle(other)) - chip)).toBeLessThanOrEqual(1);
    // Die Leiste zum Formatieren bleibt eine Zeile, alles darin ist durch Wischen zu erreichen.
    const bar = form.getByRole("toolbar");
    expect((await bar.boundingBox())!.height).toBeLessThan(50);
    await bar.getByRole("button", { name: "Tabelle" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
  } finally {
    await removeMails("jonas", "jonas", [subject]);
  }
});

test("am Desktop geht es in der Antwort über dem Zitat weiter", async ({ page }) => {
  const subject = unique("Partner werden");
  try {
    const { text } = await openDraft(page, subject);
    await expect(text).toBeFocused();
    await expect(text.getByText("Gern, bis morgen.")).toBeInViewport();
    await page.keyboard.type("Hallo! ");
    await expect(text.locator("p").first()).toHaveText("Hallo! Gern, bis morgen.");
  } finally {
    await removeMails("jonas", "jonas", [subject]);
  }
});
