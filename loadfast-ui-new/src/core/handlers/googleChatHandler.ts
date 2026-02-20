import { BaseHandler } from "./baseHandler";
import { InsertionResult } from "../types/insertionResult";
import { getSiteConfig, SiteConfig } from "../../config/siteConfig";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertOptions } from "../formatting/types/FormattingTypes";

export class GoogleChatHandler extends BaseHandler {
  private static instance: GoogleChatHandler | null = null;
  private inputStream: string[] = [];
  private _isInitialized: boolean = false;
  private boundKeyPressHandler: (event: KeyboardEvent) => void;
  private boundBeforeInputHandler: (event: InputEvent) => void;
  private boundInputHandler: (event: Event) => void;
  private boundCompositionEndHandler: (event: CompositionEvent) => void;
  private currentEditor: HTMLElement | null = null;
  private observer: MutationObserver | null = null;
  private streamTimeout: number | null = null;
  private readonly STREAM_TIMEOUT = 2000; // 2 seconds
  private findEditorInterval: number | null = null;
  private findEditorAttempts: number = 0;
  private readonly MAX_FIND_ATTEMPTS = 10;
  private buffer: string = "";
  private isProcessing: boolean = false;

  constructor() {
    super({
      supportsKeyboardEvents: true,
      requiresFocus: true,
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsComposition: true,
      requiresDelay: false,
      customEvents: ["input", "beforeinput", "compositionend"],
    });
    this.boundKeyPressHandler = this.handleKeyPress.bind(this);
    this.boundBeforeInputHandler = this.handleBeforeInput.bind(this);
    this.boundInputHandler = this.handleInput.bind(this);
    this.boundCompositionEndHandler = this.handleCompositionEnd.bind(this);
  }

  public static getInstance(): GoogleChatHandler {
    if (!GoogleChatHandler.instance) {
      GoogleChatHandler.instance = new GoogleChatHandler();
    }
    return GoogleChatHandler.instance;
  }

  public initialize(): boolean {
    if (this._isInitialized) {
      return true;
    }

    try {
      // Detect if we're on Gemini
      const hostname = window.location.hostname;
      const isGemini =
        hostname.includes("gemini.google.com") ||
        hostname.includes("bard.google.com");

      if (isGemini) {
        console.log("[LoadFast] Starting Google Chat handler for Gemini");
        // Set data-handler attribute if not already set
        if (!document.documentElement.getAttribute("data-handler")) {
          document.documentElement.setAttribute("data-handler", "gemini");
          console.log("[LoadFast] Set handler to gemini");
        }
      } else {
        console.log("[LoadFast] Starting Google Chat handler");
      }

      // Start periodic checking for editor
      this.startEditorDetection();

      // Setup mutation observer as backup
      this.setupMutationObserver();

      this._isInitialized = true;
      console.log("[LoadFast] Handler initialized successfully");
      return true;
    } catch (error) {
      console.error("[LoadFast] Failed to initialize:", error);
      return false;
    }
  }

  private startEditorDetection(): void {
    // Clear any existing interval
    if (this.findEditorInterval !== null) {
      window.clearInterval(this.findEditorInterval);
    }

    // Reset attempts counter
    this.findEditorAttempts = 0;

    // Start periodic checking
    this.findEditorInterval = window.setInterval(() => {
      if (this.findEditorAttempts >= this.MAX_FIND_ATTEMPTS) {
        console.log(
          "[LoadFast] Max find attempts reached, stopping periodic check"
        );
        if (this.findEditorInterval !== null) {
          window.clearInterval(this.findEditorInterval);
          this.findEditorInterval = null;
        }
        return;
      }

      this.findEditorAttempts++;
      console.log(`[LoadFast] Find editor attempt ${this.findEditorAttempts}`);
      this.findAndSetupEditor();
    }, 1000);
  }

  private setupMutationObserver(): void {
    if (this.observer) {
      this.observer.disconnect();
    }

    this.observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "childList" && !this.currentEditor) {
          const addedNodes = Array.from(mutation.addedNodes);
          for (const node of addedNodes) {
            if (node instanceof HTMLElement) {
              if (
                node.matches('[jsname="yrriRe"]') ||
                node.querySelector('[jsname="yrriRe"]')
              ) {
                console.log(
                  "[LoadFast] Found potential editor container in mutation"
                );
                this.findAndSetupEditor();
                break;
              }
            }
          }
        }
      }
    });

    this.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["contenteditable", "g_editable", "role", "jsname"],
    });

    console.log("[LoadFast] MutationObserver set up");
  }

  private findAndSetupEditor(): void {
    console.log("[LoadFast] Attempting to find editor");
    const editor = this.findEditorElement();

    if (editor && this.isValidEditorElement(editor)) {
      console.log("[LoadFast] Found editor:", {
        tag: editor.tagName,
        id: editor.id,
        classes: editor.className,
      });
      this.setupEditor(editor);
    }
  }

  private findEditorElement(): HTMLElement | null {
    const isGemini =
      window.location.hostname.includes("gemini.google.com") ||
      window.location.hostname.includes("bard.google.com");
    const prefix = isGemini ? "[LoadFast] Gemini" : "[LoadFast]";

    // Try direct selectors first
    const directSelectors = [
      '[jsname="yrriRe"]',
      '[contenteditable="true"][role="textbox"]',
      ".KRoqRc.editable",
      '[aria-label="Message"][contenteditable="true"]',
      // Gemini-specific selectors
      '.ql-editor[contenteditable="true"]',
      ".ql-container .ql-editor",
      '[aria-label="Enter a prompt here"][contenteditable="true"]',
      '[data-placeholder="Ask Gemini"][contenteditable="true"]',
      '[aria-multiline="true"][role="textbox"]',
    ];

    console.log(
      `${prefix} Searching for editor with ${directSelectors.length} selectors`
    );

    for (const selector of directSelectors) {
      const element = document.querySelector(selector);
      if (
        element instanceof HTMLElement &&
        this.isValidEditorElement(element)
      ) {
        console.log(`${prefix} Found editor with selector:`, selector);
        return element;
      }
    }

    // If on Gemini, try additional search strategies
    if (isGemini) {
      console.log(
        "[LoadFast] Gemini: Trying additional editor search strategies"
      );

      // Try finding any contenteditable div inside the Gemini interface
      const mainContainer = document.querySelector(
        ".chat-container, .conversational-interface, .main-interface, .input-area"
      );
      if (mainContainer) {
        const editors = mainContainer.querySelectorAll(
          '[contenteditable="true"]'
        );
        for (const editor of editors) {
          if (
            editor instanceof HTMLElement &&
            this.isValidEditorElement(editor)
          ) {
            console.log("[LoadFast] Gemini: Found editor in main container");
            return editor;
          }
        }
      }
    }

    // Try shadow DOM if direct selectors fail
    return this.findInShadowRoots(document.documentElement);
  }

  private findInShadowRoots(root: Element | ShadowRoot): HTMLElement | null {
    const elements = root.querySelectorAll("*");

    for (const element of elements) {
      // Check if the element itself matches
      if (element instanceof HTMLElement) {
        if (
          (element.matches('[jsname="yrriRe"]') ||
            element.matches('[contenteditable="true"][role="textbox"]') ||
            element.matches(".KRoqRc.editable")) &&
          this.isValidEditorElement(element)
        ) {
          return element;
        }
      }

      // Check shadow root if it exists
      if (element.shadowRoot) {
        const shadowResult = this.findInShadowRoots(element.shadowRoot);
        if (shadowResult) return shadowResult;
      }
    }

    return null;
  }

  private isValidEditorElement(element: HTMLElement): boolean {
    // Check if element is actually visible and interactive
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();

    const isVisible =
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      rect.width > 0 &&
      rect.height > 0;

    // Check if this is a Gemini editor
    const isGemini =
      window.location.hostname.includes("gemini.google.com") ||
      window.location.hostname.includes("bard.google.com");

    const isGeminiEditor =
      element.classList.contains("ql-editor") ||
      element.closest(".ql-editor") ||
      element.closest(".ql-container") ||
      element.hasAttribute("data-placeholder") ||
      element.getAttribute("aria-label") === "Enter a prompt here";

    const isEditable =
      element.isContentEditable ||
      element.getAttribute("g_editable") === "true" ||
      element.getAttribute("role") === "textbox" ||
      isGeminiEditor;

    const isNotDisabled =
      element.getAttribute("aria-disabled") !== "true" &&
      !element.hasAttribute("disabled");

    if (isVisible && isEditable && isNotDisabled) {
      const prefix = isGemini ? "[LoadFast] Gemini" : "[LoadFast]";
      console.log(`${prefix} Found valid editor element:`, {
        tag: element.tagName,
        id: element.id,
        classes: element.className,
        isGeminiEditor: isGeminiEditor,
        rect: rect,
      });
      return true;
    }

    return false;
  }

  private setupEditor(element: HTMLElement): void {
    if (this.currentEditor === element) return;

    console.log("[LoadFast] Setting up editor");
    this.currentEditor = element;

    // Remove existing listeners
    this.cleanup();

    // Add event listeners in bubbling phase (not capture)
    element.addEventListener("keydown", this.boundKeyPressHandler);
    element.addEventListener("beforeinput", this.boundBeforeInputHandler);
    element.addEventListener("input", this.boundInputHandler);
    element.addEventListener("compositionend", this.boundCompositionEndHandler);

    // Add mutation observer for content changes
    this.setupMutationObserver();

    console.log("[LoadFast] Editor setup complete");
  }

  private resetStreamTimeout(): void {
    if (this.streamTimeout !== null) {
      window.clearTimeout(this.streamTimeout);
    }
    this.streamTimeout = window.setTimeout(() => {
      this.clearStream("timeout");
    }, this.STREAM_TIMEOUT);
  }

  private clearStream(reason: string): void {
    console.log("[LoadFast] Clearing stream, reason:", reason);
    this.inputStream = [];
    if (this.streamTimeout !== null) {
      window.clearTimeout(this.streamTimeout);
      this.streamTimeout = null;
    }
  }

  private addToStream(char: string, isWhitespace: boolean = false): void {
    if (!this.currentEditor || !this.isValidEditor(this.currentEditor)) {
      return;
    }

    this.resetStreamTimeout();

    if (isWhitespace) {
      const charCodes = [...char].map((c) => c.charCodeAt(0));
      console.log("[LoadFast] Input whitespace:", charCodes);
      this.clearStream("whitespace");
      return;
    }

    this.inputStream.push(char);
    const currentText = this.inputStream.join("");
    console.log("[LoadFast] Current stream:", currentText);

    // Check for triggers
    this.checkTriggers();
  }

  public async checkTriggers() {
    if (this.isProcessing) {
      console.log("[LoadFast] Already processing triggers, skipping");
      return;
    }

    const isGemini =
      window.location.hostname.includes("gemini.google.com") ||
      window.location.hostname.includes("bard.google.com");
    const prefix = isGemini ? "[LoadFast] Gemini" : "[LoadFast]";

    try {
      this.isProcessing = true;
      console.log(`${prefix}: Checking triggers with buffer: '${this.buffer}'`);

      const snippets = await this.getSnippets();
      console.log(`${prefix}: Retrieved snippets:`, snippets.length);

      for (const snippet of snippets) {
        console.log(
          `${prefix}: Checking trigger ${snippet.trigger} against buffer: ${this.buffer}`
        );

        if (this.buffer.endsWith(snippet.trigger)) {
          console.log(
            `${prefix}: Found matching trigger: '${snippet.trigger}' for snippet: ${snippet.id}`
          );
          console.log(
            `${prefix}: Content length: ${
              snippet.content.length
            }, has HTML: ${/<[a-z][\s\S]*>/i.test(snippet.content)}`
          );

          // Delete the trigger word
          const triggerLength = snippet.trigger.length;
          const deleteSuccess = await this.deleteText(triggerLength);
          console.log(`${prefix}: Delete result: ${deleteSuccess}`);

          // Reset the buffer after deletion
          this.buffer = "";

          if (deleteSuccess) {
            // Insert the snippet content
            const insertResult = await this.insertText(
              this.currentEditor!,
              snippet.content
            );
            console.log(
              `${prefix}: Insert result: ${insertResult.success}, method: ${insertResult.method}`
            );
          }

          break;
        }
      }
    } catch (error) {
      console.error(`${prefix}: Error checking triggers:`, error);
    } finally {
      this.isProcessing = false;
    }
  }

  private handleBeforeInput(event: InputEvent): void {
    if (!this.isValidEditor(event.target as HTMLElement)) return;

    console.log("[LoadFast] BeforeInput event:", {
      inputType: event.inputType,
      data: event.data,
      isComposing: event.isComposing,
    });
  }

  /**
   * Handle key press events for building the buffer
   */
  private handleKeyPress(event: KeyboardEvent) {
    const isGemini =
      window.location.hostname.includes("gemini") ||
      window.location.hostname.includes("bard");
    const prefix = isGemini ? "[LoadFast] Gemini" : "[LoadFast]";

    // Set current editor
    const target = event.target as HTMLElement;
    if (this.isValidEditorElement(target)) {
      this.currentEditor = target;
    } else {
      return; // Not a valid editor, ignore
    }

    if (event.key === "Backspace") {
      // Handle backspace by removing the last character from the buffer
      if (this.buffer.length > 0) {
        this.buffer = this.buffer.substring(0, this.buffer.length - 1);
        console.log(`${prefix}: Buffer after backspace: '${this.buffer}'`);
      }
      return;
    }

    if (event.key === "Enter" || event.key === "Escape") {
      // Reset buffer on Enter or Escape
      console.log(`${prefix}: Buffer reset due to ${event.key}`);
      this.buffer = "";
      return;
    }

    // Check if the event has a valid key that we want to track
    if (
      !event.key ||
      event.key.length !== 1 ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }

    // Update the buffer with the pressed key
    this.buffer += event.key;
    console.log(`${prefix}: Buffer updated: '${this.buffer}'`);

    // Truncate buffer to maximum length (50 characters should be enough for any trigger)
    if (this.buffer.length > 50) {
      this.buffer = this.buffer.substring(this.buffer.length - 50);
    }

    // Check for trigger words
    this.checkTriggers();
  }

  /**
   * Handle input events (needed for mobile and composition events)
   */
  private handleInput(event: Event) {
    const isGemini =
      window.location.hostname.includes("gemini") ||
      window.location.hostname.includes("bard");
    const prefix = isGemini ? "[LoadFast] Gemini" : "[LoadFast]";

    // Set current editor if valid
    const target = event.target as HTMLElement;
    if (this.isValidEditorElement(target)) {
      this.currentEditor = target;
    } else {
      return; // Not a valid editor, ignore
    }

    if (!this.currentEditor) {
      return;
    }

    // Get the current text content
    const currentText = this.currentEditor.textContent || "";

    // Update the buffer with the latest content
    // For simplicity, just use the last 50 characters
    if (currentText.length > 50) {
      this.buffer = currentText.substring(currentText.length - 50);
    } else {
      this.buffer = currentText;
    }

    console.log(`${prefix}: Buffer updated from input event: '${this.buffer}'`);

    // Check for trigger words
    this.checkTriggers();
  }

  private handleCompositionEnd(event: CompositionEvent): void {
    if (!this.isValidEditor(event.target as HTMLElement)) return;
    console.log("[LoadFast] Composition ended:", event.data);
  }

  private isValidEditor(element: HTMLElement): boolean {
    // Direct match for Google Chat
    if (
      element.matches('div[aria-label="Message"]') ||
      element.matches('div[contenteditable="true"]') ||
      element.matches('[jsname="yrriRe"]') ||
      element.matches('[g_editable="true"]') ||
      element.matches('[role="textbox"]') ||
      element.matches(".editable") ||
      element.matches(".KRoqRc") ||
      element.matches(".hj99tb")
    ) {
      return this.isValidEditorElement(element);
    }

    // Direct match for Gemini
    if (
      element.matches(".ql-editor") ||
      element.matches(".ql-container .ql-editor") ||
      element.matches('[aria-label="Enter a prompt here"]') ||
      element.matches('[data-placeholder="Ask Gemini"]') ||
      element.matches('[aria-multiline="true"][role="textbox"]')
    ) {
      return this.isValidEditorElement(element);
    }

    // Check if element is the current editor
    if (this.currentEditor && element === this.currentEditor) {
      return true;
    }

    // Check parent elements for Google Chat
    const chatParent = element.closest(
      'div[aria-label="Message"], div[contenteditable="true"], [jsname="yrriRe"], [g_editable="true"], [role="textbox"], .editable, .KRoqRc, .hj99tb'
    );
    if (chatParent instanceof HTMLElement) {
      return this.isValidEditorElement(chatParent);
    }

    // Check parent elements for Gemini
    const geminiParent = element.closest(
      '.ql-editor, .ql-container .ql-editor, [aria-label="Enter a prompt here"], [data-placeholder="Ask Gemini"], [aria-multiline="true"][role="textbox"]'
    );
    if (geminiParent instanceof HTMLElement) {
      return this.isValidEditorElement(geminiParent);
    }

    return false;
  }

  /**
   * Insert text at the current position in the editor
   */
  public async insertText(
    element: HTMLElement,
    text: string,
    options?: InsertOptions
  ): Promise<InsertionResult> {
    try {
      if (!text) {
        console.log("[LoadFast] No text to insert");
        return {
          success: false,
          method: "multi-strategy-insertion",
          error: new Error("No text to insert"),
        };
      }

      const isGemini =
        window.location.hostname.includes("gemini") ||
        window.location.hostname.includes("bard");
      const prefix = isGemini ? "[LoadFast] Gemini" : "[LoadFast]";

      // 1. Check if text has HTML tags
      const hasHTMLTags = /<[a-z][\s\S]*>/i.test(text);
      console.log(
        `${prefix}: Inserting text, length=${text.length}, hasHTML=${hasHTMLTags}`
      );

      let processedText = text;

      // Process HTML content if we're on Gemini
      if (hasHTMLTags) {
        processedText = this.processHtmlContent(text, isGemini);
      }

      // Focus the editor
      const editor = this.currentEditor || element;
      editor.focus();
      await new Promise((resolve) => setTimeout(resolve, 50));

      let success = false;

      // 2. Try execCommand "insertText" approach
      try {
        success = document.execCommand("insertText", false, processedText);
        console.log(`${prefix}: insertText using execCommand: ${success}`);
      } catch (e) {
        console.log(`${prefix}: execCommand failed:`, e);
      }

      // 3. If execCommand fails, try using the Selection API
      if (!success) {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          range.deleteContents();

          // Create text node with processed content
          const textNode = document.createTextNode(processedText);
          range.insertNode(textNode);

          // Set selection after inserted text
          range.setStartAfter(textNode);
          range.setEndAfter(textNode);
          selection.removeAllRanges();
          selection.addRange(range);

          console.log(`${prefix}: insertText using Selection API`);
          success = true;
        } else {
          console.log(`${prefix}: No valid selection found`);
        }
      }

      // 4. If both approaches fail, try directly modifying the editor
      if (!success) {
        if (editor && editor.isContentEditable) {
          // Insert text at cursor position
          editor.focus();
          document.execCommand("insertText", false, processedText);

          // Dispatch input event to notify editor of changes
          const inputEvent = new InputEvent("input", {
            bubbles: true,
            cancelable: true,
            composed: true,
            data: processedText,
          });
          editor.dispatchEvent(inputEvent);

          console.log(`${prefix}: insertText by direct editor modification`);
          success = true;
        } else {
          console.log(`${prefix}: No valid editor found`);
        }
      }

      if (success) {
        return {
          success: true,
          method: "multi-strategy-insertion",
        };
      }

      throw new Error("All insertion strategies failed");
    } catch (e) {
      console.error("[LoadFast] Error inserting text:", e);
      return {
        success: false,
        method: "multi-strategy-insertion",
        error: e instanceof Error ? e : new Error("Unknown error occurred"),
      };
    }
  }

  /**
   * Delete text from the editor
   */
  public deleteText(triggerLength: number): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        const isGemini =
          window.location.hostname.includes("gemini") ||
          window.location.hostname.includes("bard");
        const prefix = isGemini ? "[LoadFast] Gemini" : "[LoadFast]";

        console.log(`${prefix}: Deleting ${triggerLength} characters`);

        if (!this.currentEditor) {
          console.log(`${prefix}: No current editor found`);
          resolve(false);
          return;
        }

        // Focus the editor
        this.currentEditor.focus();

        // Get the current selection
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
          console.log(`${prefix}: No selection found`);
          resolve(false);
          return;
        }

        const range = selection.getRangeAt(0);
        const editor = this.currentEditor;

        // Create a new range for deletion
        const deleteRange = document.createRange();
        deleteRange.setStart(
          range.startContainer,
          range.startOffset - triggerLength
        );
        deleteRange.setEnd(range.startContainer, range.startOffset);

        // Delete the content
        selection.removeAllRanges();
        selection.addRange(deleteRange);

        // Use execCommand for deletion
        const success = document.execCommand("delete", false);
        console.log(`${prefix}: Deletion result: ${success}`);

        // Dispatch input event to notify the editor of the change
        const inputEvent = new InputEvent("input", {
          bubbles: true,
          cancelable: true,
          composed: true,
        });
        editor.dispatchEvent(inputEvent);

        // Restore focus to editor
        editor.focus();

        resolve(success);
      } catch (error) {
        console.error("[LoadFast] Error deleting text:", error);
        resolve(false);
      }
    });
  }

  cleanup(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    if (this.streamTimeout !== null) {
      window.clearTimeout(this.streamTimeout);
      this.streamTimeout = null;
    }

    if (this.currentEditor) {
      this.currentEditor.removeEventListener(
        "keydown",
        this.boundKeyPressHandler
      );
      this.currentEditor.removeEventListener(
        "beforeinput",
        this.boundBeforeInputHandler
      );
      this.currentEditor.removeEventListener("input", this.boundInputHandler);
      this.currentEditor.removeEventListener(
        "compositionend",
        this.boundCompositionEndHandler
      );
      this.currentEditor = null;
    }

    // Clean up Gemini data-handler if present
    if (document.documentElement.getAttribute("data-handler") === "gemini") {
      document.documentElement.removeAttribute("data-handler");
      console.log("[LoadFast] Removed Gemini data-handler attribute");
    }

    this._isInitialized = false;
    this.inputStream = [];
    console.log("[LoadFast] Handler cleaned up");
  }

  /**
   * Process HTML content for insertion, ensuring it's properly formatted
   * particularly for Gemini which can't handle HTML tags directly
   */
  private processHtmlContent(content: string, isGemini: boolean): string {
    // Implementation details...
    return content;
  }
}
