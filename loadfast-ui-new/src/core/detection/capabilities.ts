export interface EditorCapabilities {
  supportsClipboard: boolean;
  supportsDirectInsertion: boolean;
  supportsKeyboardEvents: boolean;
  supportsComposition: boolean;
  requiresFocus: boolean;
  requiresDelay: boolean;
  customEvents: string[];
  preventDefaultEvents?: string[];
  hasCustomPaste?: boolean;
  supportsHTML?: boolean;
  nativeFormat?: "html" | "plaintext" | "markdown" | "richtext";
}

export interface EditorFeatures {
  name: string;
  framework?: string;
  rootSelector: string;
  editorSelector: string;
  supportsRichText?: boolean;
  supportsTables?: boolean;
  supportsLists?: boolean;
  supportsImages?: boolean;
  supportsLinks?: boolean;
  maxLength?: number;
  customFeatures?: Record<string, any>;
}

export const DEFAULT_CAPABILITIES: EditorCapabilities = {
  supportsClipboard: true,
  supportsDirectInsertion: true,
  supportsKeyboardEvents: true,
  supportsComposition: false,
  requiresFocus: true,
  requiresDelay: false,
  customEvents: ["input", "change"],
  preventDefaultEvents: [],
  hasCustomPaste: false,
  supportsHTML: false,
  nativeFormat: "plaintext",
};

export const DEFAULT_FEATURES: EditorFeatures = {
  name: "Generic Editor",
  rootSelector: "*",
  editorSelector: "*",
  supportsRichText: false,
  supportsTables: false,
  supportsLists: false,
  supportsImages: false,
  supportsLinks: false,
};

export interface EditorState {
  focused: boolean;
  enabled: boolean;
  readOnly: boolean;
  empty: boolean;
  length: number;
  selection: {
    start: number;
    end: number;
    direction: "forward" | "backward" | "none";
  };
  cursor: {
    line: number;
    column: number;
  };
}

export interface EditorMetrics {
  performance: {
    insertionTime: number;
    eventDispatchTime: number;
    renderTime: number;
  };
  reliability: {
    successRate: number;
    errorRate: number;
    retryCount: number;
  };
  compatibility: {
    browserScore: number;
    platformScore: number;
    featureScore: number;
  };
}

export class CapabilityDetector {
  static detectCapabilities(element: HTMLElement): Partial<EditorCapabilities> {
    return {
      supportsClipboard: this.detectClipboardSupport(element),
      supportsDirectInsertion: this.detectDirectInsertionSupport(element),
      supportsKeyboardEvents: this.detectKeyboardSupport(element),
      supportsComposition: this.detectCompositionSupport(element),
      requiresFocus: this.detectFocusRequirement(element),
      requiresDelay: this.detectDelayRequirement(element),
      customEvents: this.detectCustomEvents(element),
      preventDefaultEvents: this.detectPreventDefaultEvents(element),
      hasCustomPaste: this.detectCustomPaste(element),
    };
  }

  static detectFeatures(element: HTMLElement): Partial<EditorFeatures> {
    return {
      supportsRichText: this.detectRichTextSupport(element),
      supportsTables: this.detectTableSupport(element),
      supportsLists: this.detectListSupport(element),
      supportsImages: this.detectImageSupport(element),
      supportsLinks: this.detectLinkSupport(element),
      maxLength: this.detectMaxLength(element),
    };
  }

  private static detectClipboardSupport(element: HTMLElement): boolean {
    return (
      !!navigator.clipboard ||
      (document.queryCommandSupported && document.queryCommandSupported("copy"))
    );
  }

  private static detectDirectInsertionSupport(element: HTMLElement): boolean {
    return (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element.isContentEditable
    );
  }

  private static detectKeyboardSupport(element: HTMLElement): boolean {
    return "KeyboardEvent" in window;
  }

  private static detectCompositionSupport(element: HTMLElement): boolean {
    return "CompositionEvent" in window;
  }

  private static detectFocusRequirement(element: HTMLElement): boolean {
    return true; // Most editors require focus
  }

  private static detectDelayRequirement(element: HTMLElement): boolean {
    // Check for known editors that require delay
    return (
      element.classList.contains("public-DraftEditor-content") ||
      element.closest(".DraftEditor-root") !== null
    );
  }

  private static detectCustomEvents(element: HTMLElement): string[] {
    const events = ["input", "change"];

    // Add framework-specific events
    if (element.classList.contains("ProseMirror")) {
      events.push("prosemirror-update");
    }
    if (element.getAttribute("data-lexical-editor") === "true") {
      events.push("lexical-update");
    }
    if (element.classList.contains("slate-editor")) {
      events.push("slate-change");
    }
    if (element.classList.contains("ql-editor")) {
      events.push("text-change");
    }

    return events;
  }

  private static detectPreventDefaultEvents(element: HTMLElement): string[] {
    const events: string[] = [];

    // Add events that should be prevented based on editor type
    if (
      element.classList.contains("public-DraftEditor-content") ||
      element.closest(".DraftEditor-root")
    ) {
      events.push("paste", "keydown");
    }

    return events;
  }

  private static detectCustomPaste(element: HTMLElement): boolean {
    return (
      element.classList.contains("public-DraftEditor-content") ||
      element.closest(".DraftEditor-root") !== null ||
      element.getAttribute("data-custom-paste") === "true"
    );
  }

  private static detectRichTextSupport(element: HTMLElement): boolean {
    return (
      element.isContentEditable ||
      element.querySelector('[style*="font-weight"]') !== null ||
      element.classList.contains("ql-editor") ||
      element.classList.contains("ProseMirror") ||
      element.getAttribute("data-lexical-editor") === "true" ||
      element.classList.contains("slate-editor")
    );
  }

  private static detectTableSupport(element: HTMLElement): boolean {
    return (
      element.querySelector("table") !== null ||
      element.classList.contains("ProseMirror") ||
      element.classList.contains("ql-editor")
    );
  }

  private static detectListSupport(element: HTMLElement): boolean {
    return (
      element.querySelector("ul, ol") !== null ||
      element.isContentEditable ||
      element.classList.contains("ql-editor") ||
      element.classList.contains("ProseMirror")
    );
  }

  private static detectImageSupport(element: HTMLElement): boolean {
    return (
      element.querySelector("img") !== null ||
      element.isContentEditable ||
      element.classList.contains("ql-editor") ||
      element.classList.contains("ProseMirror")
    );
  }

  private static detectLinkSupport(element: HTMLElement): boolean {
    return (
      element.querySelector("a") !== null ||
      element.isContentEditable ||
      element.classList.contains("ql-editor") ||
      element.classList.contains("ProseMirror")
    );
  }

  private static detectMaxLength(element: HTMLElement): number | undefined {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      return element.maxLength > 0 ? element.maxLength : undefined;
    }

    const maxLength = element.getAttribute("maxlength");
    return maxLength ? parseInt(maxLength, 10) : undefined;
  }
}
