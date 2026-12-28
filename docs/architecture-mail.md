---
description: >-
  How Kontext checks senders, blocks remote images, builds conversations, sends later, snoozes and handles attachments.
---

# Reading and sending mail

## Conversations { #unterhaltungen }

By default the list shows single mails; the conversation is shown when reading
(`src/features/mail/conversation-view.tsx`, `src/lib/conversation-cards.ts`,
`src/lib/conversation.ts`). The basis is JMAP's threads (RFC 8621 §3): Stalwart keeps every mail in
a conversation, across all folders of an account – including the replies in the Sent folder.
Drafts, trash and spam do not count; the mail being read always does.

- **When reading, as cards (default):**
    - Reading in Trash or Spam, the mails there count too.
    - Every mail is a card (`mail-card.tsx`). From ten mails on, all but the first and the three
      newest fold into one row, never the mail chosen in the list.
    - Copies of one mail in several folders (the same Message-ID, for example oneself in Cc) are one
      card: the copy being read, else the one in the Sent folder, else the first. Marking read or
      unread and deleting from the card apply to all copies.
    - Open at first are the newest card, the one of the mail chosen in the list and every unread one,
      also when only a copy is unread (`opensAtFirst`); the others are closed. That is decided when a
      card first appears and kept, so an unread card stays open once it has been read; after that
      the hand decides. Choosing another mail of the conversation in the list decides it anew for
      every card not opened or closed by hand; the card of the chosen mail opens in any case.
    - An open card loads its mail like the reading pane does for one mail and marks it read; a closed
      one is a single line and loads nothing.
    - “Last sent” is the newest mail with a copy in the Sent folder, “Last received” the newest
      without one; a mail waiting in [Scheduled](#geplant) is neither. Both only from two mails on.
    - “In reply to …” appears when the first `In-Reply-To` (RFC 5322 §3.6.4) names a mail of the
      conversation other than the one right before it; for that the thread is fetched with
      `messageId` and `inReplyTo` (RFC 8621 §4.1.3).
    - The head with subject and participants stays at the top; on the phone it scrolls away with the mails, so
      the text gets the room.
        - Below the newest card, `reply-buttons.tsx` answers that mail (on the phone at the bottom of the
          screen), so where the answer goes follows `src/lib/reply-target.ts`; the keys `r`, `a` and `f` and
          the toolbar's “More” do the same.
        - An answer from a card or below it names its mail in the search parameter `source` (`composeSource`
          in `src/features/mail/search-params.ts`), so `email`, the mail chosen in the list, stays.
        - Archive, delete, move, spam, unread and snooze in the toolbar apply to the whole conversation in the
          folder, as when the list is grouped; the other actions (flag, assign, category, print and the rest
          of “More”) to the mail chosen in the list. The toolbar's own “Reply” is hidden.
- **As one mail:** “Single email” (Settings → Appearance, per device, like the order of the cards in
  `src/mail-core/conversation-settings.ts`) shows above the mail, collapsed, “3 earlier messages in
  this conversation”, below it the replies that came since. A row leads to that mail; replies from
  the mailbox itself carry “Sent”, in shared mailboxes with the colleague's name instead of
  “(Allgemeine Anfragen)”.
- **Quotes collapsed:** The quoted original under a reply is collapsed (“Show quoted text”) –
  recognized by Kontext's own quote (“On … wrote:” and `blockquote`), by Gmail's `.gmail_quote`,
  Outlook's `#divRplyFwdMsg`, Thunderbird's `.moz-cite-prefix`, and in plain-text mails by
  “> ” lines. If a mail consists only of the quote (a forward), it stays whole.
- **Who replied:** Mails with `$answered` show a small arrow in the list, in shared mailboxes with
  the name and time of the reply from the Sent folder (“Jonas · 14:02”) – so that two people do not
  reply to the same customer. The list fetches the threads for that in one request per mailbox.
- **Grouped, if wanted:** “Group emails into conversations” (Settings → Appearance, per device)
  shows one row per conversation (`collapseThreads`, RFC 8621 §4.4.3) with the participants and the
  number of mails; archive, delete, move and spam then apply to all mails of the conversation in the
  folder, flag to the one. Search still shows individual mails.
- **Sorting:** one choice per device for all lists (`src/features/mail/sort-setting.ts`, like the
  grouping in `localStorage`). `src/lib/mail-sort.ts` turns it into the `sort` of `Email/query`
  (RFC 8621 §4.4.2) with “newest first” as the second criterion; Stalwart (0.16.27 as well as
  1.0.1) supports `receivedAt`, `size`, `from`, `subject` and the keyword criteria
  (`crates/jmap/src/email/query.rs`).

  Unread is `hasKeyword $seen` ascending (without first), “with
  category” one criterion per category of the account in its order. When grouped,
  `someInThreadHaveKeyword` or `allInThreadHaveKeyword` apply, so that the whole conversation
  counts. The server sorts, so the order is also right when loading more; the query key contains
  the criteria.

## Reading view on wide screens { #leseansicht-auf-breiten-bildschirmen }

The text column stays at most 780 px wide (about 80 characters per line, easy to read) and sits in
the middle of the reading pane; left-aligned it left an empty half next to it on wide screens.

From
1536 px (`2xl`) a column on the right fills the space (`src/features/mail/sender-panel.tsx`): the
person the mail is with – the sender, or for your own mails (also from info@) the first other
recipient (`src/lib/correspondent.ts`) –, their contact card if there is one, otherwise “Save as
contact” to your own address book; plus mail, event and call, the next events (`useEventsWith`)
and the latest mails with them from the mailbox of the opened mail.

The content of the mail is shown in a frame with its own style (`mailDocument` in `src/lib/html.ts`).
It adjusts these things for other people's mails:

- **Wide mails:** Newsletters are usually built 600 px wide and bring rules for small screens in
  the `<head>` (`@media (max-width: 600px)`). `sanitizeMailHtml` keeps these stylesheets with
  `headStyles` (cleaned like those in the body); the quote in the compose window and the printout
  go without them, as their rules would apply to the whole page there (in the printout also to the
  subject and header above the mail).

  If the mail is still wider than the frame after that,
  `useFittedFrame` (`src/components/use-fitted-frame.ts`) scales it down to the frame's width with
  `zoom`, like Gmail and Apple Mail; otherwise it would be cut off on the right on a phone. The
  frame is as tall as the mail and adjusts when images load or it gets wider.

- **Outlook lines:** Outlook writes each line as a paragraph `MsoNormal` and removes its spacing in
  a `<style>` that gets lost on forwarding (Gmail). Kontext sets the spacing of these paragraphs to
  0 itself; otherwise each line would stand on its own.
- **Dark theme:** Fixed colors meant for white paper (Outlook: `color:black;background:white`, its
  dark blue `#1F497D`) would be unreadable on a dark background or appear as a white bar.
  `sanitizeMailHtml` inverts them with `dark` (`src/lib/mail-colors.ts`), like Gmail and Outlook on
  the web: the lightness is inverted, hue and saturation stay.

  A light background becomes as dark
  as the page – also saturated colors whose lightness is in the middle (Outlook's yellow
  highlight) –, dark text becomes light until it stands out on both at 4.5:1. Darker colors (a blue
  button) stay; black text, now white, is readable on them too. This applies to `style`,
  `<font color>`, `bgcolor` and the colors in the mail's `<style>`. Reply quote and printout keep
  the mail's colors.

## Selecting several mails { #mehrere-mails-auswahlen }

On desktop every row has a column of its own on the left with the sender's picture, which turns into a
checkbox when the mouse is over the column; a click anywhere in the column selects without opening the mail,
because the column sits next to the link, not on top of it.

- Ctrl/⌘-click on the row selects it, Shift-click adds the range from the mail clicked last, whether it was
  selected or opened (`rangeStart` in `src/lib/selection.ts`), `x` the open mail.
- A plain click still opens the mail, as in Gmail: list and reading pane are side by side, and the selection
  stays.
- On phones and tablets, which cannot hover, selecting starts with “Select” beside the title or a long press
  on a mail; while it is active, a tap on the row selects instead of opening the mail (`rowClick` in
  `src/lib/selection.ts`, `src/components/use-long-press.ts`).
- While something is selected, a bar lies over the list's title and search, so the rows do not move; it
  repeats the search term, and `/` clears the selection before it focuses the search. Its actions: archive,
  delete, snooze, spam, read/unread, flag, tasks, forward as attachment, category, move. They stay on one
  line: what has no room goes behind “More actions” (`src/lib/fitting.ts`), next to replying when one mail is
  selected.
- On the phone the list's header scrolls with the rows (`src/features/mail/list-scroll.ts`), and only this bar
  stays at the top; the same goes for the bar in Contacts.

From `md` on, the list's right edge can be dragged between 320 and 640 px, or moved with the arrow
keys; a double-click brings back the default (`src/components/shell/list-column.tsx`). The width is
kept per device, and the reading pane always keeps at least 360 px,
from `xl` on 608 px, because the footer of a new mail is wide.

Selection is by account and mail (`src/lib/selection.ts`), because “All inboxes” and search mix
mailboxes. Actions run per account and folder the mails come from; category, move and
forward as attachment are only offered when all selected mails are in one mailbox, because categories
and folders belong to the mailbox and the new mail is sent from it. Whatever is no longer in the list
drops out of the selection; another folder or a new search starts with no selection.

## Sender check { #prufung-des-absenders }

When a mail arrives from the internet (port 25), Stalwart checks the sender and writes the
result as `Authentication-Results` (RFC 8601) at the top of the mail, plus `X-Spam-Score`
(`crates/smtp/src/inbound/data.rs`, `crates/spam-filter/src/analysis/score.rs`).

The app fetches these
headers with `header:…:asText:all` and takes the **topmost** one each time: without `:all` JMAP would return the
bottommost (RFC 8621 §4.1.3), and everything below Stalwart's header came with the mail and can
be forged by the sender. Mails without this header did not come from outside (from colleagues via
your own server, or from a migration); they are not rated.

With Stalwart Enterprise and the [AI spam filter](installation-enterprise.md#ki-spamfilter) turned on, there
is also `X-Spam-AI` with the language model's verdict (`phishing; p=0.93; confidence=0.88; …`,
`crates/spam-filter/src/analysis/ai/verdict.rs`).

- Stalwart does not remove a header of the same name that the sender sends along, and only asks the model for
  borderline mails – so “the topmost” is not enough here.
- On delivery Stalwart puts a block above the mail (`crates/smtp/src/inbound/data.rs`,
  `crates/smtp/src/queue/spool.rs`): its `Received`, `Authentication-Results`, `Received-SPF`, then
  `X-Spam-Result`, `X-Spam-AI`, `X-Spam-Score` (`crates/spam-filter/src/analysis/score.rs`).
- So the app fetches all headers in their order (`headers`) and takes `X-Spam-AI` only if it sits between
  `X-Spam-Result` and the first `X-Spam-Score`, below a `Received` with only these headers in between
  (`src/lib/spam-ai.ts`); a copy from the sender always sits below Stalwart's `X-Spam-Score` and does not
  count, not even in the details.
- Next to the sender the app only shows phishing, malware, spam, advertising and “unsure”.

The rules are in `src/lib/sender-check.ts`:

| Warning                                           | When                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| “The domain … looks like …”                       | Sender or `Reply-To` under a domain that only looks like an own or partner domain (below); any mail   |
| “The name belongs to …”                           | The sender's name (or an address in it) is a colleague's, the address is not under an own domain; any mail |
| “claims to be from weber-haustechnik.de”          | Sender from your own company (domain of one of your own mailboxes), but from outside and not verified |
| “Sender not verified”                             | DMARC failed, or SPF hard-failed without a valid DKIM signature                                        |
| “Replies go to …”                                 | `Reply-To` is under a different registered domain than the sender – a pattern in invoice fraud         |

Lookalike domains (`src/lib/lookalike.ts`) are checked against the domains of the accounts in the JMAP session
and, from `/api/company/external-hint`, the company's own and partner domains, whether the hint “External” is on
or not.

**Never a lookalike:**

- A domain that is one of them, lies below one or has the same registered name with ending (`shop.firma.de` for
  `firma.de` or `mail.firma.de`; from the Public Suffix List as for links, see [Link check](#linkpruefung), so
  `evil.github.io` is not `firma.github.io`).
- A trusted domain or one below it, but only on a mail whose verified sender lies under it (`trustedFor` in
  `src/lib/sender-check.ts`), so that nobody else can use it: a `Reply-To` under a trusted domain still warns
  when the sender is under another.

Otherwise a domain is one when, compared as skeletons of UTS #39 §4 (characters that look alike count as the
same, IDN labels decoded first, RFC 3492; a domain with an invalid `xn--` label or longer than 253 characters is
compared both as it stands and as it reads):

- the registered name with its ending is the same as a protected one's, or the whole domain contains that as labels
  (`firma.de.example.com`);
- or, if the protected name has five characters or more, the name is at most one edit away (two from nine on,
  Damerau-Levenshtein), the same without hyphens, or the same with a word before or after it
  (`firma-rechnung.de`), under any ending.

The table of lookalike characters (`src/lib/confusables.ts`) is generated by `dev/confusables.ts` from Unicode's
`confusables.txt`, only characters that look like ASCII letters or digits. The Public Suffix List
(`src/lib/public-suffix.ts`, ICANN and private sections) comes from `public_suffix_list.dat` and is updated with
`bun dev/public-suffix.ts && bun run format`. For the sender alone, the list and the
mail's header show the same check as a red “Lookalike domain” instead of “External”
(`src/features/mail/external-mark.tsx`).

A colleague's name from a foreign address (`src/lib/colleague-name.ts`): the sender's display name
(RFC 5322 §3.4) is compared with the full names of the JMAP principals of type `individual` (Stalwart's
`description`).

- **Compared** as sorted words without case, accents and punctuation, with lookalike characters resolved (the
  skeleton above).
- **Read as drawn:** compatibility forms such as a fullwidth `＠` in their base form (NFKC; a symbol it would
  turn into letters, such as `™`, still separates words), invisible characters dropped and Hangul fillers as
  spaces.
- **Bidi controls** (LRE, RLE, PDF, LRO, RLO, LRI, RLI, FSI, PDI, LRM, RLM, ALM) are neither drawn nor
  compared: wherever the app shows the name of a sender or recipient (`displayName` and `fullAddress` in
  `src/lib/format.ts`, printing, push notifications), it leaves them out (`withoutBidiControls` in
  `src/lib/bidi.ts`), so `‹RLO›rebew sanoj` appears and is compared as `rebew sanoj` instead of being drawn as
  `jonas weber`.
- **Spelling:** umlauts count as both `ae`, `oe`, `ue` and `a`, `o`, `u`, `ß` as `ss`; additions in round or
  square brackets and common titles and salutations at the start (Dr., Prof., Dipl.-Ing., Herr, Frau, Mr.,
  Mrs., Ms.) don't count. Nothing beyond that: no typo distance, no `I` for `l`, no nicknames. Names of one
  word, or of more than six, don't count.
- **Own domains** (the session's accounts and `x:Domain`, without partners) never count as foreign: JMAP
  lists no aliases, and a forged own address from outside already gets the warning “claims to be from”.

The list and the mail's header show it as a red “Name mismatch” instead of “External”; “Lookalike domain”
comes first. A known limit: services that send in a colleague's name from their own address (GitHub's
`notifications@github.com` with “Jonas Weber”) match too, and nothing exempts them.

A sender is verified if DMARC did not fail and either DMARC passed or SPF or DKIM passed for a domain aligned
with its own: relaxed alignment (RFC 9989 §4.4, formerly RFC 7489 §3.1), the same organizational domain.

- Stalwart finds it for DMARC by the DNS tree walk; without DNS, Kontext determines it from the Public Suffix
  List (`src/lib/public-suffix.ts`, ICANN and private sections), as for lookalike domains above
  (`bounce.firma.de` verifies `news.firma.de`, `andere.co.uk` does not verify `firma.co.uk`, nor `evil.waw.pl`
  `firma.waw.pl`, nor `evil.duckdns.org` `bank.duckdns.org`).
- Text longer than 253 characters or an address literal is no domain and aligns with nothing.
- An SPF “softfail” alone does not warn, because forwarded mails often have it; “not set up” is common for
  small companies and only appears in the details.

As in DMARC (RFC 9989 §4.4.2), SPF counts only for the MAIL FROM identity (`smtp.mailfrom`); a result for the HELO
name alone (`smtp.helo`) is ignored. Stalwart checks both by default and then always writes `smtp.mailfrom` too, so a
HELO result alone only appears with the MAIL FROM check turned off. For an empty MAIL FROM (a bounce) Stalwart checks
`postmaster@<HELO>` but writes `smtp.mailfrom=<>` (mail-auth, `src/auth_results.rs`), which names no domain: such a
mail is verified only by DMARC or an aligned DKIM signature, not by SPF.

“First contact” (`src/lib/first-contact.ts`) uses the same header: only a mail with `Authentication-Results`
on top, from no colleague (principal), own address or contact, can be one.

- For each such sender among the loaded mails of the list the app asks once whether the account has an older
  mail from or to the address: an `Email/query` with `from`/`to`/`cc`/`bcc` and `before`, `limit: 1` (RFC 8621
  §4.4), about the sender's oldest loaded mail; with `inMailboxOtherThan` the spam folder, so a mail that lies
  only there is no contact (the trash still is one).
- The rows ask together (`src/lib/batched.ts`), so loading a page costs one request, one more for every
  further 16 senders (Stalwart's default `maxMethodCalls`), and the answers are cached per account, address
  and date; the reading pane reuses them.
- Stalwart answers these filters from its full-text index (`crates/email/src/message/query/filter.rs`), which
  it fills in the background: a reply sent seconds ago may not count yet.

“Show details” below the sender expands sender, recipients, reply-to, date, size,
attachments and message ID, alongside the individual checks (SPF, DKIM, DMARC, reverse DNS)
and the spam rating (`src/features/mail/message-details.tsx`).

## Moving, spam and undo { #verschieben-spam-ruckgangig }

“Mark as spam” (`!`) moves the mail to the spam folder and sets `$junk`, “Not spam”
brings it back to the inbox and sets `$notjunk` (IANA keywords, RFC 8621 §2). Stalwart learns
from both, from the move and from the keyword (`crates/jmap/src/email/set.rs`).

Archiving, moving to the trash, spam/not spam and moving within a mailbox
are an `Email/set` that takes one folder out of `mailboxIds` and adds one. “Undo” in
the notice afterwards does the same in reverse
(`reverseMove` in `src/lib/undo-move.ts`): the mails go back to their folder, keywords that were set
are removed and removed ones set – so after spam, `$notjunk` as with “Not spam”.

Other folders of a mail stay untouched, and a mail that has since been moved elsewhere
or permanently deleted stays where it is (`stillMoved`, after an `Email/get` of its
`mailboxIds` and its assignment, which “Undo” [opens again](architecture-mailboxes.md#mails-zuweisen)). Permanent deletion (in trash and spam) and moving to another
mailbox (a copy with new ids) cannot be undone.

“Report as phishing” creates a mail to the address from the company admin (`company_setting`
`phishingReport`, `GET /api/company/phishing-report`) in the drafts, with the reported mail
as a `message/rfc822` attachment via its blob, and sends it with `onSuccessDestroyEmail` (RFC 8621
§7.5): after sending it is deleted, nothing remains under “Sent”. Then the mail goes to spam as
with “Mark as spam” (`src/jmap/phishing-report.ts`).

## Images from the internet { #bilder-aus-dem-internet }

Images from the internet tell the sender that the mail was opened. The mail shows them
only on request (“Load”); “Always from …” remembers the sender on the Kontext server
(`image_senders`, `/api/image-senders`, per person on all devices). Allowed are addresses,
whole domains (`@firma.de`) and, on request, all senders from your own contacts
(`@contacts`), in the settings under “Password and security”.

Images load immediately only if
the mail really comes from the sender (`src/lib/remote-images.ts`): a mail from outside must be verified for
the sender's domain (DMARC, or matching SPF/DKIM); one without any check
(imported, from colleagues) counts, one that failed never does – a forged sender
does not unlock images.

Blocked means: `sanitizeMailHtml` (`src/lib/html.ts`, CSS in `src/lib/mail-css.ts`) removes every address the
browser would fetch – `src`, `background`, `poster`, `href` of SVG images, also `//host/…`, and in CSS
`url(…)` and addresses in `image-set(…)` or in custom properties (`--u: "…"`) in `style` attributes, in all
other attributes that can be CSS (SVG: `fill`, `mask` …), and in `<style>`; `@import` is dropped entirely –
and counts them for “Load”.

- For this the CSS is tokenized the way the browser reads it (CSS Syntax 3, `src/lib/css-tokens.ts`: comments,
  escapes, open `url(` at the end), the addresses the way the URL parser reads them (tabs and control
  characters are dropped).
- Whatever fetches nothing stays character for character as it was: embedded images and fonts (`cid:`,
  `data:`), text such as `content: "https://…"`; once the images are allowed, also all attributes except
  `style`.
- Behind that, a Content Security Policy in the frame's document (`mailDocument`) forbids loading from outside
  until the images are allowed; the print page (`src/lib/print.ts`) always forbids it.
- The one exception is your own draft opened again: addresses that are in one of your own signatures stay
  (`knownUrls`, `webAddressesIn` in `src/lib/signature-html.ts`), all others are blocked there too.

Every link of the mail – HTML's `<a>` and `<area>` and SVG's `<a>` alike – gets `target="_blank"` and
`rel="noopener noreferrer"`: SVG's `<a>` ignores the frame's `<base target="_blank">` and would
otherwise navigate the frame itself, or open a window that keeps `window.opener`.

## Link check { #linkpruefung }

What the user sees is described in [Mail → Security](mail-security.md). The mail itself, its source and a
forward stay unchanged. Every link is checked on its own; one Kontext could not check is marked and asks as well.

**Target line** at the bottom:

- Where it would cover the link, it moves to the mail's right edge or, if there is no room there, shortens to
  the space before the link, also while the mail scrolls.
- A link that wraps counts only with its parts at the line's height, so the line can also sit between them. If
  there is no room beside all of them, the line keeps clear of the line of link text under the pointer and may
  cover the others.
- With too little room even there, as beside a wide button, it sits right above the link and covers the text
  there instead, or, where the link wraps over many lines, above the one under the pointer. Only a tall part,
  such as a large picture, stays partly covered.
- Pictures, buttons and larger text in a link count at their full height, hidden content does not. A link
  reached with Tab scrolls so that it stays above the line.

**Another domain** than the one in the link text:

- `news.firma.de` and `shop.firma.de` count as one, as do `www.firma.co.uk` and `login.firma.co.uk`,
  determined from the Public Suffix List's ICANN and private sections plus `sharepoint.com`.
- So `bank.github.io` and `evil.github.io`, `firma.waw.pl` and `evil.waw.pl`, or `firma.de.com` and
  `evil.de.com` are two domains. A tenant's OneDrive `firma-my.sharepoint.com` counts as `firma.sharepoint.com`.
- A text that is only an open ending like `github.io` or `sch.uk` shows no owner and matches no site under it.
  Sites on one host like `sites.google.com` and `accounts.google.com` still count as one.

**A domain that could pass for another one:** mixed scripts, characters Unicode does not allow in identifiers,
or letters that all look Latin, after UTS #39 and Chromium; shown as `xn--…`.

- An `xn--` label is decoded only if it is a valid one: the result has characters outside ASCII and encodes to
  the same label again (RFC 5891, section 5.3), does not begin with a combining mark (section 4.2.3.2) and has
  the middle dot only between two l (RFC 5892, appendix A.3).
- Any other `xn--` label, one longer than the 63 characters a label may have and a domain longer than 253
  characters (RFC 1035) are not decoded and count as such a domain.
- The address of your own Kontext counts as neither an IP address nor a domain that could pass for another one.
- The allowed characters (`src/lib/identifier-status.ts`) are generated by `dev/identifier-status.ts` from
  Unicode's `IdentifierStatus.txt`.

**Text shown in another order** than it is checked in (UAX #9), so the link asks:

- Something reverses its letters: a character for that anywhere in the mail, also in its CSS, or `bdo` or
  `unicode-bidi` on the link, in it or around it.
- Or text can run from right to left there and the link's web address has inside it a character for the writing
  direction, a tab, a right-to-left sign that is no letter or an element set apart from the text (`bdi`, `dir`,
  `inline-block`). Such characters around a whole address, in a sentence, in the name of a file and around a
  phone number do not count.
- The mail is shown as it is; a click checks again, with the styles that hold then.

**Invisible text:** characters that show nothing (Unicode's `Default_Ignorable_Code_Point`, the blank braille
pattern) do not count. In a browser that cannot tell which text is visible (no `checkVisibility`, such as
Safari before 17.4), a link counts with all its text.

**Menu:** the same for every web link. Links without a web target (`mailto:` and the like) keep the browser's
menu: they are never suspicious.

## Attachments { #anhange }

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

### Risky attachments { #riskante-anhange }

In a mail from outside, recognized by Stalwart's `Authentication-Results` on top (mails from
colleagues have none, see [Sender check](#prufung-des-absenders)), the cards warn about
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

#### File name

A name counts as it is saved (`savedNames` in `src/lib/saved-name.ts`): without control characters and line separators,
without dots, white space and U+180E at the end, without white space in the extension (Firefox), without a version number
such as `;1` at the end (UnZip), whole and up to a NUL byte (in a ZIP file only up to it), and of a path the last part that remains.

This goes for attachments, for the
entries of a ZIP file and for the names in a `winmail.dat`; a `winmail.dat` itself is recognized the same way.

#### Content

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

#### ZIP files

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

#### winmail.dat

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

#### Encrypted mails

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

#### Virus scanning

Stalwart has no built-in virus scanner; one can be attached through a milter or an MTA hook
([data.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/smtp/src/inbound/data.rs#L665-L683)).
Its spam filter judges attachments by name, type and first bytes, without looking into archives
([mime.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/spam-filter/src/analysis/mime.rs#L366-L403)),
and a BAD extension adds 2 points (`MIME_BAD_EXTENSION`,
[scores.txt](https://github.com/stalwartlabs/spam-filter/blob/v3.0.5/lists/scores.txt#L195-L209)), far below
the usual spam threshold, so a mail with an `.exe` can still land in the inbox. Blocking
attachments or scanning them is set up on the server, not in Kontext.

## Undo send and send later { #senden-ruckgangig-und-spater-senden }

Stalwart does both itself: it holds a mail in its queue (FUTURERELEASE, RFC 4865 – `HOLDFOR` in
seconds, `HOLDUNTIL` with a point in time, up to 7 days ahead) and releases it as long as it is
there (`undoStatus: "canceled"`, RFC 8621 §7). It then takes the recipients from the headers
(`src/jmap/mail.ts` `sendEmail`, `src/jmap/submissions.ts`).

- **Undo:** Every mail waits a few seconds after “Send” (Settings → Appearance, per device: off, 5,
  10, 20 or 30 seconds; default 10). For that long the message shows “Undo”; after that it is on its
  way (“Too late – the email is already on its way”).
- **Send later:** the arrow next to “Send” – today at 1 pm or 5 pm (as long as that is still
  ahead), tomorrow at 8 am, Monday at 8 am (on Mondays before 8 am: today at 8 am, never more than
  the 7 days the server holds), or a time of your choice. Until then the mail sits in the
  folder [Scheduled](#geplant), with the time in the list and “Unsend” in the mail.
- **Taking it back:** one call stops the sending and, only if that worked, puts the mail back among the
  drafts (`onSuccessUpdateEmail`, RFC 8621 §7.5); then it opens for editing.
- **Refused:** If Stalwart refuses every recipient already at `RCPT TO` (an address in its own
  domain that does not exist, or its rate limit: by default 25 mails per hour from one sender
  domain to the same address), `EmailSubmission/set` still succeeds: Stalwart queues nothing and
  reports `undoStatus: "final"` right away. Kontext then reads the `deliveryStatus`.

  If no
  recipient answered with 2xx, the mail goes back to the drafts (if encrypted it is deleted and
  stays in the window), the window stays open, and the message gives Stalwart's answer per
  recipient (“Not sent – …”, `src/jmap/refused.ts`). Without this check the mail would sit under
  “Sent” or “Scheduled” and never go out.

### The Scheduled folder { #geplant }

A scheduled mail waits in a real folder with the JMAP role `scheduled` (IMAP `\Scheduled`,
[RFC 9979, 8.2](https://www.rfc-editor.org/rfc/rfc9979.html#section-8.2)), so it does not look sent in
Thunderbird or on the phone either. Kontext creates it the first time, with the shares of Sent.

- **Scheduling:** the mail is submitted right away and lands in Sent, because `onSuccessUpdateEmail`
  takes effect when the submission is created, not at the send time
  (`crates/jmap/src/submission/set.rs` in Stalwart 1.3.2). Then the app stores the send time in
  Kontext's SQLite (`scheduled_mails`, `PUT /api/scheduled`) and moves the mail
  (`fileScheduled` in `src/features/scheduled/queries.ts`). If a step fails, the mail stays in Sent
  with its “Scheduled · …” time and still goes out. Mails held for “Undo” stay in Sent.
- **After sending:** Stalwart does not move the mail. Every minute the server looks at what is past its
  time (`server/scheduled/mover.ts`): as long as `EmailSubmission/query` still reports it as `pending`
  (retried after a refusal), it waits; then the mail moves to Sent. It uses the session of whoever
  scheduled it, otherwise that of another member; only members get an answer about submissions.

  If nobody suitable is signed in, the mail goes out on time but stays in Scheduled until the next
  sign-in. A time without a mail in the folder expires five minutes after the send time (the app
  stores the time first and files the mail second, and the send time can pass in between).
- **Stopped but still there:** closing the tab right after “Unsend” or deleting does not leave the mail in
  Scheduled (`cancelSubmissions` in `src/jmap/submissions.ts`). It can stay if another program cancels the
  submission, or if the tab closes where a second call is needed: for your own copy and in a mailbox
  without Trash.

  At the send time the server puts the mail among the drafts and the copy into Trash, not
  into Sent: `release` in `server/scheduled/scheduled.ts` tells `final` from `canceled`. Stalwart forgets
  submissions three days after the send time (`expungeSubmissionsAfter`,
  `crates/email/src/message/delete.rs`); if no one is signed in until then, such a mail or copy counts
  as sent.
- **Merged conversation:** if Stalwart merges the conversation with another after scheduling, the mail gets a
  new id, while the submission and the stored time keep the old one.
    - In Stalwart an id is made of the conversation and the mail (`crates/types/src/id.rs` in 1.3.2), and only
      the mail's part lasts, so server and app compare that part, always within one account
      (`src/lib/mail-id.ts`); ids of any other form count only as a whole.
    - If the server does not find the mail under the stored id, it looks for it in Scheduled (`findMerged` in
      `server/merged-mail.ts`); if that fails, it keeps the time and tries again.
    - “Unsend” and deleting then need a second call to move the mail; if the tab closes before it, the server
      puts the mail among the drafts at the send time. After deleting, your own copy goes to Trash only then,
      too.
- **Time:** `GET /api/scheduled` gives it to everyone who can see the Scheduled folder, including deputies
  and read-only access. “Unsend” is only offered to members, as Stalwart shows only them the submission;
  the notice in the mail tells the others why. If Kontext does not deliver the times, members see
  those of the submissions.
- **Deleting** stops the sending and moves the mail to Trash in the same call (`stopSending` in
  `src/jmap/scheduled.ts`), and “Undo” then brings the mail back as a draft and says so. If the sending cannot be stopped, or the mail is
  already out, it stays.

  Archive, move, spam and snooze are not offered in Scheduled: the mail would go out
  from another folder without showing it. `src/mail-core/scheduled-mails.ts` asks the server where the
  mails lie before the app moves, snoozes or deletes them, as a scheduled reply can also be opened from the inbox's
  conversation.
- **One by one:** each mail is a row of its own and the toolbar applies to that mail only, also when
  the list is grouped into conversations, as two mails of one conversation go out at their own times.
- **Your own copy** (“Keep sent mails”: `both`) waits in your own Scheduled and cannot be deleted
  there, as that would not stop the mail. Whoever deletes the original or takes it back removes their
  own copy with it; a colleague's copy stays until the send time, when the server looks at the
  original's submission (`copyOrigin` in `src/lib/copy-mark.ts`) and moves the copy to Trash if it
  never went out. People with read-only access can set keywords, too, so the mark only counts for a mail
  without a submission of its own.
- **Folder name:** if there already is a folder called “Geplant”, Kontext names its own “Geplant
  (Kontext)”; the app shows it by its role either way.
- **Other programs** show the folder but not the time. Moving or deleting the mail there does not stop
  it: the submission is separate from the mail, so it still goes out (tested with Stalwart 1.3.2 over
  IMAP and JMAP).

## Snippets { #textbausteine }

Canned replies are stored in Kontext's SQLite (`snippets`, `server/snippets/`), per account: your own only for
yourself, those of a shared mailbox for everyone who works in it – anyone who may do more than read the
mailbox may create and edit them, and the others see it [without a
reload](architecture-chat.md#geteilte-daten).

- They are managed under Settings → Snippets; in the compose window, “Insert snippet” (at the end of the
  formatting bar) offers your own and those of the sending mailbox.
- The text goes in at the cursor. `src/lib/snippet-fill.ts` (pure, with tests) fills the placeholders:
  `{Vorname}` and `{Name}` from the first recipient, `{Datum}` (today, `dateStyle: "medium"` in `LOCALE`) and
  `{Absender}` (your own name as it appears in From) – for these four the case does not matter.
- Every other `{Wort}` (a letter first, up to 40 characters, spaces allowed) is a field of its own:
  `snippetFields` lists them, and “Fill in the snippet” asks for all of them at once.
- The snippet's HTML is filled first (`textToHtml`), and the values are escaped in the process – so paragraphs
  and links stay, and a `<` in an answer is text. Unanswered fields stay as they are.
- The dialog only opens once the menu is closed: otherwise the menu's focus trap would pull focus back out of
  the first field.

## Snooze { #wiedervorlage }

A mail “out of the way until …”: the button with the alarm clock above the mail or `w` – today at
1 pm or 5 pm, tomorrow or Monday at 8 am, in a week, or a time of your choice (up to a year).

- **Folder:** the mail moves to the folder with the JMAP role `snoozed` (“Snoozed”, in IMAP
  `\Snoozed`, so also visible in Thunderbird); Kontext creates it the first time, with the shares of the
  inbox (`src/jmap/role-folder.ts`): the mail comes back there, so whoever sees it here would see it anyway.
  A folder that already exists keeps its shares. There every mail
  shows “Back …”, the next one first, and inside the mail “Bring back now”.
- **Time:** JMAP has no snooze; the times are stored in Kontext's SQLite (`snoozes`,
  `server/snooze/`), per account – in info@ the team sees when a mail comes back, also when
  only the time changes ([shared data](architecture-chat.md#geteilte-daten)). The time is saved
  first, then the mail is moved; a time without a mail in the folder expires.
- **Back:** every minute the server brings back what is due (`waker.ts`), with the token of the newest session
  of whoever snoozed the mail – if they are signed out, with that of a colleague who may write to the mailbox.
    - The mail comes back unread to the inbox, with the keyword `kontext.resurfaced`, and the person who
      snoozed it gets a notification – if it came back via a colleague's session, without sender and subject
      (they might have lost access to the mailbox in the meantime). No background job uses expired sessions.
    - If someone has moved the mail elsewhere in the meantime, it stays where it is, and its time is
      forgotten.
    - An error or a missing answer from Stalwart is not taken for that: the time stays, and the server tries
      again a minute later.
- **Who can tell:** Stalwart shows a [deputy](architecture-calendar.md#vertretung) only the folders shared
  with them and answers for a mail in any other as if it did not exist.
    - Snoozed may be one of these: earlier versions created it without shares, and shares can be taken back
      per folder.
    - So a mail that is not found is forgotten only with a session that is sure of it (`Sees` in
      `server/snooze/snooze.ts`): that of the owner or a member of the shared mailbox, who see everything,
      even if Snoozed no longer exists, or one that may read Snoozed.
    - Any other, and one that fails (a deputy who may only read), leaves the mail to the next session; if none
      is left, the time stays and the server tries again a minute later.
    - As such mails can wait for weeks and are always first in line, a run asks each session only once which
      accounts it sees, and does not log that the right session is missing.
- **Merged conversation:** if Stalwart merges the conversation with another, the mail gets a new id, as
  [described for scheduled mails](#geplant), while the time is stored under the old one. The server then looks
  for the mail in Snoozed by the part of the id that lasts and brings it back under the new id, which the
  notification links to as well. The list and the open mail find the time the same way; a new time and
  “Bring back now” replace or remove the old entry (`server/snooze/store.ts`).
- **Several at once:** the bar above selected mails offers the alarm clock if every mail is in a
  folder it may leave (not drafts, Scheduled, Sent or a read-only folder; `snoozeTargets` in
  `src/lib/selection.ts`) – otherwise not at all, rather than snoozing only some.

  One call per
  account and folder, each mail into the snooze folder of its account; one “Undo” brings all of
  them back. If one account fails, the other accounts' mails come back right away (all or nothing),
  and the message names the error. In “All inboxes”, mails are distinguished by account and ID:
  Stalwart counts IDs per account.
- **Resurfaced:** the inbox shows such mails at the top in a group of their own as long as they
  are unread – by date they would be far down. Once read, Kontext removes the keyword again, and the
  mail sits in its place. For this, “All inboxes” queries each inbox separately (`resurfacedFilter`,
  `pinResurfaced` in `src/lib/inboxes.ts`) and shows the mails of all accounts together at the top.
### No reply { #erinnern-ohne-antwort }

“Remind me if there’s no reply” in the compose window is a snooze for a sent mail (`no_reply` in `snoozes`,
`server/snooze/follow-up.ts`). After sending, Kontext stores the time for the mail in Sent; the mail itself
stays there. When it is due, the server looks at the mail's conversation (`Thread/get`, RFC 8621 §3).

- **The answer** is a mail that names the sent one's Message-ID in `In-Reply-To` or `References`, does not come
  from the sender's address, is no draft and has no `Auto-Submitted` other than `no` (RFC 3834 §5: an
  out-of-office reply names the Message-ID too). Then the reminder expires.
- **Why the conversation:** Stalwart only puts mails with a shared Message-ID and the same subject into one
  (`find_thread_id` in `crates/email/src/message/ingest.rs`), so an answer that keeps the subject is in it; an
  `Email/query` with a `header` filter would leave the matching to the server.
- **Without an answer** the mail gets the inbox as a second folder, unread and with `kontext.resurfaced`, and a
  notification as above.
- **Taken back** or moved out of Sent: nothing happens. While it still waits in Scheduled, the server tries
  again. A deputy's session has to see both Sent and Scheduled before a mail it does not find counts as gone.
- **Merged conversation:** the server looks for the mail only among those that arrived within an hour of
  storing the reminder, as Sent can be very large: the app stores the reminder right after creating the mail,
  also for a scheduled one, and neither filing nor merging changes `receivedAt`.
- **Not offered:** a reminder before a scheduled send time is refused; through another mailbox (Gmail, GMX, …)
  there is none, as Kontext does not learn which mail in Sent it became; nor with a shared mailbox's address
  that goes out through the own account (`groupViaOwn`), as the answer lands in the shared mailbox
  (`followUpRefused` in `composer-send.ts`).

## Delivery receipt { #zustellbestatigung }

A delivery status notification (DSN) comes from the mail server, not from the recipient (`src/lib/envelope.ts`,
`src/lib/dsn.ts`, `src/jmap/delivery-reports.ts`, `src/features/mail/delivery-reports.tsx`):

- **Requesting:** With the toggle in “New mail”, the `EmailSubmission` gets its own
  `envelope` (RFC 8621 §7): every recipient from To, Cc and Bcc with `NOTIFY=SUCCESS,FAILURE`,
  `mailFrom` with `RET=HDRS` (the report returns only the headers) and `ENVID` (RFC 3461).
  The mail gets its `Message-ID` from Kontext; its local part is the `ENVID`. Combined with
  “Undo” or “Schedule send”, `HOLDFOR`/`HOLDUNTIL` sits alongside.
- **Stalwart 0.16:** accepts the parameters and passes them to its SMTP session
  (`crates/jmap/src/submission/set.rs`); the queue writes the report
  (`crates/smtp/src/queue/dsn.rs`) – also for delivery within its own server, with
  `Original-Envelope-Id` and the mail's headers as `message/rfc822`. `dsnBlobIds` of the
  `EmailSubmission` stays empty; Kontext therefore looks for the reports among the mails.
- **Seeing:** Whether a sent mail requested a report is in its `EmailSubmission` (`EmailSubmission/query` with
  `emailIds`).
    - The search looks for mails from the time of sending with its subject (Stalwart indexes the returned
      headers, not the status part), in pages of 50 up to 1000 mails – a failure report can come days later,
      after many mails with the same words; what is kept is whatever is a `multipart/report;
      report-type=delivery-status` and whose `Original-Envelope-Id` matches.
    - A report itself shows its `message/delivery-status` part (RFC 3464) in readable form at the top: per
      recipient delivered, not delivered, delayed or relayed without confirmation, the time and the
      `Diagnostic-Code`; the part no longer appears among the attachments.
- **Limits:** Whether a foreign server sends a report is up to it; if it cannot do DSN,
  the last server that can reports “relayed without confirmation” (`relayed`).
  Encrypted and signed mails (which Kontext builds itself and sends via `Email/import`)
  do not request a report. A mail without a subject looks for its report among the first 50 mails
  after sending.

## Read receipt { #lesebestatigung }

Kontext uses JMAP MDN per RFC 9007 (Stalwart 1.2: `MDN/send` and `MDN/parse`, capability
`urn:ietf:params:jmap:mdn`; `src/lib/mdn.ts`, `src/jmap/receipts.ts`,
`src/features/mail/receipts.tsx`):

- **Requesting:** “Request read receipt” under “More actions” in the “New mail” window sets
  `Disposition-Notification-To` to your own address.
- **Answering:** A mail with the request shows “… is asking for a read receipt” with
  “Send” and “Don’t send” – never automatically. On sending, Kontext calls `MDN/send` with the
  matching sender identity (`identityId`) and `onSuccessUpdateEmail` for `$mdnsent`;
  Stalwart builds the `multipart/report` format and sends the receipt without a copy in
  “Sent” (`crates/jmap/src/mdn/send.rs`). On declining, Kontext sets `$MDNSent` directly.
  Stalwart returns keywords in lowercase; comparison is case-insensitive.
- **Seeing:** A sent mail with the request shows “Read by … · time”.
    - A receipt names the mail in `In-Reply-To`/`References` – or, with some programs, only in the
      `Original-Message-ID` field of its report part (RFC 8098 §3.2.5), often under a different subject
      (“Read: …”, “Gelesen: …”, “Zur Kenntnis genommen”).
    - Stalwart indexes neither these headers nor the report part (`crates/email/src/message/index/search.rs`:
      `Headers` only when specifically turned on).
    - So the search looks, from the time of sending, for mails **from one of the recipients or with the
      subject** (up to 20 recipients, in pages up to 500 hits, like the delivery reports via
      `src/jmap/search-pages.ts`); what is kept is whatever is a receipt (`Content-Type`) and names this mail.
    - If the headers do not name it, Kontext reads the reports in a batch via `MDN/parse`.
- **Filing quietly:** Incoming receipts for your own sent mails belong with the sent mail, not in the inbox.
    - For every mailbox you may remove mails from (your own and shared ones), the app checks on every change
      for unread receipts from the last 14 days in the inbox (`QuietReceipts`, `receiptsToFile`; the newest
      100 first, so that other unread mails do not hide new receipts), reads their report part and compares
      with the newest 200 sent mails to their senders.
    - Only a receipt that names a mail in “Sent” that itself asked for a receipt moves, marked read, to the
      archive (created as when archiving, if there is none yet).
    - Everything else – a mail that merely looks like a receipt, one for an unknown mail – stays where it is.
    - This happens in the open app, not on the server: Sieve could only go by appearance and could not check a
      sent mail.

## Unsubscribing from newsletters { #newsletter-abbestellen }

If a mail has `List-Unsubscribe` (RFC 2369), “Unsubscribe” appears next to “Show details”
(`src/features/mail/unsubscribe.tsx`, path: `server/unsubscribe/unsubscribe.ts`).
An entry that cannot be read, or a `mailto:` that does not name exactly one address, does not count; the
next usable one applies. The ways, best first:

- **With one click** (RFC 8058: an https address and `List-Unsubscribe-Post:
  List-Unsubscribe=One-Click`): The Kontext server sends the POST, because the browser may not post to
  foreign sites (`/api/unsubscribe`). It reads the address from the mail itself, with
  the signed-in person's access – so nobody can point it at other addresses. Only
  https, only addresses on the internet (none from internal networks, `private-address.ts`), one attempt,
  no redirects, ten seconds.
- **By mail** (`mailto:`): The app sends the unsubscribe mail from the address the
  newsletter went to (info@ for the newsletter to info@), with subject and body from the link.
- **On the website:** It opens in a new tab. The dialog names its host first, in red if the check
  for links (`checkLink`) finds it suspicious.

Afterwards the mail carries the keyword `kontext.unsubscribed` (“Unsubscribed”) and can, if you want,
go straight to the trash.

## Printing { #drucken }

“Print” in the mail's “…” menu, `p` or Ctrl+P (Cmd+P) prints the open mail, not the app around it:
`src/lib/print.ts` builds a page of its own (subject, from, to, cc, date, the mailbox for shared mailboxes,
the text, the names of the attachments; light, A4), `print-mail.ts` loads it into an invisible frame without
scripts and opens the browser's print dialog.

- The text is the same cleaned text as in the reading pane, and embedded images come along.
- Images from the internet come along exactly when the reading pane shows them: the sender is trusted and
  verified, or you clicked “Load” on this mail. `src/features/mail/remote-images.ts` remembers that choice per
  mail for the session, and the reading pane and printing both read it from there.
- Even then the frame stays without scripts, and the page has its own Content Security Policy (`printPolicy`
  in `print.ts`): only images may come from outside, no stylesheets, fonts or media. A slow image holds up the
  print dialog for at most eight seconds (`print-frame.ts`).
