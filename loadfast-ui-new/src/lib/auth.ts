import { config } from "../config";
import { adapter } from "./adapter";
import { EntitlementRequiredError } from "./entitlement";

const ENTITLEMENT_CACHE_KEY = "loadfast_entitlement_state";

export interface AuthState {
  isAuthenticated: boolean;
  token: string | null;
  userEmail?: string;
  hasAccess: boolean;
  planType?: string | null;
  isSubscribed?: boolean;
  subscriptionStatus?: string | null;
  subscriptionPeriodEnd?: string | null;
  isTrialing?: boolean;
  trialEndsAt?: string | null;
  billingStartsAt?: string | null;
  entitlementReason?: string | null;
  lastEntitlementCheckAt?: number | null;
}

function readEntitlementCache(): Partial<AuthState> {
  try {
    const raw = localStorage.getItem(ENTITLEMENT_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeEntitlementCache(data: Partial<AuthState>) {
  localStorage.setItem(ENTITLEMENT_CACHE_KEY, JSON.stringify(data));
}

export async function verifyToken(token: string): Promise<boolean> {
  const MAX_RETRIES = 3;
  const RETRY_DELAY = 1000;
  let retries = 0;

  while (retries < MAX_RETRIES) {
    try {
      console.log(
        `[LoadFast] Verifying token with server... (attempt ${
          retries + 1
        }/${MAX_RETRIES})`
      );

      const data = await adapter.verifyToken(token);
      console.log("[LoadFast] Token verification response:", data);

      const isAuthenticated = !!data.userId;
      if (!isAuthenticated) {
        return false;
      }

      writeEntitlementCache({
        userEmail: data.email || "User",
        hasAccess: !!data.hasAccess,
        planType: data.planType ?? null,
        isSubscribed: !!data.isSubscribed,
        subscriptionStatus: data.subscriptionStatus ?? null,
        subscriptionPeriodEnd: data.subscriptionPeriodEnd ?? null,
        isTrialing: !!data.isTrialing,
        trialEndsAt: data.trialEndsAt ?? null,
        billingStartsAt: data.billingStartsAt ?? null,
        entitlementReason: data.entitlementReason ?? null,
        lastEntitlementCheckAt: Date.now(),
      });

      return true;
    } catch (error) {
      retries++;
      console.error(
        `[LoadFast] Token verification error (attempt ${retries}/${MAX_RETRIES}):`,
        error
      );

      if (retries >= MAX_RETRIES) {
        return false;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_DELAY * Math.pow(2, retries - 1))
      );
    }
  }

  return false;
}

export async function refreshEntitlementSnapshot(
  tokenOverride?: string
): Promise<AuthState | null> {
  const current = await getAuthState();
  const token = tokenOverride || current.token;
  if (!token) return null;

  const ok = await verifyToken(token);
  if (!ok) return null;
  return getAuthState();
}

export async function requireEntitledForWrite(): Promise<AuthState> {
  const state = await getAuthState();
  if (!state.token) {
    throw new Error("No auth token available");
  }

  if (!state.hasAccess) {
    throw new EntitlementRequiredError(
      state.entitlementReason || "NOT_ENTITLED"
    );
  }

  return state;
}

export async function checkAuthStatus(): Promise<boolean> {
  try {
    const state = await getAuthState();
    if (!state.token) return false;
    const isValid = await verifyToken(state.token);
    if (!isValid) {
      await clearAuthState();
    }
    return isValid;
  } catch {
    await clearAuthState();
    return false;
  }
}

export async function authenticateExtension(
  shouldOpenSettings: boolean = false
): Promise<boolean> {
  try {
    const state = await getAuthState();

    if (state.token) {
      const isValid = await verifyToken(state.token);
      if (isValid) return true;
    }

    if (shouldOpenSettings) {
      await adapter.openUrl(`${config.baseUrl}/settings`);
    }

    await clearAuthState();
    return false;
  } catch {
    return false;
  }
}

export async function getAuthState(): Promise<AuthState> {
  try {
    const token = await adapter.getAuthToken();
    const cached = readEntitlementCache();
    return {
      isAuthenticated: !!token,
      token: token || null,
      userEmail: cached.userEmail,
      hasAccess: cached.hasAccess === true,
      planType: cached.planType ?? null,
      isSubscribed: cached.isSubscribed === true,
      subscriptionStatus: cached.subscriptionStatus ?? null,
      subscriptionPeriodEnd: cached.subscriptionPeriodEnd ?? null,
      isTrialing: cached.isTrialing === true,
      trialEndsAt: cached.trialEndsAt ?? null,
      billingStartsAt: cached.billingStartsAt ?? null,
      entitlementReason: cached.entitlementReason ?? null,
      lastEntitlementCheckAt: cached.lastEntitlementCheckAt ?? null,
    };
  } catch (error) {
    console.error("[LoadFast] Error getting auth state:", error);
    return {
      isAuthenticated: false,
      token: null,
      hasAccess: false,
    };
  }
}

export async function clearAuthState(): Promise<void> {
  try {
    await adapter.setAuthToken("");
    localStorage.removeItem(ENTITLEMENT_CACHE_KEY);
  } catch (error) {
    console.error("[LoadFast] Error clearing auth state:", error);
  }
}

export async function setAuthToken(token: string): Promise<void> {
  await verifyToken(token);
}
