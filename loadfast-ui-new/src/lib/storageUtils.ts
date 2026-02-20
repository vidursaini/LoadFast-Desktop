/**
 * Utility functions for interacting with Chrome storage
 */

/**
 * Get snippets from Chrome storage
 * @returns Promise with snippets array or empty array if none found
 */
export async function getStoredSnippets() {
  try {
    const result = await chrome.storage.local.get(["snippets"]);
    return result.snippets || [];
  } catch (error) {
    console.error("[LoadFast] Error getting snippets from storage:", error);
    return [];
  }
}

/**
 * Store snippets in Chrome storage
 * @param snippets Array of snippets to store
 */
export async function storeSnippets(snippets: any[]) {
  try {
    await chrome.storage.local.set({ snippets });
    return true;
  } catch (error) {
    console.error("[LoadFast] Error storing snippets:", error);
    return false;
  }
}
