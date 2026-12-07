import { adapter, StoredCategory } from "./adapter";
import type { Category } from "../types.d";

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

// LoadFast runs fully offline. Categories are stored on this computer in
// <config>/categories.json (written by the Rust side). A snippet's category is
// stored by name in base.yml, so renaming or deleting a category also updates
// the snippets that use it.

const LEGACY_CATEGORIES_CACHE_KEY = "categories";
const DEFAULT_COLOR = "#6B7280";
const DEFAULT_CATEGORY = "General";
const UNCATEGORIZED = "Uncategorized";

const LEGACY_ICONS: Record<string, string> = {
  "ai prompts": "Bot",
  templates: "FileText",
  messages: "MessageSquare",
  code: "Code",
};

const newId = (): string => {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

const toStored = (cat: Category): StoredCategory => ({
  id: cat.id,
  name: cat.name,
  icon: cat.icon || "Folder",
  color: cat.color || DEFAULT_COLOR,
  order: typeof cat.order === "number" ? cat.order : 0,
});

const sortByOrder = (cats: Category[]): Category[] =>
  [...cats].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Categories that 1.0.0 cached in the window's local storage after fetching them
// from the server. Read once on the first launch of 1.1.0 to keep icons and colors.
const readLegacyCache = (): Category[] => {
  try {
    const raw = localStorage.getItem(LEGACY_CATEGORIES_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c: any) => c && typeof c.name === "string" && c.name.trim())
      .map((c: any, index: number) => ({
        id: String(c.id || c._id || newId()),
        name: c.name.trim(),
        icon: c.icon || "Folder",
        color: c.color || DEFAULT_COLOR,
        order: typeof c.order === "number" ? c.order : index,
      }));
  } catch {
    return [];
  }
};

/**
 * Pure helper: combine stored categories with the category names used by
 * snippets, so every snippet's category shows up even if it was never saved.
 */
export const mergeCategories = (stored: Category[], snippetCategoryNames: string[]): Category[] => {
  const result: Category[] = [];
  for (const cat of sortByOrder(stored)) {
    if (!result.some((c) => sameName(c.name, cat.name))) {
      result.push(cat);
    }
  }
  for (const name of snippetCategoryNames) {
    const trimmed = (name || "").trim();
    if (!trimmed || result.some((c) => sameName(c.name, trimmed))) continue;
    result.push({
      id: newId(),
      name: trimmed,
      icon: LEGACY_ICONS[trimmed.toLowerCase()] || "Folder",
      color: DEFAULT_COLOR,
      order: result.length,
    });
  }
  if (result.length === 0) {
    result.push({ id: newId(), name: DEFAULT_CATEGORY, icon: "Folder", color: DEFAULT_COLOR, order: 0 });
  }
  return result.map((c, index) => ({ ...c, order: index }));
};

export const categoryService = {
  async readStored(): Promise<Category[]> {
    try {
      const stored = await adapter.getCategories();
      if (stored) return stored;
    } catch (error) {
      console.error("[LoadFast] Could not read categories.json:", error);
    }
    return readLegacyCache();
  },

  async save(categories: Category[]): Promise<Category[]> {
    const ordered = categories.map((c, index) => ({ ...c, order: index }));
    await adapter.saveCategories(ordered.map(toStored));
    return ordered;
  },

  /**
   * Load categories for the given snippets. On the first launch of 1.1.0 this
   * also migrates the categories 1.0.0 had cached from the server.
   */
  async loadCategories(snippetCategoryNames: string[]): Promise<Category[]> {
    const stored = await this.readStored();
    const merged = mergeCategories(stored, snippetCategoryNames);
    if (JSON.stringify(merged.map(toStored)) !== JSON.stringify(stored.map(toStored))) {
      try {
        await this.save(merged);
      } catch (error) {
        console.error("[LoadFast] Could not save categories:", error);
      }
    }
    return merged;
  },

  async createCategory(categoryData: { name: string; icon?: string; color?: string }): Promise<Category> {
    const name = categoryData.name.trim();
    const categories = await this.readStored();
    if (categories.some((c) => sameName(c.name, name))) {
      throw new Error("A category with this name already exists");
    }
    const newCategory: Category = {
      id: newId(),
      name,
      icon: categoryData.icon || "Folder",
      color: categoryData.color || DEFAULT_COLOR,
      order: categories.length,
    };
    await this.save([...sortByOrder(categories), newCategory]);
    return newCategory;
  },

  async updateCategory(
    id: string,
    categoryData: { name?: string; icon?: string; color?: string }
  ): Promise<Category> {
    const categories = sortByOrder(await this.readStored());
    const existing = categories.find((c) => c.id === id);
    if (!existing) throw new Error("Category not found");
    const name = (categoryData.name || existing.name).trim();
    if (categories.some((c) => c.id !== id && sameName(c.name, name))) {
      throw new Error("A category with this name already exists");
    }
    const updated: Category = {
      ...existing,
      name,
      icon: categoryData.icon || existing.icon,
      color: categoryData.color || existing.color,
    };
    if (existing.name !== name) {
      await adapter.reassignSnippetCategory(existing.name, name);
    }
    await this.save(categories.map((c) => (c.id === id ? updated : c)));
    return updated;
  },

  async deleteCategory(id: string): Promise<{ movedSnippets: number; message: string }> {
    let categories = sortByOrder(await this.readStored());
    const target = categories.find((c) => c.id === id);
    if (!target) throw new Error("Category not found");
    let moved = 0;
    if (!sameName(target.name, UNCATEGORIZED)) {
      moved = await adapter.reassignSnippetCategory(target.name, UNCATEGORIZED);
    }
    categories = categories.filter((c) => c.id !== id);
    if (moved > 0 && !categories.some((c) => sameName(c.name, UNCATEGORIZED))) {
      categories.push({ id: newId(), name: UNCATEGORIZED, icon: "Folder", color: DEFAULT_COLOR, order: categories.length });
    }
    await this.save(categories);
    return {
      movedSnippets: moved,
      message:
        moved > 0
          ? `Category deleted. ${moved} snippet${moved === 1 ? "" : "s"} moved to ${UNCATEGORIZED}.`
          : "Category deleted",
    };
  },

  async reorderCategories(categoryOrders: { id: string; order: number }[]): Promise<Category[]> {
    const categories = await this.readStored();
    const orderMap = new Map(categoryOrders.map((o) => [o.id, o.order]));
    const reordered = categories.map((c) => ({ ...c, order: orderMap.get(c.id) ?? c.order }));
    return this.save(sortByOrder(reordered));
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
