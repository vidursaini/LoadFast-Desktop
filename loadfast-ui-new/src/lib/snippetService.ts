import { adapter, Snippet } from "./adapter";

// LoadFast runs fully offline. Snippets are read from and written to
// <config>/match/base.yml on this computer. The LoadFast daemon watches that
// folder and reloads automatically after every change.
//
// There is deliberately no cache here: the file on disk is the only source of
// truth, and every write in the Rust side starts from the current file.

export const snippetService = {
  // Throws if base.yml exists but cannot be read, so the UI can show the error
  // instead of pretending the user has no snippets.
  async getSnippets(): Promise<Snippet[]> {
    return adapter.getSnippets();
  },

  async createSnippet(snippetData: Omit<Snippet, "id">): Promise<Snippet> {
    return adapter.createSnippet(snippetData);
  },

  async updateSnippet(snippet: Snippet): Promise<Snippet> {
    return adapter.updateSnippet(snippet);
  },

  async deleteSnippet(id: string): Promise<void> {
    return adapter.deleteSnippet(id);
  },
};
