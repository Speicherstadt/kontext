# Roadmap

The features coming next to Kontext, sorted by benefit: at the top, what helps most. The order is a
plan, not a promise; requests are welcome as an
[issue](https://github.com/Speicherstadt/kontext/issues). What is already done is in the
[changelog](CHANGELOG.md) and in the [documentation](https://kontext.email/).

## New in Stalwart

What Stalwart 1.0.2 to 1.2 bring and Kontext does not use yet.

| # | Feature | What it is about |
| --- | --- | --- |
| 1 | **Mail programs without an app password** | With two-factor sign-in, Apple Mail and Thunderbird no longer need an app password: Stalwart 1.0 implements the OAuth profile for mail programs. For this, OAuth discovery under `/.well-known` has to go to Stalwart instead of Kontext (Caddy), and Stalwart's sign-in page has to be publicly reachable. Then passkeys (Stalwart 1.1.0, already in Kontext) also work for mail programs. |

## More features

| # | Feature | What it is about |
| --- | --- | --- |
| 2 | **Phone box as your own phone system (SIP trunk)** | The phone box registers directly with the provider through a SIP trunk (such as Telekom, sipgate, easybell) instead of registering as an IP phone with the Fritzbox. That makes it the phone system itself, like 3CX or Placetel, but in Kontext and without a license per extension: numbers, extensions, forwarding and desk phones hang off Kontext, and the Fritzbox is only a router or goes away. Plus SIP over TLS, a queue with position announcements and more desk phones (Yealink, Grandstream). The Fritzbox stays as the simple way for businesses that want to keep it. |
| 3 | **More languages** | After German and English, more European languages. |

## More ideas

Not planned yet; what comes of them is decided later.

| Idea | What it is about |
| --- | --- |
| **Online appointment booking** | A booking page for customers with the free times from the calendar; the booked appointment lands directly in the calendar, with a confirmation by mail. For medical practices, law firms and the trades; “Who's free?” and the guest links for video meetings are already there. |
| **GoBD mail archive** | Keeping business mails unchangeable for years, as the German retention rules (GoBD) require; today this needs a separate archive. Big, more likely a module of its own like [Schreibzeug](https://github.com/Speicherstadt/schreibzeug). |
| **Mail merge to a contact group** | One mail to everyone in a group, each sent individually and personally with a salutation, for example for company holidays or new prices. |
