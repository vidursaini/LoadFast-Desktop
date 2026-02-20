import { BaseHandler } from "./baseHandler";
import { EditorState, EditorMetrics } from "../detection/capabilities";
import { InsertionResult } from "../formatting/types/FormattingTypes";

export class MonitoringHandler extends BaseHandler {
  private state: EditorState = {
    focused: false,
    enabled: true,
    readOnly: false,
    empty: true,
    length: 0,
    selection: {
      start: 0,
      end: 0,
      direction: "none",
    },
    cursor: {
      line: 0,
      column: 0,
    },
  };

  private metrics: EditorMetrics = {
    performance: {
      insertionTime: 0,
      eventDispatchTime: 0,
      renderTime: 0,
    },
    reliability: {
      successRate: 1,
      errorRate: 0,
      retryCount: 0,
    },
    compatibility: {
      browserScore: 1,
      platformScore: 1,
      featureScore: 1,
    },
  };

  private totalAttempts: number = 0;
  private successfulAttempts: number = 0;
  private observer: MutationObserver | null = null;

  constructor() {
    super({
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: false,
      requiresFocus: true,
      requiresDelay: false,
      customEvents: ["input", "change", "monitoring-update"],
    });
  }

  public initialize(): boolean {
    try {
      // Basic initialization check
      if (!this.config || !this.selectors) {
        return false;
      }
      return true;
    } catch (error) {
      console.error(
        "[LoadFast] Failed to initialize ProseMirrorHandler:",
        error
      );
      return false;
    }
  }

  async insertText(
    element: HTMLElement,
    text: string
  ): Promise<InsertionResult> {
    this.totalAttempts++;
    const startTime = performance.now();

    try {
      // Start monitoring the element
      this.startMonitoring(element);

      // Try clipboard strategy first
      const clipboardResult = await this.useClipboardStrategy(element, text);
      if (clipboardResult.success) {
        this.successfulAttempts++;
        this.updateMetrics(startTime);
        return clipboardResult;
      }

      // Try direct insertion
      const directResult = await this.useDirectInsertion(element, text);
      if (directResult.success) {
        this.successfulAttempts++;
        this.updateMetrics(startTime);
        return directResult;
      }

      // Try keyboard simulation
      const keyboardResult = await this.simulateKeyboardEvents(element, text);
      if (keyboardResult.success) {
        this.successfulAttempts++;
        this.updateMetrics(startTime);
        return keyboardResult;
      }

      this.updateMetrics(startTime, false);
      return {
        success: false,
        method: "monitoring",
        error: new Error("All insertion methods failed"),
      };
    } catch (error) {
      this.updateMetrics(startTime, false);
      return {
        success: false,
        method: "monitoring",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  private startMonitoring(element: HTMLElement): void {
    // Update initial state
    this.updateState(element);

    // Setup mutation observer
    this.observer = new MutationObserver(() => {
      this.updateState(element);
    });

    this.observer.observe(element, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
    });

    // Setup event listeners
    element.addEventListener("focus", () => this.updateState(element));
    element.addEventListener("blur", () => this.updateState(element));
    element.addEventListener("input", () => this.updateState(element));
    element.addEventListener("change", () => this.updateState(element));
    element.addEventListener("selectionchange", () =>
      this.updateState(element)
    );
  }

  private updateState(element: HTMLElement): void {
    const newState: EditorState = {
      focused: document.activeElement === element,
      enabled: !element.hasAttribute("disabled"),
      readOnly:
        element.hasAttribute("readonly") || element.contentEditable === "false",
      empty: this.isElementEmpty(element),
      length: this.getElementLength(element),
      selection: this.getSelection(element),
      cursor: this.getCursorPosition(element),
    };

    this.state = newState;

    // Dispatch monitoring update event
    element.dispatchEvent(
      new CustomEvent("monitoring-update", {
        bubbles: true,
        detail: {
          state: this.state,
          metrics: this.metrics,
        },
      })
    );
  }

  private updateMetrics(startTime: number, success: boolean = true): void {
    const endTime = performance.now();
    const duration = endTime - startTime;

    this.metrics = {
      performance: {
        insertionTime: duration,
        eventDispatchTime: duration * 0.2, // Estimated
        renderTime: duration * 0.3, // Estimated
      },
      reliability: {
        successRate: this.successfulAttempts / this.totalAttempts,
        errorRate: 1 - this.successfulAttempts / this.totalAttempts,
        retryCount: this.totalAttempts - this.successfulAttempts,
      },
      compatibility: {
        browserScore: this.calculateBrowserScore(),
        platformScore: this.calculatePlatformScore(),
        featureScore: this.calculateFeatureScore(),
      },
    };
  }

  private isElementEmpty(element: HTMLElement): boolean {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      return element.value.length === 0;
    }
    return element.textContent?.trim().length === 0;
  }

  private getElementLength(element: HTMLElement): number {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      return element.value.length;
    }
    return element.textContent?.length || 0;
  }

  private getSelection(element: HTMLElement): EditorState["selection"] {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      return {
        start: element.selectionStart || 0,
        end: element.selectionEnd || 0,
        direction: element.selectionDirection || "none",
      };
    }

    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      return {
        start: range.startOffset,
        end: range.endOffset,
        direction: selection.isCollapsed ? "none" : "forward",
      };
    }

    return {
      start: 0,
      end: 0,
      direction: "none",
    };
  }

  private getCursorPosition(element: HTMLElement): EditorState["cursor"] {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      const lines = element.value
        .slice(0, element.selectionStart || 0)
        .split("\n");
      return {
        line: lines.length - 1,
        column: lines[lines.length - 1].length,
      };
    }

    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      const preCaretRange = range.cloneRange();
      preCaretRange.selectNodeContents(element);
      preCaretRange.setEnd(range.endContainer, range.endOffset);
      const text = preCaretRange.toString();
      const lines = text.split("\n");
      return {
        line: lines.length - 1,
        column: lines[lines.length - 1].length,
      };
    }

    return {
      line: 0,
      column: 0,
    };
  }

  private calculateBrowserScore(): number {
    // Simple browser compatibility score based on available features
    let score = 1;
    if (!this.capabilities.supportsClipboard) score -= 0.2;
    if (!this.capabilities.supportsDirectInsertion) score -= 0.2;
    if (!this.capabilities.supportsKeyboardEvents) score -= 0.2;
    if (!this.capabilities.supportsComposition) score -= 0.1;
    return Math.max(0, score);
  }

  private calculatePlatformScore(): number {
    // Platform score based on success rate and performance
    return Math.min(
      1,
      this.metrics.reliability.successRate * 0.7 +
        (1000 / (this.metrics.performance.insertionTime + 1)) * 0.3
    );
  }

  private calculateFeatureScore(): number {
    // Feature support score
    return this.capabilities.customEvents.length > 0 ? 1 : 0.8;
  }

  getState(): EditorState {
    return { ...this.state };
  }

  getMetrics(): EditorMetrics {
    return { ...this.metrics };
  }

  cleanup(): void {
    super.cleanup();
    this.observer?.disconnect();
    this.observer = null;
  }
}
