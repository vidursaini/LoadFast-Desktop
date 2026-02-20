import { InsertionResult } from "../../handlers/baseHandler";
import { FallbackStrategy } from "./chain";

export class ClipboardInsertion implements FallbackStrategy {
  private originalClipboard: string = "";

  async execute(element: HTMLElement, text: string): Promise<InsertionResult> {
    try {
      // Store original clipboard content
      this.originalClipboard = await navigator.clipboard
        .readText()
        .catch(() => "");

      // Set new content to clipboard
      await navigator.clipboard.writeText(text);

      // Focus the element
      element.focus();

      // Try execCommand paste first
      try {
        const execResult = document.execCommand("paste");
        if (execResult) {
          await this.restoreClipboard();
          return {
            success: true,
            method: "clipboard-execcommand",
          };
        }
      } catch (e) {
        console.log("execCommand paste failed, trying alternative method");
      }

      // If execCommand fails, try clipboard event
      const clipboardEvent = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: new DataTransfer(),
      });

      // Add the text to the clipboardData
      clipboardEvent.clipboardData?.setData("text/plain", text);

      const success = element.dispatchEvent(clipboardEvent);
      await this.restoreClipboard();

      if (success) {
        return {
          success: true,
          method: "clipboard-event",
        };
      }

      // If both methods fail, try to write directly to the element
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        const start = element.selectionStart || 0;
        const end = element.selectionEnd || 0;
        element.setRangeText(text, start, end, "end");
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
        return {
          success: true,
          method: "clipboard-direct",
        };
      }

      return {
        success: false,
        method: "clipboard",
        error: new Error("All clipboard insertion methods failed"),
      };
    } catch (error) {
      await this.restoreClipboard();
      return {
        success: false,
        method: "clipboard",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  private async restoreClipboard(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.originalClipboard);
    } catch (error) {
      console.error("Failed to restore clipboard:", error);
    }
  }

  cleanup(): void {
    this.restoreClipboard().catch(console.error);
  }
}
