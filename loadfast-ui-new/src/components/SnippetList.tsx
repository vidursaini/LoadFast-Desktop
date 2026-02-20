import * as React from "react";
import { ScrollArea } from "./ui/scroll-area";
import { Snippet } from "../types";
import { cn } from "../lib/utils";
import DOMPurify from "dompurify";

interface Props {
  snippets: Snippet[];
  selectedSnippet: Snippet | null;
  setSelectedSnippet: (snippet: Snippet) => void;
  categoryColors: Record<string, string>;
}

const SnippetList: React.FC<Props> = ({
  snippets,
  selectedSnippet,
  setSelectedSnippet,
  categoryColors,
}) => {
  // Replace this in SnippetList.tsx
  const getPreviewText = (content: string) => {
    const div = document.createElement("div");
    // Use DOMPurify to sanitize the HTML
    div.innerHTML = DOMPurify.sanitize(content);
    // Get text content and clean it up
    const text = (div.textContent || div.innerText || "")
      .replace(/\s+/g, " ")
      .trim();
    // Add ellipsis if text is longer than 50 characters
    return text.length > 50 ? text.substring(0, 50) + "..." : text;
  };

  return (
    <ScrollArea className="h-[500px] w-1/3 rounded-md border bg-white/80">
      <div className="p-4">
        <div className="space-y-2">
          {snippets.map((snippet) => {
            const isSelected = selectedSnippet?.id === snippet.id;
            return (
              <div
                key={snippet.id}
                className={cn(
                  "p-3 rounded-lg cursor-pointer hover:bg-gray-100",
                  isSelected && "bg-gray-100"
                )}
                onClick={() => setSelectedSnippet(snippet)}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "w-2 h-2 rounded-full",
                      categoryColors[snippet.category]
                    )}
                  ></span>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">{snippet.trigger}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {getPreviewText(snippet.content)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ScrollArea>
  );
};

export default SnippetList;
