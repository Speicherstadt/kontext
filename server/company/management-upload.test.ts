import { afterEach, describe, expect, it, vi } from "vitest";
import { createUpload } from "./management";

afterEach(() => vi.unstubAllGlobals());

describe("createUpload", () => {
  it("keeps Stalwart's status on the error, so the quota (429) can be told apart", async () => {
    vi.stubGlobal("fetch", async () => new Response("Quota exceeded", { status: 429 }));
    const upload = createUpload("http://stalwart.test", "key");

    await expect(upload("a", "mail", "message/rfc822")).rejects.toMatchObject({
      message: "Stalwart-Upload: 429",
      status: 429,
    });
  });
});
