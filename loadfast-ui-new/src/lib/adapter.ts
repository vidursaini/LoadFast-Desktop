import { invoke } from "@tauri-apps/api/core";
import type { LoadFastVariable } from "../types";

// LoadFast runs fully offline. Every call here goes to the Rust side of the
// settings window, which reads and writes files in the LoadFast config folder.
// Nothing here talks to a server.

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

export interface StoredCategory {
  id: string;
  name: string;
  icon: string;
  color: string;
  order: number;
}

export interface StorageInfo {
  configDir: string;
  snippetsPath: string;
  snippetsFolder: string;
}

export interface ImportResult {
  added: number;
  skipped: number;
}

export class TauriAdapter {
  // Snippets: <config>/match/base.yml
  async getSnippets(): Promise<Snippet[]> {
    return invoke("get_snippets");
  }

  async createSnippet(snippet: Omit<Snippet, "id"> & { id?: string }): Promise<Snippet> {
    return invoke("create_snippet", { snippet: { id: "", ...snippet } });
  }

  async updateSnippet(snippet: Snippet): Promise<Snippet> {
    return invoke("update_snippet", { snippet });
  }

  async deleteSnippet(id: string): Promise<void> {
    return invoke("delete_snippet", { id });
  }

  async reassignSnippetCategory(from: string, to: string): Promise<number> {
    return invoke("reassign_snippet_category", { from, to });
  }

  async importSnippets(snippets: Snippet[]): Promise<ImportResult> {
    return invoke("import_snippets", { snippets });
  }

  // Categories: <config>/categories.json. null means the file does not exist yet.
  async getCategories(): Promise<StoredCategory[] | null> {
    return invoke("get_categories");
  }

  async saveCategories(categories: StoredCategory[]): Promise<void> {
    return invoke("save_categories", { categories });
  }

  // Storage location, Finder and export
  async getStorageInfo(): Promise<StorageInfo> {
    return invoke("get_storage_info");
  }

  async revealSnippetsFolder(): Promise<void> {
    return invoke("reveal_snippets_folder");
  }

  async exportSnippetsJson(contents: string, fileName: string): Promise<string> {
    return invoke("export_snippets_json", { contents, fileName });
  }
}

// Export a singleton instance
export const adapter = new TauriAdapter();
