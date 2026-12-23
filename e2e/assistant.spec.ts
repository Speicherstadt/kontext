import { expect, type Page, test } from "@playwright/test";
import { choose, login } from "./helpers";

const ANSWER = "Der Entwurf an Frau Keller liegt in „Entwürfe“.";
const DONE = "Entwurf an petra.keller@keller-elektro.test liegt in „Entwürfe“ von Jonas Weber.";

/**
 * Setting it up goes through the real server; asking does not, as CI has no Claude API key:
 * there the page gets an assistant that answers like Claude after create_draft. The loop itself is tested in server/assistant/agent.test.ts.
 */
const withAssistant = async (page: Page) => {
  const asked: unknown[] = [];
  await page.route("**/api/assistant", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { enabled: true, recipient: "Claude (Anthropic)" } });
    asked.push(route.request().postDataJSON());
    return route.fulfill({ json: { text: ANSWER, done: [DONE], incomplete: false } });
  });
  return asked;
};

const ask = async (page: Page, question: string) => {
  await page.getByRole("textbox", { name: "Frage an den Assistenten" }).fill(question);
  await page.getByRole("textbox", { name: "Frage an den Assistenten" }).press("Enter");
};

test.describe("Assistent im Chat", () => {
  test("die Firmenverwaltung trägt den Zugang ein und schaltet ihn an, dann steht er im Chat", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/chat");
    await expect(page.getByRole("navigation", { name: "Kanäle" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Assistent" })).toHaveCount(0);

    await page.goto("/settings?section=company-ai");
    const access = page.getByRole("region", { name: "Zugang zum Sprachmodell" });
    const card = page.getByRole("region", { name: "Assistent im Chat" });
    const shown = card.getByRole("switch", { name: "Assistent für alle anzeigen" });
    const key = access.getByLabel("API-Schlüssel");
    await expect(card).toContainText("Dafür oben erst den Zugang zum Sprachmodell eintragen.");
    await key.fill("sk-ant-api03-e2e-nur-ein-test-schluessel-ABCD");
    try {
      await access.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByRole("status")).toHaveText("Gespeichert");
      // Only the end of the key is shown again.
      await expect(key).toHaveAttribute("placeholder", "…ABCD");
      await expect(key).toHaveValue("");

      // The access alone switches nothing on.
      await expect(shown).not.toBeChecked();
      await shown.click();
      await choose(card.getByLabel("Modell"), "Claude Haiku 5.5 – günstiger, einfacher");
      await card.getByRole("button", { name: "Speichern" }).click();
      await expect(card.getByRole("button", { name: "Speichern" })).toBeDisabled();
      await page.goto("/chat");
      await expect(page.getByRole("link", { name: "Assistent" })).toBeVisible();

      // Off for everyone, the access stays.
      await page.goto("/settings?section=company-ai");
      await expect(card.getByLabel("Modell")).toContainText("Claude Haiku 5.5");
      await shown.click();
      await card.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByRole("status")).toHaveText("Gespeichert");
      await expect(key).toHaveAttribute("placeholder", "…ABCD");
      await page.goto("/chat");
      await expect(page.getByRole("navigation", { name: "Kanäle" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Assistent" })).toHaveCount(0);
    } finally {
      await page.goto("/settings?section=company-ai");
      await access.getByRole("button", { name: "Zugang entfernen" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Zugang entfernen" }).click();
      await expect(page.getByRole("status")).toHaveText("Der Zugang ist entfernt");
    }
    await page.goto("/chat");
    await expect(page.getByRole("navigation", { name: "Kanäle" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Assistent" })).toHaveCount(0);
  });

  test("beantwortet eine Frage und nennt den angelegten Entwurf", async ({ page }) => {
    const asked = await withAssistant(page);
    await login(page);
    await page.goto("/chat");
    await page.getByRole("link", { name: "Assistent" }).click();
    await expect(page.getByRole("heading", { name: "Assistent" })).toBeVisible();
    await expect(page.getByText("gehen an Claude (Anthropic)")).toBeVisible();
    await ask(page, "Schreib Frau Keller, dass wir Dienstag kommen.");
    await expect(page.getByText(ANSWER)).toBeVisible();
    await expect(page.getByRole("list", { name: "Angelegt" })).toContainText(DONE);
    expect(asked).toEqual([
      { messages: [{ role: "user", text: "Schreib Frau Keller, dass wir Dienstag kommen." }] },
    ]);
    await page.getByRole("button", { name: "Neues Gespräch" }).click();
    await expect(page.getByText(ANSWER)).toHaveCount(0);
  });
});

test.describe("Assistent am Handy @phone", () => {
  test("fragt aus der Chat-Liste und kommt zurück @phone", async ({ page }) => {
    await withAssistant(page);
    await login(page);
    await page.goto("/chat");
    await page.getByRole("link", { name: /^Assistent/ }).click();
    await ask(page, "Was gab es zuletzt mit Keller Elektro?");
    await expect(page.getByText(ANSWER)).toBeVisible();
    await page.getByRole("button", { name: "Zurück zu den Chats" }).click();
    await expect(page.getByRole("heading", { name: "Chat" })).toBeVisible();
  });
});
