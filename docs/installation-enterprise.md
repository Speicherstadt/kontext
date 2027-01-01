---
title: "Stalwart Enterprise license (optional)"
description: >-
  Enter a Stalwart Enterprise license, see what Kontext then offers and turn on server health and
  the AI spam filter, with what goes to the provider.
---

# Stalwart Enterprise (optional) { #stalwart-enterprise }

Kontext runs fully with Stalwart's free Community edition; an Enterprise license is not needed. You may want one for Stalwart's Enterprise features, such as restoring deleted items on the server, AI spam filter or SCIM.

Jump to: [Enter the license](#license) · [What you get](#features) · [Server health](#serverzustand) · [AI spam filter](#ki-spamfilter) · [Company sign-in](installation-sso.md)

## Enter the license { #license }

Buy it from Stalwart Labs ([pricing](https://stalw.art/pricing/), 30 days to try) and enter it in Stalwart, not in Kontext: it is the same image, only the key unlocks it.

1. In Stalwart's web interface, under *Settings → Enterprise*, enter the key in `licenseKey`.
2. Reload the settings (action `ReloadSettings`). The log then says “Stalwart Enterprise Edition license key is valid”.

Kontext notices within ten minutes; Company admin shows “Enterprise (license active)” under *Employees* and below it how many mailboxes are in use.

- **Valid for** the domain of the server hostname and a number of mailboxes; Stalwart counts every account, including shared mailboxes and the Kontext server's account.
- **Above that,** Stalwart rejects new accounts, and Company admin shows Stalwart's message.
- **Expired:** Stalwart keeps working as Community, without data loss. With an `apiKey` under *Settings → Enterprise*, Stalwart renews it itself beforehand.

### License details in Kontext { #details }

Kontext reads the limit, term and domain from the key (“12 of 25 mailboxes in use”, “Valid until …”, with a warning from 90% or 30 days before the end).

!!! warning "`includeSecrets` shows other secrets too"

    Stalwart only hands the key out when `includeSecrets` is on in the system settings. That also shows everyone with read access in Stalwart's admin interface the other secrets (relay passwords, keys).

This is optional: without it, Company admin shows only the mailboxes in use. The setup command gives the role `Kontext-Server` the right `sysEnterpriseGet`.

## What Kontext offers with it { #features }

On an existing installation only after the [setup command](installation.md#einrichtungsbefehl) has run once more, which gives the role `Kontext-Server` the rights.

- **Restoring deleted items:** Stalwart keeps mails deleted for good as many days as Company admin sets under *Backup* (`archiveDeletedEmailsFor` in *DataRetention*; nothing at the start).
- **Who restores:** each person their own and their shared mailboxes' under *Settings → Deleted items*; Company admin those of [every employee](company-server.md#deleted).
- **Deleted accounts:** delete employees, who stay [restorable](company-employees.md#geloschte-konten) for a while.
- **Company logo:** the [logo](company-texts.md#firmenlogo) in Stalwart's calendar mails.
- **Company account:** [sign-in (SSO) and SCIM](company-sign-in.md#sso); setup for [Entra ID](installation-sso.md).
- **Server health** and **AI spam filter:** below.

Masked addresses ([Mail](mail-addresses.md#maskierte-adressen)) no longer need a license since Stalwart 1.1.1.

## Server health { #serverzustand }

Company admin gets [*Server health*](company-server.md#health): received, sent, spam and undeliverable mails, failed sign-ins, queue and storage, and why outgoing mails did not arrive. It reads what Stalwart records itself; Stalwart does that only once it is turned on.

1. In Stalwart, set the **metrics store** (`MetricsStore`) and the **tracing store** (`TracingStore`) to *Default*; at the start both are *Disabled*. Without the interface, it is one call ([VPS, step 10](vps-stalwart.md#10-stalwart-ohne-oberflache-einrichten)):

    ```bash
    /root/stalwart-api.sh '[["x:MetricsStore/set",{"update":{"singleton":{"@type":"Default"}}},"0"],
      ["x:TracingStore/set",{"update":{"singleton":{"@type":"Default"}}},"1"]]'
    ```

2. **Restart** Stalwart: it opens both stores only at startup.
3. Run the [setup command](installation.md#einrichtungsbefehl) once more: it gives `Kontext-Server` the read rights for metrics and traces if they are missing ([by hand](installation-company-admin.md#rights-enterprise)).

Stalwart writes the numbers hourly and keeps them for 90 days, the traces for 30 days (`metricsCollectionInterval`, `holdMetricsFor`, `holdTracesFor` under *Data retention*). Until the first hour is over, the page says so; if a right is missing, it says that too.

## AI spam filter { #ki-spamfilter }

For the mails its spam filter is unsure about, Stalwart additionally asks a language model what they are: personal or business mail, confirmation, newsletter, unwanted advertising, bulk spam, phishing or malware.

!!! warning "Mail content goes to the provider"

    For each of these mails, Stalwart sends the sender and reply-to address, subject, the recipients' domains, the results of SPF, DKIM and DMARC, the links with their targets, the names of the attachments and the beginning of the text (up to 6000 characters). For Anthropic, OpenAI and Google, to the USA.

This belongs in the privacy notice, along with the provider's data processing agreement (AVV). If you do not want to send any mails outside, use an Ollama server of your own.

Set it up in Company admin under *Email security → AI spam filter*:

1. **Provider:** Anthropic, OpenAI, Google Gemini or an Ollama server of your own.
2. **Model** (such as `claude-haiku-5-5`) and **API key**; with Ollama, the server's address instead of the key.
3. **Effect:** “Counts in the spam score” or “Only observe”.
4. Turn on “Switch on the AI spam filter” and choose “Save”.

With “Counts in the spam score”, the verdict raises or lowers Stalwart's spam score. With “Only observe” it is only written into the mail and the score stays as it was, good for trying it out.

- **Shared key:** if a Claude key is already entered for the [assistant in the chat](installation-modules.md#assistant), check “Use the assistant's key from the chat”; both costs run over it.
- **What Kontext writes** to Stalwart: `AiModel` “Kontext-Spamfilter” and `SpamAi`, then it reloads the settings.
- **Rejected** (wrong address, key): Stalwart's message is shown there.
- **The key** then lives in Stalwart's database (and in its backup), not in Kontext; Company admin only shows that one is stored.
- **“Remove”** turns the filter off and deletes model and key from Stalwart.
- **Verdict:** Stalwart writes it as the header `X-Spam-AI`; Kontext shows it when reading ([Mail → Security](mail-security.md#ai)).
- **Which mails:** Stalwart's default sends only those with a spam score in the borderline range, not the clearly good or clearly bad ones.
- **No license:** Stalwart would not use the filter, and setting it up gets “Needs Stalwart Enterprise”.
- **Server set up before this feature:** run the [setup command](installation.md#einrichtungsbefehl) once for the rights `sysAiModel…` and `sysSpamAi…`.
