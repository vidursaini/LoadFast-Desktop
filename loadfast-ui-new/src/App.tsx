"use client";

import * as React from "react";
import {
  Plus,
  Pencil,
  Search,
  Settings,
  Tag,
  ExternalLink,
  FileText,
  Star,
  MessageSquare,
  Code,
  MessageSquarePlus,
  Bot,
  LucideIcon,
} from "lucide-react";
import * as LucideIcons from "lucide-react";
import { getAuthState } from "./lib/auth";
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
import { verifyToken, clearAuthState } from "./lib/auth";
import { config } from "./config";
import { snippetService } from "./lib/snippetService";
import { categoryService, AVAILABLE_ICONS, AVAILABLE_COLORS } from "./lib/categoryService";
import SettingsPage from "./components/Settings";
import CategoryManager from "./components/CategoryManager";
import { isEntitlementRequiredError } from "./lib/entitlement";

// Add this boolean flag to easily toggle the billing button
const showBillingButton = false; // Set to true to enable the billing button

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



// Add ButtonAccount component
const ButtonAccount = ({
  onLoadSnippets,
  onOpenSettings,
  onAuthStateChanged,
}: {
  onLoadSnippets: () => Promise<void>;
  onOpenSettings: () => void;
  onAuthStateChanged: () => Promise<void>;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [manualToken, setManualToken] = useState("");
  const { toast } = useToast();
  const accountRef = useRef<HTMLDivElement>(null);
  const tokenInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (showTokenInput && tokenInputRef.current) {
      tokenInputRef.current.focus();
    }
  }, [showTokenInput]);

  useEffect(() => {
    // Get initial user data
    checkAuth();

    // Close dropdown when clicking outside
    const handleClickOutside = (event: MouseEvent) => {
      if (
        accountRef.current &&
        !accountRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const checkAuth = async () => {
    const token = await adapter.getAuthToken();
    if (token) {
      // Get email from token verification
      const verifyResult = await adapter.verifyToken(token);
      if (verifyResult.email) {
        setUserEmail(verifyResult.email);
      } else {
        setUserEmail(null);
      }
    } else {
      setUserEmail(null);
    }
  };

  const handleSignOut = async () => {
    setIsLoading(true);
    try {
      await clearAuthState();
      setUserEmail(null);
      setIsOpen(false);
      await onAuthStateChanged();
      // Redirect to homepage
      adapter.openUrl(`${config.baseUrl}`);
    } catch (error) {
      console.error("Error signing out:", error);
    }
    setIsLoading(false);
  };

  const handleBilling = () => {
    adapter.openUrl(`${config.baseUrl}/#pricing`);
    setIsOpen(false);
  };

  const handleManualTokenSubmit = async () => {
    if (!manualToken.trim()) {
      toast({
        title: "Error",
        description: "Please enter a token",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      // Verify and store token
      const isValid = await verifyToken(manualToken.trim());
      
      if (isValid) {
        await adapter.setAuthToken(manualToken.trim());
        toast({
          title: "Success",
          description: "Token verified and stored successfully",
        });
        setShowTokenInput(false);
        setManualToken("");
        await checkAuth();
        await onAuthStateChanged();
        // Reload snippets after token update
        await onLoadSnippets();
      } else {
        toast({
          title: "Error",
          description: "Invalid token. Please check and try again.",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to store token. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && showTokenInput) {
      handleManualTokenSubmit();
    }
  };

  return (
    <div className="relative" ref={accountRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
      >
        {userEmail ? (
          <span className="w-6 h-6 bg-blue-500 text-white flex justify-center items-center rounded-full text-sm font-medium">
            {userEmail.charAt(0).toUpperCase()}
          </span>
        ) : (
          <span className="w-6 h-6 bg-gray-200 dark:bg-gray-600 flex justify-center items-center rounded-full">
            <Settings className="h-4 w-4 text-gray-600 dark:text-gray-300" />
          </span>
        )}
        {isLoading && (
          <div className="w-4 h-4 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin" />
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-gray-800 rounded-xl shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50">
          <div className="p-1">
            {userEmail && (
              <div className="px-4 py-2 text-sm text-gray-700 dark:text-gray-200 border-b dark:border-gray-600">
                Signed in as
                <br />
                <strong>{userEmail}</strong>
              </div>
            )}
            <div className="py-1">
              {/* Settings Button */}
              <button
                onClick={() => {
                  setIsOpen(false);
                  onOpenSettings();
                }}
                className="flex w-full items-center gap-2 px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
              >
                <Settings className="w-5 h-5" />
                Settings
              </button>

              {showBillingButton && (
                <button
                  onClick={handleBilling}
                  className="flex w-full items-center gap-2 px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className="w-5 h-5"
                  >
                    <path
                      fillRule="evenodd"
                      d="M2.5 4A1.5 1.5 0 001 5.5V6h18v-.5A1.5 1.5 0 0017.5 4h-15zM19 8.5H1v6A1.5 1.5 0 002.5 16h15a1.5 1.5 0 001.5-1.5v-6zM3 13.25a.75.75 0 01.75-.75h1.5a.75.75 0 010 1.5h-1.5a.75.75 0 01-.75-.75zm4.75-.75a.75.75 0 000 1.5h3.5a.75.75 0 000-1.5h-3.5z"
                      clipRule="evenodd"
                      />
                  </svg>
                  Billing
                </button>
              )}

              {/* Manual Token Entry Section */}
              <div className="px-4 py-2 border-t">
                <button
                  onClick={() => setShowTokenInput(!showTokenInput)}
                  className="flex w-full items-center gap-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg px-0 py-2"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className="w-5 h-5"
                  >
                    <path
                      fillRule="evenodd"
                      d="M4.5 2A2.5 2.5 0 002 4.5v11A2.5 2.5 0 004.5 18h11a2.5 2.5 0 002.5-2.5v-11A2.5 2.5 0 0015.5 2h-11zm3.75 7a.75.75 0 000 1.5h3.5a.75.75 0 000-1.5h-3.5z"
                      clipRule="evenodd"
                    />
                  </svg>
                  Enter License Key
                </button>
                {showTokenInput && (
                  <div className="mt-2 space-y-2">
                    <input
                      ref={tokenInputRef}
                      type="text"
                      value={manualToken}
                      onChange={(e) => setManualToken(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="Enter your license key"
                      className="w-full px-3 py-1.5 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      onClick={handleManualTokenSubmit}
                      disabled={isLoading}
                      className="w-full px-3 py-1.5 text-sm bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:bg-blue-300"
                    >
                      {isLoading ? "Verifying..." : "Submit"}
                    </button>
                  </div>
                )}
              </div>

              <button
                onClick={handleSignOut}
                className="flex w-full items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg mt-1"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="w-5 h-5"
                >
                  <path
                    fillRule="evenodd"
                    d="M3 4.25A2.25 2.25 0 015.25 2h5.5A2.25 2.25 0 0113 4.25v2a.75.75 0 01-1.5 0v-2a.75.75 0 00-.75-.75h-5.5a.75.75 0 00-.75.75v11.5c0 .414.336.75.75.75h5.5a.75.75 0 00.75-.75v-2a.75.75 0 011.5 0v2A2.25 2.25 0 0110.75 18h-5.5A2.25 2.25 0 013 15.75V4.25z"
                    clipRule="evenodd"
                  />
                  <path
                    fillRule="evenodd"
                    d="M6 10a.75.75 0 01.75-.75h9.546l-1.048-.943a.75.75 0 111.004-1.114l2.5 2.25a.75.75 0 010 1.114l-2.5 2.25a.75.75 0 11-1.004-1.114l1.048-.943H6.75A.75.75 0 016 10z"
                    clipRule="evenodd"
                  />
                </svg>
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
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
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [hasAccess, setHasAccess] = useState(false);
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
  const hasAccessRef = useRef<boolean>(false);

  useEffect(() => {
    hasAccessRef.current = hasAccess;
  }, [hasAccess]);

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

  // Load categories from backend with stale-while-revalidate
  const loadCategories = async () => {
    try {
      // Use stale-while-revalidate pattern - returns cached immediately, updates in background
      const fetchedCategories = await categoryService.fetchCategoriesWithRefresh(
        (updatedCategories) => setCategories(updatedCategories)
      );
      setCategories(fetchedCategories);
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
    loadCategories();
    checkInitialAuthStatus();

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
    const intervalId = setInterval(async () => {
      try {
        const authState = await getAuthState();
        if (!authState.token) return;

        await verifyToken(authState.token);
        const refreshed = await getAuthState();
        const nextHasAccess = !!refreshed.hasAccess;
        const wasEntitled = hasAccessRef.current;

        setIsAuthenticated(refreshed.isAuthenticated);
        setHasAccess(nextHasAccess);

        if (wasEntitled && !nextHasAccess) {
          setIsAddingSnippet(false);
          setIsEditingSnippet(false);
          toast({
            title: "Subscription required",
            description: "Your access changed. Choose a plan to continue.",
            variant: "destructive",
          });
          adapter.openUrl(`${config.baseUrl}/dashboard`);
        }
      } catch (error) {
        console.error("[LoadFast] Periodic entitlement verification failed:", error);
      }
    }, 60 * 1000);

    return () => clearInterval(intervalId);
  }, [toast]);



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

  const loadSnippets = async () => {
    try {
      // Use stale-while-revalidate pattern - returns cached immediately, updates in background
      const cachedSnippets = await snippetService.getSnippetsWithRefresh(
        (updatedSnippets) => setSnippets(updatedSnippets)
      );
      setSnippets(cachedSnippets);
    } catch (error) {
      console.error("Error loading snippets:", error);
    }
  };



  const checkInitialAuthStatus = async () => {
    try {
      let authState = await getAuthState();
      if (authState.token) {
        await verifyToken(authState.token);
        authState = await getAuthState();
      }
      setIsAuthenticated(authState.isAuthenticated);
      setHasAccess(!!authState.hasAccess);

      if (authState.isAuthenticated) {
        await loadSnippets();
        await loadCategories();
      }
    } catch (error) {
      console.error("[LoadFast] Error checking initial auth status:", error);
      setIsAuthenticated(false);
      setHasAccess(false);
    }
  };



  const handleAddClick = async () => {
    if (!isAuthenticated || !hasAccess) {
      const authState = await getAuthState();
      if (!authState.isAuthenticated) {
        console.log(
          "[LoadFast] User not authenticated, redirecting to pricing"
        );
        adapter.openUrl(`${config.baseUrl}/#pricing`);
      } else {
        handleWriteAccessBlocked();
      }
      return;
    }

    setIsAddingSnippet(true);
  };

  const openUpgradeFlow = () => {
    adapter.openUrl(`${config.baseUrl}/dashboard`);
  };

  const handleWriteAccessBlocked = () => {
    toast({
      title: "Subscription required",
      description: "Please choose a plan to continue editing snippets.",
      variant: "destructive",
    });
    openUpgradeFlow();
  };

  const handleOpenCategoryManager = () => {
    if (!isAuthenticated) {
      adapter.openUrl(`${config.baseUrl}/#pricing`);
      return;
    }
    if (!hasAccess) {
      handleWriteAccessBlocked();
      return;
    }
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
      if (isEntitlementRequiredError(error)) {
        handleWriteAccessBlocked();
      }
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
      if (isEntitlementRequiredError(error)) {
        handleWriteAccessBlocked();
      }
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
      if (isEntitlementRequiredError(error)) {
        handleWriteAccessBlocked();
      }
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
      if (isEntitlementRequiredError(error)) {
        handleWriteAccessBlocked();
      } else {
        alert("Error deleting snippet. Please try again.");
      }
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
                  isAuthenticated && hasAccess
                    ? "!bg-blue-500 !text-white hover:!bg-blue-600"
                    : "!bg-gray-300 dark:!bg-gray-600 !text-gray-400 cursor-not-allowed"
                )}
                onClick={handleAddClick}
                disabled={!isAuthenticated}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {isAuthenticated && hasAccess
                ? "Add new snippet"
                : "Subscribe to add snippets"}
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
              {isAuthenticated && hasAccess
                ? "Manage Categories"
                : "Subscribe to manage categories"}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <ButtonAccount
          onLoadSnippets={loadSnippets}
          onOpenSettings={() => setShowSettings(true)}
          onAuthStateChanged={checkInitialAuthStatus}
        />
      </div>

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
                      if (!hasAccess) {
                        handleWriteAccessBlocked();
                        return;
                      }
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

      {/* Bottom Stats and Dashboard Button */}
      <div className="px-4 py-2 border-t flex justify-between items-center">
        <button
          onClick={() =>
            adapter.openUrl(`${config.baseUrl}/dashboard`)
          }
          className="bg-blue-500 text-white px-2 py-1 rounded text-xs hover:bg-blue-600 flex items-center gap-1"
        >
          Dashboard
          <ExternalLink className="h-3 w-3" />
        </button>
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
        onEntitlementBlocked={handleWriteAccessBlocked}
      />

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
