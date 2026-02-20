import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertionResult } from "../types/insertionResult";
import { InsertOptions } from "../formatting/types/FormattingTypes";

/**
 * ClaudeHandler class
 *
 * This class handles text insertion for Claude's ProseMirror editor
 *
 * NOTE ON CURSOR POSITIONING AND HTML ELEMENTS:
 * ProseMirror (the editor used by Claude.ai) strips out certain HTML elements like
 * spans when inserting content. This means if we use a <span> with a cursor marker
 * inside it, the span gets removed during insertion, which affects cursor positioning.
 *
 * Different elements are handled differently:
 * - Spans are completely removed but their content is preserved
 * - Paragraphs are converted to ProseMirror nodes
 * - Text with quotes or special characters might be escaped or normalized
 *
 * Our code has special handling for different markers:
 * 1. Span-based cursor markers (using <span class="cursor-marker">)
 * 2. Text-based cursor markers (using plain {cursor} in text)
 * 3. Quote-based cursor patterns (like in "Hello "{cursor}" world")
 * 4. Double quote patterns (where "" should have the cursor between them)
 *
 * Each requires different handling to ensure the cursor ends up in the right place
 * after ProseMirror processes the HTML.
 */
export class ClaudeHandler extends BaseHandler {
  private static instance: ClaudeHandler | null = null;
  private observer: MutationObserver | null = null;
  private buffer: string = "";
  private isProcessing: boolean = false;
  private boundHandleKeydown: (event: KeyboardEvent) => void;
  private boundHandleInput: (event: Event) => void;

  constructor() {
    const claudeCapabilities: Partial<EditorCapabilities> = {
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: false,
      requiresFocus: true,
      requiresDelay: false,
      customEvents: ["input", "change"],
      preventDefaultEvents: [],
      hasCustomPaste: false,
    };
    super(claudeCapabilities as EditorCapabilities);

    this.boundHandleKeydown = this.handleKeyDown.bind(this);
    this.boundHandleInput = this.handleInput.bind(this);
  }

  public static getInstance(): ClaudeHandler {
    if (!ClaudeHandler.instance) {
      ClaudeHandler.instance = new ClaudeHandler();
    }
    return ClaudeHandler.instance;
  }

  public initialize(): boolean {
    try {
      console.log("[LoadFast] Initializing ClaudeHandler...");

      // Set handler identifier to avoid conflicts with universal handler
      document.documentElement.setAttribute("data-handler", "claude");

      // Add global event listeners with capture
      document.addEventListener("keydown", this.boundHandleKeydown, {
        capture: true,
        passive: false,
      });
      document.addEventListener("input", this.boundHandleInput, {
        capture: true,
        passive: false,
      });

      // Observer for dynamic editor detection
      this.observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (mutation.type === "childList") {
            mutation.addedNodes.forEach((node) => {
              if (node instanceof HTMLElement) {
                if (this.isValidEditor(node)) {
                  console.log(
                    "[LoadFast] Found Claude editor in mutation:",
                    node
                  );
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

      this.isInitialized = true;
      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing ClaudeHandler:", error);
      this.isInitialized = false;
      return false;
    }
  }

  private isValidEditor(element: HTMLElement): boolean {
    // Check for Claude editor
    // Claude uses ProseMirror editor with role=textbox
    if (
      (element.isContentEditable &&
        (element.classList.contains("ProseMirror") ||
          element.closest(".ProseMirror"))) ||
      element.getAttribute("role") === "textbox" ||
      element.matches('[contenteditable="true"]')
    ) {
      console.log("[LoadFast] Claude editor detected");
      return true;
    }

    return false;
  }

  // Helper method to detect if the element is a ProseMirror editor
  private isProseMirrorEditor(element: HTMLElement): boolean {
    return (
      element.classList.contains("ProseMirror") ||
      !!element.closest(".ProseMirror")
    );
  }

  private handleKeyDown(event: KeyboardEvent): void {
    let target = event.target as HTMLElement;

    // Log details about the event target
    console.log("[LoadFast] Keydown event in Claude:", {
      key: event.key,
      target: target.tagName,
      className: target.className,
      role: target.getAttribute("role"),
      contenteditable: target.isContentEditable,
    });

    if (!this.isValidEditor(target)) {
      console.log("[LoadFast] Not a valid Claude editor, skipping keydown");
      return;
    }

    if (event.defaultPrevented) {
      console.log("[LoadFast] Event was already handled, skipping");
      return;
    }

    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      this.buffer += event.key;
      console.log("[LoadFast] Claude buffer updated:", this.buffer);
      void this.checkTriggers(target);
    } else if (event.key === "Backspace") {
      this.buffer = this.buffer.slice(0, -1);
      console.log("[LoadFast] Claude buffer after backspace:", this.buffer);
    } else if (
      event.key === " " ||
      event.key === "Enter" ||
      this.buffer.length > 30
    ) {
      console.log("[LoadFast] Resetting Claude buffer due to:", event.key);
      this.buffer = "";
    }
  }

  private handleInput(event: Event): void {
    const target = event.target as HTMLElement;
    console.log("[LoadFast] Input event in Claude:", {
      target: target.tagName,
      className: target.className,
    });

    if (!this.isValidEditor(target)) {
      return;
    }

    if (event instanceof InputEvent && event.data) {
      console.log("[LoadFast] Input in Claude editor:", event.data);
    }
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    if (this.isProcessing) {
      console.log("[LoadFast] Already checking triggers, skipping");
      return;
    }

    try {
      this.isProcessing = true;
      console.log(
        "[LoadFast] Checking triggers with Claude buffer:",
        this.buffer
      );

      const snippets = await this.getSnippets();

      console.log("[LoadFast] Retrieved snippets for Claude:", snippets);

      for (const snippet of snippets) {
        if (this.buffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] Trigger matched in Claude:", {
            trigger: snippet.trigger,
            content: snippet.content,
          });

          const deleteSuccess = await this.deleteTriggerWord(
            element,
            snippet.trigger
          );
          console.log(
            "[LoadFast] Trigger deletion result in Claude:",
            deleteSuccess
          );

          if (deleteSuccess) {
            const hasHTMLTags = /<[a-z][\s\S]*>/i.test(snippet.content);

            // Log the content before passing it to insertText
            console.log("[LoadFast] Content to insert:", snippet.content);
            console.log("[LoadFast] Content has HTML:", hasHTMLTags);

            const insertResult = await this.insertText(
              element,
              snippet.content,
              {
                format: hasHTMLTags ? "html" : "plainText",
              }
            );

            console.log("[LoadFast] Claude insertion result:", insertResult);
          }

          this.buffer = "";
          break;
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error in checkTriggers for Claude:", error);
    } finally {
      this.isProcessing = false;
    }
  }

  protected async deleteTriggerWord(
    element: HTMLElement,
    trigger: string
  ): Promise<boolean> {
    try {
      // Use range-based deletion
      const selection = window.getSelection();
      if (!selection?.rangeCount) return false;

      const range = selection.getRangeAt(0);
      const deleteRange = range.cloneRange();
      deleteRange.setStart(
        range.startContainer,
        Math.max(0, range.startOffset - trigger.length)
      );
      deleteRange.setEnd(range.startContainer, range.startOffset);

      // Dispatch beforeinput event for deletion
      element.dispatchEvent(
        new InputEvent("beforeinput", {
          inputType: "deleteContentBackward",
          bubbles: true,
          cancelable: true,
        })
      );

      deleteRange.deleteContents();

      // Dispatch input event for deletion
      element.dispatchEvent(
        new InputEvent("input", {
          inputType: "deleteContentBackward",
          bubbles: true,
          cancelable: true,
        })
      );

      return true;
    } catch (error) {
      console.error("[LoadFast] Error deleting trigger in Claude:", error);
      return false;
    }
  }

  public async insertText(
    element: HTMLElement,
    text: string,
    options?: { format?: string }
  ): Promise<InsertionResult> {
    try {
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

      const selection = window.getSelection();
      if (!selection?.rangeCount) {
        throw new Error("No selection found");
      }

      // Get the ProseMirror editor element if we're inside it
      const proseMirrorEditor = this.isProseMirrorEditor(element)
        ? element.classList.contains("ProseMirror")
          ? element
          : element.closest(".ProseMirror")
        : null;

      if (proseMirrorEditor) {
        console.log("[LoadFast] Found ProseMirror editor:", proseMirrorEditor);

        // For Claude's ProseMirror, we'll use direct DOM approach for better compatibility
        const result = await this.insertTextIntoProseMirror(
          proseMirrorEditor as HTMLElement,
          contentToInsert,
          {
            ...options,
            hasCursorMarker,
            cursorPosition,
            paragraphWithCursor,
          }
        );

        // If the insertion was successful and we have a cursor marker, position the cursor
        if (result.success && hasCursorMarker) {
          console.log(
            "[LoadFast] Positioning cursor in ProseMirror at position:",
            cursorPosition,
            "paragraph:",
            paragraphWithCursor
          );

          // Use a slightly increased timeout to ensure editor has fully processed the insertion
          setTimeout(() => {
            try {
              // First try a paragraph-specific approach if we have paragraph information
              if (
                paragraphWithCursor !== undefined &&
                paragraphWithCursor >= 0
              ) {
                try {
                  // Get cursor positioning information for more accuracy
                  const cursorInfo =
                    this.extractCursorPositionInfo(contentToInsert);
                  console.log(
                    "[LoadFast] Cursor info for positioning:",
                    cursorInfo
                  );

                  // Try to find the specific paragraph
                  const paragraphs = (
                    proseMirrorEditor as HTMLElement
                  ).querySelectorAll("p");
                  console.log(
                    "[LoadFast] Found paragraphs for positioning:",
                    paragraphs.length
                  );

                  if (paragraphs.length > (paragraphWithCursor ?? 0)) {
                    const targetParagraph =
                      paragraphs[paragraphWithCursor ?? 0];

                    // Find the first text node with content
                    let textNode = null;
                    for (
                      let i = 0;
                      i < targetParagraph.childNodes.length;
                      i++
                    ) {
                      const node = targetParagraph.childNodes[i];
                      if (
                        node.nodeType === Node.TEXT_NODE &&
                        node.textContent &&
                        node.textContent.trim().length > 0
                      ) {
                        textNode = node;
                        break;
                      }
                    }

                    // If no text node with content was found, use the first text node or the paragraph itself
                    if (!textNode) {
                      textNode =
                        targetParagraph.firstChild &&
                        targetParagraph.firstChild.nodeType === Node.TEXT_NODE
                          ? targetParagraph.firstChild
                          : targetParagraph;
                    }

                    if (textNode) {
                      // Get cursor position from enhanced info if available
                      // Otherwise position at the end
                      const cursorPosition =
                        cursorInfo?.textOffset !== undefined
                          ? Math.min(
                              cursorInfo.textOffset,
                              textNode.textContent?.length || 0
                            )
                          : textNode.textContent?.length || 0;

                      console.log(
                        "[LoadFast] Using cursor position:",
                        cursorPosition,
                        "instead of end position:",
                        textNode.textContent?.length || 0
                      );

                      // Check if we're dealing with double quotes and need specific positioning
                      const textContent = textNode.textContent || "";
                      let finalPosition = cursorPosition;

                      if (textContent.includes('""')) {
                        const doubleQuotePos = textContent.indexOf('""');
                        if (doubleQuotePos !== -1) {
                          // Position cursor between quotes
                          finalPosition = doubleQuotePos + 1;
                          console.log(
                            "[LoadFast] Found double quotes, positioning at:",
                            finalPosition
                          );
                          this.debugDoubleQuoteCursor(textNode, finalPosition);
                        }
                      }

                      const range = document.createRange();

                      try {
                        // Use our calculated position instead of always using the end
                        console.log(
                          "[LoadFast] Setting final cursor position to:",
                          finalPosition
                        );
                        range.setStart(textNode, finalPosition);
                        range.setEnd(textNode, finalPosition);
                      } catch (error) {
                        // Fallback if we can't position at exact offset
                        range.selectNodeContents(targetParagraph);
                        range.collapse(false);
                      }

                      // Apply the range
                      selection.removeAllRanges();
                      selection.addRange(range);

                      // Make sure the editor is focused
                      (proseMirrorEditor as HTMLElement).focus();

                      // Dispatch events to ensure ProseMirror recognizes the change
                      // Use multiple events to maximize compatibility
                      proseMirrorEditor.dispatchEvent(
                        new Event("focus", { bubbles: true })
                      );
                      document.dispatchEvent(
                        new MouseEvent("mouseup", { bubbles: true })
                      );

                      console.log(
                        "[LoadFast] Directly positioning cursor, no additional movements"
                      );

                      // DO NOT simulate cursor movement as it moves cursor to end
                      // Instead, just ensure the editor has focus and cursor is visible
                      setTimeout(() => {
                        // Just re-focus to ensure cursor is visible without moving it
                        (proseMirrorEditor as HTMLElement).focus();

                        // This helps make the cursor visible without moving it
                        document.dispatchEvent(
                          new MouseEvent("mouseup", { bubbles: true })
                        );
                      }, 10);

                      console.log(
                        "[LoadFast] Direct paragraph positioning successful:",
                        {
                          paragraphIndex: paragraphWithCursor,
                          text: textNode.textContent,
                          position: finalPosition,
                        }
                      );

                      return; // Skip standard positioning
                    }
                  }
                } catch (error) {
                  console.error(
                    "[LoadFast] Error in direct paragraph positioning:",
                    error
                  );
                }
              }

              // Fall back to standard positioning if paragraph approach failed
              this.positionCursorAfterInsertion(
                proseMirrorEditor as HTMLElement,
                cursorPosition,
                true
              );
            } catch (error) {
              console.error(
                "[LoadFast] Error during cursor positioning:",
                error
              );
            }
          }, 75); // Increased timeout to give editor more time to process
        }

        return result;
      }

      // Standard approach for non-ProseMirror editors
      const range = selection.getRangeAt(0);

      console.log("[LoadFast] Claude inserting text (standard method):", {
        format: options?.format,
        textLength: contentToInsert.length,
        text: contentToInsert.substring(0, 100), // Log first 100 chars to avoid huge logs
        hasCursorMarker,
        cursorPosition,
      });

      // Special handling for HTML content
      if (options?.format === "html") {
        // Extract paragraphs from HTML
        let paragraphs = this.extractParagraphsFromHtml(contentToInsert);
        console.log("[LoadFast] Final paragraphs:", paragraphs);

        // Clear existing content
        range.deleteContents();

        // Standard insertion with line breaks
        paragraphs.forEach((paragraph, index) => {
          // Skip empty paragraphs
          if (!paragraph.trim()) return;

          console.log(
            `[LoadFast] Inserting paragraph ${index + 1}:`,
            paragraph
          );

          // Insert the paragraph text
          const textNode = document.createTextNode(paragraph);
          range.insertNode(textNode);
          range.collapse(false);

          // Add single line break between paragraphs (not after the last one)
          if (index < paragraphs.length - 1) {
            // Insert single <br> element to create paragraph spacing
            console.log(
              `[LoadFast] Adding paragraph break after paragraph ${index + 1}`
            );
            range.insertNode(document.createElement("br"));
            range.collapse(false);
          }
        });
      } else {
        // For plain text, handle newlines properly
        console.log("[LoadFast] Processing plain text");

        // Split text by newlines
        const lines = contentToInsert.split(/\r?\n/);
        console.log("[LoadFast] Plain text lines:", lines);

        // Clear existing content
        range.deleteContents();

        // Standard text insertion with line breaks
        lines.forEach((line, index) => {
          // Insert the line (even if empty to preserve spacing)
          const textNode = document.createTextNode(line);
          range.insertNode(textNode);
          range.collapse(false);

          // Add single line break between lines (not after the last one)
          if (index < lines.length - 1) {
            console.log(`[LoadFast] Adding line break after line ${index + 1}`);
            range.insertNode(document.createElement("br"));
            range.collapse(false);
          }
        });
      }

      // Position cursor if marker was present
      if (hasCursorMarker && cursorPosition >= 0) {
        console.log(
          "[LoadFast] Positioning cursor in standard editor at position:",
          cursorPosition
        );
        setTimeout(() => {
          this.positionCursorAfterInsertion(element, cursorPosition, true);
        }, 10);
      } else {
        // Ensure cursor is at the end
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
      }

      // Dispatch events to notify the editor of changes
      element.dispatchEvent(new InputEvent("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));

      return {
        success: true,
        method: options?.format === "html" ? "claude-html" : "claude-text",
      };
    } catch (error) {
      console.error("[LoadFast] Error inserting text in Claude:", error);
      return {
        success: false,
        method: "claude",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  /**
   * Helper method to insert content using ProseMirror's own API if available
   * This is an advanced approach that requires direct access to ProseMirror's internals
   */
  private insertUsingProseMirrorAPI(
    view: any,
    paragraphs: string[]
  ): InsertionResult {
    try {
      // Access the editor state and schema
      const { state, dispatch } = view;
      const { schema, selection, tr } = state;

      // Only proceed if we have the required elements
      if (!schema || !schema.nodes || !schema.nodes.paragraph) {
        throw new Error("Required ProseMirror schema elements not found");
      }

      console.log("[LoadFast] Using ProseMirror schema:", schema.nodes);

      // Create a transaction
      let transaction = tr.deleteSelection();

      // Build a proper document fragment with paragraphs
      const nodes = paragraphs
        .filter((p) => p.trim().length > 0)
        .map((content) => {
          console.log(`[LoadFast] Creating paragraph node with: ${content}`);
          // Create a paragraph node with text content
          return schema.nodes.paragraph.create(
            null,
            content ? [schema.text(content)] : []
          );
        });

      console.log(`[LoadFast] Created ${nodes.length} paragraph nodes`);

      // Insert all paragraph nodes at the current selection
      if (nodes.length > 0) {
        const fragment = schema.nodes.doc.createChecked(null, nodes);
        transaction = transaction.replaceSelection(fragment);
      }

      // Dispatch the transaction
      dispatch(transaction);

      return {
        success: true,
        method: "claude-prosemirror-api",
      };
    } catch (error) {
      console.error("[LoadFast] ProseMirror API error:", error);
      throw error;
    }
  }

  /**
   * Helper function to verify double quote position
   */
  private debugDoubleQuoteCursor(textNode: Node, cursorOffset: number): void {
    const textContent = textNode.textContent || "";
    console.log("[LoadFast][Debug] Double quote cursor check:", {
      fullText: JSON.stringify(textContent),
      cursorOffset: cursorOffset,
      charAtPos: textContent[cursorOffset] || "none",
      charBefore: textContent[cursorOffset - 1] || "none",
      charAfter: textContent[cursorOffset] || "none",
      quotePos: textContent.indexOf('""'),
      hasTwoConsecutiveQuotes: textContent.includes('""'),
    });
  }

  /**
   * Helper method to extract paragraphs from HTML content
   */
  private extractParagraphsFromHtml(html: string): string[] {
    console.log("[LoadFast] Extracting paragraphs from HTML:", html);

    // Find cursor position information before processing the HTML
    // This will help us maintain the cursor position even when span tags are removed
    const cursorInfo = this.extractCursorPositionInfo(html);
    console.log("[LoadFast] Cursor position info:", cursorInfo);

    // Check if this has a specific paragraph structure we need to handle
    const isParagraphStructure = /<p>.*?<\/p>/.test(html);
    console.log("[LoadFast] Is paragraph structure:", isParagraphStructure);

    // Check if we need to preserve trailing spaces (for cursor positioning)
    const hasTrailingSpace =
      /<p>.*?\s+<\/p>/.test(html) || html.includes("{cursor}");
    console.log(
      "[LoadFast] Has trailing space in paragraph or cursor marker:",
      hasTrailingSpace
    );

    let paragraphs: string[] = [];

    if (isParagraphStructure) {
      // For HTML with paragraph tags, extract content from each <p> tag
      console.log("[LoadFast] Processing HTML with paragraph tags");

      // Normalize the HTML to remove unnecessary whitespace but PRESERVE spaces inside paragraphs
      // Only collapse spaces between tags, not within tags
      const normalizedHtml = html.replace(/>\s+</g, "><").trim();

      // Use a more reliable approach with DOM parser
      const parser = new DOMParser();
      const doc = parser.parseFromString(
        `<div>${normalizedHtml}</div>`,
        "text/html"
      );

      // Get all paragraph elements
      const pElements = doc.querySelectorAll("p");

      if (pElements.length > 0) {
        console.log(`[LoadFast] Found ${pElements.length} paragraph elements`);

        // Extract text from each paragraph
        pElements.forEach((p, index) => {
          // Get raw text content without trimming trailing spaces
          const rawText = p.textContent || "";

          // Only trim leading spaces, preserve trailing spaces
          const processedText = rawText.replace(/^\s+/, "");

          // If this paragraph contains the cursor, handle it specially
          if (cursorInfo && cursorInfo.paragraphIndex === index) {
            console.log(
              `[LoadFast] Paragraph ${index + 1} contains cursor at offset ${
                cursorInfo.textOffset
              }`
            );

            // For cursor in middle of text, we need to preserve the exact structure
            paragraphs.push(processedText);

            // Make sure this specific position is logged
            console.log(
              `[LoadFast] Paragraph ${index + 1} with cursor:`,
              JSON.stringify(processedText)
            );
          } else {
            // Add to paragraphs array regardless of whether it's empty
            paragraphs.push(processedText);
            console.log(
              `[LoadFast] Paragraph ${index + 1}:`,
              JSON.stringify(processedText)
            );
          }
        });
      } else {
        // Fallback: try regex if DOM parser didn't work
        console.log(
          "[LoadFast] DOM parser didn't find paragraphs, using regex fallback"
        );

        // Extract paragraphs with regex with trailing whitespace preservation
        const matches = normalizedHtml.match(/<p>(.*?)<\/p>/g);

        if (matches && matches.length > 0) {
          paragraphs = matches
            .map((p) => {
              return p
                .replace(/<p>(.*?)<\/p>/, "$1")
                .replace(/<br\s*\/?>/gi, "\n")
                .replace(/<[^>]*>/g, "")
                .replace(/^\s+/, ""); // Remove leading whitespace only
              // Note: Not trimming trailing whitespace to preserve proper cursor position
            })
            .filter((p) => p.length > 0);

          console.log(
            "[LoadFast] Extracted paragraphs via regex:",
            paragraphs.map((p) => JSON.stringify(p))
          );
        }
      }
    } else {
      // For plain text with HTML formatting
      console.log("[LoadFast] Processing HTML without paragraph tags");

      // Remove all HTML tags but preserve whitespace structure
      const plainText = html
        .replace(/<br\s*\/?>/gi, "\n") // Convert BR to newlines
        .replace(/<div>(.*?)<\/div>/gi, "$1\n") // Convert divs to newlines
        .replace(/<[^>]*>/g, "") // Remove other HTML tags
        .replace(/&nbsp;/g, " "); // Convert non-breaking spaces

      // Split by double newlines to get paragraphs, but preserve trailing whitespace
      paragraphs = plainText.split(/\n{2,}/).map((p) => p.replace(/^\s+/, "")); // Only trim leading spaces

      console.log(
        "[LoadFast] Extracted paragraphs from plain text:",
        paragraphs.map((p) => JSON.stringify(p))
      );
    }

    // Safety check - if no paragraphs extracted, create a single paragraph with text
    if (paragraphs.length === 0) {
      // Last resort: just strip all HTML tags and use as one paragraph
      const plainText = html.replace(/<[^>]*>/g, "");

      if (plainText) {
        paragraphs = [plainText];
        console.log(
          "[LoadFast] Using fallback paragraph extraction:",
          plainText
        );
      }
    }

    return paragraphs;
  }

  /**
   * Extract cursor position information from HTML with spans
   * This helps us identify where the cursor should be positioned in plain text
   * after ProseMirror strips out span tags
   */
  private extractCursorPositionInfo(html: string): {
    paragraphIndex: number;
    textOffset: number;
    needsSpace: boolean;
    hasMidTextCursor: boolean;
    textAfter: string;
    fullText: string;
  } | null {
    try {
      // Log the HTML we're trying to extract cursor info from
      console.log("[LoadFast] Extracting cursor info from:", html);

      // Handle case with cursor marker span
      const spanCursorRegex =
        /<p>(.*?)<span[^>]*?(?:cursor-marker|{cursor})[^>]*?>(.*?)<\/span>(.*?)<\/p>/gi;
      const cursorMarkerMatches = [...html.matchAll(spanCursorRegex)];

      if (cursorMarkerMatches.length > 0) {
        // Find which paragraph has the cursor marker
        const htmlLines = html.split("</p>");
        let paragraphIndex = -1;

        for (let i = 0; i < htmlLines.length; i++) {
          if (
            htmlLines[i].includes("cursor-marker") ||
            htmlLines[i].includes("{cursor}")
          ) {
            paragraphIndex = i;
            break;
          }
        }

        if (paragraphIndex >= 0) {
          const match = cursorMarkerMatches[0];
          const textBefore = match[1] ? match[1].replace(/<[^>]*>/g, "") : "";
          const spanContent = match[2] ? match[2].replace(/<[^>]*>/g, "") : "";
          const textAfter = match[3] ? match[3].replace(/<[^>]*>/g, "") : "";

          console.log("[LoadFast] Cursor marker span found:", {
            paragraphIndex,
            textBefore,
            spanContent,
            textAfter,
          });

          // Calculate text offset - where to place cursor in plain text
          const textOffset = textBefore.length;
          const needsSpace = spanContent.trim().length > 0;

          // Store information about what comes after the cursor for mid-text cursor positioning
          const hasMidTextCursor =
            textBefore.trim().length > 0 && textAfter.trim().length > 0;

          return {
            paragraphIndex,
            textOffset,
            needsSpace,
            hasMidTextCursor: hasMidTextCursor,
            textAfter: textAfter,
            fullText: textBefore + (spanContent.trim() || "") + textAfter,
          };
        }
      }

      // Handle specific case with double quotes like in "Hello "" world"
      // This needs to be checked before the generic text cursor case
      if (html.includes('""')) {
        console.log("[LoadFast] Detected double quotes pattern in:", html);
        // Find which paragraph has the double quotes
        const paragraphs = html.split("</p>");
        let paragraphIndex = -1;

        for (let i = 0; i < paragraphs.length; i++) {
          if (paragraphs[i].includes('""')) {
            paragraphIndex = i;
            break;
          }
        }

        if (paragraphIndex >= 0) {
          // Now find the position of the double quotes
          const plainText = paragraphs[paragraphIndex].replace(/<[^>]*>/g, "");
          const doubleQuotePos = plainText.indexOf('""');

          if (doubleQuotePos !== -1) {
            console.log("[LoadFast] Double quotes cursor pattern found:", {
              paragraphIndex,
              plainText,
              doubleQuotePos,
            });

            // Extract the text before and after the double quotes
            const textBefore = plainText.substring(0, doubleQuotePos + 1);
            const textAfter = plainText.substring(doubleQuotePos + 1);

            return {
              paragraphIndex,
              textOffset: doubleQuotePos + 1, // Position between quotes
              needsSpace: false,
              hasMidTextCursor: false,
              textAfter: textAfter,
              fullText: plainText,
            };
          }
        }
      }

      // Handle case with {cursor} directly in text
      const textCursorRegex = /<p>(.*?){cursor}(.*?)<\/p>/gi;
      const textCursorMatches = [...html.matchAll(textCursorRegex)];

      if (textCursorMatches.length > 0) {
        // Find which paragraph has the cursor marker
        const htmlLines = html.split("</p>");
        let paragraphIndex = -1;

        for (let i = 0; i < htmlLines.length; i++) {
          if (htmlLines[i].includes("{cursor}")) {
            paragraphIndex = i;
            break;
          }
        }

        if (paragraphIndex >= 0) {
          const match = textCursorMatches[0];
          const textBefore = match[1] ? match[1].replace(/<[^>]*>/g, "") : "";
          const textAfter = match[2] ? match[2].replace(/<[^>]*>/g, "") : "";

          console.log("[LoadFast] Text cursor marker found:", {
            paragraphIndex,
            textBefore,
            textAfter,
          });

          // Calculate where to place cursor in plain text
          const textOffset = textBefore.length;
          const hasMidTextCursor =
            textBefore.trim().length > 0 && textAfter.trim().length > 0;

          return {
            paragraphIndex,
            textOffset,
            needsSpace: false,
            hasMidTextCursor: hasMidTextCursor,
            textAfter: textAfter,
            fullText: textBefore + textAfter,
          };
        }
      }

      // Handle specific case with quotes like in "Hello "{cursor}" world"
      const quoteCursorRegex = /<p>(.*?)["']({cursor})["'](.*?)<\/p>/gi;
      const quoteCursorMatches = [...html.matchAll(quoteCursorRegex)];

      if (quoteCursorMatches.length > 0) {
        // Find which paragraph has the cursor marker
        const htmlLines = html.split("</p>");
        let paragraphIndex = -1;

        for (let i = 0; i < htmlLines.length; i++) {
          if (htmlLines[i].includes("{cursor}")) {
            paragraphIndex = i;
            break;
          }
        }

        if (paragraphIndex >= 0) {
          const match = quoteCursorMatches[0];
          const textBefore = match[1] ? match[1].replace(/<[^>]*>/g, "") : "";
          const textAfter = match[3] ? match[3].replace(/<[^>]*>/g, "") : "";

          console.log("[LoadFast] Quote cursor marker found:", {
            paragraphIndex,
            textBefore,
            textAfter,
          });

          // For quote patterns like "Hello "{cursor}" world", position between quotes
          const textOffset = textBefore.length + 1; // +1 to account for the first quote

          return {
            paragraphIndex,
            textOffset,
            needsSpace: false,
            hasMidTextCursor: true,
            textAfter: textAfter,
            fullText: textBefore + '""' + textAfter,
          };
        }
      }

      return null;
    } catch (error) {
      console.error("[LoadFast] Error extracting cursor position:", error);
      return null;
    }
  }

  /**
   * Helper method to insert content by injecting a script that can access ProseMirror's internal API
   * This is a last resort approach that we'll add before the fallback
   */
  private async injectProseMirrorScript(
    editor: HTMLElement,
    paragraphs: string[]
  ): Promise<boolean> {
    try {
      console.log("[LoadFast] Attempting to inject ProseMirror script");

      // Give the editor a unique ID we can target
      const editorId = `prosemirror-editor-${Date.now()}`;
      editor.id = editorId;

      // Create a script that will run in the page context and can access ProseMirror's internals
      const script = document.createElement("script");

      // Escape the paragraphs for safe JSON serialization
      const escapedParagraphs = JSON.stringify(paragraphs);

      // Create the script content - this will run in the page context
      script.textContent = `
        (function() {
          try {
            console.log("[LoadFast Injected] Starting ProseMirror insertion");
            
            // Get the editor element
            const editor = document.getElementById("${editorId}");
            if (!editor) {
              console.error("[LoadFast Injected] Could not find editor element");
              return false;
            }
            
            // Get ProseMirror view from the editor
            const view = editor._pmView || editor.pmView || 
                        window.__prosemirror_view || 
                        editor.__prosemirror_view;
                        
            if (!view) {
              console.error("[LoadFast Injected] Could not find ProseMirror view");
              return false;
            }
            
            console.log("[LoadFast Injected] Found ProseMirror view");
            
            // Get paragraphs from the serialized JSON
            const paragraphs = ${escapedParagraphs};
            
            // Work with the state and schema
            const { state, dispatch } = view;
            const { schema } = state;
            
            if (!schema.nodes || !schema.nodes.paragraph) {
              console.error("[LoadFast Injected] Schema is missing paragraph node");
              return false;
            }
            
            // Create a transaction
            let tr = state.tr;
            
            // Delete current selection
            tr = tr.deleteSelection();
            
            // Create paragraph nodes
            const nodes = paragraphs
              .filter(text => text.trim())
              .map(text => {
                // Create a paragraph with text content
                return schema.nodes.paragraph.create(
                  null,
                  text ? [schema.text(text)] : []
                );
              });
              
            console.log("[LoadFast Injected] Created nodes:", nodes.length);
            
            // If we have nodes to insert
            if (nodes.length > 0) {
              // Create a slice to insert
              const slice = new window.ProseMirror.Slice(
                new window.ProseMirror.Fragment(nodes),
                0, 0
              );
              
              // Insert the slice at the current selection
              tr = tr.replaceSelection(slice);
              
              // Dispatch the transaction
              dispatch(tr);
              console.log("[LoadFast Injected] Dispatched transaction");
              return true;
            }
            
            return false;
          } catch (error) {
            console.error("[LoadFast Injected] Error:", error);
            return false;
          }
        })();
      `;

      // Add the script to the document
      document.head.appendChild(script);

      // Clean up
      setTimeout(() => {
        script.remove();
        if (editor.id === editorId) {
          editor.removeAttribute("id");
        }
      }, 500);

      return true;
    } catch (error) {
      console.error("[LoadFast] Script injection error:", error);
      return false;
    }
  }

  /**
   * Helper method to simulate pressing Enter key to create a new paragraph in ProseMirror
   */
  private simulateEnterKey(editor: HTMLElement): void {
    console.log("[LoadFast] Simulating Enter key press");

    // Create and dispatch keydown event
    const keydownEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
      composed: true, // Important for shadow DOM
    });
    editor.dispatchEvent(keydownEvent);

    // Dispatch input event with insertParagraph type
    const inputEvent = new InputEvent("input", {
      inputType: "insertParagraph",
      data: null,
      bubbles: true,
      cancelable: true,
    });
    editor.dispatchEvent(inputEvent);

    // Create and dispatch keyup event
    const keyupEvent = new KeyboardEvent("keyup", {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    editor.dispatchEvent(keyupEvent);
  }

  private async insertTextIntoProseMirror(
    editor: HTMLElement,
    text: string,
    options?: {
      format?: string;
      hasCursorMarker?: boolean;
      cursorPosition?: number;
      paragraphWithCursor?: number;
    }
  ): Promise<InsertionResult> {
    try {
      console.log("[LoadFast] Using Claude ProseMirror insertion method");

      // Focus the editor first
      editor.focus();

      if (options?.format === "html") {
        // Get cursor marker info from options instead of recalculating
        const originalHasCursorMarker = options?.hasCursorMarker || false;
        const paragraphWithCursor = options?.paragraphWithCursor || -1;

        console.log("[LoadFast] Original cursor info from options:", {
          hasCursorMarker: originalHasCursorMarker,
          paragraphWithCursor,
          cursorPosition: options?.cursorPosition,
        });

        // Check if there was a space before the cursor marker in the original content
        const originalHtml = text;
        const hadSpaceBeforeCursor = originalHtml.includes(" {cursor}");
        console.log("[LoadFast] Space before cursor:", hadSpaceBeforeCursor);

        // Extract paragraphs and check for cursor position
        const paragraphs = this.extractParagraphsFromHtml(text);

        // Get cursor positioning information before processing further
        const cursorInfo = this.extractCursorPositionInfo(text);
        console.log("[LoadFast] Enhanced cursor info:", cursorInfo);

        // Special detection for double quotes pattern (happens with quote snippets)
        const hasDoubleQuotes = paragraphs.some((p) => p.includes('""'));

        // Detect cursor position in quotes
        const hasCursorInQuotes =
          text.includes('"{cursor}"') ||
          text.includes("'{cursor}'") ||
          /"[^"]*{cursor}[^"]*"/i.test(text) ||
          /'[^']*{cursor}[^']*'/i.test(text) ||
          hasDoubleQuotes;

        // Detect if this is a mid-text cursor case like "this {cursor}is now working"
        const hasMidTextCursor = cursorInfo?.hasMidTextCursor || false;

        console.log(
          "[LoadFast] Has cursor in quotes:",
          hasCursorInQuotes,
          "Has double quotes:",
          hasDoubleQuotes,
          "Mid-text cursor:",
          hasMidTextCursor
        );

        console.log(
          "[LoadFast] Paragraphs to insert:",
          paragraphs.map((p) => JSON.stringify(p))
        );

        // Add a new approach that's specifically tailored to Claude's ProseMirror implementation
        try {
          console.log("[LoadFast] Using one-shot insertion for Claude");

          // Get the current selection
          const selection = window.getSelection();
          if (!selection || !selection.rangeCount) {
            throw new Error("No selection found");
          }

          // Delete any selected content first
          const range = selection.getRangeAt(0);
          range.deleteContents();

          // Instead of inserting paragraphs one by one with Enter key simulation,
          // join them with newlines and insert all at once
          const combinedText = paragraphs.join("\n");
          console.log(
            "[LoadFast] Inserting combined text:",
            JSON.stringify(combinedText)
          );

          // Store cursor position before insertion for later reference
          const originalInsertionPosition = range.startOffset;
          console.log(
            "[LoadFast] Original insertion position:",
            originalInsertionPosition
          );

          // Insert all text at once using execCommand for better compatibility
          document.execCommand("insertText", false, combinedText);

          // Fire input event to ensure editor updates
          editor.dispatchEvent(
            new InputEvent("input", {
              bubbles: true,
              cancelable: false,
            })
          );

          console.log("[LoadFast] All paragraphs inserted at once");

          // Special direct cursor positioning for paragraphs
          if (originalHasCursorMarker) {
            // Wait a bit longer for ProseMirror to finish processing the insertion
            setTimeout(() => {
              try {
                // Find all paragraphs
                const allParagraphs = editor.querySelectorAll("p");
                console.log(
                  "[LoadFast] Found paragraphs for positioning:",
                  allParagraphs.length
                );

                // Determine target paragraph using enhanced cursor info if available
                const targetParaIndex = cursorInfo
                  ? cursorInfo.paragraphIndex
                  : paragraphWithCursor >= 0
                  ? paragraphWithCursor
                  : 0;

                if (allParagraphs.length > targetParaIndex) {
                  const targetParagraph = allParagraphs[targetParaIndex];
                  // Make sure we get either the first text node or the paragraph itself if no text nodes
                  let textNode = null;

                  // Find the first text node that has content
                  for (let i = 0; i < targetParagraph.childNodes.length; i++) {
                    const node = targetParagraph.childNodes[i];
                    if (
                      node.nodeType === Node.TEXT_NODE &&
                      node.textContent &&
                      node.textContent.trim().length > 0
                    ) {
                      textNode = node;
                      break;
                    }
                  }

                  // If no text node with content was found, use the first text node or the paragraph itself
                  if (!textNode) {
                    textNode =
                      targetParagraph.firstChild &&
                      targetParagraph.firstChild.nodeType === Node.TEXT_NODE
                        ? targetParagraph.firstChild
                        : targetParagraph;
                  }

                  if (textNode) {
                    const textContent = textNode.textContent || "";

                    // Calculate the exact offset to place the cursor based on enhanced info
                    let cursorOffset = textContent.length; // Default to end of text

                    // Special handling for mid-text cursor placement ("this {cursor}is now working")
                    if (
                      hasMidTextCursor &&
                      cursorInfo?.textOffset !== undefined
                    ) {
                      console.log(
                        "[LoadFast] Handling mid-text cursor positioning"
                      );

                      // For cases where cursor should be in middle of text, use exact offset
                      cursorOffset = Math.min(
                        cursorInfo.textOffset,
                        textContent.length
                      );

                      // Special case for "this {cursor}is now working" where textAfter helps confirm position
                      if (
                        cursorInfo.textAfter &&
                        textContent.includes(cursorInfo.textAfter.trim())
                      ) {
                        // Find where the "is now working" part starts to confirm position
                        const afterTextPos = textContent.indexOf(
                          cursorInfo.textAfter.trim()
                        );
                        if (afterTextPos > 0) {
                          console.log(
                            "[LoadFast] Confirmed mid-text position with after-text at:",
                            afterTextPos
                          );
                          cursorOffset = afterTextPos;
                        }
                      }
                    }
                    // Special handling for quote patterns like in "Hello "" world"
                    else if (hasDoubleQuotes) {
                      const doubleQuotePos = textContent.indexOf('""');
                      if (doubleQuotePos !== -1) {
                        console.log(
                          "[LoadFast] Found double quotes at position:",
                          doubleQuotePos
                        );

                        // Add debugging output
                        this.debugDoubleQuoteCursor(
                          textNode,
                          doubleQuotePos + 1
                        );

                        // Position between the quotes (after the first quote)
                        cursorOffset = doubleQuotePos + 1;

                        // Force the cursor position to be exactly between quotes
                        // This is critical for the "hello" trigger to work properly
                        console.log(
                          "[LoadFast] Forcing cursor position between quotes:",
                          cursorOffset
                        );
                      }
                    }
                    // If we have more precise information from cursor extraction
                    else if (
                      cursorInfo &&
                      cursorInfo.textOffset !== undefined
                    ) {
                      // Use the extracted offset, but ensure it's within bounds
                      cursorOffset = Math.min(
                        cursorInfo.textOffset,
                        textContent.length
                      );

                      // Special handling for quote patterns
                      if (hasCursorInQuotes) {
                        // Try to find position between quotes
                        const doubleQuotePos = textContent.indexOf('""');
                        if (doubleQuotePos !== -1) {
                          cursorOffset = doubleQuotePos + 1; // Position between the quotes
                        }

                        const singleQuotePos = textContent.indexOf("''");
                        if (singleQuotePos !== -1) {
                          cursorOffset = singleQuotePos + 1; // Position between the quotes
                        }
                      }
                    }

                    console.log(
                      "[LoadFast] Calculated cursor offset:",
                      cursorOffset,
                      "in text:",
                      JSON.stringify(textContent)
                    );

                    // If the original HTML had a space before the cursor marker
                    // but it's not in the inserted text, we need to add it
                    if (
                      (hadSpaceBeforeCursor || cursorInfo?.needsSpace) &&
                      cursorOffset > 0 &&
                      textContent[cursorOffset - 1] !== " "
                    ) {
                      try {
                        // Use better space handling that works with ProseMirror's internal structure
                        if (textNode.nodeType === Node.TEXT_NODE) {
                          const newText =
                            textContent.substring(0, cursorOffset) +
                            " " +
                            textContent.substring(cursorOffset);
                          textNode.textContent = newText;

                          // Adjust cursor offset after adding the space
                          cursorOffset += 1;
                        } else {
                          // If not a text node, create one with space
                          const spaceNode = document.createTextNode(" ");
                          targetParagraph.appendChild(spaceNode);
                        }

                        // Dispatch input event to ensure ProseMirror recognizes the change
                        editor.dispatchEvent(
                          new InputEvent("input", {
                            bubbles: true,
                            cancelable: false,
                          })
                        );
                      } catch (spaceError) {
                        console.error(
                          "[LoadFast] Error adding space:",
                          spaceError
                        );
                      }
                    }

                    // Get updated content after any modifications
                    const finalText =
                      textNode.nodeType === Node.TEXT_NODE
                        ? textNode.textContent || ""
                        : targetParagraph.textContent || "";

                    // Final debug check to make sure we've got the right position
                    if (hasDoubleQuotes && textContent.includes('""')) {
                      this.debugDoubleQuoteCursor(textNode, cursorOffset);
                      console.log(
                        "[LoadFast] Final double quote cursor check - position set to:",
                        cursorOffset
                      );
                    } else if (hasMidTextCursor) {
                      console.log(
                        "[LoadFast] Final mid-text cursor check - position set to:",
                        cursorOffset
                      );
                    }

                    // Position cursor at the calculated position
                    const range = document.createRange();
                    const positionAtEnd = cursorOffset; // Don't recalculate - use our carefully determined position

                    try {
                      // Try to position at calculated offset in text node
                      console.log(
                        "[LoadFast] Setting cursor range with exact position:",
                        positionAtEnd
                      );
                      range.setStart(textNode, positionAtEnd);
                      range.setEnd(textNode, positionAtEnd);
                    } catch (positionError) {
                      console.error(
                        "[LoadFast] Error setting position in text node, using fallback",
                        positionError
                      );

                      // Fallback: position at the end of paragraph
                      range.selectNodeContents(targetParagraph);
                      range.collapse(false);
                    }

                    console.log(
                      "[LoadFast] Directly positioning cursor in paragraph:",
                      {
                        paragraphIndex: targetParaIndex,
                        text: JSON.stringify(finalText),
                        position: positionAtEnd,
                        hadSpaceBeforeCursor,
                        cursorInfo,
                      }
                    );

                    // Apply the range
                    selection.removeAllRanges();
                    selection.addRange(range);

                    // Make sure the editor is focused
                    editor.focus();

                    // Dispatch events to ensure ProseMirror recognizes the change
                    // Use multiple events to maximize compatibility
                    editor.dispatchEvent(new Event("focus", { bubbles: true }));
                    document.dispatchEvent(
                      new MouseEvent("mouseup", { bubbles: true })
                    );

                    console.log(
                      "[LoadFast] Directly positioning cursor, no additional movements"
                    );

                    // DO NOT simulate cursor movement as it moves cursor to end
                    // Instead, just ensure the editor has focus and cursor is visible
                    setTimeout(() => {
                      // Just re-focus to ensure cursor is visible without moving it
                      editor.focus();

                      // This helps make the cursor visible without moving it
                      document.dispatchEvent(
                        new MouseEvent("mouseup", { bubbles: true })
                      );
                    }, 10);
                  }
                }
              } catch (cursorError) {
                console.error(
                  "[LoadFast] Error in direct cursor positioning:",
                  cursorError
                );
              }
            }, 50);
          }

          return {
            success: true,
            method: "claude-prosemirror-combined",
          };
        } catch (oneError) {
          console.error("[LoadFast] One-shot insertion failed:", oneError);
        }

        // Try fragment approach as an alternative that doesn't use Enter keys
        try {
          console.log("[LoadFast] Using fragment approach for Claude");

          // Get selection
          const selection = window.getSelection();
          if (!selection || !selection.rangeCount) {
            throw new Error("No selection found");
          }

          // Clear selection
          const range = selection.getRangeAt(0);
          range.deleteContents();

          // Create a fragment with text nodes and BR elements
          const fragment = document.createDocumentFragment();

          paragraphs.forEach((paragraph, i) => {
            if (!paragraph.trim() && paragraph.length === 0) return;

            // Add the paragraph text
            fragment.appendChild(document.createTextNode(paragraph));

            // Add single line break between paragraphs (not after the last one)
            if (i < paragraphs.length - 1) {
              // Use specific Claude ProseMirror classes if available for breaks
              const br1 = document.createElement("br");
              fragment.appendChild(br1);
            }
          });

          // Insert the entire fragment at once to avoid multiple DOM operations
          range.insertNode(fragment);

          // Special cursor positioning if needed
          if (originalHasCursorMarker && paragraphWithCursor >= 0) {
            setTimeout(() => {
              try {
                // Try to find and position at the second paragraph ("check")
                const allParagraphs = editor.querySelectorAll("p");
                if (allParagraphs.length > 1) {
                  const targetParagraph = allParagraphs[1];
                  const textNode =
                    (targetParagraph.firstChild as Text) || targetParagraph;

                  // Position cursor at end of "check" text
                  if (textNode) {
                    const textContent = textNode.textContent || "";

                    // If space should be there but isn't, try to add it
                    if (hadSpaceBeforeCursor && !textContent.endsWith(" ")) {
                      try {
                        // Clone the range to avoid modifying the current selection
                        const appendRange = document.createRange();
                        appendRange.setStartAfter(textNode);
                        appendRange.setEndAfter(textNode);
                        appendRange.insertNode(document.createTextNode(" "));
                      } catch (spaceError) {
                        console.error(
                          "[LoadFast] Error adding space:",
                          spaceError
                        );
                      }
                    }

                    // Now get the updated content
                    const finalText = targetParagraph.textContent || "";

                    const range = document.createRange();
                    range.setStart(textNode, finalText.length);
                    range.setEnd(textNode, finalText.length);

                    selection.removeAllRanges();
                    selection.addRange(range);
                    editor.focus();

                    console.log(
                      "[LoadFast] Fragment approach - positioned cursor at:",
                      {
                        paragraph: JSON.stringify(finalText),
                        position: finalText.length,
                        hadSpaceBeforeCursor,
                      }
                    );

                    // Additional events to help force cursor visibility without moving it
                    editor.dispatchEvent(new Event("focus", { bubbles: true }));
                    document.dispatchEvent(
                      new MouseEvent("mouseup", { bubbles: true })
                    );
                  }
                }
              } catch (error) {
                console.error(
                  "[LoadFast] Fragment cursor positioning error:",
                  error
                );
              }
            }, 50);
          } else {
            // Default cursor position at the end
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
          }

          // Dispatch input event to ensure editor updates
          editor.dispatchEvent(new InputEvent("input", { bubbles: true }));

          console.log("[LoadFast] Paragraphs inserted using fragment");

          return {
            success: true,
            method: "claude-prosemirror-fragment",
          };
        } catch (fragmentError) {
          console.error("[LoadFast] Fragment insertion failed:", fragmentError);
        }

        // ProseMirror specific approach
        // First attempt: Try to use the undocumented ProseMirror instance directly
        if ((window as any).__prosemirror_view && (editor as any).pmViewDesc) {
          console.log("[LoadFast] Direct ProseMirror API access detected");
          try {
            // Try to access the view and state
            const view = (editor as any).__prosemirror_view;
            if (view && view.dispatch && view.state) {
              console.log("[LoadFast] Using ProseMirror transaction API");
              // This is a deep integration approach - use with caution
              return this.insertUsingProseMirrorAPI(view, paragraphs);
            }
          } catch (pmError) {
            console.error("[LoadFast] ProseMirror API error:", pmError);
            // Continue to fallback methods
          }
        }

        // Try script injection approach to access ProseMirror internals
        try {
          console.log("[LoadFast] Attempting script injection approach");
          const success = await this.injectProseMirrorScript(
            editor,
            paragraphs
          );
          if (success) {
            console.log("[LoadFast] Script injection successful");
            return {
              success: true,
              method: "claude-prosemirror-injected",
            };
          }
        } catch (injectionError) {
          console.error("[LoadFast] Script injection failed:", injectionError);
        }

        // Second attempt: Try using a keyboard sequence approach
        try {
          console.log(
            "[LoadFast] Using keyboard sequence approach for paragraphs"
          );

          // Get the current selection
          const selection = window.getSelection();
          if (!selection || !selection.rangeCount) {
            throw new Error("No selection found");
          }

          // Get the initial range
          const range = selection.getRangeAt(0);

          // First clear any existing content at cursor
          range.deleteContents();

          // For each paragraph, we'll insert it with proper linefeeds
          // This is the most compatible approach - simulate typing
          for (let i = 0; i < paragraphs.length; i++) {
            const paragraph = paragraphs[i];
            if (!paragraph.trim()) continue;

            console.log(
              `[LoadFast] Inserting paragraph ${i + 1} using execCommand`
            );

            // Insert the paragraph text
            document.execCommand("insertText", false, paragraph);

            // After each paragraph except the last, insert single line break
            if (i < paragraphs.length - 1) {
              console.log(
                `[LoadFast] Adding paragraph break after paragraph ${i + 1}`
              );
              // Create a proper paragraph break using Enter key simulation
              // This is more reliable than inserting raw newlines

              // In ProseMirror, we need to simulate Enter key presses to create proper paragraphs
              // First, dispatch an Enter keydown event
              editor.dispatchEvent(
                new KeyboardEvent("keydown", {
                  key: "Enter",
                  code: "Enter",
                  keyCode: 13,
                  which: 13,
                  bubbles: true,
                  cancelable: true,
                })
              );

              // Then dispatch an Enter keypress event
              editor.dispatchEvent(
                new KeyboardEvent("keypress", {
                  key: "Enter",
                  code: "Enter",
                  keyCode: 13,
                  which: 13,
                  bubbles: true,
                  cancelable: true,
                })
              );

              // Now actually insert the newline using execCommand
              document.execCommand("insertText", false, "\n");

              // Fire an input event to ensure the editor recognizes the change
              editor.dispatchEvent(
                new InputEvent("input", {
                  inputType: "insertParagraph",
                  bubbles: true,
                  cancelable: true,
                })
              );
            }
          }

          // Force ProseMirror to recognize changes with a final input event
          const inputEvent = new InputEvent("input", {
            bubbles: true,
            cancelable: false,
          });
          editor.dispatchEvent(inputEvent);

          return {
            success: true,
            method: "claude-prosemirror-keyboard",
          };
        } catch (keyboardError) {
          console.error("[LoadFast] Keyboard approach failed:", keyboardError);
        }

        // Third attempt: Final approach using direct textContent manipulation and DOM fragments
        console.log("[LoadFast] Using direct DOM insertion as final approach");

        // Try a completely different approach by creating real paragraphs
        try {
          // For Claude's ProseMirror, we need a specific structure
          // Claude seems to prefer separate paragraphs with line breaks
          const selection = window.getSelection();
          if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);

            // Clear existing content
            range.deleteContents();

            // Create fragment for direct DOM insertion
            const fragment = document.createDocumentFragment();

            // Add each paragraph with proper Claude ProseMirror structure
            paragraphs.forEach((content, index) => {
              if (!content.trim()) return;

              console.log(
                `[LoadFast] Adding paragraph ${index + 1} to fragment`
              );

              // Add text node for content
              fragment.appendChild(document.createTextNode(content));

              // Add proper separation between paragraphs (except last one)
              if (index < paragraphs.length - 1) {
                // Claude's ProseMirror uses BR elements with specific classes
                const br1 = document.createElement("br");
                fragment.appendChild(br1);
              }
            });

            // Insert all content at once (more efficient)
            range.insertNode(fragment);

            // Move cursor to end
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);

            // Dispatch a composition end event which helps finalize changes in ProseMirror
            editor.dispatchEvent(
              new CompositionEvent("compositionend", {
                bubbles: true,
                cancelable: true,
              })
            );

            // Also dispatch input event to ensure editor updates
            editor.dispatchEvent(
              new InputEvent("input", {
                bubbles: true,
                cancelable: true,
                inputType: "insertText",
              })
            );

            return {
              success: true,
              method: "claude-prosemirror-dom-fragment",
            };
          }
        } catch (domError) {
          console.error("[LoadFast] DOM approach failed:", domError);
        }
      } else {
        // Plain text insertion with paragraph spacing
        const plainText = text
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0)
          .join("\n");

        document.execCommand("insertText", false, plainText);

        return {
          success: true,
          method: "claude-prosemirror-plaintext",
        };
      }

      // If all approaches fail, try the simplest method
      console.log(
        "[LoadFast] All specialized methods failed, using basic text insertion"
      );

      try {
        // Final fallback: Use single space instead of newlines to avoid triggering Claude search
        const safeContent =
          options?.format === "html"
            ? this.extractParagraphsFromHtml(text).join(" ") // Single space instead of newlines
            : text.replace(/\n/g, " "); // Replace all newlines with a single space

        console.log("[LoadFast] Using safe fallback content:", safeContent);

        // Insert with standard execCommand
        document.execCommand("insertText", false, safeContent);

        // Note: Cursor positioning will be handled by the caller

        return {
          success: true,
          method: "claude-prosemirror-safe-fallback",
        };
      } catch (finalError) {
        console.error("[LoadFast] Safe fallback failed:", finalError);

        // Absolute last resort - just insert plain text
        const plainContent =
          options?.format === "html"
            ? this.extractParagraphsFromHtml(text).join(" ")
            : text;

        document.execCommand("insertText", false, plainContent);

        return {
          success: true,
          method: "claude-prosemirror-fallback",
        };
      }
    } catch (error) {
      console.error("[LoadFast] Error inserting text into ProseMirror:", error);
      return {
        success: false,
        method: "claude-prosemirror",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  public cleanup(): void {
    console.log("[LoadFast] Cleaning up ClaudeHandler");

    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    // Remove listeners
    document.removeEventListener("keydown", this.boundHandleKeydown, true);
    document.removeEventListener("input", this.boundHandleInput, true);

    // Reset state
    this.buffer = "";
    this.isProcessing = false;
    this.isInitialized = false;

    // Remove data handler attribute
    if (document.documentElement.getAttribute("data-handler") === "claude") {
      document.documentElement.removeAttribute("data-handler");
    }

    super.cleanup();
  }
}
