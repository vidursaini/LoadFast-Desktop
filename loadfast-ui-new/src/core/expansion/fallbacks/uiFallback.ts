import { InsertionResult } from "../../handlers/baseHandler";
import { FallbackStrategy } from "./chain";

interface FallbackUIOptions {
  timeout?: number;
  position?: "top" | "bottom";
  theme?: "light" | "dark";
}

export class UIFallback implements FallbackStrategy {
  private container: HTMLElement | null = null;
  private options: Required<FallbackUIOptions>;

  constructor(options: FallbackUIOptions = {}) {
    this.options = {
      timeout: 10000,
      position: "top",
      theme: "light",
      ...options,
    };
  }

  async execute(element: HTMLElement, text: string): Promise<InsertionResult> {
    try {
      // Create and show UI
      this.createUI(element, text);

      // Wait for user action or timeout
      const result = await Promise.race([
        this.waitForUserAction(),
        this.timeout(this.options.timeout),
      ]);

      return result;
    } catch (error) {
      return {
        success: false,
        method: "ui-fallback",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    } finally {
      this.cleanup();
    }
  }

  private createUI(element: HTMLElement, text: string): void {
    // Create container
    this.container = document.createElement("div");
    this.container.style.cssText = `
      position: fixed;
      ${this.options.position}: 20px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 999999;
      padding: 16px;
      border-radius: 8px;
      background: ${this.options.theme === "light" ? "#ffffff" : "#1a1a1a"};
      color: ${this.options.theme === "light" ? "#000000" : "#ffffff"};
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      font-family: system-ui, -apple-system, sans-serif;
      max-width: 400px;
      width: 90%;
    `;

    // Create content
    const content = document.createElement("div");
    content.innerHTML = `
      <div style="margin-bottom: 12px;">
        Unable to insert text automatically. Please choose an action:
      </div>
      <div style="display: flex; gap: 8px; justify-content: flex-end;">
        <button class="ui-fallback-copy" style="
          padding: 8px 16px;
          border-radius: 4px;
          border: none;
          background: ${this.options.theme === "light" ? "#f0f0f0" : "#333333"};
          color: inherit;
          cursor: pointer;
        ">Copy to Clipboard</button>
        <button class="ui-fallback-insert" style="
          padding: 8px 16px;
          border-radius: 4px;
          border: none;
          background: #0066cc;
          color: white;
          cursor: pointer;
        ">Try Insert Again</button>
      </div>
    `;

    this.container.appendChild(content);
    document.body.appendChild(this.container);

    // Add event listeners
    const copyButton = this.container.querySelector(".ui-fallback-copy");
    const insertButton = this.container.querySelector(".ui-fallback-insert");

    copyButton?.addEventListener("click", () => this.handleCopy(text));
    insertButton?.addEventListener("click", () =>
      this.handleInsert(element, text)
    );
  }

  private async handleCopy(text: string): Promise<void> {
    console.log("[UIFallback] Attempting to copy text to clipboard");
    try {
      await navigator.clipboard.writeText(text);
      console.log("[UIFallback] Successfully copied text to clipboard");
      this.showMessage("Copied to clipboard!");
    } catch (error) {
      console.error("[UIFallback] Failed to copy to clipboard:", error);
      console.error("[UIFallback] Error details:", {
        error,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
      });
      this.showMessage("Failed to copy to clipboard");
    }
  }

  private async handleInsert(
    element: HTMLElement,
    text: string
  ): Promise<void> {
    console.log("[UIFallback] Attempting to insert text", {
      elementType: element.tagName,
      elementId: element.id,
      elementClasses: element.className,
      textLength: text.length,
    });
    try {
      element.focus();
      const focusSuccess = document.activeElement === element;
      console.log("[UIFallback] Focus attempt result:", {
        success: focusSuccess,
        activeElement: document.activeElement?.tagName,
      });

      const execResult = document.execCommand("paste");
      console.log("[UIFallback] Paste command result:", execResult);

      if (!execResult) {
        console.warn(
          "[UIFallback] Paste command returned false, may have failed"
        );
      }

      this.cleanup();
    } catch (error) {
      console.error("[UIFallback] Failed to insert text:", error);
      console.error("[UIFallback] Error details:", {
        error,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
        elementState: {
          isConnected: element.isConnected,
          isContentEditable: element.isContentEditable,
          isInput: element instanceof HTMLInputElement,
          isTextArea: element instanceof HTMLTextAreaElement,
        },
      });
      this.showMessage("Failed to insert text");
    }
  }

  private showMessage(message: string): void {
    console.log("[UIFallback] Attempting to show message:", message);
    try {
      if (!this.container || !document.body.contains(this.container)) {
        console.warn(
          "[UIFallback] Cannot show message - container is invalid",
          {
            containerExists: !!this.container,
            isInDocument: this.container
              ? document.body.contains(this.container)
              : false,
          }
        );
        return;
      }

      const messageElement = document.createElement("div");
      messageElement.style.cssText = `
        position: absolute;
        bottom: -30px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(0, 0, 0, 0.8);
        color: white;
        padding: 4px 8px;
        border-radius: 4px;
        font-size: 12px;
        z-index: 999999;
      `;

      // Set text content safely
      messageElement.textContent = message;

      // Keep track of the message element
      const messageId = `message-${Date.now()}`;
      messageElement.id = messageId;
      console.log("[UIFallback] Created message element:", { messageId });

      // Append message if container is still valid
      if (this.container && document.body.contains(this.container)) {
        this.container.appendChild(messageElement);
        console.log("[UIFallback] Successfully appended message element");

        // Remove message after delay
        setTimeout(() => {
          try {
            const elementToRemove = document.getElementById(messageId);
            if (elementToRemove && elementToRemove.parentNode) {
              elementToRemove.parentNode.removeChild(elementToRemove);
              console.log(
                "[UIFallback] Successfully removed message element:",
                messageId
              );
            } else {
              console.warn(
                "[UIFallback] Message element not found for removal:",
                {
                  messageId,
                  elementExists: !!elementToRemove,
                  hasParent: elementToRemove?.parentNode !== null,
                }
              );
            }
          } catch (error) {
            console.error("[UIFallback] Failed to remove message element:", {
              error,
              messageId,
              errorMessage:
                error instanceof Error ? error.message : String(error),
              errorStack: error instanceof Error ? error.stack : undefined,
            });
          }
        }, 2000);
      } else {
        console.warn(
          "[UIFallback] Container became invalid before appending message"
        );
      }
    } catch (error) {
      console.error("[UIFallback] Failed to show message:", {
        error,
        message,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
        containerState: {
          exists: !!this.container,
          isInDocument: this.container
            ? document.body.contains(this.container)
            : false,
        },
      });
    }
  }

  private waitForUserAction(): Promise<InsertionResult> {
    console.log("[UIFallback] Setting up user action listeners");
    return new Promise((resolve) => {
      const handleSuccess = () => {
        console.log("[UIFallback] User action successful");
        resolve({
          success: true,
          method: "ui-fallback",
        });
      };

      const handleFailure = () => {
        console.warn("[UIFallback] User action failed or cancelled");
        resolve({
          success: false,
          method: "ui-fallback",
          error: new Error("User cancelled or action failed"),
        });
      };

      if (this.container) {
        const copyButton = this.container.querySelector(".ui-fallback-copy");
        const insertButton = this.container.querySelector(
          ".ui-fallback-insert"
        );

        console.log("[UIFallback] Found UI elements:", {
          copyButtonExists: !!copyButton,
          insertButtonExists: !!insertButton,
        });

        copyButton?.addEventListener("click", handleSuccess);
        insertButton?.addEventListener("click", handleSuccess);
      } else {
        console.warn("[UIFallback] Container not found for action listeners");
        handleFailure();
      }
    });
  }

  private timeout(ms: number): Promise<InsertionResult> {
    console.log("[UIFallback] Starting timeout:", ms);
    return new Promise((resolve) => {
      setTimeout(() => {
        console.warn("[UIFallback] Operation timed out after", ms, "ms");
        resolve({
          success: false,
          method: "ui-fallback",
          error: new Error("UI fallback timed out"),
        });
      }, ms);
    });
  }

  cleanup(): void {
    console.log("[UIFallback] Starting cleanup");
    try {
      // Remove any message elements that might still exist
      if (this.container) {
        const messages = this.container.querySelectorAll('[id^="message-"]');
        console.log(
          "[UIFallback] Found message elements to clean up:",
          messages.length
        );

        messages.forEach((message, index) => {
          try {
            message.remove();
            console.log(
              `[UIFallback] Removed message element ${index + 1}/${
                messages.length
              }`
            );
          } catch (error) {
            console.error("[UIFallback] Failed to remove message element:", {
              error,
              messageId: message.id,
              errorMessage:
                error instanceof Error ? error.message : String(error),
              errorStack: error instanceof Error ? error.stack : undefined,
            });
          }
        });
      }

      // Remove the container if it exists and is in the document
      if (this.container && document.body.contains(this.container)) {
        console.log("[UIFallback] Removing main container");
        this.container.remove();
      } else {
        console.log(
          "[UIFallback] Container already removed or not in document"
        );
      }
    } catch (error) {
      console.error("[UIFallback] Failed to cleanup UI fallback:", {
        error,
        errorMessage: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
        containerState: {
          exists: !!this.container,
          isInDocument: this.container
            ? document.body.contains(this.container)
            : false,
        },
      });
    } finally {
      // Always clear the container reference
      this.container = null;
      console.log("[UIFallback] Cleanup complete");
    }
  }
}
