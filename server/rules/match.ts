/**
 * The rules applied to a mail that is already there, the same way the Sieve script applies them on
 * arrival (script.ts): substring tests without regard to case, every matching rule in order, the
 * first folder wins, "stop" ends the list. Pure functions.
 */
import { isEffective, type Rule, type RuleCondition, ruleDomain } from "./script";

/** What a rule looks at; addresses without names, like Sieve's `address :all`. */
export type MailFacts = { from: string[]; to: string[]; subject: string; body: string };

export type Outcome = {
  moveTo: Rule["moveTo"];
  markRead: boolean;
  flag: boolean;
  categories: string[];
};

const fold = (text: string) => text.toLowerCase();

const valuesOf = (mail: MailFacts, field: RuleCondition["field"]): string[] =>
  ({ from: mail.from, to: mail.to, subject: [mail.subject], body: [mail.body] })[field];

/** The part after the first "@", as Sieve's `address :domain` takes it; empty without one. */
const domainPart = (address: string): string => {
  const at = address.indexOf("@");
  return at < 0 ? "" : address.slice(at + 1);
};

/** The domain itself or one below it, like the script's `domainTest`. */
const inDomain = (address: string, domain: string): boolean => {
  const own = domainPart(address);
  return domain !== "" && (own === domain || own.endsWith(`.${domain}`));
};

const holds = ({ field, operator, value }: RuleCondition, mail: MailFacts): boolean => {
  const values = valuesOf(mail, field).map(fold);
  if (operator === "domain") {
    return values.some((candidate) => inDomain(candidate, ruleDomain(value)));
  }
  const wanted = fold(value.trim());
  if (operator === "is") return values.some((candidate) => candidate === wanted);
  const contained = values.some((candidate) => candidate.includes(wanted));
  return operator === "contains" ? contained : !contained;
};

export const ruleMatches = (rule: Rule, mail: MailFacts): boolean => {
  const conditions = rule.conditions.filter((condition) => condition.value.trim());
  return rule.match === "all"
    ? conditions.every((condition) => holds(condition, mail))
    : conditions.some((condition) => holds(condition, mail));
};

export const outcome = (rules: Rule[], mail: MailFacts): Outcome => {
  const matching = rules.filter((rule) => isEffective(rule) && ruleMatches(rule, mail));
  const stop = matching.findIndex((rule) => rule.stop);
  const applied = stop < 0 ? matching : matching.slice(0, stop + 1);
  return {
    moveTo: applied.find((rule) => rule.moveTo)?.moveTo ?? null,
    markRead: applied.some((rule) => rule.markRead),
    flag: applied.some((rule) => rule.flag),
    categories: [...new Set(applied.flatMap((rule) => rule.categories))],
  };
};

/** Whether any rule reads the text, so the text is fetched only then. */
export const readsBody = (rules: Rule[]): boolean =>
  rules.some((rule) => rule.conditions.some((condition) => condition.field === "body"));
