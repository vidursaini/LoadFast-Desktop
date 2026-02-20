import { InsertionResult } from "../../handlers/baseHandler";
import { FallbackStrategy } from "./chain";

export class CompositionEvent implements FallbackStrategy {
  async execute(element: HTMLElement, text: string): Promise<InsertionResult> {
    try {
      // Focus the element
      element.focus();

      // Start composition
      const startEvent = new CompositionEvent("compositionstart", {
        bubbles: true,
        cancelable: true,
        data: "",
      });
      element.dispatchEvent(startEvent);

      // Update composition
      const updateEvent = new CompositionEvent("compositionupdate", {
        bubbles: true,
        cancelable: false,
        data: text,
      });
      element.dispatchEvent(updateEvent);

      // End composition
      const endEvent = new CompositionEvent("compositionend", {
        bubbles: true,
        cancelable: false,
        data: text,
      });
      element.dispatchEvent(endEvent);

      // Dispatch input event
      const inputEvent = new InputEvent("input", {
        bubbles: true,
        cancelable: false,
        data: text,
        inputType: "insertCompositionText",
        isComposing: false,
      });
      element.dispatchEvent(inputEvent);

      // Handle different element types
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        const start = element.selectionStart || 0;
        const end = element.selectionEnd || 0;
        element.setRangeText(text, start, end, "end");
      } else if (element.isContentEditable) {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          const textNode = document.createTextNode(text);
          range.deleteContents();
          range.insertNode(textNode);
          range.setStartAfter(textNode);
          range.setEndAfter(textNode);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }

      return {
        success: true,
        method: "composition",
      };
    } catch (error) {
      return {
        success: false,
        method: "composition",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  cleanup(): void {
    // No cleanup needed for composition events
  }
}
