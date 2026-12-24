import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, it } from "vitest";
import { m } from "@/paraglide/messages";
import { AccessList, AliasesField } from "./fields";

afterEach(cleanup);

describe("Felder der Firmenverwaltung", () => {
  it("beschreibt das Feld für weitere Adressen durch seinen Hinweis", () => {
    render(<AliasesField aliases={[]} domain="weber.test" onChange={() => undefined} />);
    screen.getByRole("textbox", {
      name: m.company_alias_add(),
      description: m.company_aliases_hint(),
    });
  });

  it("beschreibt die Gruppe der Zugriffe durch ihren Hinweis", () => {
    render(<AccessList people={[]} memberIds={[]} readerIds={[]} onChange={() => undefined} />);
    screen.getByRole("group", {
      name: m.company_access_legend(),
      description: m.company_access_hint(),
    });
  });
});
