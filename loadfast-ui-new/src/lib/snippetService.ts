import { adapter, Snippet } from "./adapter";
import { refreshEntitlementSnapshot, requireEntitledForWrite } from "./auth";
import { EntitlementRequiredError } from "./entitlement";

// Cache key for localStorage
const SNIPPETS_CACHE_KEY = "loadfast_snippets_cache";

const normalizeWriteError = async (error: unknown): Promise<never> => {
  const message =
    error instanceof Error ? error.message : String(error ?? "Unknown error");
  if (message.includes("HTTP error 402") || message.includes("ENTITLEMENT_REQUIRED")) {
    const snapshot = await refreshEntitlementSnapshot();
    throw new EntitlementRequiredError(
      snapshot?.entitlementReason || "NOT_ENTITLED"
    );
  }
  throw (error instanceof Error ? error : new Error(message));
};

export const snippetService = {
  // Get cached snippets from localStorage
  getCachedSnippets(): Snippet[] {
    try {
      const cached = localStorage.getItem(SNIPPETS_CACHE_KEY);
      return cached ? JSON.parse(cached) : [];
    } catch (error) {
      console.error("[LoadFast] Error reading snippet cache:", error);
      return [];
    }
  },

  // Save snippets to localStorage cache
  cacheSnippets(snippets: Snippet[]): void {
    try {
      localStorage.setItem(SNIPPETS_CACHE_KEY, JSON.stringify(snippets));
      console.log("[LoadFast] Cached", snippets.length, "snippets to localStorage");
    } catch (error) {
      console.error("[LoadFast] Error caching snippets:", error);
    }
  },

  // Stale-while-revalidate: return cache instantly, always refresh in background
  async getSnippetsWithRefresh(
    onUpdate?: (snippets: Snippet[]) => void
  ): Promise<Snippet[]> {
    // 1. Return cached immediately
    const cached = this.getCachedSnippets();
    console.log("[LoadFast] Returning cached snippets:", cached.length);

    // 2. Fetch fresh in background (don't await)
    this.getSnippets().then((fresh) => {
      // Cache the fresh data
      this.cacheSnippets(fresh);
      // Update UI if different
      if (onUpdate && JSON.stringify(fresh) !== JSON.stringify(cached)) {
        console.log("[LoadFast] Snippets changed, updating UI");
        onUpdate(fresh);
      }
    }).catch((error) => {
      console.error("[LoadFast] Background snippet refresh failed:", error);
    });

    return cached;
  },
  // Fetch all snippets from local storage/YAML
  async fetchSnippets(): Promise<Snippet[]> {
    try {
      return await adapter.getSnippets();
    } catch (error) {
      console.error("[LoadFast] Error fetching snippets:", error);
      return [];
    }
  },

  // Fetch snippets from server and merge with local
  async fetchSnippetsFromServer(): Promise<Snippet[]> {
    try {
      const token = await adapter.getAuthToken();
      if (!token) {
        console.log("[LoadFast] No auth token, falling back to local snippets");
        return await adapter.getSnippets();
      }

      console.log("[LoadFast] Fetching snippets from server...");
      const serverSnippets = await adapter.fetchSnippetsFromServer(token);
      console.log(`[LoadFast] Fetched ${serverSnippets.length} snippets from server`);
      return serverSnippets;
    } catch (error) {
      console.error("[LoadFast] Error fetching from server, falling back to local:", error);
      return await adapter.getSnippets();
    }
  },

  // Create a new snippet (local + server sync)
  async createSnippet(snippetData: Omit<Snippet, "id">): Promise<Snippet> {
    try {
      const authState = await requireEntitledForWrite();
      const draftSnippet: Snippet = {
        id: "",
        ...snippetData,
      };
      let serverSnippet: Snippet;
      try {
        serverSnippet = await adapter.createSnippetOnServer(
          draftSnippet,
          authState.token!
        );
      } catch (error) {
        await normalizeWriteError(error);
      }
      const localSnippet = await adapter.createSnippet({
        ...snippetData,
        trigger: serverSnippet.trigger,
        label: serverSnippet.label,
        content: serverSnippet.content,
        category: serverSnippet.category,
        type: serverSnippet.type,
        isFavorite: serverSnippet.isFavorite,
        vars: serverSnippet.vars,
      });
      console.log("[LoadFast] Created snippet via server+local:", localSnippet.id);

      // Update localStorage cache with all snippets
      const allSnippets = await adapter.getSnippets();
      this.cacheSnippets(allSnippets);

      return localSnippet;
    } catch (error) {
      console.error("[LoadFast] Error creating snippet:", error);
      throw error;
    }
  },

  // Update an existing snippet (local + server sync)
  async updateSnippet(snippet: Snippet): Promise<Snippet> {
    try {
      const authState = await requireEntitledForWrite();
      try {
        await adapter.updateSnippetOnServer(snippet, authState.token!);
      } catch (error) {
        await normalizeWriteError(error);
      }
      const localSnippet = await adapter.updateSnippet(snippet);
      console.log("[LoadFast] Updated snippet via server+local:", localSnippet.id);

      // Update localStorage cache with all snippets
      const allSnippets = await adapter.getSnippets();
      this.cacheSnippets(allSnippets);

      return localSnippet;
    } catch (error) {
      console.error("[LoadFast] Error updating snippet:", error);
      throw error;
    }
  },

  // Delete a snippet (local + server sync)
  async deleteSnippet(id: string): Promise<void> {
    try {
      const authState = await requireEntitledForWrite();
      try {
        await adapter.deleteSnippetOnServer(id, authState.token!);
      } catch (error) {
        await normalizeWriteError(error);
      }
      await adapter.deleteSnippet(id);
      console.log("[LoadFast] Deleted snippet via server+local:", id);

      // Update localStorage cache with remaining snippets
      const allSnippets = await adapter.getSnippets();
      this.cacheSnippets(allSnippets);
    } catch (error) {
      console.error("[LoadFast] Error deleting snippet:", error);
      throw error;
    }
  },

  // Sync snippets - fetch from server and update local
  async syncSnippets(): Promise<Snippet[]> {
    try {
      const token = await adapter.getAuthToken();
      if (!token) {
        console.log("[LoadFast] No auth token, cannot sync");
        return await adapter.getSnippets();
      }

      console.log("[LoadFast] Syncing snippets from server...");
      const serverSnippets = await adapter.fetchSnippetsFromServer(token);
      console.log(`[LoadFast] Synced ${serverSnippets.length} snippets from server`);

      return serverSnippets;
    } catch (error) {
      console.error("[LoadFast] Error syncing snippets:", error);
      return await adapter.getSnippets();
    }
  },

  // Get snippets - prefer server, fallback to local
  async getSnippets(): Promise<Snippet[]> {
    try {
      const token = await adapter.getAuthToken();
      if (token) {
        // Try to get from server first
        try {
          const serverSnippets = await adapter.fetchSnippetsFromServer(token);
          console.log(`[LoadFast] Got ${serverSnippets.length} snippets from server`);
          // Cache the fresh server data
          this.cacheSnippets(serverSnippets);
          return serverSnippets;
        } catch (serverError) {
          console.warn("[LoadFast] Server fetch failed, using local:", serverError);
        }
      }
      // Fallback to local
      const localSnippets = await adapter.getSnippets();
      // Cache local snippets too
      this.cacheSnippets(localSnippets);
      return localSnippets;
    } catch (error) {
      console.error("[LoadFast] Error getting snippets:", error);
      return [];
    }
  },
};
