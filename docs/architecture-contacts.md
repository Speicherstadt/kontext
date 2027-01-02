---
title: "Contacts, photos and company logos"
description: >-
  How Kontext handles contacts: photos, company logos fetched by the server, the contact form, groups
  and vCard import and export.
---

# Contacts

Photos and company logos, the contact form, groups and vCard files.

## Photos { #fotos }

A picture appears wherever a person appears (`src/components/ui/avatar.tsx`); without a photo it shows the
initials. Two sources:

- **Colleagues' profile photos.** Under *Settings → Profile* everyone picks a photo; the app crops the center
  to a square, rotates it upright according to EXIF and scales it down to 256 px as JPEG
  (`src/features/photos/make-photo.ts`). Stalwart has no picture field for people (neither `x:Account` nor
  JMAP `Principal`, RFC 9670), so it lives with the Kontext server: `photos/<Konto-ID>.jpg` next to the
  database (`server/photos/`), at most 200 KB, JPEG only (checked by the first bytes).

  `GET /api/photos`
  lists the photos with their version (the file's modification time) for everyone signed in; the app loads
  `/api/photos/<id>?v=<Version>`, which the browser may keep permanently. Everyone can change and delete only
  their own. It shows up in chat, in calls, on tasks, in the employee list, when sharing and next to mail from
  colleagues (found via the account ID or the email address, `src/lib/photo.ts`). A new photo reaches
  the open apps [without a reload](architecture-calls.md#geteilte-daten).
- **Photos in contacts.** JSContact keeps them in `media` with `kind: "photo"` (RFC 9553 §2.6.4).
    - The app writes the photo into the card as a `data:` URI. Stalwart 1.4.0 would also take a `blobId`
      (`EmbeddedExport` in `crates/jmap/src/contact/set/mod.rs`). Via CardDAV it reaches the phone as `PHOTO`.
    - The app only shows photos embedded in the card: a link to a picture elsewhere would tell that server
      when you look at the contact.
    - From an iPhone or Mac (vCard 3.0, `PHOTO;ENCODING=b;TYPE=JPEG`), Stalwart returns the photo without an
      image type as `data:;base64,…` (calcard 0.3.14, `src/vcard/utils.rs`); the app then recognizes JPEG,
      PNG, GIF and WebP by the first bytes, never SVG.
    - Logos and sounds in `media` are kept on save.
    - Stalwart 1.0 only returns a stored photo as a `blobId`; `listContacts` fetches the bytes with `Blob/get`
      (RFC 9404, `data:asBase64`) and puts them back as a `data:` URI (`src/jmap/contacts.ts`). In an address
      book shared by a colleague, Stalwart 1.0.1 rejects `Blob/get` (`accountNotSupportedByMethod`); the
      contacts then appear without those photos.

A mail itself carries no photo: Gmail shows profile pictures from Google's own accounts, not from the mail.
Next to a mail, Kontext shows the photo of the colleague or contact with the sender's address, but only if
the mail may count as theirs (`fromSender`, see
[sender check](architecture-mail-checks.md#prufung-des-absenders)): a forged “chef@firma.de” from outside gets no face.

The mail list
shows the same picture on every row (`src/lib/row-face.ts`): for this it loads
`header:Authentication-Results:asText:all` with every mail (`SUMMARY_PROPERTIES`) and checks like the
reading view. In “Sent” and “Drafts” it is the first recipient; for a conversation shown as one row, its
last sender. `usePictureOf()` runs once for the whole list, not per row, because it loads the address books.
None of this asks an outside server.

### Company logos { #logos }

Without a photo, a sender gets the logo of their company (`src/lib/sender-logo.ts`, `server/logos/`), once
Company admin has turned it on.

- **Off is the default**, also for installations that update: the switch is `senderLogos` in
  `company_setting`, and only `on` counts; never set, unknown or unreadable means off.
- While it is off, the server contacts no website, notes no domain and serves no logo, not even a stored one.
- Turning it on works at once: the open apps hear it over the
  [live connection](architecture-calls.md#geteilte-daten) and ask.
- Turning it off aborts the running round with its open connections (`stop` in `runner.ts`) and empties the
  table.
- Without Company admin (`STALWART_ADMIN_KEY`) nobody could turn it off again, so there are no logos.

#### Fetching and privacy { #logos-abruf }

**Fetching is independent of reading.** Only the server contacts the company's website, on its own schedule and for all
known domains. Opening, listing or searching mail never triggers a request to the outside; the browser loads logos only
from Kontext. So a logo cannot reveal who looks at which mail when.

- **For whom:** SPF, DKIM and DMARC only prove that a mail comes from a domain, not whose domain it is; a
  lookalike domain passes them too and can serve a copy of the real icon. So a logo needs all of this:
    - the check confirms the sender (`confirmedCheck`; a mail nobody checked, such as a migrated one, is not
      enough)
    - the registered domain belongs to a contact in a shared address book, or the sender lies under a partner
      or trusted domain
    - neither “Lookalike domain” nor “Name mismatch” applies

  The opened mail also knows the reply address and drops the logo next to any warning (`useSenderPicture`);
  the list does not load it. The common mail providers, where anyone gets a mailbox, have none. “Sent” and
  “Drafts” show no logos.

- **Asking:** when it loads, the app sends `POST /api/logos` with all domains it knows from the shared address books and
  the company's lists, never the domain of the mail being read. The answer names the logos the server has, with a
  version; the app loads them from `/api/logos/<domain>?v=<version>`. What is missing, the server fetches afterwards,
  and the [live connection](architecture-calls.md#geteilte-daten) tells the open apps. A domain without a logo gets the same answer as an
  unknown one.
- **What colleagues can find out:** the logos are the same for everyone, so whoever is signed in can ask for a domain
  and see whether the server already has its logo. That would tell that someone in the company knows it. So the app
  leaves out the domains of an address book its owner shares with nobody (`isShared` in
  `src/features/photos/queries.ts`): what shows is only that the domain is in some shared address book or in the
  company's lists, not in which one.

#### Fetching and storage { #logos-speicher }

- **Fetching** (`fetch-logo.ts`, `runner.ts`): from the domain's own website, without a service in between.
    - The icon the start page names (`icon-links.ts`), else `/apple-touch-icon.png` and `/favicon.ico`.
    - Only registered domains, only addresses on the internet (`server/internet-get.ts`, as for
      [calendars](architecture-calendar-sharing.md#kalender-abonnieren)), only port 443.
    - 20 seconds per domain, including DNS and all redirects.
    - The first time is when a domain becomes known, such as with a new contact; the server looks again after 30
      days, after 7 where there was no logo.
    - If the website is away, the old logo stays.
- **What counts as a logo** (`image.ts`): PNG and ICO by their first bytes, at most 100 KB and 512 px per side according
  to the file's header. No SVG, which can carry scripts and links, and so no BIMI, whose logos are SVG. The answer
  carries `nosniff` and a `sandbox` policy.
- **Storage:** table `domain_logo`, one row per domain for the whole company, at most 3,000; a domain no app has asked
  for in 90 days goes.

## Contact form { #kontaktformular }

The form (`src/lib/contact-form.ts`) shows first name, last name, company with department
(`organizations` with `units`, RFC 9553 §2.2.3), position (`titles` of kind `title`, §2.2.5), all email
addresses (`emails`, §2.3.1), all numbers (`phones`, §2.3.3) with their kind, the first address with street,
postal code, city and country (`addresses`, components `name`, `postcode`, `locality`,
`country`, §2.5.1), the website (the first link that is neither a document nor a contact link of kind `contact`, §2.6.3), the birthday
(`anniversaries` of kind `birth`, §2.8.1, which the [birthday calendar](architecture-calendar.md#geburtstage) reads) and the note.

In JSContact the kind of a number is stored in two fields: mobile and fax as `features` (`mobile`, `fax`),
work and home as `voice` with the context `work` or `private`.

A card from an iPhone, from a vCard or from merging holds more than the form shows.

- So that nothing is lost on save, `formToCard` only writes the properties whose fields have changed (JMAP
  always replaces a property as a whole), and keeps within them what the form does not know: keys of the
  entries, a second address, region, roles, further departments, titles and middle names in the name,
  documents among the links, other anniversaries.
- Only what would be wrong after a change is dropped: `full` of name and address, `countryCode` for a
  different country.
- The form shows older contacts with “77815 Bühl” in one field as postal code and city separately. A birthday
  without a year (vCard `BDAY:--0504`) fits no date field; the form leaves it empty and unchanged, and the
  contact view shows it.
- The same mapping is used by “Save as contact” and by the tools `create_contact` and `update_contact` of the
  [AI agents](agents.md), whose `email` and `phone` stand for the first address and number.

**Fields from other programs** (`src/lib/contact-fields.ts`, for the app and the server): as with
[appointments](architecture-calendar.md#felder-anderer-programme), wherever Kontext reads a card from Stalwart or from the copy on the
device, a field whose value does not have the type RFC 9553 gives it counts as left out. So does an entry
without the value it stands for, such as a phone number without `number`, and a year with more than four digits.
Fields Kontext does not know stay as they are. Both share their building blocks (`src/lib/shape.ts`).

## Contact groups { #kontaktgruppen }

A group is a JSContact card with `kind: "group"`; its `members` holds the members' `uid`s (RFC 9553).
Stalwart stores it like any contact. Members always come from the same account, because a `uid` is only
unique there.

## vCard import and export { #vcard-import-und-export }

On import, Stalwart reads the file (`ContactCard/parse`, mapping per RFC 9555). The app splits the file into
individual cards and creates them as blobs with `Blob/upload` (RFC 9404) in the same request, 10 per request
(Stalwart's `parseLimitContact`), so that every result belongs to its card; Stalwart 1.2 answers with a list
per blob, older versions with the card itself.

Cards that already exist in the
address book (same `uid`, or same name and same email address) are skipped; before creating, the app shows
how many are new. The export writes vCard 4.0 (RFC 6350) from the fields the app edits, including groups with
`MEMBER`.
