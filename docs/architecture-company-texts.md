---
title: "Signatures, footers and company logo"
description: >-
  How company signatures, out-of-office templates, the legal footer and the company logo are stored
  and applied in Kontext.
---

# Signatures, texts and logo

Out of office, signatures (the company's and your own), the “External” hint, the legal footer and the
company logo.

## Out of office and templates { #abwesenheit }

- **Out of office** of an employee (e.g. when sick) is their `VacationResponse`; the deputy appears as a separate line
  in the message. If they have rules, it runs in their script (see [Rules](architecture-rules-search.md#regeln)); the
  server uses the same code as the app for this.
- **Out-of-office templates:** a list of title and text as JSON in `company_setting` (key `vacationTemplates`), read by
  every signed-in user (`GET /api/company/vacation-templates`), changed as a whole only by the company admin (`PUT`).
  They are filled in by the app on selection (`src/lib/vacation-template.ts`); as always only the finished text of the
  `VacationResponse` is stored.

## Signatures { #signaturen }

**Company signature:** a template with `[Name]` and `[E-Mail]`, stored in Kontext's SQLite database
(`company_setting`).

- “Apply to everyone” writes it into every sender address (`Identity`) of all active employees, filled in with the
  identity's name and address; new employees get it when created.
- `[Telefon]`, `[Mobil]`, `[Position]` and `[Abteilung]` each person enters themselves (*Settings → Profile*,
  `/api/signature-details`, table `signature_detail`; Stalwart's `x:Account` has no fields for this). Saving
  immediately rewrites the company signature into your own sender addresses.
- A line with a placeholder without a value is dropped (`server/company/signature.ts`): in plain text the line, in
  HTML its text including its icon, `<br>` and whatever it leaves empty (bold, a whole paragraph), in a table the
  whole row including its label (and the table if no row remains). Intentional blank lines of the template stay.
- In a layout table, where a cell holds several lines or spans rows, only the line goes
  (`server/company/signature-rows.ts`). Its label in the column beside it goes too if both columns have the same
  number of lines, at least two, and the values are nothing but placeholders.

### HTML and pictures { #signatur-html }

**Signature with HTML and pictures:** your own signature and the company signature applied to you are the
`htmlSignature` of the JMAP `Identity`.

- One from HTML source is wrapped in `<div data-signature-html>`; the composer keeps that as one closed block
  (`src/mail-core/signature/block.ts`) and shows it in a shadow root, and in a quoted mail the mark is taken off.
  Rules from a `<style>` (Outlook) are written to the elements they apply to (`src/lib/signature-styles.ts`).
- The preview of the HTML source switches between light and dark (`src/mail-core/signature/frame.ts`). Dark goes through
  `sanitizeMailHtml(…, { dark: true })` like a mail being read, only for display: source, saved and sent signature stay
  as they are, and the dark preview cannot be selected, so its colors are never copied into a signature. The editor has
  no such switch, because there the colors are part of the content.
- The browser sanitizes it when it is saved, when it is shown and when a mail is written
  (`src/lib/signature-html.ts`); the server checks only the size of the company template.
- Uploaded and embedded pictures are stored inside it as `data:` URIs; one with a web address stays a link to the
  internet. While editing, one that cannot be loaded (`cid:`, a file path) is an `<img>` without `src` whose
  `data-picture` keeps its reference; preview and editor draw it as a placeholder (`src/lib/signature-gaps.ts`,
  `src/mail-core/signature/gap.ts`), and saving puts the alternative text there.
- Pictures embedded in a mail are shown from `blob:` URLs that end when it closes, so Kontext keeps those of the last
  copy in memory for a paste into a signature (`src/lib/copied-mail.ts`). It also remembers whether the mail was shown
  dark: the browser copies the colors it shows, and `lightColors` (`src/lib/mail-colors.ts`) turns them back for white
  paper, only roughly where a color had been raised further to be readable.
- The browser shrinks pictures, aiming for 40 KB each, because Stalwart by default takes at most 102,400 bytes per
  signature (`maxSignatureSize`); Kontext stops at 100,000.
- When a mail is written each embedded picture becomes a file of its own with a Content-ID. Unlike an attachment,
  which is uploaded at once, it stays in the browser until the draft is saved or the mail is sent, and goes out as an
  inline part (`cid:`), encrypted mails included.

### Following the sender { #signatur-absender }

**The signature follows the sender** (`src/features/mail/composer-signature.ts`):

- A signature written in the editor stands in the mail in a `<div data-signature-text>`
  (`src/mail-core/signature/text.ts`), one from HTML in its closed block. Both marks go into drafts, so the composer
  finds the signature again.
- When the sender changes, it compares the marked block with the signature it put there: unchanged, it is replaced;
  changed by hand, only after a question; missing although the sender had one, it was deleted and nothing is inserted.
  A draft from before the mark keeps its signature.
- Stalwart gives the account of a shared mailbox identities of its own, usually without a signature; then the one of
  the own identity with the same address applies (`withOwnSignature` in `src/lib/compose.ts`, as for “Reply to”).

### Several signatures { #mehrere-signaturen }

**Several signatures** (`src/lib/signature-book.ts`, `src/jmap/signature-book.ts`):

- The default for new mails stays in the JMAP `Identity`, so that other programs see it. The others and the choices per
  address are in one JSON file, `kontext-signatures.json`, at the top level of the person's own file storage in
  Stalwart (`FileNode`).
- The file, because the private mailbox metadata in Stalwart 1.3 hold only 8,192 bytes, too few for a logo; a file may
  have 25 MB, and Kontext stops at 5 MB.
- Writes carry `ifInState` and are repeated on a conflict, so two devices do not overwrite each other. A file Kontext
  cannot read is never overwritten. Without the file everything is as with one signature; an older version ignores it.
- The mark in the mail (`data-signature-text`, `data-signature-html`) carries the id of the chosen signature, so a
  draft knows its choice (`src/mail-core/signature/choice.ts`).
- The company's templates are in `company_setting`: `signature` (the default for new mails, as before),
  `signatureTemplates` (the others and the default for replies) and `signaturePublished` (what was last applied;
  employees get only that, `/api/signature-details/templates`).
- “Apply to everyone” first puts a signature of their own into the person's file
  (`server/company/signature-apply.ts`); if that fails, the identity stays as it is.

## “External” hint and legal footer { #extern-hinweis }

**“External” hint** (`server/company/external-hint.ts`): the switch is in `company_setting`, the partner domains in the
table `partner_domain`, the trusted domains in `trusted_domain`.

| Route | Who | Does |
| --- | --- | --- |
| `GET /api/company/external-hint` | every signed-in user | read; the app needs your own domains for it (`x:Domain`, read with Kontext's Stalwart key) |
| `PUT /api/company/external-hint` | company admin | the switch and the partners |
| `PUT …/trusted` | company admin | the whole list of trusted domains |
| `POST …/trusted` | company admin | one more from the warning in the reading pane |

- The `POST` takes exactly the sender's domain (`trustableDomain` in `src/lib/sender-check.ts`).
- Whether an address is outside is decided by the app itself (`src/lib/external-hint.ts`: domain including
  subdomains). The confirmation before sending follows “Forgot the attachment?”, for events only for attendees who
  were not invited before.

**Legal footer:** plain text in `company_setting` (key `legalFooter`), read by every signed-in user
(`GET /api/company/legal-footer`), changed only by the company admin (`PUT`).

- The app appends it only when sending (`src/lib/legal-footer.ts`: HTML-escaped, text part with a blank line), to the
  normal mail, the encrypted and signed mail and the mail with the link from “Send confidentially”.
- Autosave and “Save as draft” take the text without it, so it does not appear twice after reopening a draft. A mail
  brought back with “Undo” was sent with it; when it is opened as a draft the composer takes it out
  (`withoutLegalFooter`, at the `data-legal-footer` block).
- It is appended by the app, not by the mail server; so it only applies to mails from Kontext.

## Company logo { #firmenlogo }

Only with Stalwart Enterprise (`server/company/branding.ts`, in the company admin
`src/features/company/branding-section.tsx`; without a license the entry is missing, and the routes under
`/api/company/branding` answer 403). Stalwart itself sends the email reminder and
its emails about invitations (CalDAV, replies from the calendar, see [Invitations](architecture-calendar-invitations.md#einladungen)),
with its built-in templates and a logo (as a `cid:` image in the email). Kontext does not keep the
logo itself; it lives in Stalwart's singleton `x:Branding`, property `logo` (Enterprise only; struct
`Branding` in `crates/registry/src/schema/structs.rs` of stalwartlabs/stalwart v1.2.4). Null means
Stalwart's own.

Until 1.2.3 the logo was in `x:Enterprise`, and custom HTML templates for both emails existed
(`x:CalendarAlarm.template`, `x:CalendarScheduling.emailTemplate`). Stalwart 1.2.4 moves the logo
and deletes the templates on its first start (`server_logo()` and `templates()` in
`crates/common/src/manager/migrate/v1.rs`); since then the emails are styled only by the branding.

A logo whose stored value is longer than 350,000 characters (a file of about 256 KB as a `data:`
URI) is not moved but dropped: it fails `Branding::validate`
(`crates/registry/src/schema/structs_impl.rs`), and `server_logo()` then goes on without it.
Kontext offers the logo only, not the rest of `x:Branding` (accent color, footer text, dark logo).

Stalwart reads the branding when it needs it and forgets its cached copy itself when `x:Branding`
changes (`CacheInvalidation::Branding` in `crates/common/src/cache/invalidate.rs`), so Kontext
neither reloads the settings nor clears caches. For this the role `Kontext-Server` needs the
permissions `sysBrandingGet` and `sysBrandingUpdate`
([Installation](installation-company-admin.md#firmenverwaltung-einschalten)); if they are missing, the company
admin says to run the setup command again.

**Logo** (`src/lib/company-logo.ts`): Stalwart takes a `data:` URI, Base64 or an http(s) address
(`LogoSource::parse` in `crates/common/src/enterprise/logo.rs`) and checks it when it is saved: at
most 256 KB, PNG, JPEG, WebP or SVG, an SVG without scripts, event handlers or external references
(`validate_inline_image`, `validate_svg` in `crates/common/src/enterprise/brand/image.rs`).

For the emails Stalwart turns SVG and WebP into PNG. Kontext uploads the file as a `data:` URI and checks size and
type beforehand the way Stalwart does, the type by its content; a refused SVG comes back with
Stalwart's reason. A domain with its own logo (`x:Domain`, `branding`) keeps it.
