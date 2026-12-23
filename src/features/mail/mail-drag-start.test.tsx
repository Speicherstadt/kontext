import { renderHook } from "@testing-library/react";
import type { DragEvent } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { type DraggedMail, useStartMailDrag } from "./mail-drag";

const session = vi.hoisted(() => ({ data: undefined as { downloadUrl: string } | undefined }));
vi.mock("@/auth/session", () => ({ useSession: () => session }));

const MAIL: DraggedMail = {
  accountId: "a1",
  from: "inbox",
  email: { id: "e1", blobId: "b1", subject: "Angebot Bad" } as EmailSummary,
};

/** Beginnt das Ziehen und gibt zurück, was der Drag dann trägt. */
const startDrag = () => {
  const data = new Map<string, string>();
  const dataTransfer = {
    effectAllowed: "uninitialized",
    setData: (type: string, value: string) => void data.set(type, value),
  };
  const { result } = renderHook(() => useStartMailDrag());
  result.current({ dataTransfer } as unknown as DragEvent, MAIL);
  return { data, effectAllowed: dataTransfer.effectAllowed };
};

describe("useStartMailDrag", () => {
  beforeEach(() => {
    session.data = {
      downloadUrl:
        "https://mail.weber.test/jmap/download/{accountId}/{blobId}/{name}?accept={type}",
    };
  });
  afterEach(() => vi.unstubAllEnvs());

  it("trägt die Mail für die Ordner und die Datei für außerhalb", () => {
    const { data } = startDrag();
    expect(JSON.parse(data.get("application/x-kontext-mail")!)).toEqual(MAIL);
    expect(data.get("DownloadURL")).toBe(
      "message/rfc822:Angebot Bad.eml:https://mail.weber.test/jmap/download/a1/b1/Angebot%20Bad.eml?accept=message%2Frfc822",
    );
  });

  it("erlaubt außerhalb das Kopieren und für die Ordner das Verschieben", () => {
    expect(startDrag().effectAllowed).toBe("copyMove");
  });

  it("bietet in der Demo keine Datei an, das Verschieben bleibt", () => {
    vi.stubEnv("MODE", "demo");
    const { data, effectAllowed } = startDrag();
    expect(data.has("application/x-kontext-mail")).toBe(true);
    expect(data.has("DownloadURL")).toBe(false);
    expect(effectAllowed).toBe("copyMove");
  });
});
