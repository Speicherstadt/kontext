// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { companyWithAudit } from "./audit-fakes";

const CHEF = "chef@firma.de";

describe("/api/company/audit", () => {
  it("zeigt das Protokoll nur der Firmenverwaltung", async () => {
    for (const email of ["anna@firma.de", null]) {
      const { send } = companyWithAudit(email);
      for (const path of ["/audit", "/audit/setup", "/audit?person=1"]) {
        const response = await send("GET", path);
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: "Keine Berechtigung" });
      }
      expect((await send("PUT", "/audit/retention", { days: 90 })).status).toBe(403);
    }
  });

  it("reicht Filter und Seite weiter und lehnt Unsinn ab", async () => {
    const { send, log } = companyWithAudit(CHEF);
    const list = vi.spyOn(log, "list");
    expect((await send("GET", "/audit")).status).toBe(200);
    expect(list).toHaveBeenLastCalledWith({ limit: 50 });
    await send("GET", "/audit?person=2&area=access&before=7&limit=500");
    expect(list).toHaveBeenLastCalledWith({ person: "2", area: "access", before: 7, limit: 500 });
    for (const query of [
      "area=alles",
      "limit=501",
      "limit=0",
      "before=x",
      "before=-1",
      "person=",
    ]) {
      expect((await send("GET", `/audit?${query}`)).status, query).toBe(400);
    }
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("hat keine Route zum Anlegen, Ändern oder Löschen eines Eintrags", async () => {
    const { send, entries } = companyWithAudit(CHEF);
    await send("POST", "/backup/run");
    const before = structuredClone(entries);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      for (const path of ["/audit", "/audit/1", "/audit/setup"]) {
        expect((await send(method, path, {})).status, `${method} ${path}`).toBe(404);
      }
    }
    expect((await send("DELETE", "/audit/retention")).status).toBe(404);
    expect(entries).toEqual(before);
  });

  it("nimmt nur die angebotenen Zeiten: nicht unbegrenzt und nicht so kurz, dass Spuren verschwinden", async () => {
    const { send, log, entries } = companyWithAudit(CHEF);
    for (const days of [0, 1, 30, -90, 90.5, "90", null]) {
      expect((await send("PUT", "/audit/retention", { days })).status).toBe(400);
    }
    expect(await log.days()).toBe(365);
    expect(entries).toEqual([]);
    expect(await (await send("PUT", "/audit/retention", { days: 730 })).json()).toEqual({
      days: 730,
      removed: 0,
    });
    expect(await (await send("GET", "/audit/setup")).json()).toEqual({ days: 730, parties: [] });
    expect(entries.map(({ action }) => action)).toEqual(["data.auditRetention"]);
  });
});
