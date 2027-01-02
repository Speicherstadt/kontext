import { type Cookie, expect, type Locator, type Page } from "@playwright/test";
import { DEV_DOMAIN, DEV_PASSWORD } from "../dev/config";
import { assertSetOk, createJmapClient, type JmapClient } from "../src/jmap/client";
import { createContact, deleteContact, listAddressBooks } from "../src/jmap/contacts";
import { applyDeputyPatches, loadDeputyObjects } from "../src/jmap/deputy";
import { listPrincipals } from "../src/jmap/principals";
import { revokePatches } from "../src/lib/deputy";
import { PORTS } from "./lane";
import { either } from "./ui-text";

export const STALWART = `http://127.0.0.1:${PORTS.stalwart}`;

export const address = (user: string) => `${user}@${DEV_DOMAIN}`;

/**
 * The session cookies of each person's last sign-in in this test worker: the next test of theirs
 * starts with them instead of the sign-in form (it takes a few seconds, and nearly every test signs
 * in). A session that has ended since (signed out, locked, new password) leads to the form again.
 */
const sessions = new Map<string, Cookie[]>();

/** "Verwerfen" for a mail with something written: it asks first. */
export const discardWritten = async (page: Page) => {
  const discard = either("mail_discard");
  await page
    .getByRole("form", { name: either("mail_compose") })
    .getByRole("button", { name: discard })
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: discard }).click();
};

/** Ein Schalter der Mail, die gerade geschrieben wird, aus „Weitere Aktionen“; das Menü ist danach zu. */
export const switchOn = async (page: Page, name: string) => {
  await page
    .getByRole("form", { name: "Neue Mail" })
    .getByRole("button", { name: "Weitere Aktionen" })
    .click();
  const item = page.getByRole("menuitemcheckbox", { name });
  await item.click();
  await expect(item).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(item).toHaveCount(0);
};

/** Eine Anmeldung ohne Ziel öffnet die Startseite (src/components/shell/open-with.ts). */
export const landsOnStart = (page: Page) => expect(page).toHaveURL(/\/start$/);

/** Gleich nach einer Anmeldung über das Formular in den eigenen Posteingang. */
export const goOnToMail = async (page: Page) => {
  await landsOnStart(page);
  await page.goto("/mail");
  await expect(page).toHaveURL(/\/mail\//);
};

const signInWithForm = async (page: Page, user: string) => {
  await page.goto("/login");
  await page.getByLabel(either("login_email")).fill(address(user));
  await page.getByLabel(either("login_password")).fill(DEV_PASSWORD);
  await page.getByRole("button", { name: either("login_submit") }).click();
  await goOnToMail(page);
  sessions.set(user, await page.context().cookies());
};

/**
 * Whether the kept session still holds, asked of the server rather than read from where the app
 * lands: /jmap/session answers only while the Kontext session and the Stalwart sign-in behind it
 * are both valid (a new password ends the latter). Waiting for the app to bounce to /login raced
 * its own redirect: the URL could still show /mail when the bounce came, or a goto("/login") of
 * ours could abort the app's (net::ERR_ABORTED).
 */
const signedInWithKept = async (page: Page, user: string, to?: string) => {
  const kept = sessions.get(user);
  if (!kept) return false;
  await page.context().addCookies(kept);
  if ((await page.context().request.get("/jmap/session")).ok()) {
    await page.goto(to ?? "/mail");
    if (!to) await expect(page).toHaveURL(/\/mail\//);
    return true;
  }
  sessions.delete(user);
  // Erst weg von einer noch offenen App: Ohne Sitzung liefe sie selbst nach /login und bräche page.goto ab.
  await page.goto("about:blank");
  await page.context().clearCookies();
  return false;
};

/**
 * The tour of the first start counts as seen on this browser (src/features/tour/seen.ts), for every
 * page of the test: it would cover the app in every test not about it. Added to what is there, so
 * two people signed in side by side both have it. Also for sign-ins past `login()` (a new
 * employee, an agent's OAuth sign-in): the modal tour hides the rest of the page from the roles.
 */
export const skipTour = (page: Page, email: string) =>
  page.context().addInitScript((who) => {
    const key = "kontext.tour.seen";
    try {
      const seen = JSON.parse(window.localStorage.getItem(key) ?? "[]");
      const list = Array.isArray(seen) ? seen : [];
      if (!list.includes(who)) window.localStorage.setItem(key, JSON.stringify([...list, who]));
    } catch {
      window.localStorage.setItem(key, JSON.stringify([who]));
    }
  }, email);

type LoginOptions = { offers?: boolean; tour?: boolean };

/** What the app would find in this browser: no tour, no offers, mails go out at once. */
const prepareBrowser = async (
  page: Page,
  user: string,
  { offers = false, tour = false }: LoginOptions,
) => {
  if (!tour) await skipTour(page, address(user));
  await page.addInitScript(
    (hidden) => {
      try {
        for (const kind of hidden)
          window.localStorage.setItem(
            `kontext.notifications.offer.${kind}`,
            JSON.stringify({ times: 2, at: 0 }),
          );
        // "Rückgängig" has its own tests (e2e/send-later.spec.ts); what a test chose stays.
        const undo = "kontext.mail.undo";
        if (window.localStorage.getItem(undo) === null) window.localStorage.setItem(undo, "0");
      } catch {
        // A frame without storage, e.g. the one a mail is shown in.
      }
    },
    offers ? [] : ["install", "push"],
  );
};

/**
 * The cards above the mail list that offer installing and notifications stay away unless a test
 * is about them (`offers`): they would push the list down in every other test. So does the tour
 * of the first start, unless a test is about it (`tour`). It ends in the inbox; a test that goes
 * somewhere else first takes `loginAt`.
 */
export const login = async (page: Page, user = "jonas", options: LoginOptions = {}) => {
  await prepareBrowser(page, user, options);
  if (!(await signedInWithKept(page, user))) await signInWithForm(page, user);
};

/** Signs in and opens `path` at once: by way of the inbox the app would load twice. */
export const loginAt = async (
  page: Page,
  path: string,
  user = "jonas",
  options: LoginOptions = {},
) => {
  await prepareBrowser(page, user, options);
  if (await signedInWithKept(page, user, path)) return;
  await signInWithForm(page, user);
  await page.goto(path);
};

/** A JMAP client for checks behind the UI's back, e.g. whether a mail arrived. */
export const jmapAs = (user: string) =>
  createJmapClient({
    origin: STALWART,
    credentials: { username: address(user), password: DEV_PASSWORD },
  });

export const personalAccountId = async (user: string) => {
  const session = await jmapAs(user).getSession();
  return Object.entries(session.accounts).find(([, a]) => a.name === address(user))![0];
};

/**
 * The newest mails of an account (of one folder, if given), with the properties asked for; the
 * test picks its mails from them itself. Not with Email/query's text filters (text, from, to,
 * subject, body): Stalwart answers those from its full-text index, which it fills in the
 * background (crates/jmap/src/email/query/filter.rs `is_text`, queued in
 * crates/email/src/message/ingest.rs), so a mail that just arrived is not found there for a while
 * on a busy runner - and a check that a word is in no mail passes for the wrong reason. At most
 * 500, what Stalwart gives out in one Email/get (`max_get_results`).
 */
export const recentMails = async <T extends object>(
  client: JmapClient,
  accountId: string,
  properties: string[],
  { inMailbox, using }: { inMailbox?: string; using?: string[] } = {},
): Promise<(T & { id: string })[]> => {
  const [, got] = await client.request(
    [
      [
        "Email/query",
        {
          accountId,
          ...(inMailbox ? { filter: { inMailbox } } : {}),
          sort: [{ property: "receivedAt", isAscending: false }],
          limit: 500,
        },
        "q",
      ],
      [
        "Email/get",
        {
          accountId,
          "#ids": { resultOf: "q", name: "Email/query", path: "/ids" },
          properties: ["id", ...properties],
        },
        "g",
      ],
    ],
    using,
  );
  return got![1].list as (T & { id: string })[];
};

/**
 * The newest mails whose subject has one of the texts (what `filter: { subject }` meant), with
 * the properties asked for: first the subjects of the newest mails, then the rest of only those
 * that match (`get` takes further Email/get arguments, e.g. `fetchHTMLBodyValues`).
 */
export const mailsWithSubject = async <T extends object>(
  client: JmapClient,
  accountId: string,
  subjects: string[],
  properties: string[],
  {
    get = {},
    ...options
  }: { inMailbox?: string; using?: string[]; get?: Record<string, unknown> } = {},
): Promise<(T & { id: string; subject: string })[]> => {
  const ids = (
    await recentMails<{ subject: string | null }>(client, accountId, ["subject"], options)
  )
    .filter((mail) => subjects.some((subject) => mail.subject?.includes(subject)))
    .map((mail) => mail.id);
  if (!ids.length) return [];
  const { list } = await client.call<{ list: (T & { id: string; subject: string })[] }>(
    "Email/get",
    { accountId, ids, properties: ["id", "subject", ...properties], ...get },
    options.using,
  );
  return list;
};

/** The subjects of the mails attached (message/rfc822) to a user's mail with this subject. */
export const attachedMails = async (user: string, subject: string): Promise<string[]> => {
  const client = jmapAs(user);
  const accountId = await personalAccountId(user);
  const [mail] = await mailsWithSubject<{ attachments: { blobId: string; type: string }[] }>(
    client,
    accountId,
    [subject],
    ["attachments"],
    { get: { bodyProperties: ["blobId", "type"] } },
  );
  const blobIds = (mail?.attachments ?? [])
    .filter((part) => part.type === "message/rfc822")
    .map((part) => part.blobId);
  if (!blobIds.length) return [];
  const { parsed } = await client.call<{ parsed: Record<string, { subject: string }> }>(
    "Email/parse",
    { accountId, blobIds, properties: ["subject"] },
  );
  return blobIds.map((id) => parsed[id]?.subject ?? "");
};

/** The id of the folder with that role (inbox, sent, ...) in the account. */
export const mailboxWithRole = async (client: JmapClient, accountId: string, role: string) => {
  const { list } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  return list.find((mailbox) => mailbox.role === role)!.id;
};

/** The newest mail with that subject in a user's inbox, as it lies on the server (RFC 5322). */
export const rawInboxMail = async (user: string, subject: string) => {
  const client = jmapAs(user);
  const accountId = await personalAccountId(user);
  const inbox = await mailboxWithRole(client, accountId, "inbox");
  const mails = await recentMails<{ subject: string; blobId: string }>(
    client,
    accountId,
    ["subject", "blobId"],
    { inMailbox: inbox },
  );
  const mail = mails.find((one) => one.subject === subject)!;
  return (await client.download(accountId, mail.blobId, "mail.eml", "message/rfc822")).text();
};

/** Subjects of the mails in a user's inbox. */
export const inboxSubjects = async (user: string): Promise<string[]> =>
  (await inboxMails(user)).map((email) => email.subject);

/** Subject and sender of the mails in a user's inbox. */
export const inboxMails = async (
  user: string,
): Promise<{ subject: string; from: string; fromName: string }[]> => {
  const client = jmapAs(user);
  const accountId = await personalAccountId(user);
  const inbox = await mailboxWithRole(client, accountId, "inbox");
  return (
    await recentMails<{ subject: string; from: { email: string; name: string | null }[] }>(
      client,
      accountId,
      ["subject", "from"],
      { inMailbox: inbox },
    )
  ).map((email) => ({
    subject: email.subject,
    from: email.from[0]?.email ?? "",
    fromName: email.from[0]?.name ?? "",
  }));
};

export const unique = (text: string) => `${text} ${Date.now().toString(36)}`;

/** Die Aufgaben am Handy: Neben „Start“ ist in der Tab-Leiste kein Platz, sie stehen unter „Mehr“. */
export const openTasksOnPhone = async (page: Page) => {
  await page.getByRole("button", { name: /^Mehr/ }).click();
  await page.getByRole("menuitem", { name: /^Aufgaben/ }).click();
};

/** Types addresses into an appointment's attendee field and turns them into chips. */
export const addAttendees = async (dialog: Locator, addresses: string) => {
  const field = dialog.getByRole("combobox", { name: either("calendar_event_attendees") });
  await field.fill(addresses);
  await field.press("Enter");
};

/**
 * Puts a read mail straight into the inbox of a mailbox the user can open (their own or a shared
 * one like info@), for tests that move it and must not touch the seed's mails.
 */
export const addMail = async (
  user: string,
  mailbox: string,
  subject: string,
  from = { name: "Erika Test", email: "erika@example.test" },
  /** An HTML body instead of the plain line. */
  html?: string,
  /**
   * Wie aus dem Internet: mit dem `Authentication-Results`, das Stalwart nur solchen Mails gibt.
   * Ohne ihn gibt es keinen Hinweis „Erster Kontakt“ (lib/sender-history.ts).
   */
  fromOutside = false,
) => {
  const client = jmapAs(user);
  const session = await client.getSession();
  const accountId = Object.entries(session.accounts).find(
    ([, a]) => a.name === address(mailbox),
  )![0];
  const { list } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  const inbox = list.find((box) => box.role === "inbox")!.id;
  const result = await client.call("Email/set", {
    accountId,
    create: {
      m: {
        mailboxIds: { [inbox]: true },
        keywords: { $seen: true },
        from: [from],
        to: [{ name: null, email: address(mailbox) }],
        ...(fromOutside
          ? { "header:Authentication-Results:asText": " mx.example.test; dmarc=pass" }
          : {}),
        subject,
        receivedAt: new Date().toISOString(),
        bodyValues: { b: { value: html ?? "Eine Mail nur für diesen Test." } },
        ...(html
          ? { htmlBody: [{ partId: "b", type: "text/html" }] }
          : { textBody: [{ partId: "b", type: "text/plain" }] }),
      },
    },
  });
  assertSetOk(result, "Email/set");
};

/** The account id of a mailbox the user can open (their own or a shared one like info@). */
export const mailboxAccountId = async (user: string, mailbox: string) => {
  const session = await jmapAs(user).getSession();
  return Object.entries(session.accounts).find(([, a]) => a.name === address(mailbox))![0];
};

/** Id and folder role of each mail with one of these subjects, wherever it lies in the mailbox. */
export const findMails = async (user: string, mailbox: string, subjects: string[]) => {
  const client = jmapAs(user);
  const accountId = await mailboxAccountId(user, mailbox);
  const { list: boxes } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  const roles = new Map(boxes.map((box) => [box.id, box.role]));
  const mails = await mailsWithSubject<{
    mailboxIds: Record<string, boolean>;
    keywords: Record<string, boolean>;
  }>(client, accountId, subjects, ["mailboxIds", "keywords"]);
  return mails.map((email) => ({
    accountId,
    id: email.id,
    subject: email.subject,
    folder: roles.get(Object.keys(email.mailboxIds)[0] ?? "") ?? null,
    keywords: givenKeywords(email.keywords),
  }));
};

/**
 * The keywords a mail was given, without the ones Stalwart 1.0 sets itself on arrival
 * (`$hasattachment` / `$hasnoattachment`, crates/types/src/keyword.rs), sorted.
 */
export const givenKeywords = (keywords: object): string[] =>
  Object.keys(keywords)
    .filter((keyword) => keyword !== "$hasattachment" && keyword !== "$hasnoattachment")
    .sort();

/**
 * Where a mail with this subject is, by folder role or name, and its keywords; in the user's own
 * mailbox or in a shared one they belong to.
 */
export const findMail = async (user: string, subject: string, mailbox = user) => {
  const client = jmapAs(user);
  const session = await client.getSession();
  const accountId = Object.entries(session.accounts).find(
    ([, account]) => account.name === address(mailbox),
  )![0];
  const { list: mailboxes } = await client.call<{
    list: { id: string; name: string; role: string | null }[];
  }>("Mailbox/get", { accountId, properties: ["name", "role"] });
  const [email] = await mailsWithSubject<{ mailboxIds: object; keywords: object }>(
    client,
    accountId,
    [subject],
    ["mailboxIds", "keywords"],
  );
  if (!email) return null;
  const box = mailboxes.find((candidate) => Object.keys(email.mailboxIds).includes(candidate.id));
  return { folder: box?.role ?? box?.name, keywords: givenKeywords(email.keywords) };
};

/** Deletes a test's own mails again, wherever they went (moved, snoozed). */
export const removeMails = async (user: string, mailbox: string, subjects: string[]) => {
  const found = await findMails(user, mailbox, subjects);
  if (!found.length) return;
  await jmapAs(user).call("Email/set", {
    accountId: found[0]!.accountId,
    destroy: found.map((email) => email.id),
  });
};

/**
 * The keyboard of Chrome on Android (Chromium in tests can't show one): with
 * `interactive-widget=resizes-content` it makes the page shorter by its height.
 */
export const showKeyboard = async (page: Page, height: number) => {
  const screen = page.viewportSize()!;
  await page.setViewportSize({ width: screen.width, height: screen.height - height });
  return screen.height - height;
};

/**
 * Picks an entry of one of the composer's format menus (size, colours, table) and waits until the
 * text has the focus again. Tiptap's focus command focuses only in the next animation frame
 * (@tiptap/core src/commands/focus.ts, `delayedFocus`); keys typed before that go nowhere, and an
 * arrow key lost that way leaves the cursor in the wrong table row.
 */
export const formatWith = async (
  page: Page,
  menu: string,
  item: string,
  role: "menuitem" | "menuitemradio" = "menuitem",
) => {
  await page.getByRole("button", { name: menu, exact: true }).click();
  await page.getByRole(role, { name: item, exact: true }).click();
  await expect(page.getByRole("textbox", { name: either("mail_body_placeholder") })).toBeFocused();
};

/**
 * Holds a finger on an element as long as a long press takes (`use-long-press.ts`), then lifts
 * it. Playwright's touchscreen only taps, so the pointer events are sent as a finger's.
 */
export const longPress = async (target: Locator) => {
  // Held on to: the sheet the press opens hides the rest from the accessibility tree, so the
  // locator would no longer find the element to lift the finger from.
  const element = (await target.elementHandle())!;
  const box = (await element.boundingBox())!;
  const finger = {
    pointerType: "touch",
    isPrimary: true,
    bubbles: true,
    clientX: box.x + Math.min(20, box.width / 2),
    clientY: box.y + Math.min(12, box.height / 2),
  };
  await element.dispatchEvent("pointerdown", finger);
  await target.page().waitForTimeout(550);
  await element.dispatchEvent("pointerup", finger);
  await element.dispose();
};

/**
 * A finger's long press as a phone ends it: after the press the system's menu (`contextmenu` from a
 * finger), then the finger lifts. Resolves to whether the page took that menu (`preventDefault`),
 * as where the press picks (use-long-press.ts); otherwise the system's stays.
 */
export const longPressMenu = (target: Locator): Promise<boolean> =>
  target.evaluate(async (element) => {
    const box = element.getBoundingClientRect();
    const finger = {
      pointerType: "touch",
      isPrimary: true,
      bubbles: true,
      cancelable: true,
      clientX: box.x + Math.min(20, box.width / 2),
      clientY: box.y + Math.min(12, box.height / 2),
    };
    element.dispatchEvent(new PointerEvent("pointerdown", finger));
    await new Promise((done) => setTimeout(done, 550));
    const menu = new PointerEvent("contextmenu", finger);
    element.dispatchEvent(menu);
    element.dispatchEvent(new PointerEvent("pointerup", finger));
    return menu.defaultPrevented;
  });

/** Saves a snippet in Einstellungen → Meine Textbausteine, as one would. */
export const addSnippet = async (page: Page, title: string, body: string) => {
  await page.goto("/settings?section=snippets");
  const mine = page
    .getByRole("region")
    .filter({ has: page.getByRole("heading", { name: either("snippets_mine") }) });
  await mine.getByRole("button", { name: either("snippets_new") }).click();
  await mine.getByLabel(either("snippets_title")).fill(title);
  await mine.getByLabel(either("snippets_body")).fill(body);
  await mine.getByRole("button", { name: either("snippets_save") }).click();
  await expect(mine.getByRole("list")).toContainText(title);
};

/** Deletes the snippets with this title through the server, so no run leaves one behind. */
export const removeSnippet = async (page: Page, title: string) => {
  const { snippets } = (await (await page.request.get("/api/snippets")).json()) as {
    snippets: { id: string; title: string }[];
  };
  for (const snippet of snippets.filter((one) => one.title === title))
    await page.request.delete(`/api/snippets/${encodeURIComponent(snippet.id)}`);
};

/**
 * Takes back all of `deputy`'s access to `owner`'s mailbox, calendars and contacts the way
 * "Alles entziehen" does, for clean-up after a test that shares them.
 */
export const revokeDeputy = async (owner: string, deputy: string) => {
  const client = jmapAs(owner);
  const accountId = await personalAccountId(owner);
  const people = (await listPrincipals(client, accountId)).filter((p) => p.type === "individual");
  const deputyId = people.find((p) => p.email === address(deputy))!.id;
  const objects = await loadDeputyObjects(client, accountId);
  const others = people.filter((p) => p.email !== address(owner)).map((p) => p.id);
  await applyDeputyPatches(client, accountId, revokePatches(objects, deputyId, others));
};

/**
 * Hinweis „Extern“ switched on for this page only: the app's read of the setting is answered here
 * (the server's own domains and partners kept unless `change` names others). Switching it on at
 * the server would reach the tests running beside this one, which send to outside addresses.
 */
export const externalHintOn = (
  page: Page,
  change: { partners?: string[]; domains?: string[] } = {},
) =>
  page.route("**/api/company/external-hint", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const real = (await (await route.fetch()).json()) as { partners: string[]; domains: string[] };
    await route.fulfill({ json: { ...real, ...change, enabled: true } });
  });

/**
 * A day as the app's date field shows it at the desktop ("18.12.2030" for "2030-12-18"). It
 * takes the ISO form typed in too, so a `fill(day)` needs no conversion; phones keep the
 * system's own field, which shows the ISO value.
 */
export const shownDate = (iso: string) => iso.split("-").reverse().join(".");

/**
 * A card with a birthday on `day` in Jonas' address book, behind the UI's back; `age` is what the
 * person turns this year, without it the card knows only the day (calendar-birthdays.spec.ts, the
 * screenshot). Gives back the name and how to remove the card.
 */
export const addBirthday = async (
  given: string,
  day: string,
  age?: number,
  surname = `Geburtstag ${Date.now().toString(36)}`,
) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const book = (await listAddressBooks(client, accountId)).find((b) => b.isDefault)!;
  const [year, month, date] = day.split("-").map(Number);
  const id = await createContact(client, accountId, book.id, {
    name: {
      components: [
        { kind: "given", value: given },
        { kind: "surname", value: surname },
      ],
      isOrdered: true,
    },
    anniversaries: {
      b: {
        "@type": "Anniversary",
        kind: "birth",
        date: {
          "@type": "PartialDate",
          ...(age ? { year: year! - age } : {}),
          month,
          day: date,
        },
      },
    },
  });
  return { name: `${given} ${surname}`, remove: () => deleteContact(client, accountId, id) };
};

/**
 * Picks an option of a select (src/components/ui/select.tsx): opens the list from its field and
 * clicks the option of that name; the list is in a portal, so it is looked up on the page.
 */
export const choose = async (select: Locator, option: string | RegExp) => {
  await select.click();
  await select
    .page()
    .getByRole("option", { name: option, exact: typeof option === "string" })
    .click();
};

/** Löscht im geöffneten Termin einer Serie über das Menü „Löschen“. */
export const deleteFromSeries = async (page: Page, choice: string) => {
  await page.getByRole("dialog").getByRole("button", { name: "Löschen", exact: true }).click();
  await page
    .getByRole("menu", { name: "Löschen" })
    .getByRole("menuitem", { name: choice, exact: true })
    .click();
};

/**
 * Ein gelöschter Termin geht erst an den Server, wenn die Meldung mit „Rückgängig“ weg ist (zehn
 * Sekunden, ACTION_MS in src/components/ui/toast.tsx). Vor dem Klick aufrufen; was zurückkommt,
 * danach, sonst endet der Test (oder lädt neu) davor: Es spult die Uhr der Seite über die Frist.
 * Die Uhr kommt erst hier und nicht vor der Anmeldung in die Seite: Mit ihr gingen Klicks daneben,
 * während die Seite noch lädt. Danach geht die Seite zehn Sekunden vor.
 */
export const deletionSent = async (page: Page) => {
  await page.clock.install();
  const response = page.waitForResponse(
    (answer) => /"CalendarEvent\/set"/.test(answer.request().postData() ?? ""),
    { timeout: 20_000 },
  );
  return async () => {
    await expect(page.getByRole("button", { name: either("mail_undo") }).last()).toBeVisible();
    await page.clock.fastForward(10_500);
    await response;
  };
};
