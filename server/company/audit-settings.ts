/** Was das Protokoll zu Sicherheit, Einstellungen, Aufbewahrung und Telefonie sagt, je Route. */
import type { AuditAction } from "./audit-actions";
import {
  type Describe,
  days,
  detail,
  enabled,
  type Facts,
  namesOf,
  partiesOf,
  removal,
  renewed,
  setting,
  sizeOf,
} from "./audit-facts";

/** Der Anbieter ohne den Rest der Adresse, in der Zugangsdaten stehen könnten. */
const hostOf = (url: unknown): string =>
  typeof url === "string" && URL.canParse(url.trim()) ? new URL(url.trim()).hostname : "";

const stored = (value: unknown) =>
  detail("stored", typeof value === "string" && value.trim() !== "");

const domainsWith = (key: "sso" | "scim", { body, about }: Facts): string[] =>
  Array.isArray(body.domains)
    ? body.domains.flatMap((domain: Record<string, unknown>) =>
        domain[key] === true ? (about.domains?.[String(domain.id)] ?? []) : [],
      )
    : [];

const ssoDomains: Describe = (facts) => {
  const [sso, scim] = [domainsWith("sso", facts), domainsWith("scim", facts)];
  return {
    action: "security.ssoDomains",
    details:
      sso.length || scim.length
        ? [detail("ssoDomains", sso), detail("scimDomains", scim)]
        : [detail("enabled", false)],
  };
};

/** Eine Einstellung mit Konten, denen sie gilt: Sie zählen als Betroffene. */
const forAccounts =
  (action: AuditAction, idsOf: (body: Facts["body"]) => unknown): Describe =>
  (facts) => {
    const people = partiesOf(facts.loaded, idsOf(facts.body));
    return {
      action,
      targets: people,
      details: [enabled(facts), detail("people", namesOf(people))],
    };
  };

/** Wie viele Einträge eine kürzere Aufbewahrung gleich gelöscht hat, wenn es welche waren. */
const removed = ({ answer }: Facts) => detail("removed", answer.removed || null);

const SECURITY: Record<string, Describe> = {
  "PUT /encryption-gateway": setting("security.gateway", (facts) => [enabled(facts)]),
  "POST /encryption-gateway/keys": setting("security.gatewayKeyAdd", ({ body }) => [
    detail("address", body.email),
  ]),
  "DELETE /encryption-gateway/keys/:id": removal("security.gatewayKeyRemove"),
  "PUT /exchange": setting("security.exchange", (facts) => [enabled(facts)]),
  "PUT /calendar-links": setting("security.calendarLinks", (facts) => [enabled(facts)]),
  "PUT /phishing-report": setting("security.phishing", ({ body }) => [
    stored(body.address),
    detail("address", body.address),
  ]),
  "PUT /spam-ai": setting("security.spamAi", (facts) => [
    enabled(facts),
    detail("provider", facts.body.provider),
    detail("model", facts.body.model),
    renewed(facts.body.apiKey),
  ]),
  "DELETE /spam-ai": setting("security.spamAiRemove"),
  "PUT /external-hint": setting("security.externalHint", (facts) => [
    enabled(facts),
    detail("domains", facts.answer.partners),
  ]),
  "PUT /external-hint/trusted": setting("security.trustedDomains", ({ answer }) => [
    detail("domains", answer.trusted),
  ]),
  "POST /external-hint/trusted": setting("security.trustedDomainAdd", ({ body }) => [
    detail("domains", [body.domain]),
  ]),
  "PUT /sender-logos": setting("security.senderLogos", (facts) => [enabled(facts)]),
  "POST /smime-authorities": setting("security.smimeAdd", ({ about }) => [
    detail("name", about.name),
  ]),
  "DELETE /smime-authorities/:fingerprint": removal("security.smimeRemove"),
  "PUT /idle-logout": setting("security.idleLogout", ({ body }) => [
    body.minutes ? detail("minutes", body.minutes) : detail("enabled", false),
  ]),
  "PUT /second-step": setting("security.secondStep", ({ body }) => [
    detail("enabled", Boolean(body.from)),
    detail("date", body.from),
  ]),
  "PUT /sso": setting("security.sso", ({ body }) => [
    detail("provider", hostOf(body.issuerUrl)),
    renewed(body.clientSecret),
  ]),
  "DELETE /sso": setting("security.ssoRemove"),
  "PUT /sso/domains": ssoDomains,
  // Das neue Token ist da, das alte gilt womöglich weiter: nur zum Teil gelungen, trotz der Antwort 200.
  "POST /sso/scim-token": setting("security.scimToken", ({ answer }) => [
    answer.oldKept ? detail("partly", true) : null,
  ]),
  "DELETE /sso/scim-token": setting("security.scimTokenRemove"),
};

const COMPANY_SETTINGS: Record<string, Describe> = {
  "PUT /signature": setting("settings.signature", ({ body }) => [
    detail("stored", Boolean(body.html || body.text)),
    Array.isArray(body.more) && body.more.length ? detail("count", sizeOf(body.more) + 1) : null,
    body.apply ? detail("applied", true) : null,
  ]),
  "PUT /legal-footer": setting("settings.legalFooter", ({ body }) => [stored(body.text)]),
  "PUT /vacation-templates": setting("settings.vacationTemplates", ({ body }) => [
    detail("count", sizeOf(body.templates)),
  ]),
  "PUT /assistant": setting("settings.assistant", ({ body }) => [
    detail("model", body.model),
    renewed(body.apiKey),
  ]),
  "DELETE /assistant": setting("settings.assistantRemove"),
  "PUT /app": setting("settings.app", ({ body }) => [
    detail("name", body.name),
    detail("color", body.color),
  ]),
  "PUT /branding/logo": setting("settings.logo", ({ body }) => [stored(body.logo)]),
  "PUT /backup/settings": setting("data.backupSettings", (facts) => [
    enabled(facts),
    detail("time", facts.body.time),
  ]),
  "POST /backup/run": setting("data.backupRun"),
  "PUT /archive/retention": setting("data.itemsRetention", (facts) => [days(facts)]),
  "PUT /deleted-accounts/retention": setting("data.accountsRetention", (facts) => [days(facts)]),
  "PUT /chat-retention": setting("data.chatRetention", (facts) => [
    facts.body.days ? days(facts) : detail("unlimited", true),
    removed(facts),
  ]),
  "PUT /audit/retention": setting("data.auditRetention", (facts) => [days(facts), removed(facts)]),
};

const PHONE: Record<string, Describe> = {
  "PUT /phone/line": setting("phone.line", ({ body }) => [renewed(body.password)]),
  "PUT /phone/lines": setting("phone.lines", ({ body }) => [detail("count", sizeOf(body.lines))]),
  "PUT /phone/ring": forAccounts("phone.ring", ({ members }) => members),
  "PUT /phone/callbacks": forAccounts("phone.callbacks", ({ board }) => [board]),
  "PUT /phone/desks": setting("phone.desks", ({ body }) => [detail("count", sizeOf(body.desks))]),
  "PUT /phone/menu": setting("phone.menu", (facts) => [enabled(facts)]),
  "PUT /phone/recording": setting("phone.recording", (facts) => [enabled(facts)]),
  "PUT /phone/fax": forAccounts("phone.fax", ({ deliverTo }) => [deliverTo]),
  "PUT /phone/door": forAccounts("phone.door", ({ members }) => members),
  "PUT /phone/blocked": setting("phone.blocked", ({ body }) => [
    detail("count", sizeOf(body.numbers)),
  ]),
  "PUT /phone/mailbox": forAccounts("phone.mailbox", ({ deliverTo }) => [deliverTo]),
  "PUT /phone/hours": setting("phone.hours", (facts) => [enabled(facts)]),
  "POST /phone/boxes": setting("phone.boxAdd", ({ body }) => [detail("name", body.name)]),
  "DELETE /phone/boxes/:id": removal("phone.boxRemove"),
  "PUT /phone/sounds": setting("phone.soundAdd", ({ about }) => [detail("name", about.name)]),
  "DELETE /phone/sounds/:id": removal("phone.soundRemove"),
};

export const SETTINGS: Record<string, Describe> = { ...SECURITY, ...COMPANY_SETTINGS, ...PHONE };
