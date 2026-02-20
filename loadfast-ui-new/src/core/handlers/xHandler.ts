import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { getSiteConfig, SiteConfig } from "../../config/siteConfig";
import { InsertionResult } from "../formatting/types/FormattingTypes";

export class XHandler extends BaseHandler {
  protected config: SiteConfig;
  protected override selectors: string[] = [];
  protected selectorsMap: {
    editor: string;
    root: string;
    spaContainer: string;
    [key: string]: string;
  };
  private static instance: XHandler | null = null;
  private _isInitialized: boolean = false;
  private triggerBuffer: string = "";
  private handleKeyDown: ((event: KeyboardEvent) => void) | null = null;
  private isProcessing: boolean = false;
  private mutationObserver: MutationObserver | null = null;
  private lastContent: string = "";

  private constructor() {
    const xCapabilities: EditorCapabilities = {
      supportsClipboard: false,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: true,
      requiresFocus: true,
      requiresDelay: true,
      customEvents: ["input", "change"],
      preventDefaultEvents: ["keydown", "paste"],
      hasCustomPaste: false,
    };

    super(xCapabilities);
    this.config = getSiteConfig(window.location.hostname);
    this.selectorsMap = {
      editor:
        '[contenteditable="true"], [role="textbox"], [data-testid="searchBox"], textarea',
      root: '[role="textbox"], [contenteditable="true"], [data-testid="searchBox"], textarea',
      spaContainer: "#react-root",
      ...Object.fromEntries(
        Object.entries(this.config.selectors || {}).filter(
          ([_, value]) => typeof value === "string"
        )
      ),
    };
    this.selectors = Object.values(this.selectorsMap);
  }

  public static getInstance(): XHandler {
    if (!XHandler.instance) {
      XHandler.instance = new XHandler();
    }
    return XHandler.instance;
  }

  public initialize(): boolean {
    if (this._isInitialized) {
      console.log("[LoadFast] XHandler already initialized");
      return true;
    }

    try {
      console.log("[LoadFast] Initializing XHandler...");
      document.documentElement.setAttribute("data-handler", "x");
      this.setupKeyboardListener();
      this.setupSPAObserver();
      this._isInitialized = true;
      console.log("[LoadFast] XHandler initialized successfully");
      return true;
    } catch (error) {
      console.error("[LoadFast] Failed to initialize XHandler:", error);
      this._isInitialized = false;
      return false;
    }
  }

  public async insertText(
    element: HTMLElement,
    text: string
  ): Promise<InsertionResult> {
    try {
      const editorRoot = element.closest(this.selectorsMap.root);
      const textbox =
        editorRoot?.querySelector(this.selectorsMap.editor) || element;

      if (!textbox) {
        console.error("[LoadFast] No editor element found");
        return {
          success: false,
          method: "x",
          error: new Error("No editor element found"),
        };
      }

      console.log("[LoadFast] Attempting to insert text:", text);
      const hasHTMLTags = /<[a-z][\s\S]*>/i.test(text);

      try {
        // Handle TEXTAREA elements differently
        if (textbox.tagName === "TEXTAREA") {
          // Process cursor markers in content
          const { processedText, hasCursorMarker, cursorPosition } =
            this.processCursorInContent(textbox as HTMLElement, text);

          // For textareas, we need to convert HTML to plain text with X's formatting
          const textarea = textbox as HTMLTextAreaElement;
          const start = textarea.selectionStart || 0;
          const end = textarea.selectionEnd || 0;
          const currentValue = textarea.value;

          // Convert HTML to X's formatted text
          const formattedText = hasHTMLTags
            ? this.convertHtmlToPlainText(processedText)
            : processedText;

          // Insert text at cursor position
          textarea.value =
            currentValue.slice(0, start) +
            formattedText +
            currentValue.slice(end);

          // If there was a cursor marker, position the cursor there
          if (hasCursorMarker) {
            // Calculate the final cursor position
            const finalCursorPosition = start + cursorPosition;

            console.log("[LoadFast] Positioning cursor in textarea:", {
              start,
              cursorPosition,
              finalCursorPosition,
              hasCursorMarker,
            });

            // Position cursor at the calculated position
            textarea.selectionStart = finalCursorPosition;
            textarea.selectionEnd = finalCursorPosition;
          } else {
            // Otherwise move cursor to end of inserted text
            const newPosition = start + formattedText.length;
            textarea.selectionStart = newPosition;
            textarea.selectionEnd = newPosition;
          }

          // Notify the editor
          textarea.dispatchEvent(new Event("input", { bubbles: true }));

          return { success: true, method: "x" };
        } else {
          // Original contenteditable handling with rich text support
          const selection = window.getSelection();
          const range = selection?.getRangeAt(0);

          if (!selection || !range) {
            console.error("[LoadFast] No selection range found");
            return {
              success: false,
              method: "x",
              error: new Error("No selection range found"),
            };
          }

          // Convert HTML to X's formatted text
          const formattedText = hasHTMLTags
            ? this.convertHtmlToPlainText(text)
            : text;

          // Create and dispatch beforeinput event
          const beforeInputEvent = new InputEvent("beforeinput", {
            inputType: "insertText",
            data: formattedText,
            bubbles: true,
            cancelable: true,
          });

          textbox.dispatchEvent(beforeInputEvent);

          if (!beforeInputEvent.defaultPrevented) {
            // Insert text at current cursor position
            const textNode = document.createTextNode(formattedText);
            range.deleteContents();
            range.insertNode(textNode);

            // Move cursor to end of inserted text
            range.setStartAfter(textNode);
            range.setEndAfter(textNode);
            selection.removeAllRanges();
            selection.addRange(range);
          }

          // Dispatch input event to notify X's editor
          textbox.dispatchEvent(new Event("input", { bubbles: true }));

          return { success: true, method: "x" };
        }
      } catch (e) {
        console.error("[LoadFast] Insertion failed:", e);
        return {
          success: false,
          method: "x",
          error: e as Error,
        };
      }
    } catch (error) {
      console.error("[LoadFast] Insertion failed:", error);
      return { success: false, method: "x", error: error as Error };
    }
  }

  private convertHtmlToPlainText(html: string): string {
    // Create a temporary div to parse HTML
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = html;

    // Track if we're at the start of a new line
    let isStartOfLine = true;
    let lastNodeWasBlock = false;

    // Replace common HTML elements with X's formatting
    const processNode = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || "";
        isStartOfLine = text.endsWith("\n");
        lastNodeWasBlock = false;
        return text;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const element = node as HTMLElement;
        let text = "";
        let addNewline = false;

        // Process child nodes
        for (const child of Array.from(element.childNodes)) {
          text += processNode(child);
        }

        // Add X's specific formatting
        switch (element.tagName.toLowerCase()) {
          case "p":
            addNewline = true;
            text =
              (isStartOfLine ? "" : "\n") +
              text +
              (text.endsWith("\n") ? "" : "\n");
            break;
          case "br":
            text = "\n";
            break;
          case "div":
            addNewline = true;
            text = (isStartOfLine ? "" : "\n") + text;
            break;
          case "li":
            text = "• " + text + "\n";
            break;
          case "strong":
          case "b":
          case "em":
          case "i":
          case "u":
            // Just return the text without formatting
            text = text.trim();
            break;
          case "h1":
          case "h2":
          case "h3":
            addNewline = true;
            text =
              (isStartOfLine ? "" : "\n") +
              text +
              (text.endsWith("\n") ? "" : "\n");
            break;
          case "blockquote":
            text = "> " + text + "\n";
            break;
          case "pre":
          case "code":
            text = text.trim();
            break;
        }

        lastNodeWasBlock = addNewline;
        isStartOfLine = text.endsWith("\n");
        return text;
      }

      return "";
    };

    // Process the HTML and clean up newlines
    let plainText = processNode(tempDiv)
      .replace(/\n{3,}/g, "\n\n") // Replace 3+ newlines with 2
      .replace(/^\n+/, "") // Remove leading newlines
      .replace(/\n+$/, "") // Remove trailing newlines
      .trim();

    // Ensure single newline between elements
    plainText = plainText
      .split("\n")
      .reduce((lines, line) => {
        if (lines.length === 0 || line.trim()) {
          lines.push(line);
        }
        return lines;
      }, [] as string[])
      .join("\n");

    return plainText;
  }

  private async dispatchXEvents(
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
      new Event("input", { bubbles: true }),
      new CustomEvent("x-change", {
        bubbles: true,
        detail: { type: "insert-text", text },
      }),
    ];

    for (const event of events) {
      element.dispatchEvent(event);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  private setupKeyboardListener(): void {
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown);
    }

    this.handleKeyDown = async (event: KeyboardEvent) => {
      const activeElement = document.activeElement as HTMLElement;
      if (!this.isValidTarget(activeElement)) return;

      // Handle composition and input events
      if (event.isComposing) return;

      // Don't interfere with special key combinations
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      // For backspace and delete, just update our buffer without interfering
      if (event.key === "Backspace" || event.key === "Delete") {
        this.triggerBuffer = this.triggerBuffer.slice(0, -1);
        return;
      }

      // Update buffer only for printable characters
      if (event.key.length === 1 || event.key === ".") {
        this.triggerBuffer += event.key;
        console.log("[LoadFast] X buffer updated:", this.triggerBuffer);

        // Check triggers after the character is inserted
        setTimeout(() => this.checkTriggers(activeElement), 0);
      } else if (
        event.key === " " ||
        event.key === "Enter" ||
        event.key === "Escape"
      ) {
        this.triggerBuffer = "";
      }
    };

    document.addEventListener("keydown", this.handleKeyDown);
    console.log("[LoadFast] Set up X keyboard listener");
  }

  private isValidTarget(element: HTMLElement | null): boolean {
    if (!element) {
      console.log("[LoadFast] No active element found");
      return false;
    }

    const isValid =
      element.matches(this.selectorsMap.editor) ||
      element.matches(this.selectorsMap.root) ||
      element.closest(this.selectorsMap.editor) !== null ||
      element.closest(this.selectorsMap.root) !== null;

    console.log("[LoadFast] Element validation:", {
      element: element.tagName,
      attributes: Array.from(element.attributes)
        .map((attr) => `${attr.name}="${attr.value}"`)
        .join(", "),
      isValid,
    });

    return isValid;
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    if (this.isProcessing) {
      console.log("[LoadFast] Already processing a trigger, skipping...");
      return;
    }

    try {
      this.isProcessing = true;
      console.log(
        "[LoadFast] Checking triggers with buffer:",
        this.triggerBuffer
      );

      const snippets = await this.getSnippets();

      for (const snippet of snippets) {
        if (this.triggerBuffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] Found trigger match:", snippet.trigger);

          try {
            // Handle TEXTAREA elements differently
            if (element.tagName === "TEXTAREA") {
              const textarea = element as HTMLTextAreaElement;
              const cursorPosition = textarea.selectionStart || 0;
              const triggerStartPos = cursorPosition - snippet.trigger.length;

              if (triggerStartPos < 0) {
                console.log("[LoadFast] Trigger position out of bounds");
                continue;
              }

              const currentText = textarea.value;
              const beforeTrigger = currentText.slice(0, triggerStartPos);
              const afterTrigger = currentText.slice(cursorPosition);

              console.log("[LoadFast] Text segments for textarea:", {
                before: beforeTrigger,
                after: afterTrigger,
                triggerStartPos,
                cursorPosition,
              });

              // Update textarea value without the trigger
              textarea.value = beforeTrigger + afterTrigger;

              // Set cursor position after deletion
              textarea.selectionStart = triggerStartPos;
              textarea.selectionEnd = triggerStartPos;

              // Insert the snippet content
              console.log(
                "[LoadFast] Inserting snippet content in textarea:",
                snippet.content
              );
              const insertResult = await this.insertText(
                element,
                snippet.content
              );
              console.log("[LoadFast] Insert result:", insertResult);

              // Dispatch input event to notify the editor
              textarea.dispatchEvent(new Event("input", { bubbles: true }));
            } else {
              // Original contenteditable handling
              const selection = window.getSelection();
              const range = selection?.getRangeAt(0);

              if (!selection || !range) {
                console.error("[LoadFast] No selection range found");
                continue;
              }

              // Get the text node and its content
              const textNode = range.startContainer;
              if (textNode.nodeType !== Node.TEXT_NODE) {
                console.error("[LoadFast] Not a text node in contenteditable");
                continue;
              }

              const currentText = textNode.textContent || "";
              console.log("[LoadFast] Current text:", currentText);

              // Find the actual trigger position from cursor
              const cursorPosition = range.startOffset;
              const triggerStartPos = cursorPosition - snippet.trigger.length;

              if (triggerStartPos < 0) {
                console.log("[LoadFast] Trigger position out of bounds");
                continue;
              }

              console.log("[LoadFast] Cursor position:", cursorPosition);
              console.log(
                "[LoadFast] Trigger start position:",
                triggerStartPos
              );

              // Create new text without the trigger
              const beforeTrigger = currentText.slice(0, triggerStartPos);
              const afterTrigger = currentText.slice(cursorPosition);

              console.log("[LoadFast] Text segments:", {
                before: beforeTrigger,
                after: afterTrigger,
                new: beforeTrigger + afterTrigger,
              });

              // Set up range for deletion
              range.setStart(textNode, triggerStartPos);
              range.setEnd(textNode, cursorPosition);

              // Delete the trigger text
              range.deleteContents();

              // Insert the snippet content
              console.log(
                "[LoadFast] Inserting snippet content:",
                snippet.content
              );
              const insertResult = await this.insertText(
                element,
                snippet.content
              );
              console.log("[LoadFast] Insert result:", insertResult);
            }
          } catch (error) {
            console.error(
              "[LoadFast] Error during trigger replacement:",
              error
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
      console.log("[LoadFast] Trigger processing completed");
    }
  }

  private setupSPAObserver(): void {
    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
    }

    this.mutationObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          // Re-setup keyboard listener when editor is added
          this.setupKeyboardListener();
        }
      }
    });

    const spaContainer = document.querySelector(this.selectorsMap.spaContainer);
    if (spaContainer) {
      this.mutationObserver.observe(spaContainer, {
        childList: true,
        subtree: true,
      });
      console.log("[LoadFast] SPA observer setup for X.com");
    }
  }

  public cleanup(): void {
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown);
    }
    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
    }
    this._isInitialized = false;
    this.lastContent = "";
    this.triggerBuffer = "";
  }
}
