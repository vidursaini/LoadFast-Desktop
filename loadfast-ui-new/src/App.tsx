"use client";

import * as React from "react";
import {
  Plus,
  Pencil,
  Search,
  Settings,
  Tag,
  FolderOpen,
  Download,
  Upload,
  FileText,
  Star,
  MessageSquare,
  Code,
  MessageSquarePlus,
  Bot,
  LucideIcon,
} from "lucide-react";
import * as LucideIcons from "lucide-react";
import { adapter } from "./lib/adapter";
import { invoke } from "@tauri-apps/api/core";
import SearchMode from "./SearchMode";

import { cn } from "./lib/utils";
import { Button } from "./components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./components/ui/tooltip";
import { useToast } from "./components/ui/use-toast";
import { SimpleToaster } from "./components/ui/simple-toaster";
import { Snippet as SnippetType, Category } from "./types.d";
import { useEffect, useState, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import RichTextEditor from "./components/RichTextEditor";
import { VariablesEditor } from "./components/VariablesEditor";
import type { LoadFastVariable } from "./types";
import DOMPurify from "dompurify";
import { sanitizeHtml } from "./utils/htmlUtils";
import { snippetService } from "./lib/snippetService";
import { categoryService, AVAILABLE_ICONS, AVAILABLE_COLORS } from "./lib/categoryService";
import SettingsPage from "./components/Settings";
import CategoryManager from "./components/CategoryManager";
import type { StorageInfo } from "./lib/adapter";

// Type for category icons mapping
type CategoryIconMap = {
  [key: string]: LucideIcon;
};

// Define fallback category icons mapping (for backwards compatibility)
const fallbackCategoryIcons: CategoryIconMap = {
  templates: FileText,
  messages: MessageSquare,
  code: Code,
  "ai prompts": Bot,
};

// Helper function to get icon component dynamically
const getDynamicIcon = (iconName: string): LucideIcon => {
  const Icon = (LucideIcons as any)[iconName];
  return Icon || LucideIcons.Folder;
};

// Helper function to get icon component (with categories support)
const getCategoryIcon = (category: string, categories?: Category[]) => {
  // If we have dynamic categories, look up the icon
  if (categories && categories.length > 0) {
    const found = categories.find(
      (c) => c.name.toLowerCase() === category.toLowerCase()
    );
    if (found) {
      const Icon = getDynamicIcon(found.icon);
      return <Icon className="h-4 w-4" style={{ color: found.color }} />;
    }
  }

  // Fallback to hardcoded icons
  const Icon = fallbackCategoryIcons[category.toLowerCase()] || MessageSquarePlus;
  return <Icon className="h-4 w-4" />;
};

// Format shortcut string for display with proper symbols
const formatShortcutForDisplay = (shortcut: string | null): string => {
  if (shortcut === "OFF") return "Disabled";

  // Default to CMD+SHIFT+L if not configured yet
  const effectiveShortcut = shortcut || "CMD+SHIFT+L";

  const isMac = navigator.platform.includes("Mac");
  const keyMap: Record<string, string> = {
    "CMD": "⌘",
    "CTRL": isMac ? "⌃" : "Ctrl",
    "ALT": isMac ? "⌥" : "Alt",
    "SHIFT": isMac ? "⇧" : "Shift",
    "SPACE": "Space",
  };

  return effectiveShortcut
    .split("+")
    .map(key => keyMap[key] || key)
    .join("+");
};

// Add this utility function at the top of the file
const stripHtmlAndTruncate = (html: string) => {
  // Process HTML to properly handle line breaks
  const processedHtml = html
    .replace(/<br\s*\/?>/gi, "\n") // Replace <br> tags with newlines
    .replace(/<p\s*.*?>(.*?)<\/p>/gi, "$1\n") // Replace <p> tags with content + newline
    .replace(/<div\s*.*?>(.*?)<\/div>/gi, "$1\n"); // Replace <div> tags with content + newline

  // Create DOM element to safely strip remaining HTML
  const div = document.createElement("div");
  div.innerHTML = processedHtml;

  // Get the text content with preserved line breaks
  const fullText = div.textContent || div.innerText || "";

  // Split by newlines to get separate lines
  const lines = fullText.split(/\n/).filter((line) => line.trim().length > 0);

  // If no content, return empty string
  if (lines.length === 0) return "";

  // Get the first line
  let firstLine = lines[0].trim();

  // Truncate first line if it's too long (more than 35 characters)
  const MAX_LINE_LENGTH = 35;
  const isFirstLineTooLong = firstLine.length > MAX_LINE_LENGTH;

  if (isFirstLineTooLong) {
    // Try to break at word boundary
    const truncated = firstLine.substring(0, MAX_LINE_LENGTH);
    const lastSpace = truncated.lastIndexOf(" ");

    if (lastSpace > MAX_LINE_LENGTH * 0.7) {
      firstLine = truncated.substring(0, lastSpace);
    } else {
      firstLine = truncated;
    }
  }

  // Add ellipsis if there are additional non-empty lines OR if the first line was truncated
  const hasMoreContent = lines.length > 1 || isFirstLineTooLong;

  return firstLine + (hasMoreContent ? "..." : "");
};

// Add this helper function at the top level
const isDuplicateTrigger = (
  trigger: string,
  snippets: SnippetType[],
  currentId?: string
): boolean => {
  return snippets.some(
    (snippet) => snippet.trigger === trigger && snippet.id !== currentId // Exclude current snippet when editing
  );
};



// Settings button (LoadFast is offline-only: there is no account or sign-in)
const ButtonSettings = ({ onOpenSettings }: { onOpenSettings: () => void }) => (
  <TooltipProvider>
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={onOpenSettings}
          className="flex items-center gap-2 p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          aria-label="Settings"
        >
          <span className="w-6 h-6 bg-gray-200 dark:bg-gray-600 flex justify-center items-center rounded-full">
            <Settings className="h-4 w-4 text-gray-600 dark:text-gray-300" />
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent>Settings</TooltipContent>
    </Tooltip>
  </TooltipProvider>
);

// Shape of a snippet export file (written by "Export", read by "Import")
const EXPORT_FORMAT = "loadfast-snippets";

const parseImportedSnippets = (data: unknown): SnippetType[] => {
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object" && Array.isArray((data as any).snippets)
    ? (data as any).snippets
    : null;
  if (!list) {
    throw new Error("This file does not contain LoadFast snippets.");
  }
  return list
    .filter(
      (s: any) =>
        s && typeof s.trigger === "string" && s.trigger.trim() && typeof s.content === "string"
    )
    .map((s: any) => ({
      id: "",
      trigger: s.trigger,
      label: typeof s.label === "string" ? s.label : "",
      content: s.content,
      category: typeof s.category === "string" ? s.category : "",
      type: ["text", "code", "template", "message"].includes(s.type) ? s.type : "text",
      isFavorite: s.isFavorite === true,
      vars: Array.isArray(s.vars) && s.vars.length > 0 ? s.vars : undefined,
    }));
};

export default function TextExpander() {
  const { toast } = useToast();
  // All hooks must be declared at the top level before any conditional returns
  // Initialize to false - only true when launched with --search flag
  const [isSearchMode, setIsSearchMode] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState(false);
  const [searchShortcut, setSearchShortcut] = useState<string | null>(null);
  const [snippets, setSnippets] = useState<SnippetType[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [filter, setFilter] = useState("all");
  const [selectedSnippet, setSelectedSnippet] = useState<SnippetType | null>(
    null
  );
  const [isAddingSnippet, setIsAddingSnippet] = useState(false);
  // Set when base.yml exists but cannot be read. Editing is disabled so the
  // file is never overwritten.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [newSnippet, setNewSnippet] = useState({
    trigger: "",
    label: "",
    content: "",
    type: "text" as const,
    category: "",
    isFavorite: false,
    vars: [] as LoadFastVariable[],
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [isEditingSnippet, setIsEditingSnippet] = useState(false);
  const [editingSnippet, setEditingSnippet] = useState<SnippetType | null>(
    null
  );
  const [triggerError, setTriggerError] = useState<string>("");
  const [isValidTrigger, setIsValidTrigger] = useState<boolean>(true);
  const addModalRef = useRef<HTMLDivElement>(null);
  const editModalRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Check if we're in search mode on mount
  useEffect(() => {
    const checkSearchMode = async () => {
      try {
        const searchMode = await invoke<boolean>("get_is_search_mode");
        console.log("[LoadFast] Search mode:", searchMode);
        setIsSearchMode(searchMode);
      } catch (error) {
        console.error("[LoadFast] Failed to check search mode:", error);
        setIsSearchMode(false);
      }
    };
    checkSearchMode();
  }, []);

  // Load shortcut config
  const loadShortcutConfig = async () => {
    try {
      const loadedConfig = await invoke<{ search_shortcut: string | null }>("get_config");
      setSearchShortcut(loadedConfig.search_shortcut);
    } catch (error) {
      console.error("[LoadFast] Failed to load shortcut config:", error);
    }
  };

  // Load categories from <config>/categories.json, plus any category used by a snippet
  const loadCategories = async (currentSnippets: SnippetType[]) => {
    try {
      const loaded = await categoryService.loadCategories(
        currentSnippets.map((s) => s.category)
      );
      setCategories(loaded);
    } catch (error) {
      console.error("[LoadFast] Error loading categories:", error);
    }
  };

  // Load shortcut config on mount
  useEffect(() => {
    loadShortcutConfig();
  }, []);

  // Reload shortcut config when returning from Settings
  useEffect(() => {
    if (!showSettings) {
      loadShortcutConfig();
    }
  }, [showSettings]);

  useEffect(() => {
    loadSnippets();
    adapter
      .getStorageInfo()
      .then(setStorageInfo)
      .catch((error) => console.error("[LoadFast] Could not get storage info:", error));

    // Auto-focus the search input when the component mounts
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }

    // Add global styles for RichTextEditor toolbar
    const styleElement = document.createElement("style");
    styleElement.innerHTML = `
      .tiptap-toolbar, .tiptap .toolbar, .tiptap [role="toolbar"] {
        position: sticky;
        top: 0;
        background-color: white;
        z-index: 20;
        padding: 8px;
        border-bottom: 1px solid #e5e7eb;
      }
      @media (prefers-color-scheme: dark) {
        .tiptap-toolbar, .tiptap .toolbar, .tiptap [role="toolbar"] {
          background-color: #374151;
          border-bottom-color: #4b5563;
        }
      }
      .ProseMirror {
        min-height: 200px;
        padding: 16px;
        overflow-y: auto;
        max-height: calc(90vh - 15rem);
      }
      .tiptap-editor {
        display: flex;
        flex-direction: column;
        height: 100%;
      }
    `;
    document.head.appendChild(styleElement);

    // Cleanup styles on component unmount
    return () => {
      if (styleElement.parentNode) {
        styleElement.parentNode.removeChild(styleElement);
      }
    };
  }, []);

  useEffect(() => {
    // Handle clicks outside the modal to close it
    const handleClickOutside = (event: MouseEvent) => {
      if (
        isAddingSnippet &&
        addModalRef.current &&
        !addModalRef.current.contains(event.target as Node)
      ) {
        closeAddModal();
      }
      if (
        isEditingSnippet &&
        editModalRef.current &&
        !editModalRef.current.contains(event.target as Node)
      ) {
        closeEditModal();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isAddingSnippet, isEditingSnippet]);

  // Render SearchMode component if in search mode (after all hooks)
  if (isSearchMode) {
    return <SearchMode />;
  }

  // Render Settings page if in settings mode
  if (showSettings) {
    return <SettingsPage onBack={() => setShowSettings(false)} />;
  }

  const closeAddModal = () => {
    setIsAddingSnippet(false);
    setNewSnippet({
      trigger: "",
      label: "",
      content: "",
      type: "text",
      category: "",
      isFavorite: false,
      vars: [],
    });
    setTriggerError("");
    setIsValidTrigger(true);
  };

  const closeEditModal = () => {
    setIsEditingSnippet(false);
    setTriggerError("");
    setIsValidTrigger(true);
  };

  // Read snippets from <config>/match/base.yml on this computer
  const loadSnippets = async () => {
    try {
      const loaded = await snippetService.getSnippets();
      setSnippets(loaded);
      setLoadError(null);
      await loadCategories(loaded);
    } catch (error) {
      console.error("Error loading snippets:", error);
      setLoadError(error instanceof Error ? error.message : String(error));
    }
  };

  const showWriteError = (title: string, error: unknown) => {
    toast({
      title,
      description: error instanceof Error ? error.message : String(error),
      variant: "destructive",
    });
  };

  const handleRevealFolder = async () => {
    try {
      await adapter.revealSnippetsFolder();
    } catch (error) {
      showWriteError("Could not open the folder", error);
    }
  };

  const handleExport = async () => {
    try {
      const fresh = await snippetService.getSnippets();
      const payload = {
        format: EXPORT_FORMAT,
        version: 1,
        exportedAt: new Date().toISOString(),
        snippets: fresh,
        categories: categories.map(({ id, name, icon, color, order }) => ({ id, name, icon, color, order })),
      };
      const date = new Date().toISOString().slice(0, 10);
      const path = await adapter.exportSnippetsJson(
        JSON.stringify(payload, null, 2),
        `LoadFast-snippets-${date}.json`
      );
      toast({
        title: "Snippets exported",
        description: `Saved ${fresh.length} snippets to ${path}`,
      });
    } catch (error) {
      showWriteError("Export failed", error);
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const imported = parseImportedSnippets(data);
      if (data && Array.isArray(data.categories)) {
        for (const cat of data.categories) {
          if (cat && typeof cat.name === "string" && cat.name.trim()) {
            try {
              await categoryService.createCategory({ name: cat.name, icon: cat.icon, color: cat.color });
            } catch {
              // Category already exists
            }
          }
        }
      }
      const result = await adapter.importSnippets(imported);
      await loadSnippets();
      toast({
        title: "Import finished",
        description: `Added ${result.added} snippets. Skipped ${result.skipped} with a trigger that already exists.`,
      });
    } catch (error) {
      showWriteError("Import failed", error);
    }
  };



  const handleAddClick = () => {
    if (loadError) return;
    setIsAddingSnippet(true);
  };

  const handleOpenCategoryManager = () => {
    if (loadError) return;
    setShowCategoryManager(true);
  };

  const handleAddSnippet = async () => {
    try {
      if (isDuplicateTrigger(newSnippet.trigger, snippets)) {
        setTriggerError(
          "This trigger word already exists. Please use a different trigger."
        );
        return;
      }

      // Create snippet in backend and sync with extension storage
      const createdSnippet = await snippetService.createSnippet({
        trigger: newSnippet.trigger,
        label: newSnippet.label,
        content: DOMPurify.sanitize(newSnippet.content),
        category: newSnippet.category,
        type: newSnippet.type,
        isFavorite: newSnippet.isFavorite,
        vars: newSnippet.vars && newSnippet.vars.length > 0 ? newSnippet.vars : undefined,
      });

      setSnippets((prev) => [...prev, createdSnippet]);
      if (!categories.some((c) => c.name.toLowerCase() === createdSnippet.category.toLowerCase())) {
        await loadCategories([...snippets, createdSnippet]);
      }
      setIsAddingSnippet(false);
      setTriggerError("");
      setNewSnippet({
        trigger: "",
        label: "",
        content: "",
        type: "text",
        category: "",
        isFavorite: false,
        vars: [],
      });
    } catch (error) {
      console.error("Error adding snippet:", error);
      showWriteError("Could not add snippet", error);
    }
  };

  const handleToggleFavorite = async (snippetId: string) => {
    try {
      const snippet = snippets.find((s) => s.id === snippetId);
      if (!snippet) return;

      const updatedSnippet = {
        ...snippet,
        isFavorite: !snippet.isFavorite,
      };

      await snippetService.updateSnippet(updatedSnippet);

      setSnippets((prev) =>
        prev.map((s) => (s.id === snippetId ? updatedSnippet : s))
      );
    } catch (error) {
      console.error("Error updating favorite:", error);
      showWriteError("Could not update snippet", error);
    }
  };

  const filteredSnippets = snippets.filter((snippet) => {
    // If no search query, just apply category filters
    if (!searchQuery.trim()) {
      const matchesFilter =
        filter === "all"
          ? true
          : filter === "favorites"
          ? snippet.isFavorite
          : snippet.category.toLowerCase() === filter.toLowerCase();
      return matchesFilter;
    }

    // Split search query into individual terms for more flexible matching
    const searchTerms = searchQuery.toLowerCase().trim().split(/\s+/);

    // Check if each field contains the search terms (non-consecutive matching)
    const triggerText = snippet.trigger.toLowerCase();
    const labelText = (snippet.label || "").toLowerCase();
    const categoryText = snippet.category.toLowerCase();
    const contentText = snippet.content.toLowerCase();

    // Check if all terms are found in any field
    const matchesSearch = searchTerms.every(
      (term) =>
        triggerText.includes(term) ||
        labelText.includes(term) ||
        categoryText.includes(term) ||
        contentText.includes(term)
    );

    // Then apply category filters
    const matchesFilter =
      filter === "all"
        ? true
        : filter === "favorites"
        ? snippet.isFavorite
        : snippet.category.toLowerCase() === filter.toLowerCase();

    // Return true only if both conditions are met
    return matchesSearch && matchesFilter;
  });

  // Add console.log for debugging
  console.log({
    filter,
    totalSnippets: snippets.length,
    filteredCount: filteredSnippets.length,
    snippets,
    filteredSnippets,
  });

  const handleUpdateSnippet = async () => {
    try {
      if (!editingSnippet) return;

      // Log basic information
      console.log("[LoadFast] Updating snippet:", editingSnippet.id);

      if (
        isDuplicateTrigger(editingSnippet.trigger, snippets, editingSnippet.id)
      ) {
        setTriggerError(
          "This trigger word already exists. Please use a different trigger."
        );
        return;
      }

      // Create a fresh copy with all fields explicitly specified
      const snippetToUpdate = {
        id: editingSnippet.id,
        trigger: editingSnippet.trigger,
        label: editingSnippet.label || editingSnippet.trigger, // Ensure label is never empty
        content: editingSnippet.content,
        category: editingSnippet.category,
        type: editingSnippet.type || "text",
        isFavorite: editingSnippet.isFavorite,
        vars: editingSnippet.vars && editingSnippet.vars.length > 0 ? editingSnippet.vars : undefined,
      };

      // Update snippet in backend and sync with extension storage
      const updatedSnippet = await snippetService.updateSnippet(
        snippetToUpdate
      );

      // Reload all snippets to ensure we're using the latest data
      const freshSnippets = await snippetService.getSnippets();

      // Update state with fresh data
      setSnippets(freshSnippets);

      // Find the updated snippet in the freshly loaded data
      const freshUpdatedSnippet = freshSnippets.find(
        (s) => s.id === updatedSnippet.id
      );

      // Update the selected snippet if it's the one being edited
      if (selectedSnippet?.id === updatedSnippet.id && freshUpdatedSnippet) {
        setSelectedSnippet(freshUpdatedSnippet);
      }

      setIsEditingSnippet(false);
      setTriggerError("");
      setEditingSnippet(null);
    } catch (error) {
      console.error("Error updating snippet:", error);
      showWriteError("Could not save snippet", error);
    }
  };

  const handleDeleteSnippet = async () => {
    if (!editingSnippet) return;

    try {
      console.log(
        "[LoadFast] Attempting to delete snippet:",
        editingSnippet.id
      );

      await snippetService.deleteSnippet(editingSnippet.id);
      console.log(
        "[LoadFast] Snippet deleted successfully:",
        editingSnippet.id
      );

      // Update UI regardless of backend success
      console.log("[LoadFast] Updating UI after deletion");
      setSnippets((prev) => {
        const newSnippets = prev.filter(
          (snippet) => snippet.id !== editingSnippet.id
        );
        console.log("[LoadFast] Snippets after deletion:", newSnippets.length);
        return newSnippets;
      });

      // Clear the selected snippet if it's the one being deleted
      if (selectedSnippet?.id === editingSnippet.id) {
        console.log("[LoadFast] Clearing selected snippet");
        setSelectedSnippet(null);
      }

      setIsEditingSnippet(false);
      setEditingSnippet(null);
      console.log("[LoadFast] Delete operation completed");
    } catch (error) {
      console.error("[LoadFast] Fatal error deleting snippet:", error);
      showWriteError("Could not delete snippet", error);
    }
  };







  const validateTrigger = (trigger: string, currentId?: string) => {
    const isDuplicate = snippets.some(
      (snippet) => snippet.trigger === trigger && snippet.id !== currentId
    );

    if (isDuplicate) {
      setTriggerError(
        "This trigger word already exists. Please use a different trigger."
      );
      setIsValidTrigger(false);
    } else {
      setTriggerError("");
      setIsValidTrigger(true);
    }
  };

  {
    /* Main UI */
  }
  return (
    <div className="w-full h-screen bg-white dark:bg-gray-900 flex flex-col">
      {/* Top Search Bar */}
      <div className="p-4 border-b dark:border-gray-700 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-gray-500" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search snippets..."
            className="w-full pl-9 pr-3 py-2 border dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:text-white dark:placeholder-gray-400"
          />
        </div>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="default"
                size="icon"
                className={cn(
                  "ml-2",
                  !loadError
                    ? "!bg-blue-500 !text-white hover:!bg-blue-600"
                    : "!bg-gray-300 dark:!bg-gray-600 !text-gray-400 cursor-not-allowed"
                )}
                onClick={handleAddClick}
                disabled={!!loadError}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              Add new snippet
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="ml-2"
                onClick={handleOpenCategoryManager}
              >
                <Tag className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              Manage Categories
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <ButtonSettings onOpenSettings={() => setShowSettings(true)} />
      </div>

      {loadError && (
        <div className="px-4 py-2 text-sm bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-200 border-b dark:border-gray-700">
          LoadFast could not read your snippets file, so editing is turned off to protect it.
          Fix or restore the file and reopen this window. Details: {loadError}
        </div>
      )}

      {/* Add Snippet Dialog */}
      {isAddingSnippet && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center">
          <div
            ref={addModalRef}
            className="bg-white dark:bg-gray-800 rounded-lg w-[800px] max-w-[90vw] p-6 max-h-[85vh] flex flex-col dark:text-white"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold">Add New Snippet</h2>
              <button
                onClick={() =>
                  setNewSnippet((prev) => ({
                    ...prev,
                    isFavorite: !prev.isFavorite,
                  }))
                }
                className="hover:bg-transparent"
              >
                <Star
                  className={cn(
                    "h-5 w-5 transition-colors",
                    newSnippet.isFavorite
                      ? "text-yellow-400 fill-yellow-400"
                      : "text-gray-400 dark:text-gray-500 dark:text-gray-400 hover:text-yellow-400"
                  )}
                />
              </button>
            </div>
            <div className="flex flex-1 overflow-hidden">
              {/* Left column - Label, Trigger, Category - Fixed position */}
              <div className="w-1/4 pr-6 overflow-y-auto max-h-[calc(85vh-11rem)] flex-shrink-0">
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-bold mb-1">
                      Label
                    </label>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                      A descriptive name for your snippet that helps you
                      identify it
                    </p>
                    <input
                      type="text"
                      value={newSnippet.label}
                      onChange={(e) =>
                        setNewSnippet({ ...newSnippet, label: e.target.value })
                      }
                      placeholder="My Greeting Snippet"
                      className="w-full px-3 py-2 border dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-1">
                      Trigger
                    </label>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                      The text you'll type to expand this snippet (e.g. .hello,
                      @thanks)
                    </p>
                    <input
                      value={newSnippet.trigger}
                      onChange={(e) => {
                        const newTrigger = e.target.value;
                        setNewSnippet({ ...newSnippet, trigger: newTrigger });
                        validateTrigger(newTrigger);
                      }}
                      className={cn(
                        "w-full px-3 py-2 border rounded-lg transition-colors",
                        !isValidTrigger
                          ? "border-red-500 bg-red-50"
                          : "border-gray-200 dark:border-gray-600"
                      )}
                      placeholder=".example"
                    />
                    {triggerError && (
                      <p className="text-red-500 text-sm mt-1">
                        {triggerError}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-1">
                      Category
                    </label>
                    <select
                      value={newSnippet.category}
                      onChange={(e) =>
                        setNewSnippet({
                          ...newSnippet,
                          category: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                    >
                      <option value="">Select category</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Right column - Content with sticky header */}
              <div className="w-3/4 flex flex-col max-h-[calc(85vh-11rem)] overflow-hidden">
                <div className="sticky top-0 bg-white dark:bg-gray-800 z-10 mb-2">
                  <label className="block text-sm font-bold mb-1">
                    Content
                  </label>
                </div>
                <div className="flex-1 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700">
                  <RichTextEditor
                    content={newSnippet.content}
                    onChange={(content) =>
                      setNewSnippet({ ...newSnippet, content: content })
                    }
                    onAddVariable={(variable) => {
                      setNewSnippet((prev) => {
                        const exists = (prev.vars || []).some(v => v.name === variable.name);
                        if (exists) return prev;
                        return {
                          ...prev,
                          vars: [...(prev.vars || []), variable]
                        };
                      });
                    }}
                  />
                </div>
                <div className="mt-3">
                  <VariablesEditor
                    variables={newSnippet.vars || []}
                    onChange={(vars) => setNewSnippet((prev) => ({ ...prev, vars }))}
                    onInsertPlaceholder={(placeholder) => {
                      navigator.clipboard.writeText(placeholder);
                    }}
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6 pt-4 border-t">
              <button
                onClick={closeAddModal}
                className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleAddSnippet}
                disabled={
                  !isValidTrigger ||
                  !newSnippet.trigger ||
                  !newSnippet.content ||
                  !newSnippet.category ||
                  !newSnippet.label
                }
                className={cn(
                  "px-4 py-2 rounded-lg transition-colors",
                  isValidTrigger &&
                    newSnippet.trigger &&
                    newSnippet.content &&
                    newSnippet.category &&
                    newSnippet.label
                    ? "bg-blue-500 text-white hover:bg-blue-600"
                    : "bg-gray-300 dark:bg-gray-600 text-gray-500 dark:text-gray-400 cursor-not-allowed"
                )}
              >
                Add Snippet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Category Filters & Buttons at the top */}
      <div className="p-2 border-b dark:border-gray-700 flex gap-2 items-center flex-wrap">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setFilter("all")}
          className={cn(
            "transition-colors duration-200",
            filter === "all"
              ? "!bg-blue-500 !text-white !border-blue-500"
              : "hover:!bg-gray-200 dark:hover:!bg-gray-700 !border-gray-200 dark:!border-gray-600"
          )}
        >
          All
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setFilter("favorites")}
          className={cn(
            "transition-colors duration-200",
            filter === "favorites"
              ? "!bg-blue-500 !text-white !border-blue-500"
              : "hover:!bg-gray-200 dark:hover:!bg-gray-700 !border-gray-200 dark:!border-gray-600"
          )}
        >
          <Star className="h-4 w-4 mr-1" />
          Favorites
        </Button>

        {/* Dynamic category buttons */}
        {categories.map((category) => {
          const IconComponent = getDynamicIcon(category.icon);
          const isActive = filter.toLowerCase() === category.name.toLowerCase();
          return (
            <Button
              key={category.id}
              variant="outline"
              size="sm"
              onClick={() => setFilter(category.name.toLowerCase())}
              className={cn(
                "transition-colors duration-200",
                isActive
                  ? "!text-white !border-transparent"
                  : "hover:!bg-gray-200 dark:hover:!bg-gray-700 !border-gray-200 dark:!border-gray-600"
              )}
              style={isActive ? { backgroundColor: category.color, borderColor: category.color } : undefined}
            >
              <IconComponent
                className="h-4 w-4 mr-1"
                style={!isActive ? { color: category.color } : undefined}
              />
              {category.name}
            </Button>
          );
        })}
      </div>

      {/* Snippets List and Preview Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Pane - Snippets List (30%) */}
        <div className="w-[30%] border-r overflow-y-auto p-1">
          {filteredSnippets.length === 0 ? (
            <div className="text-center text-gray-500 dark:text-gray-400 mt-4">
              No snippets found in {filter} category
            </div>
          ) : (
            filteredSnippets.map((snippet) => (
              <div
                key={snippet.id}
                className={cn(
                  "p-3 rounded-lg cursor-pointer mb-2 transition-colors",
                  selectedSnippet?.id === snippet.id
                    ? "bg-blue-500 text-white"
                    : "hover:bg-gray-50 dark:hover:bg-gray-800 border border-transparent"
                )}
                onClick={() => setSelectedSnippet(snippet)}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                      <div
                        className={cn(
                          "flex-shrink-0",
                          selectedSnippet?.id === snippet.id
                            ? "text-white"
                            : "text-gray-500 dark:text-gray-400"
                        )}
                      >
                        {getCategoryIcon(snippet.category, categories)}
                      </div>
                      <div className="font-medium truncate">
                        {snippet.label || snippet.trigger}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pl-7 pr-2">
                      <div
                        className={cn(
                          "text-sm truncate w-full",
                          selectedSnippet?.id === snippet.id
                            ? "text-white/80"
                            : "text-gray-500 dark:text-gray-400"
                        )}
                      >
                        {stripHtmlAndTruncate(snippet.content)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        "text-xs px-2 py-0.5 rounded-full",
                        selectedSnippet?.id === snippet.id
                          ? "bg-white/20 text-white font-medium"
                          : "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300"
                      )}
                    >
                      {snippet.trigger}
                    </div>
                    {snippet.isFavorite && (
                      <Star
                        className={cn(
                          "h-4 w-4 flex-shrink-0",
                          selectedSnippet?.id === snippet.id
                            ? "text-white fill-white"
                            : "text-yellow-400 fill-yellow-400"
                        )}
                      />
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right Pane - Snippet Preview (70%) */}
        <div className="w-[70%] overflow-y-auto p-6">
          {selectedSnippet ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-semibold">
                    {selectedSnippet.label || selectedSnippet.trigger}
                  </h3>
                  <span className="text-sm px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                    {selectedSnippet.trigger}
                  </span>
                  <span className="px-2 py-1 text-xs rounded-full bg-blue-100 text-blue-700 flex items-center gap-1">
                    <span className="flex-shrink-0">
                      {getCategoryIcon(selectedSnippet.category, categories)}
                    </span>
                    {selectedSnippet.category}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleFavorite(selectedSnippet.id)}
                    className="text-gray-500 dark:text-gray-400 hover:text-yellow-400"
                  >
                    <Star
                      className={cn(
                        "h-5 w-5 transition-colors",
                        selectedSnippet.isFavorite
                          ? "text-yellow-400 fill-yellow-400"
                          : "text-gray-400 dark:text-gray-500 dark:text-gray-400 hover:text-yellow-400"
                      )}
                    />
                  </button>
                  <button
                    onClick={() => {
                      if (loadError) return;
                      setEditingSnippet(selectedSnippet);
                      setIsEditingSnippet(true);
                    }}
                    className="text-gray-500 dark:text-gray-400 hover:text-blue-500"
                  >
                    <Pencil className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <div
                className="prose prose-sm p-4 bg-gray-50 dark:bg-gray-700 rounded-lg dark:prose-invert"
                dangerouslySetInnerHTML={{
                  __html: sanitizeHtml(selectedSnippet.content),
                }}
              />
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-gray-500">
              Select a snippet to view its content
            </div>
          )}
        </div>
      </div>

      {/* Offline storage note, Finder, export and import */}
      <div className="px-4 py-2 border-t dark:border-gray-700 flex flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
        <p className="flex-1 min-w-[16rem] break-all">
          LoadFast now runs fully offline. Your snippets are stored on this Mac in{" "}
          <span className="font-mono">{storageInfo?.snippetsPath ?? "the LoadFast config folder"}</span>.
        </p>
        <button
          onClick={handleRevealFolder}
          className="px-2 py-1 rounded border border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-1"
        >
          <FolderOpen className="h-3 w-3" />
          Show in Finder
        </button>
        <button
          onClick={handleExport}
          disabled={!!loadError}
          className="px-2 py-1 rounded border border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-1 disabled:opacity-50"
        >
          <Download className="h-3 w-3" />
          Export
        </button>
        <button
          onClick={() => importInputRef.current?.click()}
          disabled={!!loadError}
          className="px-2 py-1 rounded border border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-1 disabled:opacity-50"
        >
          <Upload className="h-3 w-3" />
          Import
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={handleImportFile}
        />
      </div>

      {/* Bottom bar: search shortcut */}
      <div className="px-4 py-2 border-t flex justify-end items-center">
        <div className="text-xs text-gray-500 flex items-center">
          <span className="mr-1">Shortcut:</span>
          <kbd className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded text-gray-700 dark:text-gray-200 font-mono">
            {formatShortcutForDisplay(searchShortcut)}
          </kbd>
        </div>
      </div>

      {/* Category Manager Dialog */}
      <CategoryManager
        isOpen={showCategoryManager}
        onClose={() => setShowCategoryManager(false)}
        categories={categories}
        onCategoriesChange={setCategories}
        onSnippetsChanged={loadSnippets}
      />

      <SimpleToaster />

      {/* Edit Snippet Dialog */}
      {isEditingSnippet && editingSnippet && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center">
          <div
            ref={editModalRef}
            className="bg-white dark:bg-gray-800 rounded-lg w-[800px] max-w-[90vw] p-6 max-h-[85vh] flex flex-col dark:text-white"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold">Edit Snippet</h2>
              <button
                onClick={() =>
                  setEditingSnippet({
                    ...editingSnippet,
                    isFavorite: !editingSnippet.isFavorite,
                  })
                }
                className="hover:bg-transparent"
              >
                <Star
                  className={cn(
                    "h-5 w-5 transition-colors",
                    editingSnippet.isFavorite
                      ? "text-yellow-400 fill-yellow-400"
                      : "text-gray-400 dark:text-gray-500 dark:text-gray-400 hover:text-yellow-400"
                  )}
                />
              </button>
            </div>
            <div className="flex flex-1 overflow-hidden">
              {/* Left column - Label, Trigger, Category - Fixed position */}
              <div className="w-1/4 pr-6 overflow-y-auto max-h-[calc(85vh-11rem)] flex-shrink-0">
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-bold mb-1">
                      Label
                    </label>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                      A descriptive name for your snippet that helps you
                      identify it
                    </p>
                    <input
                      type="text"
                      value={editingSnippet.label || ""}
                      onChange={(e) =>
                        setEditingSnippet({
                          ...editingSnippet,
                          label: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-1">
                      Trigger
                    </label>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                      The text you'll type to expand this snippet (e.g. .hello,
                      @thanks)
                    </p>
                    <input
                      type="text"
                      value={editingSnippet.trigger}
                      onChange={(e) => {
                        const newTrigger = e.target.value;
                        setEditingSnippet({
                          ...editingSnippet,
                          trigger: newTrigger,
                        });
                        validateTrigger(newTrigger, editingSnippet.id);
                      }}
                      className={cn(
                        "w-full px-3 py-2 border rounded-lg transition-colors",
                        !isValidTrigger
                          ? "border-red-500 bg-red-50"
                          : "border-gray-200 dark:border-gray-600"
                      )}
                    />
                    {triggerError && (
                      <p className="text-red-500 text-sm mt-1">
                        {triggerError}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-1">
                      Category
                    </label>
                    <select
                      value={editingSnippet.category}
                      onChange={(e) =>
                        setEditingSnippet({
                          ...editingSnippet,
                          category: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                    >
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Right column - Content with sticky header */}
              <div className="w-3/4 flex flex-col max-h-[calc(85vh-11rem)] overflow-hidden">
                <div className="sticky top-0 bg-white dark:bg-gray-800 z-10 mb-2">
                  <label className="block text-sm font-bold mb-1">
                    Content
                  </label>
                </div>
                <div className="flex-1 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700">
                  <RichTextEditor
                    content={editingSnippet.content}
                    onChange={(content) =>
                      setEditingSnippet({
                        ...editingSnippet,
                        content: content,
                      })
                    }
                    onAddVariable={(variable) => {
                      setEditingSnippet((prev) => {
                        if (!prev) return prev;
                        const exists = (prev.vars || []).some(v => v.name === variable.name);
                        if (exists) return prev;
                        return {
                          ...prev,
                          vars: [...(prev.vars || []), variable]
                        };
                      });
                    }}
                  />
                </div>
                <div className="mt-3">
                  <VariablesEditor
                    variables={editingSnippet.vars || []}
                    onChange={(vars) => setEditingSnippet((prev) => prev ? { ...prev, vars } : prev)}
                    onInsertPlaceholder={(placeholder) => {
                      navigator.clipboard.writeText(placeholder);
                    }}
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-between mt-6 pt-4 border-t">
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  console.log("[LoadFast] Delete button clicked");
                  handleDeleteSnippet();
                }}
                className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600"
              >
                Delete Snippet
              </button>
              <div className="flex gap-2">
                <button
                  onClick={closeEditModal}
                  className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  onClick={handleUpdateSnippet}
                  disabled={
                    !isValidTrigger ||
                    !editingSnippet.trigger ||
                    !editingSnippet.content ||
                    !editingSnippet.category ||
                    !editingSnippet.label
                  }
                  className={cn(
                    "px-4 py-2 rounded-lg transition-colors",
                    isValidTrigger &&
                      editingSnippet.trigger &&
                      editingSnippet.content &&
                      editingSnippet.category &&
                      editingSnippet.label
                      ? "bg-blue-500 text-white hover:bg-blue-600"
                      : "bg-gray-300 dark:bg-gray-600 text-gray-500 dark:text-gray-400 cursor-not-allowed"
                  )}
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
