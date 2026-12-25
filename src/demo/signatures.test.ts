import { expect, it } from "vitest";
import { changeSignatureBook, loadSignatureBook, type SendCalls } from "@/jmap/signature-book";
import { withSignature } from "@/lib/signature-book";
import { handleRequest } from "./jmap";
import { createStore } from "./store";

it("die Demo behält Signaturen bis zum Neuladen", async () => {
  const store = { ...createStore(), user: "jonas" };
  const send: SendCalls = async (methodCalls) =>
    (await handleRequest(store, { methodCalls })).methodResponses as never;
  const signature = (id: string) => ({ id, name: id, html: `<p>${id}</p>`, text: id });
  for (const id of ["Kurz", "Lang"])
    await changeSignatureBook(send, "jonas", (book) => withSignature(book, signature(id)));
  expect((await loadSignatureBook(send, "jonas")).signatures.map(({ name }) => name)).toEqual([
    "Kurz",
    "Lang",
  ]);
  const [identities] = await send([["Identity/get", { accountId: "jonas" }, "0"]], []);
  const { id } = (identities![1].list as { id: string }[])[0]!;
  await send(
    [
      [
        "Identity/set",
        { accountId: "jonas", update: { [id]: { htmlSignature: "<p>JW</p>" } } },
        "0",
      ],
    ],
    [],
  );
  const [after] = await send([["Identity/get", { accountId: "jonas" }, "0"]], []);
  expect((after![1].list as unknown[])[0]).toMatchObject({ id, htmlSignature: "<p>JW</p>" });
});
