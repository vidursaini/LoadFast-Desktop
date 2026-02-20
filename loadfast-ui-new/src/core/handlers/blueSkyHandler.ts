import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertionResult } from "../types/insertionResult";

export class BlueSkyHandler extends BaseHandler {
  private static instance: BlueSkyHandler | null = null;
  private observer: MutationObserver | null = null;
  private buffer: string = "";
  private isProcessing: boolean = false;
  private boundHandleKeydown: (event: KeyboardEvent) => void;
  private boundHandleInput: (event: Event) => void;

  constructor() {
    const blueSkyCapabilities: Partial<EditorCapabilities> = {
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
    super(blueSkyCapabilities as EditorCapabilities);

    this.boundHandleKeydown = this.handleKeyDown.bind(this);
    this.boundHandleInput = this.handleInput.bind(this);
  }

  public static getInstance(): BlueSkyHandler {
    if (!BlueSkyHandler.instance) {
      BlueSkyHandler.instance = new BlueSkyHandler();
    }
    return BlueSkyHandler.instance;
  }

  public initialize(): boolean {
    try {
      console.log("[LoadFast] Initializing BlueSkyHandler...");

      // Set handler identifier to avoid conflicts with universal handler
      document.documentElement.setAttribute("data-handler", "bluesky");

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
                    "[LoadFast] Found BlueSky editor in mutation:",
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
      console.error("[LoadFast] Error initializing BlueSkyHandler:", error);
      this.isInitialized = false;
      return false;
    }
  }

  private isValidEditor(element: HTMLElement): boolean {
    // Check for BlueSky editor which uses ProseMirror/TipTap
    if (
      (element.isContentEditable &&
        (element.classList.contains("ProseMirror") ||
          element.classList.contains("tiptap") ||
          element.closest(".ProseMirror") ||
          element.closest(".tiptap"))) ||
      element.getAttribute("role") === "textbox" ||
      element.matches('[contenteditable="true"]')
    ) {
      console.log("[LoadFast] BlueSky editor detected");
      return true;
    }

    return false;
  }

  // Helper method to detect if the element is a ProseMirror/TipTap editor
  private isProseMirrorEditor(element: HTMLElement): boolean {
    return (
      element.classList.contains("ProseMirror") ||
      element.classList.contains("tiptap") ||
      !!element.closest(".ProseMirror") ||
      !!element.closest(".tiptap")
    );
  }

  private handleKeyDown(event: KeyboardEvent): void {
    let target = event.target as HTMLElement;

    // Log details about the event target
    console.log("[LoadFast] Keydown event in BlueSky:", {
      key: event.key,
      target: target.tagName,
      className: target.className,
      role: target.getAttribute("role"),
      contenteditable: target.isContentEditable,
    });

    if (!this.isValidEditor(target)) {
      console.log("[LoadFast] Not a valid BlueSky editor, skipping keydown");
      return;
    }

    if (event.defaultPrevented) {
      console.log("[LoadFast] Event was already handled, skipping");
      return;
    }

    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      this.buffer += event.key;
      console.log("[LoadFast] BlueSky buffer updated:", this.buffer);
      void this.checkTriggers(target);
    } else if (event.key === "Backspace") {
      this.buffer = this.buffer.slice(0, -1);
      console.log("[LoadFast] BlueSky buffer after backspace:", this.buffer);
    } else if (
      event.key === " " ||
      event.key === "Enter" ||
      this.buffer.length > 30
    ) {
      console.log("[LoadFast] Resetting BlueSky buffer due to:", event.key);
      this.buffer = "";
    }
  }

  private handleInput(event: Event): void {
    const target = event.target as HTMLElement;
    console.log("[LoadFast] Input event in BlueSky:", {
      target: target.tagName,
      className: target.className,
    });

    if (!this.isValidEditor(target)) {
      return;
    }

    if (event instanceof InputEvent && event.data) {
      console.log("[LoadFast] Input in BlueSky editor:", event.data);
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
      console.log("[LoadFast] Retrieved snippets for BlueSky:", snippets);

      for (const snippet of snippets) {
        if (this.buffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] Trigger matched in BlueSky:", {
            trigger: snippet.trigger,
            content: snippet.content,
          });

          const deleteSuccess = await this.deleteTriggerWord(
            element,
            snippet.trigger
          );
          console.log(
            "[LoadFast] Trigger deletion result in BlueSky:",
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

            console.log("[LoadFast] BlueSky insertion result:", insertResult);
          }

          this.buffer = "";
          break;
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error in checkTriggers for BlueSky:", error);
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
      console.error("[LoadFast] Error deleting trigger in BlueSky:", error);
      return false;
    }
  }

  public async insertText(
    element: HTMLElement,
    text: string,
    options?: { format?: string }
  ): Promise<InsertionResult> {
    try {
      const selection = window.getSelection();
      if (!selection?.rangeCount) {
        throw new Error("No selection found");
      }

      // Get the ProseMirror editor element if we're inside it
      const proseMirrorEditor = this.isProseMirrorEditor(element)
        ? element.classList.contains("ProseMirror") ||
          element.classList.contains("tiptap")
          ? element
          : element.closest(".ProseMirror") || element.closest(".tiptap")
        : null;

      if (proseMirrorEditor) {
        console.log(
          "[LoadFast] Found ProseMirror editor in BlueSky:",
          proseMirrorEditor
        );

        // For BlueSky's ProseMirror, we'll use direct DOM approach for better compatibility
        return this.insertTextIntoProseMirror(
          proseMirrorEditor as HTMLElement,
          text,
          options
        );
      }

      // Standard approach for non-ProseMirror editors
      const range = selection.getRangeAt(0);

      console.log("[LoadFast] BlueSky inserting text (standard method):", {
        format: options?.format,
        textLength: text.length,
        text: text.substring(0, 100), // Log first 100 chars to avoid huge logs
      });

      // Special handling for HTML content
      if (options?.format === "html") {
        // Extract paragraphs from HTML
        let paragraphs = this.extractParagraphsFromHtml(text);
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

          // Add paragraph breaks between paragraphs (not after the last one)
          if (index < paragraphs.length - 1) {
            // Insert two <br> elements to create paragraph spacing
            console.log(
              `[LoadFast] Adding paragraph break after paragraph ${index + 1}`
            );
            range.insertNode(document.createElement("br"));
            range.collapse(false);
            range.insertNode(document.createElement("br"));
            range.collapse(false);
          }
        });
      } else {
        // For plain text, handle newlines properly
        console.log("[LoadFast] Processing plain text");

        // Split text by newlines
        const lines = text.split(/\r?\n/);
        console.log("[LoadFast] Plain text lines:", lines);

        // Clear existing content
        range.deleteContents();

        // Standard text insertion with line breaks
        lines.forEach((line, index) => {
          // Insert the line (even if empty to preserve spacing)
          const textNode = document.createTextNode(line);
          range.insertNode(textNode);
          range.collapse(false);

          // Add line breaks between lines (not after the last one)
          if (index < lines.length - 1) {
            console.log(`[LoadFast] Adding line break after line ${index + 1}`);
            range.insertNode(document.createElement("br"));
            range.collapse(false);
            range.insertNode(document.createElement("br"));
            range.collapse(false);
          }
        });
      }

      // Ensure cursor is at the end
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);

      // Dispatch events to notify the editor of changes
      element.dispatchEvent(new InputEvent("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));

      return {
        success: true,
        method: options?.format === "html" ? "bluesky-html" : "bluesky-text",
      };
    } catch (error) {
      console.error("[LoadFast] Error inserting text in BlueSky:", error);
      return {
        success: false,
        method: "bluesky",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  /**
   * Helper method to extract paragraphs from HTML content
   */
  private extractParagraphsFromHtml(html: string): string[] {
    console.log("[LoadFast] Extracting paragraphs from HTML:", html);

    // Check if this has a specific paragraph structure we need to handle
    const isParagraphStructure = /<p>.*?<\/p>/.test(html);
    console.log("[LoadFast] Is paragraph structure:", isParagraphStructure);

    let paragraphs: string[] = [];

    if (isParagraphStructure) {
      // For HTML with paragraph tags, extract content from each <p> tag
      console.log("[LoadFast] Processing HTML with paragraph tags");

      // Normalize the HTML to remove unnecessary whitespace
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

  private async insertTextIntoProseMirror(
    editor: HTMLElement,
    text: string,
    options?: { format?: string }
  ): Promise<InsertionResult> {
    try {
      console.log("[LoadFast] Using BlueSky ProseMirror insertion method");

      // Focus the editor first
      editor.focus();

      if (options?.format === "html") {
        // Extract paragraphs
        const paragraphs = this.extractParagraphsFromHtml(text);
        console.log("[LoadFast] Paragraphs to insert:", paragraphs);

        try {
          console.log("[LoadFast] Using one-shot insertion for BlueSky");

          // Get the current selection
          const selection = window.getSelection();
          if (!selection || !selection.rangeCount) {
            throw new Error("No selection found");
          }

          // Delete any selected content first
          const range = selection.getRangeAt(0);
          range.deleteContents();

          // Join them with single newlines instead of double newlines for BlueSky
          const combinedText = paragraphs.join("\n");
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
            method: "bluesky-prosemirror-combined",
          };
        } catch (oneError) {
          console.error("[LoadFast] One-shot insertion failed:", oneError);
        }

        // Try fragment approach as an alternative
        try {
          console.log("[LoadFast] Using fragment approach for BlueSky");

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
            if (!paragraph.trim()) return;

            // Add the paragraph text
            fragment.appendChild(document.createTextNode(paragraph));

            // Add single line break between paragraphs (not after the last one)
            if (i < paragraphs.length - 1) {
              const br1 = document.createElement("br");
              fragment.appendChild(br1);
            }
          });

          // Insert the entire fragment at once to avoid multiple DOM operations
          range.insertNode(fragment);

          // Move cursor to end
          range.collapse(false);
          selection.removeAllRanges();
          selection.addRange(range);

          // Dispatch input event to ensure editor updates
          editor.dispatchEvent(new InputEvent("input", { bubbles: true }));

          console.log("[LoadFast] Paragraphs inserted using fragment");
          return {
            success: true,
            method: "bluesky-prosemirror-fragment",
          };
        } catch (fragmentError) {
          console.error("[LoadFast] Fragment insertion failed:", fragmentError);
        }
      } else {
        // Plain text insertion with paragraph spacing
        const plainText = text
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0)
          .join("\n"); // Use single newlines instead of double

        document.execCommand("insertText", false, plainText);

        return {
          success: true,
          method: "bluesky-prosemirror-plaintext",
        };
      }

      // If all approaches fail, try the simplest method
      console.log(
        "[LoadFast] All specialized methods failed, using basic text insertion"
      );

      try {
        // Final fallback: Use spaces instead of newlines
        const safeContent =
          options?.format === "html"
            ? this.extractParagraphsFromHtml(text).join(" ") // Single spaces instead of double
            : text.replace(/\n/g, " "); // Replace all newlines with single spaces

        console.log("[LoadFast] Using safe fallback content:", safeContent);

        // Insert with standard execCommand
        document.execCommand("insertText", false, safeContent);

        return {
          success: true,
          method: "bluesky-prosemirror-safe-fallback",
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
          method: "bluesky-prosemirror-fallback",
        };
      }
    } catch (error) {
      console.error("[LoadFast] Error inserting text into ProseMirror:", error);
      return {
        success: false,
        method: "bluesky-prosemirror",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  public cleanup(): void {
    console.log("[LoadFast] Cleaning up BlueSkyHandler");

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
    if (document.documentElement.getAttribute("data-handler") === "bluesky") {
      document.documentElement.removeAttribute("data-handler");
    }

    super.cleanup();
  }
}
