---
title: "How Kontext shows mail"
description: >-
  How Kontext lists and shows mail: conversations, the reading view, selecting and moving, images from
  the internet and printing.
---

# Reading mail

How the mail list and the open mail work: conversations, wide screens, selecting, moving, images and printing.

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
    - Open at first are the newest card, the card of the mail chosen in the list and every unread one, also when
      only a copy is unread (`opensAtFirst`); the others are closed.
        - That is decided when a card first appears and kept, so an unread card stays open once it has been read.
          After that the hand decides.
        - Choosing another mail of the conversation in the list decides it anew for every card not opened or closed
          by hand; the card of the chosen mail opens in any case.
    - An open card loads its mail like the reading pane does for one mail and marks it read; a closed
      one is a single line and loads nothing.
    - “Last sent” is the newest mail with a copy in the Sent folder, “Last received” the newest
      without one; a mail waiting in [Scheduled](architecture-mail-send.md#geplant) is neither. Both only from two mails on.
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

### Grouping and sorting { #gruppieren-sortieren }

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

From 1536 px (`2xl`) a column on the right fills the free space beside the text
(`src/features/mail/sender-panel.tsx`): the person the mail is with – the sender, or for your own mails (also from
info@) the first other recipient (`src/lib/correspondent.ts`) –, their contact card if there is one, otherwise
“Save as contact” to your own address book; plus mail, event and call, the next events (`useEventsWith`) and the
latest mails with them from the mailbox of the opened mail.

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

  Until the mail's document is in the frame, `useFittedFrame` keeps the frame invisible: the empty
  document before it is light, and Safari paints it opaque white on a dark page. The frame is measured
  as soon as the mail is parsed, without waiting for its images.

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
`mailboxIds` and its assignment, which “Undo” [opens again](architecture-team-mail.md#mails-zuweisen)). Permanent deletion (in trash and spam) and moving to another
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
