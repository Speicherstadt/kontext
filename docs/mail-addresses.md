---
title: "Aliases, Gmail and GMX, masked addresses"
description: >-
  Use extra addresses in Kontext, fetch Gmail, GMX and WEB.DE and send from them, and give shops
  a masked address you can switch off.
---

# Other addresses

Kontext handles the extra addresses of your company, your accounts elsewhere and throwaway addresses for shops.

Jump to: [Aliases](#aliases) · [Gmail, GMX, WEB.DE](#weitere-postfacher-gmail-gmx-webde-co) · [Masked addresses](#maskierte-adressen)

## Several addresses (aliases) { #aliases }

An alias is an extra address of your mailbox, set up in Stalwart, for example in a second company domain.
This also works for shared mailboxes ([how it works](architecture-mailboxes.md#eigene-adressen)).

- **Name:** your own mailbox is named after you instead of the main address; the sidebar tooltip shows all addresses.
- **Badge:** a mail to an extra address carries it in the list, also in “All inboxes” and search.
- **In the mail,** the view always shows next to the recipients which address it went to.
- **Plus addresses** (`jonas+shop@`) count toward the address before the plus.
- **Bcc and distribution lists** are recognised by `Delivered-To`.
- **Replies and forwards** go out from this address.
- **Fetched mail** from your other mailboxes carries the badge too, with that address, also while its sign-in fails.
  The name in the sidebar stays.

## Other mailboxes: Gmail, GMX, WEB.DE & co. { #weitere-postfacher-gmail-gmx-webde-co }

Connect your other addresses under *Settings → Other mailboxes*, each person for themselves.

- **Fetching:** new mail arrives every two minutes, from the inbox.
- **All folders:** choose “Also fetch the other folders” when connecting. That includes Sent, your folders and labels, not Drafts, Spam or Trash.
- **Sending** as that address goes through the provider's server, so that SPF and DMARC are right.
- **Replies** go out from the address the mail was sent to.

[How fetching works](architecture-other-mailboxes.md#weitere-postfacher)

### Fetch right away { #fetch-now }

Waiting for a confirmation code? The icon with the circling arrows at the top of the list fetches all accounts,
except one whose sign-in failed.

- **Where:** in your inbox, “All inboxes” and the folder an account fetches into.
- **Tooltip:** the last fetch and any problem with it.

### Limits { #limits }

- **No “Undo”,** no “Schedule send”, no encrypting or signing: the server sends at once.
- **Read receipts and unsubscribe mails** still go from your own address.
- **Sending** as this address only works in Kontext, not from Thunderbird or the phone's mail app.
- **Rules** do not apply to fetched mails.

## Masked addresses { #maskierte-adressen }

A masked address is a throwaway address for a website, shop or newsletter, for example `baumarkt.k3x9…@firma.de`.
Mail to it arrives in your inbox, and the shop never learns your real address.

1. Open *Settings → Masked addresses*.
2. Say what it is for (required), and optionally the website.
3. Optionally choose the start of the address (letters, digits and `_`) and how long it is valid.
4. Choose “Create address”.

The mail server makes the rest of the address; without a start, it chooses at random. Validity can be unlimited, 1 day, 1 week, 30 days or 1 year.

- **Spam?** Switch the address off, then mails to it are rejected, or delete it.
- **List:** address, what for, website, created, expires. A button copies the address, a toggle accepts or rejects mail.
- **Delete** removes an address for good.
- **Limit:** 5 addresses per person. Stalwart can allow more in the email settings (`maxMaskedAddresses`).

??? note "Which Stalwart is needed?"

    This works with every edition of Stalwart from 1.1.1. An older Stalwart without an Enterprise license rejects the addresses,
    and the page says so ([more](architecture-company.md#maskierte-adressen)).
