---
title: "Attachments and risky files"
description: >-
  How Kontext handles attachments: preview and download, risky file names and contents, ZIP and
  winmail.dat files, virus scanning.
---

# Attachments { #anhange }

How attachments are shown and which files Kontext warns about.

Every attachment is a card (`src/features/mail/attachments.tsx`): a preview at the top, type, name,
size and download at the bottom. Photos (PNG, JPEG, GIF, WebP, AVIF, BMP, SVG; up to 15 MB) are
shown by the browser itself; for PDFs (up to 25 MB) pdf.js draws the first page as an image. pdf.js
is only loaded when a PDF is visible and does its work in its worker (same origin, the CSP allows
`'self'`); as a pure build dependency it does not go into the server image. Everything else gets a
colored tile by file type (`src/lib/attachment-kind.ts`).

A click on the preview opens PDFs and photos in a new tab, at their download address with `view=1`.

- Its path ends in the file's name, and the server answers `Content-Disposition: inline` with it (`showInTab`
  in `server/headers.ts`), so a file saved from the tab keeps its name.
- The name always gets the extension of what the tab shows (`attachmentViewUrl`): a `Rechnung.pdf.exe` shown
  as a PDF must not be saved as a program past the question before risky downloads. A `blob:` address would
  name the saved file after its UUID.
- Only the demo, which has no server, opens the blob the preview has already loaded.
- Everything else is only downloaded: as a page, SVG and HTML would run with the app's permissions. What opens
  is decided by the type the file really has, never by its name (an “Rechnung.pdf” can be HTML).
- Every blob from a mail gets its type from Kontext (`src/lib/safe-blob.ts`): download links (PGP, “Send
  confidentially”, confidential chat files) are `application/octet-stream`, embedded images (`cid:`) only
  raster images as `blob:` (also without an image type, recognized by their first bytes) or SVG as a `data:`
  address, which no tab opens as a page; other parts get no address.
- The server sends downloads through `/jmap/download/…` with `Content-Security-Policy: sandbox` (except for a
  PDF opened in a tab, where it could stop the browser's viewer) and `nosniff`, and whatever is not an image
  or PDF as `application/octet-stream`, always with a single type – so no `<script src>` loads an attachment
  as a script either (`server/headers.ts`).
- The server sets the app's Content Security Policy itself; Caddy only adds it where a response has none of
  its own.
- It does not allow `'unsafe-eval'`; that is why Zod runs without JIT (`z.config({ jitless: true })` in
  `src/lib/zod.ts`, the app takes `z` only from there), otherwise the browser would log a violation in the
  console on Zod's probe with `new Function`.
- The test data has real PDFs (`dev/pdf.ts`) and a floor plan as SVG.

**Sending:** an image in the text goes out as an inline image (`cid:`, together with the HTML in
`multipart/related`). “Forward as attachment” uses the raw version that Stalwart has of every mail (JMAP
`blobId`); nothing is downloaded and uploaded again.

## Risky attachments { #riskante-anhange }

In a mail from outside, recognized by Stalwart's `Authentication-Results` on top (mails from
colleagues have none, see [Sender check](architecture-mail-checks.md#prufung-des-absenders)), the cards warn about
attachments that malware usually comes as, and ask once before the download
(`src/features/mail/risky-attachments.tsx`). The check is a pure function
(`src/lib/risky-attachment.ts`): the extensions marked BAD in Stalwart's spam filter
([file_extensions.txt](https://github.com/stalwartlabs/spam-filter/blob/v3.0.5/lists/file_extensions.txt)),
grouped into programs, Office with macros, HTML and disk images.

Office with macros goes beyond
Stalwart: besides `docm`, `xlsm` and `pptm` it counts the other extensions that Microsoft's
[Security notes for Office solution developers](https://learn.microsoft.com/en-us/office/vba/library-reference/concepts/security-notes-for-microsoft-office-solution-developers)
name as macro-enabled (`dotm`, `xltm`, `xlam`, `potm`, `ppam`, `ppsm`). Also risky: a BAD extension behind a document
extension (`rechnung.pdf.exe`); characters that change the direction of text (U+202E and the other
controls of UAX #9); a declared type that does not fit `pdf` or `txt`, as Stalwart's
`MIME_BAD_ATTACHMENT` does.

### File name

A name counts as it is saved (`savedNames` in `src/lib/saved-name.ts`): without control characters and line separators,
without dots, white space and U+180E at the end, without white space in the extension (Firefox), without a version number
such as `;1` at the end (UnZip), whole and up to a NUL byte (in a ZIP file only up to it), and of a path the last part that remains.

This goes for attachments, for the
entries of a ZIP file and for the names in a `winmail.dat`; a `winmail.dat` itself is recognized the same way.

### Content

A generic type (`application/octet-stream`, `application/x-download`, `application/download`,
`application/force-download`, `binary/octet-stream`) says nothing about the file, so for a document
(by its extension) the first 1,024 bytes decide instead (`src/lib/file-signature.ts`). Stalwart
compares type and first bytes only for other types and skips `application/octet-stream`
(`MIME_GOOD`/`MIME_BAD`,
[mime.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/spam-filter/src/analysis/mime.rs#L345-L362)).

A Windows program (`MZ` and `PE\0\0` at the offset stored at 0x3c,
[PE Format](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#ms-dos-stub-image-only))
or HTML (the patterns of [MIME Sniffing §7.1](https://mimesniff.spec.whatwg.org/#identifying-a-resource-with-an-unknown-mime-type),
such as `<!DOCTYPE HTML`, `<html` or `<script` after leading whitespace) is risky under any of
these extensions, also as `.txt` or `.csv`; a program whose `PE\0\0` lies behind the bytes read is
not recognised. Otherwise the start has to fit the extension, or the reason is “Content does not
match extension”:

- `pdf`: `%PDF-` within the first 1,024 bytes
  ([ISO 32000-1 §7.5.2](https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/PDF32000_2008.pdf);
  Acrobat accepts the header anywhere there,
  [PDF Reference 1.7](https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/pdfreference1.7old.pdf),
  Appendix H, note 13);
- `png`, `jpg`/`jpeg`, `gif`: the start of the signatures of
  [PNG §5.2](https://www.w3.org/TR/png-3/#5PNG-file-signature) and
  [MIME Sniffing §6.1](https://mimesniff.spec.whatwg.org/#matching-an-image-type-pattern)
  (`\x89PNG`, `FF D8 FF`, `GIF8`; `sniffRaster` in `src/lib/safe-blob.ts`);
- `zip`, `docx`, `xlsx`, `pptx`: a local file header `PK\3\4` (APPNOTE 4.3.7); for the last three
  also the header of a compound file (MS-CFB §2.2), in which Office keeps them with a password
  (MS-OFFCRYPTO §2.3.4);
- extensions without a signature (`txt`, `csv`, `doc` …) pass.

The bytes come from the file in the cache (thumbnail, ZIP check); otherwise only they are fetched,
with `Range: bytes=0-1023`, which the server passes on to Stalwart
([request.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/http/src/request.rs#L207-L262)),
and the stream is dropped after them. If they cannot be read, the declared type decides. A
concrete type (`application/pdf` with a program inside) is not checked against the content.

### ZIP files

A ZIP file up to 25 MB is fetched and only its central directory and the local file headers it points to are
read (`src/lib/zip-listing.ts`, APPNOTE.TXT 4.3.12 and 4.3.16). Larger ZIP files and other archives are not
opened.

- **Directory:** every offset is checked against the file's length, the directory must end where the end record
  begins and its entries must fill it exactly, at most 10,000 entries, no ZIP64.
- **Names** are read up to a NUL byte and judged as they are saved (see above), and an Info-ZIP Unicode Path
  (APPNOTE 4.6.9) counts as a name of its own. A name with direction controls is shown with them spelled out
  (`⟨U+202E⟩`).
- **Local headers:** each entry's local file header (APPNOTE 4.3.7), found through its “relative offset of
  local header” (4.4.16), is read as well, because unpackers that read the archive as a stream from the front,
  such as libarchive's streaming reader
  ([libarchive-formats(5)](https://github.com/libarchive/libarchive/blob/v3.7.7/libarchive/libarchive-formats.5#L341-L351)),
  take the name from there.
- It must lie before the central directory, carry its signature and fit its name and extra field in, and all
  local headers together must fit before the directory, so entries that share one cannot have it read again
  and again; otherwise the archive is unreadable.
- Its name is read like the central one (up to a NUL byte, encoding by its own bit 11, a Unicode Path in its
  own extra field) and checked as well. If the local name differs from the central one, the archive is risky by
  itself (“Names in the archive contradict each other”); Python's `zipfile` refuses such an entry too
  ([zipfile/\_\_init\_\_.py](https://github.com/python/cpython/blob/v3.13.1/Lib/zipfile/__init__.py#L1676-L1679)).
- **Risky** is an archive when an entry is encrypted (general purpose bit 0), risky by its name or another
  archive (a `winmail.dat` counts as one), or when it cannot be read.

### winmail.dat

A `winmail.dat` that stays packed, because the mailbox takes no upload or the mail is encrypted, is checked
like a ZIP file: by the names of the files in it, and as an archive that cannot be read if Kontext cannot read
it. Once unpacked, each file carries its own warning instead.

- **Names:** every name it gives an attachment counts (`tnefNames` in `src/lib/tnef-names.ts`: short, long,
  display and transport name; one in a MAPI property also with the bytes that pad it to four, as tnefparse
  reads it), also of the attachments Kontext does not list and of those in a `winmail.dat` or an Outlook item
  inside, because programs that unpack it choose differently.
- Only the display name of an attachment that is nothing but an Outlook item does not, it is the item's
  subject; an attachment begins at each attAttachRendData ([MS-OXTNEF] 2.1.3). For an item that has no title
  or short name before its display name, or lies more than 16 items deep, that name counts too.
- **Read differently:** if an attachment has a MAPI property that these programs read differently, the file
  counts as one that cannot be read (`readAlike`): `PT_CURRENCY` and `PT_APPTIME`, any number of values other
  than one, a property with several names, text in the reverse byte order. The same goes for a code page
  (attOemCodepage) in which ASCII characters have other bytes, EBCDIC or UTF-7 (`NOT_ASCII`).
- **Many files:** a `winmail.dat` with more than 200 files (`MAX_TNEF_FILES` in `src/lib/tnef.ts`) counts as
  an archive that cannot be read (`tnefRisk`), whatever type the mail declares for it. Several in one mail
  count together (`winmailCountQuery` in `src/features/mail/winmail.ts`).

### Encrypted mails

The attachments of encrypted and S/MIME-wrapped mails are decrypted or unwrapped in the browser and listed by
`Files` (`src/features/pgp/pgp-mail.tsx`). `loadedFileRisk` checks them by the same rules, with
the first bytes of a document with a generic type and a ZIP file of any size, as their bytes are
already there. Whether such a mail is from outside is told by
the `Authentication-Results` of the outer mail.

Stalwart writes it on receipt
([data.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/smtp/src/inbound/data.rs#L580-L583))
and encrypts at rest only when it stores the mail
([ingest.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/email/src/message/ingest.rs#L683-L695)).
The header stays outside, as Stalwart counts it as unprotected
([entity.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/crypto/src/mime/entity.rs#L39-L66),
[#L170-L180](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/crypto/src/mime/entity.rs#L170-L180)).
Headers in the decrypted part are the sender's and do not count. The red line and the question
(`src/mail-core/risky-files.tsx`) are the same as on the cards.

In such a mail each `winmail.dat` counts by itself toward the 200 files.

### Virus scanning

Stalwart has no built-in virus scanner; one can be attached through a milter or an MTA hook
([data.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/smtp/src/inbound/data.rs#L665-L683)).
Its spam filter judges attachments by name, type and first bytes, without looking into archives
([mime.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/spam-filter/src/analysis/mime.rs#L366-L403)),
and a BAD extension adds 2 points (`MIME_BAD_EXTENSION`,
[scores.txt](https://github.com/stalwartlabs/spam-filter/blob/v3.0.5/lists/scores.txt#L195-L209)), far below
the usual spam threshold, so a mail with an `.exe` can still land in the inbox. Blocking
attachments or scanning them is set up on the server, not in Kontext.
