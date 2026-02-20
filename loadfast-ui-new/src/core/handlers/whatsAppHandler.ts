import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { getSiteConfig } from "../../config/siteConfig";
import { SiteConfig } from "../../config/siteConfig";
import { InsertionResult } from "../formatting/types/FormattingTypes";

export class WhatsAppHandler extends BaseHandler {
  protected config: SiteConfig;
  protected selectors: string[];
  private static instance: WhatsAppHandler | null = null;
  private _isInitialized: boolean = false;
  private triggerBuffer: string = "";
  private isProcessing: boolean = false;
  private handleKeyDown: ((event: KeyboardEvent) => void) | null = null;
  private handleInput: ((event: Event) => void) | null = null;
  private lastActionTime: number = 0;
  private readonly debounceTime = 200; // ms
  private lastActiveParagraph: HTMLElement | null = null; // Store the last active paragraph

  // Selectors based on new DOM structure inspection
  public static readonly SELECTORS = {
    EDITOR: [
      // Main contenteditable element
      'div[role="textbox"][data-lexical-editor="true"]',
      // Fallbacks
      "div.x1hx0egp.x6ikm8r.x1odjw0f.x1k6rcq7.x6prxxf",
      'div[contenteditable="true"][aria-label="Type a message"]',
      "div.selectable-text.copyable-text",
    ],
    PARAGRAPH: ["p.selectable-text.copyable-text"],
    CONTAINER: ["div.lexical-rich-text-input", "div.copyable-area"],
  };

  private constructor() {
    const whatsAppCapabilities: EditorCapabilities = {
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: true,
      requiresFocus: true,
      requiresDelay: false,
      customEvents: ["input", "change"],
      preventDefaultEvents: ["keydown"],
      hasCustomPaste: true,
    };

    super(whatsAppCapabilities);
    this.config = getSiteConfig(window.location.hostname);
    this.selectors = WhatsAppHandler.SELECTORS.EDITOR;
  }

  public static getInstance(): WhatsAppHandler {
    if (!WhatsAppHandler.instance) {
      WhatsAppHandler.instance = new WhatsAppHandler();
    }
    return WhatsAppHandler.instance;
  }

  public initialize(): boolean {
    if (this._isInitialized) {
      console.log("[LoadFast] WhatsAppHandler already initialized");
      return true;
    }

    try {
      const hostname = window.location.hostname.toLowerCase();
      if (!hostname.includes("web.whatsapp.com")) {
        console.log("[LoadFast] Not on WhatsApp Web, skipping WhatsAppHandler");
        return false;
      }

      console.log("[LoadFast] Initializing WhatsAppHandler");

      // Setup keyboard listener first
      this.setupKeyboardListener();

      // Initial check first
      const editors = document.querySelectorAll(this.selectors.join(", "));
      if (editors.length > 0) {
        console.log("[LoadFast] Found WhatsApp editors:", editors.length);
        this._isInitialized = true;
        return true;
      }

      // Only set up observer if no editors found initially
      const observer = new MutationObserver((mutations, obs) => {
        const editors = document.querySelectorAll(this.selectors.join(", "));
        if (editors.length > 0) {
          console.log("[LoadFast] Found WhatsApp editors:", editors.length);
          this._isInitialized = true;
          obs.disconnect();
        }
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true,
      });

      return this._isInitialized;
    } catch (error) {
      console.error("[LoadFast] Error initializing WhatsAppHandler:", error);
      this._isInitialized = false;
      return false;
    }
  }

  // clean up method
  public cleanup(): void {
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown, true);
      this.handleKeyDown = null;
    }

    // Remove input event listener for WhatsApp
    if (this.handleInput) {
      document.removeEventListener("input", this.handleInput, true);
      this.handleInput = null;
    }

    this._isInitialized = false;
    this.triggerBuffer = "";
    this.isProcessing = false;
    this.lastActionTime = 0;
    this.lastActiveParagraph = null; // Clear the stored paragraph

    console.log("[LoadFast] WhatsAppHandler cleaned up");
  }

  private setupKeyboardListener() {
    // Remove any existing listener first
    this.cleanup();

    this.handleKeyDown = async (event: KeyboardEvent) => {
      const activeElement = document.activeElement;

      // Only proceed if we're in a WhatsApp editor
      if (!this.isWhatsAppEditor(activeElement as HTMLElement)) return;

      console.log(
        "[LoadFast] WhatsApp keydown event:",
        event.key,
        "Current buffer:",
        this.triggerBuffer
      );

      if (event.key.length === 1 || event.key === ".") {
        this.triggerBuffer += event.key;
        console.log("[LoadFast] Buffer updated:", this.triggerBuffer);
        await this.checkTriggers(activeElement as HTMLElement);
      } else if (event.key === "Backspace" || event.key === "Delete") {
        // Remove last character from buffer on deletion
        this.triggerBuffer = this.triggerBuffer.slice(0, -1);
        console.log(
          "[LoadFast] Buffer updated after deletion:",
          this.triggerBuffer
        );
      } else if (
        event.key === " " ||
        event.key === "Enter" ||
        this.triggerBuffer.length > 30
      ) {
        this.triggerBuffer = "";
        console.log("[LoadFast] Buffer cleared");
      }
    };

    document.addEventListener("keydown", this.handleKeyDown, true);

    // WhatsApp also needs input event handling for paste operations
    this.handleInput = (event: Event) => {
      const element = event.target as HTMLElement;
      if (this.isWhatsAppEditor(element)) {
        // Skip processing if we're in the middle of snippet insertion
        if (this.isProcessing) {
          return;
        }

        const lastValue = this.triggerBuffer;

        // Get text from the element - try different methods to get content
        let editorText = "";

        // First try to get paragraph text
        const paragraphs = element.querySelectorAll(
          WhatsAppHandler.SELECTORS.PARAGRAPH.join(", ")
        );
        if (paragraphs.length > 0) {
          for (const p of Array.from(paragraphs)) {
            editorText += p.textContent || "";
          }
        } else {
          // Use the element's own text
          editorText = element.textContent || "";
        }

        // Keep last 30 chars of content in buffer, trimming leading/trailing whitespace
        // but preserving internal spaces
        this.triggerBuffer = editorText.trim().slice(-30);

        // Only process if buffer changed and not empty
        if (this.triggerBuffer !== lastValue && this.triggerBuffer !== "") {
          console.log(
            "[LoadFast] Buffer updated from input:",
            this.triggerBuffer
          );
          console.log("[LoadFast] Input stream:", editorText);

          // Only check triggers if not debounced
          if (!this.isDebounced()) {
            this.checkTriggers(element);
          }
        }
      }
    };

    document.addEventListener("input", this.handleInput, true);

    console.log("[LoadFast] Set up WhatsApp keyboard listener");
  }

  private isWhatsAppEditor(element: HTMLElement | null): boolean {
    if (!element) return false;

    // Check direct match
    const isMatch = element.matches(this.selectors.join(","));

    if (isMatch) {
      console.log("[LoadFast] Found WhatsApp editor (direct match):", {
        element: element.tagName,
        class: element.className,
        role: element.getAttribute("role"),
      });
      return true;
    }

    // Also check for the paragraph element inside editor
    const isParagraph = element.matches(
      WhatsAppHandler.SELECTORS.PARAGRAPH.join(",")
    );
    if (isParagraph) {
      console.log("[LoadFast] Found WhatsApp editor (paragraph):", {
        element: element.tagName,
        class: element.className,
      });
      return true;
    }

    // Check if element is inside editor container
    const container = element.closest(
      WhatsAppHandler.SELECTORS.CONTAINER.join(",")
    );
    if (container) {
      console.log("[LoadFast] Found WhatsApp editor (container):", {
        element: element.tagName,
        container: container.className,
      });
      return true;
    }

    return false;
  }

  /**
   * Find the actual editable element in WhatsApp's complex DOM structure
   */
  private findEditableElement(element: HTMLElement): HTMLElement | null {
    // If the element is already the editable div, return it
    if (element.matches(this.selectors.join(","))) {
      return element;
    }

    // If it's a paragraph, get its parent editor
    if (element.matches(WhatsAppHandler.SELECTORS.PARAGRAPH.join(","))) {
      const parent = element.closest(this.selectors.join(","));
      if (parent) return parent as HTMLElement;
    }

    // If we're in a container, find the editable inside it
    if (element.matches(WhatsAppHandler.SELECTORS.CONTAINER.join(","))) {
      const editable = element.querySelector(this.selectors.join(","));
      if (editable) return editable as HTMLElement;
    }

    // Try to find by looking upward for container, then down for editable
    const container = element.closest(
      WhatsAppHandler.SELECTORS.CONTAINER.join(",")
    );
    if (container) {
      const editable = container.querySelector(this.selectors.join(","));
      if (editable) return editable as HTMLElement;
    }

    // Last resort: search the entire document
    const editors = document.querySelectorAll(this.selectors.join(","));
    if (editors.length > 0) {
      return editors[0] as HTMLElement;
    }

    return null;
  }

  private isDebounced(): boolean {
    const now = Date.now();
    if (now - this.lastActionTime < this.debounceTime) {
      return true;
    }
    this.lastActionTime = now;
    return false;
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    if (this.isProcessing) return;

    try {
      this.isProcessing = true;
      console.log(
        "[LoadFast] Checking triggers with buffer:",
        this.triggerBuffer
      );

      const snippets = await this.getSnippets();

      // Process snippets and check for triggers
      console.log("[LoadFast] Checking triggers on WhatsApp");

      for (const snippet of snippets) {
        if (this.triggerBuffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] Trigger matched:", snippet.trigger);

          // Clear the buffer BEFORE insertion to prevent duplicate processing
          // This is a critical fix for the issue with consecutive insertions
          this.triggerBuffer = "";

          // Find the actual editable element
          const editableElement = this.findEditableElement(element);
          if (!editableElement) {
            console.error("[LoadFast] Could not find editable element");
            this.isProcessing = false;
            return;
          }

          try {
            // Delete trigger using LexicalHandler's approach first
            console.log(
              "[LoadFast] Deleting trigger using backspace simulation"
            );
            for (let i = 0; i < snippet.trigger.length; i++) {
              const backspaceEvent = new KeyboardEvent("keydown", {
                key: "Backspace",
                code: "Backspace",
                keyCode: 8,
                which: 8,
                bubbles: true,
                cancelable: true,
              });
              editableElement.dispatchEvent(backspaceEvent);

              // Also use execCommand for more reliable deletion
              document.execCommand("delete", false);

              // Small delay between backspaces
              await new Promise((resolve) => setTimeout(resolve, 5));
            }

            // Wait a bit after deletion
            await new Promise((resolve) => setTimeout(resolve, 30));

            // 1. Prepare the content - handle HTML
            let contentToInsert = snippet.content;
            const originalHasMultipleLines =
              contentToInsert.includes("\r\n") ||
              contentToInsert.includes("\n");
            const hasHtmlTags = /<[a-z][\s\S]*>/i.test(contentToInsert);

            // Check if content has a cursor marker
            const hasCursorMarker = contentToInsert.includes("{cursor}");
            let cursorPosition = -1;
            let paragraphWithCursor = -1;
            let positionInParagraph = -1;
            let relativeCursorPosition = -1;
            let originalLength = contentToInsert.length;

            // Find which paragraph contains the cursor marker if HTML content
            if (
              hasCursorMarker &&
              (hasHtmlTags || /<[a-z][\s\S]*>/i.test(contentToInsert))
            ) {
              paragraphWithCursor =
                this.findParagraphWithCursor(contentToInsert);
            }

            // Process cursor marker to get position and remove marker
            if (hasCursorMarker) {
              console.log("[LoadFast] Found cursor marker in snippet content");

              // Get the original content length before marker removal
              originalLength = contentToInsert.length;

              // Process cursor marker using BaseHandler's method
              const { processedText, cursorPosition: markerPos } =
                this.processCursorInContent(editableElement, contentToInsert, {
                  format: hasHtmlTags ? "html" : "plainText",
                });

              contentToInsert = processedText;
              cursorPosition = markerPos;

              // Calculate relative cursor position (0-1 scale) for fallback positioning
              relativeCursorPosition =
                originalLength > 0 ? cursorPosition / originalLength : 0;

              // Find position within the specific paragraph
              if (paragraphWithCursor !== -1) {
                positionInParagraph = this.findPositionInParagraph(
                  contentToInsert,
                  cursorPosition
                );
              }

              console.log("[LoadFast] Processed cursor marker:", {
                position: cursorPosition,
                paragraphIndex: paragraphWithCursor,
                positionInParagraph,
                relativePosition: relativeCursorPosition,
              });
            }

            let isStructurallyMultiLine = false;
            if (hasHtmlTags) {
              // Check for structural indicators of multiple lines
              isStructurallyMultiLine =
                /<p[^>]*>.*<\/p>.*<p[^>]*>/i.test(contentToInsert) ||
                /<br\s*\/?>/.test(contentToInsert) ||
                /<div[^>]*>.*<\/div>.*<div[^>]*>/i.test(contentToInsert);

              console.log(
                "[LoadFast] HTML content is structurally multi-line:",
                isStructurallyMultiLine
              );

              contentToInsert = this.convertHtmlToPlainText(contentToInsert);
              console.log(
                "[LoadFast] Converted HTML to plain text:",
                contentToInsert
              );
            }

            // Check if this is multi-line content (either originally or after conversion)
            const isMultiLine =
              originalHasMultipleLines ||
              contentToInsert.includes("\r\n") ||
              contentToInsert.includes("\n") ||
              isStructurallyMultiLine;

            console.log(
              "[LoadFast] Content has multiple lines:",
              isMultiLine,
              "Content:",
              contentToInsert
            );

            // Force line breaks if the content is structurally multi-line but doesn't have line breaks
            if (
              isStructurallyMultiLine &&
              !contentToInsert.includes("\r\n") &&
              !contentToInsert.includes("\n")
            ) {
              // Split the content into multiple lines if it has no line breaks but should have
              const parts = [];
              const tempDiv = document.createElement("div");
              tempDiv.innerHTML = snippet.content;

              // Extract text from paragraphs
              const paragraphs = tempDiv.querySelectorAll("p, div");
              if (paragraphs.length > 1) {
                for (let i = 0; i < paragraphs.length; i++) {
                  const text = paragraphs[i].textContent?.trim();
                  if (text) parts.push(text);
                }
                contentToInsert = parts.join("\r\n");
                console.log(
                  "[LoadFast] Reconstructed multi-line content:",
                  contentToInsert
                );
              } else {
                // Try replacing HTML tags with line breaks
                contentToInsert = snippet.content
                  .replace(/<\/p>\s*<p[^>]*>/gi, "\r\n")
                  .replace(/<br\s*\/?>/gi, "\r\n")
                  .replace(/<[^>]*>/g, "");
                console.log(
                  "[LoadFast] Forced line breaks in content:",
                  contentToInsert
                );
              }
            }

            // Find the paragraph inside the editor
            const paragraph = editableElement.querySelector(
              "p.selectable-text"
            ) as HTMLElement;
            const targetElement = paragraph || editableElement;

            // Focus the element first
            editableElement.focus();
            targetElement.focus();

            // CRITICAL: Make sure cursor is at the proper position BEFORE inserting
            // This ensures text is inserted at the cursor position not at the beginning
            this.ensureCursorAtCurrentPosition(targetElement);

            // Give WhatsApp a moment to update the cursor position
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Try a different approach for WhatsApp using execCommand("insertHTML")
            // This preserves line breaks better than insertText in some editors
            try {
              // Create temporary element with the content
              const tempEl = document.createElement("div");
              // Replace \r\n or \n with <br> tags for proper line breaks
              tempEl.innerHTML = contentToInsert.replace(/\r?\n/g, "<br>");

              // In WhatsApp, sometimes clipboard paste works better than direct insertion
              try {
                // Store original clipboard content to restore later
                const originalClipboard = await navigator.clipboard
                  .readText()
                  .catch(() => "");

                // Set clipboard to our formatted content
                await navigator.clipboard.writeText(contentToInsert);

                // Ensure we're still focused at the correct position
                targetElement.focus();
                this.ensureCursorAtCurrentPosition(targetElement);

                // Use paste command
                document.execCommand("paste");

                // Give WhatsApp time to process the paste operation
                await new Promise((resolve) => setTimeout(resolve, 50));

                // Restore original clipboard
                await navigator.clipboard.writeText(originalClipboard);

                console.log("[LoadFast] Inserted content with paste command");
              } catch (clipboardError) {
                console.error(
                  "[LoadFast] Clipboard insertion failed:",
                  clipboardError
                );

                // Fallback to insertHTML
                document.execCommand("insertHTML", false, tempEl.innerHTML);
                console.log("[LoadFast] Inserted content with insertHTML");
              }
            } catch (error) {
              console.error(
                "[LoadFast] Error with HTML insertion, falling back to insertText:",
                error
              );
              // Fallback to the original method
              document.execCommand("insertText", false, contentToInsert);
            }

            // Notify WhatsApp of the change
            targetElement.dispatchEvent(
              new InputEvent("input", { bubbles: true })
            );

            // Position cursor at marker if found
            if (hasCursorMarker && cursorPosition !== -1) {
              // Wait for content to be fully processed
              await new Promise((resolve) => setTimeout(resolve, 80));
              console.log(
                "[LoadFast] Positioning cursor at marker location:",
                cursorPosition
              );

              // Get all paragraphs after insertion
              const paragraphs = editableElement.querySelectorAll(
                "p.selectable-text, p"
              );
              console.log(
                "[LoadFast] Paragraphs after insertion:",
                paragraphs.length
              );

              // If we know which paragraph should have the cursor
              if (
                paragraphWithCursor !== -1 &&
                paragraphWithCursor < paragraphs.length
              ) {
                const targetParagraph = paragraphs[
                  paragraphWithCursor
                ] as HTMLElement;
                console.log(
                  "[LoadFast] Targeting specific paragraph for cursor:",
                  paragraphWithCursor
                );

                // Position cursor in the specific paragraph
                if (positionInParagraph !== -1) {
                  // Try to position using specific paragraph and position
                  this.positionCursorInParagraph(
                    targetParagraph,
                    positionInParagraph
                  );

                  // Store this paragraph for future operations
                  this.lastActiveParagraph = targetParagraph;
                } else {
                  // Fallback to relative positioning
                  this.positionCursorInParagraph(
                    targetParagraph,
                    relativeCursorPosition,
                    true
                  );
                  this.lastActiveParagraph = targetParagraph;
                }
              }
              // If we don't know the specific paragraph but have multiple paragraphs
              else if (paragraphs.length > 0) {
                // Try to estimate which paragraph should have the cursor
                const estimatedIndex = Math.min(
                  paragraphWithCursor,
                  paragraphs.length - 1
                );
                const targetIndex = Math.max(0, estimatedIndex);
                const targetParagraph = paragraphs[targetIndex] as HTMLElement;

                console.log(
                  "[LoadFast] Using estimated paragraph index:",
                  targetIndex
                );

                // Position using relative positioning within the paragraph
                this.positionCursorInParagraph(
                  targetParagraph,
                  relativeCursorPosition,
                  true
                );
                this.lastActiveParagraph = targetParagraph;
              }
              // Fallback to standard positioning as a last resort
              else {
                this.positionCursorAfterInsertion(
                  targetElement,
                  cursorPosition,
                  true
                );

                // Add extra confirmation for cursor positioning
                setTimeout(() => {
                  this.confirmCursorPosition(targetElement, cursorPosition);
                }, 100);
              }

              console.log("[LoadFast] Cursor positioned at marker location");
              return;
            }
            // Special handling for multi-line content
            else if (isMultiLine) {
              // For multi-line content, we need special handling for cursor positioning
              // Give WhatsApp time to update the DOM with the new paragraphs
              await new Promise((resolve) => setTimeout(resolve, 100));

              // Double-check if paragraphs were created
              const allParagraphs = editableElement.querySelectorAll(
                "p.selectable-text, p"
              );

              // Log paragraph count for debugging
              console.log(
                "[LoadFast] Paragraphs after insertion:",
                allParagraphs.length
              );

              if (allParagraphs && allParagraphs.length > 0) {
                // Focus on the last paragraph
                console.log(
                  "[LoadFast] Focusing on last paragraph of",
                  allParagraphs.length
                );
                const lastParagraph = allParagraphs[
                  allParagraphs.length - 1
                ] as HTMLElement;
                lastParagraph.focus();

                // Create selection at the end of the last paragraph
                const selection = window.getSelection();
                if (selection) {
                  selection.removeAllRanges();
                  const range = document.createRange();

                  if (
                    lastParagraph.firstChild &&
                    lastParagraph.firstChild.nodeType === Node.TEXT_NODE
                  ) {
                    const textNode = lastParagraph.firstChild;
                    range.setStart(textNode, textNode.textContent?.length || 0);
                    range.setEnd(textNode, textNode.textContent?.length || 0);
                  } else {
                    // Fallback - select the end of the paragraph
                    range.selectNodeContents(lastParagraph);
                    range.collapse(false);
                  }

                  selection.addRange(range);
                }

                // Additional focus events
                lastParagraph.click();
                lastParagraph.focus();
                document.execCommand("insertText", false, "");

                // Store the active paragraph in a property to help with subsequent single-line inserts
                this.lastActiveParagraph = lastParagraph;
              } else {
                // If no paragraphs created, try inserting manually with line breaks
                console.log(
                  "[LoadFast] No paragraphs found, inserting manually with line breaks"
                );
                this.setCursorToEnd(editableElement);

                // Try manual insertion with line breaks
                if (
                  contentToInsert.includes("\r\n") ||
                  contentToInsert.includes("\n")
                ) {
                  const lines = contentToInsert.split(/\r?\n/);
                  for (let i = 0; i < lines.length; i++) {
                    if (i > 0) {
                      // Insert line break between lines
                      const enterEvent = new KeyboardEvent("keydown", {
                        key: "Enter",
                        code: "Enter",
                        keyCode: 13,
                        which: 13,
                        bubbles: true,
                        cancelable: true,
                      });
                      editableElement.dispatchEvent(enterEvent);
                      await new Promise((resolve) => setTimeout(resolve, 10));
                    }

                    if (lines[i].trim()) {
                      document.execCommand("insertText", false, lines[i]);
                    }
                  }

                  // Check again for paragraphs after manual insertion
                  await new Promise((resolve) => setTimeout(resolve, 100));
                  const newParagraphs = editableElement.querySelectorAll(
                    "p.selectable-text, p"
                  );

                  if (newParagraphs.length > 0) {
                    const lastP = newParagraphs[
                      newParagraphs.length - 1
                    ] as HTMLElement;
                    this.lastActiveParagraph = lastP;
                    lastP.focus();
                    this.setCursorToEnd(lastP);
                  }
                } else {
                  // Fall back to regular cursor positioning
                  this.setCursorToEnd(editableElement);
                }
              }
            } else {
              // For single-line content, use standard cursor positioning
              this.setCursorToEnd(targetElement);
            }

            // Extra input event to ensure WhatsApp updates properly
            targetElement.dispatchEvent(
              new InputEvent("input", { bubbles: true })
            );

            console.log("[LoadFast] Text replacement completed successfully");
            return;
          } catch (error) {
            console.error("[LoadFast] Error during text replacement:", error);
          }
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error in checkTriggers:", error);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Ensure cursor is at the current position rather than the beginning of the content
   */
  private ensureCursorAtCurrentPosition(element: HTMLElement): void {
    const selection = window.getSelection();
    if (!selection) return;

    try {
      // If there's no selection range, move cursor to the end
      if (selection.rangeCount === 0) {
        this.setCursorToEnd(element);
        return;
      }

      // If selection exists but is not in this element, move cursor to the end
      const range = selection.getRangeAt(0);
      let isInElement = false;

      // Check if the selection is within the element or its children
      if (element.contains(range.startContainer)) {
        isInElement = true;
      }

      if (!isInElement) {
        this.setCursorToEnd(element);
      }

      // Force WhatsApp to update its internal cursor state
      const savedRange = range.cloneRange();
      selection.removeAllRanges();
      selection.addRange(savedRange);
    } catch (error) {
      console.error("[LoadFast] Error ensuring cursor position:", error);
      // Fallback to setting cursor at the end
      this.setCursorToEnd(element);
    }
  }

  /**
   * Insert snippet content using the original successful approach
   * Note: This method has been merged into checkTriggers for simplicity
   */
  private async insertSnippetContent(
    element: HTMLElement,
    snippet: any
  ): Promise<void> {
    // This method has been merged into checkTriggers
    throw new Error(
      "Method deprecated - using direct approach in checkTriggers instead"
    );
  }

  private setCursorToEnd(element: HTMLElement): void {
    const selection = window.getSelection();
    if (!selection) return;

    try {
      // First clear any existing selection
      selection.removeAllRanges();

      // Create a new range
      const range = document.createRange();

      // For WhatsApp's multi-paragraph structure, we need special handling
      // First check if there are multiple paragraphs (which happens with rich text)
      const paragraphs = element.querySelectorAll("p.selectable-text, p");

      // Check if we have a stored lastActiveParagraph from a previous operation
      if (
        this.lastActiveParagraph &&
        document.contains(this.lastActiveParagraph)
      ) {
        console.log(
          "[LoadFast] Using previously stored active paragraph for cursor positioning"
        );
        // Focus on the stored last paragraph from previous multi-line insert
        this.lastActiveParagraph.focus();

        if (
          this.lastActiveParagraph.firstChild &&
          this.lastActiveParagraph.firstChild.nodeType === Node.TEXT_NODE
        ) {
          // Set cursor at the end of this text node
          const textNode = this.lastActiveParagraph.firstChild;
          range.setStart(textNode, textNode.textContent?.length || 0);
          range.setEnd(textNode, textNode.textContent?.length || 0);
        } else {
          // Fallback - select the end of the paragraph
          range.selectNodeContents(this.lastActiveParagraph);
          range.collapse(false);
        }

        // Apply the selection
        selection.addRange(range);

        // Force editor to update cursor
        this.lastActiveParagraph.focus();

        // Clear the stored paragraph so we don't reuse it indefinitely
        setTimeout(() => {
          this.lastActiveParagraph = null;
        }, 200);
      } else if (paragraphs && paragraphs.length > 0) {
        // Get the last paragraph - this is where we want the cursor
        const lastParagraph = paragraphs[paragraphs.length - 1] as HTMLElement;
        console.log(
          "[LoadFast] Positioning cursor at last paragraph:",
          lastParagraph.textContent
        );

        if (
          lastParagraph.firstChild &&
          lastParagraph.firstChild.nodeType === Node.TEXT_NODE
        ) {
          // Set cursor at the end of this text node
          const textNode = lastParagraph.firstChild;
          range.setStart(textNode, textNode.textContent?.length || 0);
          range.setEnd(textNode, textNode.textContent?.length || 0);
        } else if (lastParagraph.childNodes.length > 0) {
          // If it has other node types, find the last text node
          const textNodes: Node[] = [];
          const findTextNodes = (node: Node) => {
            if (node.nodeType === Node.TEXT_NODE) {
              textNodes.push(node);
            } else if (node.nodeType === Node.ELEMENT_NODE) {
              for (let i = 0; i < node.childNodes.length; i++) {
                findTextNodes(node.childNodes[i]);
              }
            }
          };

          findTextNodes(lastParagraph);

          if (textNodes.length > 0) {
            const lastTextNode = textNodes[textNodes.length - 1];
            range.setStart(lastTextNode, lastTextNode.textContent?.length || 0);
            range.setEnd(lastTextNode, lastTextNode.textContent?.length || 0);
          } else {
            // Fallback - select the end of the paragraph
            range.selectNodeContents(lastParagraph);
            range.collapse(false);
          }
        } else {
          // Empty paragraph - just select it
          range.selectNodeContents(lastParagraph);
          range.collapse(false);
        }
      } else {
        // No paragraphs found, fall back to finding text nodes
        const textNodes: Node[] = [];
        const findTextNodes = (node: Node) => {
          if (
            node.nodeType === Node.TEXT_NODE &&
            node.textContent &&
            node.textContent.trim() !== ""
          ) {
            textNodes.push(node);
          } else if (node.nodeType === Node.ELEMENT_NODE) {
            for (let i = 0; i < node.childNodes.length; i++) {
              findTextNodes(node.childNodes[i]);
            }
          }
        };
        findTextNodes(element);

        if (textNodes.length > 0) {
          // Use the last text node
          const lastTextNode = textNodes[textNodes.length - 1];
          range.setStart(lastTextNode, lastTextNode.textContent?.length || 0);
          range.setEnd(lastTextNode, lastTextNode.textContent?.length || 0);
        } else {
          // Last resort - just select the end of the element
          range.selectNodeContents(element);
          range.collapse(false);
        }
      }

      // Apply the selection
      selection.addRange(range);

      // Force editor to update the cursor
      element.focus();

      // Extra step: make sure WhatsApp registers our cursor position
      // by making a minimal "null" edit that doesn't change content
      setTimeout(() => {
        try {
          const savedSelection = this.saveSelection();
          document.execCommand("insertText", false, "");
          if (savedSelection) this.restoreSelection(savedSelection);
        } catch (err) {
          console.error("[LoadFast] Error in cursor stabilization:", err);
        }
      }, 10);
    } catch (error) {
      console.error("[LoadFast] Error setting cursor position:", error);
    }
  }

  // Helper functions for saving and restoring selection
  private saveSelection() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    return selection.getRangeAt(0).cloneRange();
  }

  private restoreSelection(range: Range) {
    const selection = window.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  private convertHtmlToPlainText(html: string): string {
    // Create a temporary div to hold the HTML
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = html;

    // Check if we have any paragraph or div tags that might indicate multiple lines
    const hasMultipleParagraphs = tempDiv.querySelectorAll("p, div").length > 1;
    const hasBrTags = tempDiv.querySelectorAll("br").length > 0;
    console.log("[LoadFast] HTML structure analysis:", {
      paragraphs: tempDiv.querySelectorAll("p").length,
      divs: tempDiv.querySelectorAll("div").length,
      brTags: hasBrTags,
    });

    // Process the content with proper line breaks
    const processContent = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent || "";
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();

        // Handle different tags
        if (tag === "p") {
          const content = Array.from(el.childNodes)
            .map((child) => processContent(child))
            .join("");
          // Use alternative line break for WhatsApp
          return content + "\r\n";
        } else if (tag === "div") {
          const content = Array.from(el.childNodes)
            .map((child) => processContent(child))
            .join("");
          return content + "\r\n";
        } else if (tag === "br") {
          return "\r\n";
        } else if (tag === "li") {
          return (
            "• " +
            Array.from(el.childNodes)
              .map((child) => processContent(child))
              .join("") +
            "\r\n"
          );
        } else if (tag === "b" || tag === "strong") {
          return Array.from(el.childNodes)
            .map((child) => processContent(child))
            .join("");
        } else if (tag === "i" || tag === "em") {
          return Array.from(el.childNodes)
            .map((child) => processContent(child))
            .join("");
        }

        // For other tags, just get their text content
        return Array.from(el.childNodes)
          .map((child) => processContent(child))
          .join("");
      }

      return "";
    };

    // Process the content and clean up
    let result = Array.from(tempDiv.childNodes)
      .map((node) => processContent(node))
      .join("")
      .replace(/\r\n\r\n+/g, "\r\n\r\n") // Replace multiple newlines with double newline
      .trim();

    // Ensure line breaks exist if the HTML structure suggests multiple lines
    if (
      !result.includes("\r\n") &&
      !result.includes("\n") &&
      (hasMultipleParagraphs || hasBrTags)
    ) {
      // Try a more direct approach by splitting on paragraph boundaries
      const paragraphs = [];
      const pElements = tempDiv.querySelectorAll("p, div");

      if (pElements.length > 1) {
        for (let i = 0; i < pElements.length; i++) {
          const text = pElements[i].textContent?.trim();
          if (text) paragraphs.push(text);
        }

        if (paragraphs.length > 1) {
          result = paragraphs.join("\r\n");
        }
      }

      // If that didn't work, fall back to tag replacement
      if (!result.includes("\r\n") && !result.includes("\n")) {
        result = html
          .replace(/<\/p>\s*<p[^>]*>/gi, "\r\n")
          .replace(/<br\s*\/?>/gi, "\r\n")
          .replace(/<\/div>\s*<div[^>]*>/gi, "\r\n")
          .replace(/<[^>]*>/g, "")
          .trim();
      }
    }

    // Debug output for line breaks
    console.log(
      "[LoadFast] Converted text has line breaks:",
      result.includes("\r\n") || result.includes("\n"),
      "Content:",
      JSON.stringify(result)
    );

    return result;
  }

  public async insertText(
    element: HTMLElement,
    text: string,
    options?: { format?: string }
  ): Promise<InsertionResult> {
    try {
      // Find the actual editable element
      const editableElement = this.findEditableElement(element);
      if (!editableElement) {
        throw new Error("Could not find editable element");
      }

      // Focus the editor first
      editableElement.focus();

      console.log(
        "[LoadFast] Inserting text on WhatsApp, format:",
        options?.format
      );

      // Check if original content has multiple lines
      const originalHasMultipleLines =
        text.includes("\r\n") || text.includes("\n");

      // Check if there's a cursor marker in the content
      const hasCursorMarker = text.includes("{cursor}");
      let paragraphWithCursor = -1;
      let positionInParagraph = -1;
      let relativeCursorPosition = -1;
      const originalLength = text.length;

      // Find which paragraph contains the cursor marker if HTML content
      if (
        hasCursorMarker &&
        (options?.format === "html" || /<[a-z][\s\S]*>/i.test(text))
      ) {
        paragraphWithCursor = this.findParagraphWithCursor(text);
      }

      // Process cursor marker to get position and clean content
      const { processedText, cursorPosition } = this.processCursorInContent(
        editableElement,
        text,
        { format: options?.format === "html" ? "html" : "plainText" }
      );

      // Store processed text for insertion
      let contentToInsert = processedText;

      // Calculate relative cursor position and position within paragraph
      if (hasCursorMarker) {
        relativeCursorPosition =
          originalLength > 0 ? cursorPosition / originalLength : 0;

        if (paragraphWithCursor !== -1) {
          positionInParagraph = this.findPositionInParagraph(
            text,
            cursorPosition
          );
        }
      }

      // Use the cursor position for later positioning
      let cursorPosInFinalText = cursorPosition;

      console.log("[LoadFast] Processed text for cursor marker:", {
        hasCursorMarker,
        cursorPosition,
        paragraphWithCursor,
        positionInParagraph,
        relativePosition: relativeCursorPosition,
        original: text.length,
        processed: contentToInsert.length,
      });

      // Handle HTML content if needed
      if (options?.format === "html" || /<[a-z][\s\S]*>/i.test(text)) {
        contentToInsert = this.convertHtmlToPlainText(contentToInsert);
        console.log("[LoadFast] Converted HTML content:", contentToInsert);
      }

      // Check if this is multi-line content (either originally or after conversion)
      const isMultiLine =
        originalHasMultipleLines ||
        contentToInsert.includes("\r\n") ||
        contentToInsert.includes("\n") ||
        // Also check for paragraphs in HTML content
        /<p[^>]*>|<br[^>]*>/i.test(text);

      console.log(
        "[LoadFast] Content has multiple lines:",
        isMultiLine,
        "Content:",
        contentToInsert
      );

      // Adding explicit line breaks if content seems multi-line by HTML structure
      // but doesn't have actual line breaks after conversion
      if (
        !contentToInsert.includes("\r\n") &&
        !contentToInsert.includes("\n") &&
        /<p[^>]*>|<br[^>]*>/i.test(text)
      ) {
        // Force line breaks where paragraphs were in the original content
        contentToInsert = text
          .replace(/<\/p>\s*<p[^>]*>/gi, "\r\n")
          .replace(/<br\s*\/?>/gi, "\r\n")
          .replace(/<[^>]*>/g, "");
        console.log(
          "[LoadFast] Forced line breaks in content:",
          contentToInsert
        );
      }

      // If we have a stored active paragraph from previous multi-line insertion
      // ensure cursor is positioned there before inserting new content
      if (
        this.lastActiveParagraph &&
        document.contains(this.lastActiveParagraph)
      ) {
        console.log("[LoadFast] Using stored active paragraph for insertion");
        this.lastActiveParagraph.focus();
        this.ensureCursorAtCurrentPosition(this.lastActiveParagraph);
      } else {
        // Ensure cursor is at the current position in the editor
        this.ensureCursorAtCurrentPosition(editableElement);
      }

      // For multi-line content, try to use clipboard for better handling of line breaks
      if (isMultiLine) {
        try {
          // Store original clipboard content
          const originalClipboard = await navigator.clipboard
            .readText()
            .catch(() => "");

          // Set clipboard to our content
          await navigator.clipboard.writeText(contentToInsert);

          // Ensure cursor position and focus
          if (
            this.lastActiveParagraph &&
            document.contains(this.lastActiveParagraph)
          ) {
            this.lastActiveParagraph.focus();
          } else {
            editableElement.focus();
          }

          // Use paste command
          document.execCommand("paste");

          // Give time to process paste
          await new Promise((resolve) => setTimeout(resolve, 50));

          // Restore original clipboard
          await navigator.clipboard.writeText(originalClipboard);

          console.log("[LoadFast] Inserted multi-line content via clipboard");
        } catch (clipboardError) {
          console.error(
            "[LoadFast] Clipboard insertion failed:",
            clipboardError
          );

          // Manual line-by-line insertion as fallback
          if (
            contentToInsert.includes("\r\n") ||
            contentToInsert.includes("\n")
          ) {
            const lines = contentToInsert.split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) {
              if (i > 0) {
                // Insert line break between lines
                const enterEvent = new KeyboardEvent("keydown", {
                  key: "Enter",
                  code: "Enter",
                  keyCode: 13,
                  which: 13,
                  bubbles: true,
                  cancelable: true,
                });
                editableElement.dispatchEvent(enterEvent);
                await new Promise((resolve) => setTimeout(resolve, 10));
              }

              if (lines[i].trim()) {
                document.execCommand("insertText", false, lines[i]);
              }
            }
          } else {
            // Fall back to standard insertion
            document.execCommand("insertText", false, contentToInsert);
          }
        }
      } else {
        // Standard insertion for single-line content
        document.execCommand("insertText", false, contentToInsert);
      }

      // Dispatch events to sync WhatsApp's state
      editableElement.dispatchEvent(new InputEvent("input", { bubbles: true }));

      // Position cursor at marker if needed
      if (hasCursorMarker && cursorPosInFinalText !== -1) {
        // Wait for content to be fully processed
        await new Promise((resolve) => setTimeout(resolve, 80));
        console.log(
          "[LoadFast] Positioning cursor at marker location:",
          cursorPosInFinalText
        );

        // Get all paragraphs after insertion
        const paragraphs = editableElement.querySelectorAll(
          "p.selectable-text, p"
        );
        console.log(
          "[LoadFast] Paragraphs after insertion:",
          paragraphs.length
        );

        // If we know which paragraph should have the cursor
        if (
          paragraphWithCursor !== -1 &&
          paragraphWithCursor < paragraphs.length
        ) {
          const targetParagraph = paragraphs[
            paragraphWithCursor
          ] as HTMLElement;
          console.log(
            "[LoadFast] Targeting specific paragraph for cursor:",
            paragraphWithCursor
          );

          // Position cursor in the specific paragraph
          if (positionInParagraph !== -1) {
            // Try to position using specific paragraph and position
            this.positionCursorInParagraph(
              targetParagraph,
              positionInParagraph
            );

            // Store this paragraph for future operations
            this.lastActiveParagraph = targetParagraph;
          } else {
            // Fallback to relative positioning
            this.positionCursorInParagraph(
              targetParagraph,
              relativeCursorPosition,
              true
            );
            this.lastActiveParagraph = targetParagraph;
          }
        }
        // If we don't know the specific paragraph but have multiple paragraphs
        else if (paragraphs.length > 0) {
          // Try to estimate which paragraph should have the cursor
          const estimatedIndex = Math.min(
            paragraphWithCursor,
            paragraphs.length - 1
          );
          const targetIndex = Math.max(0, estimatedIndex);
          const targetParagraph = paragraphs[targetIndex] as HTMLElement;

          console.log(
            "[LoadFast] Using estimated paragraph index:",
            targetIndex
          );

          // Position using relative positioning within the paragraph
          this.positionCursorInParagraph(
            targetParagraph,
            relativeCursorPosition,
            true
          );
          this.lastActiveParagraph = targetParagraph;
        }
        // Fallback to standard positioning as a last resort
        else {
          this.positionCursorAfterInsertion(
            editableElement,
            cursorPosInFinalText,
            true
          );

          // Add extra confirmation for cursor positioning
          setTimeout(() => {
            this.confirmCursorPosition(editableElement, cursorPosInFinalText);
          }, 100);
        }

        console.log("[LoadFast] Cursor positioned at marker location");
      }
      // If this was multi-line content, update paragraph tracking
      else if (isMultiLine) {
        // Give WhatsApp time to update the DOM with the new paragraphs
        await new Promise((resolve) => setTimeout(resolve, 100));

        // Find all paragraphs after insertion
        const allParagraphs = editableElement.querySelectorAll(
          "p.selectable-text, p"
        );

        console.log(
          "[LoadFast] Paragraphs after insertion:",
          allParagraphs.length
        );

        if (allParagraphs && allParagraphs.length > 0) {
          // Store and focus on the last paragraph
          const lastParagraph = allParagraphs[
            allParagraphs.length - 1
          ] as HTMLElement;
          this.lastActiveParagraph = lastParagraph;
          lastParagraph.focus();
          this.setCursorToEnd(lastParagraph);

          console.log("[LoadFast] Set active paragraph to last paragraph");
        } else {
          // No paragraphs created, fall back to standard cursor positioning
          console.log("[LoadFast] No paragraphs found after insertion");
          this.setCursorToEnd(editableElement);
          this.lastActiveParagraph = null;
        }
      } else {
        // For single-line content, use standard cursor positioning
        this.setCursorToEnd(editableElement);
      }

      return { success: true, method: "execCommand" };
    } catch (error) {
      console.error("[LoadFast] Error inserting text:", error);
      return {
        success: false,
        method: "contenteditable",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  /**
   * Confirm cursor position with additional checks and adjustments
   * This helps ensure the cursor is actually visible after positioning
   */
  private confirmCursorPosition(element: HTMLElement, targetPos: number): void {
    try {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;

      // Get current position
      const range = selection.getRangeAt(0);
      const currentContent = element.textContent || "";

      console.log("[LoadFast] Confirming cursor position:", {
        targetPos,
        currentTextContent: currentContent,
        contentLength: currentContent.length,
      });

      // If targetPos is out of bounds, clamp it to valid range
      let adjustedTargetPos = targetPos;
      if (adjustedTargetPos > currentContent.length) {
        console.log(
          "[LoadFast] Cursor position out of bounds, clamping to end"
        );
        adjustedTargetPos = currentContent.length;
      }

      // Try to collect text nodes and find absolute position
      const textNodes: Node[] = [];

      // Find all text nodes
      const walker = document.createTreeWalker(
        element,
        NodeFilter.SHOW_TEXT,
        null
      );

      let node: Node | null;
      while ((node = walker.nextNode())) {
        textNodes.push(node);
      }

      // If we have text nodes and a valid position
      if (
        textNodes.length > 0 &&
        adjustedTargetPos >= 0 &&
        adjustedTargetPos <= currentContent.length
      ) {
        // Find the specific text node containing our position
        let currentLength = 0;
        let targetNode: Node | null = null;
        let targetOffset = 0;

        for (const textNode of textNodes) {
          const nodeLength = textNode.textContent?.length || 0;

          if (
            currentLength <= adjustedTargetPos &&
            adjustedTargetPos <= currentLength + nodeLength
          ) {
            targetNode = textNode;
            targetOffset = adjustedTargetPos - currentLength;
            break;
          }

          currentLength += nodeLength;
        }

        // If we found the proper node, set selection there
        if (targetNode) {
          const newRange = document.createRange();
          newRange.setStart(targetNode, targetOffset);
          newRange.setEnd(targetNode, targetOffset);

          selection.removeAllRanges();
          selection.addRange(newRange);
          element.focus();

          // Force update of visible position with more aggressive keyboard events
          setTimeout(() => {
            try {
              // Click at cursor position to ensure it's activated
              element.dispatchEvent(
                new MouseEvent("mouseup", { bubbles: true })
              );

              // Touch the selection to ensure visibility
              element.dispatchEvent(
                new KeyboardEvent("keydown", {
                  bubbles: true,
                  cancelable: true,
                  key: "ArrowRight",
                  keyCode: 39,
                  which: 39,
                })
              );

              setTimeout(() => {
                element.dispatchEvent(
                  new KeyboardEvent("keydown", {
                    bubbles: true,
                    cancelable: true,
                    key: "ArrowLeft",
                    keyCode: 37,
                    which: 37,
                  })
                );
              }, 5);
            } catch (err) {
              console.error(
                "[LoadFast] Error during cursor visibility adjustment:",
                err
              );
            }
          }, 5);

          console.log(
            "[LoadFast] Cursor position confirmed and adjusted to",
            targetOffset,
            "in node",
            targetNode.textContent
          );
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error confirming cursor position:", error);
    }
  }

  /**
   * Find which paragraph in the HTML content contains the cursor marker
   * This helps position the cursor in the correct paragraph after insertion
   */
  private findParagraphWithCursor(htmlContent: string): number {
    // Split HTML by paragraphs to find which one contains the cursor
    const paragraphRegex = /<p[^>]*>(.*?)<\/p>/gi;
    let paragraphMatches = [];
    let match;

    // Find all paragraph matches
    while ((match = paragraphRegex.exec(htmlContent)) !== null) {
      paragraphMatches.push(match);
    }

    // If no explicit paragraphs found, check other tag structures
    if (paragraphMatches.length === 0) {
      // Try div-based paragraphs
      const divRegex = /<div[^>]*>(.*?)<\/div>/gi;
      while ((match = divRegex.exec(htmlContent)) !== null) {
        paragraphMatches.push(match);
      }

      // If still no matches, look for br tags
      if (paragraphMatches.length === 0) {
        const parts = htmlContent.split(/<br\s*\/?>/gi);
        if (parts.length > 1) {
          paragraphMatches = parts.map((part) => [part]);
        }
      }
    }

    // Find which paragraph contains the cursor marker
    for (let i = 0; i < paragraphMatches.length; i++) {
      if (paragraphMatches[i][0].includes("{cursor}")) {
        console.log("[LoadFast] Found cursor marker in paragraph", i);
        return i;
      }
    }

    // If no paragraph contains the cursor, look for simple line breaks
    const lines = htmlContent.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes("{cursor}")) {
        console.log("[LoadFast] Found cursor marker in line", i);
        return i;
      }
    }

    // Fallback: try to find position by percentage
    const cursorIndex = htmlContent.indexOf("{cursor}");
    if (cursorIndex !== -1) {
      // Calculate relative position to estimate paragraph
      const relativePosition = cursorIndex / htmlContent.length;
      const estimatedParagraph = Math.floor(
        relativePosition * paragraphMatches.length
      );
      const clampedEstimate = Math.min(
        Math.max(0, estimatedParagraph),
        paragraphMatches.length - 1
      );

      console.log(
        "[LoadFast] Estimated cursor paragraph by position:",
        clampedEstimate
      );
      return clampedEstimate;
    }

    return 0; // Default to first paragraph if all else fails
  }

  /**
   * Find the position of the cursor marker within its containing paragraph
   * Used for positioning the cursor correctly within a specific paragraph
   */
  private findPositionInParagraph(
    htmlContent: string,
    absolutePosition: number
  ): number {
    if (absolutePosition === -1) return 0;

    // Find the paragraph that contains the position
    const paragraphRegex = /<p[^>]*>(.*?)<\/p>/gi;
    let currentPos = 0;
    let match;

    // Look through paragraphs
    while ((match = paragraphRegex.exec(htmlContent)) !== null) {
      const paragraphLength = match[0].length;

      // If this paragraph contains the absolute position
      if (
        currentPos <= absolutePosition &&
        absolutePosition < currentPos + paragraphLength
      ) {
        // Calculate relative position within the paragraph
        const paragraphText = match[1].replace(/<[^>]*>/g, "");
        const relativePos = absolutePosition - currentPos;

        // Adjust for HTML tags
        const textBeforeCursor = match[0].substring(0, relativePos);
        const plainTextBeforeCursor = textBeforeCursor.replace(/<[^>]*>/g, "");

        console.log(
          "[LoadFast] Found cursor position in paragraph text:",
          plainTextBeforeCursor.length
        );
        return plainTextBeforeCursor.length;
      }

      currentPos += paragraphLength;
    }

    // If we can't find it by paragraphs, try using relative positioning
    const relativePosition = absolutePosition / htmlContent.length;
    console.log(
      "[LoadFast] Using relative positioning for cursor:",
      relativePosition
    );

    // We'll use this relative position when applying to the actual text
    return relativePosition;
  }

  /**
   * Position cursor in a specific paragraph at the specified position
   * This is more precise than trying to position in the entire editor
   */
  private positionCursorInParagraph(
    paragraph: HTMLElement,
    position: number | number[],
    isRelative: boolean = false
  ): void {
    try {
      const selection = window.getSelection();
      if (!selection) return;

      // Clear any existing selection
      selection.removeAllRanges();

      // Get the text content of this paragraph
      const textContent = paragraph.textContent || "";
      console.log("[LoadFast] Positioning in paragraph:", {
        text: textContent,
        position: position,
        isRelative,
      });

      // If we have a relative position (0-1), convert to absolute
      let targetPosition = isRelative
        ? Math.floor((position as number) * textContent.length)
        : (position as number);

      // Ensure position is within bounds
      targetPosition = Math.min(
        Math.max(0, targetPosition),
        textContent.length
      );

      // Find all text nodes in this paragraph
      const textNodes: Node[] = [];
      const walker = document.createTreeWalker(
        paragraph,
        NodeFilter.SHOW_TEXT,
        null
      );

      let node: Node | null;
      while ((node = walker.nextNode())) {
        textNodes.push(node);
      }

      // Find the specific text node and offset for this position
      if (textNodes.length > 0) {
        let currentPos = 0;
        let targetNode: Node | null = null;
        let targetOffset = 0;

        for (const textNode of textNodes) {
          const nodeLength = textNode.textContent?.length || 0;

          if (
            currentPos <= targetPosition &&
            targetPosition <= currentPos + nodeLength
          ) {
            targetNode = textNode;
            targetOffset = targetPosition - currentPos;
            break;
          }

          currentPos += nodeLength;
        }

        // If we found a target node, set the selection there
        if (targetNode) {
          const range = document.createRange();
          range.setStart(targetNode, targetOffset);
          range.setEnd(targetNode, targetOffset);

          selection.addRange(range);
          paragraph.focus();

          console.log("[LoadFast] Set cursor in paragraph at position:", {
            node: targetNode.textContent,
            offset: targetOffset,
          });

          // Dispatch additional events to ensure cursor visibility
          setTimeout(() => {
            try {
              paragraph.dispatchEvent(
                new MouseEvent("mouseup", { bubbles: true })
              );
              paragraph.dispatchEvent(
                new KeyboardEvent("keydown", {
                  bubbles: true,
                  cancelable: true,
                  key: "ArrowRight",
                  keyCode: 39,
                  which: 39,
                })
              );
              setTimeout(() => {
                paragraph.dispatchEvent(
                  new KeyboardEvent("keydown", {
                    bubbles: true,
                    cancelable: true,
                    key: "ArrowLeft",
                    keyCode: 37,
                    which: 37,
                  })
                );
              }, 5);
            } catch (err) {
              console.error(
                "[LoadFast] Error ensuring cursor visibility:",
                err
              );
            }
          }, 5);

          return;
        }
      }

      // Fallback: position at beginning or end based on target
      const range = document.createRange();
      if (targetPosition > textContent.length / 2) {
        // Position at end
        range.selectNodeContents(paragraph);
        range.collapse(false);
      } else {
        // Position at beginning
        range.selectNodeContents(paragraph);
        range.collapse(true);
      }

      selection.addRange(range);
      paragraph.focus();
    } catch (error) {
      console.error("[LoadFast] Error positioning cursor in paragraph:", error);
    }
  }
}
