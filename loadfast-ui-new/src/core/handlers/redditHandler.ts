import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { getSiteConfig } from "../../config/siteConfig";
import { SiteConfig } from "../../config/siteConfig";
import { InsertionResult } from "../formatting/types/FormattingTypes";

interface RedditEditor {
  _input?: HTMLTextAreaElement;
  setCommentText?: (text: string) => void;
  getCommentText?: () => string;
  insertText?: (text: string) => void;
}

interface LexicalElement extends HTMLElement {
  __lexicalLineBreak?: HTMLElement;
  __lexicalKey_?: string;
}

class RateLimiter {
  private requests: number[] = [];
  constructor(private maxRequests: number, private timeWindow: number) {}

  async throttle(): Promise<void> {
    const now = Date.now();
    this.requests = this.requests.filter(
      (time) => now - time < this.timeWindow
    );
    if (this.requests.length >= this.maxRequests) {
      const oldestRequest = this.requests[0];
      const waitTime = this.timeWindow - (now - oldestRequest);
      await new Promise((resolve) => setTimeout(resolve, waitTime));
    }
    this.requests.push(now);
  }
}

export class RedditHandler extends BaseHandler {
  public static readonly handlerName = "RedditHandler";
  private static instance: RedditHandler | null = null;
  private lastInsertTime: number = 0;
  private insertionQueue: Array<() => Promise<void>> = [];
  private isProcessing: boolean = false;
  private rateLimiter: RateLimiter = new RateLimiter(5, 1000); // Initialize with reasonable defaults
  private static readonly MIN_INSERT_INTERVAL = 500; // ms
  private triggerBuffer: string = "";
  private lastKeyTime: number = 0;
  private observer: MutationObserver | null = null;
  private readonly TRIGGER_TIMEOUT = 1500; // ms
  protected config: SiteConfig;
  protected selectors: string[] = []; // Change to string[] to match BaseHandler
  private lastInsertionTime: number = 0;
  private static readonly INSERTION_COOLDOWN = 500; // 0.5 second cooldown
  private isCheckingTriggers: boolean = false;
  private handleKeyDown: ((event: KeyboardEvent) => void) | null = null;
  protected _isInitialized: boolean = false;

  public static readonly SELECTORS = {
    COMMENT_TEXTAREA: [
      'div[contenteditable="true"][role="textbox"]',
      'div[data-lexical-editor="true"]',
      "div.public-DraftEditor-content",
      'div.notranslate[role="textbox"]',
      'div[contenteditable="true"].RichTextJSON-root',
      'textarea[name="title"]',
      "textarea.text-tone-1",
      'textarea[placeholder*="Title"]',
      "faceplate-textarea-input",
      "faceplate-textarea textarea",
      ".faceplate-textarea-container textarea",
      ".faceplate-input-container input",
      ".chat-input textarea",
      ".chat-input input",
      // Add chat-specific selectors
      "textarea.chat-input",
      'div[role="textbox"]',
      "rs-message-composer textarea",
      "rs-message-input textarea",
    ],
    EDITOR_CONTAINER: [
      ".RichTextEditorContainer",
      ".DraftEditor-root",
      ".reddit-editor-container",
      ".faceplate-textarea-container",
      ".chat-input",
      "#resizable", // Chat container
      "rs-thread-view",
      "rs-room-view",
    ],
    SUBMIT_BUTTON: [
      'button[type="submit"]',
      "button.save-button",
      'button[aria-label="Reply"]',
      'button[aria-label="Send"]', // Chat send button
    ],
  };

  public static destroyInstance(): void {
    if (RedditHandler.instance) {
      RedditHandler.instance.destroy();
      RedditHandler.instance = null;
    }
  }

  constructor() {
    const redditCapabilities: EditorCapabilities = {
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: true,
      requiresFocus: true,
      requiresDelay: true,
      customEvents: ["input", "change", "click"],
      preventDefaultEvents: [],
      hasCustomPaste: true,
    };

    super(redditCapabilities);

    // Initialize config after super() call
    this.config = getSiteConfig(window.location.hostname);
    this.selectors = this.config.selectors || [];

    // Only proceed if we're on Reddit
    if (!window.location.hostname.includes("reddit.com")) {
      console.warn(
        "[LoadFast] Not on Reddit, skipping RedditHandler initialization"
      );
      this._isInitialized = false;
      return;
    }

    // Set data-handler attribute only if we're on Reddit
    if (window.location.hostname.includes("reddit.com")) {
      // Remove any existing handler attribute first
      const existingHandler =
        document.documentElement.getAttribute("data-handler");
      if (existingHandler && existingHandler !== "reddit") {
        console.log("[LoadFast] Removing existing handler:", existingHandler);
        document.documentElement.removeAttribute("data-handler");
      }
      // Set Reddit handler
      document.documentElement.setAttribute("data-handler", "reddit");
      console.log("[LoadFast] Set handler to reddit");
    }

    // Set instance and initialize
    RedditHandler.instance = this;

    // Initialize synchronously to prevent race conditions
    this.initializeSync();
  }

  private initializeSync(): void {
    if (this._isInitialized) {
      console.log("[LoadFast] RedditHandler already initialized");
      return;
    }

    try {
      console.log("[LoadFast] Initializing RedditHandler...");

      // Verify required conditions
      if (!chrome?.storage?.sync) {
        throw new Error("Chrome storage API not available");
      }

      // Initialize components
      this.rateLimiter = new RateLimiter(5, 5000);
      this.setupKeyboardListener();

      this._isInitialized = true;
      console.log("[LoadFast] RedditHandler initialization complete");
    } catch (error) {
      console.error("[LoadFast] Error initializing RedditHandler:", error);
      this._isInitialized = false;
      RedditHandler.instance = null;
      // Remove data-handler attribute if initialization fails
      document.documentElement.removeAttribute("data-handler");
      throw error;
    }
  }

  public initialize(): boolean {
    // This is called by HandlerManager - return the initialization state
    return (
      this._isInitialized && window.location.hostname.includes("reddit.com")
    );
  }

  // Override isHandlerInitialized from BaseHandler to add domain-specific check
  public override isHandlerInitialized(): boolean {
    return (
      this._isInitialized && window.location.hostname.includes("reddit.com")
    );
  }

  destroy() {
    console.log("[LoadFast] Destroying RedditHandler instance");
    this.insertionQueue = [];
    this.isProcessing = false;
    this._isInitialized = false;
    // Remove event listeners if they exist
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown);
    }
    RedditHandler.instance = null;
  }

  private setupKeyboardListener() {
    console.log("[LoadFast] Setting up Reddit keyboard listener");
    let triggerCheckTimeout: NodeJS.Timeout | null = null;

    this.handleKeyDown = async (event: KeyboardEvent) => {
      // Get the active element - the actual target might be a shadow DOM element
      let activeElement = document.activeElement as HTMLElement;

      // If active element is in shadow DOM, try to find the real input
      if (
        activeElement.shadowRoot ||
        activeElement.closest("#resizable") ||
        activeElement.tagName.toLowerCase().startsWith("rs-")
      ) {
        const shadowInput = this.findInputInShadow(activeElement);
        if (shadowInput) {
          console.log(
            "[LoadFast] Found real input in shadow DOM:",
            shadowInput.tagName
          );
          activeElement = shadowInput;
        }
      }

      // Log all keydown events for debugging
      console.log("[LoadFast] Keydown event received:", {
        key: event.key,
        timeStamp: event.timeStamp,
        activeElement: activeElement?.tagName,
        activeElementType: activeElement
          ? activeElement.nodeType === Node.ELEMENT_NODE
            ? "ELEMENT"
            : "OTHER"
          : "NONE",
        activeElementClass: activeElement?.className,
        activeElementId: activeElement?.id,
        eventTarget: (event.target as HTMLElement)?.tagName,
        currentBuffer: this.triggerBuffer,
        isProcessing: this.isProcessing,
        isCheckingTriggers: this.isCheckingTriggers,
        eventPhase:
          event.eventPhase === Event.CAPTURING_PHASE
            ? "CAPTURING"
            : event.eventPhase === Event.AT_TARGET
            ? "AT_TARGET"
            : event.eventPhase === Event.BUBBLING_PHASE
            ? "BUBBLING"
            : "UNKNOWN",
      });

      // Only process if we're in a Reddit editor
      if (!this.isRedditEditor(activeElement)) {
        console.log("[LoadFast] Not a Reddit editor, ignoring keydown");
        return;
      }

      // Prevent event propagation to stop UniversalHandler from processing
      event.stopPropagation();
      event.stopImmediatePropagation();
      console.log("[LoadFast] Stopped event propagation for Reddit handler");

      const now = Date.now();

      // Handle special characters and regular keys
      if (event.key.length === 1 || event.key === ".") {
        // Don't update buffer if we're in cooldown
        if (now - this.lastInsertionTime < RedditHandler.INSERTION_COOLDOWN) {
          console.log("[LoadFast] In cooldown, ignoring key");
          return;
        }

        this.triggerBuffer += event.key;
        console.log("[LoadFast] Buffer updated:", {
          newBuffer: this.triggerBuffer,
          keyPressed: event.key,
        });

        // Clear any existing timeout
        if (triggerCheckTimeout) {
          console.log("[LoadFast] Clearing existing trigger check timeout");
          clearTimeout(triggerCheckTimeout);
        }

        // Set new timeout for trigger check
        triggerCheckTimeout = setTimeout(async () => {
          if (!this.isProcessing && !this.isCheckingTriggers) {
            console.log("[LoadFast] Trigger check timeout fired");
            await this.checkTriggers(activeElement);
          } else {
            console.log(
              "[LoadFast] Skipping trigger check - already processing"
            );
          }
        }, 150); // Slightly increased to ensure proper typing flow
      }

      // Reset buffer on space, enter, or if buffer gets too long
      if (
        event.key === " " ||
        event.key === "Enter" ||
        event.key === "Escape" ||
        this.triggerBuffer.length > 30
      ) {
        console.log("[LoadFast] Resetting buffer due to:", {
          key: event.key,
          bufferLength: this.triggerBuffer.length,
        });
        this.triggerBuffer = "";
        if (triggerCheckTimeout) {
          clearTimeout(triggerCheckTimeout);
        }
      }

      this.lastKeyTime = now;
    };

    try {
      // Use capture phase to handle event before UniversalHandler
      document.addEventListener("keydown", this.handleKeyDown, true);
      console.log("[LoadFast] Successfully attached keyboard listener");
    } catch (error) {
      console.error("[LoadFast] Failed to attach keyboard listener:", error);
    }
  }

  private async processNextInQueue() {
    if (this.isProcessing || this.insertionQueue.length === 0) return;
    this.isProcessing = true;
    try {
      const nextOperation = this.insertionQueue.shift();
      if (nextOperation) {
        await nextOperation();
      }
    } finally {
      this.isProcessing = false;
    }
  }

  async insertText(
    element: HTMLElement,
    text: string
  ): Promise<InsertionResult> {
    try {
      console.log("[LoadFast] Insert text called:", {
        elementType: element.tagName,
        elementClass: element.className,
        elementId: element.id,
        isTextArea: element instanceof HTMLTextAreaElement,
        isInput: element instanceof HTMLInputElement,
        text,
        buffer: this.triggerBuffer,
        isHTML: /<[a-z][\s\S]*>/i.test(text),
      });

      const savedBuffer = this.triggerBuffer;
      const isHTML = /<[a-z][\s\S]*>/i.test(text);

      // Process the text for cursor marker before insertion
      const { processedText, hasCursorMarker, cursorPosition } =
        this.processCursorInContent(element, text, {
          format: isHTML ? "html" : "plainText",
        });

      console.log("[LoadFast] Processed text for cursor:", {
        hasCursorMarker,
        cursorPosition,
        originalLength: text.length,
        processedLength: processedText.length,
      });

      // Check if this is a chat element
      const isChatElement =
        element.closest("#resizable") ||
        element.closest("[data-testid='reddit-chat-client']") ||
        element.tagName.toLowerCase() === "rs-app" ||
        element.tagName.toLowerCase().startsWith("rs-") ||
        (element instanceof HTMLTextAreaElement && element.name === "message");

      if (isChatElement) {
        console.log("[LoadFast] Handling Reddit chat element");

        // Special handling for rs-message-composer
        if (
          element.tagName.toLowerCase() === "rs-message-composer" ||
          element.tagName.toLowerCase() === "rs-message-input"
        ) {
          // Try to find textarea in the shadow DOM
          if (element.shadowRoot) {
            const textarea = element.shadowRoot.querySelector("textarea");
            if (textarea instanceof HTMLTextAreaElement) {
              console.log(
                "[LoadFast] Found textarea in rs-message-composer shadow DOM"
              );
              return this.tryChatFieldInsertion(textarea, processedText);
            }
          }
        }

        // For textareas in chat interface
        if (
          element instanceof HTMLTextAreaElement &&
          element.name === "message"
        ) {
          console.log(
            "[LoadFast] Using chat field insertion for message textarea"
          );
          return this.tryChatFieldInsertion(element, processedText);
        }

        // Try to find the actual input element within the chat UI
        const inputElement = this.findInputInShadow(element);
        if (inputElement) {
          console.log("[LoadFast] Found chat input in shadow DOM:", {
            type: inputElement.tagName,
            id: inputElement.id,
            class: inputElement.className,
          });

          if (
            inputElement.tagName.toLowerCase() === "rs-message-composer" ||
            inputElement.tagName.toLowerCase() === "rs-message-input"
          ) {
            // For custom elements, we need to find a way to set the text
            return this.tryCustomElementInsertion(inputElement, processedText);
          } else if (inputElement instanceof HTMLTextAreaElement) {
            return this.tryChatFieldInsertion(inputElement, processedText);
          } else if (inputElement instanceof HTMLInputElement) {
            return this.tryChatFieldInsertion(inputElement, processedText);
          } else if (inputElement.contentEditable === "true") {
            return this.tryDirectInsertion(inputElement, processedText);
          }
        }

        // Last resort: use reddit's API to send the message
        try {
          console.log("[LoadFast] Attempting to dispatch custom input event");
          const customEvent = new CustomEvent("rs-message-input", {
            bubbles: true,
            composed: true,
            detail: { text: processedText, replace: true },
          });
          element.dispatchEvent(customEvent);
          this.triggerBuffer = "";
          return { success: true, method: "reddit-chat-custom-event" };
        } catch (customError) {
          console.error(
            "[LoadFast] Custom event dispatch failed:",
            customError
          );
        }

        // Fallback to direct insertion if no input found
        console.log(
          "[LoadFast] No specific input found, trying direct insertion"
        );
        return this.tryDirectInsertion(element, processedText);
      }

      // Check for title fields
      const isTitleField =
        element instanceof HTMLTextAreaElement &&
        (element.name === "title" ||
          (element.className?.includes("text-tone-1") &&
            element.name !== "message") ||
          element.placeholder?.includes("Title"));

      // Handle title fields
      if (isTitleField) {
        console.log("[LoadFast] Handling Reddit title field");
        try {
          const insertionResult = await this.tryTitleFieldInsertion(
            element as HTMLTextAreaElement,
            processedText
          );

          // If insertion was successful and we have cursor marker, position cursor
          if (
            insertionResult.success &&
            hasCursorMarker &&
            cursorPosition >= 0
          ) {
            // For title fields, we can directly set the cursor position
            element.focus();
            element.setSelectionRange(cursorPosition, cursorPosition);
            console.log(
              "[LoadFast] Positioned cursor in title field at:",
              cursorPosition
            );
          }

          return insertionResult;
        } catch (error) {
          // Restore buffer on error
          this.triggerBuffer = savedBuffer;
          throw error;
        }
      }

      // Get the Lexical editor for rich text handling
      const lexicalEditor = await this.findLexicalEditor(element);

      if (lexicalEditor) {
        return new Promise((resolve) => {
          lexicalEditor.update(() => {
            try {
              // Get selection
              const selection = lexicalEditor.getSelection();

              if (!selection) {
                console.warn("[LoadFast] No selection in Lexical editor");
                this.triggerBuffer = savedBuffer;
                resolve({ success: false, method: "reddit-lexical" });
                return;
              }

              // Delete trigger text if it exists
              if (this.triggerBuffer) {
                const triggerLength = this.triggerBuffer.length;
                selection.anchor.offset = Math.max(
                  0,
                  selection.anchor.offset - triggerLength
                );
                selection.focus.offset = selection.anchor.offset;
                selection.insertText("");
              }

              if (isHTML) {
                // Handle HTML content
                const parser = new DOMParser();
                const doc = parser.parseFromString(processedText, "text/html");

                // First, convert HTML to lines of text
                const lines: string[] = [];
                const processNodeToLines = (node: Node) => {
                  if (node.nodeType === Node.ELEMENT_NODE) {
                    const el = node as Element;

                    if (el.tagName.toLowerCase() === "p") {
                      // Add paragraph text as a new line
                      if (el.textContent) {
                        lines.push(el.textContent.trim());
                      }
                    } else if (el.tagName.toLowerCase() === "br") {
                      // Add empty line for explicit line breaks
                      lines.push("");
                    } else {
                      // Process other elements' children
                      el.childNodes.forEach((child) =>
                        processNodeToLines(child)
                      );
                    }
                  } else if (
                    node.nodeType === Node.TEXT_NODE &&
                    node.textContent?.trim()
                  ) {
                    // Add non-empty text nodes as lines
                    lines.push(node.textContent.trim());
                  }
                };

                // Process all nodes to get lines
                doc.body.childNodes.forEach((node) => processNodeToLines(node));

                // Insert each line with proper spacing
                lines.forEach((line, index) => {
                  if (line) {
                    const textNode = lexicalEditor.createTextNode(line);
                    selection.insertNodes([textNode]);
                  }

                  // Add double line break after each line except the last
                  if (index < lines.length - 1) {
                    const lineBreak1 = lexicalEditor.createLineBreakNode();
                    const lineBreak2 = lexicalEditor.createLineBreakNode();
                    selection.insertNodes([lineBreak1, lineBreak2]);
                  }
                });
              } else {
                // For plain text, split by newlines and process each paragraph
                const paragraphs = processedText
                  .split(/\n+/)
                  .filter((line) => line.trim().length > 0);

                console.log("[LoadFast] Plain text paragraphs:", {
                  paragraphs,
                  count: paragraphs.length,
                });

                // We cannot use async methods inside lexicalEditor.update
                // So use the direct text insertion method instead
                if (paragraphs.length > 0) {
                  for (let i = 0; i < paragraphs.length; i++) {
                    // Insert the paragraph
                    const textNode = lexicalEditor.createTextNode(
                      paragraphs[i]
                    );
                    selection.insertNodes([textNode]);

                    // Add line breaks after each paragraph except the last
                    if (i < paragraphs.length - 1) {
                      const lineBreak1 = lexicalEditor.createLineBreakNode();
                      const lineBreak2 = lexicalEditor.createLineBreakNode();
                      selection.insertNodes([lineBreak1, lineBreak2]);
                    }
                  }
                }
              }

              // If there was a cursor marker, try to position the cursor in the Lexical editor
              if (hasCursorMarker && cursorPosition >= 0) {
                try {
                  // Find the appropriate node and offset
                  const editorRoot = lexicalEditor.getRootElement();
                  if (editorRoot) {
                    console.log(
                      "[LoadFast] Positioning cursor in Lexical editor at:",
                      cursorPosition
                    );

                    // We'll need to position it after the update completes
                    setTimeout(() => {
                      this.positionCursorAfterInsertion(
                        editorRoot,
                        cursorPosition,
                        true
                      );
                    }, 50);
                  }
                } catch (cursorError) {
                  console.error(
                    "[LoadFast] Error positioning cursor in Lexical editor:",
                    cursorError
                  );
                }
              }

              this.triggerBuffer = "";
              resolve({ success: true, method: "reddit-lexical" });
            } catch (error) {
              console.error("[LoadFast] Lexical insertion error:", error);
              this.triggerBuffer = savedBuffer;
              resolve({
                success: false,
                method: "reddit-lexical",
                error: error as Error,
              });
            }
          });
        });
      }

      // If no Lexical editor, try rich text insertion or direct insertion
      const insertionResult = isHTML
        ? await this.tryRichTextInsertion(element, processedText)
        : await this.tryDirectInsertion(element, processedText);

      // If insertion was successful and we have a cursor marker, position cursor
      if (insertionResult.success && hasCursorMarker && cursorPosition >= 0) {
        // Wait for DOM to update after insertion
        setTimeout(() => {
          try {
            this.positionCursorAfterInsertion(
              element,
              cursorPosition,
              element.isContentEditable
            );
            console.log(
              "[LoadFast] Positioned cursor after insertion at:",
              cursorPosition
            );
          } catch (cursorError) {
            console.error("[LoadFast] Error positioning cursor:", cursorError);
          }
        }, 50);
      }

      return insertionResult;
    } catch (error) {
      console.error("[LoadFast] Insertion failed:", error);
      return { success: false, method: "reddit", error: error as Error };
    }
  }

  // Helper method to find Lexical editor
  private async findLexicalEditor(element: HTMLElement): Promise<any> {
    try {
      // Try to get editor directly from element
      if (element.hasAttribute("data-lexical-editor")) {
        return (element as any)._lexicalEditor;
      }

      // Try to get from React fiber
      const fiberKey = Object.keys(element).find(
        (key) =>
          key.startsWith("__reactFiber$") ||
          key.startsWith("__reactInternalInstance$")
      );

      if (fiberKey) {
        let fiber = (element as any)[fiberKey];
        while (fiber) {
          if (fiber.stateNode?._lexicalEditor) {
            return fiber.stateNode._lexicalEditor;
          }
          if (fiber.memoizedProps?.editor?._lexicalEditor) {
            return fiber.memoizedProps.editor._lexicalEditor;
          }
          fiber = fiber.return;
        }
      }

      return null;
    } catch (error) {
      console.error("[LoadFast] Error finding Lexical editor:", error);
      return null;
    }
  }

  private async dispatchEnhancedRedditEvents(
    element: HTMLElement,
    text: string
  ): Promise<void> {
    const DEFAULT_EVENT_DELAY = 10;
    const eventDelay = DEFAULT_EVENT_DELAY;

    console.log("[LoadFast] Dispatching enhanced events");

    // First, dispatch the delete events
    const deleteEvents = [
      new KeyboardEvent("keydown", {
        key: "Backspace",
        code: "Backspace",
        bubbles: true,
        cancelable: true,
      }),
      new InputEvent("beforeinput", {
        inputType: "deleteContentBackward",
        data: null,
        bubbles: true,
        cancelable: true,
      }),
      new InputEvent("input", {
        inputType: "deleteContentBackward",
        data: null,
        bubbles: true,
        cancelable: true,
      }),
    ];

    // Then, dispatch the insert events
    const insertEvents = [
      new InputEvent("beforeinput", {
        inputType: "insertText",
        data: text,
        bubbles: true,
        cancelable: true,
      }),
      new InputEvent("input", {
        inputType: "insertText",
        data: text,
        bubbles: true,
        cancelable: true,
      }),
      new Event("change", { bubbles: true }),
      new CustomEvent("lexical-update", {
        bubbles: true,
        detail: { type: "insertText", text, source: "user" },
      }),
    ];

    // Dispatch all events with small delays
    const allEvents = [...deleteEvents, ...insertEvents];
    for (const event of allEvents) {
      console.log("[LoadFast] Dispatching event:", event.type);
      element.dispatchEvent(event);
      await new Promise((resolve) => setTimeout(resolve, eventDelay));
    }

    // Update React state if possible
    const reactInstance = this.getReactInstance(element);
    if (reactInstance?.memoizedProps?.onChange) {
      try {
        console.log("[LoadFast] Updating React state");
        const syntheticEvent = {
          target: element,
          type: "change",
          preventDefault: () => {},
          nativeEvent: new InputEvent("input", {
            inputType: "insertText",
            data: text,
            bubbles: true,
          }),
        };
        reactInstance.memoizedProps.onChange(syntheticEvent);
      } catch (error) {
        console.error("[LoadFast] Failed to update React state:", error);
      }
    }
  }

  private async tryDirectInsertion(
    element: HTMLElement,
    text: string
  ): Promise<InsertionResult> {
    const savedBuffer = this.triggerBuffer;
    const originalTrigger = this.triggerBuffer; // Save for reference

    // Process cursor marker if present
    const { processedText, hasCursorMarker, cursorPosition } =
      this.processCursorInContent(element, text, {
        format: /<[a-z][\s\S]*>/i.test(text) ? "html" : "plainText",
      });

    try {
      console.log("[LoadFast] Starting tryDirectInsertion", {
        hasBuffer: !!this.triggerBuffer,
        bufferContent: this.triggerBuffer,
        textToInsert: processedText,
        hasCursorMarker,
        cursorPosition,
      });

      // Get selection
      const selection = window.getSelection();
      if (!selection) {
        console.error("[LoadFast] No selection found");
        throw new Error("No valid selection");
      }

      // Get the current cursor position
      const range = selection.getRangeAt(0);
      if (!range) {
        console.error("[LoadFast] No range found");
        throw new Error("No valid range");
      }

      console.log("[LoadFast] Initial range state", {
        startOffset: range.startOffset,
        endOffset: range.endOffset,
        hasBuffer: !!this.triggerBuffer,
        bufferLength: this.triggerBuffer.length,
      });

      // Delete trigger text if it exists
      if (this.triggerBuffer) {
        console.log("[LoadFast] TRIGGER DELETION BLOCK REACHED");

        try {
          // Get the text node and positions
          const textNode = range.startContainer;
          const endPos = range.startOffset;
          const startPos = Math.max(0, endPos - this.triggerBuffer.length);

          // Set the selection to cover exactly the trigger text - with safety checks
          if (
            textNode.nodeType === Node.TEXT_NODE &&
            textNode.textContent &&
            startPos >= 0 &&
            endPos <= textNode.textContent.length
          ) {
            selection.setBaseAndExtent(textNode, startPos, textNode, endPos);

            console.log("[LoadFast] Selection before delete", {
              anchorOffset: selection.anchorOffset,
              focusOffset: selection.focusOffset,
              selectedText: selection.toString(),
            });

            // Force a small delay to ensure selection is set
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Delete the selected text
            document.execCommand("delete", false);

            // Force a small delay after deletion
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Collapse selection to insertion point
            selection.collapseToEnd();
          } else {
            // Fallback: just delete characters one by one
            console.log("[LoadFast] Using character-by-character deletion");
            for (let i = 0; i < this.triggerBuffer.length; i++) {
              document.execCommand("delete", false);
              await new Promise((resolve) => setTimeout(resolve, 5));
            }
          }
        } catch (selectionError) {
          console.error(
            "[LoadFast] Error during trigger deletion:",
            selectionError
          );
          // Try alternative deletion approach
          try {
            for (let i = 0; i < this.triggerBuffer.length; i++) {
              document.execCommand("delete", false);
            }
          } catch (e) {
            console.error("[LoadFast] Alternative deletion failed:", e);
            // Continue without deleting trigger
          }
        }

        // Clear the trigger buffer after deletion attempt
        this.triggerBuffer = "";
      }

      // Insert the new text
      document.execCommand("insertText", false, processedText);

      // If there was a cursor marker, position the cursor
      if (hasCursorMarker && cursorPosition >= 0) {
        // Give DOM time to update with the new content
        setTimeout(() => {
          try {
            this.positionCursorAfterInsertion(element, cursorPosition, true);
            console.log(
              "[LoadFast] Positioned cursor after direct insertion at:",
              cursorPosition
            );
          } catch (cursorError) {
            console.error("[LoadFast] Error positioning cursor:", cursorError);
          }
        }, 50);
      }

      this.triggerBuffer = "";

      console.log("[LoadFast] Insertion complete");
      return { success: true, method: "reddit-direct-execCommand" };
    } catch (error) {
      console.error("[LoadFast] Direct insertion failed:", error);
      this.triggerBuffer = savedBuffer;
      return { success: false, method: "reddit-direct", error: error as Error };
    }
  }

  /**
   * Gets the best text node and offset for cursor positioning in Reddit editors
   * Handles specific cases in Reddit's Lexical editor implementation
   */
  private getPositioningNodeAndOffset(
    element: HTMLElement,
    targetPosition: number
  ): { node: Node; offset: number } | null {
    try {
      console.log(
        "[LoadFast] Finding positioning node at position:",
        targetPosition
      );

      // Ensure valid targetPosition
      if (targetPosition < 0) {
        console.log("[LoadFast] Invalid target position, defaulting to 0");
        targetPosition = 0;
      }

      // Check if we have paragraphs (common in Reddit editors)
      const paragraphs = element.querySelectorAll("p");
      const hasStructuredContent = paragraphs && paragraphs.length > 0;

      console.log("[LoadFast] Content structure detected:", {
        hasParagraphs: hasStructuredContent,
        paragraphCount: paragraphs.length,
        elementContent: element.textContent?.substring(0, 50) + "...",
        targetPosition,
      });

      if (hasStructuredContent) {
        // Check if this is a paragraph boundary position
        const isParagraphBoundary = this.isParagraphBoundaryPosition(
          element,
          targetPosition
        );
        if (isParagraphBoundary) {
          console.log("[LoadFast] Detected position at paragraph boundary");

          // Find the paragraph that ends at this position
          const { paragraphIndex, lastNode, hasTrailingSpace } =
            this.findParagraphEndingAt(element, targetPosition);

          if (paragraphIndex >= 0 && lastNode) {
            console.log(
              "[LoadFast] Positioning at end of paragraph:",
              paragraphIndex,
              hasTrailingSpace ? "(with trailing space)" : ""
            );

            // Position at the end of the last text node in paragraph
            const nodeText = lastNode.textContent || "";
            let offset = nodeText.length;

            // Special handling for trailing spaces
            if (hasTrailingSpace && offset > 0) {
              console.log(
                "[LoadFast] Preserving trailing space in positioning"
              );
              // We position right after the last character including the space
            }

            return {
              node: lastNode,
              offset: offset,
            };
          }
        }

        // Approach for structured content with paragraphs
        console.log(
          "[LoadFast] Using paragraph-based positioning with",
          paragraphs.length,
          "paragraphs"
        );

        // Calculate the total text across paragraphs to find the right one
        let currentPos = 0;
        let targetNode: Node | null = null;
        let targetOffset = 0;

        // First collect all text nodes in proper order
        const allTextNodes: {
          node: Node;
          textStart: number;
          textEnd: number;
          paragraphIndex: number;
          isLast: boolean;
          endsWithSpace: boolean;
        }[] = [];
        let runningTextLength = 0;

        // Build a map of all text positions
        for (let i = 0; i < paragraphs.length; i++) {
          const para = paragraphs[i];
          let paraTextLength = 0;
          let nodeCount = 0;
          const paraContent = para.textContent || "";
          const paraEndsWithSpace = paraContent.endsWith(" ");

          // If paragraph has no text nodes, add a newline placeholder and continue
          if (!para.firstChild || paraContent === "") {
            // Add paragraph break if not the last paragraph
            if (i < paragraphs.length - 1) {
              runningTextLength += 1; // Count the empty paragraph as 1 character (newline)
            }
            continue;
          }

          // Get all text nodes in this paragraph
          const textNodeWalker = document.createTreeWalker(
            para,
            NodeFilter.SHOW_TEXT,
            null
          );

          let textNode: Node | null;
          // Count how many text nodes we have in this paragraph
          const textNodes: Node[] = [];
          while ((textNode = textNodeWalker.nextNode())) {
            if (textNode.textContent?.length) {
              textNodes.push(textNode);
              nodeCount++;
            }
          }

          // Now process the text nodes with knowledge of which is last
          textNodeWalker.currentNode = para;
          let idx = 0;
          while ((textNode = textNodeWalker.nextNode())) {
            const textLength = textNode.textContent?.length || 0;
            if (textLength === 0) continue; // Skip empty nodes

            const isLastInPara = idx === textNodes.length - 1;
            // Only the last node in paragraph can end with space
            const nodeEndsWithSpace = isLastInPara && paraEndsWithSpace;

            allTextNodes.push({
              node: textNode,
              textStart: runningTextLength,
              textEnd: runningTextLength + textLength,
              paragraphIndex: i,
              isLast: isLastInPara,
              endsWithSpace: nodeEndsWithSpace,
            });

            runningTextLength += textLength;
            paraTextLength += textLength;
            idx++;
          }

          // Add paragraph break if not the last paragraph
          if (i < paragraphs.length - 1) {
            runningTextLength += 1; // Account for paragraph break (newline)
          }
        }

        console.log("[LoadFast] Text node map created:", {
          textNodeCount: allTextNodes.length,
          totalTextLength: runningTextLength,
          paragraphCount: paragraphs.length,
        });

        // Find all paragraph boundary positions
        const paragraphBoundaries =
          this.calculateParagraphBoundaries(allTextNodes);

        console.log("[LoadFast] Paragraph boundaries:", paragraphBoundaries);

        // Check if target position is near a paragraph boundary
        // We prioritize positioning at paragraph ends
        for (let i = 0; i < paragraphBoundaries.length; i++) {
          const boundaryPos = paragraphBoundaries[i];

          // Near boundary check (could be exactly at boundary or off by 1 due to spaces)
          // Within 2 characters of boundary with strong bias towards paragraph end positioning
          if (Math.abs(targetPosition - boundaryPos) <= 2) {
            // Find the last text node of this paragraph
            const prevParaNodes = allTextNodes.filter(
              (n) => n.paragraphIndex === i && n.isLast
            );

            if (prevParaNodes.length > 0) {
              const lastNode = prevParaNodes[0];
              const nodeContent = lastNode.node.textContent || "";
              const endsWithSpace = lastNode.endsWithSpace;

              console.log(
                "[LoadFast] Positioning at paragraph boundary node:",
                {
                  paragraphIndex: i,
                  nodeContent: nodeContent.substring(0, 20) + "...",
                  endsWithSpace,
                  targetPosition,
                }
              );

              return {
                node: lastNode.node,
                offset: lastNode.node.textContent?.length || 0,
              };
            }
          }
        }

        // Make sure targetPosition is within bounds
        targetPosition = Math.min(targetPosition, runningTextLength);

        // Now proceed with normal node finding logic
        if (allTextNodes.length > 0) {
          // First pass: Find the exact text node containing target position
          for (const nodeInfo of allTextNodes) {
            if (
              nodeInfo.textStart <= targetPosition &&
              targetPosition <= nodeInfo.textEnd
            ) {
              targetNode = nodeInfo.node;
              targetOffset = targetPosition - nodeInfo.textStart;

              console.log("[LoadFast] Found target in text node:", {
                nodeContent: nodeInfo.node.textContent,
                offset: targetOffset,
                nodeStart: nodeInfo.textStart,
                nodeEnd: nodeInfo.textEnd,
                paragraphIndex: nodeInfo.paragraphIndex,
                isLastInParagraph: nodeInfo.isLast,
                endsWithSpace: nodeInfo.endsWithSpace,
              });

              // Special handling for nodes that end with space
              if (
                nodeInfo.endsWithSpace &&
                targetOffset === nodeInfo.textEnd - nodeInfo.textStart - 1
              ) {
                // If we're at the position right before the trailing space, position after the space
                targetOffset += 1;
                console.log(
                  "[LoadFast] Adjusted for trailing space, new offset:",
                  targetOffset
                );
              }

              return { node: targetNode, offset: targetOffset };
            }
          }

          // If exact node not found, use the paragraph boundary logic as fallback
          // By default, prefer end of previous paragraph
          const prevParaIndex = this.findParagraphBeforePosition(
            allTextNodes,
            targetPosition
          );
          if (prevParaIndex >= 0) {
            // Get the last node of the previous paragraph
            const prevParaNodes = allTextNodes.filter(
              (n) => n.paragraphIndex === prevParaIndex && n.isLast
            );

            if (prevParaNodes.length > 0) {
              const lastNode = prevParaNodes[0];
              console.log(
                "[LoadFast] Fallback to end of paragraph:",
                prevParaIndex
              );
              return {
                node: lastNode.node,
                offset: lastNode.node.textContent?.length || 0,
              };
            }
          }

          // If we still haven't found a good position, fall back to closest node
          let bestMatch = this.findClosestTextNode(
            allTextNodes,
            targetPosition
          );
          return {
            node: bestMatch.node,
            offset: bestMatch.offset,
          };
        }
      }

      // Fallback to standard node positioning for non-paragraph content
      return this.getPositioningNodeForPlainContent(element, targetPosition);
    } catch (error) {
      console.error("[LoadFast] Error finding positioning node:", error);
      return null;
    }
  }

  /**
   * Determines if a position is at a paragraph boundary
   * Enhanced to properly handle trailing spaces
   */
  private isParagraphBoundaryPosition(
    element: HTMLElement,
    position: number
  ): boolean {
    const paragraphs = element.querySelectorAll("p");
    if (paragraphs.length <= 1) return false;

    let accumulatedLength = 0;

    for (let i = 0; i < paragraphs.length - 1; i++) {
      const paraContent = paragraphs[i].textContent || "";
      accumulatedLength += paraContent.length;

      // Check if position is exactly at paragraph boundary
      if (position === accumulatedLength) {
        return true;
      }

      // Check if position is within 1 character of paragraph boundary and there's a space
      // This helps with trailing spaces at paragraph ends
      if (position === accumulatedLength - 1 && paraContent.endsWith(" ")) {
        return true;
      }

      // Account for paragraph break
      accumulatedLength += 1;
    }

    return false;
  }

  /**
   * Finds the paragraph that ends at the given position
   * Enhanced to handle trailing spaces properly
   */
  private findParagraphEndingAt(
    element: HTMLElement,
    position: number
  ): {
    paragraphIndex: number;
    lastNode: Node | null;
    hasTrailingSpace: boolean;
  } {
    const paragraphs = element.querySelectorAll("p");
    let accumulatedLength = 0;

    for (let i = 0; i < paragraphs.length; i++) {
      const para = paragraphs[i];
      const paraContent = para.textContent || "";
      const paraLength = paraContent.length;

      // Check for exact end of paragraph match
      if (position === accumulatedLength + paraLength) {
        // Find the last text node in this paragraph
        const walker = document.createTreeWalker(
          para,
          NodeFilter.SHOW_TEXT,
          null
        );

        let lastNode: Node | null = null;
        let node: Node | null;

        while ((node = walker.nextNode())) {
          if (node.textContent && node.textContent.length > 0) {
            lastNode = node;
          }
        }

        // Check if paragraph ends with a space
        const hasTrailingSpace = paraContent.endsWith(" ");

        return {
          paragraphIndex: i,
          lastNode,
          hasTrailingSpace,
        };
      }

      // Check for position before paragraph end where there's a trailing space
      // This handles the case where the cursor is right before a trailing space
      if (
        position === accumulatedLength + paraLength - 1 &&
        paraContent.endsWith(" ")
      ) {
        const walker = document.createTreeWalker(
          para,
          NodeFilter.SHOW_TEXT,
          null
        );

        let lastNode: Node | null = null;
        let node: Node | null;

        while ((node = walker.nextNode())) {
          if (node.textContent && node.textContent.length > 0) {
            lastNode = node;
          }
        }

        return {
          paragraphIndex: i,
          lastNode,
          hasTrailingSpace: true,
        };
      }

      accumulatedLength += paraLength;
      if (i < paragraphs.length - 1) {
        accumulatedLength += 1; // Add for paragraph break
      }
    }

    return { paragraphIndex: -1, lastNode: null, hasTrailingSpace: false };
  }

  /**
   * Calculates all paragraph boundary positions
   * Enhanced to properly track spaces at paragraph ends
   */
  private calculateParagraphBoundaries(
    textNodes: {
      paragraphIndex: number;
      textEnd: number;
      isLast: boolean;
      endsWithSpace?: boolean;
    }[]
  ): number[] {
    const boundaries: number[] = [];
    let currentParaIndex = -1;
    let lastEndPosition = 0;

    for (const node of textNodes) {
      if (node.paragraphIndex !== currentParaIndex) {
        if (currentParaIndex >= 0) {
          // This is a boundary (end of previous paragraph)
          boundaries.push(lastEndPosition);
        }
        currentParaIndex = node.paragraphIndex;
      }

      if (node.isLast) {
        lastEndPosition = node.textEnd;
      }
    }

    return boundaries;
  }

  /**
   * Finds the paragraph index immediately before the given position
   * Enhanced to handle spaces at paragraph boundaries
   */
  private findParagraphBeforePosition(
    textNodes: {
      paragraphIndex: number;
      textEnd: number;
      isLast?: boolean;
      endsWithSpace?: boolean;
    }[],
    position: number
  ): number {
    let lastIndex = -1;
    let lastEnd = 0;

    // First pass: try to find a paragraph that exactly ends at this position
    for (const node of textNodes) {
      if (node.isLast && node.textEnd === position) {
        return node.paragraphIndex;
      }
    }

    // Second pass: find the paragraph immediately before the position
    for (const node of textNodes) {
      if (node.textEnd > position) {
        return lastIndex; // Return the previous paragraph
      }

      // For paragraph changes, update the last index
      if (node.paragraphIndex !== lastIndex) {
        lastIndex = node.paragraphIndex;
        lastEnd = node.textEnd;
      }

      // Special case: if node has a trailing space and we're at position before space
      if (node.isLast && node.endsWithSpace && position === node.textEnd - 1) {
        return node.paragraphIndex;
      }
    }

    return lastIndex;
  }

  /**
   * Finds the closest text node to the target position
   * Enhanced to prioritize paragraph boundaries and handle spaces correctly
   */
  private findClosestTextNode(
    textNodes: {
      node: Node;
      textStart: number;
      textEnd: number;
      paragraphIndex?: number;
      isLast?: boolean;
      endsWithSpace?: boolean;
    }[],
    position: number
  ): { node: Node; offset: number } {
    if (textNodes.length === 0) {
      throw new Error("No text nodes provided to findClosestTextNode");
    }

    let bestNode = textNodes[0].node;
    let bestOffset = 0;
    let minDistance = Number.MAX_SAFE_INTEGER;
    let bestIsParagraphEnd = false;

    // First prioritize paragraph ends near the position
    for (const nodeInfo of textNodes) {
      if (nodeInfo.isLast && nodeInfo.paragraphIndex !== undefined) {
        // Check distance to end of paragraph
        const endDistance = Math.abs(position - nodeInfo.textEnd);
        // Give paragraph ends higher priority by reducing effective distance
        const effectiveDistance = endDistance * 0.8; // 20% priority boost for paragraph ends

        if (effectiveDistance < minDistance) {
          minDistance = effectiveDistance;
          bestNode = nodeInfo.node;
          bestOffset = nodeInfo.node.textContent?.length || 0;
          bestIsParagraphEnd = true;
        }
      }
    }

    // If we found a good paragraph end position, return it
    if (bestIsParagraphEnd && minDistance <= 3) {
      // Within 3 characters of paragraph end
      console.log("[LoadFast] Prioritized paragraph end for cursor position");
      return { node: bestNode, offset: bestOffset };
    }

    // Otherwise do normal distance calculation
    minDistance = Number.MAX_SAFE_INTEGER;

    for (const nodeInfo of textNodes) {
      // Check distance to start
      const startDistance = Math.abs(position - nodeInfo.textStart);
      if (startDistance < minDistance) {
        minDistance = startDistance;
        bestNode = nodeInfo.node;
        bestOffset = 0;
      }

      // Check distance to end
      const endDistance = Math.abs(position - nodeInfo.textEnd);
      if (endDistance < minDistance) {
        minDistance = endDistance;
        bestNode = nodeInfo.node;
        bestOffset = nodeInfo.node.textContent?.length || 0;
      }

      // Special case: if node has trailing space and position is right before it
      if (nodeInfo.endsWithSpace && position === nodeInfo.textEnd - 1) {
        const nodeContent = nodeInfo.node.textContent || "";
        // Position after the space
        return {
          node: nodeInfo.node,
          offset: nodeContent.length,
        };
      }
    }

    return { node: bestNode, offset: bestOffset };
  }

  /**
   * Fallback positioning for non-paragraph content
   */
  private getPositioningNodeForPlainContent(
    element: HTMLElement,
    targetPosition: number
  ): { node: Node; offset: number } | null {
    console.log("[LoadFast] Using direct text node positioning");

    // Get all text nodes in the element
    const textNodes: { node: Node; textStart: number; textEnd: number }[] = [];
    let runningTextLength = 0;

    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
      null
    );

    let node: Node | null;
    while ((node = walker.nextNode())) {
      const nodeLength = node.textContent?.length || 0;
      if (nodeLength === 0) continue; // Skip empty nodes

      textNodes.push({
        node: node,
        textStart: runningTextLength,
        textEnd: runningTextLength + nodeLength,
      });

      runningTextLength += nodeLength;
    }

    console.log("[LoadFast] Found direct text nodes:", {
      nodeCount: textNodes.length,
      totalLength: runningTextLength,
    });

    // Cap position to max length
    targetPosition = Math.min(targetPosition, runningTextLength);

    // Find the node containing our position
    for (const nodeInfo of textNodes) {
      if (
        nodeInfo.textStart <= targetPosition &&
        targetPosition <= nodeInfo.textEnd
      ) {
        const offset = targetPosition - nodeInfo.textStart;
        return { node: nodeInfo.node, offset };
      }
    }

    // If not found but we have nodes, return closest
    if (textNodes.length > 0) {
      // Find closest
      let minDistance = Number.MAX_SAFE_INTEGER;
      let bestNode = textNodes[0].node;
      let bestOffset = 0;

      for (const nodeInfo of textNodes) {
        const distanceToStart = Math.abs(targetPosition - nodeInfo.textStart);
        if (distanceToStart < minDistance) {
          minDistance = distanceToStart;
          bestNode = nodeInfo.node;
          bestOffset = 0;
        }

        const distanceToEnd = Math.abs(targetPosition - nodeInfo.textEnd);
        if (distanceToEnd < minDistance) {
          minDistance = distanceToEnd;
          bestNode = nodeInfo.node;
          bestOffset = nodeInfo.node.textContent?.length || 0;
        }
      }

      return { node: bestNode, offset: bestOffset };
    }

    // Last resort - just use the element itself as a whole
    return { node: element, offset: 0 };
  }

  private async getRedditNativeEditor(element: HTMLElement): Promise<any> {
    // Try different ways to get the editor instance
    const win = window as any;

    // Method 1: Check window.__reddit
    if (win.__reddit?.editor) {
      return win.__reddit.editor;
    }

    // Method 2: Check for React fiber
    const fiberKey = Object.keys(element).find(
      (key) =>
        key.startsWith("__reactFiber$") ||
        key.startsWith("__reactInternalInstance$")
    );

    if (fiberKey) {
      let fiber = (element as any)[fiberKey];
      while (fiber) {
        // Check for editor in component props or state
        if (fiber.memoizedProps?.editor) {
          return fiber.memoizedProps.editor;
        }
        if (fiber.stateNode?._lexicalEditor) {
          return fiber.stateNode._lexicalEditor;
        }
        if (fiber.return) {
          fiber = fiber.return;
        } else {
          break;
        }
      }
    }

    // Method 3: Look for editor in parent components
    let current = element;
    while (current && current !== document.body) {
      const editorInstance =
        (current as any)._lexicalEditor ||
        (current as any).editor ||
        (current as any).__lexicalEditor;
      if (editorInstance) {
        return editorInstance;
      }
      current = current.parentElement!;
    }

    // Method 4: Create basic editor interface
    return {
      getContent: () => element.textContent || "",
      setContent: (content: string) => {
        if (element instanceof HTMLTextAreaElement) {
          element.value = content;
        } else {
          element.textContent = content;
        }
      },
    };
  }

  private getTextOffset(element: HTMLElement | Text, offset: number): number {
    if (element instanceof HTMLTextAreaElement) {
      return offset;
    }

    let totalOffset = 0;
    const walker = document.createTreeWalker(
      element instanceof Text ? element.parentElement! : element,
      NodeFilter.SHOW_TEXT
    );

    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node === element) {
        return totalOffset + offset;
      }
      totalOffset += node.textContent?.length || 0;
    }

    return totalOffset;
  }

  private getRedditEditor(element: HTMLElement): RedditEditor | null {
    try {
      // Try to get Lexical editor first
      const win = window as any;
      const lexicalEditor = win.__lexicalEditor || win.lexicalEditor;

      if (lexicalEditor) {
        return {
          insertText: async (text: string) => {
            await new Promise<void>((resolve) => {
              lexicalEditor.update(() => {
                const selection = lexicalEditor.getSelection();
                if (selection) {
                  selection.insertText(text);
                }
                resolve();
              });
            });
          },
          getCommentText: () => {
            let text = "";
            lexicalEditor.read(() => {
              text = lexicalEditor.getRootElement()?.textContent || "";
            });
            return text;
          },
          setCommentText: async (text: string) => {
            await new Promise<void>((resolve) => {
              lexicalEditor.update(() => {
                const selection = lexicalEditor.getSelection();
                if (selection) {
                  selection.setTextContent(text);
                }
                resolve();
              });
            });
          },
        };
      }

      // Try window.__reddit editor
      if (win.__reddit?.editor) {
        return win.__reddit.editor;
      }

      // Try React fiber
      const fiberKey = Object.keys(element).find(
        (key) =>
          key.startsWith("__reactFiber$") ||
          key.startsWith("__reactProps$") ||
          key.startsWith("__reactInternalInstance$")
      );

      if (fiberKey) {
        let fiber = (element as any)[fiberKey];
        while (fiber) {
          if (fiber.stateNode?.editor) {
            return fiber.stateNode.editor;
          }
          if (fiber.return) {
            fiber = fiber.return;
          } else {
            break;
          }
        }
      }

      // Fallback to basic editor interface
      return {
        _input: element as HTMLTextAreaElement,
        setCommentText: (text: string) => {
          if (element instanceof HTMLTextAreaElement) {
            element.value = text;
          } else {
            element.textContent = text;
          }
        },
        getCommentText: () => {
          return element instanceof HTMLTextAreaElement
            ? element.value
            : element.textContent || "";
        },
      };
    } catch (error) {
      console.error("[LoadFast] Error getting Reddit editor:", error);
      return null;
    }
  }

  public findRedditInput(element: HTMLElement): HTMLElement | null {
    // Check if element itself is an editor
    if (
      RedditHandler.SELECTORS.COMMENT_TEXTAREA.some((selector) =>
        element.matches(selector)
      )
    ) {
      return element;
    }

    // Look for editor in descendants
    for (const selector of RedditHandler.SELECTORS.COMMENT_TEXTAREA) {
      const editor = element.querySelector(selector);
      if (editor instanceof HTMLElement) {
        return editor;
      }
    }

    // Look in parent elements
    let current = element;
    while (current && current !== document.body) {
      if (
        RedditHandler.SELECTORS.COMMENT_TEXTAREA.some((selector) =>
          current.matches(selector)
        )
      ) {
        return current;
      }
      current = current.parentElement as HTMLElement;
    }

    return null;
  }

  private getReactInstance(element: HTMLElement): any {
    const key = Object.keys(element).find(
      (key) =>
        key.startsWith("__reactFiber$") ||
        key.startsWith("__reactInternalInstance$")
    );
    return key ? (element as any)[key] : null;
  }

  private isRedditEditor(element: HTMLElement | null): boolean {
    if (!element) return false;

    // Extra detailed debug logging to diagnose recognition issues
    console.log("[LoadFast] isRedditEditor check for:", {
      tagName: element.tagName?.toLowerCase(),
      className: element.className,
      id: element.id,
      attributes: Array.from(element.attributes || [])
        .map((attr) => `${attr.name}=${attr.value}`)
        .join(", "),
      parentTagName: element.parentElement?.tagName,
      parentClassName: element.parentElement?.className,
      hasFaceplateAttribute: !!element.closest("[data-faceplate-rendered]"),
      hasTitleField:
        element instanceof HTMLTextAreaElement &&
        (element.name === "title" ||
          (element.className?.includes("text-tone-1") &&
            element.name !== "message") ||
          element.placeholder?.includes("Title")),
      isChatField:
        element instanceof HTMLTextAreaElement &&
        (element.name === "message" ||
          element.closest("rs-message-composer") ||
          element.closest("rs-message-input") ||
          element.closest("#resizable")),
      isTextArea: element instanceof HTMLTextAreaElement,
      isInput: element instanceof HTMLInputElement,
      hasShadowRoot: !!element.shadowRoot,
      isChatRelated:
        element.closest("#resizable") ||
        element.closest("[data-testid='reddit-chat-client']"),
    });

    // Check for chat-specific elements first
    if (
      element.closest("#resizable") || // Chat popup container
      element.closest("[data-testid='reddit-chat-client']") || // Chat client
      element.tagName.toLowerCase() === "rs-app" || // Custom chat component
      element.tagName.toLowerCase().includes("rs-") || // Any Reddit chat custom element
      element.className?.includes("chat-input") || // Chat input class
      (element instanceof HTMLTextAreaElement && element.name === "message") // Chat message textarea
    ) {
      console.log("[LoadFast] Detected Reddit chat element");
      return true;
    }

    // Handle faceplate elements (new Reddit UI components)
    if (
      element.tagName?.toLowerCase() === "faceplate-textarea-input" ||
      element.tagName?.toLowerCase().includes("faceplate") ||
      element.closest("[data-faceplate-rendered]") ||
      element.className?.includes("faceplate") ||
      (element.parentElement &&
        (element.parentElement.tagName.toLowerCase().includes("faceplate") ||
          element.parentElement.className?.includes("faceplate")))
    ) {
      console.log("[LoadFast] Detected Reddit faceplate element");
      return true;
    }

    // Check for title input
    if (element instanceof HTMLTextAreaElement) {
      if (
        element.name === "title" ||
        ((element.className?.includes("text-tone-1") ||
          element.className?.includes("sm:text-14")) &&
          element.name !== "message" &&
          !element.closest("rs-message-composer") &&
          !element.closest("#resizable")) ||
        element.placeholder?.includes("Title") ||
        element.closest("div.Title") ||
        element.closest("div.post-title") ||
        element.id?.includes("title")
      ) {
        console.log("[LoadFast] Detected Reddit title field");
        return true;
      }
    }

    // Check for any contentEditable elements within Reddit environment
    if (
      element.contentEditable === "true" &&
      window.location.hostname.includes("reddit.com")
    ) {
      console.log("[LoadFast] Detected Reddit contentEditable field");
      return true;
    }

    // Look for chat inputs
    if (
      element.closest(".chat-input") ||
      element.closest(".faceplate-textarea-container") ||
      element.closest(".faceplate-input-container")
    ) {
      console.log("[LoadFast] Detected Reddit chat input");
      return true;
    }

    // Check for shadow DOM elements that might be the title field
    const shadowRoot = element.shadowRoot;
    if (shadowRoot) {
      const innerTextArea =
        shadowRoot.querySelector("textarea") ||
        shadowRoot.querySelector("input") ||
        shadowRoot.querySelector("[contenteditable='true']");
      if (innerTextArea) {
        console.log("[LoadFast] Detected input in shadow DOM");
        return true;
      }
    }

    // Use existing selector logic as fallback
    const isMatch = RedditHandler.SELECTORS.COMMENT_TEXTAREA.some(
      (selector) => {
        try {
          return (
            element.matches?.(selector) || element.closest?.(selector) !== null
          );
        } catch (e) {
          // Some selectors might throw errors with custom elements
          return false;
        }
      }
    );

    if (isMatch) {
      console.log("[LoadFast] Detected Reddit editor via selectors");
      return true;
    }

    return false;
  }

  public static getInstance(): RedditHandler {
    if (!RedditHandler.instance) {
      RedditHandler.instance = new RedditHandler();
    }
    return RedditHandler.instance;
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    const checkId = Date.now(); // Unique ID for this check
    console.log(`[LoadFast] [Check ${checkId}] Starting trigger check`, {
      isCheckingTriggers: this.isCheckingTriggers,
      isProcessing: this.isProcessing,
      currentBuffer: this.triggerBuffer,
      timeSinceLastInsertion: Date.now() - this.lastInsertionTime,
    });

    // Guard clauses with detailed logging
    if (this.isCheckingTriggers || this.isProcessing) {
      console.log(
        `[LoadFast] [Check ${checkId}] Skipping - already processing`,
        {
          isCheckingTriggers: this.isCheckingTriggers,
          isProcessing: this.isProcessing,
        }
      );
      return;
    }

    const now = Date.now();
    if (now - this.lastInsertionTime < RedditHandler.INSERTION_COOLDOWN) {
      console.log(
        `[LoadFast] [Check ${checkId}] Skipping - in cooldown period`,
        {
          cooldownRemaining:
            RedditHandler.INSERTION_COOLDOWN - (now - this.lastInsertionTime),
        }
      );
      return;
    }

    try {
      this.isCheckingTriggers = true;
      this.isProcessing = true;

      const snippets = await this.getSnippets();

      console.log(`[LoadFast] [Check ${checkId}] Retrieved snippets:`, {
        snippetCount: snippets.length,
        currentBuffer: this.triggerBuffer,
      });

      if (!this.triggerBuffer || snippets.length === 0) {
        console.log(
          `[LoadFast] [Check ${checkId}] No buffer or snippets, exiting`
        );
        return;
      }

      for (const snippet of snippets) {
        // Check if buffer ends with the trigger or contains standalone triggers like "hello"
        if (
          this.triggerBuffer.endsWith(snippet.trigger) ||
          (snippet.trigger.length > 3 &&
            this.triggerBuffer.includes(snippet.trigger))
        ) {
          console.log(`[LoadFast] [Check ${checkId}] Found matching trigger:`, {
            trigger: snippet.trigger,
            bufferContent: this.triggerBuffer,
            exact: this.triggerBuffer.endsWith(snippet.trigger),
            contained: this.triggerBuffer.includes(snippet.trigger),
          });

          const insertResult = await this.insertText(element, snippet.content);

          console.log(`[LoadFast] [Check ${checkId}] Insertion result:`, {
            success: insertResult.success,
            method: insertResult.method,
            error: insertResult.error,
          });

          if (insertResult.success) {
            this.triggerBuffer = "";
            this.lastInsertionTime = now;
            console.log(
              `[LoadFast] [Check ${checkId}] Successful insertion, exiting`
            );
            return;
          }
        }
      }

      console.log(`[LoadFast] [Check ${checkId}] No matching triggers found`);
    } catch (error) {
      console.error(`[LoadFast] [Check ${checkId}] Error:`, error);
    } finally {
      this.isCheckingTriggers = false;
      this.isProcessing = false;
      console.log(`[LoadFast] [Check ${checkId}] Check completed`, {
        finalBuffer: this.triggerBuffer,
      });
    }
  }

  private async tryRichTextInsertion(
    element: HTMLElement,
    html: string
  ): Promise<InsertionResult> {
    const savedBuffer = this.triggerBuffer;
    try {
      console.log("[LoadFast] Starting tryRichTextInsertion", {
        hasBuffer: !!this.triggerBuffer,
        bufferContent: this.triggerBuffer,
        htmlContent: html,
        elementType: element.tagName,
        elementClasses: element.className,
        hasCursorMarker: html.includes("{cursor}"),
      });

      // Process any cursor markers in the HTML content
      const {
        processedText: processedHtml,
        hasCursorMarker,
        cursorPosition,
      } = this.processCursorInContent(element, html, { format: "html" });

      // Try multiple methods to forcefully delete the trigger text
      if (this.triggerBuffer) {
        // Deletion logic remains unchanged
        // ...existing deletion logic...

        let deletionSuccessful = false;

        // Method 1: Check if this is the first line of content
        const isFirstLine = this.isFirstLineContent(element);
        console.log("[LoadFast] Is first line content:", isFirstLine);

        if (isFirstLine) {
          // Use character-by-character backspace simulation for first line content
          try {
            console.log("[LoadFast] Using backspace simulation for first line");
            // Ensure we're focused first
            element.focus();
            await new Promise((resolve) => setTimeout(resolve, 10));

            // For first line content, use backspace key simulation
            for (let i = 0; i < this.triggerBuffer.length; i++) {
              const backspaceEvent = new KeyboardEvent("keydown", {
                key: "Backspace",
                code: "Backspace",
                keyCode: 8,
                which: 8,
                bubbles: true,
                cancelable: true,
              });
              element.dispatchEvent(backspaceEvent);

              // Also dispatch input events for completeness
              element.dispatchEvent(
                new InputEvent("beforeinput", {
                  inputType: "deleteContentBackward",
                  data: null,
                  bubbles: true,
                  cancelable: true,
                })
              );

              element.dispatchEvent(
                new InputEvent("input", {
                  inputType: "deleteContentBackward",
                  data: null,
                  bubbles: true,
                  cancelable: true,
                })
              );

              // Small delay between backspaces
              await new Promise((resolve) => setTimeout(resolve, 5));
            }

            // Wait a tiny bit more for the deletion to complete
            await new Promise((resolve) => setTimeout(resolve, 20));

            // Focus and reset selection to ensure cursor is visible
            element.focus();
            const selection = window.getSelection();
            if (selection && selection.rangeCount > 0) {
              const range = selection.getRangeAt(0);
              // Collapse to current position
              selection.collapseToEnd();
            }

            // Verify deletion worked
            const contentAfterDeletion = element.textContent || "";
            console.log("[LoadFast] Content after backspace simulation:", {
              content: contentAfterDeletion,
              originalTrigger: this.triggerBuffer,
            });

            deletionSuccessful = true;
          } catch (e) {
            console.error("[LoadFast] Backspace simulation failed:", e);
          }
        }

        // Method 2 and others remain unchanged
        // ... existing code ...

        // Clear buffer regardless of deletion success
        console.log(
          "[LoadFast] Trigger deletion attempts completed. Success:",
          deletionSuccessful
        );
        this.triggerBuffer = "";
      }

      // Always use clipboard approach for insertion
      try {
        console.log(
          "[LoadFast] Using clipboard approach for rich text insertion"
        );

        // Store original clipboard content
        const originalClipboardContent = await navigator.clipboard
          .readText()
          .catch(() => "");

        // Create a temporary element to ensure proper HTML formatting
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = processedHtml;

        // Process HTML to ensure proper Reddit formatting
        // Extract paragraphs
        const paragraphs = Array.from(
          tempDiv.querySelectorAll("p, div, h1, h2, h3, h4, h5, h6")
        )
          .map((el) => el.textContent?.trim())
          .filter((text) => text && text.length > 0);

        // Format as proper HTML for clipboard
        let formattedHtml = "";
        let plainText = "";

        if (paragraphs.length > 0) {
          formattedHtml = paragraphs.map((p) => `<p>${p}</p>`).join("");
          plainText = paragraphs.join("\n\n");
        } else {
          // If no paragraphs, use the whole content
          plainText = tempDiv.textContent?.trim() || "";
          formattedHtml = `<p>${plainText}</p>`;
        }

        // Create a reference to the content before insertion
        // This helps us determine what was actually inserted
        const contentBeforeInsertion = element.textContent || "";
        console.log("[LoadFast] Content before insertion:", {
          length: contentBeforeInsertion.length,
          excerpt: contentBeforeInsertion.substring(0, 50),
        });

        // Copy HTML to clipboard using clipboard item API if available
        try {
          // Try modern clipboard API first
          const clipboardItem = new ClipboardItem({
            "text/html": new Blob([formattedHtml], {
              type: "text/html",
            }),
            "text/plain": new Blob([plainText], {
              type: "text/plain",
            }),
          });
          await navigator.clipboard.write([clipboardItem]);
        } catch (modernError) {
          // Fallback to plain text API
          await navigator.clipboard.writeText(plainText);
        }

        // Small delay to ensure clipboard is ready
        await new Promise((resolve) => setTimeout(resolve, 50));

        // Paste the content
        document.execCommand("paste", false);

        // Another small delay before restoring clipboard
        await new Promise((resolve) => setTimeout(resolve, 50));

        // Restore original clipboard
        if (originalClipboardContent) {
          await navigator.clipboard.writeText(originalClipboardContent);
        }

        // If cursor marker was present, wait briefly for the content to be rendered
        // and then position the cursor
        if (hasCursorMarker && cursorPosition >= 0) {
          // Allow DOM to update after paste
          setTimeout(() => {
            try {
              console.log(
                "[LoadFast] Attempting to position cursor at:",
                cursorPosition
              );

              // Check if content was actually inserted by comparing before/after text
              const contentAfterInsertion = element.textContent || "";
              const wasInserted =
                contentAfterInsertion.length > contentBeforeInsertion.length;

              console.log("[LoadFast] Content after insertion:", {
                length: contentAfterInsertion.length,
                excerpt: contentAfterInsertion.substring(0, 50),
                textChanged: contentAfterInsertion !== contentBeforeInsertion,
                lengthDifference:
                  contentAfterInsertion.length - contentBeforeInsertion.length,
              });

              if (wasInserted) {
                // If content was inserted, position cursor at calculated position
                this.positionCursorAfterInsertion(
                  element,
                  cursorPosition,
                  true
                );
                console.log(
                  "[LoadFast] Positioned cursor after rich text insertion at:",
                  cursorPosition
                );
              } else {
                // If content hasn't changed, something went wrong, try to just focus the element
                element.focus();
                console.log(
                  "[LoadFast] No visible insertion, just focused element"
                );
              }
            } catch (cursorError) {
              console.error(
                "[LoadFast] Error positioning cursor:",
                cursorError
              );
              // Try one more time with a longer delay as a fallback
              setTimeout(() => {
                try {
                  element.focus();
                  const selection = window.getSelection();
                  if (selection) {
                    selection.collapseToEnd();
                  }
                } catch (e) {
                  // Final fallback: just focus
                  element.focus();
                }
              }, 200);
            }
          }, 100);
        }

        console.log("[LoadFast] Clipboard insertion complete");
        return { success: true, method: "reddit-clipboard" };
      } catch (clipboardError) {
        console.error("[LoadFast] Clipboard insertion failed:", clipboardError);

        // Fallback to using a simpler insertText approach if clipboard fails
        const plainText = this.convertHtmlToPlainText(processedHtml);
        document.execCommand("insertText", false, plainText);

        // If cursor marker was present, position cursor here too
        if (hasCursorMarker && cursorPosition >= 0) {
          setTimeout(() => {
            try {
              this.positionCursorAfterInsertion(element, cursorPosition, true);
            } catch (cursorError) {
              console.error(
                "[LoadFast] Error positioning cursor in fallback:",
                cursorError
              );
              // Just focus as last resort
              element.focus();
            }
          }, 100);
        }

        return { success: true, method: "reddit-fallback-insertText" };
      }
    } catch (error) {
      console.error("[LoadFast] Rich text insertion failed:", error);
      this.triggerBuffer = savedBuffer;
      return {
        success: false,
        method: "reddit-insertion-failed",
        error: error as Error,
      };
    }
  }

  /**
   * Determines if the active selection is in the first line of content
   * This helps identify the special case where trigger deletion needs different handling
   */
  private isFirstLineContent(element: HTMLElement): boolean {
    try {
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return false;

      const range = selection.getRangeAt(0);
      const startContainer = range.startContainer;

      // Check if we're in a chat environment
      const isChatElement =
        element.closest("#resizable") ||
        element.closest("[data-testid='reddit-chat-client']") ||
        element.tagName.toLowerCase() === "rs-app" ||
        element.tagName.toLowerCase().startsWith("rs-");

      // Don't apply special first-line handling to chat - it works fine
      if (isChatElement) {
        console.log(
          "[LoadFast] Detected chat element, using standard deletion"
        );
        return false;
      }

      // Check if this is a Reddit post editor (based on classes or parent element)
      const isRedditPostEditor =
        element.getAttribute("slot") === "rte" ||
        element.getAttribute("aria-label")?.includes("Post body text field") ||
        element.classList.contains("px-md") ||
        element.closest("shreddit-composer") !== null;

      if (isRedditPostEditor) {
        console.log(
          "[LoadFast] Detected Reddit post editor, likely first line content"
        );

        // For Reddit post editors, we'll consider empty or single line content as first line
        const content = element.textContent || "";
        // If no line breaks or very little content, treat as first line
        if (!content.includes("\n") || content.length < 50) {
          return true;
        }
      }

      // Check if there are any paragraph elements (<p>) in the editor
      const paragraphs = element.querySelectorAll("p");

      // If no explicit paragraphs are found, or selection is directly in the container
      if (paragraphs.length === 0 || startContainer === element) {
        return true;
      }

      // If the start container is text node and its parent is the contentEditable element itself
      if (
        startContainer.nodeType === Node.TEXT_NODE &&
        startContainer.parentElement === element
      ) {
        return true;
      }

      // If we're in the first paragraph
      if (
        startContainer.nodeType === Node.TEXT_NODE &&
        paragraphs.length > 0 &&
        (startContainer === paragraphs[0].firstChild ||
          startContainer.parentElement === paragraphs[0])
      ) {
        // Check if this is the only content or first content node
        const textContent = element.textContent || "";
        const cursorPos = range.startOffset;
        const contentBeforeCursor = textContent.substring(0, cursorPos);

        // If no line breaks before cursor, it's first line content
        return !contentBeforeCursor.includes("\n");
      }

      return false;
    } catch (error) {
      console.error("[LoadFast] Error checking if first line:", error);
      return false; // Default to false to use standard deletion method
    }
  }

  private async tryTitleFieldInsertion(
    element: HTMLTextAreaElement,
    text: string
  ): Promise<InsertionResult> {
    const savedTriggerBuffer = this.triggerBuffer;
    try {
      console.log("[LoadFast] Starting tryTitleFieldInsertion", {
        elementType: element.tagName,
        elementName: element.name,
        elementId: element.id,
        elementClass: element.className,
        hasBuffer: !!this.triggerBuffer,
        bufferContent: this.triggerBuffer,
        textToInsert: text,
      });

      // Check if text is HTML and needs conversion
      const isHtml = /<[a-z][\s\S]*>/i.test(text);
      let processedText = text;

      if (isHtml) {
        processedText = this.convertHtmlToPlainText(text);
        console.log(
          "[LoadFast] Converted HTML to plain text for title field:",
          processedText
        );
      }

      // Check if this is multi-line content
      const isMultiLine =
        processedText.includes("\r\n") || processedText.includes("\n");
      console.log("[LoadFast] Title content has multiple lines:", isMultiLine);

      // Focus the element first to ensure it's active
      element.focus();
      await new Promise((resolve) => setTimeout(resolve, 10));

      // Get the current selection start and end
      const selectionStart = element.selectionStart || 0;
      const selectionEnd = element.selectionEnd || 0;

      console.log("[LoadFast] Title field selection:", {
        selectionStart,
        selectionEnd,
        value: element.value,
        valueLength: element.value.length,
      });

      // Calculate the position to delete the trigger from
      let startPos = selectionStart;
      if (this.triggerBuffer) {
        startPos = Math.max(0, selectionStart - this.triggerBuffer.length);
      }

      // Get the current value
      const currentValue = element.value;

      // For multi-line content in title fields, we need to handle newlines appropriately
      // Reddit title fields typically don't support true multi-line, so we replace newlines with spaces
      if (isMultiLine) {
        processedText = processedText.replace(/\r?\n/g, " ");
      }

      // Create the new value by removing the trigger and inserting the new text
      const newValue =
        currentValue.substring(0, startPos) +
        processedText +
        currentValue.substring(selectionEnd);

      console.log("[LoadFast] Updating title field value:", {
        oldValue: currentValue,
        newValue: newValue,
        startPos,
        endPos: selectionEnd,
        triggerLength: this.triggerBuffer.length,
      });

      // Set the new value
      element.value = newValue;

      // Dispatch input event to ensure React state is updated
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));

      // Set the new cursor position after the inserted text
      const newPosition = startPos + processedText.length;
      element.setSelectionRange(newPosition, newPosition);

      // Reset the trigger buffer
      this.triggerBuffer = "";

      // Focus the element again to ensure the cursor is visible
      element.focus();

      console.log("[LoadFast] Title field insertion complete");
      return { success: true, method: "reddit-title-field" };
    } catch (error) {
      console.error("[LoadFast] Title field insertion failed:", error);
      this.triggerBuffer = savedTriggerBuffer;
      return {
        success: false,
        method: "reddit-title-field",
        error: error as Error,
      };
    }
  }

  private async tryInputFieldInsertion(
    element: HTMLInputElement,
    text: string
  ): Promise<InsertionResult> {
    const savedTriggerBuffer = this.triggerBuffer;
    try {
      console.log("[LoadFast] Starting tryInputFieldInsertion", {
        elementType: element.tagName,
        elementName: element.name,
        elementId: element.id,
        elementClass: element.className,
        hasBuffer: !!this.triggerBuffer,
        bufferContent: this.triggerBuffer,
        textToInsert: text,
      });

      // Focus the element first to ensure it's active
      element.focus();
      await new Promise((resolve) => setTimeout(resolve, 10));

      // Get the current selection start and end
      const selectionStart = element.selectionStart || 0;
      const selectionEnd = element.selectionEnd || 0;

      console.log("[LoadFast] Input field selection:", {
        selectionStart,
        selectionEnd,
        value: element.value,
        valueLength: element.value.length,
      });

      // Calculate the position to delete the trigger from
      let startPos = selectionStart;
      if (this.triggerBuffer) {
        startPos = Math.max(0, selectionStart - this.triggerBuffer.length);
      }

      // Get the current value
      const currentValue = element.value;

      // Create the new value by removing the trigger and inserting the new text
      const newValue =
        currentValue.substring(0, startPos) +
        text +
        currentValue.substring(selectionEnd);

      console.log("[LoadFast] Updating input field value:", {
        oldValue: currentValue,
        newValue: newValue,
        startPos,
        endPos: selectionEnd,
        triggerLength: this.triggerBuffer.length,
      });

      // Set the new value
      element.value = newValue;

      // Dispatch input event to ensure React state is updated
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));

      // Remove the execCommand backup as it causes duplicate insertion
      // Set the new cursor position after the inserted text
      const newPosition = startPos + text.length;
      element.setSelectionRange(newPosition, newPosition);

      // Reset the trigger buffer
      this.triggerBuffer = "";

      // Focus the element again to ensure the cursor is visible
      element.focus();

      console.log("[LoadFast] Input field insertion complete");
      return { success: true, method: "reddit-input-field" };
    } catch (error) {
      console.error("[LoadFast] Input field insertion failed:", error);
      this.triggerBuffer = savedTriggerBuffer;
      return {
        success: false,
        method: "reddit-input-field",
        error: error as Error,
      };
    }
  }

  public cleanup(): void {
    // Clean up any observers
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    // Remove event listeners
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown, true);
    }
    // document.removeEventListener("input", this.boundHandleInput, true);

    // Remove data-handler attribute
    if (document.documentElement.getAttribute("data-handler") === "reddit") {
      document.documentElement.removeAttribute("data-handler");
    }

    this.triggerBuffer = "";
    this.isProcessing = false;
    this._isInitialized = false;
    RedditHandler.instance = null;
    super.cleanup();
  }

  private findInputInShadow(element: HTMLElement): HTMLElement | null {
    console.log("[LoadFast] Starting shadow DOM traversal from:", {
      element: element.tagName,
      className: element.className,
    });

    // First try to find specific rs-message-composer which is the actual chat input
    const rsApp = element.closest("rs-app");
    if (rsApp) {
      // Look for the specific chat composer components
      // First try direct query in light DOM
      const composer = rsApp.querySelector(
        "rs-message-composer, rs-message-input, rs-thread-view composer"
      );
      if (composer) {
        console.log("[LoadFast] Found rs-message-composer directly:", composer);

        // Check if it has a shadow root
        if (composer.shadowRoot) {
          // Look for textarea inside composer's shadow DOM
          const composerTextarea =
            composer.shadowRoot.querySelector("textarea");
          if (composerTextarea) {
            console.log(
              "[LoadFast] Found textarea inside rs-message-composer:",
              composerTextarea
            );
            return composerTextarea as HTMLElement;
          }
        }

        // If we found the composer but no textarea in shadow root,
        // the composer itself might be the input element we want
        return composer as HTMLElement;
      }

      // If no direct query, look through all shadow roots
      const deepTraverseShadow = (root: HTMLElement): HTMLElement | null => {
        // Check for message composer
        if (
          root.tagName?.toLowerCase() === "rs-message-composer" ||
          root.tagName?.toLowerCase() === "rs-message-input"
        ) {
          // Check if it has a textarea within its shadow DOM
          if (root.shadowRoot) {
            const textarea = root.shadowRoot.querySelector("textarea");
            if (textarea) {
              console.log(
                "[LoadFast] Found textarea inside composer shadow DOM:",
                textarea
              );
              return textarea as HTMLElement;
            }
          }
          // Return the composer itself as fallback
          return root;
        }

        // Look for textarea directly in this element's shadow root
        if (root.shadowRoot) {
          const textarea = root.shadowRoot.querySelector(
            "textarea:not([hidden]):not(.faceplate-internal-input)"
          );
          if (textarea) {
            console.log("[LoadFast] Found textarea in shadow DOM:", textarea);
            return textarea as HTMLElement;
          }

          // If no textarea, look through all shadow root's children
          const children = Array.from(root.shadowRoot.children);
          for (const child of children) {
            if (child instanceof HTMLElement) {
              const result = deepTraverseShadow(child);
              if (result) return result;
            }
          }
        }

        // Look through light DOM children
        const children = Array.from(root.children);
        for (const child of children) {
          if (child instanceof HTMLElement) {
            const result = deepTraverseShadow(child);
            if (result) return result;
          }
        }

        return null;
      };

      const result = deepTraverseShadow(rsApp as HTMLElement);
      if (result) {
        console.log(
          "[LoadFast] Found input element through deep traversal:",
          result
        );
        return result;
      }
    }

    // The original traversal as fallback
    const traverseShadow = (node: Node): HTMLElement | null => {
      if (node instanceof HTMLElement) {
        // Skip hidden inputs and internal elements
        if (
          (node instanceof HTMLInputElement ||
            node instanceof HTMLTextAreaElement) &&
          !node.className?.includes("internal") &&
          !node.hidden &&
          node.style?.display !== "none"
        ) {
          console.log("[LoadFast] Found valid input:", node);
          return node;
        }

        // Check shadow root
        if (node.shadowRoot) {
          // Skip looking for internal inputs
          const shadowInput = node.shadowRoot.querySelector(
            "textarea:not(.faceplate-internal-input):not([hidden]), input:not(.faceplate-internal-input):not([hidden]), [contenteditable='true']"
          );
          if (shadowInput instanceof HTMLElement) {
            console.log("[LoadFast] Found input in shadow root:", shadowInput);
            return shadowInput;
          }

          // Recursively search shadow DOM
          for (const child of Array.from(node.shadowRoot.children)) {
            const found = traverseShadow(child);
            if (found) return found;
          }
        }

        // Check regular children
        for (const child of Array.from(node.children)) {
          const found = traverseShadow(child);
          if (found) return found;
        }
      }
      return null;
    };

    return traverseShadow(element);
  }

  private async tryCustomElementInsertion(
    element: HTMLElement,
    text: string
  ): Promise<InsertionResult> {
    const savedTriggerBuffer = this.triggerBuffer;
    try {
      console.log("[LoadFast] Starting tryCustomElementInsertion:", {
        elementType: element.tagName,
        text: text,
      });

      // First try dispatching a custom event that the Reddit chat component might listen for
      const inputEvent = new CustomEvent("input-text", {
        bubbles: true,
        composed: true, // This allows the event to cross shadow DOM boundaries
        detail: { text: text, replace: true },
      });

      element.dispatchEvent(inputEvent);

      // Check if the element has a public API method to set text
      if (typeof (element as any).setValue === "function") {
        (element as any).setValue(text);
      } else if (typeof (element as any).setText === "function") {
        (element as any).setText(text);
      } else if (typeof (element as any).setInput === "function") {
        (element as any).setInput(text);
      }

      // Try to find textarea in shadow DOM and set value directly
      if (element.shadowRoot) {
        const textarea = element.shadowRoot.querySelector("textarea");
        if (textarea instanceof HTMLTextAreaElement) {
          textarea.value = text;
          textarea.dispatchEvent(new Event("input", { bubbles: true }));
          textarea.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }

      this.triggerBuffer = "";
      console.log("[LoadFast] Custom element insertion complete");
      return { success: true, method: "reddit-chat-custom" };
    } catch (error) {
      console.error("[LoadFast] Custom element insertion failed:", error);
      this.triggerBuffer = savedTriggerBuffer;
      return {
        success: false,
        method: "reddit-chat-custom",
        error: error as Error,
      };
    }
  }

  private async tryChatFieldInsertion(
    element: HTMLTextAreaElement | HTMLInputElement,
    text: string
  ): Promise<InsertionResult> {
    const savedTriggerBuffer = this.triggerBuffer;
    try {
      console.log("[LoadFast] Starting tryChatFieldInsertion", {
        elementType: element.tagName,
        elementId: element.id,
        elementClass: element.className,
        elementName: element.name || "unnamed",
        hasBuffer: !!this.triggerBuffer,
        bufferContent: this.triggerBuffer,
        textToInsert: text,
      });

      // Check if text is HTML and needs conversion
      const isHtml = /<[a-z][\s\S]*>/i.test(text);
      let processedText = text;

      // Track if we have a cursor marker and its position
      const hasCursorMarker = text.includes("{cursor}");
      let cursorMarkerPosition = -1;

      if (isHtml) {
        // The convertHtmlToPlainText method will track cursor position if present
        // and store it in this._lastCursorMarkerPosition
        processedText = this.convertHtmlToPlainText(text);

        // Check if we have cursor marker data from HTML processing
        if (
          hasCursorMarker &&
          (this as any)._lastCursorMarkerPosition !== undefined
        ) {
          cursorMarkerPosition = (this as any)._lastCursorMarkerPosition;
          console.log(
            "[LoadFast] Using cursor position from HTML processing:",
            cursorMarkerPosition
          );
        }

        console.log(
          "[LoadFast] Converted HTML to plain text for chat field:",
          processedText
        );
      } else {
        // For plain text, just find the cursor position directly
        if (hasCursorMarker) {
          cursorMarkerPosition = processedText.indexOf("{cursor}");
          // Remove the cursor marker from the text
          processedText = processedText.replace("{cursor}", "");
        }
      }

      // Check if this is multi-line content
      const isMultiLine =
        processedText.includes("\r\n") || processedText.includes("\n");
      console.log("[LoadFast] Chat content has multiple lines:", isMultiLine);

      // Focus the element first to ensure it's active
      element.focus();
      await new Promise((resolve) => setTimeout(resolve, 10));

      // Get the current selection and value
      const selectionStart = element.selectionStart || 0;
      const currentValue = element.value;

      // Calculate trigger position - we'll only remove the trigger, not the whole content
      let triggerStartPosition = selectionStart;
      if (this.triggerBuffer) {
        triggerStartPosition = Math.max(
          0,
          selectionStart - this.triggerBuffer.length
        );
      }

      // Create a new value by removing just the trigger text
      const newValueBeforeTrigger = currentValue.substring(
        0,
        triggerStartPosition
      );
      const newValueAfterTrigger = currentValue.substring(selectionStart);

      // Check if there's a space before our insertion point and ensure we preserve it
      const hasSpaceBeforeInsertion = newValueBeforeTrigger.endsWith(" ");
      // Check if there's a space after our insertion point and ensure we preserve it
      const hasSpaceAfterInsertion = newValueAfterTrigger.startsWith(" ");

      console.log("[LoadFast] Chat insertion space analysis:", {
        hasSpaceBeforeInsertion,
        hasSpaceAfterInsertion,
        beforeTriggerEndsWith: newValueBeforeTrigger.slice(-1),
        afterTriggerStartsWith: newValueAfterTrigger.slice(0, 1),
      });

      try {
        // Prepare the lines from the processed text
        const lines = isMultiLine
          ? processedText.split(/\r?\n/)
          : [processedText.trim()];

        console.log("[LoadFast] Chat message lines:", lines);

        // Build the new value preserving existing content and adding new content
        let newValue = newValueBeforeTrigger;

        // Handle space before insertion
        if (
          !hasSpaceBeforeInsertion &&
          newValueBeforeTrigger.length > 0 &&
          lines[0].length > 0 &&
          !lines[0].startsWith(" ")
        ) {
          newValue += " ";
        }

        // For textareas, keep original line breaks to maintain proper rendering
        // Insert the content and track where cursor should be
        let insertedTextLength = 0;
        let cursorOffsetInInsertedText = -1;

        for (let i = 0; i < lines.length; i++) {
          if (i > 0) {
            newValue += "\n"; // Use proper newline for textarea
            insertedTextLength += 1;
          }

          // If we have a cursor marker position and it falls within this line
          if (hasCursorMarker && cursorMarkerPosition >= 0) {
            const lineStart = lines
              .slice(0, i)
              .reduce((acc, line) => acc + line.length + 1, 0);
            const lineEnd = lineStart + lines[i].length;

            if (
              cursorMarkerPosition >= lineStart &&
              cursorMarkerPosition <= lineEnd
            ) {
              // Calculate cursor position within this line
              const posInLine = cursorMarkerPosition - lineStart;

              // Add content before cursor
              newValue += lines[i].substring(0, posInLine);
              insertedTextLength += posInLine;

              // Mark this as cursor position in the entire inserted text
              cursorOffsetInInsertedText = insertedTextLength;

              // Add content after cursor
              newValue += lines[i].substring(posInLine);
              insertedTextLength += lines[i].length - posInLine;

              // Skip to next line since we've handled this one
              continue;
            }
          }

          // Normal line without cursor marker
          newValue += lines[i];
          insertedTextLength += lines[i].length;
        }

        // Handle space after insertion
        if (
          !hasSpaceAfterInsertion &&
          lines[lines.length - 1].length > 0 &&
          !lines[lines.length - 1].endsWith(" ") &&
          newValueAfterTrigger.length > 0 &&
          !newValueAfterTrigger.startsWith(" ")
        ) {
          newValue += " ";
          insertedTextLength += 1;
        }

        // Add content that was after the cursor
        newValue += newValueAfterTrigger;

        // Calculate the cursor position
        let newCursorPosition = triggerStartPosition;

        // Add space before if needed
        if (
          !hasSpaceBeforeInsertion &&
          newValueBeforeTrigger.length > 0 &&
          lines[0].length > 0 &&
          !lines[0].startsWith(" ")
        ) {
          newCursorPosition += 1;
        }

        // If we have a cursor marker position, use it
        if (hasCursorMarker && cursorOffsetInInsertedText >= 0) {
          // Position at trigger start + any space before + offset within inserted text
          newCursorPosition += cursorOffsetInInsertedText;
        } else {
          // Otherwise position at end of inserted text
          newCursorPosition += insertedTextLength;
        }

        // Set the new value
        element.value = newValue;

        // Ensure the cursor is positioned correctly after setting value
        if (element.setSelectionRange) {
          element.setSelectionRange(newCursorPosition, newCursorPosition);
        }

        // Dispatch input event for React/Lit state updates
        element.dispatchEvent(
          new Event("input", { bubbles: true, composed: true })
        );

        console.log("[LoadFast] Chat message final content:", {
          originalValue: currentValue,
          newValue,
          triggerRemoved: this.triggerBuffer,
          triggerStartPosition,
          cursorPosition: newCursorPosition,
          hasCursorMarker,
          cursorMarkerPosition,
          lines: lines.length,
        });

        console.log("[LoadFast] Chat cursor positioned at:", newCursorPosition);
      } catch (error) {
        console.error("[LoadFast] Error handling chat insertion:", error);

        // Fallback: just append to the value
        try {
          // Simple fallback approach
          element.value =
            newValueBeforeTrigger + processedText + newValueAfterTrigger;

          // Position cursor at end of insertion
          const fallbackPosition = triggerStartPosition + processedText.length;
          if (element.setSelectionRange) {
            element.setSelectionRange(fallbackPosition, fallbackPosition);
          }

          // Dispatch input event
          element.dispatchEvent(
            new Event("input", { bubbles: true, composed: true })
          );

          console.log("[LoadFast] Fallback chat insertion succeeded");
        } catch (fallbackError) {
          console.error(
            "[LoadFast] Fallback chat insertion failed:",
            fallbackError
          );
          return {
            success: false,
            method: "reddit-chat-field",
            error: new Error("Failed to handle chat insertion: " + error),
          };
        }
      }

      console.log("[LoadFast] Chat field insertion complete");
      return { success: true, method: "reddit-chat-field" };
    } catch (error: any) {
      console.error("[LoadFast] Error in chat field insertion:", error);
      this.triggerBuffer = savedTriggerBuffer;
      return {
        success: false,
        method: "reddit-chat-field",
        error: new Error("Error: " + (error?.message || String(error))),
      };
    }
  }

  /**
   * Converts HTML content to plain text while preserving formatting
   * Enhanced to better handle spaces between paragraphs for chat
   */
  private convertHtmlToPlainText(html: string): string {
    // Check if we need to handle cursor marker
    const hasCursorMarker = html.includes("{cursor}");
    let cursorMarkerPosition = -1;

    // Create a temporary div to hold the HTML
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = html;

    // If we have a cursor marker, track its position
    if (hasCursorMarker) {
      // Create a special marker element that we can find later
      const cursorSpan = document.createElement("span");
      cursorSpan.id = "cursor-position-marker";
      cursorSpan.setAttribute("data-cursor", "true");

      // Replace the cursor marker with our special span
      tempDiv.innerHTML = tempDiv.innerHTML.replace(
        "{cursor}",
        `<span id="cursor-position-marker" data-cursor="true"></span>`
      );
    }

    // Process the content with proper line breaks
    const processContent = (
      node: Node,
      isLastNode: boolean = false,
      cursorTracker: { position: number; found: boolean } = {
        position: 0,
        found: false,
      }
    ): { text: string; cursorPos: number } => {
      // Check if this is our cursor marker
      if (
        node.nodeType === Node.ELEMENT_NODE &&
        (node as Element).getAttribute("data-cursor") === "true"
      ) {
        cursorTracker.found = true;
        return { text: "", cursorPos: cursorTracker.position };
      }

      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || "";
        // Update cursor position tracker
        if (!cursorTracker.found) {
          cursorTracker.position += text.length;
        }
        return { text, cursorPos: -1 };
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        const tagName = el.tagName.toLowerCase();
        const childNodes = Array.from(el.childNodes);
        let result = "";
        let cursorPos = -1;

        // Handle different tags
        if (tagName === "p") {
          // Process each child, marking the last one
          for (let i = 0; i < childNodes.length; i++) {
            const processed = processContent(
              childNodes[i],
              i === childNodes.length - 1,
              cursorTracker
            );

            result += processed.text;
            if (processed.cursorPos >= 0) {
              cursorPos = processed.cursorPos;
            }
          }

          // Preserve trailing spaces in paragraphs
          if (!isLastNode) {
            // For non-last paragraphs, make sure we end with a newline
            if (!result.endsWith("\n")) {
              // Add a newline but preserve any spaces at the end
              const endsWithSpaces = result.match(/\s+$/);
              if (endsWithSpaces) {
                // Keep the spaces and add a newline
                result = result.trimEnd() + " \n";
                // If cursor was at the end, adjust
                if (cursorTracker.found && cursorPos === result.length - 2) {
                  cursorPos = result.length - 2; // Position before newline, after space
                }
              } else {
                result += "\n";
              }
            }
          }

          return { text: result, cursorPos };
        } else if (tagName === "div") {
          // Handle div similar to paragraph
          for (let i = 0; i < childNodes.length; i++) {
            const processed = processContent(
              childNodes[i],
              i === childNodes.length - 1,
              cursorTracker
            );

            result += processed.text;
            if (processed.cursorPos >= 0) {
              cursorPos = processed.cursorPos;
            }
          }

          // Preserve trailing spaces
          if (!isLastNode && !result.endsWith("\n")) {
            const endsWithSpaces = result.match(/\s+$/);
            if (endsWithSpaces) {
              result = result.trimEnd() + " \n";
              // If cursor was at the end, adjust
              if (cursorTracker.found && cursorPos === result.length - 2) {
                cursorPos = result.length - 2; // Position before newline, after space
              }
            } else {
              result += "\n";
            }
          }

          return { text: result, cursorPos };
        } else if (tagName === "br") {
          // If cursor tracker hasn't found cursor yet, add newline length
          if (!cursorTracker.found) {
            cursorTracker.position += 1;
          }
          return { text: "\n", cursorPos: -1 };
        } else if (tagName === "li") {
          // Process list items with bullet points
          result = "• ";
          // Update cursor position for bullet point prefix
          if (!cursorTracker.found) {
            cursorTracker.position += 2;
          }

          for (let i = 0; i < childNodes.length; i++) {
            const processed = processContent(
              childNodes[i],
              i === childNodes.length - 1,
              cursorTracker
            );

            result += processed.text;
            if (processed.cursorPos >= 0) {
              cursorPos = processed.cursorPos;
            }
          }

          // Add newline after list item
          result += "\n";
          return { text: result, cursorPos };
        } else {
          // Default handling for other elements
          for (let i = 0; i < childNodes.length; i++) {
            const processed = processContent(
              childNodes[i],
              i === childNodes.length - 1,
              cursorTracker
            );

            result += processed.text;
            if (processed.cursorPos >= 0) {
              cursorPos = processed.cursorPos;
            }
          }
          return { text: result, cursorPos };
        }
      }

      return { text: "", cursorPos: -1 };
    };

    // Process the entire content and track cursor position
    const tracker = { position: 0, found: false };
    const processed = processContent(tempDiv, true, tracker);
    let plainText = processed.text;

    // Store the cursor position for later use
    if (hasCursorMarker) {
      cursorMarkerPosition =
        processed.cursorPos >= 0 ? processed.cursorPos : tracker.position;

      // Store this position in a property for the handler to access
      (this as any)._lastCursorMarkerPosition = cursorMarkerPosition;

      console.log("[LoadFast] Tracked cursor position in plain text:", {
        position: cursorMarkerPosition,
        textLength: plainText.length,
      });
    }

    // Ensure proper spacing between paragraphs - use single newlines for chat
    plainText = plainText.replace(/\n\n\n+/g, "\n\n");

    // Convert any remaining \r\n to \n for consistent newlines
    plainText = plainText.replace(/\r\n/g, "\n");

    // Preserve any trailing space at the end of the content
    if (html.endsWith(" ") || html.endsWith("&nbsp;")) {
      if (!plainText.endsWith(" ")) {
        plainText += " ";
      }
    }

    return plainText;
  }

  /**
   * Override the positionCursorAfterInsertion method from BaseHandler
   * to use our specialized Reddit-specific positioning logic
   */
  protected override positionCursorAfterInsertion(
    element: HTMLElement,
    cursorPosition: number,
    isContentEditable: boolean = false
  ): void {
    if (cursorPosition < 0) return;

    try {
      console.log("[LoadFast] Positioning cursor in element:", {
        isProseMirror: !!(element as any).__prosemirror,
        element: element.tagName,
        className: element.className,
        markerPosition: cursorPosition,
      });

      // Focus the element first
      element.focus();

      // For input/textarea elements, use the standard approach
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        // For input/textarea, simply set selectionStart and selectionEnd
        element.selectionStart = cursorPosition;
        element.selectionEnd = cursorPosition;

        // Dispatch input event to notify of cursor change
        element.dispatchEvent(new Event("input", { bubbles: true }));
        return;
      }

      // Check if this is a chat element
      const isChatElement =
        element.closest("#resizable") ||
        element.closest("[data-testid='reddit-chat-client']") ||
        element.tagName.toLowerCase() === "rs-app" ||
        element.tagName.toLowerCase().startsWith("rs-");

      // For chat elements, use our enhanced chat cursor positioning
      if (isChatElement) {
        console.log(
          "[LoadFast] Using enhanced cursor positioning for Reddit chat"
        );

        // Check if the chat element is contentEditable
        const isChatContentEditable =
          element.isContentEditable ||
          (element.hasAttribute("contenteditable") &&
            element.getAttribute("contenteditable") !== "false");

        // First try to find the actual editable element within chat
        const chatEditableEl = this.findChatEditableElement(element);

        if (chatEditableEl) {
          console.log("[LoadFast] Found chat editable element:", {
            tagName: chatEditableEl.tagName,
            className: chatEditableEl.className,
            isContentEditable: chatEditableEl.isContentEditable,
          });

          // If it's a textarea or input, use standard approach
          if (
            chatEditableEl instanceof HTMLTextAreaElement ||
            chatEditableEl instanceof HTMLInputElement
          ) {
            chatEditableEl.selectionStart = cursorPosition;
            chatEditableEl.selectionEnd = cursorPosition;
            chatEditableEl.dispatchEvent(new Event("input", { bubbles: true }));
            return;
          }

          // If it's contentEditable, use our specialized handling with paragraph detection
          if (chatEditableEl.isContentEditable) {
            // Check for paragraph structure in chat message
            const hasParagraphs =
              chatEditableEl.querySelectorAll("p, div, br").length > 1;
            const textContent = chatEditableEl.textContent || "";
            const hasTrailingSpaces = /\s+\n|\n\s+|\s+$/.test(textContent);

            console.log("[LoadFast] Chat content analysis:", {
              hasParagraphs,
              hasTrailingSpaces,
              divCount: chatEditableEl.querySelectorAll("div").length,
              brCount: chatEditableEl.querySelectorAll("br").length,
              textLength: textContent.length,
              targetPosition: cursorPosition,
            });

            // For multi-line chat, normalize the cursor position
            let normalizedPosition = cursorPosition;
            if (hasParagraphs) {
              normalizedPosition = this.normalizeCursorPosition(
                chatEditableEl,
                cursorPosition
              );

              if (normalizedPosition !== cursorPosition) {
                console.log("[LoadFast] Chat cursor position normalized:", {
                  original: cursorPosition,
                  normalized: normalizedPosition,
                });
              }
            }

            // Position the cursor with our enhanced positioning logic
            const selection = window.getSelection();
            if (selection) {
              this.positionCursorWithRetries(
                chatEditableEl,
                normalizedPosition,
                selection,
                0
              );
              return;
            }
          }
        }

        // Fallback to base implementation if our specialized handling didn't work
        console.log(
          "[LoadFast] Falling back to base cursor positioning for chat"
        );
        super.positionCursorAfterInsertion(
          element,
          cursorPosition,
          isContentEditable
        );
        return;
      }

      // For contentEditable elements (most Reddit editors), use our specialized method
      if (isContentEditable || element.isContentEditable) {
        console.log("[LoadFast] Using specialized Reddit cursor positioning");

        // Check for paragraph structure
        const hasParagraphs = element.querySelectorAll("p").length > 1;
        const textContent = element.textContent || "";
        const hasTrailingSpaces = /\s+\n|\n\s+/.test(textContent);

        console.log("[LoadFast] Content analysis:", {
          hasParagraphs,
          hasTrailingSpaces,
          paragraphCount: element.querySelectorAll("p").length,
          textLength: textContent.length,
          targetPosition: cursorPosition,
        });

        // Normalize the cursor position for multi-paragraph content
        // This ensures consistent behavior between single and multi-line snippets
        const normalizedPosition = this.normalizeCursorPosition(
          element,
          cursorPosition
        );

        if (normalizedPosition !== cursorPosition) {
          console.log("[LoadFast] Cursor position normalized:", {
            original: cursorPosition,
            normalized: normalizedPosition,
          });
        }

        // Get the selection
        const selection = window.getSelection();
        if (!selection) {
          console.error(
            "[LoadFast] No selection available for cursor positioning"
          );
          return;
        }

        // Position cursor with retries
        this.positionCursorWithRetries(
          element,
          normalizedPosition,
          selection,
          0
        );
      }
    } catch (error) {
      console.error("[LoadFast] Error in Reddit cursor positioning:", error);
      // Try the base implementation as fallback
      try {
        super.positionCursorAfterInsertion(
          element,
          cursorPosition,
          isContentEditable
        );
      } catch (fallbackError) {
        console.error(
          "[LoadFast] Fallback cursor positioning also failed:",
          fallbackError
        );
        // Last resort - just try to focus the element
        try {
          element.focus();
          // Create a simple selection at the beginning of the element
          const selection = window.getSelection();
          if (selection) {
            selection.removeAllRanges();
            const range = document.createRange();
            if (element.firstChild) {
              range.setStart(element.firstChild, 0);
              range.collapse(true);
              selection.addRange(range);
            }
          }
        } catch (e) {
          // At this point we've tried everything - just log the failure
          console.error("[LoadFast] All cursor positioning attempts failed");
        }
      }
    }
  }

  /**
   * Specialized method to find the actual editable element within Reddit chat
   */
  private findChatEditableElement(element: HTMLElement): HTMLElement | null {
    // First, check if the element itself is the editable element
    if (
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLInputElement ||
      element.isContentEditable
    ) {
      return element;
    }

    // Look for common chat textareas first
    let editableEl = element.querySelector(
      'textarea[name="message"]'
    ) as HTMLElement;
    if (editableEl) return editableEl;

    // Look for rs-message-input shadow DOM components
    const messageInput = element.querySelector(
      "rs-message-input, rs-message-composer"
    );
    if (messageInput && messageInput.shadowRoot) {
      const shadowTextarea = messageInput.shadowRoot.querySelector("textarea");
      if (shadowTextarea) return shadowTextarea as HTMLElement;

      const shadowContentEditable = messageInput.shadowRoot.querySelector(
        '[contenteditable="true"]'
      );
      if (shadowContentEditable) return shadowContentEditable as HTMLElement;
    }

    // Look for contentEditable divs
    editableEl = element.querySelector(
      '[contenteditable="true"]'
    ) as HTMLElement;
    if (editableEl) return editableEl;

    // Look for any textarea or input as fallback
    editableEl = element.querySelector(
      'textarea, input[type="text"]'
    ) as HTMLElement;
    if (editableEl) return editableEl;

    // If we've made it here, try to traverse shadow DOM
    return this.findInputInShadow(element);
  }

  /**
   * Helper method to position cursor with retry logic
   */
  private positionCursorWithRetries(
    element: HTMLElement,
    cursorPosition: number,
    selection: Selection,
    attempt: number,
    maxAttempts: number = 3
  ): void {
    try {
      // Clear existing selection
      selection.removeAllRanges();

      // Try different approaches based on retry attempt
      if (attempt === 0) {
        // First attempt - use our precise node finding approach
        const nodeInfo = this.getPositioningNodeAndOffset(
          element,
          cursorPosition
        );

        if (nodeInfo) {
          // Create a new range at the desired position
          const range = document.createRange();

          try {
            // Safely create the range based on node type
            if (nodeInfo.node.nodeType === Node.TEXT_NODE) {
              // For text nodes, make sure offset is within bounds
              const safeOffset = Math.min(
                nodeInfo.offset,
                (nodeInfo.node.textContent || "").length
              );
              range.setStart(nodeInfo.node, safeOffset);
              range.setEnd(nodeInfo.node, safeOffset);

              // Add additional debug info for multi-line content
              const parentElement = nodeInfo.node.parentElement;
              const isMultiParagraph = element.querySelectorAll("p").length > 1;
              const paragraphIndex =
                parentElement?.tagName.toLowerCase() === "p"
                  ? Array.from(element.querySelectorAll("p")).indexOf(
                      parentElement as HTMLParagraphElement
                    )
                  : -1;

              console.log("[LoadFast] Detailed cursor positioning info:", {
                isMultiParagraph,
                paragraphCount: element.querySelectorAll("p").length,
                paragraphIndex,
                targetPosition: cursorPosition,
                finalOffset: safeOffset,
                nodeContent:
                  nodeInfo.node.textContent?.substring(0, 20) + "...",
                parentElement: parentElement?.tagName,
              });
            } else if (nodeInfo.node.nodeType === Node.ELEMENT_NODE) {
              // For element nodes, ensure we're within child count
              const elem = nodeInfo.node as Element;
              const safeOffset = Math.min(
                nodeInfo.offset,
                elem.childNodes.length
              );
              range.setStart(nodeInfo.node, safeOffset);
              range.setEnd(nodeInfo.node, safeOffset);
            } else {
              // Fallback for other node types
              range.setStart(nodeInfo.node, 0);
              range.setEnd(nodeInfo.node, 0);
            }

            // Apply the range to the selection
            selection.addRange(range);

            // Ensure focus is still on the element
            element.focus();

            // Log success
            console.log("[LoadFast] Cursor positioned at node:", {
              nodeContent: nodeInfo.node.textContent?.substring(0, 20) + "...",
              nodeType: nodeInfo.node.nodeType,
              offset: nodeInfo.offset,
              safeOffset:
                nodeInfo.node.nodeType === Node.TEXT_NODE
                  ? Math.min(
                      nodeInfo.offset,
                      (nodeInfo.node.textContent || "").length
                    )
                  : nodeInfo.offset,
            });
          } catch (rangeError) {
            console.error("[LoadFast] Range creation error:", rangeError);
            // Try alternate approach
            if (attempt < maxAttempts - 1) {
              setTimeout(() => {
                this.positionCursorWithRetries(
                  element,
                  cursorPosition,
                  selection,
                  attempt + 1,
                  maxAttempts
                );
              }, 10);
              return;
            }
          }
        }
      } else if (attempt === 1) {
        // Second attempt - try a broader approach with paragraph navigation
        // This is particularly helpful for Reddit's multi-paragraph content
        const paragraphs = element.querySelectorAll("p");

        if (paragraphs.length > 0) {
          let targetParagraph: HTMLElement | null = null;
          let targetPosition = cursorPosition;
          let currentLength = 0;

          // Find the paragraph containing our position
          for (let i = 0; i < paragraphs.length; i++) {
            const para = paragraphs[i] as HTMLElement;
            const paraLength = para.textContent?.length || 0;

            // Account for paragraph breaks in cursor position calculation
            const nextPos =
              currentLength + paraLength + (i < paragraphs.length - 1 ? 1 : 0);

            if (currentLength <= cursorPosition && cursorPosition <= nextPos) {
              targetParagraph = para;

              // Adjust position to be relative to this paragraph
              targetPosition = cursorPosition - currentLength;

              // Ensure position is within paragraph text
              targetPosition = Math.min(targetPosition, paraLength);
              break;
            }

            currentLength = nextPos;
          }

          // If we found our paragraph, position within it
          if (targetParagraph) {
            try {
              console.log(
                "[LoadFast] Positioning in paragraph at relative position:",
                targetPosition
              );

              // Find text nodes in paragraph
              const textNodes: Node[] = [];
              const walker = document.createTreeWalker(
                targetParagraph,
                NodeFilter.SHOW_TEXT,
                null
              );

              while (walker.nextNode()) {
                textNodes.push(walker.currentNode);
              }

              if (textNodes.length > 0) {
                // Find the text node containing our position
                let currentPos = 0;
                let targetNode = textNodes[0];
                let targetOffset = 0;

                for (const node of textNodes) {
                  const nodeLength = node.textContent?.length || 0;
                  const nextPos = currentPos + nodeLength;

                  if (
                    currentPos <= targetPosition &&
                    targetPosition <= nextPos
                  ) {
                    targetNode = node;
                    targetOffset = targetPosition - currentPos;
                    break;
                  }

                  currentPos = nextPos;
                }

                // Set range at the best position
                const range = document.createRange();
                const safeOffset = Math.min(
                  targetOffset,
                  (targetNode.textContent || "").length
                );

                range.setStart(targetNode, safeOffset);
                range.setEnd(targetNode, safeOffset);
                selection.addRange(range);

                console.log(
                  "[LoadFast] Positioned in paragraph text node at offset:",
                  safeOffset
                );
              } else {
                // No text nodes, position at the beginning of paragraph
                const range = document.createRange();
                range.selectNodeContents(targetParagraph);
                range.collapse(true);
                selection.addRange(range);

                console.log(
                  "[LoadFast] Positioned at beginning of paragraph (no text nodes)"
                );
              }

              // Ensure focus
              element.focus();
              targetParagraph.focus();
            } catch (paraError) {
              console.error(
                "[LoadFast] Paragraph positioning error:",
                paraError
              );
              // Try next approach
              setTimeout(() => {
                this.positionCursorWithRetries(
                  element,
                  cursorPosition,
                  selection,
                  attempt + 1,
                  maxAttempts
                );
              }, 0);
              return;
            }
          } else {
            // No matching paragraph found, try with last paragraph
            try {
              const lastPara = paragraphs[paragraphs.length - 1] as HTMLElement;
              console.log("[LoadFast] Using last paragraph as fallback");

              const range = document.createRange();

              if (
                lastPara.firstChild &&
                lastPara.firstChild.nodeType === Node.TEXT_NODE
              ) {
                range.setStart(
                  lastPara.firstChild,
                  (lastPara.firstChild.textContent || "").length
                );
                range.setEnd(
                  lastPara.firstChild,
                  (lastPara.firstChild.textContent || "").length
                );
              } else {
                range.selectNodeContents(lastPara);
                range.collapse(false);
              }

              selection.addRange(range);
              element.focus();
              lastPara.focus();

              console.log("[LoadFast] Positioned at end of last paragraph");
            } catch (lastParaError) {
              console.error(
                "[LoadFast] Last paragraph positioning failed:",
                lastParaError
              );
              // Try next approach
              setTimeout(() => {
                this.positionCursorWithRetries(
                  element,
                  cursorPosition,
                  selection,
                  attempt + 1,
                  maxAttempts
                );
              }, 0);
              return;
            }
          }
        } else {
          // No paragraphs, fall back to simpler text node approach
          try {
            const textNodes: Node[] = [];
            const walker = document.createTreeWalker(
              element,
              NodeFilter.SHOW_TEXT,
              null
            );

            while (walker.nextNode()) {
              textNodes.push(walker.currentNode);
            }

            if (textNodes.length > 0) {
              // Try to find the best text node for our position
              let totalLength = 0;
              let targetNode = textNodes[0];
              let targetOffset = 0;

              for (const node of textNodes) {
                const nodeLength = node.textContent?.length || 0;
                const nextPos = totalLength + nodeLength;

                if (
                  totalLength <= cursorPosition &&
                  cursorPosition <= nextPos
                ) {
                  targetNode = node;
                  targetOffset = cursorPosition - totalLength;
                  break;
                }

                totalLength = nextPos;
              }

              // If we couldn't find the exact position, use the last text node
              if (
                targetOffset === 0 &&
                targetNode === textNodes[0] &&
                cursorPosition > 0
              ) {
                const lastNode = textNodes[textNodes.length - 1];
                targetNode = lastNode;
                targetOffset = lastNode.textContent?.length || 0;
              }

              const range = document.createRange();
              const safeOffset = Math.min(
                targetOffset,
                (targetNode.textContent || "").length
              );

              range.setStart(targetNode, safeOffset);
              range.setEnd(targetNode, safeOffset);
              selection.addRange(range);

              console.log("[LoadFast] Positioned cursor at text node:", {
                offset: safeOffset,
                nodeContent: targetNode.textContent,
              });
            } else {
              // No text nodes, try next approach
              throw new Error("No text nodes found");
            }
          } catch (textNodeError) {
            console.error(
              "[LoadFast] Text node positioning failed:",
              textNodeError
            );
            // Try next approach
            setTimeout(() => {
              this.positionCursorWithRetries(
                element,
                cursorPosition,
                selection,
                attempt + 1,
                maxAttempts
              );
            }, 0);
            return;
          }
        }
      } else {
        // Final attempt - most basic approach using element children
        try {
          // First try with first/last child if available
          if (element.childNodes.length > 0) {
            // Decide whether to position at beginning or end based on desired position
            const useEnd =
              cursorPosition > (element.textContent?.length || 0) / 2;
            const targetChild = useEnd ? element.lastChild : element.firstChild;

            if (targetChild) {
              const range = document.createRange();

              if (targetChild.nodeType === Node.TEXT_NODE) {
                const offset = useEnd
                  ? targetChild.textContent?.length || 0
                  : 0;
                range.setStart(targetChild, offset);
                range.setEnd(targetChild, offset);
              } else {
                range.selectNodeContents(targetChild);
                range.collapse(!useEnd); // collapse to start or end
              }

              selection.addRange(range);
              console.log(
                "[LoadFast] Positioned at",
                useEnd ? "end" : "start",
                "of element"
              );
            } else {
              throw new Error("No valid child found");
            }
          } else {
            // Element has no children, select the element itself
            const range = document.createRange();
            range.selectNodeContents(element);
            range.collapse(true);
            selection.addRange(range);
            console.log("[LoadFast] Positioned at empty element");
          }

          // Ensure focus
          element.focus();
          element.dispatchEvent(new Event("focus", { bubbles: true }));

          // Dispatch fake keyboard event to make cursor visible
          setTimeout(() => {
            try {
              // Make cursor appear with keyboard events
              element.dispatchEvent(
                new KeyboardEvent("keydown", {
                  key: "ArrowRight",
                  bubbles: true,
                  cancelable: true,
                })
              );

              setTimeout(() => {
                element.dispatchEvent(
                  new KeyboardEvent("keydown", {
                    key: "ArrowLeft",
                    bubbles: true,
                    cancelable: true,
                  })
                );
              }, 5);
            } catch (e) {
              // Ignore errors in these extra focus events
            }
          }, 5);
        } catch (basicError) {
          console.error(
            "[LoadFast] Basic cursor positioning failed:",
            basicError
          );
          // Last resort - just focus the element
          element.focus();
          console.log("[LoadFast] Final fallback: focused element only");
        }
      }
    } catch (error) {
      console.error(
        "[LoadFast] Error in cursor positioning attempt",
        attempt,
        ":",
        error
      );

      // Try next attempt if we haven't reached max
      if (attempt < maxAttempts - 1) {
        setTimeout(() => {
          this.positionCursorWithRetries(
            element,
            cursorPosition,
            selection,
            attempt + 1,
            maxAttempts
          );
        }, 50);
      } else {
        console.error("[LoadFast] All cursor positioning attempts failed");
      }
    }
  }

  /**
   * Override the processCursorInContent method to handle Reddit-specific formatting
   */
  protected override processCursorInContent(
    element: HTMLElement,
    content: string,
    options: { format: "html" | "plainText" } = { format: "plainText" }
  ): {
    processedText: string;
    hasCursorMarker: boolean;
    cursorPosition: number;
  } {
    try {
      const isHtml = options.format === "html";
      const cursorMarker = "{cursor}";

      // Check if content contains the cursor marker
      if (!content.includes(cursorMarker)) {
        // No cursor marker, return original content
        return {
          processedText: content,
          hasCursorMarker: false,
          cursorPosition: -1,
        };
      }

      console.log(
        "[LoadFast] Process cursor marker for",
        isHtml ? "HTML" : "plain text"
      );

      // Make temporary copy for position calculation
      const originalContent = content;

      // Create a copy to work with
      let processedContent = content;
      let spacePreserved = false;
      let spaceAfterPreserved = false;
      let hasTrailingSpace = false;

      let cursorPosition = -1;

      // For HTML, use improved paragraph-aware positioning
      if (isHtml) {
        // For HTML content that will be converted to plain text (like in chat),
        // we'll rely on the convertHtmlToPlainText method to handle cursor positioning
        // That method will store the position in this._lastCursorMarkerPosition

        // First, let's do our normal HTML processing
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = content;

        // Convert to plain text with marker to find accurate position
        const plainTextWithMarker = tempDiv.textContent || "";
        cursorPosition = plainTextWithMarker.indexOf(cursorMarker);

        // ... (existing code for paragraph handling) ...

        // Basic replacement without special handling for now
        processedContent = content.replace(cursorMarker, "");

        // Calculate special HTML position information
        let calculatedPosition = cursorPosition;

        // Adjust for trailing spaces at paragraph boundaries
        if (hasTrailingSpace) {
          const hasContentBeforeCursor = cursorPosition > 0;

          if (hasContentBeforeCursor) {
            // Find the paragraph containing the cursor
            const paraRegex = /<p[^>]*>(.*?){cursor}(.*?)<\/p>/g;
            const match = paraRegex.exec(content);

            if (match) {
              const contentBeforeCursor = match[1];
              console.log("[LoadFast] Positioning at end of paragraph:", {
                paragraphIndex: 2, // Placeholder value
                adjustedPosition: calculatedPosition,
                hasTrailingSpace,
                contentBeforeCursor,
              });
            }

            // Adjust cursor position to ensure it counts trailing space
            calculatedPosition = cursorPosition + (hasTrailingSpace ? 1 : 0);
          }
        }

        console.log("[LoadFast] HTML cursor position calculation:", {
          originalPosition: cursorPosition,
          calculatedPosition,
          hasTrailingSpace,
          spacePreserved,
          spaceAfterPreserved,
        });

        cursorPosition = calculatedPosition;

        // Store original position and HTML-specific data for later use
        (this as any)._originalHtmlCursorData = {
          position: cursorPosition,
          hasTrailingSpace,
          spacePreserved,
          spaceAfterPreserved,
        };
      } else {
        // For plain text, simple replacement and position calculation
        cursorPosition = content.indexOf(cursorMarker);
        processedContent = content.replace(cursorMarker, "");
      }

      // Return the processed content and cursor information
      console.log("[LoadFast] Processed text for cursor:", {
        hasCursorMarker: true,
        cursorPosition,
        originalLength: originalContent.length,
        processedLength: processedContent.length,
      });

      return {
        processedText: processedContent,
        hasCursorMarker: true,
        cursorPosition,
      };
    } catch (error) {
      console.error("[LoadFast] Error processing cursor in content:", error);
      return {
        processedText: content,
        hasCursorMarker: false,
        cursorPosition: -1,
      };
    }
  }

  /**
   * Helper method to normalize cursor positions across paragraph boundaries
   * This ensures consistent cursor behavior in both single and multi-line content
   */
  private normalizeCursorPosition(
    element: HTMLElement,
    rawPosition: number
  ): number {
    // If position is invalid or element has no paragraphs, return unchanged
    if (rawPosition < 0) return rawPosition;

    const paragraphs = element.querySelectorAll("p");
    if (paragraphs.length <= 1) return rawPosition;

    // For multi-paragraph content, we need to adjust the position
    console.log("[LoadFast] Normalizing cursor position across paragraphs:", {
      rawPosition,
      paragraphCount: paragraphs.length,
    });

    // Map all text nodes with their positions
    const textPositions: {
      node: Node;
      start: number;
      end: number;
      paragraphIndex: number;
      isLastInPara: boolean;
    }[] = [];

    let totalLength = 0;
    let paragraphBoundaries: number[] = [];

    // Build paragraph position map
    for (let i = 0; i < paragraphs.length; i++) {
      const para = paragraphs[i];
      const textWalker = document.createTreeWalker(
        para,
        NodeFilter.SHOW_TEXT,
        null
      );

      let hasContent = false;
      let paraLength = 0;
      let paraNodes: Node[] = [];

      // First collect all nodes in this paragraph
      let node: Node | null;
      while ((node = textWalker.nextNode())) {
        const length = node.textContent?.length || 0;
        if (length > 0) {
          paraNodes.push(node);
          paraLength += length;
          hasContent = true;
        }
      }

      // Then process them with knowledge of which is last
      for (let j = 0; j < paraNodes.length; j++) {
        const node = paraNodes[j];
        const length = node.textContent?.length || 0;

        textPositions.push({
          node,
          start: totalLength,
          end: totalLength + length,
          paragraphIndex: i,
          isLastInPara: j === paraNodes.length - 1,
        });

        totalLength += length;
      }

      // Store paragraph boundary
      if (hasContent && i < paragraphs.length - 1) {
        paragraphBoundaries.push(totalLength);
      }

      // Add paragraph break (if not the last paragraph)
      if (i < paragraphs.length - 1) {
        totalLength += 1; // One character for paragraph break
      }
    }

    // Early return if the position is exactly at a paragraph boundary
    // We'll prioritize positioning at end of paragraph
    for (const boundaryPos of paragraphBoundaries) {
      if (rawPosition === boundaryPos) {
        console.log(
          "[LoadFast] Position is exactly at paragraph boundary:",
          rawPosition
        );
        return rawPosition;
      }
    }

    // Cap the position to the content length
    const normalizedPosition = Math.min(rawPosition, totalLength);

    // If raw position is beyond the end, just return the total length
    if (rawPosition >= totalLength) {
      return totalLength;
    }

    // Check if position is near a paragraph boundary (not exact)
    let currentPara = -1;

    // If position is right at a paragraph boundary, adjust it
    for (const breakPos of paragraphBoundaries) {
      // Check if we're near (but not exactly at) a paragraph boundary
      if (
        Math.abs(normalizedPosition - breakPos) <= 1 &&
        normalizedPosition !== breakPos
      ) {
        // Position is near paragraph boundary, determine which side to place it
        if (normalizedPosition < breakPos) {
          // Position at end of previous paragraph (preferred)
          const prevParaNodes = textPositions.filter(
            (pos) => pos.end <= breakPos && pos.isLastInPara
          );

          if (prevParaNodes.length > 0) {
            // Return position at the end of the paragraph
            const lastNode = prevParaNodes[prevParaNodes.length - 1];
            return lastNode.end;
          }
          return breakPos; // Fallback to the break position
        } else {
          // Position at start of next paragraph
          return breakPos + 1;
        }
      }
    }

    // Position is within a paragraph, so it's already correct
    return normalizedPosition;
  }
}
