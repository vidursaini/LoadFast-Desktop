import { InsertionResult } from "../../handlers/baseHandler";
import { DirectInsertion } from "./directInsertion";
import { SimulatedTyping } from "./simulatedTyping";
import { ClipboardInsertion } from "./clipboardInsertion";
import { CompositionEvent } from "./compositionEvent";
import { UIFallback } from "./uiFallback";

export interface FallbackStrategy {
  execute(element: HTMLElement, text: string): Promise<InsertionResult>;
  cleanup(): void;
}

export class FallbackChain {
  private strategies: FallbackStrategy[];
  private currentStrategy: FallbackStrategy | null = null;

  constructor() {
    this.strategies = [
      new ClipboardInsertion(),
      new DirectInsertion(),
      new SimulatedTyping(),
      new CompositionEvent(),
      new UIFallback(),
    ];
  }

  async execute(element: HTMLElement, text: string): Promise<InsertionResult> {
    let lastError: Error | undefined;

    for (const strategy of this.strategies) {
      try {
        this.currentStrategy = strategy;
        const result = await strategy.execute(element, text);
        if (result.success) {
          return result;
        }
        lastError = result.error;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error("Unknown error");
        continue;
      }
    }

    return {
      success: false,
      method: "fallback-chain",
      error: lastError || new Error("All fallback strategies failed"),
    };
  }

  cleanup(): void {
    this.currentStrategy?.cleanup();
    this.currentStrategy = null;
  }
}
