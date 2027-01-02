import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { COMPANY_GROUPS, OWN_GROUPS } from "./settings-groups";
import { SettingsNav } from "./settings-nav";

vi.mock("@/components/shell/tab-bar-slot", () => ({ TabBar: () => null }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    search,
    children,
  }: {
    to: string;
    search: { section: string };
    children: ReactNode;
  }) => <a href={`${to}?section=${search.section}`}>{children}</a>,
}));

const pathOf = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

describe("Übersicht der Einstellungen und der Verwaltung", () => {
  beforeAll(() => {
    // Die Testumgebung scrollt nicht.
    Element.prototype.scrollIntoView = () => {};
  });
  afterEach(cleanup);

  it("nennt jede Gruppe als Überschrift und als Namen ihrer Liste", () => {
    render(
      <SettingsNav
        title={m.nav_settings()}
        groups={OWN_GROUPS}
        current="profile"
        hiddenOnPhone={false}
      />,
    );
    const names = OWN_GROUPS.map(({ label }) => label());
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.map(({ textContent }) => textContent)).toEqual(names);
    for (const name of names) expect(screen.getByRole("list", { name })).toBeTruthy();
  });

  it("führt Eigenes in die Einstellungen und was für alle gilt in die Verwaltung", () => {
    render(
      <SettingsNav
        title={m.nav_admin()}
        groups={[...OWN_GROUPS.slice(0, 1), ...COMPANY_GROUPS.slice(0, 1)]}
        current="employees"
        hiddenOnPhone={false}
      />,
    );
    expect(pathOf(m.settings_profile())).toBe("/settings?section=profile");
    expect(pathOf(m.company_employees())).toBe("/admin?section=employees");
  });
});
