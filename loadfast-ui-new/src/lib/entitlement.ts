export const ENTITLEMENT_REQUIRED_CODE = "ENTITLEMENT_REQUIRED";

export class EntitlementRequiredError extends Error {
  code: string;
  reason: string | null;

  constructor(reason?: string | null, message = "Subscription required") {
    super(message);
    this.name = "EntitlementRequiredError";
    this.code = ENTITLEMENT_REQUIRED_CODE;
    this.reason = reason || null;
  }
}

export function isEntitlementRequiredError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; name?: string };
  return (
    err.code === ENTITLEMENT_REQUIRED_CODE ||
    err.name === "EntitlementRequiredError"
  );
}
