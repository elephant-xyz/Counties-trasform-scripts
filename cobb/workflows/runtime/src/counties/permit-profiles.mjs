import { createPermitProfileRegistry } from "./permit-profile.mjs";
import { browardPermitProfile } from "./broward/permit-profile.mjs";
import { cobbPermitProfile } from "./cobb/permit-profile.mjs";
import { duvalPermitProfile } from "./duval/permit-profile.mjs";

export const permitProfileRegistry = createPermitProfileRegistry([
  browardPermitProfile,
  cobbPermitProfile,
  duvalPermitProfile,
]);

export function requirePermitProfile(countyKey) {
  return permitProfileRegistry.require(countyKey);
}
