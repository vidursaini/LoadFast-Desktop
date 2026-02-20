import { BaseHandler } from "./baseHandler";
import { InsertionResult } from "../types/insertionResult";
import { getSiteConfig } from "../../config/siteConfig";
import { EditorCapabilities } from "../detection/capabilities";

export class ProductHuntHandler extends BaseHandler {
  private static instance: ProductHuntHandler | null = null;
  private _isInitialized: boolean = false;
  private triggerBuffer: string = "";
  private isProcessing: boolean = false;
  private handleKeyDown: ((event: KeyboardEvent) => void) | null = null;

  constructor() {
    // Check for existing handler
    if (document.documentElement.getAttribute("data-handler")) {
      console.log(
        "[LoadFast] Another handler is active, skipping ProductHuntHandler"
      );
      return;
    }

    const productHuntCapabilities: EditorCapabilities = {
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: true,
      requiresFocus: true,
      requiresDelay: false,
      customEvents: ["input", "change"],
      preventDefaultEvents: [],
      hasCustomPaste: false,
    };

    super(productHuntCapabilities);

    // Set data-handler attribute
    document.documentElement.setAttribute("data-handler", "producthunt");
    console.log("[LoadFast] Set handler to producthunt");
  }

  public initialize(): boolean {
    if (this._isInitialized) {
      console.log("[LoadFast] ProductHuntHandler already initialized");
      return true;
    }

    try {
      console.log("[LoadFast] Initializing ProductHuntHandler...");
      this.setupKeyboardListener();
      this._isInitialized = true;
      console.log("[LoadFast] ProductHuntHandler initialized successfully");
      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing ProductHuntHandler:", error);
      this._isInitialized = false;
      return false;
    }
  }

  public cleanup(): void {
    console.log("[LoadFast] Cleaning up ProductHuntHandler");

    // Remove keyboard event listener
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown);
      this.handleKeyDown = null;
    }

    // Reset state
    this.triggerBuffer = "";
    this.isProcessing = false;
    this._isInitialized = false;

    // Remove data-handler attribute if it's set to producthunt
    if (
      document.documentElement.getAttribute("data-handler") === "producthunt"
    ) {
      document.documentElement.removeAttribute("data-handler");
    }

    // Call parent cleanup
    super.cleanup();

    console.log("[LoadFast] ProductHuntHandler cleaned up");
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
        console.log(
          "[LoadFast] ProductHunt buffer updated:",
          this.triggerBuffer
        );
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
    console.log("[LoadFast] Set up ProductHunt keyboard listener");
  }

  private isValidTarget(element: HTMLElement | null): boolean {
    if (!element) return false;

    // Check for ProductHunt editor
    return (
      (element.classList.contains("tiptap") &&
        element.classList.contains("ProseMirror")) ||
      element.matches(
        'div[contenteditable="true"][role="textbox"].tiptap.ProseMirror'
      ) ||
      element.matches('div[contenteditable="true"][role="textbox"]') ||
      element.closest(".tiptap.ProseMirror") !== null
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
      console.log(
        "[LoadFast] ProductHunt insertText called with text:",
        text.substring(0, 50) + "..."
      );

      // Force focus on the element
      element.focus();

      const hasHTMLTags = /<[a-z][\s\S]*>/i.test(text);
      const format = options?.format || (hasHTMLTags ? "html" : "plainText");

      // Get current selection
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) {
        console.log("[LoadFast] No valid selection found");
        return {
          success: false,
          method: "producthunt",
          error: new Error("No valid selection"),
        };
      }

      // Get current range
      const range = selection.getRangeAt(0);

      // For ProseMirror/TipTap editors, we need to handle text with special care for line breaks
      if (
        element.classList.contains("ProseMirror") ||
        element.classList.contains("tiptap")
      ) {
        console.log("[LoadFast] Detected ProseMirror/TipTap editor");

        if (format === "html") {
          // Process the HTML to extract proper text content
          const plainText =
            this.convertHtmlToPlainTextWithSingleLineBreaks(text);
          return this.insertTextIntoTipTap(element, plainText);
        } else {
          // For plain text, ensure we preserve paragraphs but use single line breaks
          const processedText = this.ensureSingleLineBreaks(text);
          return this.insertTextIntoTipTap(element, processedText);
        }
      }

      // If we somehow got here with another element type, fall back to default behavior
      console.log("[LoadFast] Falling back to default insertion");

      // Try using execCommand for more reliable insertion
      document.execCommand("insertText", false, text);

      return { success: true, method: "producthunt-fallback" };
    } catch (error) {
      console.error("[LoadFast] Error in ProductHunt insertText:", error);
      return { success: false, method: "producthunt", error: error as Error };
    }
  }

  // Helper to convert HTML to plain text with single line breaks
  private convertHtmlToPlainTextWithSingleLineBreaks(html: string): string {
    // Parse the HTML
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");

    // Process paragraph elements to extract text with proper spacing
    const paragraphs: string[] = [];
    doc.querySelectorAll("p").forEach((p) => {
      const text = p.textContent?.trim() || "";
      if (text) paragraphs.push(text);
    });

    // If no paragraphs found, try to extract text another way
    if (paragraphs.length === 0) {
      // Convert <br> tags to newlines
      const textWithBreaks = html
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>/gi, "\n")
        .replace(/<[^>]*>/g, "")
        .replace(/&nbsp;/g, " ")
        .trim();

      // Split by newlines and trim each line
      return textWithBreaks
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .join("\n");
    }

    // Join paragraphs with single newlines
    return paragraphs.join("\n");
  }

  // Ensure text has single line breaks rather than double
  private ensureSingleLineBreaks(text: string): string {
    // Replace multiple consecutive newlines with a single newline
    return text
      .replace(/\r\n/g, "\n") // Normalize line endings
      .replace(/\n{2,}/g, "\n") // Replace multiple newlines with single
      .trim();
  }

  // Special method for TipTap/ProseMirror editors
  private async insertTextIntoTipTap(
    editor: HTMLElement,
    text: string
  ): Promise<InsertionResult> {
    try {
      console.log("[LoadFast] Using specialized TipTap insertion");

      // Focus the editor
      editor.focus();

      // Get current selection
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) {
        return {
          success: false,
          method: "producthunt-tiptap",
          error: new Error("No selection"),
        };
      }

      // Get current range
      const range = selection.getRangeAt(0);

      // First, check if we're within a paragraph element
      let paragraphNode = range.startContainer;
      while (
        paragraphNode &&
        paragraphNode.nodeName !== "P" &&
        paragraphNode !== editor
      ) {
        if (paragraphNode.parentNode) {
          paragraphNode = paragraphNode.parentNode;
        } else {
          break;
        }
      }

      // Split the text into lines
      const lines = text.split(/\r?\n/);

      if (lines.length === 1) {
        // Single line - just insert text at cursor
        document.execCommand("insertText", false, text);
      } else {
        // Create a document fragment for better performance
        const fragment = document.createDocumentFragment();

        // Add each line with proper separation
        lines.forEach((line, index) => {
          // Add text node for the line
          fragment.appendChild(document.createTextNode(line));

          // Add line break between lines (not after the last line)
          if (index < lines.length - 1) {
            // For TipTap, using a single <br> creates a proper line break without paragraph break
            fragment.appendChild(document.createElement("br"));
          }
        });

        // Insert the fragment
        range.deleteContents();
        range.insertNode(fragment);

        // Move cursor to the end
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
      }

      // Dispatch events to ensure editor state is updated
      editor.dispatchEvent(new Event("input", { bubbles: true }));

      return { success: true, method: "producthunt-tiptap" };
    } catch (error) {
      console.error("[LoadFast] Error in TipTap insertion:", error);

      // Fall back to simple text insertion
      try {
        document.execCommand("insertText", false, text);
        return { success: true, method: "producthunt-tiptap-fallback" };
      } catch (fallbackError) {
        return {
          success: false,
          method: "producthunt-tiptap",
          error: error instanceof Error ? error : new Error("Unknown error"),
        };
      }
    }
  }

  public static getInstance(): ProductHuntHandler {
    if (!ProductHuntHandler.instance) {
      ProductHuntHandler.instance = new ProductHuntHandler();
    }
    return ProductHuntHandler.instance;
  }
}
