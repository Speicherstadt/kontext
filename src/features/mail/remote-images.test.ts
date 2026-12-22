import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { loadRemoteImages, useRemoteImages } from "./remote-images";

vi.mock("@/contacts-core/queries", () => ({ useContacts: () => ({ data: [] }) }));
vi.mock("@/mail-core/image-senders", () => ({ useImageSenders: () => ({ senders: [] }) }));

const mail = (id: string) => ({
  id,
  from: [{ name: "Anna", email: "anna@weber-haustechnik.test" }],
  authenticationResults: null,
});

it("merkt sich je Mail, dass ihre Bilder geladen sind, für jeden Leser", () => {
  const view = renderHook(() => useRemoteImages(mail("m1") as never));
  const print = renderHook(() => useRemoteImages(mail("m1") as never));
  const other = renderHook(() => useRemoteImages(mail("m2") as never));
  expect(view.result.current.loadNow).toBe(false);
  act(() => view.result.current.load());
  expect(view.result.current).toMatchObject({ loadNow: true, allowRemote: true });
  expect(print.result.current.loadNow).toBe(true);
  expect(other.result.current.loadNow).toBe(false);
  act(() => loadRemoteImages("m2"));
  expect(other.result.current.loadNow).toBe(true);
});
