import { expect, it } from "vitest";
import { pathOf } from "./json-pointer";

it("zerlegt einen Zeiger; aus „~01“ wird „~1“, nicht „/“ (RFC 6901 §4)", () => {
  expect(pathOf("title")).toEqual(["title"]);
  expect(pathOf("participants/a~1b~01c~0/name")).toEqual(["participants", "a/b~1c~", "name"]);
});
