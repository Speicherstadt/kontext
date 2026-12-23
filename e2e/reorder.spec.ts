/** Ordner und Postfächer in der linken Spalte umsortieren, über das Menü und durch Ziehen. */
import { expect, type Page, test } from "@playwright/test";
import { address, jmapAs, login, personalAccountId, unique } from "./helpers";
import { mailboxHeading, mailboxNav } from "./sidebar";

// Nicht Jonas: Die meisten anderen Tests melden sich mit ihm an.
const USER = "anna";

/** Ein Elternordner mit den Unterordnern A, B und C; gibt die IDs zum Aufräumen zurück. */
const newFolders = async (parent: string, children: string[]) => {
  const client = jmapAs(USER);
  const accountId = await personalAccountId(USER);
  const create = async (name: string, parentId: string | null) => {
    const result = await client.call<{ created: Record<string, { id: string }> }>("Mailbox/set", {
      accountId,
      create: { m: { name, parentId } },
    });
    return result.created.m!.id;
  };
  const parentId = await create(parent, null);
  const ids: string[] = [];
  for (const name of children) ids.push(await create(name, parentId));
  return [...ids, parentId];
};

const removeFolders = async (ids: string[]) => {
  const accountId = await personalAccountId(USER);
  for (const id of ids) await jmapAs(USER).call("Mailbox/set", { accountId, destroy: [id] });
};

/** `sortOrder` dieser Ordner auf dem Server. */
const storedOrder = async (ids: string[]) => {
  const { list } = await jmapAs(USER).call<{ list: { id: string; sortOrder: number }[] }>(
    "Mailbox/get",
    { accountId: await personalAccountId(USER), ids, properties: ["sortOrder"] },
  );
  return ids.map((id) => list.find((box) => box.id === id)?.sortOrder);
};

const shown = async (page: Page, names: string[]) =>
  (await mailboxNav(page, USER).getByRole("link").allTextContents()).filter((text) =>
    names.includes(text),
  );

test("sortiert Ordner über das Menü und durch Ziehen um und behält das nach dem Neuladen", async ({
  page,
}) => {
  const [a, b, c] = [unique("A"), unique("B"), unique("C")] as [string, string, string];
  const names = [a, b, c];
  const ids = await newFolders(unique("Umsortieren"), names);
  try {
    await login(page, USER);
    await expect.poll(() => shown(page, names)).toEqual([a, b, c]);

    const link = (name: string) => mailboxNav(page, USER).getByRole("link", { name });
    await link(a).click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "Nach oben" })).toBeDisabled();
    await page.getByRole("menuitem", { name: "Nach unten" }).click();
    await expect.poll(() => shown(page, names)).toEqual([b, a, c]);

    await link(c).dragTo(link(b), { targetPosition: { x: 40, y: 4 } });
    await expect.poll(() => shown(page, names)).toEqual([c, b, a]);
    // Erst neu laden, wenn der Server die Reihenfolge hat.
    await expect.poll(() => storedOrder(ids.slice(0, 3))).toEqual([3, 2, 1]);
    await page.reload();
    await expect.poll(() => shown(page, names)).toEqual([c, b, a]);
  } finally {
    await removeFolders(ids);
  }
});

test("zieht einen Unterordner in einen anderen und wieder heraus", async ({ page }) => {
  const [a, b, c] = [unique("A"), unique("B"), unique("C")] as [string, string, string];
  const ids = await newFolders(unique("Hineinziehen"), [a, b, c]);
  const [idA, idB, idC, idParent] = ids as [string, string, string, string];
  const parentOf = async (id: string) => {
    const { list } = await jmapAs(USER).call<{ list: { parentId: string | null }[] }>(
      "Mailbox/get",
      { accountId: await personalAccountId(USER), ids: [id], properties: ["parentId"] },
    );
    return list[0]?.parentId;
  };
  try {
    await login(page, USER);
    const link = (name: string) => mailboxNav(page, USER).getByRole("link", { name });
    // Mitte der Zeile: hinein.
    await link(c).dragTo(link(a));
    await expect.poll(() => parentOf(idC)).toBe(idA);
    // Oberer Rand von B: zurück auf dessen Ebene, zwischen A und B.
    await link(c).dragTo(link(b), { targetPosition: { x: 60, y: 3 } });
    await expect.poll(() => parentOf(idC)).toBe(idParent);
    await expect.poll(() => shown(page, [a, b, c])).toEqual([a, c, b]);
  } finally {
    // Unterordner zuerst: C kann noch in A liegen.
    await removeFolders([idC, idA, idB, idParent]);
  }
});

test("sortiert die anderen Postfächer um, auch für andere Geräte @phone", async ({ page }) => {
  const headings = async () =>
    (
      await page.getByRole("button", { name: /^Ordner von (info|rechnung)@/ }).allTextContents()
    ).map((text) => text.split(" ")[0]);
  const accountId = await personalAccountId(USER);
  const property = "privateMetadata/kontext.firsttris.github.io";
  const inbox = async () => {
    const { list } = await jmapAs(USER).call<{
      list: {
        id: string;
        role: string | null;
        privateMetadata?: Record<string, { mailboxOrder?: string[] }>;
      }[];
    }>("Mailbox/get", { accountId, properties: ["role", property] });
    return list.find((box) => box.role === "inbox")!;
  };
  const stored = async () =>
    (await inbox()).privateMetadata?.["kontext.firsttris.github.io"]?.mailboxOrder?.length;
  const [info, invoices] = [address("info"), address("rechnung")];

  await login(page, USER);
  const folders = `/mail/${accountId}/inbox?folders=true`;
  await page.goto(folders);
  await expect.poll(headings).toEqual([info, invoices]);
  const menu = page.getByRole("button", { name: `Postfachmenü „${invoices}“` });
  try {
    await mailboxHeading(page, "rechnung").hover();
    await menu.click();
    await page.getByRole("menuitem", { name: "Nach oben" }).click();
    await expect.poll(headings).toEqual([invoices, info]);
    // Erst neu laden, wenn der Server die Reihenfolge hat.
    await expect.poll(stored).toBe(2);

    await page.reload();
    await expect.poll(headings).toEqual([invoices, info]);
  } finally {
    const { id } = await inbox();
    await jmapAs(USER).call("Mailbox/set", { accountId, update: { [id]: { [property]: null } } });
  }
});
