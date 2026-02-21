import { invoke } from "@tauri-apps/api/core";
import type { LoadFastVariable } from "../types";

export interface Snippet {
  id: string;
  trigger: string;
  label: string;
  content: string;
  category: string;
  type: "text" | "code" | "template" | "message";
  isFavorite: boolean;
  vars?: LoadFastVariable[];
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  order: number;
}

export interface CategoryData {
  name: string;
  icon?: string;
  color?: string;
}

export interface CategoryOrder {
  id: string;
  order: number;
}

export interface DeleteCategoryResponse {
  movedSnippets: number;
  message: string;
}

export interface PlatformAdapter {
  getSnippets(): Promise<Snippet[]>;
  createSnippet(snippet: Omit<Snippet, "id">): Promise<Snippet>;
  updateSnippet(snippet: Snippet): Promise<Snippet>;
  deleteSnippet(id: string): Promise<void>;
  getAuthToken(): Promise<string | null>;
  setAuthToken(token: string): Promise<void>;
  verifyToken(token: string): Promise<{
    userId?: string;
    email?: string;
    hasAccess: boolean;
    planType?: string | null;
    isSubscribed?: boolean;
    subscriptionStatus?: string | null;
    subscriptionPeriodEnd?: string | null;
    isTrialing?: boolean;
    trialEndsAt?: string | null;
    billingStartsAt?: string | null;
    entitlementReason?: string | null;
  }>;
  openUrl(url: string): Promise<void>;
  syncSnippets(): Promise<void>;
  // API sync methods
  fetchSnippetsFromServer(token: string): Promise<Snippet[]>;
  createSnippetOnServer(snippet: Snippet, token: string): Promise<Snippet>;
  updateSnippetOnServer(snippet: Snippet, token: string): Promise<Snippet>;
  deleteSnippetOnServer(id: string, token: string): Promise<void>;
  fetchCategoriesFromServer(token: string): Promise<Category[]>;
  createCategoryOnServer(category: CategoryData, token: string): Promise<Category>;
  updateCategoryOnServer(id: string, category: CategoryData, token: string): Promise<Category>;
  deleteCategoryOnServer(id: string, token: string): Promise<DeleteCategoryResponse>;
  reorderCategoriesOnServer(orders: CategoryOrder[], token: string): Promise<Category[]>;
}

export class TauriAdapter implements PlatformAdapter {
  async getSnippets(): Promise<Snippet[]> {
    return invoke("get_snippets");
  }

  async createSnippet(snippet: Omit<Snippet, "id">): Promise<Snippet> {
    return invoke("create_snippet", { snippet });
  }

  async updateSnippet(snippet: Snippet): Promise<Snippet> {
    return invoke("update_snippet", { snippet });
  }

  async deleteSnippet(id: string): Promise<void> {
    return invoke("delete_snippet", { id });
  }

  async getAuthToken(): Promise<string | null> {
    return invoke("get_auth_token");
  }

  async setAuthToken(token: string): Promise<void> {
    return invoke("set_auth_token", { token });
  }

  async verifyToken(token: string): Promise<{
    userId?: string;
    email?: string;
    hasAccess: boolean;
    planType?: string | null;
    isSubscribed?: boolean;
    subscriptionStatus?: string | null;
    subscriptionPeriodEnd?: string | null;
    isTrialing?: boolean;
    trialEndsAt?: string | null;
    billingStartsAt?: string | null;
    entitlementReason?: string | null;
  }> {
    return invoke("verify_token", { token });
  }

  async openUrl(url: string): Promise<void> {
    return invoke("open_url", { url });
  }

  async syncSnippets(): Promise<void> {
    return invoke("sync_snippets");
  }

  // API sync methods
  async fetchSnippetsFromServer(token: string): Promise<Snippet[]> {
    return invoke("fetch_snippets_from_server", { token });
  }

  async createSnippetOnServer(snippet: Snippet, token: string): Promise<Snippet> {
    return invoke("create_snippet_on_server", { snippet, token });
  }

  async updateSnippetOnServer(snippet: Snippet, token: string): Promise<Snippet> {
    return invoke("update_snippet_on_server", { snippet, token });
  }

  async deleteSnippetOnServer(id: string, token: string): Promise<void> {
    return invoke("delete_snippet_on_server", { id, token });
  }

  async fetchCategoriesFromServer(token: string): Promise<Category[]> {
    return invoke("fetch_categories_from_server", { token });
  }

  async createCategoryOnServer(category: CategoryData, token: string): Promise<Category> {
    return invoke("create_category_on_server", {
      name: category.name,
      icon: category.icon || "Folder",
      color: category.color || "#6B7280",
      token,
    });
  }

  async updateCategoryOnServer(id: string, category: CategoryData, token: string): Promise<Category> {
    return invoke("update_category_on_server", {
      id,
      name: category.name,
      icon: category.icon || "Folder",
      color: category.color || "#6B7280",
      token,
    });
  }

  async deleteCategoryOnServer(id: string, token: string): Promise<DeleteCategoryResponse> {
    return invoke("delete_category_on_server", { id, token });
  }

  async reorderCategoriesOnServer(orders: CategoryOrder[], token: string): Promise<Category[]> {
    return invoke("reorder_categories_on_server", { categories: orders, token });
  }
}

// Export a singleton instance
export const adapter = new TauriAdapter();
