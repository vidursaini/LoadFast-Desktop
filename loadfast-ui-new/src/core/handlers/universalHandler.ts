import { BaseHandler } from "./baseHandler";
import { InsertionResult } from "../formatting/types/FormattingTypes";
import { getSiteConfig, SiteConfig } from "../../config/siteConfig";
import { EditorCapabilities } from "../detection/capabilities";
import {
  convertHtmlToPlainTextWithProperLineBreaks,
  CURSOR_MARKER,
} from "../../utils/cursorUtils";

export class UniversalHandler extends BaseHandler {
  protected config: SiteConfig = getSiteConfig(window.location.hostname);
  protected selectors: string[] = [];
  private static instance: UniversalHandler | null = null;
  private _isInitialized: boolean = false;
  private triggerBuffer: string = "";
  private isProcessing: boolean = false;
  private handleKeyDown: ((event: KeyboardEvent) => void) | null = null;

  constructor() {
    // Only check for existing handler
    if (document.documentElement.getAttribute("data-handler")) {
      console.log(
        "[LoadFast] Another handler is active, skipping UniversalHandler"
      );
      return;
    }

    // Skip initialization on Meta platforms
    const hostname = window.location.hostname.toLowerCase();
    const isMetaPlatform =
      hostname.includes("facebook.com") ||
      hostname.includes("messenger.com") ||
      hostname.includes("instagram.com") ||
      hostname.includes("threads.net");

    if (isMetaPlatform) {
      console.log(
        "[LoadFast] Meta platform detected, skipping UniversalHandler"
      );
      return;
    }

    const universalCapabilities: EditorCapabilities = {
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

    super(universalCapabilities);

    // Update config and selectors after super() call
    this.config = getSiteConfig(window.location.hostname);
    this.selectors = this.config.selectors;

    // Set data-handler attribute
    document.documentElement.setAttribute("data-handler", "universal");
    console.log("[LoadFast] Set handler to universal");
  }

  public initialize(): boolean {
    if (this._isInitialized) {
      console.log("[LoadFast] UniversalHandler already initialized");
      return true;
    }

    try {
      // Check if we're on a Meta platform and skip if so
      const hostname = window.location.hostname.toLowerCase();
      const isMetaPlatform =
        hostname.includes("facebook.com") ||
        hostname.includes("messenger.com") ||
        hostname.includes("instagram.com") ||
        hostname.includes("threads.net");

      if (isMetaPlatform) {
        console.log(
          "[LoadFast] Meta platform detected, skipping UniversalHandler initialization"
        );
        return false;
      }

      // Check if another handler is already active
      if (
        document.documentElement.getAttribute("data-handler") &&
        document.documentElement.getAttribute("data-handler") !== "universal"
      ) {
        console.log(
          "[LoadFast] Another handler is active, skipping UniversalHandler initialization"
        );
        return false;
      }

      console.log("[LoadFast] Initializing UniversalHandler...");
      this.setupKeyboardListener();
      this._isInitialized = true;
      console.log("[LoadFast] UniversalHandler initialized successfully");
      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing UniversalHandler:", error);
      this._isInitialized = false;
      return false;
    }
  }

  public cleanup(): void {
    console.log("[LoadFast] Cleaning up UniversalHandler");

    // Remove keyboard event listener
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown);
      this.handleKeyDown = null;
    }

    // Reset state
    this.triggerBuffer = "";
    this.isProcessing = false;
    this._isInitialized = false;

    // Remove data-handler attribute if it's set to universal
    if (document.documentElement.getAttribute("data-handler") === "universal") {
      document.documentElement.removeAttribute("data-handler");
    }

    // Call parent cleanup
    super.cleanup();

    console.log("[LoadFast] UniversalHandler cleaned up");
  }

  private setupKeyboardListener(): void {
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown);
    }

    this.handleKeyDown = async (event: KeyboardEvent) => {
      const activeElement = document.activeElement as HTMLElement;
      if (!this.isValidTarget(activeElement)) return;

      if (event.key.length === 1 || event.key === ".") {
        this.triggerBuffer += event.key;
        console.log("[LoadFast] Universal buffer updated:", this.triggerBuffer);
        await this.checkTriggers(activeElement);
      } else if (event.key === "Backspace" || event.key === "Delete") {
        this.triggerBuffer = this.triggerBuffer.slice(0, -1);
      } else if (
        event.key === " " ||
        event.key === "Enter" ||
        this.triggerBuffer.length > 30
      ) {
        this.triggerBuffer = "";
      }
    };

    document.addEventListener("keydown", this.handleKeyDown);
    console.log("[LoadFast] Set up Universal keyboard listener");
  }

  private isValidTarget(element: HTMLElement | null): boolean {
    if (!element) return false;

    // Skip AI Assistant websites and Gmail
    const hostname = window.location.hostname;

    const isChatGpt =
      hostname.includes("chat.openai.com") || hostname.includes("chatgpt.com");

    const isGemini =
      hostname.includes("gemini.google.com") ||
      hostname.includes("bard.google.com");

    const isClaude = hostname.includes("claude.ai");

    const isSlack = hostname.includes("slack.com");

    // Skip LinkedIn completely - let LinkedinHandler handle all LinkedIn interactions
    const isLinkedin = hostname.includes("linkedin.com");

    // Skip Gmail completely - let GmailHandler handle all Gmail interactions
    const isGmail = hostname.includes("mail.google.com");

    // Skip Meta platforms completely
    const isMetaPlatform =
      hostname.includes("facebook.com") ||
      hostname.includes("messenger.com") ||
      hostname.includes("instagram.com") ||
      hostname.includes("threads.net");

    if (
      isChatGpt ||
      isGemini ||
      isClaude ||
      isSlack ||
      isGmail ||
      isLinkedin ||
      isMetaPlatform
    )
      return false;

    // Regular checks for all sites
    return (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element.isContentEditable
    );
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    if (this.isProcessing) {
      console.log("[LoadFast] Already processing a trigger, skipping");
      return;
    }

    try {
      this.isProcessing = true;
      console.log(
        "[LoadFast] Starting trigger check with buffer:",
        this.triggerBuffer
      );

      const snippets = await this.getSnippets();
      console.log("[LoadFast] Loaded snippets:", snippets);

      // Loop through snippets array
      for (const snippet of snippets) {
        console.log(
          "[LoadFast] Checking trigger:",
          snippet.trigger,
          "against buffer:",
          this.triggerBuffer
        );

        if (this.triggerBuffer.endsWith(snippet.trigger)) {
          console.log(
            "[LoadFast] Found matching trigger:",
            snippet.trigger,
            "for content:",
            snippet.content
          );

          // Get the active element again to ensure it's current
          const activeElement = document.activeElement as HTMLElement;
          if (!this.isValidTarget(activeElement)) {
            console.log("[LoadFast] Target element is no longer valid");
            return;
          }

          // First delete the trigger
          console.log("[LoadFast] Starting trigger deletion...");
          const deleteSuccess = await this.deleteTriggerWord(
            activeElement,
            snippet.trigger
          );
          console.log("[LoadFast] Trigger deletion result:", deleteSuccess);

          if (deleteSuccess) {
            // Then insert the snippet
            console.log("[LoadFast] Starting snippet insertion...");
            const insertResult = await this.insertText(
              activeElement,
              snippet.content
            );
            console.log(
              "[LoadFast] Snippet insertion completed:",
              insertResult
            );
          }

          this.triggerBuffer = "";
          break;
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error in checkTriggers:", error);
    } finally {
      this.isProcessing = false;
      console.log("[LoadFast] Trigger check completed");
    }
  }

  private async deleteTriggerWord(
    element: HTMLElement,
    trigger: string
  ): Promise<boolean> {
    console.log("[LoadFast] Starting deleteTriggerWord for trigger:", trigger);

    try {
      // Regular deletion for all sites
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        const start = element.selectionStart || 0;
        const deleteStart = Math.max(0, start - trigger.length);
        console.log(
          "[LoadFast] Deleting from input/textarea. Start:",
          start,
          "deleteStart:",
          deleteStart
        );

        element.setSelectionRange(deleteStart, start);
        element.setRangeText("", deleteStart, start, "end");

        await this.dispatchUniversalEvents(element, "", 10);
        console.log("[LoadFast] Input/textarea deletion completed");
        return true;
      }

      if (element.isContentEditable) {
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount) {
          console.log("[LoadFast] No selection found in contenteditable");
          return false;
        }

        const range = selection.getRangeAt(0);
        console.log(
          "[LoadFast] Current range - start:",
          range.startOffset,
          "end:",
          range.endOffset
        );

        const deleteRange = document.createRange();
        deleteRange.setStart(
          range.startContainer,
          Math.max(0, range.startOffset - trigger.length)
        );
        deleteRange.setEnd(range.startContainer, range.startOffset);

        console.log(
          "[LoadFast] Delete range - start:",
          deleteRange.startOffset,
          "end:",
          deleteRange.endOffset
        );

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

        console.log("[LoadFast] Contenteditable deletion completed");
        return true;
      }

      console.log("[LoadFast] Unsupported element type for deletion");
      return false;
    } catch (error) {
      console.error("[LoadFast] Error in deleteTriggerWord:", error);
      return false;
    }
  }

  async insertText(
    element: HTMLElement,
    text: string,
    options?: { format?: string }
  ): Promise<InsertionResult> {
    try {
      const eventDelay = this.config.insertionDelay || 10;
      const hasHTMLTags = /<[a-z][\s\S]*>/i.test(text);
      const format = options?.format || (hasHTMLTags ? "html" : "plainText");

      // Process cursor markers in content
      const { processedText, hasCursorMarker, cursorPosition } =
        this.processCursorInContent(
          element,
          text,
          // Convert string format to FormatType for proper typing
          options
            ? {
                ...options,
                format: format as "html" | "plainText" | "lexical" | "markdown",
              }
            : undefined
        );

      // Store the text that will be used for insertion
      const textToInsert = processedText;

      // Force focus and clear any existing selection
      element.focus();
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        selection.getRangeAt(0).deleteContents();
      }

      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        // Input/textarea elements don't support HTML, fallback to plain text
        const start = element.selectionStart || 0;
        const end = element.selectionEnd || 0;

        // Improved HTML to plaintext conversion
        let plainText = textToInsert;

        if (hasHTMLTags) {
          // Use the improved conversion function from the import
          plainText = convertHtmlToPlainTextWithProperLineBreaks(
            textToInsert,
            true
          );

          console.log("[LoadFast] Converted HTML to plaintext:", {
            original: textToInsert,
            converted: plainText,
            lineBreakCount: (plainText.match(/\n/g) || []).length,
            convertedEscaped: JSON.stringify(plainText),
          });
        }

        // Save original text with cursor marker for positioning calculations
        let plainTextWithMarker = "";
        let markerPositionInPlainText = -1;

        if (hasCursorMarker) {
          // If we know there's a cursor marker, ensure we keep track of its position
          // directly in the plain text before any further processing
          if (hasHTMLTags) {
            // When converting HTML to plain text, use the specialized function
            const htmlWithMarker = text; // Original text with cursor marker
            const htmlWithoutMarker = textToInsert; // Processed text without cursor marker

            // Get the plain text version that still has the cursor marker
            plainTextWithMarker = convertHtmlToPlainTextWithProperLineBreaks(
              htmlWithMarker,
              true
            );
            markerPositionInPlainText =
              plainTextWithMarker.indexOf(CURSOR_MARKER);

            console.log("[LoadFast] Tracking cursor in plain text:", {
              plainTextWithMarker,
              markerPositionInPlainText,
              originalHtmlWithMarker: htmlWithMarker,
              processedHtmlWithoutMarker: htmlWithoutMarker,
            });
          } else {
            // For plain text, it's simpler
            plainTextWithMarker = text; // Original text with cursor marker
            markerPositionInPlainText =
              plainTextWithMarker.indexOf(CURSOR_MARKER);
          }
        }

        // Check if there are spaces on both sides of where cursor marker was
        const doubleSpaceFromCursor =
          plainText.indexOf("  ") !== -1 && markerPositionInPlainText !== -1;

        // Check characters around the marker position
        if (markerPositionInPlainText !== -1) {
          const charBefore =
            markerPositionInPlainText > 0
              ? plainTextWithMarker[markerPositionInPlainText - 1]
              : null;
          const charAfter =
            markerPositionInPlainText + CURSOR_MARKER.length <
            plainTextWithMarker.length
              ? plainTextWithMarker[
                  markerPositionInPlainText + CURSOR_MARKER.length
                ]
              : null;

          // Check for special character pairs where no extra space should be added
          const isSpecialCharacterPair =
            (charBefore === '"' && charAfter === '"') ||
            (charBefore === "'" && charAfter === "'") ||
            (charBefore === "(" && charAfter === ")") ||
            (charBefore === "[" && charAfter === "]") ||
            (charBefore === "{" && charAfter === "}") ||
            (charBefore === "<" && charAfter === ">") ||
            // Additional punctuation pairs
            (charBefore === '"' &&
              (charAfter === "," ||
                charAfter === "." ||
                charAfter === ";" ||
                charAfter === ":")) ||
            (charBefore === "'" &&
              (charAfter === "," ||
                charAfter === "." ||
                charAfter === ";" ||
                charAfter === ":")) ||
            ((charBefore === "(" || charBefore === "[" || charBefore === "{") &&
              (charAfter === "," ||
                charAfter === "." ||
                charAfter === ";" ||
                charAfter === ":"));

          // Also check if we're between alphanumeric chars and punctuation where no space is needed
          const isPunctuationPair =
            (/[a-zA-Z0-9]/.test(charBefore || "") &&
              /[.,;:!?)]/.test(charAfter || "")) ||
            (/[(]/.test(charBefore || "") &&
              /[a-zA-Z0-9]/.test(charAfter || ""));

          // Only fix double spaces if we're not between special characters
          if (
            doubleSpaceFromCursor &&
            !isSpecialCharacterPair &&
            !isPunctuationPair
          ) {
            console.log("[LoadFast] Fixing double space from cursor marker");
            plainText = plainText.replace("  ", " ");
          }

          console.log("[LoadFast] Universal handler special char check:", {
            plainTextWithMarker,
            markerPositionInPlainText,
            charBefore,
            charAfter,
            isSpecialCharacterPair,
            isPunctuationPair,
            doubleSpaceFromCursor,
            textBeforeFix: plainText,
            textAfterFix: doubleSpaceFromCursor
              ? plainText.replace("  ", " ")
              : plainText,
          });
        }

        console.log(
          "[LoadFast] Input stream:",
          element.value.substring(0, start) + plainText
        );
        element.setRangeText(plainText, start, end, "end");
        await this.dispatchUniversalEvents(element, plainText, eventDelay);

        // If there was a cursor marker, position the cursor there
        if (hasCursorMarker && markerPositionInPlainText !== -1) {
          // Calculate the final cursor position
          const finalCursorPosition = start + markerPositionInPlainText;

          // Log the text before and after for debugging
          console.log("[LoadFast] Text context for cursor:", {
            textBeforeLength: element.value.substring(0, start).length,
            textAfterLength: element.value.substring(start + plainText.length)
              .length,
            markerPositionInPlainText,
            finalCursorPosition,
            plainTextWithMarker,
            plainTextInserted: plainText,
            fullText: JSON.stringify(element.value),
          });

          // Position cursor at the calculated position relative to insertion start
          this.positionCursorAfterInsertion(element, finalCursorPosition);
        }

        return { success: true, method: "universal-input" };
      }

      if (element.isContentEditable) {
        // Check if this element might be a ProseMirror-like editor based on class names or parent elements
        const isProseMirrorLike = this.isProseMirrorLikeEditor(element);

        if (isProseMirrorLike) {
          console.log(
            "[LoadFast] Detected ProseMirror-like editor, using advanced insertion"
          );
          const result = await this.insertTextIntoProseMirrorLike(
            element,
            textToInsert,
            options
          );

          // If there was a cursor marker, position the cursor there
          if (result.success && hasCursorMarker) {
            this.positionCursorAfterInsertion(element, cursorPosition, true);
          }

          return result;
        }

        // Clear any placeholder text
        const currentContent = element.textContent?.trim() || "";
        const placeholderPatterns = [
          /^Ask /i,
          /^What's on your mind/i,
          /^Write/i,
          /^Send/i,
          /^Type/i,
        ];

        if (
          placeholderPatterns.some((pattern) => pattern.test(currentContent))
        ) {
          element.innerHTML = "";
        }

        // Get fresh selection
        const range = selection?.getRangeAt(0);
        if (!range) {
          throw new Error("No selection range found");
        }

        if (format === "html") {
          // Extract paragraphs from HTML for better formatting
          const paragraphs = this.extractParagraphsFromHtml(textToInsert);
          console.log("[LoadFast] Extracted paragraphs:", paragraphs);

          // Clear existing content
          range.deleteContents();

          // Create a document fragment for more efficient DOM insertion
          const fragment = document.createDocumentFragment();

          // Add each paragraph with proper formatting
          paragraphs.forEach((paragraph, index) => {
            if (!paragraph.trim()) return;

            // Add paragraph text
            fragment.appendChild(document.createTextNode(paragraph));

            // Add proper line breaks between paragraphs (not after the last one)
            if (index < paragraphs.length - 1) {
              fragment.appendChild(document.createElement("br"));
            }
          });

          // Insert all content at once
          range.insertNode(fragment);

          // Move cursor to end or to cursor marker position
          if (hasCursorMarker) {
            this.positionCursorAfterInsertion(element, cursorPosition, true);
          } else {
            range.collapse(false);
            selection?.removeAllRanges();
            selection?.addRange(range);
          }

          // Dispatch a composition end event which helps finalize changes
          element.dispatchEvent(
            new CompositionEvent("compositionend", {
              bubbles: true,
              cancelable: true,
            })
          );
        } else {
          // Plain text insertion with preserved line breaks
          const lines = textToInsert.split(/\r?\n/);

          // Create fragment for better performance
          const fragment = document.createDocumentFragment();

          lines.forEach((line, index) => {
            fragment.appendChild(document.createTextNode(line));

            // Add line breaks between lines (not after the last one)
            if (index < lines.length - 1) {
              fragment.appendChild(document.createElement("br"));
            }
          });

          // Insert all content at once
          range.deleteContents();
          range.insertNode(fragment);

          // Position cursor either at marker position or at end
          if (hasCursorMarker) {
            this.positionCursorAfterInsertion(element, cursorPosition, true);
          } else {
            // Default: move cursor to end
            range.collapse(false);
            selection?.removeAllRanges();
            selection?.addRange(range);
          }
        }

        // Dispatch events with delay
        await new Promise((resolve) => setTimeout(resolve, 10));
        await this.dispatchUniversalEvents(element, textToInsert, eventDelay);

        return {
          success: true,
          method:
            format === "html" ? "universal-html" : "universal-contenteditable",
        };
      }

      return {
        success: false,
        method: "universal",
        error: new Error("Unsupported element type"),
      };
    } catch (error) {
      console.error("[LoadFast] Insertion failed:", error);
      return { success: false, method: "universal", error: error as Error };
    }
  }

  // Helper method to check if an element might be a ProseMirror-like editor
  private isProseMirrorLikeEditor(element: HTMLElement): boolean {
    // Check element classes and parent elements for ProseMirror indicators
    return (
      element.classList.contains("ProseMirror") ||
      !!element.closest(".ProseMirror") ||
      element.classList.contains("tiptap") ||
      !!element.closest(".tiptap") ||
      element.classList.contains("remirror") ||
      !!element.closest(".remirror") ||
      element.getAttribute("data-editor") === "prosemirror" ||
      element.getAttribute("data-editor") === "tiptap"
    );
  }

  // Helper method to insert text into ProseMirror-like editors
  private async insertTextIntoProseMirrorLike(
    editor: HTMLElement,
    text: string,
    options?: { format?: string }
  ): Promise<InsertionResult> {
    try {
      console.log("[LoadFast] Using ProseMirror-like insertion method");

      // Focus the editor first
      editor.focus();

      if (options?.format === "html" || /<[a-z][\s\S]*>/i.test(text)) {
        // Extract paragraphs
        const paragraphs = this.extractParagraphsFromHtml(text);
        console.log("[LoadFast] Paragraphs to insert:", paragraphs);

        try {
          console.log("[LoadFast] Using one-shot insertion");

          // Get the current selection
          const selection = window.getSelection();
          if (!selection || !selection.rangeCount) {
            throw new Error("No selection found");
          }

          // Delete any selected content first
          const range = selection.getRangeAt(0);
          range.deleteContents();

          // Join paragraphs with proper spacing and insert all at once
          const combinedText = paragraphs.join("\n\n");
          console.log("[LoadFast] Inserting combined text:", combinedText);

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
          return {
            success: true,
            method: "universal-prosemirror-combined",
          };
        } catch (oneError) {
          console.error("[LoadFast] One-shot insertion failed:", oneError);
        }

        // Try fragment approach as an alternative
        try {
          console.log("[LoadFast] Using fragment approach");

          // Get selection
          const selection = window.getSelection();
          if (!selection || !selection.rangeCount) {
            throw new Error("No selection found");
          }

          // Clear selection
          const range = selection.getRangeAt(0);
          range.deleteContents();

          // Create fragment for direct DOM insertion
          const fragment = document.createDocumentFragment();

          // Add each paragraph with proper structure
          paragraphs.forEach((content, index) => {
            if (!content.trim()) return;

            console.log(`[LoadFast] Adding paragraph ${index + 1} to fragment`);

            // Add text node for content
            fragment.appendChild(document.createTextNode(content));

            // Add proper separation between paragraphs (except last one)
            if (index < paragraphs.length - 1) {
              // Use BR elements for breaks
              const br = document.createElement("br");
              fragment.appendChild(br);

              // Add second BR to create paragraph-like spacing
              const br2 = document.createElement("br");
              fragment.appendChild(br2);
            }
          });

          // Insert all content at once (more efficient)
          range.insertNode(fragment);

          // Move cursor to end
          range.collapse(false);
          selection.removeAllRanges();
          selection.addRange(range);

          // Dispatch a composition end event which helps finalize changes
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
            method: "universal-prosemirror-fragment",
          };
        } catch (fragmentError) {
          console.error("[LoadFast] Fragment insertion failed:", fragmentError);
        }

        // Final keyboard simulation approach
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

          // Clear any existing content at cursor
          range.deleteContents();

          // For each paragraph, insert with proper linefeeds
          for (let i = 0; i < paragraphs.length; i++) {
            const paragraph = paragraphs[i];
            if (!paragraph.trim()) continue;

            console.log(
              `[LoadFast] Inserting paragraph ${i + 1} using execCommand`
            );

            // Insert the paragraph text
            document.execCommand("insertText", false, paragraph);

            // After each paragraph except the last, insert paragraph break
            if (i < paragraphs.length - 1) {
              console.log(
                `[LoadFast] Adding paragraph break after paragraph ${i + 1}`
              );
              // Simulate Enter key press for proper paragraph break
              this.simulateEnterKey(editor);
            }
          }

          // Force editor to recognize changes with a final input event
          editor.dispatchEvent(
            new InputEvent("input", {
              bubbles: true,
              cancelable: false,
            })
          );

          return {
            success: true,
            method: "universal-prosemirror-keyboard",
          };
        } catch (keyboardError) {
          console.error("[LoadFast] Keyboard approach failed:", keyboardError);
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
          method: "universal-prosemirror-plaintext",
        };
      }

      // If all approaches fail, try the simplest method
      console.log(
        "[LoadFast] All specialized methods failed, using basic text insertion"
      );

      // Final fallback - just insert plain text
      const plainContent =
        options?.format === "html"
          ? this.extractParagraphsFromHtml(text).join(" ")
          : text;

      document.execCommand("insertText", false, plainContent);

      return {
        success: true,
        method: "universal-prosemirror-fallback",
      };
    } catch (error) {
      console.error(
        "[LoadFast] Error inserting text into ProseMirror-like editor:",
        error
      );
      return {
        success: false,
        method: "universal-prosemirror",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  // Helper method to simulate Enter key press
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
      composed: true,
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

  // Helper method to extract paragraphs from HTML content
  private extractParagraphsFromHtml(html: string): string[] {
    console.log("[LoadFast] Extracting paragraphs from HTML:", html);

    // Check if this has a specific paragraph structure
    const isParagraphStructure = /<p>.*?<\/p>/.test(html);
    console.log("[LoadFast] Is paragraph structure:", isParagraphStructure);

    let paragraphs: string[] = [];

    if (isParagraphStructure) {
      // For HTML with paragraph tags, extract content from each <p> tag
      console.log("[LoadFast] Processing HTML with paragraph tags");

      // Normalize the HTML to remove unnecessary whitespace
      const normalizedHtml = html.replace(/>\s+</g, "><").trim();

      // Use DOM parser for more reliable extraction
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
          const text = p.textContent || "";
          if (text.trim()) {
            paragraphs.push(text.trim());
            console.log(`[LoadFast] Paragraph ${index + 1}:`, text.trim());
          }
        });
      } else {
        // Fallback: try regex if DOM parser didn't work
        console.log(
          "[LoadFast] DOM parser didn't find paragraphs, using regex fallback"
        );

        // Extract paragraphs with regex
        const matches = normalizedHtml.match(/<p>(.*?)<\/p>/g);

        if (matches && matches.length > 0) {
          paragraphs = matches
            .map((p) => {
              return p
                .replace(/<p>(.*?)<\/p>/, "$1")
                .replace(/<br\s*\/?>/gi, "\n")
                .replace(/<[^>]*>/g, "")
                .trim();
            })
            .filter((p) => p.length > 0);

          console.log("[LoadFast] Extracted paragraphs via regex:", paragraphs);
        }
      }
    } else {
      // For plain text with HTML formatting
      console.log("[LoadFast] Processing HTML without paragraph tags");

      // Remove all HTML tags and normalize whitespace
      const plainText = html
        .replace(/<br\s*\/?>/gi, "\n") // Convert BR to newlines
        .replace(/<div>(.*?)<\/div>/gi, "$1\n") // Convert divs to newlines
        .replace(/<[^>]*>/g, "") // Remove other HTML tags
        .replace(/&nbsp;/g, " ") // Convert non-breaking spaces
        .trim();

      // Split by double newlines to get paragraphs
      paragraphs = plainText
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter((p) => p.length > 0);

      console.log(
        "[LoadFast] Extracted paragraphs from plain text:",
        paragraphs
      );
    }

    // Safety check - if no paragraphs extracted, create a single paragraph with text
    if (paragraphs.length === 0) {
      // Last resort: just strip all HTML tags and use as one paragraph
      const plainText = html.replace(/<[^>]*>/g, "").trim();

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

  private async dispatchUniversalEvents(
    element: HTMLElement,
    text: string,
    delay: number
  ) {
    const events = [
      new InputEvent("beforeinput", {
        inputType: "insertText",
        data: text,
        bubbles: true,
        cancelable: true,
      }),
      new InputEvent("input", {
        inputType: "insertText",
        data: text,
        bubbles: true,
      }),
      new Event("change", { bubbles: true }),
    ];

    for (const event of events) {
      element.dispatchEvent(event);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  public static getInstance(): UniversalHandler {
    if (!UniversalHandler.instance) {
      UniversalHandler.instance = new UniversalHandler();
    }
    return UniversalHandler.instance;
  }
}
