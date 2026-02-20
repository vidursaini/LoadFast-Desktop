import { InsertionResult } from "../../handlers/baseHandler";
import { FallbackStrategy } from "./chain";

export class SimulatedTyping implements FallbackStrategy {
  private abortController: AbortController | null = null;

  async execute(element: HTMLElement, text: string): Promise<InsertionResult> {
    try {
      this.abortController = new AbortController();
      const signal = this.abortController.signal;

      // Focus the element
      element.focus();

      // Simulate typing each character
      for (const char of text) {
        if (signal.aborted) {
          throw new Error("Typing simulation aborted");
        }

        await this.simulateCharacter(element, char);
        await new Promise((resolve) => setTimeout(resolve, 10)); // Small delay between characters
      }

      return {
        success: true,
        method: "simulated-typing",
      };
    } catch (error) {
      return {
        success: false,
        method: "simulated-typing",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  private async simulateCharacter(
    element: HTMLElement,
    char: string
  ): Promise<void> {
    const events = [
      new KeyboardEvent("keydown", {
        key: char,
        code: `Key${char.toUpperCase()}`,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
      new KeyboardEvent("keypress", {
        key: char,
        code: `Key${char.toUpperCase()}`,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
      new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        data: char,
        inputType: "insertText",
      }),
      new InputEvent("input", {
        bubbles: true,
        cancelable: false,
        data: char,
        inputType: "insertText",
      }),
      new KeyboardEvent("keyup", {
        key: char,
        code: `Key${char.toUpperCase()}`,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    ];

    for (const event of events) {
      if (this.abortController?.signal.aborted) {
        throw new Error("Typing simulation aborted");
      }

      const cancelled = !element.dispatchEvent(event);
      if (cancelled && event.cancelable) {
        throw new Error("Event was cancelled by the application");
      }

      await new Promise((resolve) => setTimeout(resolve, 5)); // Tiny delay between events
    }
  }

  cleanup(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }
}
