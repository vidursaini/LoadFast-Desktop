export interface FocusState {
  activeElement: HTMLElement | null;
  previousElement: HTMLElement | null;
  timestamp: number;
  duration: number;
}

export interface FocusHistory {
  elements: HTMLElement[];
  timestamps: number[];
  durations: number[];
}

export class FocusManager {
  private static instance: FocusManager;
  private currentState: FocusState;
  private history: FocusHistory;
  private maxHistoryLength: number;
  private observers: Set<(state: FocusState) => void>;

  private constructor() {
    this.currentState = {
      activeElement: null,
      previousElement: null,
      timestamp: 0,
      duration: 0,
    };
    this.history = {
      elements: [],
      timestamps: [],
      durations: [],
    };
    this.maxHistoryLength = 50;
    this.observers = new Set();

    this.setupListeners();
  }

  static getInstance(): FocusManager {
    if (!FocusManager.instance) {
      FocusManager.instance = new FocusManager();
    }
    return FocusManager.instance;
  }

  private setupListeners(): void {
    document.addEventListener("focusin", this.handleFocusIn.bind(this));
    document.addEventListener("focusout", this.handleFocusOut.bind(this));
    document.addEventListener(
      "visibilitychange",
      this.handleVisibilityChange.bind(this)
    );
  }

  private handleFocusIn(event: FocusEvent): void {
    const now = Date.now();
    const target = event.target as HTMLElement;

    // Update duration for previous element
    if (this.currentState.activeElement) {
      const duration = now - this.currentState.timestamp;
      this.currentState.duration = duration;
      this.updateHistory(this.currentState);
    }

    // Update current state
    this.currentState = {
      activeElement: target,
      previousElement: this.currentState.activeElement,
      timestamp: now,
      duration: 0,
    };

    this.notifyObservers();
  }

  private handleFocusOut(): void {
    const now = Date.now();
    const duration = now - this.currentState.timestamp;

    this.currentState = {
      activeElement: null,
      previousElement: this.currentState.activeElement,
      timestamp: now,
      duration,
    };

    this.notifyObservers();
  }

  private handleVisibilityChange(): void {
    if (document.hidden) {
      this.handleFocusOut();
    } else if (document.activeElement instanceof HTMLElement) {
      this.handleFocusIn(
        new FocusEvent("focusin", { relatedTarget: document.activeElement })
      );
    }
  }

  private updateHistory(state: FocusState): void {
    if (!state.activeElement) return;

    this.history.elements.push(state.activeElement);
    this.history.timestamps.push(state.timestamp);
    this.history.durations.push(state.duration);

    // Maintain history length
    if (this.history.elements.length > this.maxHistoryLength) {
      this.history.elements.shift();
      this.history.timestamps.shift();
      this.history.durations.shift();
    }
  }

  private notifyObservers(): void {
    this.observers.forEach((observer) => {
      try {
        observer(this.currentState);
      } catch (error) {
        console.error("Error in focus observer:", error);
      }
    });
  }

  /**
   * Gets the currently focused element
   */
  getActiveElement(): HTMLElement | null {
    return this.currentState.activeElement;
  }

  /**
   * Gets the previously focused element
   */
  getPreviousElement(): HTMLElement | null {
    return this.currentState.previousElement;
  }

  /**
   * Gets the current focus state
   */
  getCurrentState(): FocusState {
    return { ...this.currentState };
  }

  /**
   * Gets the focus history
   */
  getHistory(): FocusHistory {
    return {
      elements: [...this.history.elements],
      timestamps: [...this.history.timestamps],
      durations: [...this.history.durations],
    };
  }

  /**
   * Adds a focus observer
   */
  addObserver(observer: (state: FocusState) => void): void {
    this.observers.add(observer);
  }

  /**
   * Removes a focus observer
   */
  removeObserver(observer: (state: FocusState) => void): void {
    this.observers.delete(observer);
  }

  /**
   * Sets focus to an element
   */
  setFocus(element: HTMLElement | null): void {
    if (element) {
      element.focus();
    } else if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  /**
   * Restores focus to the previous element
   */
  restorePreviousFocus(): void {
    if (this.currentState.previousElement) {
      this.setFocus(this.currentState.previousElement);
    }
  }

  /**
   * Gets the focus duration for an element
   */
  getFocusDuration(element: HTMLElement): number {
    const index = this.history.elements.lastIndexOf(element);
    return index >= 0 ? this.history.durations[index] : 0;
  }

  /**
   * Checks if an element has been focused recently
   */
  wasRecentlyFocused(element: HTMLElement, timeWindow: number = 5000): boolean {
    const now = Date.now();
    const index = this.history.elements.lastIndexOf(element);
    if (index >= 0) {
      return now - this.history.timestamps[index] <= timeWindow;
    }
    return false;
  }

  /**
   * Clears focus history
   */
  clearHistory(): void {
    this.history.elements = [];
    this.history.timestamps = [];
    this.history.durations = [];
  }

  /**
   * Cleanup method
   */
  cleanup(): void {
    document.removeEventListener("focusin", this.handleFocusIn);
    document.removeEventListener("focusout", this.handleFocusOut);
    document.removeEventListener(
      "visibilitychange",
      this.handleVisibilityChange
    );
    this.observers.clear();
    this.clearHistory();
  }
}

// Export a singleton instance
export const focusManager = FocusManager.getInstance();
