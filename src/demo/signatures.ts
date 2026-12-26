/**
 * Die Signaturen der Demo: was an einer Adresse geändert ist (Identity/set) und die Datei mit den
 * weiteren (src/jmap/signature-book.ts). Andere Dateien gibt es in der Demo nicht.
 */
import { type Args, changed, type Result, state } from "./methods";
import { newId, type Store } from "./store";

const fileOf = (store: Store, accountId: string) => store.signatureFiles.get(accountId);

export const identitySet = (store: Store, args: Args): Result => {
  const update = (args.update ?? {}) as Record<string, Args>;
  for (const [id, patch] of Object.entries(update))
    store.identities.set(id, { ...store.identities.get(id), ...patch });
  changed(store);
  return {
    accountId: args.accountId,
    newState: state(store),
    updated: Object.fromEntries(Object.keys(update).map((id) => [id, null])),
  };
};

export const fileQuery = (store: Store, args: Args): Result => {
  const file = fileOf(store, String(args.accountId));
  return { accountId: args.accountId, queryState: state(store), ids: file ? [file.id] : [] };
};

export const fileGet = (store: Store, args: Args): Result => {
  const file = fileOf(store, String(args.accountId));
  return { accountId: args.accountId, state: state(store), list: file ? [file] : [], notFound: [] };
};

export const fileSet = (store: Store, args: Args): Result => {
  const accountId = String(args.accountId);
  const { create = {}, update = {} } = args as Record<
    string,
    Record<string, { name?: string; blobId: string }>
  >;
  const before = fileOf(store, accountId);
  const [written] = [...Object.values(create), ...Object.values(update)];
  if (written)
    store.signatureFiles.set(accountId, {
      id: before?.id ?? newId(store, "file"),
      parentId: null,
      blobId: written.blobId,
    });
  changed(store);
  return { accountId, newState: state(store) };
};

export const blobUpload = (store: Store, args: Args): Result => {
  const create = args.create as Record<string, { data: { "data:asText": string }[]; type: string }>;
  const created = Object.fromEntries(
    Object.entries(create).map(([key, { data, type }]) => {
      const id = newId(store, "blob");
      store.blobs.set(id, new Blob([data[0]?.["data:asText"] ?? ""], { type }));
      return [key, { id }];
    }),
  );
  return { accountId: args.accountId, created };
};

export const blobGet = async (store: Store, args: Args): Promise<Result> => {
  const found = ((args.ids ?? []) as string[]).flatMap((id) => {
    const blob = store.blobs.get(id);
    return blob ? [{ id, blob }] : [];
  });
  return {
    accountId: args.accountId,
    list: await Promise.all(
      found.map(async ({ id, blob }) => ({ id, "data:asText": await blob.text() })),
    ),
    notFound: [],
  };
};
