import { BaseHandler } from "./baseHandler";
import {
  InsertOptions,
  InsertionResult,
} from "../formatting/types/FormattingTypes";
import { EditorCapabilities } from "../detection/capabilities";
import {
  convertHtmlToPlainTextWithProperLineBreaks,
  CURSOR_MARKER,
} from "../../utils/cursorUtils";

// Define a unique HTML span marker
const CURSOR_MARKER_SPAN_ID = "__loadfast-cursor-span__";
// Add a ZWSP inside span for potential visibility/selection quirk handling, though it might get removed.
// The primary location mechanism is the ID.
const CURSOR_MARKER_SPAN_HTML = `<span id="${CURSOR_MARKER_SPAN_ID}">\u200B</span>`;

export class GoogleDocsHandler extends BaseHandler {
  public static readonly handlerName = "GoogleDocsHandler";
  private static instance: GoogleDocsHandler | null = null;
  private buffer: string = "";
  private isProcessing: boolean = false;
  private boundHandleKeydown: (event: KeyboardEvent) => void;
  private boundHandleInput: (event: Event) => void;
  protected isInitialized: boolean = false;
  private activeFrame: HTMLIFrameElement | null = null;
  private static isInitializedForFrame = new WeakMap<
    HTMLIFrameElement,
    boolean
  >();

  protected constructor() {
    super({
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: true,
      requiresFocus: true,
      requiresDelay: true,
      customEvents: [],
    });

    // Initialize properties
    this.buffer = "";
    this.isProcessing = false;
    this.boundHandleKeydown = this.handleKeydown.bind(this);
    this.boundHandleInput = ((event: Event) => {
      if (event instanceof InputEvent) {
        this.handleInput(event);
      }
    }).bind(this);
    this.isInitialized = false;
    this.activeFrame = null;

    console.log("[LoadFast] Google Docs handler initialized");
  }

  public initialize(): boolean {
    if (this.isInitialized) {
      console.log("[LoadFast] Google Docs handler already initialized");
      return true;
    }

    // Add check to ensure we're on a Google Docs page
    const isGoogleDoc = window.location.pathname.includes("/document");
    if (!isGoogleDoc) {
      console.log("[LoadFast] Not a Google Docs page, skipping initialization");
      return false;
    }

    try {
      console.log("[LoadFast] Setting up Google Docs handler");
      this.setupListeners();
      this.isInitialized = true;
      console.log("[LoadFast] Google Docs handler setup complete");
      return true;
    } catch (error) {
      console.error(
        "[LoadFast] Failed to initialize Google Docs handler:",
        error
      );
      return false;
    }
  }

  public get isInitializedState(): boolean {
    return this.isInitialized;
  }

  public static getInstance(): GoogleDocsHandler {
    if (!GoogleDocsHandler.instance) {
      GoogleDocsHandler.instance = new GoogleDocsHandler();
    }
    return GoogleDocsHandler.instance;
  }

  private getActiveEditor(): Element | null {
    try {
      const frames = Array.from(document.querySelectorAll("iframe"));
      for (const frame of frames) {
        try {
          const doc = frame.contentDocument || frame.contentWindow?.document;
          if (doc) {
            const editor = doc.querySelector('div[contenteditable="true"]');
            if (editor && doc.activeElement === editor) {
              return editor;
            }
          }
        } catch (e) {
          continue;
        }
      }
      const mainFrame = document.querySelector(
        ".docs-texteventtarget-iframe"
      ) as HTMLIFrameElement;
      if (mainFrame) {
        const doc =
          mainFrame.contentDocument || mainFrame.contentWindow?.document;
        return doc?.querySelector('div[contenteditable="true"]') || null;
      }
      return null;
    } catch (e) {
      console.error("[LoadFast] Error getting active editor:", e);
      return null;
    }
  }

  private async ensureEditorReady(editor: Element): Promise<void> {
    return new Promise((resolve) => {
      (editor as HTMLElement).focus();
      setTimeout(resolve, 50);
    });
  }

  private setupListeners(): void {
    if (this.isInitialized) {
      console.log("[LoadFast] Listeners already initialized, skipping");
      return;
    }

    console.log("[LoadFast] Setting up Google Docs listeners");

    // Ensure we're running after DOM is ready
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () =>
        this.setupListeners()
      );
      return;
    }

    // Initial frame detection
    this.detectAndSetupFrames();

    // Handle frame focus events
    window.addEventListener(
      "focus",
      (e) => {
        if (e.target instanceof HTMLIFrameElement) {
          console.log("[LoadFast] Frame focus detected");
          this.activeFrame = e.target;
          this.setupFrame(e.target);
        }
      },
      true
    );

    // Watch for new frames
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        mutation.addedNodes.forEach((node) => {
          if (node instanceof HTMLIFrameElement) {
            console.log("[LoadFast] New iframe detected");
            this.setupFrame(node as HTMLIFrameElement);
          }
        });
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: false,
    });

    // Set up message listener
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === "LOADFAST_INSERT_TEXT") {
        console.log("[LoadFast] Received insert text message:", message);
        void this.insertText(message.text, message.triggerLength).then(
          (success) => {
            console.log("[LoadFast] Insertion result:", success);
            sendResponse({ success });
          }
        );
        return true;
      }
    });

    this.isInitialized = true;
    console.log("[LoadFast] Google Docs listeners initialized");
  }

  private detectAndSetupFrames(): void {
    const frames = document.querySelectorAll("iframe");
    frames.forEach((frame) => this.setupFrame(frame as HTMLIFrameElement));
  }

  private setupFrame(frame: HTMLIFrameElement): void {
    // Skip if frame is already initialized
    if (GoogleDocsHandler.isInitializedForFrame.get(frame)) {
      console.log("[LoadFast] Frame already initialized, skipping");
      return;
    }

    try {
      const frameDoc = frame.contentDocument || frame.contentWindow?.document;
      if (frameDoc) {
        console.log("[LoadFast] Setting up frame listeners");
        frameDoc.addEventListener("keydown", this.boundHandleKeydown, true);
        frameDoc.addEventListener("input", this.boundHandleInput, true);
        GoogleDocsHandler.isInitializedForFrame.set(frame, true);
        return;
      }

      // If immediate setup fails, wait for load
      frame.addEventListener("load", () => {
        if (GoogleDocsHandler.isInitializedForFrame.get(frame)) return;

        try {
          const loadedDoc =
            frame.contentDocument || frame.contentWindow?.document;
          if (loadedDoc) {
            loadedDoc.addEventListener(
              "keydown",
              this.boundHandleKeydown,
              true
            );
            loadedDoc.addEventListener("input", this.boundHandleInput, true);
            GoogleDocsHandler.isInitializedForFrame.set(frame, true);
            console.log("[LoadFast] Frame listeners added after load");
          }
        } catch (e) {
          console.warn("[LoadFast] Could not access frame after load:", e);
        }
      });
    } catch (e) {
      console.warn("[LoadFast] Frame setup failed:", e);
    }
  }

  private handleKeydown(event: KeyboardEvent): void {
    try {
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
        this.buffer += event.key;
        console.log("[LoadFast] Keydown event received:", {
          key: event.key,
          target: event.target,
          buffer: this.buffer,
        });
        void this.checkTriggers();
      }
    } catch (error) {
      console.error("[LoadFast] Error in handleKeydown:", error);
      this.buffer = "";
    }
  }
  private handleInput(event: InputEvent): void {
    console.log("[LoadFast] Input event received:", {
      data: event.data,
      inputType: event.inputType,
      target: event.target,
    });

    if (this.isProcessing) {
      console.log("[LoadFast] Skipping due to processing");
      return;
    }

    if (event.data) {
      this.buffer += event.data;
      console.log("[LoadFast] Buffer updated from input:", this.buffer);
      void this.checkTriggers();
    }
  }

  private async checkTriggers(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    try {
      this.isProcessing = true;
      const snippets = await this.getSnippets();

      console.log("[LoadFast] Checking triggers:", {
        buffer: this.buffer,
        snippets,
      });

      for (const snippet of snippets) {
        if (this.buffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] Trigger matched:", snippet.trigger);

          const editor = this.getActiveEditor();
          if (!editor) {
            console.error("[LoadFast] No active editor found");
            continue;
          }

          // *** Prepare content with MARKER SPAN if marker exists ***
          let contentToInsert = snippet.content;
          const hasCursorMarker = snippet.content.includes(CURSOR_MARKER);
          let formatForInsertion: "html" | "plainText" = /<[a-z][\s\S]*>/i.test(
            snippet.content
          )
            ? "html"
            : "plainText";

          if (hasCursorMarker) {
            if (formatForInsertion === "html") {
              // Only replace if original content is HTML
              contentToInsert = snippet.content.replace(
                CURSOR_MARKER,
                CURSOR_MARKER_SPAN_HTML // Use marker span
              );
              console.log(
                "[LoadFast] Replaced cursor marker with SPAN marker in HTML."
              );
            } else {
              // For plain text, we can't reliably insert the span marker via paste.
              // We'll insert plain text and place cursor at end (or handle differently if needed).
              contentToInsert = snippet.content.replace(CURSOR_MARKER, ""); // Just remove marker
              console.warn(
                "[LoadFast] Cursor marker in plain text snippet for Docs. Cannot use span marker. Cursor will be at end."
              );
              // Keep track that we intended to place cursor, even if we can't use the span
              // hasCursorMarker = true; // Variable already set
            }
          }

          // Determine final insertion options (format might have changed if original was plain text)
          const insertionOptions: InsertOptions = {
            format: formatForInsertion, // Use the determined format
          };
          // *** End marker preparation ***

          await this.ensureEditorReady(editor);
          console.log("[LoadFast] Deleting trigger text:", snippet.trigger);
          for (let i = 0; i < snippet.trigger.length; i++) {
            // Dispatch keydown event
            editor.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "Backspace",
                code: "Backspace",
                keyCode: 8,
                which: 8,
                bubbles: true,
                cancelable: true,
                composed: true,
              })
            );
            // Dispatch beforeinput event
            editor.dispatchEvent(
              new InputEvent("beforeinput", {
                inputType: "deleteContentBackward",
                bubbles: true,
                cancelable: true,
              })
            );
            // Dispatch input event
            editor.dispatchEvent(
              new InputEvent("input", {
                inputType: "deleteContentBackward",
                bubbles: true,
                cancelable: true,
              })
            );
            await new Promise((resolve) => setTimeout(resolve, 5));
          }
          await new Promise((resolve) => setTimeout(resolve, 20));

          // Content analysis
          console.log("[LoadFast] Content analysis:", {
            hasHTMLTags: formatForInsertion === "html", // Based on determined format
            format: insertionOptions.format,
          });

          // *** Prioritize Clipboard Paste ***
          let success = false;
          if (this.capabilities.supportsClipboard) {
            success = await this.tryClipboardPaste(
              editor,
              contentToInsert, // Use content with span marker (if HTML) or cleaned text
              insertionOptions
            );
          } else {
            console.warn("[LoadFast] Clipboard paste not supported, skipping.");
          }
          // *** Fallbacks are less likely to work well with the span marker, but kept for now ***
          if (!success) {
            console.log(
              "[LoadFast] Clipboard paste failed or not supported, trying fallbacks."
            );
            let plainTextForFallbacks = contentToInsert;
            // If format was HTML (meaning span marker *might* be in contentToInsert), convert carefully
            if (insertionOptions.format === "html") {
              // Convert to plain text, removing the span marker if it exists
              const tempDiv = document.createElement("div");
              tempDiv.innerHTML = contentToInsert;
              const spanMarker = tempDiv.querySelector(
                `#${CURSOR_MARKER_SPAN_ID}`
              );
              if (spanMarker) spanMarker.remove();
              plainTextForFallbacks =
                convertHtmlToPlainTextWithProperLineBreaks(
                  tempDiv.innerHTML,
                  true
                );
              console.log(
                "[LoadFast] Converted HTML to plain text for fallback, removing span marker."
              );
            } else {
              // If original was plain text, contentToInsert is already the cleaned text
              plainTextForFallbacks = contentToInsert;
            }
            // Prefer tryInputEvent if available
            if (this.capabilities.supportsDirectInsertion) {
              success = await this.tryInputEvent(editor, plainTextForFallbacks);
              if (!success) console.log("[LoadFast] tryInputEvent failed.");
            }
            // Then try character simulation
            if (!success && this.capabilities.supportsKeyboardEvents) {
              success = await this.tryCharacterSimulation(
                editor,
                plainTextForFallbacks
              );
              if (!success)
                console.log("[LoadFast] tryCharacterSimulation failed.");
            }
          }

          // *** Position cursor using SPAN marker ***
          if (success) {
            console.log("[LoadFast] Text insertion completed");
            // Only attempt span positioning if the format was HTML and a marker existed
            if (hasCursorMarker && insertionOptions.format === "html") {
              console.log(
                "[LoadFast] Attempting to position cursor via SPAN marker."
              );
              await this.findAndPlaceCursorAfterPaste(
                editor as HTMLElement,
                CURSOR_MARKER_SPAN_ID // Pass span ID
              );
            } else if (hasCursorMarker) {
              console.log(
                "[LoadFast] Cursor marker was present but in plain text; cursor placed at end by default."
              );
            }
            this.buffer = "";
            break;
          } else {
            console.log(
              "[LoadFast] Insertion failed for trigger:",
              snippet.trigger
            );
            // Optional: Clean up span if insertion failed? Difficult.
          }
          // *** End cursor positioning ***
        }
      }
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes("Extension context invalidated")
      ) {
        this.setupListeners();
        console.log("[LoadFast] Reinitialized after context invalidation");
      } else {
        console.error("[LoadFast] Error in checkTriggers:", error);
      }
    } finally {
      this.isProcessing = false;
    }
  }

  private async tryClipboardPaste(
    editor: Element,
    text: string, // May contain span marker if HTML
    options?: InsertOptions
  ): Promise<boolean> {
    try {
      console.log("[LoadFast] Starting clipboard paste with:", {
        format: options?.format,
        isHTML: options?.format === "html",
      });
      (editor as HTMLElement).focus();
      const clipboardData = new DataTransfer();

      if (options?.format === "html") {
        console.log(
          "[LoadFast] Processing HTML content (with potential span marker):"
        );
        const parser = new DOMParser();
        const doc = parser.parseFromString(text, "text/html");
        let richText = "";
        let plainText = "";

        Array.from(doc.body.childNodes).forEach((node) => {
          if (
            node.nodeType === Node.ELEMENT_NODE &&
            (node as Element).tagName.toLowerCase() === "p"
          ) {
            const p = node as Element;
            // Use innerHTML to preserve span marker within paragraph
            richText += `<div style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;" class="kix-line-break kix-style-left">${p.innerHTML}</div><br>`;
            // Remove span marker for plain text version
            const tempP = p.cloneNode(true) as HTMLElement;
            tempP.querySelector(`#${CURSOR_MARKER_SPAN_ID}`)?.remove();
            plainText += (tempP.textContent || "") + "\n";
          } else if (node.nodeType === Node.TEXT_NODE) {
            richText += node.textContent;
            plainText += node.textContent; // Span marker shouldn't be loose text
          } else if (node.nodeType === Node.ELEMENT_NODE) {
            // Handle other top-level elements, preserving innerHTML for rich text
            richText += (node as Element).outerHTML;
            // Remove span marker for plain text version
            const tempNode = node.cloneNode(true) as HTMLElement;
            tempNode.querySelector(`#${CURSOR_MARKER_SPAN_ID}`)?.remove();
            plainText += tempNode.textContent;
          }
        });
        richText = richText.replace(/<br>$/, "");
        const wrappedHtml = `<div class="kix-selection-overlay kix-overlay" contenteditable="true" role="textbox" aria-label="Document content" g_editable="true" tabindex="0"><div class="kix-paragraphs-blocks-container">${richText}</div></div>`;

        console.log("[LoadFast] Converted HTML (with potential span marker):");

        // text/html should contain the span marker
        // text/plain should NOT contain it
        clipboardData.setData("text/html", wrappedHtml);
        clipboardData.setData("text/plain", plainText.trim()); // Already removed span

        const pasteEvent = new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: clipboardData,
        });
        console.log(
          "[LoadFast] Dispatching paste event with HTML (with potential span marker)"
        );
        const success = editor.dispatchEvent(pasteEvent);
        if (!success) {
          console.log("[LoadFast] Paste event failed, trying execCommand");
          document.execCommand("insertHTML", false, wrappedHtml);
        }
        return true;
      }

      // For plain text (marker should already be removed)
      clipboardData.setData("text/plain", text);
      const pasteEvent = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: clipboardData,
      });
      console.log("[LoadFast] Dispatching paste event (plain text)");
      const success = editor.dispatchEvent(pasteEvent);
      if (!success) {
        document.execCommand("insertText", false, text);
      }
      return true;
    } catch (error) {
      console.error("[LoadFast] Clipboard paste failed:", error);
      return false;
    }
  }

  private async tryInputEvent(editor: Element, text: string): Promise<boolean> {
    console.warn("[LoadFast] tryInputEvent used as fallback.");
    try {
      editor.dispatchEvent(
        new InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          inputType: "insertText",
          data: text,
        })
      );
      editor.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          cancelable: true,
          inputType: "insertText",
          data: text,
        })
      );
      return true;
    } catch (error) {
      console.log("[LoadFast] Input event failed:", error);
      return false;
    }
  }

  private async tryCharacterSimulation(
    editor: Element,
    text: string
  ): Promise<boolean> {
    console.warn("[LoadFast] tryCharacterSimulation used as fallback.");
    try {
      for (const char of text) {
        editor.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: char,
            code: `Key${char.toUpperCase()}`,
            bubbles: true,
            cancelable: true,
            composed: true,
          })
        );
        await new Promise((resolve) => setTimeout(resolve, 5));
        editor.dispatchEvent(
          new InputEvent("input", {
            inputType: "insertText",
            data: char,
            bubbles: true,
          })
        );
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
      return true;
    } catch (error) {
      console.log("[LoadFast] Character simulation failed:", error);
      return false;
    }
  }

  // *** Update findAndPlaceCursorAfterPaste to use SPAN ID logic ***
  private async findAndPlaceCursorAfterPaste(
    editor: HTMLElement,
    markerId: string // Will be the span ID
  ): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 200)); // Slightly longer delay maybe needed

    const ownerDocument = editor.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!ownerDocument || !ownerWindow) {
      console.error("[LoadFast] Cannot access editor document or window.");
      return;
    }

    console.log("[LoadFast] Searching for SPAN marker with ID:", markerId);

    // Find the span marker by ID within the editor context
    // Use querySelector on the editor element itself for better scoping
    const markerSpan = editor.querySelector<HTMLElement>(`#${markerId}`);

    if (markerSpan) {
      console.log("[LoadFast] Found SPAN marker element:", markerSpan);
      try {
        const range = ownerDocument.createRange();
        const selection = ownerWindow.getSelection();

        if (selection) {
          // Position the range start right before the span
          range.setStartBefore(markerSpan);
          // Collapse the range to its start point
          range.collapse(true);

          // Set the document selection to the collapsed range
          selection.removeAllRanges();
          selection.addRange(range);
          console.log("[LoadFast] Selection collapsed to marker span start.");

          // Remove the marker span from the DOM
          markerSpan.remove();
          console.log("[LoadFast] SPAN Marker removed, cursor positioned.");

          editor.focus();
          // Trigger input event after modification
          editor.dispatchEvent(
            new Event("input", { bubbles: true, cancelable: true })
          );
        } else {
          console.error("[LoadFast] Could not get selection object in iframe.");
          // Fallback: Try removing the span anyway
          markerSpan.remove();
        }
      } catch (e) {
        console.error("[LoadFast] Error positioning cursor at SPAN marker:", e);
        // Fallback: Try removing the span anyway if cursor positioning failed
        try {
          markerSpan?.remove();
        } catch (removeError) {
          console.error(
            "[LoadFast] Error removing marker span on fallback:",
            removeError
          );
        }
      }
    } else {
      console.warn(
        "[LoadFast] SPAN marker ID not found after paste:",
        markerId
      );
    }
  }

  // *** Update insertText similarly ***
  async insertText(
    element: HTMLElement,
    text: string,
    options: InsertOptions = { format: "plainText" }
  ): Promise<InsertionResult> {
    try {
      // Determine the intended final format, defaulting to plainText
      let finalFormat: "html" | "plainText";
      const originalHasHtmlTags = /<[a-z][\s\S]*>/i.test(text); // Check original text

      if (
        options.format === "html" ||
        (options.format !== "plainText" && originalHasHtmlTags)
      ) {
        // Treat as HTML if explicitly requested OR if it's not plainText but contains HTML tags
        finalFormat = "html";
      } else {
        // Otherwise, treat as plainText
        finalFormat = "plainText";
      }
      console.log(
        `[LoadFast] Determined final format for insertText: ${finalFormat}`
      );

      // *** Prepare content with SPAN marker (only if format is HTML) ***
      let textToInsert = text;
      const hasCursorMarker = text.includes(CURSOR_MARKER);
      if (hasCursorMarker) {
        if (finalFormat === "html") {
          textToInsert = text.replace(CURSOR_MARKER, CURSOR_MARKER_SPAN_HTML);
          console.log(
            "[LoadFast] insertText: Replaced cursor marker with SPAN marker."
          );
        } else {
          textToInsert = text.replace(CURSOR_MARKER, ""); // Just remove for plain text
          console.warn(
            "[LoadFast] insertText: Cursor marker in plain text. Cannot use span. Cursor at end."
          );
        }
      }

      // Ensure textToInsert is plain text if finalFormat dictates it
      if (finalFormat === "plainText" && originalHasHtmlTags) {
        console.log(
          "[LoadFast] insertText: Converting original HTML to plain text for final insertion."
        );
        // Ensure no span marker is left if conversion happens after marker logic
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = textToInsert; // May contain span if logic was different, but safer to handle
        tempDiv.querySelector(`#${CURSOR_MARKER_SPAN_ID}`)?.remove(); // Remove span if present
        textToInsert = convertHtmlToPlainTextWithProperLineBreaks(
          tempDiv.innerHTML,
          true
        );
      }

      const finalOptions: InsertOptions = { format: finalFormat };

      console.log("[LoadFast] insertText called with:", {
        format: finalOptions.format,
        element: element.tagName,
        hasFormatting: finalFormat === "html",
      });

      const editor = this.getActiveEditor();
      if (!editor) {
        console.error("[LoadFast] Could not find active editor for insertText");
        return {
          success: false,
          method: "google-docs",
          error: new Error("No active editor found"),
        };
      }
      console.log("[LoadFast] Found active editor for insertText:", {
        tagName: editor.tagName,
      });
      await this.ensureEditorReady(editor);

      // *** Use textToInsert (with potential span marker) for insertion methods ***
      let success = false;
      if (this.capabilities.supportsClipboard) {
        success = await this.tryClipboardPaste(
          editor,
          textToInsert,
          finalOptions
        );
      } else {
        console.warn("[LoadFast] insertText: Clipboard paste not supported.");
      }

      // *** Fallbacks for plain text ***
      if (!success) {
        console.log(
          "[LoadFast] insertText: Clipboard paste failed or not supported, trying fallbacks."
        );
        // textToInsert should already be in the correct format (plain/html) based on finalFormat
        let plainTextForFallbacks = textToInsert;
        if (finalOptions.format === "html") {
          // If it was HTML, it contains the span. Convert to plain text for fallbacks.
          console.log(
            "[LoadFast] insertText fallback: Converting HTML with span to plain text."
          );
          const tempDiv = document.createElement("div");
          tempDiv.innerHTML = textToInsert;
          tempDiv.querySelector(`#${CURSOR_MARKER_SPAN_ID}`)?.remove();
          plainTextForFallbacks = convertHtmlToPlainTextWithProperLineBreaks(
            tempDiv.innerHTML,
            true
          );
        } // No 'else' needed, if finalFormat was 'plainText', textToInsert is already plain.

        if (!success && this.capabilities.supportsDirectInsertion) {
          success = await this.tryInputEvent(editor, plainTextForFallbacks);
        }
        if (!success && this.capabilities.supportsKeyboardEvents) {
          success = await this.tryCharacterSimulation(
            editor,
            plainTextForFallbacks
          );
        }
      }

      // *** Position cursor after successful insertion using SPAN marker ***
      if (success && hasCursorMarker && finalOptions.format === "html") {
        console.log(
          "[LoadFast] insertText: Attempting to position cursor via SPAN marker."
        );
        await this.findAndPlaceCursorAfterPaste(
          editor as HTMLElement,
          CURSOR_MARKER_SPAN_ID
        );
      } else if (success && hasCursorMarker) {
        console.log(
          "[LoadFast] insertText: Cursor marker was present but in plain text; cursor placed at end."
        );
      }

      return { success, method: "google-docs" };
    } catch (error) {
      console.error("[LoadFast] Error inserting text:", error);
      return { success: false, method: "google-docs", error: error as Error };
    }
  }

  private canAccessFrame(frame: HTMLIFrameElement): boolean {
    try {
      return !!frame.contentDocument || !!frame.contentWindow?.document;
    } catch {
      return false;
    }
  }

  public cleanup(): void {
    if (this.isInitialized) {
      document.querySelectorAll("iframe").forEach((frame) => {
        try {
          const frameDoc =
            frame.contentDocument || frame.contentWindow?.document;
          if (frameDoc) {
            frameDoc.removeEventListener(
              "keydown",
              this.boundHandleKeydown,
              true
            );
            frameDoc.removeEventListener("input", this.boundHandleInput, true);
            GoogleDocsHandler.isInitializedForFrame.delete(frame);
          }
        } catch (e) {
          // Ignore cross-origin errors
        }
      });

      this.isInitialized = false;
      this.buffer = "";
      this.isProcessing = false;
      this.activeFrame = null;
      GoogleDocsHandler.instance = null;
    }
  }
}

export default GoogleDocsHandler;
