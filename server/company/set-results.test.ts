// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createEncryptionGateway } from "./encryption-gateway";
import { createMailstore } from "./mailstore";
import { createManagement, type Invocation } from "./management";
import { createResources, type ResourceUpdate } from "./resources";

const room: ResourceUpdate = {
  description: "Besprechungsraum",
  kind: "room",
  capacity: 8,
  location: "",
  delegateIds: [],
  booking: { mode: "manual" },
};

/** Ein Stalwart, das auf jedes `/set` mit `answer` antwortet. */
const services = (answer: Record<string, unknown>) => {
  const request = async (calls: Invocation[]): Promise<Invocation[]> =>
    calls.map(([name, , id]) => [name, name.endsWith("/set") ? answer : { list: [] }, id]);
  const mailstore = createMailstore(
    request,
    async () => "blob",
    async () => "",
  );
  const management = createManagement(request);
  const resources = createResources(request);
  const gateway = createEncryptionGateway(request);
  return {
    "Ordner ändern": () => mailstore.updateFolders("a", { f: { name: "x" } }),
    "Absender ändern": () => mailstore.updateIdentities("a", { i: { name: "x" } }),
    "Sieve-Skript setzen": () => mailstore.setSieveScript("a", "s", "keep;"),
    "Konten ändern": () => management.updateAccounts({ a: { name: "x" } }),
    "Konto löschen": () => management.destroyAccount("a"),
    "Ressource ändern": () => resources.update("a", room),
    "Ressource löschen": () => resources.remove("a"),
    "Empfängerschlüssel löschen": () => gateway.removeKey("k"),
  };
};
const NAMES = Object.keys(services({})) as (keyof ReturnType<typeof services>)[];

describe("die Antwort von Stalwart auf eine Änderung", () => {
  it.each(NAMES)("%s: angenommen", async (name) => {
    expect(await services({})[name]()).toEqual({ ok: true, value: null });
  });

  it.each(NAMES)("%s: der erste Grund, wenn Stalwart ablehnt", async (name) => {
    const refused = {
      notUpdated: { a: { type: "forbidden", description: "Ändern: nein" } },
      notDestroyed: { b: { type: "forbidden", description: "Löschen: nein" } },
    };
    expect(await services(refused)[name]()).toEqual({ ok: false, error: "Ändern: nein" });
  });
});
