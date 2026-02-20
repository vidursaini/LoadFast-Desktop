import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertionResult } from "../types/insertionResult";
import { InsertOptions } from "../formatting/types/FormattingTypes";
import { CURSOR_MARKER } from "../../utils/cursorUtils";

export class ChatGptHandler extends BaseHandler {
  private static instance: ChatGptHandler | null = null;
  private observer: MutationObserver | null = null;
  private buffer: string = "";
  private isProcessing: boolean = false;
  private boundHandleKeydown: (event: KeyboardEvent) => void;
  private boundHandleInput: (event: Event) => void;
  private _isInitialized: boolean = false;

  constructor() {
    const chatGptCapabilities: Partial<EditorCapabilities> = {
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: false,
      requiresFocus: true,
      requiresDelay: false,
      customEvents: ["input", "change"],
      preventDefaultEvents: [],
      hasCustomPaste: false,
      supportsHTML: true,
    };
    super(chatGptCapabilities as EditorCapabilities);

    // Set data-handler attribute if not already set
    if (!document.documentElement.getAttribute("data-handler")) {
      document.documentElement.setAttribute("data-handler", "chatGpt");
      console.log("[LoadFast] Set handler to chatGpt");
    }

    this.boundHandleKeydown = this.handleKeyDown.bind(this);
    this.boundHandleInput = this.handleInput.bind(this);
  }

  public static getInstance(): ChatGptHandler {
    if (!ChatGptHandler.instance) {
      ChatGptHandler.instance = new ChatGptHandler();
    }
    return ChatGptHandler.instance;
  }

  public initialize(): boolean {
    if (this._isInitialized) {
      console.log("[LoadFast] ChatGptHandler already initialized");
      return true;
    }

    try {
      console.log("[LoadFast] Initializing ChatGptHandler...");

      // Add global event listeners with capture
      document.addEventListener("keydown", this.boundHandleKeydown, {
        capture: true,
        passive: false,
      });
      document.addEventListener("input", this.boundHandleInput, {
        capture: true,
        passive: false,
      });

      // Add observer for dynamic editor detection
      this.observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (mutation.type === "childList") {
            mutation.addedNodes.forEach((node) => {
              if (node instanceof HTMLElement) {
                if (this.isValidEditor(node)) {
                  console.log("[LoadFast] Found editor in mutation:", node);
                }
              }
            });
          }
        });
      });

      // Observe body for editor elements
      this.observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["contenteditable", "class", "role"],
      });

      this._isInitialized = true;
      console.log("[LoadFast] ChatGptHandler initialized successfully");
      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing ChatGptHandler:", error);
      this._isInitialized = false;
      return false;
    }
  }

  private isValidEditor(element: HTMLElement): boolean {
    // Check if we're on a ChatGPT platform
    const hostname = window.location.hostname;
    const isChatGpt =
      hostname.includes("chat.openai.com") || hostname.includes("chatgpt.com");

    if (!isChatGpt) return false;

    // Check for contenteditable elements or textboxes
    return (
      element.hasAttribute("contenteditable") ||
      element.getAttribute("role") === "textbox"
    );
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;

    if (!this.isValidEditor(target)) {
      return;
    }

    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      this.buffer += event.key;
      console.log("[LoadFast] Buffer updated:", this.buffer);
      void this.checkTriggers(target);
    } else if (event.key === "Backspace") {
      this.buffer = this.buffer.slice(0, -1);
    } else if (
      event.key === " " ||
      event.key === "Enter" ||
      this.buffer.length > 30
    ) {
      this.buffer = "";
    }
  }

  private handleInput(event: Event): void {
    const target = event.target as HTMLElement;
    if (!this.isValidEditor(target)) {
      return;
    }
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    if (this.isProcessing) {
      console.log("[LoadFast] Already checking triggers, skipping");
      return;
    }

    try {
      this.isProcessing = true;
      console.log("[LoadFast] Checking triggers with buffer:", this.buffer);

      const snippets = await this.getSnippets();

      for (const snippet of snippets) {
        if (this.buffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] Trigger matched:", {
            trigger: snippet.trigger,
            content: snippet.content,
          });

          const deleteSuccess = await this.deleteTriggerWord(
            element,
            snippet.trigger
          );
          console.log("[LoadFast] Trigger deletion result:", deleteSuccess);

          if (deleteSuccess) {
            const hasHTMLTags = /<[a-z][\s\S]*>/i.test(snippet.content);

            const insertResult = await this.insertText(
              element,
              snippet.content,
              {
                format: hasHTMLTags ? "html" : "plainText",
              }
            );

            console.log("[LoadFast] Insertion result:", insertResult);
          }

          this.buffer = "";
          break;
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error in checkTriggers:", error);
    } finally {
      this.isProcessing = false;
    }
  }

  private async deleteTriggerWord(
    element: HTMLElement,
    trigger: string
  ): Promise<boolean> {
    try {
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) {
        console.log("[LoadFast] No selection found");
        return false;
      }

      const range = selection.getRangeAt(0);
      const deleteRange = document.createRange();
      deleteRange.setStart(
        range.startContainer,
        Math.max(0, range.startOffset - trigger.length)
      );
      deleteRange.setEnd(range.startContainer, range.startOffset);

      // Dispatch beforeinput for deletion
      element.dispatchEvent(
        new InputEvent("beforeinput", {
          inputType: "deleteContentBackward",
          bubbles: true,
          cancelable: true,
        })
      );

      deleteRange.deleteContents();

      // Dispatch input for deletion
      element.dispatchEvent(
        new InputEvent("input", {
          inputType: "deleteContentBackward",
          bubbles: true,
          cancelable: true,
        })
      );

      return true;
    } catch (error) {
      console.error("[LoadFast] Error deleting trigger:", error);
      return false;
    }
  }

  private forceFocusForChatGpt(element: HTMLElement): void {
    console.log("[LoadFast] Starting focused ChatGPT focus approach");

    // Find the actual ProseMirror editor element - this is crucial
    const proseMirrorEditor = document.querySelector(
      '.ProseMirror[contenteditable="true"]'
    ) as HTMLElement;
    const textArea = document.querySelector(
      'textarea[data-virtualkeyboard="true"]'
    ) as HTMLElement;
    const focusTarget = proseMirrorEditor || element;

    // First focus attempt on correct element
    if (proseMirrorEditor) {
      console.log("[LoadFast] Found ProseMirror editor, focusing directly");
      proseMirrorEditor.focus();

      // Try to make it visible if hidden
      if (proseMirrorEditor.style.display === "none") {
        proseMirrorEditor.style.display = "block";
      }
    }

    if (textArea) {
      console.log("[LoadFast] Found textarea element, focusing");
      textArea.focus();
    }

    // Focus element and parents
    focusTarget.focus();

    // Find parent elements to focus
    const chatGptForm = element.closest("form");
    const chatGptWrapper =
      element.closest('[data-testid="chat-composer-suggestions"]') ||
      element.closest('[role="presentation"]');

    if (chatGptForm) {
      console.log("[LoadFast] Found ChatGPT form parent, focusing");
      chatGptForm.dispatchEvent(new Event("focus", { bubbles: true }));
    }

    if (chatGptWrapper) {
      console.log("[LoadFast] Found ChatGPT wrapper, focusing");
      chatGptWrapper.dispatchEvent(new Event("focus", { bubbles: true }));
    }

    // Insert and remove a zero-width space to trigger editor updates
    try {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        const hiddenChar = "\u200B"; // Zero-width space
        document.execCommand("insertText", false, hiddenChar);
        document.execCommand("delete", false);
      }
    } catch (e) {
      console.error("[LoadFast] Zero-width space insertion failed:", e);
    }

    // Set up a single MutationObserver for DOM changes that might affect focus
    try {
      const observer = new MutationObserver((mutations) => {
        const relevantMutation = mutations.some(
          (m) =>
            m.type === "childList" ||
            (m.type === "attributes" &&
              (m.target === focusTarget || m.target === proseMirrorEditor))
        );

        if (relevantMutation) {
          console.log("[LoadFast] ChatGPT DOM change detected, focusing once");

          // Find the editor again
          const currentEditor = document.querySelector(
            '.ProseMirror[contenteditable="true"]'
          ) as HTMLElement;
          const currentTarget = currentEditor || focusTarget;

          // Focus only once per relevant mutation batch
          currentTarget.focus();
        }
      });

      // Observe the element and its parents
      observer.observe(focusTarget, {
        childList: true,
        attributes: true,
        characterData: true,
        subtree: true,
      });

      // Auto-disconnect after a reasonable time
      setTimeout(() => observer.disconnect(), 1000);
    } catch (e) {
      console.error("[LoadFast] Failed to set up mutation observer:", e);
    }
  }

  public async insertText(
    element: HTMLElement,
    text: string,
    options?: { format?: string }
  ): Promise<InsertionResult> {
    try {
      // Initial focus before any processing
      this.forceFocusForChatGpt(element);

      // Process cursor markers
      const {
        processedText,
        hasCursorMarker,
        cursorPosition,
        paragraphWithCursor,
      } = this.processCursorInContent(
        element,
        text,
        options
          ? {
              ...options,
              format: options.format as
                | "html"
                | "plainText"
                | "lexical"
                | "markdown",
            }
          : undefined
      );

      // Use the processed text for insertion
      const contentToInsert = processedText;

      console.log("[LoadFast] ChatGPT cursor info from processing:", {
        hasCursorMarker,
        cursorPosition,
        paragraphWithCursor,
      });

      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) {
        throw new Error("No selection found");
      }

      const range = selection.getRangeAt(0);
      range.deleteContents();

      const hasHTMLTags = /<[a-z][\s\S]*>/i.test(contentToInsert);
      const format = options?.format || (hasHTMLTags ? "html" : "plainText");

      console.log("[LoadFast] Inserting text in ChatGpt:", {
        format,
        textLength: contentToInsert.length,
        hasCursorMarker,
        cursorPosition,
      });

      // Handle different formatting
      if (format === "html") {
        // Split text into paragraphs, preserving original structure
        const paragraphs = contentToInsert
          .split(/<\/p>\s*<p[^>]*>/)
          .map((p) => p.replace(/<p[^>]*>|<\/p>/g, ""))
          .map((p) => p.replace(/<[^>]*>/g, ""))
          .filter((p) => p.trim());

        console.log(
          "[LoadFast] Processing paragraphs for ChatGPT editor:",
          paragraphs
        );

        // Store inserted nodes for later cursor positioning
        const insertedNodes: Node[] = [];
        const cursorTargetNode: { node: Node | null; offset: number } = {
          node: null,
          offset: 0,
        };

        // ProseMirror-specific handling - get reference to ProseMirror root
        const proseMirrorEditor = document.querySelector(
          '.ProseMirror[contenteditable="true"]'
        ) as HTMLElement;
        const isFocusedOnEmpty =
          proseMirrorEditor &&
          proseMirrorEditor.querySelector(".placeholder") !== null;

        // Clear any placeholder before inserting
        if (isFocusedOnEmpty && proseMirrorEditor) {
          // Empty the editor first
          while (proseMirrorEditor.firstChild) {
            proseMirrorEditor.removeChild(proseMirrorEditor.firstChild);
          }
        }

        // Insert all paragraphs at once with proper structure
        paragraphs.forEach((paragraph, index) => {
          if (paragraph.trim()) {
            // Create a paragraph element rather than inserting text nodes directly
            const p = document.createElement("p");
            const textNode = document.createTextNode(paragraph);
            p.appendChild(textNode);

            // Check if this is the paragraph where the cursor should be
            if (hasCursorMarker && paragraphWithCursor === index) {
              cursorTargetNode.node = textNode;

              // Calculate accurate cursor position in plaintext
              // For first paragraph, we need special handling
              if (index === 0) {
                // Extract actual plaintext position by analyzing original HTML
                const originalHtml = text; // Original HTML with cursor marker
                const cursorInPlainText =
                  this.calculateCursorPositionFromHtml(originalHtml);

                // If we got a valid cursor position
                if (cursorInPlainText !== -1) {
                  // Adjust for paragraph content
                  const cursorPositionInParagraph = Math.min(
                    cursorInPlainText,
                    paragraph.length
                  );
                  cursorTargetNode.offset = cursorPositionInParagraph;

                  console.log(
                    "[LoadFast] Adjusted cursor position in first paragraph:",
                    {
                      originalHtml,
                      paragraphText: paragraph,
                      cursorInPlainText,
                      finalPosition: cursorPositionInParagraph,
                    }
                  );
                } else {
                  // Fallback to best guess if analysis failed
                  // Find where double space might indicate cursor position
                  const doubleSpaceIndex = paragraph.indexOf("  ");
                  if (doubleSpaceIndex !== -1) {
                    // Position cursor at the first space of double space
                    cursorTargetNode.offset = doubleSpaceIndex + 1;
                  } else {
                    // Use paragraph middle as last resort
                    cursorTargetNode.offset = Math.floor(paragraph.length / 2);
                  }
                }
              } else {
                // For other paragraphs, use entire text before cursor
                cursorTargetNode.offset = paragraph.length;
              }
            }

            // Insert the paragraph directly into the DOM
            if (proseMirrorEditor) {
              proseMirrorEditor.appendChild(p);
              insertedNodes.push(p);
            } else {
              // Fallback to range-based insertion
              range.insertNode(p);
              insertedNodes.push(p);
              range.collapse(false);
            }
          }
        });

        // Direct cursor positioning using the exact node and offset we tracked
        if (hasCursorMarker && cursorTargetNode.node) {
          try {
            console.log(
              "[LoadFast] Direct cursor positioning in ProseMirror:",
              {
                nodeType: cursorTargetNode.node.nodeType,
                nodeContent: cursorTargetNode.node.textContent,
                offset: cursorTargetNode.offset,
              }
            );

            // Apply the cursor positioning immediately
            const range = document.createRange();
            range.setStart(cursorTargetNode.node, cursorTargetNode.offset);
            range.setEnd(cursorTargetNode.node, cursorTargetNode.offset);

            // Clear current selection
            selection.removeAllRanges();
            selection.addRange(range);
          } catch (error) {
            console.error("[LoadFast] Error positioning cursor:", error);

            // Try fallback to paragraph-based positioning once
            this.tryParagraphBasedPositioning(
              element,
              insertedNodes,
              paragraphWithCursor,
              selection
            );
          }
        }
        // Special direct cursor positioning for paragraphs as fallback
        else if (
          hasCursorMarker &&
          paragraphWithCursor !== undefined &&
          paragraphWithCursor >= 0 &&
          paragraphWithCursor < paragraphs.length
        ) {
          this.tryParagraphBasedPositioning(
            element,
            insertedNodes,
            paragraphWithCursor,
            selection
          );
        }
      } else {
        // Plain text insertion with preserved line breaks
        const lines = contentToInsert.split(/\r?\n/);
        let totalLength = 0;
        let cursorPosLine = -1;
        let cursorPosInLine = -1;

        // Find which line contains the cursor position
        if (hasCursorMarker && cursorPosition >= 0) {
          for (let i = 0; i < lines.length; i++) {
            if (
              totalLength <= cursorPosition &&
              cursorPosition <= totalLength + lines[i].length
            ) {
              cursorPosLine = i;
              cursorPosInLine = cursorPosition - totalLength;
              break;
            }
            totalLength += lines[i].length + 1; // +1 for the newline
          }
        }

        // Store inserted nodes for cursor positioning
        const insertedNodes: Node[] = [];

        lines.forEach((line, index) => {
          if (line.trim()) {
            const textNode = document.createTextNode(line);
            range.insertNode(textNode);
            insertedNodes.push(textNode);
            range.collapse(false);
          }

          // Add line breaks between non-empty lines
          if (index < lines.length - 1) {
            const br = document.createElement("br");
            range.insertNode(br);
            insertedNodes.push(br);
            range.collapse(false);
          }
        });

        // Position cursor in plain text
        if (hasCursorMarker && cursorPosLine >= 0 && cursorPosInLine >= 0) {
          // Try direct positioning in the specific text node once
          try {
            const targetTextNode = insertedNodes[cursorPosLine * 2]; // Account for BR nodes

            if (targetTextNode && targetTextNode.nodeType === Node.TEXT_NODE) {
              const range = document.createRange();
              range.setStart(
                targetTextNode,
                Math.min(
                  cursorPosInLine,
                  (targetTextNode.textContent || "").length
                )
              );
              range.setEnd(
                targetTextNode,
                Math.min(
                  cursorPosInLine,
                  (targetTextNode.textContent || "").length
                )
              );

              // Clear any existing selections first
              selection.removeAllRanges();

              // Add our range
              selection.addRange(range);

              console.log("[LoadFast] Positioned cursor in plain text line:", {
                line: cursorPosLine,
                position: cursorPosInLine,
                text: targetTextNode.textContent,
              });
            } else {
              // Fall back to standard positioning once
              this.positionCursorAfterInsertion(element, cursorPosition, false);
            }
          } catch (error) {
            console.error(
              "[LoadFast] Plain text cursor positioning error:",
              error
            );
            // Fall back to standard positioning once
            this.positionCursorAfterInsertion(element, cursorPosition, false);
          }
        } else if (hasCursorMarker && cursorPosition >= 0) {
          // Fall back to standard positioning once
          console.log(
            "[LoadFast] Using standard cursor positioning for plain text at:",
            cursorPosition
          );
          this.positionCursorAfterInsertion(element, cursorPosition, false);
        } else {
          // Set cursor at the end
          range.collapse(false);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }

      // Dispatch events once
      element.dispatchEvent(new InputEvent("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));

      return {
        success: true,
        method: format === "html" ? "chatgpt-html" : "chatgpt-text",
      };
    } catch (error) {
      console.error("[LoadFast] Error inserting text:", error);
      return {
        success: false,
        method: "chatgpt",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  public cleanup(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    // Remove event listeners
    document.removeEventListener("keydown", this.boundHandleKeydown, true);
    document.removeEventListener("input", this.boundHandleInput, true);

    // Reset state
    this.buffer = "";
    this.isProcessing = false;
    this._isInitialized = false;

    // Remove data-handler attribute if it's set to chatGpt
    if (document.documentElement.getAttribute("data-handler") === "chatGpt") {
      document.documentElement.removeAttribute("data-handler");
    }

    super.cleanup();
  }

  public isHandlerInitialized(): boolean {
    return this._isInitialized;
  }

  private tryParagraphBasedPositioning(
    element: HTMLElement,
    insertedNodes: Node[],
    paragraphWithCursor: number | undefined,
    selection: Selection
  ): void {
    try {
      // Find the paragraph that would have contained the cursor marker
      if (
        paragraphWithCursor !== undefined &&
        paragraphWithCursor >= 0 &&
        paragraphWithCursor < insertedNodes.length
      ) {
        let targetParagraphNode = insertedNodes[paragraphWithCursor];

        // If it's a paragraph, get the text node inside it
        if (targetParagraphNode.nodeType === Node.ELEMENT_NODE) {
          // Find the text node in the paragraph
          for (let i = 0; i < targetParagraphNode.childNodes.length; i++) {
            if (targetParagraphNode.childNodes[i].nodeType === Node.TEXT_NODE) {
              targetParagraphNode = targetParagraphNode.childNodes[i];
              break;
            }
          }
        }

        if (targetParagraphNode.nodeType === Node.TEXT_NODE) {
          const textContent = targetParagraphNode.textContent || "";

          // Create and set up the range at end of text
          const range = document.createRange();
          range.setStart(targetParagraphNode, textContent.length);
          range.setEnd(targetParagraphNode, textContent.length);

          console.log("[LoadFast] ChatGPT paragraph-based positioning:", {
            paragraphIndex: paragraphWithCursor,
            content: textContent,
            position: textContent.length,
          });

          // Clear any existing selections first
          selection.removeAllRanges();

          // Add our range
          selection.addRange(range);
        }
      }
    } catch (cursorError) {
      console.error(
        "[LoadFast] ChatGPT cursor positioning error:",
        cursorError
      );
    }
  }

  /**
   * Analyzes HTML content to determine cursor position in plaintext
   * This handles special cases like HTML spans containing the cursor marker
   */
  private calculateCursorPositionFromHtml(html: string): number {
    try {
      // If there's no cursor marker, return -1
      if (!html.includes(CURSOR_MARKER)) {
        return -1;
      }

      // Check for the common pattern in your example
      // Where cursor marker is inside a span with class="cursor-marker"
      const spanPattern =
        /<span[^>]*class="cursor-marker"[^>]*>[^<]*{cursor}[^<]*<\/span>/i;
      const hasSpanWithCursor = spanPattern.test(html);

      // Create temporary div to parse HTML
      const tempDiv = document.createElement("div");

      // First, replace the cursor marker with a unique placeholder
      // that won't be affected by HTML processing
      const CURSOR_PLACEHOLDER = "§§CURSOR§§";
      let modifiedHtml = html.replace(CURSOR_MARKER, CURSOR_PLACEHOLDER);

      // If the cursor is in a span, we need special handling
      if (hasSpanWithCursor) {
        // Extract the text content around the cursor
        // by replacing the entire span with our placeholder
        modifiedHtml = modifiedHtml.replace(
          /<span[^>]*class="cursor-marker"[^>]*>[^<]*§§CURSOR§§[^<]*<\/span>/i,
          CURSOR_PLACEHOLDER
        );
      }

      // Remove all HTML tag attributes to simplify parsing
      // but preserve tag structure
      modifiedHtml = modifiedHtml.replace(
        /<([a-z][a-z0-9]*)\s+[^>]*>/gi,
        "<$1>"
      );

      // Load the modified HTML into the temporary div
      tempDiv.innerHTML = modifiedHtml;

      // Get the text content (with our placeholder)
      const plainText = tempDiv.textContent || "";

      // Find the placeholder position
      const cursorPos = plainText.indexOf(CURSOR_PLACEHOLDER);

      // If the placeholder was lost, try fallback approach
      if (cursorPos === -1) {
        // Check if there's a double space that might indicate cursor position
        const doubleSpaceIndex = plainText.indexOf("  ");
        if (doubleSpaceIndex !== -1) {
          return doubleSpaceIndex + 1; // Position at the first space
        }

        // If we're dealing with HTML that has spans
        if (html.includes("<span")) {
          // Extract all text content without tags
          const strippedContent = html.replace(/<[^>]*>/g, "");
          // Find cursor position in stripped content
          const cursorPosInStripped = strippedContent.indexOf(CURSOR_MARKER);
          if (cursorPosInStripped !== -1) {
            return cursorPosInStripped;
          }
        }

        return -1;
      }

      console.log("[LoadFast] Calculated cursor position in HTML:", {
        originalHtml: html,
        plainText,
        cursorPlaceholder: CURSOR_PLACEHOLDER,
        cursorPos,
      });

      // Return position without the placeholder's length
      return cursorPos;
    } catch (error) {
      console.error(
        "[LoadFast] Error calculating cursor position from HTML:",
        error
      );
      return -1;
    }
  }

  /**
   * Positions the cursor after text insertion without excessive focus attempts
   */
  protected positionCursorAfterInsertion(
    element: HTMLElement,
    position: number,
    skipRefocus: boolean = true
  ): void {
    try {
      const selection = window.getSelection();
      if (!selection) return;

      // Try to find all text nodes in the editor
      const textNodes: Node[] = [];
      const walker = document.createTreeWalker(
        element,
        NodeFilter.SHOW_TEXT,
        null
      );

      let node;
      while ((node = walker.nextNode())) {
        textNodes.push(node);
      }

      if (textNodes.length === 0) return;

      // Simple approach: try to position at the given character offset
      // across all text nodes
      let currentPos = 0;
      for (const node of textNodes) {
        const nodeLength = (node.textContent || "").length;

        if (currentPos <= position && position <= currentPos + nodeLength) {
          // We found the node containing our desired position
          const nodeOffset = position - currentPos;

          // Create a range at the calculated position
          const range = document.createRange();
          range.setStart(node, nodeOffset);
          range.setEnd(node, nodeOffset);

          // Apply the selection
          selection.removeAllRanges();
          selection.addRange(range);

          console.log("[LoadFast] Positioned cursor via text nodes:", {
            node: node.textContent,
            offset: nodeOffset,
            totalPosition: position,
          });

          break;
        }

        currentPos += nodeLength;
      }
    } catch (error) {
      console.error("[LoadFast] Error in positionCursorAfterInsertion:", error);
    }
  }

  async getSnippets() {
    try {
      const result = await chrome.storage.local.get(["snippets"]);
      return result.snippets || [];
    } catch (error) {
      console.error("[LoadFast] Error getting snippets:", error);
      return [];
    }
  }
}
