import { config } from "../config";
import { getAuthState, refreshEntitlementSnapshot } from "./auth";
import { adapter } from "./adapter";
import type { Category } from "../types.d";
import { requireEntitledForWrite } from "./auth";
import { EntitlementRequiredError } from "./entitlement";

// Available icons for categories (Lucide icon names)
export const AVAILABLE_ICONS = [
  "Bot", "FileText", "MessageSquare", "Code", "Folder",
  "Star", "Heart", "Bookmark", "Tag", "Hash",
  "Mail", "Calendar", "Clock", "Link", "Globe",
  "User", "Users", "Building", "Briefcase", "GraduationCap",
  "Lightbulb", "Zap", "Flame", "Rocket", "Target",
];

// Available colors for categories
export const AVAILABLE_COLORS = [
  { name: "Blue", value: "#3B82F6" },
  { name: "Green", value: "#10B981" },
  { name: "Amber", value: "#F59E0B" },
  { name: "Red", value: "#EF4444" },
  { name: "Purple", value: "#8B5CF6" },
  { name: "Pink", value: "#EC4899" },
  { name: "Cyan", value: "#06B6D4" },
  { name: "Orange", value: "#F97316" },
  { name: "Indigo", value: "#6366F1" },
  { name: "Lime", value: "#84CC16" },
];

// Convert MongoDB category to extension format
const convertToExtensionFormat = (category: any): Category => {
  return {
    id: category._id,
    _id: category._id,
    name: category.name,
    icon: category.icon || "Folder",
    color: category.color || "#6B7280",
    order: category.order || 0,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
};

export const categoryService = {
  async throwIfEntitlementError(error: unknown): Promise<never> {
    const message =
      error instanceof Error ? error.message : String(error ?? "Unknown error");
    if (message.includes("HTTP error 402") || message.includes("ENTITLEMENT_REQUIRED")) {
      const snapshot = await refreshEntitlementSnapshot();
      throw new EntitlementRequiredError(
        snapshot?.entitlementReason || "NOT_ENTITLED"
      );
    }
    throw (error instanceof Error ? error : new Error(message));
  },

  // Fetch all categories from the backend using Tauri adapter (bypasses CORS)
  async fetchCategories(): Promise<Category[]> {
    try {
      const authState = await getAuthState();
      if (!authState.token) {
        console.log("[LoadFast] No auth token for fetching categories");
        return this.getLocalCategories();
      }

      console.log("[LoadFast] Fetching categories from server via adapter...");

      // Use adapter.fetchCategoriesFromServer which calls Rust backend
      // This bypasses CORS restrictions in Tauri WebView
      const serverCategories = await adapter.fetchCategoriesFromServer(authState.token);

      // Convert from adapter format to extension format
      const categories = serverCategories.map((cat: any) => convertToExtensionFormat({
        _id: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        order: cat.order,
      }));

      // Update localStorage with the latest categories
      localStorage.setItem("categories", JSON.stringify(categories));
      console.log("[LoadFast] Categories fetched and stored:", categories.length);

      return categories;
    } catch (error) {
      console.error("[LoadFast] Error fetching categories:", error);
      return this.getLocalCategories();
    }
  },

  // Get categories from local storage
  async getLocalCategories(): Promise<Category[]> {
    try {
      const stored = localStorage.getItem("categories");
      return stored ? JSON.parse(stored) : [];
    } catch (error) {
      console.error("[LoadFast] Error getting local categories:", error);
      return [];
    }
  },

  // Create a new category using Tauri adapter (bypasses CORS)
  async createCategory(categoryData: {
    name: string;
    icon?: string;
    color?: string;
  }): Promise<Category> {
    const authState = await requireEntitledForWrite();
    console.log("[LoadFast] Creating category via adapter...");
    let serverCategory: Category;
    try {
      serverCategory = await adapter.createCategoryOnServer(
        categoryData,
        authState.token!
      );
    } catch (error) {
      await this.throwIfEntitlementError(error);
    }

    // Convert from adapter format to extension format
    const newCategory = convertToExtensionFormat({
      _id: serverCategory.id,
      name: serverCategory.name,
      icon: serverCategory.icon,
      color: serverCategory.color,
      order: serverCategory.order,
    });

    // Update local storage
    const categories = await this.getLocalCategories();
    localStorage.setItem("categories", JSON.stringify([...categories, newCategory]));

    return newCategory;
  },

  // Update an existing category using Tauri adapter (bypasses CORS)
  async updateCategory(
    id: string,
    categoryData: { name?: string; icon?: string; color?: string; order?: number }
  ): Promise<Category> {
    const authState = await requireEntitledForWrite();
    console.log("[LoadFast] Updating category via adapter:", id);
    let serverCategory: Category;
    try {
      serverCategory = await adapter.updateCategoryOnServer(
        id,
        {
          name: categoryData.name || "",
          icon: categoryData.icon,
          color: categoryData.color,
        },
        authState.token!
      );
    } catch (error) {
      await this.throwIfEntitlementError(error);
    }

    // Convert from adapter format to extension format
    const updatedCategory = convertToExtensionFormat({
      _id: serverCategory.id,
      name: serverCategory.name,
      icon: serverCategory.icon,
      color: serverCategory.color,
      order: serverCategory.order,
    });

    // Update local storage
    const categories = await this.getLocalCategories();
    const updatedCategories = categories.map((cat: Category) =>
      cat.id === id ? updatedCategory : cat
    );
    localStorage.setItem("categories", JSON.stringify(updatedCategories));

    return updatedCategory;
  },

  // Delete a category using Tauri adapter (bypasses CORS)
  async deleteCategory(id: string): Promise<{ movedSnippets: number; message: string }> {
    const authState = await requireEntitledForWrite();
    console.log("[LoadFast] Deleting category via adapter:", id);
    let result: { movedSnippets: number; message: string };
    try {
      result = await adapter.deleteCategoryOnServer(id, authState.token!);
    } catch (error) {
      await this.throwIfEntitlementError(error);
    }

    // Update local storage
    const categories = await this.getLocalCategories();
    const updatedCategories = categories.filter((cat: Category) => cat.id !== id);
    localStorage.setItem("categories", JSON.stringify(updatedCategories));

    // If snippets were moved, refresh categories to get "Uncategorized"
    if (result.movedSnippets > 0) {
      await this.fetchCategories();
    }

    return {
      movedSnippets: result.movedSnippets || 0,
      message: result.message || "Category deleted",
    };
  },

  // Reorder categories using Tauri adapter (bypasses CORS)
  async reorderCategories(
    categoryOrders: { id: string; order: number }[]
  ): Promise<Category[]> {
    const authState = await requireEntitledForWrite();
    console.log("[LoadFast] Reordering categories via adapter...");
    let serverCategories: Category[];
    try {
      serverCategories = await adapter.reorderCategoriesOnServer(
        categoryOrders,
        authState.token!
      );
    } catch (error) {
      await this.throwIfEntitlementError(error);
    }

    // Convert from adapter format to extension format
    const categories = serverCategories.map((cat: any) => convertToExtensionFormat({
      _id: cat.id,
      name: cat.name,
      icon: cat.icon,
      color: cat.color,
      order: cat.order,
    }));

    // Update local storage
    localStorage.setItem("categories", JSON.stringify(categories));

    return categories;
  },

  // Stale-while-revalidate: return cache instantly, always refresh in background
  async fetchCategoriesWithRefresh(
    onUpdate?: (categories: Category[]) => void
  ): Promise<Category[]> {
    // 1. Get cached categories immediately
    const cached = await this.getLocalCategories();
    console.log("[LoadFast] Returning cached categories:", cached.length);

    // 2. Always fetch fresh data in background (don't await)
    this.fetchCategories().then((fresh) => {
      // 3. If different from what we returned, call onUpdate
      if (onUpdate && JSON.stringify(fresh) !== JSON.stringify(cached)) {
        console.log("[LoadFast] Categories changed on server, updating UI");
        onUpdate(fresh);
      }
    }).catch((error) => {
      console.error("[LoadFast] Background refresh failed:", error);
    });

    // 4. Return cached immediately (UI shows instantly)
    return cached;
  },

  // Get icon component helper (to be used with dynamic import in React)
  getIconName(category: Category | string): string {
    if (typeof category === "string") {
      // Legacy hardcoded category name lookup
      const iconMap: Record<string, string> = {
        "ai prompts": "Bot",
        templates: "FileText",
        messages: "MessageSquare",
        code: "Code",
      };
      return iconMap[category.toLowerCase()] || "Folder";
    }
    return category.icon || "Folder";
  },

  // Get color for a category
  getColor(category: Category | string, categories: Category[]): string {
    if (typeof category === "string") {
      // Find category by name
      const found = categories.find(
        (c) => c.name.toLowerCase() === category.toLowerCase()
      );
      return found?.color || "#6B7280";
    }
    return category.color || "#6B7280";
  },
};
