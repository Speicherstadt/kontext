import { describe, expect, it } from "vitest";
import { teamsInvitationHtml, teamsJoinLink } from "../../dev/seed-teams";
import {
  descriptionHtml,
  descriptionText,
  isHtmlDescription,
  labelledLinksHtml,
  notesDocument,
  savedDescription,
} from "./event-description";

const html = (description: string) => ({ description, descriptionContentType: "text/html" });

describe("isHtmlDescription", () => {
  // RFC 8984 §4.2.3: a media type, parameters allowed; left out it is text/plain.
  it("knows HTML by its media type, with or without parameters", () => {
    expect(isHtmlDescription(html("<p>x</p>"))).toBe(true);
    expect(
      isHtmlDescription({ description: "x", descriptionContentType: "TEXT/HTML; charset=utf-8" }),
    ).toBe(true);
    expect(isHtmlDescription({ description: "Bitte <Muster> mitbringen" })).toBe(false);
    expect(isHtmlDescription({ description: "x", descriptionContentType: "text/plain" })).toBe(
      false,
    );
  });
});

/**
 * A description as Google Calendar exports it (DESCRIPTION, unescaped): HTML in text, without
 * ALTREP or X-ALT-DESC, the details of the Meet call as lines of text behind it.
 */
const GOOGLE = [
  `Hallo zusammen,<br><br>anbei die Agenda:<ul><li>Rückblick Q3</li><li>Planung Q4</li></ul>` +
    `<b>Ort:</b> Besprechungsraum 2<br>Unterlagen: <a href="https://drive.google.com/drive/folders/abc">Ordner in Drive</a>`,
  "",
  "-::~:~::~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~::~:~::-",
  "Mit Google Meet teilnehmen: https://meet.google.com/abc-defg-hij",
].join("\n");

describe("isHtmlDescription for Google's HTML in text (#584)", () => {
  it("knows Google's HTML without a type or as text/plain", () => {
    expect(isHtmlDescription({ description: GOOGLE })).toBe(true);
    expect(isHtmlDescription({ description: GOOGLE, descriptionContentType: "text/plain" })).toBe(
      true,
    );
    expect(isHtmlDescription({ description: "<html-blob><b>Agenda</b></html-blob>" })).toBe(true);
  });

  it("leaves text that only mentions a tag or has angle brackets of its own as text", () => {
    for (const description of [
      "Zeilenumbruch mit <br> erzeugen",
      "Bitte <Name> eintragen",
      "<b>Wichtig</b>: a < b",
      `Beitreten<https://teams.microsoft.com/l/x>`,
      "Kein HTML, nur Text",
    ])
      expect(isHtmlDescription({ description })).toBe(false);
  });

  it("does not take another type for text", () => {
    expect(isHtmlDescription({ description: GOOGLE, descriptionContentType: "text/x-foo" })).toBe(
      false,
    );
  });

  it("shows it cleaned, with the link to Drive and the lines of the Meet part", () => {
    const shown = new DOMParser().parseFromString(
      notesDocument(descriptionHtml({ description: GOOGLE }), false),
      "text/html",
    );
    expect(shown.querySelector("a")?.getAttribute("href")).toBe(
      "https://drive.google.com/drive/folders/abc",
    );
    expect(shown.body.textContent).not.toContain("<b>");
    expect(shown.body.innerHTML).toContain("<br>Mit Google Meet teilnehmen");
  });

  it("is edited as text with the link's address behind it; unchanged, it stays as it was", () => {
    const text = descriptionText({ description: GOOGLE });
    expect(text).toContain("Ort: Besprechungsraum 2");
    expect(text).toContain("Ordner in Drive <https://drive.google.com/drive/folders/abc>");
    expect(text).toContain("Mit Google Meet teilnehmen: https://meet.google.com/abc-defg-hij");
    expect(text).not.toMatch(/<(b|br|ul|li)>/);
    expect(savedDescription(text, { description: GOOGLE })).toEqual({
      description: GOOGLE,
      descriptionContentType: undefined,
    });
    expect(savedDescription(`${text}\nNeu`, { description: GOOGLE })).toEqual({
      description: `${text}\nNeu`,
      descriptionContentType: "text/plain",
    });
  });
});

describe("descriptionText", () => {
  it("turns HTML into text without tags", () => {
    // What Stalwart 1.2.4 and 1.3.0 give for a STYLED-DESCRIPTION written over CalDAV (#575).
    expect(descriptionText(html("<p>Hallo <b>Welt</b></p>"))).toBe("Hallo Welt");
  });

  it("keeps the target of a link behind its text, once", () => {
    expect(
      descriptionText(
        html(
          '<p>Plan: <a href="https://bau.test/plan">Grundriss</a></p><p><a href="https://bau.test/">https://bau.test/</a></p>',
        ),
      ),
    ).toBe("Plan: Grundriss <https://bau.test/plan>\nhttps://bau.test/");
  });

  it("gives a Teams invitation as readable text with the link to join", () => {
    const text = descriptionText(html(teamsInvitationHtml));
    expect(text).toContain(`Besprechung jetzt beitreten <${teamsJoinLink}>`);
    expect(text).toContain("Besprechungs-ID: 385 216 904 117");
    expect(text).toContain("Kennung: Xa7Lq2");
    expect(text).toContain("+49 69 365052323,,481729356#\tDeutschland, Frankfurt am Main");
    expect(text).toContain("Lokale Nummer finden <https://dialin.teams.microsoft.com/");
    expect(text).not.toMatch(/<(div|span|a|table|img|meta)\b|style=|charset/);
    // Lines of the source's layout (spaces, empty boxes) leave at most one empty line.
    expect(text).not.toMatch(/\n\s*\n\s*\n/);
  });

  it("leaves plain text as it is", () => {
    expect(descriptionText({ description: "Bitte <Muster> mitbringen" })).toBe(
      "Bitte <Muster> mitbringen",
    );
    expect(descriptionText({})).toBe("");
  });
});

describe("notesDocument", () => {
  const anchors = (document: string) => document.match(/<a\b[^>]*>/g) ?? [];

  it("shows a Teams invitation with its links clickable in a new tab", () => {
    const document = notesDocument(teamsInvitationHtml, false);
    const join = anchors(document).find((tag) => tag.includes(`href="${teamsJoinLink}"`));
    expect(join).toContain('target="_blank"');
    expect(join).toContain('rel="noopener noreferrer"');
    expect(document).toContain("Besprechung jetzt beitreten");
    expect(document).toContain("<table");
    for (const tag of anchors(document)) expect(tag).toContain('rel="noopener noreferrer"');
  });

  it("loads no picture from the internet, also behind the CSP", () => {
    const document = notesDocument(teamsInvitationHtml, false);
    expect(document).not.toContain("statics.teams.cdn.office.net");
    expect(document).toContain("default-src 'none'");
    expect(document).toMatch(/img-src data: blob:;/);
    // No broken picture where the logo was.
    expect(document).toContain('<img alt="Keller Elektro" width="120" height="32">');
    expect(document).toContain("img:not([src]) { display: none; }");
  });

  it("removes scripts, event handlers, javascript: links and remote content", () => {
    const document = notesDocument(
      `<p>Agenda</p>
      <script>alert(1)</script>
      <img src="x" onerror="alert(2)">
      <a href="javascript:alert(3)">Beitreten</a>
      <svg onload="alert(4)"><circle r="5"></circle></svg>
      <img src="https://tracker.test/pixel.gif">
      <div style="background:url(https://tracker.test/bg.png)">Hintergrund</div>
      <iframe src="https://evil.test"></iframe>
      <form action="https://phish.test"><input name="pw"></form>`,
      false,
    );
    const body = document.slice(document.indexOf("<body"));
    expect(body).not.toMatch(
      /<script|onerror|onload|javascript:|tracker\.test|<iframe|<form|<input/i,
    );
    expect(body).toContain("<p>Agenda</p>");
    expect(body).toContain("Beitreten");
    expect(body).toContain("Hintergrund");
  });

  it("turns the colours around in the dark theme", () => {
    const document = notesDocument('<p style="color:#242424">Text</p>', true);
    expect(document).toContain("color-scheme: dark");
    expect(document).not.toContain("#242424");
  });
});

describe("savedDescription", () => {
  const teams = { ...html(teamsInvitationHtml) };

  it("keeps HTML notes as they are while the text stays the same", () => {
    expect(savedDescription(descriptionText(teams), teams)).toEqual({
      description: teamsInvitationHtml,
      descriptionContentType: "text/html",
    });
    // The form trims what it saves; a blank line at the end changes nothing.
    expect(savedDescription(`${descriptionText(teams)}\n`, teams)).toEqual({
      description: teamsInvitationHtml,
      descriptionContentType: "text/html",
    });
  });

  it("saves changed HTML notes as text, with the links' targets", () => {
    const text = `Bitte Pläne mitbringen.\n\n${descriptionText(teams)}`;
    expect(savedDescription(text, teams)).toEqual({
      description: text,
      descriptionContentType: "text/plain",
    });
    expect(savedDescription("", teams)).toEqual({
      description: null,
      descriptionContentType: "text/plain",
    });
  });

  it("saves plain notes as before", () => {
    expect(savedDescription(" Muster ", { description: "Alt" })).toEqual({ description: "Muster" });
    expect(savedDescription("", undefined)).toEqual({ description: null });
  });
});

describe("labelledLinksHtml", () => {
  const join = "https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0";

  it("makes Text<URL> one link with the text as its label, with or without a space", () => {
    expect(labelledLinksHtml(`Jetzt an der Besprechung teilnehmen<${join}>`)).toBe(
      `<p><a href="${join}">Jetzt an der Besprechung teilnehmen</a></p>`,
    );
    expect(labelledLinksHtml(`Teilnehmen <${join}>`)).toBe(
      `<p><a href="${join}">Teilnehmen</a></p>`,
    );
  });

  it("keeps lines, paragraphs and the separator between two links on a line", () => {
    const text = [
      `Hilfe?<https://aka.ms/JoinTeamsMeeting>`,
      "Kennung: <b>Xa7Lq2</b>",
      "",
      `Besprechungsoptionen<https://teams.microsoft.com/o> | PIN zurücksetzen<https://dialin.example/p>`,
    ].join("\n");
    expect(labelledLinksHtml(text)).toBe(
      `<p><a href="https://aka.ms/JoinTeamsMeeting">Hilfe?</a><br>Kennung: &lt;b&gt;Xa7Lq2&lt;/b&gt;</p>` +
        `<p><a href="https://teams.microsoft.com/o">Besprechungsoptionen</a> | ` +
        `<a href="https://dialin.example/p">PIN zurücksetzen</a></p>`,
    );
  });

  it("keeps an introduction ending in a colon as text before the link", () => {
    expect(
      labelledLinksHtml("Für Organisatoren: Besprechungsoptionen<https://teams.microsoft.com/o>"),
    ).toBe(
      `<p>Für Organisatoren: <a href="https://teams.microsoft.com/o">Besprechungsoptionen</a></p>`,
    );
    // So a domain as the link's text stands alone, and the link guard compares it with the target.
    expect(labelledLinksHtml("Beitreten: teams.microsoft.com<https://login.evil.example/t>")).toBe(
      `<p>Beitreten: <a href="https://login.evil.example/t">teams.microsoft.com</a></p>`,
    );
  });

  it("keeps free addresses links of their own beside a labelled one", () => {
    expect(labelledLinksHtml(`Plan: https://bau.test/plan.pdf\nBeitreten<${join}>`)).toBe(
      `<p>Plan: <a href="https://bau.test/plan.pdf">https://bau.test/plan.pdf</a><br>` +
        `<a href="${join}">Beitreten</a></p>`,
    );
  });

  it("keeps a free address before a labelled link on the same line out of its label", () => {
    // Else the label would start with bau.test's address and lead to Teams, unasked by the guard.
    expect(labelledLinksHtml(`Plan https://bau.test/plan.pdf, Beitreten<${join}>`)).toBe(
      `<p>Plan <a href="https://bau.test/plan.pdf">https://bau.test/plan.pdf</a>, ` +
        `<a href="${join}">Beitreten</a></p>`,
    );
  });

  it("leaves notes without such a link as text", () => {
    expect(labelledLinksHtml("Plan: https://bau.test/plan.pdf")).toBeNull();
    // Angle brackets without an address, an address as its own label, no text before it.
    expect(labelledLinksHtml("Bitte <Name> eintragen")).toBeNull();
    expect(labelledLinksHtml(`${join}<${join}>`)).toBeNull();
    expect(labelledLinksHtml(`<${join}>`)).toBeNull();
    // More than one space apart, the text is no label.
    expect(labelledLinksHtml(`Beitreten   <${join}>`)).toBeNull();
  });

  it("escapes the label, so it brings no markup of its own", () => {
    expect(labelledLinksHtml(`<img src=x onerror=alert(1)>Los<${join}>`)).toContain(
      `>&lt;img src=x onerror=alert(1)&gt;Los</a>`,
    );
  });
});
