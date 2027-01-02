// @vitest-environment node
import { expect, it } from "vitest";
import type { AppIdentity } from "../../src/lib/app-identity";
import { appIdentityRoutes } from "./app-identity";
import type { CompanyDeps } from "./context";

const setup = () => {
  const saved: AppIdentity[] = [];
  const appIdentity = { save: async (identity: AppIdentity) => void saved.push(identity) };
  const app = appIdentityRoutes({ appIdentity } as unknown as CompanyDeps);
  const put = (body: unknown) => app.request("/", { method: "PUT", body: JSON.stringify(body) });
  return { saved, put };
};

it("speichert Name und Farbe, den Namen ohne Leerraum am Rand", async () => {
  const { saved, put } = setup();
  const response = await put({ name: "  Kontext Weber ", color: "blue" });
  expect(await response.json()).toEqual({ name: "Kontext Weber", color: "blue" });
  expect(saved).toEqual([{ name: "Kontext Weber", color: "blue" }]);
});

it.each([
  { name: " ", color: "blue" },
  { name: "x".repeat(41), color: "blue" },
  { name: "Zwei\nZeilen", color: "blue" },
  { name: "Weber", color: "../../x" },
  { name: "Weber" },
])("lehnt ab, was kein Name oder keine Farbe ist: %j", async (body) => {
  const { saved, put } = setup();
  expect((await put(body)).status).toBe(400);
  expect(saved).toEqual([]);
});
