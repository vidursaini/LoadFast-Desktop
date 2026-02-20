import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertionResult } from "../formatting/types/FormattingTypes";
import { CURSOR_MARKER } from "../../utils/cursorUtils";

export class GoogleKeepHandler extends BaseHandler {
  private static instance: GoogleKeepHandler | null = null;
  private observer: MutationObserver | null = null;
  private buffer: string = "";
  private isProcessing: boolean = false;
  private boundHandleKeydown: (event: KeyboardEvent) => void;
  private boundHandleInput: (event: Event) => void;

  constructor() {
    const keepCapabilities: Partial<EditorCapabilities> = {
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: false,
      requiresFocus: true,
      requiresDelay: false,
      customEvents: ["input"],
      preventDefaultEvents: [],
      hasCustomPaste: false,
    };
    super(keepCapabilities as EditorCapabilities);

    this.boundHandleKeydown = this.handleKeyDown.bind(this);
    this.boundHandleInput = this.handleInput.bind(this);

    // Set data-handler attribute to ensure this handler takes precedence
    // This will prevent the UniversalHandler from activating on Google Keep
    if (window.location.hostname.includes("keep.google.com")) {
      // Remove any existing handler flag first
      if (document.documentElement.getAttribute("data-handler")) {
        console.log(
          "[LoadFast] Replacing existing handler with GoogleKeepHandler"
        );
        document.documentElement.removeAttribute("data-handler");
      }

      // Set our handler flag
      document.documentElement.setAttribute("data-handler", "googlekeep");
      console.log("[LoadFast] Set handler to googlekeep");
    }
  }

  public static getInstance(): GoogleKeepHandler {
    if (!GoogleKeepHandler.instance) {
      GoogleKeepHandler.instance = new GoogleKeepHandler();
    }
    return GoogleKeepHandler.instance;
  }

  public initialize(): boolean {
    try {
      console.log("[LoadFast] Initializing GoogleKeepHandler...");

      // Set up listeners for the main document
      document.addEventListener("keydown", this.boundHandleKeydown, true);
      document.addEventListener("input", this.boundHandleInput, true);

      // Set up a mutation observer to detect new editable elements
      this.setupMutationObserver();

      console.log("[LoadFast] GoogleKeepHandler initialization complete");
      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing GoogleKeepHandler:", error);
      return false;
    }
  }

  private setupMutationObserver(): void {
    if (this.observer) {
      this.observer.disconnect();
    }

    this.observer = new MutationObserver((mutations) => {
      // Check for new editable elements
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              const el = node as HTMLElement;
              if (
                el.isContentEditable ||
                el.tagName === "IFRAME" ||
                el.shadowRoot
              ) {
                console.log(
                  "[LoadFast] New editable element detected (direct/shadow/iframe), reinitializing..."
                );
                // Re-attach keyboard listeners to ensure we capture events
                document.removeEventListener(
                  "keydown",
                  this.boundHandleKeydown,
                  true
                );
                document.removeEventListener(
                  "input",
                  this.boundHandleInput,
                  true
                );
                document.addEventListener(
                  "keydown",
                  this.boundHandleKeydown,
                  true
                );
                document.addEventListener("input", this.boundHandleInput, true);
              }
            }
          });
        }
      }
    });

    // Observe changes to the entire document
    this.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (!this.isValidEditorElement(target)) return;

    console.log("[LoadFast] Keydown event:", {
      key: event.key,
      target: target.tagName,
      isEditable: target.isContentEditable,
    });

    if (event.key.length === 1 || event.key === ".") {
      this.buffer += event.key;
      console.log("[LoadFast] Buffer updated:", this.buffer);
      this.checkTriggers(target);
    } else if (event.key === "Backspace") {
      if (this.buffer.length > 0) {
        this.buffer = this.buffer.slice(0, -1);
        console.log("[LoadFast] Buffer after backspace:", this.buffer);
      }
    } else if (event.key === "Enter" || event.key === " ") {
      // Reset buffer on Enter or Space
      console.log("[LoadFast] Resetting buffer due to:", event.key);
      this.buffer = "";
    }
  }

  private handleInput(event: Event): void {
    const target = event.target as HTMLElement;
    if (!this.isValidEditorElement(target)) return;

    console.log("[LoadFast] Input event:", {
      type: event.type,
      target: target.tagName,
      isEditable: target.isContentEditable,
    });

    // For contenteditable elements, get the text content
    if (target.isContentEditable) {
      console.log("[LoadFast] Potential Google Keep editor detected:", {
        content: target.textContent?.slice(0, 50),
      });

      // Confirm if this looks like a Google Keep editor
      if (
        target.classList.contains("notranslate") ||
        target.closest("[contenteditable=true]")
      ) {
        console.log("[LoadFast] Google Keep editor confirmed:", {
          content: target.textContent?.slice(0, 50),
        });

        if (event instanceof InputEvent && event.data) {
          console.log("[LoadFast] Input in editor:", event.data);
        }
      }
    }
  }

  private isValidEditorElement(element: HTMLElement | null): boolean {
    if (!element) return false;

    return (
      element.isContentEditable ||
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    );
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    if (this.isProcessing) return;

    try {
      this.isProcessing = true;
      console.log("[LoadFast] Checking triggers with buffer:", this.buffer);

      const snippets = await this.getSnippets();
      console.log("[LoadFast] Loaded snippets:", snippets);

      // Loop through snippets array
      for (const snippet of snippets) {
        console.log(
          "[LoadFast] Checking trigger:",
          snippet.trigger,
          "against buffer:",
          this.buffer
        );

        if (this.buffer.endsWith(snippet.trigger)) {
          console.log(
            "[LoadFast] Found matching trigger:",
            snippet.trigger,
            "for content:",
            snippet.content
          );

          // Delete the trigger
          console.log("[LoadFast] Starting trigger deletion...");
          const deleteSuccess = await this.deleteTriggerWord(
            element,
            snippet.trigger
          );
          console.log("[LoadFast] Trigger deletion result:", deleteSuccess);

          if (deleteSuccess) {
            // Insert the snippet
            console.log("[LoadFast] Starting snippet insertion...");
            const insertResult = await this.insertText(
              element,
              snippet.content
            );
            console.log(
              "[LoadFast] Snippet insertion completed:",
              insertResult
            );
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
    console.log("[LoadFast] Starting deleteTriggerWord for trigger:", trigger);

    try {
      // Get current selection
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return false;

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
      const eventDelay = 10;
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
      if (!selection || !selection.rangeCount) {
        throw new Error("No selection available");
      }

      if (format === "html") {
        // Extract paragraphs from HTML for better formatting
        const paragraphs = this.extractParagraphsFromHtml(textToInsert);
        console.log("[LoadFast] Extracted paragraphs:", paragraphs);

        // Get the selection range and clear existing content
        const range = selection.getRangeAt(0);
        range.deleteContents();

        // Create a document fragment for more efficient DOM insertion
        const fragment = document.createDocumentFragment();

        // Add each paragraph with proper formatting
        paragraphs.forEach((paragraph, index) => {
          // Include empty paragraphs for Google Keep
          // This is key for proper formatting

          // Add paragraph text
          fragment.appendChild(document.createTextNode(paragraph));

          // Add proper line breaks between paragraphs (not after the last one)
          if (index < paragraphs.length - 1) {
            // Add single BR for paragraph spacing in Google Keep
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
          selection.removeAllRanges();
          selection.addRange(range);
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
            // Use single line break for spacing
            fragment.appendChild(document.createElement("br"));
          }
        });

        // Insert all content at once
        const range = selection.getRangeAt(0);
        range.deleteContents();
        range.insertNode(fragment);

        // Position cursor either at marker position or at end
        if (hasCursorMarker) {
          this.positionCursorAfterInsertion(element, cursorPosition, true);
        } else {
          range.collapse(false);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }

      // Dispatch events with delay
      await new Promise((resolve) => setTimeout(resolve, 10));
      await this.dispatchUniversalEvents(element, textToInsert, eventDelay);

      return {
        success: true,
        method: format === "html" ? "googlekeep-html" : "googlekeep-plaintext",
      };
    } catch (error) {
      console.error("[LoadFast] Insertion failed:", error);
      return { success: false, method: "googlekeep", error: error as Error };
    }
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

        // Extract text from each paragraph - INCLUDE EMPTY PARAGRAPHS for Google Keep
        pElements.forEach((p, index) => {
          const text = p.textContent || "";
          // For Google Keep, we include ALL paragraphs, even empty ones
          paragraphs.push(text);
          console.log(`[LoadFast] Paragraph ${index + 1}:`, text);
        });
      } else {
        // Fallback: try regex if DOM parser didn't work
        console.log(
          "[LoadFast] DOM parser didn't find paragraphs, using regex fallback"
        );

        // Extract paragraphs with regex
        const matches = normalizedHtml.match(/<p>(.*?)<\/p>/g);

        if (matches && matches.length > 0) {
          paragraphs = matches.map((p) => {
            return p
              .replace(/<p>(.*?)<\/p>/, "$1")
              .replace(/<br\s*\/?>/gi, "\n")
              .replace(/<[^>]*>/g, "");
            // Do not trim - preserve all formatting
          });
          // Don't filter out empty paragraphs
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
        .replace(/&nbsp;/g, " "); // Convert non-breaking spaces

      // Split by double newlines to get paragraphs
      paragraphs = plainText.split(/\n{2,}/);
      // Don't trim - preserve all whitespace for proper formatting

      console.log(
        "[LoadFast] Extracted paragraphs from plain text:",
        paragraphs
      );
    }

    // Safety check - if no paragraphs extracted, create a single paragraph with text
    if (paragraphs.length === 0) {
      // Last resort: just strip all HTML tags and use as one paragraph
      const plainText = html.replace(/<[^>]*>/g, "");
      paragraphs = [plainText];
      console.log("[LoadFast] Using fallback paragraph extraction:", plainText);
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

  public cleanup(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    // Remove all event listeners
    document.removeEventListener("keydown", this.boundHandleKeydown, true);
    document.removeEventListener("input", this.boundHandleInput, true);

    // Reset state
    this.buffer = "";
    this.isProcessing = false;

    // Remove data-handler attribute if set to googlekeep
    if (
      document.documentElement.getAttribute("data-handler") === "googlekeep"
    ) {
      document.documentElement.removeAttribute("data-handler");
    }

    // Call parent cleanup
    super.cleanup();

    // Reset singleton instance
    GoogleKeepHandler.instance = null;
  }
}
