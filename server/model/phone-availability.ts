/**
 * In which order the people of a phone line ring, without those who take no calls right now
 * (model/presence.ts). Pure.
 */

/** The plan without who does not take calls: the others ring (in order, as before). */
export const withoutUnavailable = (plan: RingPlan, unavailable: string[]): RingPlan => ({
  ...plan,
  order: plan.order.filter((member) => !unavailable.includes(member)),
});

/** How the line's people hear a call: all at once, or one after another (then all). */
export type RingPlan = { mode: "all" | "order"; stepSeconds: number; order: string[] };

/** Who hears a ringing call `seconds` after it started. Pure. */
export const ringingFor = (plan: RingPlan, seconds: number): string[] => {
  if (plan.mode === "all") return plan.order;
  const step = Math.floor(seconds / plan.stepSeconds);
  return step >= plan.order.length ? plan.order : plan.order.slice(step, step + 1);
};
