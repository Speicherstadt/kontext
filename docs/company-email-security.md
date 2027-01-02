---
title: "Email security settings for the company"
description: >-
  Turn on the External hint, sender logos, phishing reports and the AI spam filter, check your
  domain, add encryption keys and enable Exchange.
---

# Email security { #e-mail-sicherheit }

Protect everyone's mail under *Administration → Email security*.

Jump to: [External hint](#external) · [Calendar links](#calendar-links) · [Phishing reports](#phishing) · [Domain check](#check) · [Encryption](#encryption) · [Exchange](#exchange-und-activesync-beta)

## External recipients and lookalikes { #external }

The “External” hint is off until you turn it on.

1. Turn on the “External” hint.
2. Enter **Partner domains**, one per line, for example the tax advisor's office. Your own domains count as internal already.
3. Choose “Save”.

- **Mails from outside** carry the “External” tag when reading and its globe in the list. Recipients outside are marked while writing, and Kontext asks once before sending or inviting outside ([Mail](mail-sending.md#external)).
- **Lookalikes:** mails from domains that only look like one of these warn even while the hint is off ([Lookalike domains](mail-security.md#lookalike)).

### Trusted domains { #trusted }

A real customer whose domain only resembles one of yours (`schmitt.de` beside `schmidt.de`) goes under **Trusted domains**, not under partners.

- **Still external,** but no longer a lookalike once its sender is verified.
- **Every other check stays:** unverified sender, different reply address, “Name mismatch”, links, attachments, spam filter and AI.

## Sender logos { #logos }

Off until you turn on “Show sender logos” on the same page. Kontext then shows the [logo of companies you know](mail-reading.md#pictures) next to their mail. The switch takes effect at once.

- **The server asks** the senders' websites for this.
- **Who sees which:** partner and trusted domains count for everyone, domains in a shared address book for those who can see it. A contact in an address book you share with nobody does not count.
- **Turned off,** the server asks no website and deletes the stored logos.

## Calendar links for people outside { #calendar-links }

People can give someone without an account a [link to a calendar](calendar-sharing.md#link). “Allow links for people outside” under *Administration → External recipients* turns this on or off for the whole company; it is on by default.

- **Turned off,** no link answers any more, also those of shared mailboxes, and nobody can create one.
- **Turned on again,** the existing links work as before.
- **On, but the entry is missing?** A server set up before Stalwart 1.4.0 also needs [new rights in the default roles](installation-updates.md#calendar-links).

## Report phishing { #phishing }

1. Enter the address for reports, for example your own IT or the IT service provider.
2. Choose “Save”.

Every mail then has **Report as phishing** under “More actions”: Kontext sends the mail as an attachment (.eml, with all headers) to this address, without a copy in “Sent”, and moves it to spam.

- **Empty (as at first):** the item does not exist.
- **False alarms:** the same address receives **Report false alarm** from the [lookalike warning](mail-security.md#lookalike).

## AI spam filter { #ai }

Only with Stalwart Enterprise; with Community there is only a notice.

!!! warning "Mail content goes to the provider"

    Sender, subject, links, attachment names and the beginning of the text of mails the filter is unsure about go to the chosen provider, with Anthropic, OpenAI and Google to the USA.

    This belongs in your privacy notice. With your own Ollama server everything stays in-house ([details](installation-enterprise.md#ki-spamfilter)).

1. Choose the provider (Anthropic, OpenAI, Google Gemini or your own Ollama server), model and API key, or use the key of the assistant in chat.
2. Choose whether the verdict counts in the spam score or is only observed.
3. Turn on “Switch on the AI spam filter” and choose “Save”.

Kontext shows the verdict when reading ([Mail](mail-security.md#ai)).

## Check your domain { #check }

**Check security** shows SPF, DMARC, MTA-STS, TLS-RPT, DANE and HTTPS of your own domain ([what they protect](encryption.md#baustein-1-grundschutz-unsichtbar-fur-alles)).

## Encryption { #encryption }

- **Encrypt when sending:** switch on “Automatically encrypt mail to recipients with a known key”. Stalwart then encrypts mails to recipients outside the company whose key it knows.
- **Their keys** are listed below: pasted, looked up by Stalwart (Web Key Directory, keys.openpgp.org) or learned from received mails. Each can be removed ([Encryption](encryption-send.md#verschlusseln-durch-stalwart)).
- **S/MIME authorities** (*Administration → S/MIME authorities*): add certificates your company trusts, in addition to Mozilla's list, for example the root of a state administration or a chamber. Each can be removed again ([details](encryption-send.md#authorities)).

## Outlook and phone apps (Exchange, Beta) { #exchange-und-activesync-beta }

Turn on “Enable Exchange and ActiveSync (Beta)” here. Stalwart then lets Outlook, iPhone and Android sync mail, calendar and contacts directly.

What people do then: [Account](app-account.md#exchange). Server: [Installation](installation-updates.md#stalwart-121).
