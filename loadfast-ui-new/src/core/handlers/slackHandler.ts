import { BaseHandler } from "./baseHandler";
import { InsertionResult } from "../types/insertionResult";
import { getSiteConfig, SiteConfig } from "../../config/siteConfig";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertOptions } from "../formatting/types/FormattingTypes";
import { UniversalHandler } from "./universalHandler";

export class SlackHandler extends BaseHandler {
  protected config: SiteConfig = getSiteConfig(window.location.hostname);
  protected selectors: string[] = [
    '.ql-editor[contenteditable="true"][role="textbox"]',
    '[data-qa="message_input"]',
    ".c-texty_input_unstyled",
    ".ql-container",
  ];
  private static instance: SlackHandler | null = null;
  private _isInitialized: boolean = false;
  private triggerBuffer: string = "";
  private isProcessing: boolean = false;
  private handleKeyDown: ((event: KeyboardEvent) => void) | null = null;
  private lastActionTime: number = 0;
  private readonly debounceTime = 200; // ms

  constructor() {
    // Only check for existing handler
    if (document.documentElement.getAttribute("data-handler")) {
      console.log(
        "[LoadFast] Another handler is active, skipping SlackHandler"
      );
      return;
    }

    const slackCapabilities: EditorCapabilities = {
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

    super(slackCapabilities);

    // Update config and selectors after super() call
    this.config = getSiteConfig(window.location.hostname);
    this.selectors = this.config.selectors || [
      '.ql-editor[contenteditable="true"][role="textbox"]',
      '[data-qa="message_input"]',
      ".c-texty_input_unstyled",
      ".ql-container",
    ];

    // Disable UniversalHandler if it's active
    this.disableUniversalHandler();

    // Set data-handler attribute
    document.documentElement.setAttribute("data-handler", "slack");
    console.log("[LoadFast] Set handler to slack");
  }

  private disableUniversalHandler(): void {
    try {
      // Get the UniversalHandler instance
      const universalHandler = UniversalHandler.getInstance();

      // Call cleanup method if it exists
      if (universalHandler && typeof universalHandler.cleanup === "function") {
        universalHandler.cleanup();
        console.log("[LoadFast] Disabled UniversalHandler");
      }

      // Remove the universal handler's event listeners
      if (universalHandler && universalHandler["handleKeyDown"]) {
        document.removeEventListener(
          "keydown",
          universalHandler["handleKeyDown"]
        );
        console.log("[LoadFast] Removed UniversalHandler keyboard listener");
      }
    } catch (error) {
      console.error("[LoadFast] Error disabling UniversalHandler:", error);
    }
  }

  public initialize(): boolean {
    if (this._isInitialized) {
      console.log("[LoadFast] SlackHandler already initialized");
      return true;
    }

    try {
      console.log("[LoadFast] Initializing SlackHandler...");
      this.setupKeyboardListener();
      this._isInitialized = true;
      console.log("[LoadFast] SlackHandler initialized successfully");
      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing SlackHandler:", error);
      this._isInitialized = false;
      return false;
    }
  }

  private setupKeyboardListener(): void {
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown);
    }

    this.handleKeyDown = async (event: KeyboardEvent) => {
      const activeElement = document.activeElement as HTMLElement;
      if (!this.isValidTarget(activeElement)) return;

      // Skip processing if we're already handling a trigger
      if (this.isProcessing) {
        console.log(
          "[LoadFast] Already processing a trigger, skipping keydown handling"
        );
        return;
      }

      if (event.key.length === 1 || event.key === ".") {
        this.triggerBuffer += event.key;
        console.log("[LoadFast] Slack buffer updated:", this.triggerBuffer);

        // Don't use debounce for checking triggers - we want to check immediately
        await this.checkTriggers(activeElement);
      } else if (event.key === "Backspace" || event.key === "Delete") {
        this.triggerBuffer = this.triggerBuffer.slice(0, -1);
        console.log("[LoadFast] Buffer after backspace:", this.triggerBuffer);
      } else if (
        event.key === " " ||
        event.key === "Enter" ||
        this.triggerBuffer.length > 30
      ) {
        console.log(
          "[LoadFast] Clearing buffer due to space/enter/length limit"
        );
        this.triggerBuffer = "";
      }
    };

    // Also add an input event listener to catch clipboard pastes
    const handleInput = async (event: Event) => {
      if (this.isProcessing) return;

      const element = event.target as HTMLElement;
      if (!this.isValidTarget(element)) return;

      // Update buffer with the latest input content
      // This is especially important for paste operations
      try {
        const editorContent = element.textContent || "";
        // Keep the last 30 characters
        this.triggerBuffer = editorContent.slice(-30);
        console.log(
          "[LoadFast] Buffer updated from input event:",
          this.triggerBuffer
        );

        // Check triggers with a slight delay to let the input stabilize
        setTimeout(() => this.checkTriggers(element), 10);
      } catch (error) {
        console.error("[LoadFast] Error in input handler:", error);
      }
    };

    document.addEventListener("keydown", this.handleKeyDown, true);
    document.addEventListener("input", handleInput, true);
    console.log("[LoadFast] Set up Slack keyboard and input listeners");
  }

  private isValidTarget(element: HTMLElement | null): boolean {
    if (!element) return false;

    // Slack-specific checks
    return (
      element.matches('.ql-editor[contenteditable="true"][role="textbox"]') ||
      element.closest('[data-qa="message_input"]') !== null ||
      element.closest(".c-texty_input_unstyled") !== null ||
      element.closest(".ql-container") !== null ||
      element.isContentEditable
    );
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    // Skip if already processing a trigger
    if (this.isProcessing) {
      console.log("[LoadFast] Already processing a trigger, skipping check");
      return;
    }

    try {
      // Set processing flag to prevent multiple simultaneous processing
      this.isProcessing = true;
      console.log(
        "[LoadFast] Starting trigger check with buffer:",
        this.triggerBuffer
      );

      // If buffer is empty, exit early
      if (!this.triggerBuffer) {
        this.isProcessing = false;
        return;
      }

      const snippets = await this.getSnippets();
      console.log("[LoadFast] Retrieved snippets for Slack:", snippets);

      // Loop through snippets array
      for (const snippet of snippets) {
        // Store buffer in a local variable to avoid async issues
        const currentBuffer = this.triggerBuffer;
        console.log(
          "[LoadFast] Checking trigger:",
          snippet.trigger,
          "against buffer:",
          currentBuffer
        );

        if (currentBuffer.endsWith(snippet.trigger)) {
          console.log(
            "[LoadFast] Found matching trigger:",
            snippet.trigger,
            "for content:",
            snippet.content
          );

          // Get the actual editable element
          const editorElement = this.findQuillEditor(element);
          if (!editorElement) {
            console.log("[LoadFast] Could not find Quill editor element");
            this.isProcessing = false;
            return;
          }

          // Clear the buffer BEFORE deletion to prevent duplicate activations
          // This is crucial to prevent buffer issues
          const originalBuffer = this.triggerBuffer;
          this.triggerBuffer = "";
          console.log("[LoadFast] Cleared buffer before trigger handling");

          // First delete the trigger
          console.log("[LoadFast] Starting trigger deletion...");
          const deleteSuccess = await this.deleteTriggerWord(
            editorElement,
            snippet.trigger
          );

          if (deleteSuccess) {
            // Then insert the snippet
            console.log("[LoadFast] Starting snippet insertion...");
            const insertResult = await this.insertText(
              editorElement,
              snippet.content
            );
            console.log(
              "[LoadFast] Snippet insertion completed:",
              insertResult
            );

            // Set a small timeout before allowing new trigger processing
            // This helps prevent immediate re-processing of the same trigger
            setTimeout(() => {
              this.isProcessing = false;
              console.log("[LoadFast] Reset processing flag after delay");
            }, 200);

            return;
          } else {
            // If deletion failed, restore buffer
            this.triggerBuffer = originalBuffer;
            console.log(
              "[LoadFast] Deletion failed, restored buffer:",
              this.triggerBuffer
            );
          }

          break;
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error in checkTriggers:", error);
    } finally {
      // Reset processing flag unless we've handled a successful match
      // (in which case the timeout will reset it)
      if (this.isProcessing) {
        this.isProcessing = false;
        console.log("[LoadFast] Reset processing flag");
      }
    }
  }

  private findQuillEditor(element: HTMLElement): HTMLElement | null {
    // If element is already the Quill editor, return it
    if (element.matches('.ql-editor[contenteditable="true"]')) {
      return element;
    }

    // Try to find the editor within the current element
    const editor = element.querySelector('.ql-editor[contenteditable="true"]');
    if (editor) {
      return editor as HTMLElement;
    }

    // Try to find the editor by searching upward, then finding the editor inside
    const container = element.closest(".ql-container, .c-texty_input_unstyled");
    if (container) {
      const editor = container.querySelector(
        '.ql-editor[contenteditable="true"]'
      );
      if (editor) {
        return editor as HTMLElement;
      }
    }

    // If all else fails, look for any Quill editor in the document
    const allEditors = document.querySelectorAll(
      '.ql-editor[contenteditable="true"]'
    );
    if (allEditors.length > 0) {
      return allEditors[0] as HTMLElement;
    }

    return null;
  }

  private isDebounced(): boolean {
    const now = Date.now();
    const debounced = now - this.lastActionTime < this.debounceTime;

    if (!debounced) {
      this.lastActionTime = now;
    } else {
      console.log("[LoadFast] Action debounced");
    }

    return debounced;
  }

  private async deleteTriggerWord(
    element: HTMLElement,
    trigger: string
  ): Promise<boolean> {
    try {
      console.log("[LoadFast] Deleting trigger word:", trigger);

      // Get the selection
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) {
        console.log("[LoadFast] No selection found in Slack editor");
        return false;
      }

      const range = selection.getRangeAt(0);

      // Create a new range for deletion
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

      // Delete the content
      deleteRange.deleteContents();

      // Dispatch input for deletion
      element.dispatchEvent(
        new InputEvent("input", {
          inputType: "deleteContentBackward",
          bubbles: true,
          cancelable: true,
        })
      );

      // Also use backspace simulation for more reliable deletion
      for (let i = 0; i < trigger.length; i++) {
        element.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Backspace",
            code: "Backspace",
            bubbles: true,
            cancelable: true,
          })
        );
        await new Promise((resolve) => setTimeout(resolve, 5));
      }

      // Small delay after deletion
      await new Promise((resolve) => setTimeout(resolve, 20));

      return true;
    } catch (error) {
      console.error("[LoadFast] Error in deleteTriggerWord:", error);
      return false;
    }
  }

  async insertText(
    element: HTMLElement,
    text: string,
    options?: InsertOptions
  ): Promise<InsertionResult> {
    try {
      // Focus the element first
      element.focus();

      // Check for HTML content
      const isHtml = this.isHtmlContent(text) || options?.format === "html";
      let contentToInsert = text;

      if (isHtml) {
        contentToInsert = this.convertHtmlToPlainText(text);
        console.log(
          "[LoadFast] Converted HTML to plain text:",
          contentToInsert
        );
      }

      // Convert newlines to carriage return + line feed for better recognition in rich text editors
      contentToInsert = contentToInsert.replace(/\n/g, "\r\n");
      console.log(
        "[LoadFast] Formatted with carriage returns:",
        contentToInsert
      );

      // Check if this is multi-line content
      const isMultiLine = contentToInsert.includes("\r\n");
      console.log("[LoadFast] Content has multiple lines:", isMultiLine);

      // Get selection
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) {
        throw new Error("No selection available");
      }

      const range = selection.getRangeAt(0);

      // Dispatch beforeinput event
      element.dispatchEvent(
        new InputEvent("beforeinput", {
          inputType: "insertText",
          data: contentToInsert,
          bubbles: true,
          cancelable: true,
        })
      );

      if (isMultiLine) {
        // For Slack's Quill editor - insert as a single operation with proper cursor handling
        try {
          // First clear any existing selection
          range.deleteContents();

          // Create a text node with the entire content including carriage returns
          const textNode = document.createTextNode(contentToInsert);
          range.insertNode(textNode);
          range.setStartAfter(textNode);
          range.setEndAfter(textNode);

          // Add a small delay to let Quill process the insertion
          await new Promise((resolve) =>
            setTimeout(resolve, isMultiLine ? 100 : 50)
          );

          // For each line break in content, simulate Enter key press
          const enterCount = (contentToInsert.match(/\r\n/g) || []).length;
          for (let i = 0; i < enterCount; i++) {
            element.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "Enter",
                code: "Enter",
                bubbles: true,
                cancelable: true,
              })
            );
            await new Promise((resolve) => setTimeout(resolve, 10));
          }

          // Update the selection to ensure cursor is at the right place
          selection.removeAllRanges();
          selection.addRange(range);
        } catch (multilineError) {
          console.error(
            "[LoadFast] Error handling multi-line content:",
            multilineError
          );

          // Fallback to line-by-line insertion
          const lines = contentToInsert.split(/\r\n/);
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (line.trim()) {
              // Insert the line
              const textNode = document.createTextNode(line);
              range.insertNode(textNode);
              range.setStartAfter(textNode);
              range.setEndAfter(textNode);
            }

            // Add line break if not the last line
            if (i < lines.length - 1) {
              // In Quill, press Enter to create a new line
              element.dispatchEvent(
                new KeyboardEvent("keydown", {
                  key: "Enter",
                  code: "Enter",
                  bubbles: true,
                  cancelable: true,
                })
              );
              await new Promise((resolve) => setTimeout(resolve, 20));
            }
          }
        }
      } else {
        // Single line content - more straightforward
        const textNode = document.createTextNode(contentToInsert);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.setEndAfter(textNode);
      }

      // Update selection
      selection.removeAllRanges();
      selection.addRange(range);

      // Dispatch input event to ensure Quill processes changes
      element.dispatchEvent(
        new InputEvent("input", {
          inputType: "insertText",
          data: contentToInsert,
          bubbles: true,
          cancelable: true,
        })
      );

      // Add change event for good measure
      element.dispatchEvent(new Event("change", { bubbles: true }));

      // Position cursor at the end, with different strategies for multi-line content
      if (isMultiLine) {
        // For multi-line content, we need to handle Quill's paragraph structure
        await new Promise((resolve) => setTimeout(resolve, 150));
        await this.positionCursorForMultilineContent(element);
      } else {
        this.setCursorToEnd(element);
      }

      return {
        success: true,
        method: "slack-direct",
      };
    } catch (error) {
      console.error("[LoadFast] Slack insertion failed:", error);

      // Fallback to clipboard paste
      try {
        console.log("[LoadFast] Trying clipboard paste fallback");

        // Store original clipboard content
        const originalClipboard = await navigator.clipboard
          .readText()
          .catch(() => "");

        // Set new content to clipboard
        await navigator.clipboard.writeText(text);

        // Focus element and paste
        element.focus();
        document.execCommand("paste");

        // Restore original clipboard content
        await navigator.clipboard.writeText(originalClipboard);

        return {
          success: true,
          method: "slack-clipboard",
        };
      } catch (fallbackError) {
        console.error(
          "[LoadFast] All insertion methods failed:",
          fallbackError
        );
        return {
          success: false,
          method: "slack",
          error: error as Error,
        };
      }
    }
  }

  /**
   * Specifically for positioning the cursor at the end of multi-line content
   */
  private async positionCursorForMultilineContent(
    element: HTMLElement
  ): Promise<void> {
    try {
      // Try to find all paragraph elements in Quill editor
      const paragraphs = element.querySelectorAll("p");
      if (paragraphs.length > 0) {
        // Get the last paragraph
        const lastParagraph = paragraphs[paragraphs.length - 1] as HTMLElement;
        console.log("[LoadFast] Positioning cursor at last paragraph");

        // Focus on it
        lastParagraph.click();
        lastParagraph.focus();

        // Create a selection at the end of this paragraph
        const selection = window.getSelection();
        if (selection) {
          selection.removeAllRanges();
          const range = document.createRange();

          if (
            lastParagraph.firstChild &&
            lastParagraph.firstChild.nodeType === Node.TEXT_NODE
          ) {
            // If there's a text node, place cursor at the end of it
            const textNode = lastParagraph.firstChild;
            range.setStart(textNode, textNode.textContent?.length || 0);
            range.setEnd(textNode, textNode.textContent?.length || 0);
          } else {
            // Otherwise place at the end of the paragraph
            range.selectNodeContents(lastParagraph);
            range.collapse(false);
          }

          selection.addRange(range);
        }

        // Add a final focus and click for good measure
        lastParagraph.click();
        element.focus();
        lastParagraph.focus();
      } else {
        // Look for Quill-specific block elements
        const blocks = element.querySelectorAll(".ql-editor > *");
        if (blocks.length > 0) {
          const lastBlock = blocks[blocks.length - 1] as HTMLElement;
          lastBlock.click();
          lastBlock.focus();

          // Set selection to end of this block
          const selection = window.getSelection();
          if (selection) {
            selection.removeAllRanges();
            const range = document.createRange();
            range.selectNodeContents(lastBlock);
            range.collapse(false);
            selection.addRange(range);
          }
        } else {
          // Fallback to standard cursor positioning
          this.setCursorToEnd(element);
        }
      }
    } catch (error) {
      console.error(
        "[LoadFast] Error in positionCursorForMultilineContent:",
        error
      );
      // Fallback to standard positioning
      this.setCursorToEnd(element);
    }
  }

  /**
   * Set cursor to the end of content in the editor
   */
  private setCursorToEnd(element: HTMLElement): void {
    try {
      const selection = window.getSelection();
      if (!selection) return;

      // Clear existing selection
      selection.removeAllRanges();

      // Find all text nodes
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

      findTextNodes(element);

      if (textNodes.length > 0) {
        // Use the last text node
        const lastTextNode = textNodes[textNodes.length - 1];
        const range = document.createRange();
        range.setStart(lastTextNode, lastTextNode.textContent?.length || 0);
        range.setEnd(lastTextNode, lastTextNode.textContent?.length || 0);
        selection.addRange(range);
      } else {
        // Fallback - select the end of the element
        const range = document.createRange();
        range.selectNodeContents(element);
        range.collapse(false);
        selection.addRange(range);
      }
    } catch (error) {
      console.error("[LoadFast] Error setting cursor position:", error);
    }
  }

  /**
   * Check if the text is HTML content
   */
  private isHtmlContent(text: string): boolean {
    return /<\/?[a-z][\s\S]*>/i.test(text);
  }

  /**
   * Converts HTML content to plain text with proper line breaks
   */
  private convertHtmlToPlainText(html: string): string {
    // Create a temporary div to hold the HTML
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = html;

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
          // Use carriage return + line feed for paragraph separation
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

    // Process all paragraph elements
    const paragraphElements = tempDiv.querySelectorAll("p");
    let result = "";

    if (paragraphElements.length > 0) {
      // Handle case with explicit paragraph elements
      Array.from(paragraphElements).forEach((p) => {
        const content = processContent(p).trim();
        if (content) {
          result += content + "\r\n";
        }
      });
    } else {
      // Handle case with no paragraph elements
      result = Array.from(tempDiv.childNodes)
        .map((node) => processContent(node))
        .join("")
        .trim();
    }

    // Clean up multiple consecutive line breaks
    result = result.replace(/\r\n\r\n+/g, "\r\n\r\n").trim();

    console.log("[LoadFast] Converted HTML to plain text:", result);
    return result;
  }

  public cleanup(): void {
    console.log("[LoadFast] Cleaning up SlackHandler");

    // Remove keyboard event listener
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown);
      this.handleKeyDown = null;
    }

    // Reset state
    this.triggerBuffer = "";
    this.isProcessing = false;
    this._isInitialized = false;

    // Remove data-handler attribute if it's set to slack
    if (document.documentElement.getAttribute("data-handler") === "slack") {
      document.documentElement.removeAttribute("data-handler");
    }

    // Call parent cleanup
    super.cleanup();

    // Reset the instance
    SlackHandler.instance = null;

    console.log("[LoadFast] SlackHandler cleaned up");
  }

  public static getInstance(): SlackHandler {
    if (!SlackHandler.instance) {
      SlackHandler.instance = new SlackHandler();
    }
    return SlackHandler.instance;
  }
}
