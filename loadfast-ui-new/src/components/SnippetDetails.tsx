// src/components/SnippetDetails.tsx

import * as React from "react";
import { ScrollArea } from "./ui/scroll-area";
import { Snippet } from "../types";
import { cn } from "../lib/utils";
import { sanitizeHtml } from "../utils/htmlUtils";

interface Props {
  snippet: Snippet | null;
  categoryColors: Record<string, string>;
}

const SnippetDetails: React.FC<Props> = ({ snippet, categoryColors }) => {
  return (
    <div className="w-2/3 bg-white/80">
      <ScrollArea className="h-full">
        <div className="p-4">
          {snippet ? (
            <>
              <h3 className="text-lg font-semibold mb-2 flex items-center">
                <span
                  className={cn(
                    "w-2 h-2 rounded-full mr-2",
                    categoryColors[snippet.category]
                  )}
                ></span>
                {snippet.trigger}
              </h3>
              <div
                className="prose prose-sm bg-white p-4 rounded-lg shadow-inner"
                dangerouslySetInnerHTML={{
                  __html: sanitizeHtml(snippet.content),
                }}
              />
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-muted-foreground">
              Select a snippet to view its content
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
};

export default SnippetDetails;
