import {
  EditorCapabilities,
  DEFAULT_CAPABILITIES,
} from "../detection/capabilities";
import { ClipboardManager } from "../../worker/clipboard/manager";
import { ClipboardFallback } from "../../worker/clipboard/fallback";
import { getSiteConfig, SiteConfig } from "../../config/siteConfig";
import {
  InsertOptions,
  InsertionResult,
} from "../formatting/types/FormattingTypes";
import { ClipboardData } from "../../worker/clipboard/manager";
import {
  CURSOR_MARKER,
  processCursorMarker,
  getCursorPositionInPlainText,
  positionCursorInElement,
  convertHtmlToPlainTextWithProperLineBreaks,
} from "../../utils/cursorUtils";

export abstract class BaseHandler {
  protected config: SiteConfig;
  protected selectors: string[];
  protected capabilities: EditorCapabilities;
  protected clipboardManager: ClipboardManager;
  protected clipboardFallback: ClipboardFallback;
  private readonly DEFAULT_FOCUS_DELAY = 10;
  private readonly DEFAULT_OPERATION_DELAY = 100;
  private readonly KEYBOARD_EVENT_DELAY = 5;
  protected isInitialized: boolean = false;

  constructor(capabilities: EditorCapabilities) {
    this.capabilities = capabilities;
    this.config = getSiteConfig(window.location.hostname);
    this.selectors = this.config.selectors;

    this.clipboardManager = new ClipboardManager();
    this.clipboardFallback = new ClipboardFallback();
  }

  abstract insertText(
    element: HTMLElement,
    text: string,
    options?: InsertOptions
  ): Promise<InsertionResult>;

  /**
   * Helper method to process text content and handle cursor markers
   * This should be called by handlers before insertion
   *
   * @param element The target element
   * @param text The text content to process
   * @param options Insert options
   * @returns Processed text and cursor info
   */
  protected processCursorInContent(
    element: HTMLElement,
    text: string,
    options?: InsertOptions
  ): {
    processedText: string;
    hasCursorMarker: boolean;
    cursorPosition: number;
    originalContent?: string;
    paragraphWithCursor?: number;
  } {
    const isHtml = options?.format === "html" || /<[a-z][\s\S]*>/i.test(text);

    // Check if the original HTML had a cursor marker
    const originalHasCursorMarker = text.includes(CURSOR_MARKER);

    // Try to find which paragraph contains the cursor (for HTML content)
    const paragraphWithCursor =
      originalHasCursorMarker && isHtml && text.includes("<p")
        ? text.split(/<\/p>/).findIndex((p) => p.includes(CURSOR_MARKER))
        : -1;

    // Check if the cursor marker needs to preserve surrounding space
    const markerIndex = text.indexOf(CURSOR_MARKER);
    const hasSpaceBefore = markerIndex > 0 && text[markerIndex - 1] === " ";
    const hasSpaceAfter =
      markerIndex + CURSOR_MARKER.length < text.length &&
      text[markerIndex + CURSOR_MARKER.length] === " ";

    // Process text to remove cursor marker and get its position
    const {
      processedContent,
      hasCursorMarker,
      cursorPosition,
      originalContent,
    } = processCursorMarker(text);

    // For HTML content that will be converted to plain text,
    // we need to adjust the cursor position to account for the conversion
    let adjustedCursorPosition = cursorPosition;

    if (
      hasCursorMarker &&
      isHtml &&
      (element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        this.capabilities.nativeFormat === "plaintext")
    ) {
      // Create a version of the HTML with the cursor marker preserved for position detection
      const htmlWithCursorMarker = originalContent;

      // Process HTML to plaintext with special attention to cursor position
      // For positioning calculation, convert the original text with the cursor marker still in it
      const plainTextWithMarker = convertHtmlToPlainTextWithProperLineBreaks(
        htmlWithCursorMarker,
        true
      );

      // Check if the marker is directly preserved in the converted text
      const markerPositionInPlainText =
        plainTextWithMarker.indexOf(CURSOR_MARKER);

      if (markerPositionInPlainText !== -1) {
        // Great, we found the cursor marker directly in the plaintext
        adjustedCursorPosition = markerPositionInPlainText;
        console.log("[LoadFast] Direct cursor marker found in plain text:", {
          adjustedCursorPosition,
          plainTextWithMarker,
        });
      } else {
        // Fallback to the previous method
        const plainText = convertHtmlToPlainTextWithProperLineBreaks(
          processedContent,
          true
        );

        // Get cursor position using specialized function
        adjustedCursorPosition = getCursorPositionInPlainText(text, plainText);
      }

      // If cursor is at a p tag boundary, the adjustment might need finer control
      const isParagraphBoundary = text
        .substring(0, cursorPosition)
        .includes("</p>");

      if (isParagraphBoundary) {
        console.log(
          "[LoadFast] Cursor is at paragraph boundary, special handling applied"
        );
      }
    }

    console.log("[LoadFast] Processed cursor in content:", {
      hasCursorMarker,
      originalPosition: cursorPosition,
      adjustedPosition: adjustedCursorPosition,
      isHtml,
      hasSpaceBefore,
      hasSpaceAfter,
      paragraphWithCursor,
    });

    return {
      processedText: processedContent,
      hasCursorMarker,
      cursorPosition: adjustedCursorPosition,
      originalContent,
      paragraphWithCursor,
    };
  }

  /**
   * Helper method to position cursor after insertion
   * Should be called by handlers after successful insertion if cursor marker was present
   *
   * @param element Target element
   * @param cursorPosition Position where cursor should be placed
   * @param isContentEditable Whether the element is contenteditable
   */
  protected positionCursorAfterInsertion(
    element: HTMLElement,
    cursorPosition: number,
    isContentEditable: boolean = false
  ): void {
    if (cursorPosition < 0) return;

    try {
      // Make sure element is focused first
      element.focus();

      // Handle different element types
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        // For input/textarea, simply set selectionStart and selectionEnd
        element.focus();
        element.selectionStart = cursorPosition;
        element.selectionEnd = cursorPosition;

        // Dispatch input event to notify of cursor change
        element.dispatchEvent(new Event("input", { bubbles: true }));

        // Additional focus attempt to ensure cursor visibility
        setTimeout(() => {
          element.focus();
        }, 10);
      } else if (isContentEditable || element.isContentEditable) {
        // For contenteditable elements, we need more complex cursor positioning
        positionCursorInElement(element, cursorPosition);

        // Focus the element again after a small delay to ensure cursor is visible
        setTimeout(() => {
          element.focus();

          // Dispatch additional events to help maintain focus
          element.dispatchEvent(new Event("focus", { bubbles: true }));

          // A simulated key event can help ensure cursor visibility
          element.dispatchEvent(
            new KeyboardEvent("keydown", {
              bubbles: true,
              cancelable: true,
              key: "ArrowRight",
              keyCode: 39,
            })
          );

          // For rich text editors, a click and mouseup can help ensure the cursor is recognized
          element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
        }, 50);
      }
    } catch (error) {
      console.error("[LoadFast] Error positioning cursor:", error);

      // Even if positioning fails, try to maintain focus
      setTimeout(() => {
        try {
          element.focus();
        } catch (e) {
          console.error("[LoadFast] Focus recovery failed:", e);
        }
      }, 100);
    }
  }

  protected async waitForElement(element: HTMLElement): Promise<void> {
    if (!element.isConnected) {
      throw new Error("Element is not connected to the DOM");
    }

    try {
      if (this.capabilities.requiresFocus) {
        const activeElement = document.activeElement;
        element.focus();

        // Verify focus was actually received
        await new Promise<void>((resolve, reject) => {
          setTimeout(() => {
            if (document.activeElement !== element) {
              reject(new Error("Failed to focus element"));
            }
            resolve();
          }, this.DEFAULT_FOCUS_DELAY);
        });
      }

      if (this.capabilities.requiresDelay) {
        await new Promise((resolve) =>
          setTimeout(resolve, this.DEFAULT_OPERATION_DELAY)
        );
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Unknown error occurred";
      throw new Error(`Element preparation failed: ${message}`);
    }
  }

  protected async convertToNativeFormat(
    text: string,
    options?: InsertOptions
  ): Promise<string> {
    // Process cursor markers before format conversion
    const { processedText } = this.processCursorInContent(
      document.createElement("div"), // Dummy element for processing
      text,
      options
    );

    if (!options?.format || options.format !== "html") {
      return processedText;
    }

    // Create a temporary div to parse HTML
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = processedText;

    // If editor has its own HTML handling, return as is
    if (this.capabilities.supportsHTML) {
      return processedText;
    }

    // Convert to editor's native format if needed
    if (this.capabilities.nativeFormat === "plaintext") {
      // Use improved HTML-to-plaintext conversion for better paragraph handling
      // Pass true to preserve trailing spaces, which is important for cursor positioning
      return convertHtmlToPlainTextWithProperLineBreaks(processedText, true);
    }

    return processedText;
  }

  protected async useClipboardStrategy(
    element: HTMLElement,
    text: string,
    options?: InsertOptions
  ): Promise<InsertionResult> {
    if (!this.capabilities.supportsClipboard) {
      return {
        success: false,
        method: "clipboard",
        error: new Error("Clipboard strategy not supported"),
        details: {
          stage: "capability-check",
          timestamp: Date.now(),
        },
      };
    }

    const attemptedMethods: string[] = [];

    try {
      // Save original clipboard content
      const originalClipboard =
        await this.clipboardManager.getClipboardContent();

      // Set content type and prepare data
      const contentType =
        options?.format === "html" ? "text/html" : "text/plain";
      const clipboardData: ClipboardData = {
        text: options?.format === "html" ? text.replace(/<[^>]+>/g, "") : text,
        type: contentType,
      };

      // If HTML format, add HTML content
      if (options?.format === "html") {
        clipboardData.html = text;
      }

      // Try native clipboard API
      const clipboardSuccess = await this.clipboardManager.setClipboardContent(
        clipboardData
      );
      attemptedMethods.push("native-clipboard");

      if (clipboardSuccess) {
        // Try execCommand paste
        try {
          const execSuccess = document.execCommand("paste");
          attemptedMethods.push("execCommand");

          if (execSuccess) {
            return {
              success: true,
              method: "clipboard-exec",
              details: { attemptedMethods },
            };
          }
        } catch (e) {
          console.warn("execCommand paste failed:", e);
        }

        // Try clipboard event
        try {
          const clipboardEvent = new ClipboardEvent("paste", {
            bubbles: true,
            cancelable: true,
            clipboardData: new DataTransfer(),
          });

          if (clipboardEvent.clipboardData) {
            if (options?.format === "html") {
              clipboardEvent.clipboardData.setData("text/html", text);
              clipboardEvent.clipboardData.setData(
                "text/plain",
                text.replace(/<[^>]+>/g, "")
              );
            } else {
              clipboardEvent.clipboardData.setData("text/plain", text);
            }
            attemptedMethods.push("clipboard-event");

            const eventSuccess = element.dispatchEvent(clipboardEvent);
            if (eventSuccess) {
              return {
                success: true,
                method: "clipboard-event",
                details: { attemptedMethods },
              };
            }
          }
        } catch (e) {
          console.warn("Clipboard event failed:", e);
        }
      }

      // Try fallback mechanism
      attemptedMethods.push("clipboard-fallback");
      const fallbackSuccess = await this.clipboardFallback.copyToClipboard({
        text: options?.format === "html" ? text : text.replace(/<[^>]+>/g, ""),
        html: options?.format === "html" ? text : undefined,
      });

      if (fallbackSuccess) {
        return {
          success: true,
          method: "clipboard-fallback",
          details: { attemptedMethods },
        };
      }

      return {
        success: false,
        method: "clipboard",
        error: new Error("All clipboard methods failed"),
        details: {
          stage: "all-methods-failed",
          attemptedMethods,
          timestamp: Date.now(),
        },
      };
    } catch (error) {
      return {
        success: false,
        method: "clipboard",
        error: error instanceof Error ? error : new Error("Unknown error"),
        details: {
          stage: "unexpected-error",
          attemptedMethods,
          timestamp: Date.now(),
        },
      };
    } finally {
      // Restore original clipboard content
      await this.clipboardManager.restoreClipboard().catch((error) => {
        console.error("Failed to restore clipboard:", error);
      });
    }
  }

  protected async useDirectInsertion(
    element: HTMLElement,
    text: string,
    options?: InsertOptions
  ): Promise<InsertionResult> {
    if (!this.capabilities.supportsDirectInsertion) {
      return {
        success: false,
        method: "direct",
        error: new Error("Direct insertion not supported"),
        details: { stage: "capability-check" },
      };
    }

    try {
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        const start = element.selectionStart ?? 0;
        const end = element.selectionEnd ?? 0;

        // Save current scroll position
        const scrollTop = element.scrollTop;

        element.setRangeText(text, start, end, "end");

        // Restore scroll position to prevent jumping
        element.scrollTop = scrollTop;

        // Dispatch events
        const events = [
          new Event("input", { bubbles: true }),
          new Event("change", { bubbles: true }),
        ];

        for (const event of events) {
          element.dispatchEvent(event);
        }

        return {
          success: true,
          method: "direct-input",
        };
      }

      if (element.isContentEditable) {
        const selection = window.getSelection();
        if (!selection) {
          throw new Error("No selection available");
        }

        if (selection.rangeCount === 0) {
          throw new Error("No range available");
        }

        const range = selection.getRangeAt(0);

        // Handle HTML content if format is specified
        if (options?.format === "html") {
          const temp = document.createElement("div");
          temp.innerHTML = text;

          range.deleteContents();
          range.insertNode(temp.firstChild || document.createTextNode(text));
        } else {
          const textNode = document.createTextNode(text);
          range.deleteContents();
          range.insertNode(textNode);
        }

        // Dispatch events
        const events = [
          new InputEvent("input", {
            bubbles: true,
            data: text,
            inputType: "insertText",
          }),
          new Event("change", { bubbles: true }),
        ];

        for (const event of events) {
          element.dispatchEvent(event);
        }

        return {
          success: true,
          method: "direct-contenteditable",
        };
      }

      return {
        success: false,
        method: "direct",
        error: new Error("Unsupported element type for direct insertion"),
        details: { stage: "element-type-check" },
      };
    } catch (error) {
      return {
        success: false,
        method: "direct",
        error: error instanceof Error ? error : new Error("Unknown error"),
        details: {
          stage: "insertion-attempt",
          timestamp: Date.now(),
        },
      };
    }
  }

  protected async simulateKeyboardEvents(
    element: HTMLElement,
    text: string
  ): Promise<InsertionResult> {
    if (!this.capabilities.supportsKeyboardEvents) {
      return {
        success: false,
        method: "keyboard",
        error: new Error("Keyboard events not supported"),
        details: { stage: "capability-check" },
      };
    }

    const attemptedChars: string[] = [];

    try {
      for (const char of text) {
        attemptedChars.push(char);

        const events = [
          new KeyboardEvent("keydown", {
            key: char,
            code: `Key${char.toUpperCase()}`,
            bubbles: true,
            cancelable: true,
          }),
          new KeyboardEvent("keypress", {
            key: char,
            code: `Key${char.toUpperCase()}`,
            bubbles: true,
            cancelable: true,
          }),
          new InputEvent("beforeinput", {
            inputType: "insertText",
            data: char,
            bubbles: true,
            cancelable: true,
          }),
          new InputEvent("input", {
            inputType: "insertText",
            data: char,
            bubbles: true,
          }),
          new KeyboardEvent("keyup", {
            key: char,
            code: `Key${char.toUpperCase()}`,
            bubbles: true,
            cancelable: true,
          }),
        ];

        for (const event of events) {
          const cancelled = !element.dispatchEvent(event);
          if (cancelled && event.cancelable) {
            return {
              success: false,
              method: "keyboard",
              error: new Error(
                `Event '${event.type}' was cancelled by the application`
              ),
              details: {
                stage: "event-dispatch",
                attemptedChars: attemptedChars.join(""),
                timestamp: Date.now(),
              },
            };
          }
          await new Promise((resolve) =>
            setTimeout(resolve, this.KEYBOARD_EVENT_DELAY)
          );
        }
      }

      return {
        success: true,
        method: "keyboard",
        details: {
          stage: "complete",
          attemptedChars: attemptedChars.join(""),
        },
      };
    } catch (error) {
      return {
        success: false,
        method: "keyboard",
        error: error instanceof Error ? error : new Error("Unknown error"),
        details: {
          stage: "keyboard-simulation",
          attemptedChars: attemptedChars.join(""),
          timestamp: Date.now(),
        },
      };
    }
  }

  getCapabilities(): EditorCapabilities {
    return { ...this.capabilities };
  }

  cleanup(): void {
    this.clipboardManager.cleanup();
    this.clipboardFallback.cleanup();
  }

  public static getInstance(): BaseHandler {
    throw new Error("getInstance must be implemented by handler");
  }

  public abstract initialize(): boolean;

  public isHandlerInitialized(): boolean {
    return this.isInitialized;
  }

  /**
   * Helper method to get snippets from storage
   * @returns Array of snippets or empty array if none found
   */
  protected async getSnippets() {
    try {
      const result = await chrome.storage.local.get(["snippets"]);
      return result.snippets || [];
    } catch (error) {
      console.error("[LoadFast] Error getting snippets:", error);
      return [];
    }
  }
}
