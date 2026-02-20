"use client";

import * as React from "react";
import { useState, useEffect, useRef, useCallback } from "react";
import { Search, FileText, MessageSquare, Code, Bot, Star } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

// Search request item from LoadFast
interface SearchRequestItem {
  id: string;
  label: string;
  trigger: string | null;
  search_terms: string[];
  is_builtin: boolean;
}

interface SearchRequest {
  items: SearchRequestItem[];
  hint: string | null;
}

// Category icons mapping
const getCategoryIcon = (label: string) => {
  const lowerLabel = label.toLowerCase();
  if (lowerLabel.includes("template")) return <FileText className="h-4 w-4" />;
  if (lowerLabel.includes("message")) return <MessageSquare className="h-4 w-4" />;
  if (lowerLabel.includes("code")) return <Code className="h-4 w-4" />;
  if (lowerLabel.includes("ai") || lowerLabel.includes("prompt")) return <Bot className="h-4 w-4" />;
  return <FileText className="h-4 w-4" />;
};

export default function SearchMode() {
  const [items, setItems] = useState<SearchRequestItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Load search request on mount
  useEffect(() => {
    loadSearchRequest();
    // Focus the search input
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, []);

  const loadSearchRequest = async () => {
    try {
      const request = await invoke<SearchRequest | null>("get_search_request");
      if (request && request.items) {
        setItems(request.items);
        console.log("[SearchMode] Loaded", request.items.length, "items");
      }
    } catch (error) {
      console.error("[SearchMode] Failed to load search request:", error);
    } finally {
      setIsLoading(false);
    }
  };

  // Filter items based on search query
  const filteredItems = items.filter((item) => {
    if (!searchQuery.trim()) return true;

    const query = searchQuery.toLowerCase();
    const matchesLabel = item.label.toLowerCase().includes(query);
    const matchesTrigger = item.trigger?.toLowerCase().includes(query);
    const matchesSearchTerms = item.search_terms.some((term) =>
      term.toLowerCase().includes(query)
    );

    return matchesLabel || matchesTrigger || matchesSearchTerms;
  });

  // Handle item selection
  const handleSelect = useCallback(async (itemId: string | null) => {
    try {
      console.log("[SearchMode] Submitting selection:", itemId);
      await invoke("submit_search_selection", { selectedId: itemId });
      // Close the window after selection
      const window = getCurrentWindow();
      await window.close();
    } catch (error) {
      console.error("[SearchMode] Failed to submit selection:", error);
    }
  }, []);

  // Handle cancel (escape or click outside)
  const handleCancel = useCallback(async () => {
    await handleSelect(null);
  }, [handleSelect]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          setSelectedIndex((prev) =>
            Math.min(prev + 1, filteredItems.length - 1)
          );
          break;
        case "ArrowUp":
          e.preventDefault();
          setSelectedIndex((prev) => Math.max(prev - 1, 0));
          break;
        case "Enter":
          e.preventDefault();
          if (filteredItems[selectedIndex]) {
            handleSelect(filteredItems[selectedIndex].id);
          }
          break;
        case "Escape":
          e.preventDefault();
          handleCancel();
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [filteredItems, selectedIndex, handleSelect, handleCancel]);

  // Keep selected item in view
  useEffect(() => {
    if (listRef.current) {
      const selectedElement = listRef.current.children[selectedIndex] as HTMLElement;
      if (selectedElement) {
        selectedElement.scrollIntoView({ block: "nearest" });
      }
    }
  }, [selectedIndex]);

  // Reset selection when filter changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [searchQuery]);

  if (isLoading) {
    return (
      <div className="w-full h-screen bg-white flex items-center justify-center">
        <div className="text-gray-500">Loading...</div>
      </div>
    );
  }

  return (
    <div className="w-full h-screen bg-white flex flex-col">
      {/* Search Input */}
      <div className="p-3 border-b">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search snippets... (↑↓ to navigate, Enter to select, Esc to cancel)"
            className="w-full pl-9 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            autoFocus
          />
        </div>
      </div>

      {/* Results List */}
      <div ref={listRef} className="flex-1 overflow-y-auto">
        {filteredItems.length === 0 ? (
          <div className="p-4 text-center text-gray-500">
            {items.length === 0 ? "No snippets available" : "No matching snippets"}
          </div>
        ) : (
          filteredItems.map((item, index) => (
            <div
              key={item.id}
              className={`px-4 py-3 cursor-pointer border-b transition-colors ${
                index === selectedIndex
                  ? "bg-blue-500 text-white"
                  : "hover:bg-gray-50"
              }`}
              onClick={() => handleSelect(item.id)}
              onMouseEnter={() => setSelectedIndex(index)}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`flex-shrink-0 ${
                    index === selectedIndex ? "text-white" : "text-gray-500"
                  }`}
                >
                  {getCategoryIcon(item.label)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{item.label}</div>
                  {item.trigger && (
                    <div
                      className={`text-xs ${
                        index === selectedIndex ? "text-white/70" : "text-gray-400"
                      }`}
                    >
                      {item.trigger}
                    </div>
                  )}
                </div>
                {item.trigger && (
                  <div
                    className={`text-xs px-2 py-0.5 rounded-full flex-shrink-0 ${
                      index === selectedIndex
                        ? "bg-white/20 text-white"
                        : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    {item.trigger}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-2 border-t text-xs text-gray-500 flex justify-between">
        <span>{filteredItems.length} snippet{filteredItems.length !== 1 ? "s" : ""}</span>
        <span>
          <kbd className="px-1 py-0.5 bg-gray-100 border rounded text-xs">↑↓</kbd> navigate
          {" • "}
          <kbd className="px-1 py-0.5 bg-gray-100 border rounded text-xs">Enter</kbd> select
          {" • "}
          <kbd className="px-1 py-0.5 bg-gray-100 border rounded text-xs">Esc</kbd> cancel
        </span>
      </div>
    </div>
  );
}
