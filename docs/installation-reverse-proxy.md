---
title: "Run behind Traefik or Coolify"
description: >-
  Keep your existing reverse proxy on ports 80 and 443 and let it forward to Kontext, with the
  settings, a Traefik example and certificate pitfalls.
---

# Behind an existing reverse proxy { #hinter-einem-reverse-proxy }

If Traefik already holds ports 80 and 443 on the server, as with Coolify, Kontext's Caddy runs only as the distributor over HTTP: no ports 80 and 443 of its own, no certificates. It keeps every way of `deploy/Caddyfile` (`/dav`, autoconfig, calendar links, Exchange, `/rtc`, MTA-STS, WKD, Schreibzeug, the live streams).

So Traefik needs one route for all of Kontext's names and gets their certificates. This is described for Compose; the Quadlet files always bring Caddy with ports 80 and 443.

Jump to: [Settings](#settings) · [Connect](#connect) · [Example](#example) · [Mail certificate](#certificate)

## Settings in `deploy/.env` { #settings }

!!! warning "Set the trusted proxy"

    Without `KONTEXT_TRUSTED_PROXIES`, everyone shares Traefik's address: Kontext's limit for failed sign-ins hits all users at once, and Stalwart bans nobody, because that address is among the allowed IPs of [step 6](installation-stalwart.md#addresses).

```bash
COMPOSE_PROFILES=proxy,calls,documents   # "proxy" instead of "https"
KONTEXT_TRUSTED_PROXIES=10.89.250.0/24   # where Traefik comes from, as Caddy sees it
```

Only from there does Caddy take the client's address and scheme (`X-Forwarded-For`, `X-Forwarded-Proto`).

- **Which address:** Caddy takes the rightmost one that is not a trusted proxy, so an address a client sends along itself does not count.
- **Passed on:** exactly that one goes to Kontext, Stalwart and Schreibzeug; they need no setting of their own.
- **Several** addresses or networks go in quotes, separated by spaces (`backup.sh` reads `.env` as a shell script).

## Connect Traefik to Caddy { #connect }

- **Shared network** (Traefik in a container, as with Coolify): Traefik joins Kontext's network `kontext_default` (`10.89.250.0/24`, the value above) and sends to `http://kontext-caddy-http-1:80`.
- **Port on 127.0.0.1** (a proxy running directly on the server): Caddy listens on `127.0.0.1:8081` (`KONTEXT_HTTP_PORT`). With Docker, these connections reach Caddy from the network's gateway `10.89.250.1`, which `10.89.250.0/24` includes.

With Coolify, add the network to the proxy's configuration (the server's *Proxy* tab) in both places, in the service's `networks:` list and under the top-level `networks:` with `external: true`, so it survives a restart of the proxy. A shared network without Coolify: `docker network connect kontext_default <traefik-container>`.

!!! warning "Keep port 8080 free"

    Stalwart's admin keeps port 8080 on `127.0.0.1` (or `TAILSCALE_IP`); Kontext has no setting for the port. If Traefik publishes 8080 too, Stalwart does not start. Coolify's proxy does by default: remove the line `8080:8080` under `ports:` in the *Proxy* tab and restart the proxy.

The mail ports and the ports for calls stay published.

## Traefik example { #example }

For Traefik's file provider (with Coolify, a dynamic configuration in the *Proxy* tab; the names of the entry points and the certificate resolver as in your Traefik):

```yaml
http:
  routers:
    kontext:
      rule: Host(`kontext.firma.de`) || Host(`dokumente.firma.de`) || Host(`mta-sts.firma.de`) || Host(`openpgpkey.firma.de`)
      entryPoints: [https]
      service: kontext
      tls:
        certResolver: letsencrypt
    # Only for the mail server's certificate via HTTP-01 (step 3)
    mail-acme:
      rule: Host(`mail.firma.de`) && PathPrefix(`/.well-known/acme-challenge/`)
      entryPoints: [http]
      service: stalwart-acme
  services:
    kontext:
      loadBalancer:
        servers:
          - url: http://kontext-caddy-http-1:80   # port on 127.0.0.1: http://127.0.0.1:8081
    stalwart-acme:
      loadBalancer:
        servers:
          - url: http://kontext-stalwart-1:8080   # port on 127.0.0.1: http://127.0.0.1:8080
```

- **Every name Caddy serves** is in the route: `KONTEXT_DOMAIN`, `mta-sts.` and `openpgpkey.` of `MAIL_DOMAIN`, and the name of `SCHREIBZEUG_URL` (only with Documents).
- **No `compress` or `buffering`** middleware: `/api/live` and `/jmap/eventsource` must arrive unbuffered and uncompressed.
- **A sign-in in front** of Kontext (forward auth) must leave out `/calfeed/`: [calendar links](calendar-sharing.md#link) are for people without an account.
- **ActiveSync** keeps a request open for minutes, so leave the entry point's `writeTimeout` at 0 (Traefik's default).

[Backups](installation-backups.md) work as described there; the volumes keep their names.

## Certificate for the mail server { #certificate }

The route `mail-acme` only gets the request if Traefik lets it. A certificate resolver with `httpChallenge` (Coolify uses one on the entry point `http`) answers every `/.well-known/acme-challenge/` there itself, ahead of all other routes, and returns 404 for tokens it does not know, so Stalwart's challenge never arrives.

So allow other routes there in Traefik's static configuration (from Traefik 2.11.9 and 3.1.3).

!!! warning "Other certificates can stop renewing"

    With this, Traefik's own challenge route only has the normal priority, the length of its rule (42 characters). Every other route on that entry point with a longer rule now takes the challenges for its names too, and Traefik no longer renews their certificates over HTTP-01.

```yaml
entryPoints:
  http:
    allowACMEByPass: true   # CLI: --entrypoints.http.allowACMEByPass=true
```

`mail-acme` is longer and only takes `mail.firma.de`. Coolify writes such a longer route on `http` for each application (``Host(`…`) && PathPrefix(`/`)``, longer from 16 characters in the name).

Use DNS-01 for the mail server instead if:

- you run Coolify,
- you cannot change the static configuration, or
- Traefik redirects all of port 80 to HTTPS at the entry point (`http.redirections`; from Traefik 3.6.10 that redirect leaves the challenges out).

In Stalwart, give the ACME provider the challenge type *HTTP-01* for this route. For DNS-01, see [Certificate for the mail server](installation.md#certificate).
