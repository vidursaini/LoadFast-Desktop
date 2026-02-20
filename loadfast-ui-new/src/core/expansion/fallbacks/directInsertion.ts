import { InsertionResult } from "../../handlers/baseHandler";
import { FallbackStrategy } from "./chain";

export class DirectInsertion implements FallbackStrategy {
  async execute(element: HTMLElement, text: string): Promise<InsertionResult> {
    try {
      const selection = window.getSelection();
      if (!selection) {
        return {
          success: false,
          method: "direct-fallback",
          error: new Error("No selection available"),
        };
      }

      // Handle different types of editable elements
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        return this.handleInputElement(element, text);
      } else if (element.isContentEditable) {
        return this.handleContentEditable(element, text, selection);
      }

      return {
        success: false,
        method: "direct-fallback",
        error: new Error("Unsupported element type"),
      };
    } catch (error) {
      return {
        success: false,
        method: "direct-fallback",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  private async handleInputElement(
    element: HTMLInputElement | HTMLTextAreaElement,
    text: string
  ): Promise<InsertionResult> {
    try {
      const start = element.selectionStart || 0;
      const end = element.selectionEnd || 0;
      const value = element.value;

      element.value = value.substring(0, start) + text + value.substring(end);
      element.selectionStart = element.selectionEnd = start + text.length;

      // Dispatch input event
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));

      return {
        success: true,
        method: "direct-fallback-input",
      };
    } catch (error) {
      return {
        success: false,
        method: "direct-fallback-input",
        error:
          error instanceof Error
            ? error
            : new Error("Failed to insert into input element"),
      };
    }
  }

  private async handleContentEditable(
    element: HTMLElement,
    text: string,
    selection: Selection
  ): Promise<InsertionResult> {
    try {
      const range = selection.getRangeAt(0);
      const textNode = document.createTextNode(text);

      range.deleteContents();
      range.insertNode(textNode);

      // Update selection
      range.setStartAfter(textNode);
      range.setEndAfter(textNode);
      selection.removeAllRanges();
      selection.addRange(range);

      // Dispatch events
      element.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          data: text,
          inputType: "insertText",
        })
      );
      element.dispatchEvent(new Event("change", { bubbles: true }));

      return {
        success: true,
        method: "direct-fallback-contenteditable",
      };
    } catch (error) {
      return {
        success: false,
        method: "direct-fallback-contenteditable",
        error:
          error instanceof Error
            ? error
            : new Error("Failed to insert into contenteditable"),
      };
    }
  }

  cleanup(): void {
    // No cleanup needed for direct insertion
  }
}
