---
title: "Set up a VPS: access and mail ports"
description: >-
  First steps on a fresh server: set the root password, sign in with an SSH key only and have the
  provider lift the mail block and set reverse DNS.
---

# Setting up a VPS – first steps

This guide takes a fresh server to a running Kontext with Podman and Quadlet. It is complete on its own and links to [Installation](installation.md) only for single steps. If you use Docker Compose instead, follow steps 1–5 here, then [Installation](installation.md).

The examples assume a fresh Debian/Ubuntu VPS (for example at netcup) with the IP `203.0.113.10`.

Jump to: [Root password](#1-root-passwort-setzen) · [SSH key](#2-schlussel-auf-den-server) · [Password login off](#4-passwort-login-abschalten) · [Mail block](#5-mail-sperre-aufheben)

## The steps { #overview }

| Step                            | Where                  |
| ------------------------------- | ---------------------- |
| 1. Set the root password        | Provider's customer area |
| 2. Key onto the server          | your own computer      |
| 3. Short name in `~/.ssh/config` | your own computer     |
| 4. Turn off password login      | Server                 |
| 5. Lift the mail block          | Provider's customer area |
| 6. Install Podman               | Server                 |
| 7. DNS at Cloudflare            | Cloudflare and server  |
| 8. Firewall                     | Server                 |
| 9. Start Kontext with Quadlet   | Server                 |
| 10. Set up Stalwart without the web interface | Server   |
| 11. Backup to Cloudflare R2     | Cloudflare and server  |
| 12. Switch over mail            | Cloudflare and server  |
| 13. Store the credentials       | Password manager       |
| 14. Automatic updates           | Server                 |
| 15. Logs and monitoring         | Server and elsewhere   |

Steps 1–5 are on this page, then: [steps 6–9](vps-kontext.md), [step 10](vps-stalwart.md) and [steps 11–15](vps-go-live.md).

## 1. Set the root password { #1-root-passwort-setzen }

You often can't sign in to a new VPS yet: `ssh root@…` ends with **Permission denied**. Then `root` has no password set yet (or one you don't know). At netcup, set a new root password in the Server Control Panel under *Server → Access*; after that it works:

```bash
ssh root@203.0.113.10
```

??? note "Still doesn't work"

    `ssh -v root@203.0.113.10` shows what the server allows in the line `Authentications that can continue:`. If it only says `publickey`, password login is already off. The provider's console remains as emergency access (at netcup *Screen*); it is a local login and doesn't need SSH.

## 2. Key onto the server { #2-schlussel-auf-den-server }

On **your own computer**. No key yet? Create one:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/privat_ed25519
```

If the file exists already, don't overwrite it: use the key you have.

Copy the public part to the server. `ssh-copy-id` asks for the root password one last time and appends the key to `~/.ssh/authorized_keys` on the server:

```bash
ssh-copy-id -i ~/.ssh/privat_ed25519.pub root@203.0.113.10
```

Without `ssh-copy-id` (Windows, PowerShell):

```powershell
type $env:USERPROFILE\.ssh\privat_ed25519.pub | ssh root@203.0.113.10 "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"
```

!!! tip "Keybund"

    With [Keybund](https://github.com/firsttris/keybund) you can do this without a terminal too: add the server, assign the key, **Add key**, then **Test**.

## 3. Short name in `~/.ssh/config` { #3-kurzname-in-sshconfig }

If you have several keys, specify the right one – otherwise `ssh` tries them all and the server aborts with *Too many authentication failures*. On **your own computer** in `~/.ssh/config`:

```
Host kunde-vps
    HostName 203.0.113.10
    User root
    IdentityFile ~/.ssh/privat_ed25519
    IdentitiesOnly yes
```

After that, `ssh kunde-vps` is enough. Check that it gets in **without a password prompt** before you continue.

## 4. Turn off password login { #4-passwort-login-abschalten }

On the **server**.

!!! danger "Keep the signed-in session open"

    After this, only the key gets you in. Keep the session open until a new sign-in with the key has worked.

Create a separate file under `sshd_config.d/` (one line, for copying):

```bash
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\nX11Forwarding no\n' > /etc/ssh/sshd_config.d/00-keyonly.conf
```

The `00-` in the name matters: for `sshd` the **first** value found wins, and many images ship a `50-cloud-init.conf` with `PasswordAuthentication yes` that would otherwise win.

Test, restart and check:

```bash
sshd -t && systemctl restart ssh && sshd -T | grep -Ei 'passwordauth|permitroot|x11forwarding'
```

Expected:

```
permitrootlogin without-password
passwordauthentication no
x11forwarding no
```

`X11Forwarding` is on in Debian's default but a server without a desktop doesn't need it. Leave `AllowTcpForwarding` on: the tunnel to Stalwart's admin interface ([step 9](vps-kontext.md#9-kontext-mit-quadlet-starten)) uses it.

Finally, from a **second terminal**, `ssh kunde-vps`: if the sign-in gets through, the server can only be reached with a key.

!!! note "Locked out?"

    Sign in through the provider's console with the root password, `rm /etc/ssh/sshd_config.d/00-keyonly.conf && systemctl restart ssh`, repeat step 2.

## 5. Lift the mail block { #5-mail-sperre-aufheben }

A new netcup VPS isn't allowed to send mail: the firewall in the Server Control Panel comes with the rule group **“netcup Mail block”**, which drops outgoing ports **25, 465 and 587**.

Kontext needs all three: Stalwart delivers to other mail servers over 25, and connected external mailboxes (Gmail, GMX …) send over 465 or 587.

1. In the Server Control Panel under *Server → Firewall*, **delete the group “netcup Mail block”** and save. Incoming, the firewall there lets everything through; the lockdown happens on the server itself.
2. Check on the **server** (it can take a few minutes to take effect):

    ```bash
    timeout 5 bash -c 'echo > /dev/tcp/gmail-smtp-in.l.google.com/25' && echo offen || echo gesperrt
    ```

3. Set the **reverse DNS** (PTR), at netcup not in the Server Control Panel but in the **Customer Control Panel** under *Products → (the server) → rDNS*.
4. For the IPv4 address, enter the mail server's name (`mail.firma.de`) as hostname, *Change hostname*. Check: `dig +short -x 203.0.113.10`.

Without a matching PTR, mail quickly ends up in spam. IPv6 doesn't need an entry: the containers only have IPv4, Stalwart sends over the IPv4 address.

Next: [Podman, DNS and firewall](vps-kontext.md). With Docker Compose, continue with [Installation](installation.md#1-server-und-dns) instead.
