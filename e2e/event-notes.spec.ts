import { expect, type Page, test } from "@playwright/test";
import { teamsInvitationHtml, teamsJoinLink } from "../dev/seed-teams";
import { berlinDay } from "./berlin";
import { jmapAs, login, personalAccountId, unique } from "./helpers";
import { atRest } from "./motion";

// Notizen eines Termins in HTML, wie Outlook eine Teams-Einladung schreibt, und als Text (#575).

const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

type Stored = { title: string; description?: string; descriptionContentType?: string };

/** Ein Termin morgen um 11 Uhr in Jonas' Kalender, am UI vorbei angelegt, ohne Einladungen. */
const addEvent = async (event: Record<string, unknown>) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const { list } = await client.call<{ list: { id: string; isDefault: boolean }[] }>(
    "Calendar/get",
    { accountId },
    CALENDARS,
  );
  const calendar = list.find((c) => c.isDefault) ?? list[0]!;
  const { created } = await client.call<{ created: Record<string, { id: string }> }>(
    "CalendarEvent/set",
    {
      accountId,
      sendSchedulingMessages: false,
      create: {
        e: {
          calendarIds: { [calendar.id]: true },
          start: `${berlinDay(1)}T11:00:00`,
          timeZone: "Europe/Berlin",
          duration: "PT45M",
          ...event,
        },
      },
    },
    CALENDARS,
  );
  const { id } = created.e!;
  return {
    id,
    /** Titel und Notizen, wie Stalwart sie gespeichert hat. */
    stored: async () => {
      const { list: found } = await client.call<{ list: Stored[] }>(
        "CalendarEvent/get",
        { accountId, ids: [id], properties: ["title", "description", "descriptionContentType"] },
        CALENDARS,
      );
      return found[0]!;
    },
    remove: () => client.call("CalendarEvent/set", { accountId, destroy: [id] }, CALENDARS),
  };
};

const open = async (page: Page, id: string) => {
  await page.goto(`/calendar?date=${berlinDay(1)}&event=${id}`);
  return page.getByRole("dialog");
};

const save = async (page: Page) => {
  await page.getByRole("dialog").getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Speichern" })).toBeHidden();
};

test.describe("Notizen eines Termins", () => {
  test("Teams-Einladung in HTML: lesbar, Link klickbar, nichts von außen; Bearbeiten verliert nichts", async ({
    page,
  }) => {
    const title = unique("Abstimmung Elektroplanung");
    const event = await addEvent({
      title,
      description: teamsInvitationHtml,
      descriptionContentType: "text/html",
    });
    const fetched: string[] = [];
    page.on("request", (request) => {
      if (/teams\.cdn\.office\.net/.test(request.url())) fetched.push(request.url());
    });
    try {
      await login(page);
      const dialog = await open(page, event.id);
      const notes = dialog.frameLocator("iframe[title='Notizen']");
      const join = notes.getByRole("link", { name: "Besprechung jetzt beitreten" });
      await expect(join).toHaveAttribute("href", teamsJoinLink);
      await expect(join).toHaveAttribute("target", "_blank");
      await expect(join).toHaveAttribute("rel", "noopener noreferrer");
      await expect(notes.getByText("385 216 904 117")).toBeVisible();
      await expect(dialog).not.toContainText("<div");
      await expect(notes.locator("body")).not.toContainText("<div");
      expect(fetched).toEqual([]);

      // Nur der Titel ändert sich: Die Notizen bleiben HTML.
      await dialog.getByRole("button", { name: "Bearbeiten" }).click();
      const field = dialog.getByLabel("Notizen");
      await expect(field).toHaveValue(
        new RegExp(`Besprechung jetzt beitreten <${teamsJoinLink.replace(/[?.]/g, "\\$&")}>`),
      );
      await expect(field).not.toHaveValue(/<div|style=/);
      await dialog.getByLabel("Titel").fill(`${title} neu`);
      await save(page);
      await expect
        .poll(event.stored)
        .toMatchObject({ title: `${title} neu`, descriptionContentType: "text/html" });
      expect((await event.stored()).description).toContain(`href="${teamsJoinLink}"`);

      // Die Notizen ändern sich: Sie werden Text, der Link bleibt als Adresse.
      await open(page, event.id);
      await page.getByRole("dialog").getByRole("button", { name: "Bearbeiten" }).click();
      const notesField = page.getByRole("dialog").getByLabel("Notizen");
      const text = await notesField.inputValue();
      await notesField.fill(`Bitte Pläne mitbringen.\n\n${text}`);
      await save(page);
      await expect
        .poll(async () => (await event.stored()).description)
        .toMatch(/^Bitte Pläne mitbringen\./);
      const changed = await event.stored();
      expect(changed.descriptionContentType ?? "text/plain").toBe("text/plain");
      expect(changed.description).toContain(`<${teamsJoinLink}>`);
      expect(changed.description).not.toMatch(/<div|style=/);

      // Als Text `Linktext <Adresse>`: wieder ein Link mit seinem Text, ohne die lange Adresse (#582).
      const shown = (await open(page, event.id)).frameLocator("iframe[title='Notizen']");
      await expect(
        shown.getByRole("link", { name: "Besprechung jetzt beitreten" }),
      ).toHaveAttribute("href", teamsJoinLink);
      await expect(shown.locator("body")).not.toContainText(teamsJoinLink);
    } finally {
      await event.remove();
    }
  });
});

/**
 * Ein Link, dessen Text eine Teams-Adresse zeigt, der aber woanders hinführt: wie in einer Mail
 * fragt Kontext vor dem Öffnen (lib/link-check.ts); das Ziel beantwortet der Test selbst.
 */
const DECEPTIVE = `<p><a href="https://login.evil.example/teams">${teamsJoinLink}</a></p>`;

test.describe("Link-Schutz in Notizen", () => {
  test("ein Link, der eine Teams-Adresse zeigt, aber woanders hinführt, fragt vor dem Öffnen", async ({
    page,
    context,
  }) => {
    const opened: string[] = [];
    await context.route(/^https:\/\/login\.evil\.example\//, (route) =>
      route.fulfill({ contentType: "text/html", body: "<p>Ziel</p>" }),
    );
    context.on("page", (opener) => opened.push(opener.url()));
    const event = await addEvent({
      title: unique("Abstimmung Elektroplanung"),
      description: DECEPTIVE,
      descriptionContentType: "text/html",
    });
    try {
      await login(page);
      const dialog = await open(page, event.id);
      await dialog
        .frameLocator("iframe[title='Notizen']")
        .getByRole("link", { name: teamsJoinLink })
        .click();
      const ask = page.getByRole("dialog", { name: "Link öffnen?" });
      await expect(ask).toBeVisible();
      await expect(ask).toContainText("login.evil.example");
      await ask.getByRole("button", { name: "Abbrechen" }).click();
      expect(opened).toEqual([]);
    } finally {
      await event.remove();
    }
  });
});

test.describe("Statuszeile über Links in Notizen", () => {
  test("bleibt im Fenster, der Dialog bekommt keinen Scrollbalken und hüpft nicht", async ({
    page,
  }) => {
    const event = await addEvent({
      title: unique("Abstimmung Elektroplanung"),
      description: teamsInvitationHtml,
      descriptionContentType: "text/html",
    });
    try {
      await login(page);
      const dialog = await open(page, event.id);
      await expect(dialog).toBeVisible();
      await atRest(page);
      const box = await dialog.boundingBox();
      await dialog
        .frameLocator("iframe[title='Notizen']")
        .getByRole("link", { name: "Besprechung jetzt beitreten" })
        .hover();
      const line = page
        .getByText("teams.microsoft.com", { exact: true })
        .first()
        .locator("xpath=ancestor::div[@aria-hidden='true'][1]");
      await expect(line).toBeInViewport({ ratio: 1 });
      // Im mit `translate` zentrierten Dialog stand die Zeile zu weit rechts: ein Scrollbalken.
      expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
      expect(await dialog.boundingBox()).toEqual(box);
    } finally {
      await event.remove();
    }
  });

  test("Esc blendet sie aus, erst das nächste schließt den Termin", async ({ page }) => {
    const event = await addEvent({
      title: unique("Abstimmung Elektroplanung"),
      description: teamsInvitationHtml,
      descriptionContentType: "text/html",
    });
    try {
      await login(page);
      const dialog = await open(page, event.id);
      const notes = dialog.frameLocator("iframe[title='Notizen']");
      const join = notes.getByRole("link", { name: "Besprechung jetzt beitreten" });
      const host = page.getByText("teams.microsoft.com", { exact: true });
      // Zuerst liegt der Fokus im Dialog, dann im Frame der Notizen.
      for (const focus of [() => dialog.focus(), () => join.focus()]) {
        await notes.getByText("385 216 904 117").hover();
        await focus();
        await join.hover();
        await expect(host).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(host).toBeHidden();
        await expect(dialog).toBeVisible();
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    } finally {
      await event.remove();
    }
  });
});

test.describe("Links als Text mit Adresse in spitzen Klammern (#582)", () => {
  test("eine Teams-Einladung aus Text zeigt den Linktext ohne lange Adresse", async ({ page }) => {
    const event = await addEvent({
      title: unique("Teams aus Text"),
      description: `Microsoft Teams-Besprechung\nJetzt an der Besprechung teilnehmen<${teamsJoinLink}>\nBesprechungs-ID: 385 216 904 117`,
    });
    try {
      await login(page);
      const notes = (await open(page, event.id)).frameLocator("iframe[title='Notizen']");
      const join = notes.getByRole("link", { name: "Jetzt an der Besprechung teilnehmen" });
      await expect(join).toHaveAttribute("href", teamsJoinLink);
      await expect(join).toHaveAttribute("target", "_blank");
      await expect(notes.getByText("Besprechungs-ID: 385 216 904 117")).toBeVisible();
      await expect(notes.locator("body")).not.toContainText(teamsJoinLink);
    } finally {
      await event.remove();
    }
  });

  test("ein Linktext, der eine andere Domain nennt als das Ziel, fragt vor dem Öffnen", async ({
    page,
    context,
  }) => {
    const opened: string[] = [];
    await context.route(/^https:\/\/login\.evil\.example\//, (route) =>
      route.fulfill({ contentType: "text/html", body: "<p>Ziel</p>" }),
    );
    context.on("page", (other) => opened.push(other.url()));
    const event = await addEvent({
      title: unique("Teams aus Text, gefälscht"),
      // Der Linktext ist eine Domain, das Ziel eine andere (lib/link-check.ts).
      description: "Beitreten: teams.microsoft.com<https://login.evil.example/teams>",
    });
    try {
      await login(page);
      const dialog = await open(page, event.id);
      await dialog
        .frameLocator("iframe[title='Notizen']")
        .getByRole("link", { name: "teams.microsoft.com" })
        .click();
      const ask = page.getByRole("dialog", { name: "Link öffnen?" });
      await expect(ask).toBeVisible();
      await expect(ask).toContainText("login.evil.example");
      await ask.getByRole("button", { name: "Abbrechen" }).click();
      expect(opened).toEqual([]);
    } finally {
      await event.remove();
    }
  });
});

test.describe("Eingeklappte Notizen (#583)", () => {
  test("Tab in eine eingeklappte Einladung klappt sie auf, der Link bleibt sichtbar", async ({
    page,
  }) => {
    const event = await addEvent({
      title: unique("Abstimmung Elektroplanung"),
      description: teamsInvitationHtml,
      descriptionContentType: "text/html",
    });
    try {
      await login(page);
      const dialog = await open(page, event.id);
      await expect(dialog.getByRole("button", { name: "Mehr anzeigen" })).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      const frame = dialog.frameLocator("iframe[title='Notizen']");
      await frame.getByRole("link", { name: "Besprechung jetzt beitreten" }).focus();
      await page.keyboard.press("Tab");
      const dialIn = frame.getByRole("link", { name: /\+49 69/ });
      await expect(dialIn).toBeFocused();
      await expect(dialog.getByRole("button", { name: "Weniger anzeigen" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      await expect(dialIn).toBeInViewport();
    } finally {
      await event.remove();
    }
  });
});

test.describe("Notizen eines Termins am Handy @phone", () => {
  test("Adressen in Notizen aus Text sind Links", async ({ page }) => {
    const event = await addEvent({
      title: unique("Aufmaß Keller"),
      description: "Plan: https://bau.test/plan.pdf\nBitte ausdrucken.",
    });
    try {
      await login(page);
      const dialog = await open(page, event.id);
      const link = dialog.getByRole("link", { name: "https://bau.test/plan.pdf" });
      await expect(link).toHaveAttribute("href", "https://bau.test/plan.pdf");
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(dialog.getByText("Bitte ausdrucken.")).toBeVisible();
    } finally {
      await event.remove();
    }
  });

  test("lange Notizen sind eingeklappt, Bearbeiten bleibt ohne Scrollen erreichbar (#583)", async ({
    page,
  }) => {
    const event = await addEvent({
      title: unique("Abstimmung Elektroplanung"),
      description: teamsInvitationHtml,
      descriptionContentType: "text/html",
    });
    try {
      await login(page);
      const dialog = await open(page, event.id);
      const more = dialog.getByRole("button", { name: "Mehr anzeigen" });
      await expect(more).toHaveAttribute("aria-expanded", "false");
      await expect(dialog.getByRole("button", { name: "Bearbeiten" })).toBeInViewport();

      await more.tap();
      await expect(dialog.getByRole("button", { name: "Weniger anzeigen" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      const last = dialog
        .frameLocator("iframe[title='Notizen']")
        .getByRole("link", { name: "Einwahl-PIN zurücksetzen" });
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
    } finally {
      await event.remove();
    }
  });
});

test.describe("HTML von Google Calendar in Notizen ohne HTML-Typ (#584)", () => {
  test("zeigt lesbaren Text mit klickbarem Link statt der Tags", async ({ page }) => {
    const event = await addEvent({
      title: unique("Planung Q4"),
      // Wie Google exportiert: HTML in der DESCRIPTION, ohne Typ, die Meet-Zeilen als Text.
      description:
        `<b>Ort:</b> Besprechungsraum 2<br>Unterlagen: <a href="https://drive.google.com/drive/folders/abc">Ordner in Drive</a>` +
        "\nMit Google Meet teilnehmen: https://meet.google.com/abc-defg-hij",
    });
    try {
      await login(page);
      const dialog = await open(page, event.id);
      const notes = dialog.frameLocator("iframe[title='Notizen']");
      await expect(notes.getByRole("link", { name: "Ordner in Drive" })).toHaveAttribute(
        "href",
        "https://drive.google.com/drive/folders/abc",
      );
      await expect(notes.getByText("Mit Google Meet teilnehmen:")).toBeVisible();
      await expect(
        notes.getByRole("link", { name: "https://meet.google.com/abc-defg-hij" }),
      ).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
      await expect(notes.locator("body")).not.toContainText("<b>");
      await expect(dialog).not.toContainText("<br>");
    } finally {
      await event.remove();
    }
  });
});
