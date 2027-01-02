// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  appPolicy,
  hardenDownload,
  isDownload,
  showInTab,
  withAppHeaders,
  withCacheRules,
} from "./headers";

describe("downloads through the pass-through", () => {
  it("send HTML and scripts as bytes that never run", () => {
    for (const type of ["text/html", "text/javascript; charset=utf-8", "application/xhtml+xml"]) {
      const headers = new Headers({ "content-type": type });
      hardenDownload(headers);
      expect(headers.get("content-type")).toBe("application/octet-stream");
      expect(headers.get("content-security-policy")).toBe("sandbox");
      expect(headers.get("x-content-type-options")).toBe("nosniff");
      expect(headers.get("content-disposition")).toBe("attachment");
    }
  });

  it("keep the type of images and PDFs, for the previews", () => {
    const headers = new Headers({
      "content-type": "Image/PNG",
      "content-disposition": 'attachment; filename="a.png"',
    });
    hardenDownload(headers);
    expect(headers.get("content-type")).toBe("Image/PNG");
    expect(headers.get("content-disposition")).toBe('attachment; filename="a.png"');
  });

  it("name one type only, whatever follows it: browsers would take the last one", () => {
    // Fetch, "extract a MIME type": of a list, the last type counts, so this would be a script.
    for (const rest of [";a,text/javascript", "; charset=utf-8, text/html"]) {
      const headers = new Headers({ "content-type": `image/png${rest}` });
      hardenDownload(headers);
      expect(headers.get("content-type")).toBe("image/png");
    }
    const list = new Headers({ "content-type": "image/png, text/javascript" });
    hardenDownload(list);
    expect(list.get("content-type")).toBe("application/octet-stream");
  });

  it("are told apart by their path", () => {
    expect(isDownload("/jmap/download/a/b/x.js")).toBe(true);
    expect(isDownload("/jmap")).toBe(false);
  });
});

describe("an attachment opened in a tab", () => {
  const VIEW = "https://kontext.test/jmap/download/a/b/Angebot%20f%C3%BCr%20M%C3%BCller.pdf?view=1";
  const opened = (type: string, url = VIEW) => {
    // As Stalwart sends it (crates/http-proto/src/response.rs, DownloadResponse).
    const headers = new Headers({
      "content-type": type,
      "content-disposition": 'attachment; filename="x"',
    });
    hardenDownload(headers);
    showInTab(headers, new URL(url));
    return headers;
  };

  it("is shown under its own name", () => {
    for (const type of ["application/pdf", "image/png"]) {
      expect(opened(type).get("content-disposition")).toBe(
        "inline; filename*=UTF-8''Angebot%20f%C3%BCr%20M%C3%BCller.pdf",
      );
    }
  });

  it("keeps the sandbox for a photo; only a PDF goes without, for the browser's viewer", () => {
    expect(opened("image/png").get("content-security-policy")).toBe("sandbox");
    expect(opened("application/pdf").get("content-security-policy")).toBe("frame-ancestors 'self'");
  });

  it("encodes what RFC 8187 does not allow in the name (attr-char, §3.2.1)", () => {
    const url = "https://kontext.test/jmap/download/a/b/O'Brien%20(1)*.pdf?view=1";
    expect(opened("application/pdf", url).get("content-disposition")).toBe(
      "inline; filename*=UTF-8''O%27Brien%20%281%29%2A.pdf",
    );
  });

  it("stays a download when it could run (SVG, HTML)", () => {
    for (const type of ["image/svg+xml", "text/html"]) {
      const headers = opened(type);
      expect(headers.get("content-disposition")).toMatch(/^attachment/);
      expect(headers.get("content-security-policy")).toBe("sandbox");
    }
  });

  it("stays a download when the address does not ask for the view", () => {
    const headers = opened("application/pdf", VIEW.replace("?view=1", ""));
    expect(headers.get("content-disposition")).toMatch(/^attachment/);
  });
});

describe("the app's policy", () => {
  it("lets no other site frame Kontext and allows Schreibzeug's frame", () => {
    const policy = appPolicy({ schreibzeug: "https://dokumente.firma.test/" });
    expect(policy).toContain("frame-ancestors 'self'");
    expect(policy).toContain("frame-src 'self' blob: https://dokumente.firma.test;");
    expect(appPolicy()).toContain("frame-src 'self' blob:;");
  });

  it("lets the browser reach LiveKit where it has an address of its own", () => {
    expect(appPolicy({ livekit: "https://rtc.firma.test" })).toContain(
      "connect-src 'self' wss://rtc.firma.test;",
    );
  });

  it("lässt entschlüsselte Sprachnachrichten abspielen, aber nichts von fremden Servern", () => {
    expect(appPolicy()).toContain("; media-src 'self' blob:;");
    expect(appPolicy()).toContain("; connect-src 'self';");
  });

  it("is set on pages that bring no policy of their own", () => {
    const plain = new Headers({ "content-type": "text/html; charset=utf-8" });
    withAppHeaders(plain, "default-src 'self'");
    expect(plain.get("content-security-policy")).toBe("default-src 'self'");
    expect(plain.get("x-frame-options")).toBe("SAMEORIGIN");
    const sandboxed = new Headers({
      "content-type": "text/html",
      "content-security-policy": "sandbox",
    });
    withAppHeaders(sandboxed, "default-src 'self'");
    expect(sandboxed.get("content-security-policy")).toBe("sandbox");
  });
});

describe("private Antworten", () => {
  it("gelten im Cache nur mit dem Cookie, mit dem sie geholt wurden", () => {
    const file = new Headers({ "cache-control": "private, immutable, max-age=31536000" });
    withCacheRules(file, "/jmap/download/a/b/c");
    expect(file.get("vary")).toBe("Cookie");
    const packed = new Headers({ "cache-control": "private", vary: "Accept-Encoding" });
    withCacheRules(packed, "/api/photos/a");
    expect(packed.get("vary")).toBe("Accept-Encoding, Cookie");
  });

  it("lassen die Dateien der App, wie sie sind", () => {
    for (const value of ["public, max-age=31536000, immutable", "no-cache"]) {
      const headers = new Headers({ "cache-control": value });
      withCacheRules(headers, "/assets/a.js");
      expect(headers.has("vary")).toBe(false);
    }
  });

  it("hebt der Browser nicht auf, wenn der Server nichts dazu sagt", () => {
    const answer = new Headers({ "content-type": "application/pdf" });
    withCacheRules(answer, "/api/phone/calls/1/fax");
    expect(answer.get("cache-control")).toBe("no-store");
    const page = new Headers({ "content-type": "image/png" });
    withCacheRules(page, "/icon-192.png");
    expect(page.has("cache-control")).toBe(false);
  });
});
