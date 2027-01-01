---
title: "Hardening and spam blocklists"
description: >-
  How the containers are locked down, why Kontext runs its own DNS resolver for Spamhaus, how to
  check it and what the free queries allow.
---

# Hardening and blocklists

What is already locked down, and how spam blocklists work. The files in `deploy/` lock down the containers; for the blocklists, the server's reverse DNS must point to your mail server ([details](#sperrlisten)).

Jump to: [Hardening](#hartung) · [Blocklists](#sperrlisten) · [Check](#check) · [Terms of use](#terms)

## Hardening { #hartung }

Kontext, Schreibzeug and Stalwart run hardened (`deploy/compose.yaml`, in the Quadlets `ReadOnly`, `DropCapability`, `NoNewPrivileges`):

- **Read-only:** the container's file system, except the volume `/data` and `/tmp` (in memory); the process has no capabilities and cannot gain new privileges.
- **`/data`** holds everything the servers write (database, chat files, photos, the migration from Outlook including `readpst`).
- **Helpers** are hardened the same way: LiveKit and LiveKit SIP (open to the internet for calls and telephony) run as an unprivileged user, Redis as `redis`.
- **Caddy** keeps only the right to bind ports 80 and 443. Each helper also has a memory limit.
- **Image:** Kontext's contains only the packages the server loads at runtime, no build tools; CI starts it hardened like this and checks that every import resolves.

If you need to change something in the container as root, allow the required capability for that one call ([example](installation-updates.md#versionen)).

??? note "Stalwart's exception, and the base image"

    Stalwart runs as uid 2000 and opens the mail ports 25, 465, 587 and 993 through a capability on its binary (`NET_BIND_SERVICE`). This one stays allowed (`cap_add`, in the Quadlet `AddCapability`); without it, Stalwart does not start at all.

    Stalwart writes only to its volumes and to `/tmp`. CI starts its image hardened like this and checks that the mail ports are open and SMTP answers.

    Kontext's image runs on [Wolfi](https://github.com/wolfi-dev/os) instead of Debian: current system packages and few known vulnerabilities.

    Wolfi has no package for `readpst`; so the image builds it from the libpst sources ([pst-format/libpst](https://github.com/pst-format/libpst), pinned to a commit), and CI compares its output with that of Debian's `pst-utils`.

    The user `bun` has UID 1000 as before, so existing volumes stay readable.

## Blocklists { #sperrlisten }

Stalwart's spam filter queries blocklists via DNS for every mail, above all Spamhaus: whether the sender's IP (ZEN) or its domain and the links in the mail (DBL) are known as spam.

Spamhaus does not accept queries through public resolvers (Google, Cloudflare, Quad9 …) or from large shared hosting environments. Through a public resolver it answers `127.255.255.254` (“blocked”), and the same through netcup's (checked in November 2026). Stalwart scores that with 0 points (`RBL_SPAMHAUS_BLOCKED_OPENRESOLVER`) and silently keeps filtering without Spamhaus.

That is why **Unbound** runs next to Stalwart (`unbound` in `deploy/compose.yaml`, `deploy/quadlet/unbound.container`). It resolves by itself, without the hosting provider's resolver, and queries Spamhaus from the server's own IP.

- **Stalwart** gets it as its DNS (`dns:` or `DNS=10.89.250.53`); the address is fixed in Kontext's network and cannot be reached from outside.
- **Hardened** like Stalwart; it needs `NET_BIND_SERVICE` for port 53, and `SETUID` and `SETGID` to then run as its own user.
- **Volume** `unbound-data` holds only the DNSSEC key of the root zone.

### Check the answers { #check }

```bash
podman exec stalwart getent ahostsv4 2.0.0.127.zen.spamhaus.org   # Compose: docker compose -f deploy/compose.yaml exec stalwart getent …
```

| Answer | Meaning |
| --- | --- |
| `127.0.0.2`, `127.0.0.4`, `127.0.0.10` | correct (Spamhaus's test entries) |
| `127.255.255.254` | the query still goes through a blocked resolver |
| `127.255.255.255` | too many queries |
| `127.255.255.252` | a typo in the name of the list |

The resolver is not enough on its own: Spamhaus requires that the querying IP can be attributed. So the server's reverse DNS must point to your mail server (`mail.firma.de`), not to a generic name of the hosting provider. You need that for sending mail anyway ([VPS, step 5](vps.md#5-mail-sperre-aufheben)).

### Terms of use { #terms }

The free queries are meant for non-commercial use by small and medium organizations with a correspondingly small volume; Spamhaus gives no number, and there is no entitlement. Internet providers, commercial spam filter services and networks with a lot of mail need a subscription ([Fair Use Policy](https://www.spamhaus.org/blocklists/dnsbl-fair-use-policy/), [FAQ](https://www.spamhaus.org/faqs/dnsbl-usage/)).

A company's own mail server and running Kontext for customers are not explicitly mentioned in the terms; if in doubt, ask Spamhaus. The free access with your own key (*Blocklists via DNS Query*, formerly Data Query Service) is no solution for commercial use: it is only for small non-commercial organizations and private individuals, up to 100,000 queries a day ([terms](https://www.spamhaus.com/terms-of-use-fair-use-policy-for-free-data-query-service/)).
