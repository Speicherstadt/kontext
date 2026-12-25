/**
 * What several people share in Kontext's own database, told on the live connection once it is saved:
 * the categories, snippets and Wiedervorlagen of a mailbox to those who can open it, profile photos
 * and logos to everyone signed in. The stores are wrapped, not the routes, so what the server changes itself
 * (a move that brings categories, a mail that is back) is told, too. An event says only what to
 * fetch anew; the content comes through the routes with their rights.
 */
import type { CategoryStore } from "../categories/store";
import type { LogoStore } from "../logos/store";
import type { PhotoStore } from "../photos/store";
import type { SnippetStore } from "../snippets/store";
import type { SnoozeStore } from "../snooze/store";
import type { Hub, SharedDataEvent } from "./hub";

type MailboxData = Extract<SharedDataEvent, { accountId: string }>["type"];

export const announceSharedData = (hub: Pick<Hub, "publishChecked">) => {
  const changed = (type: MailboxData, accountId: string) =>
    void hub.publishChecked({ type, accountId }, (viewer) => viewer.accountIds.includes(accountId));
  const photosChanged = () => void hub.publishChecked({ type: "photos" }, () => true);
  const logosChanged = () => void hub.publishChecked({ type: "logos" }, () => true);
  return {
    /** Der Server hat neue Logos geholt; einmal je Durchgang, nicht je Logo (logos/runner.ts). */
    logosChanged,
    logos: (store: LogoStore): LogoStore => ({
      ...store,
      setEnabled: async (enabled) => {
        await store.setEnabled(enabled);
        logosChanged();
      },
    }),
    categories: (store: CategoryStore): CategoryStore => ({
      ...store,
      update: async (accountId, change) => {
        const saved = await store.update(accountId, change);
        if (saved) changed("categories", accountId);
        return saved;
      },
    }),
    snippets: (store: SnippetStore): SnippetStore => ({
      ...store,
      create: async (input, by) => {
        const snippet = await store.create(input, by);
        changed("snippets", snippet.accountId);
        return snippet;
      },
      update: async (id, patch) => {
        const snippet = await store.update(id, patch);
        if (snippet) changed("snippets", snippet.accountId);
        return snippet;
      },
      remove: async (id) => {
        const snippet = await store.get(id);
        await store.remove(id);
        if (snippet) changed("snippets", snippet.accountId);
      },
    }),
    snoozes: (store: SnoozeStore): SnoozeStore => ({
      ...store,
      put: async (snoozes, userId) => {
        await store.put(snoozes, userId);
        for (const id of new Set(snoozes.map(({ accountId }) => accountId))) changed("snoozes", id);
      },
      remove: async (accountId, emailIds) => {
        await store.remove(accountId, emailIds);
        changed("snoozes", accountId);
      },
    }),
    photos: (store: PhotoStore): PhotoStore => ({
      ...store,
      save: async (accountId, bytes) => {
        const version = await store.save(accountId, bytes);
        photosChanged();
        return version;
      },
      remove: async (accountId) => {
        await store.remove(accountId);
        photosChanged();
      },
    }),
  };
};
