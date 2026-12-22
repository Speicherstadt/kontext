import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import {
  type OpenedMail,
  openedMail,
  rememberOpened,
  shownSubject,
  useOpenedPreview,
  useShownSubject,
} from "./opened-mails";

const mail = (subject: string | null, text = ""): OpenedMail => ({
  subject,
  text,
  html: null,
  attachments: [],
});

it("zeigt Betreff und Anfang einer geöffneten Mail, nur bei dieser Mail", () => {
  const email = { id: "m1", subject: "Vertrauliche Nachricht" };
  const subject = renderHook(() => useShownSubject(email));
  const preview = renderHook(() => useOpenedPreview("m1"));
  const other = renderHook(() => useShownSubject({ id: "m2", subject: "Angebot" }));
  expect(subject.result.current).toBe("Vertrauliche Nachricht");
  expect(preview.result.current).toBeUndefined();
  const opened = mail("Pumpe im Keller", " Guten\n  Tag ");
  act(() => rememberOpened("m1", opened));
  expect(subject.result.current).toBe("Pumpe im Keller");
  expect(preview.result.current).toBe("Guten Tag");
  expect(other.result.current).toBe("Angebot");
  expect(openedMail("m1")).toBe(opened);
  expect(shownSubject(email)).toBe("Pumpe im Keller");
});

it("schreibt nichts in den Speicher des Browsers", () => {
  localStorage.clear();
  rememberOpened("m3", mail("Geheim", "Geheim"));
  expect(localStorage.length + sessionStorage.length).toBe(0);
});
