# Company admin: implementation details

For developers. This file is read here in the repository; it is not part of the website. It keeps details that the
pages on [Company admin](https://kontext.email/company.html) leave out.

- **Rooms and equipment** are separate resource accounts in Stalwart: `x:Account` with `@type: "Resource"`.
- **Exchange and ActiveSync:** the switch sets `x:Exchange.enable` in Stalwart.
- **Calendar links for people outside:** the switch sets `x:Calendar.publishEnable` in Stalwart.
- **Deleted mails for others:** the Kontext server needs the rights `sysArchivedItem…` and `sysDataRetention…`, which the
  setup command grants.
