/** Die Seite zum Einrichten der zweiten Stufe. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentSession } from "@/auth/signed-out";
import { m } from "@/paraglide/messages";
import { SecondStepPage } from "./setup-page";

const auth = vi.hoisted(() => ({
  login: vi.fn(async () => "ok"),
  loginWithPasskey: vi.fn(async () => "ok"),
  logout: vi.fn(async () => {}),
}));
vi.mock("@/auth/auth", () => ({ useAuth: () => auth }));
vi.mock("@/lib/webauthn", async (original) => ({
  ...(await original<object>()),
  passkeysSupported: () => true,
}));

const STATUS = {
  from: "2020-01-01T00:00:00.000Z",
  locked: true,
  secondStep: null,
  email: "anna@firma.test",
  agents: [],
  appPasswords: [],
};
const NONE = { code: false, passkey: false };

type Answers = Record<string, unknown>;
/** Antwortet je Methode und Adresse; ein `Response` geht so hinaus, wie er ist. */
const show = (answers: Answers = {}) => {
  const all: Answers = {
    "GET /api/second-step": STATUS,
    "GET /api/second-step/methods": NONE,
    "POST /api/auth/sign-in/sso/check": { sso: false },
    ...answers,
  };
  const calls: { route: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const route = `${init?.method ?? "GET"} ${url}`;
    calls.push({ route, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const answer = all[route] ?? { ok: true };
    return answer instanceof Response ? answer.clone() : Response.json(answer);
  });
  const onDone = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SecondStepPage onDone={onDone} />
    </QueryClientProvider>,
  );
  return { calls, onDone, all };
};

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole("button", { name }));

beforeEach(() => currentSession.set("alt"));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fake of Object.values(auth)) fake.mockClear();
  auth.login.mockResolvedValue("ok");
});

const setUpCode = async () => {
  await click(new RegExp(m.second_step_code()));
  fill(m.agents_password(), "geheim");
  fill(m.login_code(), "123456");
  await click(m.second_step_code_submit());
};

describe("Zweite Stufe einrichten", () => {
  it("richtet einen Code ein, meldet damit an und beendet die alte Sitzung", async () => {
    const { calls, onDone } = show();
    expect(await screen.findByText(m.second_step_intro_locked())).toBeTruthy();
    expect(screen.queryByRole("button", { name: m.second_step_later() })).toBeNull();
    await setUpCode();
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    const sent = calls.find(({ route }) => route === "POST /api/second-step/code");
    expect(sent?.body).toMatchObject({ password: "geheim", code: "123456" });
    expect(auth.login).toHaveBeenCalledWith("anna@firma.test", "geheim", "123456");
    expect(calls.map(({ route }) => route)).toContain("DELETE /api/access/sessions/alt");
  });

  it("sagt, was nicht stimmt, und meldet dann nicht an", async () => {
    const { onDone } = show({
      "POST /api/second-step/code": Response.json(
        { error: "Das Passwort stimmt nicht.", field: "password" },
        { status: 401 },
      ),
    });
    await setUpCode();
    expect((await screen.findByRole("alert")).textContent).toBe(m.settings_password_wrong());
    expect(auth.login).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("fragt nach einem neuen Code, wenn die Anmeldung damit nicht mehr klappt", async () => {
    auth.login.mockResolvedValue("failed");
    const { all, calls, onDone } = show();
    await screen.findByText(m.second_step_intro_locked());
    all["POST /api/second-step/code"] = { ok: true };
    const wait = setUpCode();
    all["GET /api/second-step/methods"] = { code: true, passkey: false };
    await wait;
    expect(await screen.findByText(m.second_step_again_new())).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    // Die alte Sitzung bleibt, solange es keine neue gibt.
    expect(calls.map(({ route }) => route)).not.toContain("DELETE /api/access/sessions/alt");
  });

  it("bietet keine zweite an, wenn es eine gibt, sondern die Anmeldung damit", async () => {
    const { onDone } = show({ "GET /api/second-step/methods": { code: false, passkey: true } });
    expect(await screen.findByText(m.second_step_again())).toBeTruthy();
    expect(screen.getByRole("heading").textContent).toBe(m.second_step_title_sign_in());
    expect(screen.queryByLabelText(m.login_code())).toBeNull();
    await click(m.login_passkey());
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  });

  it("führt mit Firmenkonto dorthin statt zu einem Code", async () => {
    const { calls } = show({ "POST /api/auth/sign-in/sso/check": { sso: true } });
    expect(await screen.findByRole("button", { name: m.login_sso_submit() })).toBeTruthy();
    expect(calls.map(({ route }) => route)).not.toContain("GET /api/second-step/methods");
  });

  it("lässt vor dem Stichtag die Wahl", async () => {
    const { onDone } = show({
      "GET /api/second-step": { ...STATUS, from: "2099-01-01T00:00:00.000Z", locked: false },
    });
    await click(m.second_step_later());
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("zeigt die Meldung des Servers, wenn der Stichtag nicht lesbar ist, und das Abmelden", async () => {
    show({
      "GET /api/second-step": Response.json({ error: "Nicht feststellbar" }, { status: 503 }),
    });
    expect((await screen.findByRole("alert")).textContent).toBe("Nicht feststellbar");
    await click(m.logout());
    expect(auth.logout).toHaveBeenCalledOnce();
  });
});

describe("Tastatur und Screenreader", () => {
  // Der gedrückte Knopf verschwindet; ohne neuen Ort begänne Tab wieder ganz oben, und nichts sagte an,
  // dass etwas anderes da ist.
  it("der Fokus geht mit jedem Schritt auf die Überschrift", async () => {
    show();
    const onTitle = () => document.activeElement === screen.getByRole("heading", { level: 1 });
    await screen.findByRole("button", { name: new RegExp(m.second_step_code()) });
    expect(onTitle()).toBe(false);
    await click(new RegExp(m.second_step_code()));
    await waitFor(() => expect(onTitle()).toBe(true));
    const back = screen.getByRole("button", { name: m.second_step_back() });
    back.focus();
    fireEvent.click(back);
    await waitFor(() => expect(onTitle()).toBe(true));
  });
});
