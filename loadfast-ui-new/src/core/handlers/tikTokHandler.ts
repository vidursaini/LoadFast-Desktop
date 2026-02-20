import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertionResult } from "../types/insertionResult";
import { InsertOptions } from "../formatting/types/FormattingTypes";
import { CURSOR_MARKER, processCursorMarker } from "../../utils/cursorUtils";

export class TikTokHandler extends BaseHandler {
  private static instance: TikTokHandler | null = null;
  private _isInitialized: boolean = false;
  private triggerBuffer: string = "";
  private isProcessing: boolean = false;
  private handleKeyDown: ((event: KeyboardEvent) => void) | null = null;
  private handleInput: ((event: Event) => void) | null = null;

  constructor() {
    const tikTokCapabilities: EditorCapabilities = {
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: false,
      requiresFocus: true,
      requiresDelay: false,
      customEvents: ["input", "change"],
      preventDefaultEvents: [],
      hasCustomPaste: false,
      supportsHTML: true,
      nativeFormat: "plaintext",
    };

    super(tikTokCapabilities);

    // Set data-handler attribute if not already set
    if (!document.documentElement.getAttribute("data-handler")) {
      document.documentElement.setAttribute("data-handler", "tiktok");
      console.log("[LoadFast] Set handler to tiktok");
    }

    this.handleKeyDown = this.handleKeyDownEvent.bind(this);
    this.handleInput = this.handleInputEvent.bind(this);
  }

  public static getInstance(): TikTokHandler {
    if (!TikTokHandler.instance) {
      TikTokHandler.instance = new TikTokHandler();
    }
    return TikTokHandler.instance;
  }

  public initialize(): boolean {
    if (this._isInitialized) {
      console.log("[LoadFast] TikTokHandler already initialized");
      return true;
    }

    try {
      console.log("[LoadFast] Initializing TikTokHandler...");

      // Add global event listeners for TikTok
      document.addEventListener("keydown", this.handleKeyDown, {
        capture: true,
        passive: false,
      });

      document.addEventListener("input", this.handleInput, {
        capture: true,
        passive: true,
      });

      // Add global handlers for space and backspace to prevent default behaviors
      this.addGlobalKeyHandlers();

      // Set initialized flag
      this._isInitialized = true;
      console.log("[LoadFast] TikTokHandler initialized successfully");
      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing TikTokHandler:", error);
      this._isInitialized = false;
      return false;
    }
  }

  /**
   * Add global key handlers to prevent TikTok from hijacking certain keys
   */
  private addGlobalKeyHandlers(): void {
    // Handle specific keys globally when editor is focused
    document.addEventListener(
      "keydown",
      (event: KeyboardEvent) => {
        // Only handle when the target is a valid editor
        const target = event.target as HTMLElement;
        if (!this.isValidEditor(target)) {
          return;
        }

        // Log keyboard event for debugging
        console.log("[LoadFast] TikTok keyboard event:", event.key);

        // Handle key combos specifically
        const isMetaKey = event.metaKey || event.ctrlKey;

        // Handle Command+A (Select All)
        if (isMetaKey && event.key === "a") {
          console.log("[LoadFast] Handling Select All");

          // We need to directly handle Command+A for TikTok
          // Stop propagation and handle it ourselves
          event.stopPropagation();

          setTimeout(() => {
            // Get the editor element
            const editorEl =
              target.querySelector(".public-DraftEditor-content") || target;

            // Focus the editor
            editorEl.focus();

            // Select all text using execCommand
            document.execCommand("selectAll", false);

            console.log("[LoadFast] Manually selected all text");
          }, 0);
          return;
        }

        // For Delete/Backspace, we need to handle it very directly
        if (event.key === "Backspace" || event.key === "Delete") {
          console.log("[LoadFast] Actively handling deletion");

          // Stop propagation and handle it ourselves
          event.stopPropagation();
          event.preventDefault();

          // Handle the deletion manually
          setTimeout(() => {
            this.performDirectDeletion(target, event.key);
          }, 0);
          return;
        }

        // Handle space key to prevent navigation to next video
        if (event.key === " ") {
          console.log("[LoadFast] Preventing default spacebar behavior");
          event.stopPropagation(); // Stop event from bubbling to TikTok handlers

          // Let the default space insertion happen but monitor it
          setTimeout(() => {
            if (document.activeElement !== target) {
              // Only handle if focus was lost
              this.handleSpaceKey(target);
            }
          }, 0);
        }
      },
      { capture: true }
    ); // Capture phase to handle before TikTok does
  }

  /**
   * Perform a direct deletion operation that forcibly updates the visual representation
   */
  private performDirectDeletion(element: HTMLElement, key: string): void {
    try {
      console.log("[LoadFast] Performing direct deletion");

      // Get the editor element
      const editorEl =
        element.querySelector(".public-DraftEditor-content") || element;

      // Focus the editor
      editorEl.focus();

      // Get selection
      const selection = window.getSelection();
      if (!selection) return;

      // Check if there's a text selection (Cmd+A was used)
      if (selection.toString()) {
        console.log("[LoadFast] Deleting selected text");

        // Delete the selection using execCommand
        document.execCommand("delete", false);

        // Follow up with direct DOM manipulation to ensure visual update
        const blockElement = this.getBlockElement(editorEl);
        if (blockElement) {
          // Clear the block element content
          blockElement.textContent = "";
        }

        // Dispatch events to notify Draft.js
        this.dispatchDeleteEvents(editorEl);
        return;
      }

      // For single character deletion
      if (key === "Backspace") {
        console.log("[LoadFast] Backspace: Deleting character before cursor");

        // Try direct DOM manipulation first
        const succeeded = this.deleteCharacterBeforeCaret(editorEl);

        if (!succeeded) {
          // If direct manipulation failed, try execCommand
          document.execCommand("delete", false);
          console.log("[LoadFast] Used execCommand delete as fallback");
        }
      } else if (key === "Delete") {
        console.log("[LoadFast] Delete: Deleting character after cursor");
        document.execCommand("forwardDelete", false);
      }

      // Force the editor to visually update
      this.forceVisualUpdate(editorEl);
    } catch (error) {
      console.error("[LoadFast] Error during direct deletion:", error);
    }
  }

  /**
   * Find and get the block element where text is actually stored
   */
  private getBlockElement(editorEl: HTMLElement): HTMLElement | null {
    // First try to find the specific Block element
    let blockElement = editorEl.querySelector(
      ".public-DraftStyleDefault-block"
    );

    // Alternate selectors if the first one didn't work
    if (!blockElement) {
      blockElement = editorEl.querySelector("[data-block='true']");
    }

    if (!blockElement) {
      blockElement = editorEl.querySelector(".DraftStyleDefault-block");
    }

    // If we still can't find it, look for any editable div inside
    if (!blockElement) {
      const allDivs = editorEl.querySelectorAll("div");
      for (const div of allDivs) {
        if (div.isContentEditable) {
          blockElement = div;
          break;
        }
      }
    }

    return blockElement as HTMLElement;
  }

  /**
   * Delete the character before the caret using direct DOM manipulation
   */
  private deleteCharacterBeforeCaret(editorEl: HTMLElement): boolean {
    try {
      // Get selection and range
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return false;

      const range = selection.getRangeAt(0);

      // Check if we're at the start of the text
      if (range.startOffset === 0) return false;

      // Only proceed with text nodes
      if (range.startContainer.nodeType !== Node.TEXT_NODE) return false;

      // Create a deletion range
      const deleteRange = document.createRange();
      deleteRange.setStart(range.startContainer, range.startOffset - 1);
      deleteRange.setEnd(range.startContainer, range.startOffset);

      // Delete the content
      deleteRange.deleteContents();

      // Dispatch necessary events
      this.dispatchDeleteEvents(editorEl);

      return true;
    } catch (e) {
      console.log("[LoadFast] Error during character deletion:", e);
      return false;
    }
  }

  /**
   * Dispatch all necessary events after deletion to keep Draft.js in sync
   */
  private dispatchDeleteEvents(editorEl: HTMLElement): void {
    // First, dispatch a deletion beforeinput event
    editorEl.dispatchEvent(
      new InputEvent("beforeinput", {
        inputType: "deleteContentBackward",
        bubbles: true,
        cancelable: true,
      })
    );

    // Then dispatch the input event
    editorEl.dispatchEvent(
      new InputEvent("input", {
        inputType: "deleteContentBackward",
        bubbles: true,
        cancelable: false,
      })
    );

    // Dispatch change event
    editorEl.dispatchEvent(new Event("change", { bubbles: true }));

    // Additional events that might help sync the editor state
    editorEl.dispatchEvent(new Event("keyup", { bubbles: true }));
  }

  /**
   * Force the visual update of the editor after deletion
   */
  private forceVisualUpdate(editorEl: HTMLElement): void {
    try {
      // Force a rerender of the editor

      // 1. Try to find the actual root element
      const editorRoot =
        editorEl.closest(".DraftEditor-root") ||
        document.querySelector(".DraftEditor-root");

      if (!editorRoot) return;

      // 2. Check if we need to force a rerender
      const placeholder = editorRoot.querySelector(
        ".public-DraftEditorPlaceholder-inner"
      );
      const placeholderVisible =
        placeholder && window.getComputedStyle(placeholder).display !== "none";

      // 3. If placeholder is visible, the content has been deleted in the Draft.js state
      //    but we need to make sure it's visually updated
      if (placeholderVisible) {
        console.log("[LoadFast] Forcing visual update after deletion");

        // Get any remaining text blocks
        const textBlocks = editorRoot.querySelectorAll(
          ".public-DraftStyleDefault-block"
        );

        // Clear them directly
        textBlocks.forEach((block) => {
          if (block.textContent && block.textContent.trim()) {
            // Clear the content - this ensures visual update
            block.textContent = "";
          }
        });

        // Make placeholder fully visible
        if (placeholder) {
          (placeholder as HTMLElement).style.visibility = "visible";
          (placeholder as HTMLElement).style.display = "block";
        }
      }

      // Final check: make sure editor still has focus
      setTimeout(() => {
        editorEl.focus();
      }, 10);
    } catch (error) {
      console.log("[LoadFast] Error during visual update:", error);
    }
  }

  /**
   * Handle key events specifically for the editor element
   */
  private handleEditorKeyDown = (event: KeyboardEvent): void => {
    console.log("[LoadFast] Editor-specific keydown:", event.key);

    // Get the editor element
    const editorEl = event.target as HTMLElement;

    // Handle key combos specifically
    const isMetaKey = event.metaKey || event.ctrlKey;

    // Handle Command+A (Select All)
    if (isMetaKey && event.key === "a") {
      console.log("[LoadFast] Handling editor-specific Select All");

      // Prevent default to handle ourselves
      event.stopPropagation();
      event.preventDefault();

      // Handle select all directly
      setTimeout(() => {
        editorEl.focus();
        document.execCommand("selectAll", false);
        console.log(
          "[LoadFast] Selected all text through editor-specific handler"
        );
      }, 0);
      return;
    }

    // Handle deletion operations (Backspace/Delete)
    if (event.key === "Backspace" || event.key === "Delete") {
      // Prevent default to handle ourselves
      event.stopPropagation();
      event.preventDefault();

      // Handle deletion directly
      setTimeout(() => {
        this.performDirectDeletion(editorEl, event.key);
      }, 0);
      return;
    }

    // Handle space key
    if (event.key === " ") {
      // Only stop propagation, never prevent default
      event.stopPropagation();

      // Monitor for space insertion and fix if needed
      setTimeout(() => {
        if (document.activeElement !== editorEl) {
          editorEl.focus();
        }
      }, 10);
    }
  };

  /**
   * Synchronize the visible editor state with the actual Draft.js state
   * This helps fix issues where text appears but is already deleted in the backend
   */
  private synchronizeEditorState(element: HTMLElement): void {
    try {
      console.log("[LoadFast] Synchronizing editor state");

      // Get the editor element
      const editorEl =
        element.querySelector(".public-DraftEditor-content") || element;

      // 1. Ensure focus is on the editor
      editorEl.focus();

      // 2. Try to force a re-render of the editor content
      // Different approaches that might help:

      // 2.1. Try to get the Draft.js root
      const editorRoot =
        element.closest(".DraftEditor-root") ||
        editorEl.closest(".DraftEditor-root") ||
        document.querySelector(".DraftEditor-root");

      if (editorRoot) {
        // Try to force a minimal edit and undo to refresh the UI
        try {
          // Insert and then immediately delete a space to force a refresh
          const hasText =
            editorEl.textContent && editorEl.textContent.trim().length > 0;

          if (hasText) {
            // Check if placeholder is visible - if so, we need to restore focus
            const placeholder = editorRoot.querySelector(
              ".public-DraftEditorPlaceholder-inner"
            );
            const placeholderVisible =
              placeholder &&
              window.getComputedStyle(placeholder).display !== "none";

            if (placeholderVisible) {
              console.log(
                "[LoadFast] Placeholder visible, attempting to restore content"
              );

              // Try to bring back focus
              editorEl.click();
              editorEl.focus();

              // Dispatch events to force update
              editorEl.dispatchEvent(new Event("focus", { bubbles: true }));
              editorEl.dispatchEvent(new Event("click", { bubbles: true }));
            }
          }
        } catch (e) {
          console.log("[LoadFast] Error during state sync:", e);
        }
      }

      // Setup editor specific handlers again
      this.setupEditorSpecificKeyHandlers(editorEl);
    } catch (error) {
      console.error("[LoadFast] Error synchronizing editor state:", error);
    }
  }

  /**
   * Handle space key insertion in TikTok editor
   */
  private handleSpaceKey(element: HTMLElement): boolean {
    try {
      // Focus the element first
      element.focus();

      // Get editor element
      const editorEl =
        element.querySelector(".public-DraftEditor-content") || element;

      // Insert a space using execCommand
      if (document.execCommand("insertText", false, " ")) {
        // Dispatch input events
        editorEl.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            cancelable: false,
            inputType: "insertText",
            data: " ",
          })
        );

        // Ensure the editor stays in focus after insertion
        setTimeout(() => {
          editorEl.focus();
        }, 0);

        console.log("[LoadFast] Inserted space manually");
        return true;
      }
      return false;
    } catch (error) {
      console.error("[LoadFast] Error handling space key:", error);
      return false;
    }
  }

  /**
   * Handle backspace key in TikTok editor
   */
  private handleBackspaceKey(element: HTMLElement, event: KeyboardEvent): void {
    try {
      // Focus the element first
      element.focus();

      // Let TikTok handle the actual deletion
      // Just ensure the editor stays focused and the UI updates

      // For TikTok, we'll use a very minimal approach that doesn't interfere
      // with their internal Draft.js state management

      // Focus the element
      element.focus();

      // Dispatch a native keydown event for backspace
      const backspaceEvent = new KeyboardEvent("keydown", {
        key: "Backspace",
        code: "Backspace",
        keyCode: 8,
        bubbles: true,
        cancelable: true,
      });

      // Don't stop propagation or prevent default
      element.dispatchEvent(backspaceEvent);

      // Follow up with input event
      element.dispatchEvent(
        new InputEvent("input", {
          inputType: "deleteContentBackward",
          bubbles: true,
          cancelable: false,
        })
      );

      // Ensure focus remains
      setTimeout(() => {
        element.focus();

        // Force a redraw if needed
        this.forceEditorUpdate(element);
      }, 10);
    } catch (error) {
      console.error("[LoadFast] Error handling backspace key:", error);
    }
  }

  private isValidEditor(element: HTMLElement): boolean {
    // Check if we're on TikTok
    const hostname = window.location.hostname;
    const isTikTok = hostname.includes("tiktok.com");

    if (!isTikTok) return false;

    // TikTok-specific checks for DraftJS editor elements
    const isDraftEditor =
      element.classList.contains("public-DraftEditor-content") ||
      element.closest(".public-DraftEditor-content") !== null ||
      element.closest(".DraftEditor-root") !== null;

    if (isDraftEditor) {
      console.log("[LoadFast] Found TikTok DraftJS editor element");
      return true;
    }

    return false;
  }

  private handleKeyDownEvent(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;

    if (!this.isValidEditor(target)) {
      return;
    }

    if (event.key.length === 1 || event.key === ".") {
      this.triggerBuffer += event.key;
      console.log("[LoadFast] TikTok buffer updated:", this.triggerBuffer);
      void this.checkTriggers(target);
    } else if (event.key === "Backspace") {
      this.triggerBuffer = this.triggerBuffer.slice(0, -1);
    } else if (
      event.key === " " ||
      event.key === "Enter" ||
      this.triggerBuffer.length > 30
    ) {
      this.triggerBuffer = "";
    }
  }

  private handleInputEvent(event: Event): void {
    // Handle input events if needed
    const target = event.target as HTMLElement;
    if (!this.isValidEditor(target)) {
      return;
    }
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    try {
      this.isProcessing = true;
      console.log(
        "[LoadFast] Starting trigger check with buffer:",
        this.triggerBuffer
      );

      // Get snippets from background script
      const snippets = await this.getSnippets();
      console.log("[LoadFast] Loaded snippets:", snippets);

      // Check each snippet for matching trigger
      for (const snippet of snippets) {
        const trigger = snippet.trigger;
        console.log(
          "[LoadFast] Checking trigger:",
          trigger,
          "against buffer:",
          this.triggerBuffer
        );

        if (this.triggerBuffer.endsWith(trigger)) {
          console.log(
            "[LoadFast] Found matching trigger:",
            trigger,
            "for content:",
            snippet.content
          );

          // Delete trigger text first
          console.log("[LoadFast] Starting trigger deletion...");
          const deleted = await this.deleteTriggerWord(element, trigger);

          if (deleted) {
            console.log("[LoadFast] Starting snippet insertion...");
            await this.insertText(element, snippet.content, { format: "html" });
          }

          // Clear the buffer
          this.triggerBuffer = "";
          break;
        }
      }

      console.log("[LoadFast] Trigger check completed");
    } catch (error) {
      console.error("[LoadFast] Error checking triggers:", error);
    } finally {
      this.isProcessing = false;
    }
  }

  private async deleteTriggerWord(
    element: HTMLElement,
    trigger: string
  ): Promise<boolean> {
    console.log("[LoadFast] Starting deleteTriggerWord for trigger:", trigger);

    try {
      // Get the inner contenteditable element
      const editorEl =
        element.querySelector(".public-DraftEditor-content") || element;

      // Focus the element
      editorEl.focus();

      // Use a more direct approach similar to UniversalHandler
      // This is faster and more reliable than simulating backspace keypresses
      try {
        console.log("[LoadFast] Using direct range deletion for trigger word");
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);

          // Create a new range for deletion that spans exactly the trigger word
          const deleteRange = document.createRange();

          if (range.startContainer.nodeType === Node.TEXT_NODE) {
            // If we're in a text node, calculate position
            deleteRange.setStart(
              range.startContainer,
              Math.max(0, range.startOffset - trigger.length)
            );
            deleteRange.setEnd(range.startContainer, range.startOffset);

            console.log(
              "[LoadFast] Delete range created - start:",
              Math.max(0, range.startOffset - trigger.length),
              "end:",
              range.startOffset
            );

            // Dispatch beforeinput for deletion
            editorEl.dispatchEvent(
              new InputEvent("beforeinput", {
                inputType: "deleteContentBackward",
                bubbles: true,
                cancelable: true,
              })
            );

            // Delete the content
            deleteRange.deleteContents();

            // Dispatch input for deletion
            editorEl.dispatchEvent(
              new InputEvent("input", {
                inputType: "deleteContentBackward",
                bubbles: true,
                cancelable: true,
              })
            );

            // Dispatch change event
            editorEl.dispatchEvent(new Event("change", { bubbles: true }));

            console.log("[LoadFast] Direct range deletion completed");
            return true;
          }
        }

        // If selection approach didn't work, try execCommand
        console.log("[LoadFast] Trying execCommand for deletion");

        // Select the text to delete (backward from current position)
        const currentSelection = window.getSelection();
        if (currentSelection && document.activeElement === editorEl) {
          for (let i = 0; i < trigger.length; i++) {
            // Execute select backward command to extend selection backward
            if (document.execCommand("moveBackward", false)) {
              console.log("[LoadFast] Selection extended backward");
            }
          }

          // Now delete the selected text
          if (document.execCommand("delete", false)) {
            console.log("[LoadFast] Deleted selected text with execCommand");
            return true;
          }
        }
      } catch (error) {
        console.log("[LoadFast] Direct deletion failed:", error);
      }

      // If direct approaches failed, fall back to simulated backspaces
      console.log("[LoadFast] Falling back to backspace simulation");
      let deletedCount = 0;
      while (deletedCount < trigger.length) {
        // Safety check - stop if editor is gone
        if (!document.contains(editorEl)) {
          console.log(
            "[LoadFast] Editor element removed from DOM, stopping deletion"
          );
          break;
        }

        // 1. First dispatch keydown event for Backspace
        const keydownEvent = new KeyboardEvent("keydown", {
          key: "Backspace",
          code: "Backspace",
          keyCode: 8,
          which: 8,
          bubbles: true,
          cancelable: true,
          composed: true,
        });

        editorEl.dispatchEvent(keydownEvent);

        // If prevented, we need to be extra careful
        if (keydownEvent.defaultPrevented) {
          console.log(
            "[LoadFast] Backspace keydown was prevented, adjusting strategy"
          );
          await new Promise((r) => setTimeout(r, 50));
        }

        // 2. Generate the beforeinput event
        const beforeInputEvent = new InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          inputType: "deleteContentBackward",
          composed: true,
        });

        editorEl.dispatchEvent(beforeInputEvent);

        // 3. Actually delete the character if not prevented
        if (!beforeInputEvent.defaultPrevented) {
          document.execCommand("delete", false);
        }

        // 4. Dispatch input event after deletion
        editorEl.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType: "deleteContentBackward",
            composed: true,
          })
        );

        // 5. Finally dispatch keyup event
        const keyupEvent = new KeyboardEvent("keyup", {
          key: "Backspace",
          code: "Backspace",
          keyCode: 8,
          which: 8,
          bubbles: true,
          cancelable: true,
          composed: true,
        });

        editorEl.dispatchEvent(keyupEvent);

        // Increment counter
        deletedCount++;

        // Faster delay between backspaces (100-150ms)
        const delay = 100 + Math.floor(Math.random() * 50);
        await new Promise((r) => setTimeout(r, delay));
      }

      console.log("[LoadFast] TikTok trigger deletion completed");
      return true;
    } catch (error) {
      console.error("[LoadFast] Error deleting trigger word:", error);
      return false;
    }
  }

  public async insertText(
    element: HTMLElement,
    text: string,
    options?: InsertOptions
  ): Promise<InsertionResult> {
    if (!element) {
      return {
        success: false,
        error: new Error("No element provided"),
        method: "tiktok",
      };
    }

    try {
      // Process cursor marker
      const {
        processedText,
        hasCursorMarker,
        cursorPosition,
        originalContent,
      } = this.processCursorInContent(element, text, options);

      // For TikTok's Draft.js editor, we need to specially handle paragraphs
      const content = this.processParagraphsForDraftJs(processedText);

      console.log("[LoadFast] Prepared content for insertion:", content);

      // For TikTok, we need to be extremely careful to avoid triggering security measures
      // The most reliable method is to simulate natural typing behavior
      try {
        // Focus the element first
        element.focus();

        // Use keyboard simulation for TikTok - this is the safest method
        // that doesn't trigger TikTok's security measures
        return await this.simulateSlowTyping(element, content);
      } catch (error) {
        console.error("[LoadFast] Slow typing simulation failed:", error);
      }

      // As a fallback, try gentle clipboard insertion with small content chunks
      try {
        // Make sure content is a reasonable size to avoid triggering security
        const safeContent =
          content.length > 100 ? content.substring(0, 100) + "..." : content;

        // Use navigator clipboard with a timeout to be gentle
        await navigator.clipboard.writeText(safeContent);
        await new Promise((resolve) => setTimeout(resolve, 50));

        // Focus element again before paste
        element.focus();
        await new Promise((resolve) => setTimeout(resolve, 50));

        // Use document.execCommand for paste instead of keyboard shortcut
        if (document.execCommand("paste")) {
          console.log("[LoadFast] Gentle clipboard paste succeeded");
          return {
            success: true,
            method: "tiktok-gentle-clipboard",
          };
        }
      } catch (error) {
        console.error("[LoadFast] Gentle clipboard insertion failed:", error);
      }

      return {
        success: false,
        error: new Error("All insertion methods failed"),
        method: "tiktok",
      };
    } catch (error) {
      console.error("[LoadFast] Error in TikTokHandler insertText:", error);
      return {
        success: false,
        error: error as Error,
        method: "tiktok",
      };
    }
  }

  /**
   * Simulates slow typing like a real user to avoid triggering TikTok's security measures
   */
  private async simulateSlowTyping(
    element: HTMLElement,
    content: string
  ): Promise<InsertionResult> {
    try {
      console.log("[LoadFast] Simulating natural typing for TikTok");

      // Get the inner contenteditable element if we're on a higher level element
      const editorEl =
        element.querySelector(".public-DraftEditor-content") || element;

      // Find the TikTok editor root element
      const editorRoot =
        element.closest(".DraftEditor-root") ||
        editorEl.closest(".DraftEditor-root") ||
        document.querySelector(".DraftEditor-root");

      // Check for the placeholder element - important to know if we need to click first
      const placeholder =
        editorRoot?.querySelector(".public-DraftEditorPlaceholder-root") ||
        editorRoot?.querySelector(".public-DraftEditorPlaceholder-inner");
      const placeholderVisible =
        placeholder && window.getComputedStyle(placeholder).display !== "none";

      console.log("[LoadFast] TikTok editor info:", {
        editorFound: !!editorEl,
        rootFound: !!editorRoot,
        placeholderVisible,
      });

      // More aggressive approach to ensure the placeholder is cleared
      // This is critical for TikTok - the placeholder must be completely gone
      if (placeholderVisible) {
        console.log("[LoadFast] Aggressively clearing placeholder");
        try {
          // Try multiple methods to clear the placeholder

          // 1. Try clicking in different ways
          const clickEvents = [
            new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
            new MouseEvent("mouseup", { bubbles: true, cancelable: true }),
            new MouseEvent("click", { bubbles: true, cancelable: true }),
          ];

          for (const evt of clickEvents) {
            editorEl.dispatchEvent(evt);
            await new Promise((resolve) => setTimeout(resolve, 10));
          }

          // 2. Focus the editor using multiple methods
          editorEl.focus();
          if (editorEl !== document.activeElement) {
            (editorEl as HTMLElement).click();
          }

          // 3. Try to select all content to reset editor state
          document.execCommand("selectAll", false);

          // 4. Check if we can find and interact with the inner block element
          const innerBlock = editorRoot?.querySelector(
            ".public-DraftStyleDefault-block"
          );
          if (innerBlock) {
            (innerBlock as HTMLElement).focus();
            innerBlock.dispatchEvent(
              new MouseEvent("click", { bubbles: true })
            );
          }

          // 5. Force placeholder to hide via direct DOM manipulation
          if (placeholder) {
            try {
              // Try to hide via style
              (placeholder as HTMLElement).style.display = "none";

              // Also try to disable it via data attribute
              placeholder.setAttribute("data-disabled", "true");
              placeholder.setAttribute("aria-hidden", "true");
            } catch (e) {
              console.log(
                "[LoadFast] Could not modify placeholder directly:",
                e
              );
            }
          }

          // 6. If there's a sibling text element, try to focus that
          const textElements =
            editorRoot?.querySelectorAll("[data-text='true']");
          if (textElements && textElements.length > 0) {
            (textElements[0] as HTMLElement).focus();
            textElements[0].dispatchEvent(
              new MouseEvent("click", { bubbles: true })
            );
          }

          // 7. Wait a moment for all these operations to take effect
          await new Promise((resolve) => setTimeout(resolve, 100));
        } catch (e) {
          console.log("[LoadFast] Error during placeholder clearing:", e);
        }
      }

      // Strip any HTML and just extract the text content
      let plainText = content;
      if (content.includes("<p>") || content.includes("<br>")) {
        // Convert paragraphs to simple text with some spacing
        plainText = content
          .replace(/<p>/g, "")
          .replace(/<\/p>/g, " ")
          .replace(/<br\s*\/?>/g, " ");

        // Clean up any HTML tags that might remain
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = plainText;
        plainText = tempDiv.textContent || "";

        // Trim excessive whitespace but keep single spaces
        plainText = plainText.replace(/\s+/g, " ").trim();
      }

      // Limit length to reduce risk of being detected
      plainText = plainText.substring(0, Math.min(plainText.length, 100));

      console.log("[LoadFast] Using simplified content for TikTok:", plainText);

      // SIMPLIFIED: Use only the execCommand method since it works reliably
      try {
        console.log("[LoadFast] Using execCommand insertion");

        // Focus the editor
        editorEl.focus();

        // Get current selection and range to preserve cursor position
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount) {
          throw new Error("No selection found");
        }

        const range = selection.getRangeAt(0);

        // Make sure any existing text is cleared if placeholder is still there
        if (placeholderVisible) {
          document.execCommand("selectAll", false);
          document.execCommand("delete", false);
        }

        // Insert the text at the current cursor position
        if (document.execCommand("insertText", false, plainText)) {
          console.log("[LoadFast] Text insertion successful");

          // Dispatch proper input events
          editorEl.dispatchEvent(
            new InputEvent("input", {
              bubbles: true,
              cancelable: false,
              inputType: "insertText",
              data: plainText,
            })
          );

          editorEl.dispatchEvent(new Event("change", { bubbles: true }));

          // Ensure the editor stays focused and cursor is at the right position
          setTimeout(() => {
            // Make sure editor has focus
            editorEl.focus();

            // Try to position cursor at the end of the inserted text
            try {
              // Use a different approach to handle cursor positioning
              // This is more likely to work with Draft.js's internals

              // First, make sure we're dealing with text nodes
              const textNodes = this.getTextNodesIn(editorEl);

              if (textNodes.length > 0) {
                // Get the last text node - that's where we want our cursor
                const lastTextNode = textNodes[textNodes.length - 1];

                // Create a range at the end of this text node
                const range = document.createRange();
                range.setStart(
                  lastTextNode,
                  lastTextNode.textContent?.length || 0
                );
                range.setEnd(
                  lastTextNode,
                  lastTextNode.textContent?.length || 0
                );

                // Set the selection to this range
                selection.removeAllRanges();
                selection.addRange(range);

                console.log("[LoadFast] Positioned cursor at end of text");
              }
            } catch (e) {
              console.log("[LoadFast] Error positioning cursor:", e);
            }

            // Force a re-render to ensure the editor state is consistent
            this.forceEditorUpdate(editorEl);

            // Register handlers for the key events on this specific instance
            this.setupEditorSpecificKeyHandlers(editorEl);
          }, 50);

          return {
            success: true,
            method: "tiktok-execcommand",
          };
        }
      } catch (error) {
        console.log("[LoadFast] ExecCommand insertion failed:", error);
      }

      // If we got here, something went wrong - return failure
      return {
        success: false,
        error: new Error("Text insertion failed"),
        method: "tiktok-failed",
      };
    } catch (error) {
      console.error("[LoadFast] Error during TikTok insertion:", error);
      throw error;
    }
  }

  /**
   * Helper method to get all text nodes in an element
   */
  private getTextNodesIn(element: Node): Text[] {
    const textNodes: Text[] = [];

    try {
      const walk = document.createTreeWalker(
        element,
        NodeFilter.SHOW_TEXT,
        null
      );

      let node: Node | null = walk.nextNode();
      while (node) {
        if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
          textNodes.push(node as Text);
        }
        node = walk.nextNode();
      }
    } catch (e) {
      console.log("[LoadFast] Error getting text nodes:", e);
    }

    return textNodes;
  }

  /**
   * Force the editor to update its visible state
   */
  private forceEditorUpdate(editorEl: HTMLElement): void {
    try {
      // Try various methods to force a refresh of the editor

      // 1. Dispatch input event
      editorEl.dispatchEvent(new Event("input", { bubbles: true }));

      // 2. Trigger focus events
      editorEl.dispatchEvent(new Event("blur", { bubbles: true }));
      editorEl.dispatchEvent(new Event("focus", { bubbles: true }));

      // 3. Try to force a change event
      editorEl.dispatchEvent(new Event("change", { bubbles: true }));
    } catch (error) {
      console.log("[LoadFast] Error forcing editor update:", error);
    }
  }

  /**
   * A direct approach to inserting content into TikTok's Draft.js editor
   * This is similar to how competitor extensions may be achieving insertion
   */
  private async directDraftJsInsertion(
    editorEl: HTMLElement,
    editorRoot: Element | null,
    content: string
  ): Promise<boolean> {
    try {
      console.log("[LoadFast] Attempting direct Draft.js insertion");

      // First, try to find the Draft.js editor instance
      // 1. Look for the React component instance
      const root = editorRoot || editorEl.closest(".DraftEditor-root");
      if (!root) return false;

      // Check if TikTok has exposed the Draft.js editor through standard methods
      let draftEditor: any = null;

      // TikTok may be using React's __reactInternalInstance or __reactFiber properties
      const reactKeys = Object.keys(root).filter(
        (key) =>
          key.startsWith("__react") ||
          key.includes("fiber") ||
          key.includes("internal")
      );

      // Get the actual React instance
      for (const key of reactKeys) {
        try {
          const instance = (root as any)[key];
          if (instance && typeof instance === "object") {
            // Find Draft.js editor in the React component tree
            draftEditor = this.findDraftJsEditorInReactTree(instance);
            if (draftEditor) {
              console.log("[LoadFast] Found Draft.js editor in React tree");
              break;
            }
          }
        } catch (e) {
          // Continue to next method
        }
      }

      // If we found the editor instance, try to use it directly
      if (draftEditor) {
        // Prepare text content
        let plainText = content;
        if (content.includes("<p>") || content.includes("<br>")) {
          // Create a temp div to extract text
          const tempDiv = document.createElement("div");
          tempDiv.innerHTML = content;
          plainText = tempDiv.textContent || "";
          plainText = plainText.trim();
        }

        // Try to use Draft.js APIs directly
        if (
          typeof draftEditor.setEditorState === "function" &&
          typeof draftEditor.getEditorState === "function"
        ) {
          // Get current state
          const editorState = draftEditor.getEditorState();

          // First, determine if we have access to Draft.js modules
          if (this.hasDraftJsModules()) {
            try {
              // Use proper Draft.js content manipulation
              return this.insertWithDraftJsModules(draftEditor, plainText);
            } catch (e) {
              console.log("[LoadFast] Draft.js module insertion failed:", e);
            }
          }

          // If that didn't work, fallback to a clean method that should work
          if (document.execCommand) {
            // First focus the element
            editorEl.focus();

            // Try to clear current content if any
            document.execCommand("selectAll", false);
            document.execCommand("delete", false);

            // Insert the new content
            document.execCommand("insertText", false, plainText);

            // Dispatch proper events
            editorEl.dispatchEvent(new Event("input", { bubbles: true }));
            editorEl.dispatchEvent(new Event("change", { bubbles: true }));

            return true;
          }
        }
      }

      // If we couldn't use the React/Draft.js approach, try a direct DOM method
      // This is likely how some extensions work - by directly manipulating DOM
      try {
        // Find the contentEditable DIV that actually holds the content
        const contentDiv =
          editorRoot?.querySelector(".public-DraftEditor-content") || editorEl;

        // Find the block element
        const blockElement =
          contentDiv.querySelector(".public-DraftStyleDefault-block") ||
          contentDiv.querySelector("[data-block='true']");

        if (blockElement) {
          // If there's a block element, replace its content
          blockElement.textContent = content;

          // Create and dispatch synthetic input events
          contentDiv.dispatchEvent(new Event("input", { bubbles: true }));
          contentDiv.dispatchEvent(new Event("change", { bubbles: true }));

          return true;
        }
      } catch (e) {
        console.log("[LoadFast] Direct DOM insertion failed:", e);
      }

      return false;
    } catch (error) {
      console.error("[LoadFast] Direct Draft.js insertion error:", error);
      return false;
    }
  }

  /**
   * Helper to find the Draft.js editor instance in the React component tree
   */
  private findDraftJsEditorInReactTree(node: any): any {
    if (!node) return null;

    // Check if this node has Draft.js editor properties
    if (
      node.memoizedProps &&
      (node.memoizedProps.editorState ||
        node.memoizedProps.contentState ||
        node.memoizedProps.editor)
    ) {
      return node.memoizedProps.editor || node.stateNode;
    }

    // Check if this is a Draft.js editor component
    if (
      node.stateNode &&
      (typeof node.stateNode.getEditorState === "function" ||
        typeof node.stateNode.update === "function")
    ) {
      return node.stateNode;
    }

    // Recursively check children
    if (node.child) {
      const result = this.findDraftJsEditorInReactTree(node.child);
      if (result) return result;
    }

    // Check siblings
    if (node.sibling) {
      const result = this.findDraftJsEditorInReactTree(node.sibling);
      if (result) return result;
    }

    return null;
  }

  /**
   * Helper to check if we have access to Draft.js modules
   */
  private hasDraftJsModules(): boolean {
    return (
      !!(window as any).Draft ||
      !!(window as any).DraftJS ||
      !!(window as any).__DRAFT_GKX
    );
  }

  /**
   * Insert content using Draft.js modules if available
   */
  private insertWithDraftJsModules(draftEditor: any, text: string): boolean {
    // This would be implemented if we had access to the Draft.js modules
    // For now, this is a placeholder that would use the Draft.js APIs directly
    // if they were available in the global scope

    // Most likely, TikTok hasn't exposed these APIs, but we should check

    return false;
  }

  /**
   * Helper to get the proper keyboard event properties for a character
   */
  private getKeyInfoForChar(char: string): {
    key: string;
    code: string;
    keyCode: number;
    shiftKey: boolean;
  } {
    // Common characters mapping
    const upperCase = char >= "A" && char <= "Z";
    const lowerCase = char >= "a" && char <= "z";
    const isDigit = char >= "0" && char <= "9";

    // Default values
    let keyInfo = {
      key: char,
      code: "",
      keyCode: char.charCodeAt(0),
      shiftKey: upperCase,
    };

    if (upperCase || lowerCase) {
      // For letters
      const letter = char.toUpperCase();
      keyInfo.code = `Key${letter}`;
      keyInfo.keyCode = letter.charCodeAt(0);
    } else if (isDigit) {
      // For digits
      keyInfo.code = `Digit${char}`;
      keyInfo.keyCode = 48 + parseInt(char, 10);
    } else {
      // Handle special characters
      switch (char) {
        case " ":
          keyInfo.code = "Space";
          keyInfo.keyCode = 32;
          break;
        case ".":
          keyInfo.code = "Period";
          keyInfo.keyCode = 190;
          break;
        case ",":
          keyInfo.code = "Comma";
          keyInfo.keyCode = 188;
          break;
        case "!":
          keyInfo.code = "Digit1";
          keyInfo.keyCode = 49;
          keyInfo.shiftKey = true;
          break;
        case "@":
          keyInfo.code = "Digit2";
          keyInfo.keyCode = 50;
          keyInfo.shiftKey = true;
          break;
        default:
          keyInfo.code = "Unidentified";
      }
    }

    return keyInfo;
  }

  private getDraftEditor(element: HTMLElement): any {
    // Try to find the Draft.js editor instance in various places
    try {
      // Check window.__draftEditor first (some implementations store it here)
      if ((window as any).__draftEditor) {
        return (window as any).__draftEditor;
      }

      // Check if the element has the editor instance in data attribute
      if (element.dataset.draftEditor) {
        try {
          return JSON.parse(element.dataset.draftEditor);
        } catch (e) {
          // If it's not valid JSON, it might be a reference
          return (window as any)[element.dataset.draftEditor];
        }
      }

      // Check parent elements for Draft.js root
      const root = element.closest(".DraftEditor-root");
      if (root && (root as any).__draftEditor) {
        return (root as any).__draftEditor;
      }

      // Check for Draft.js properties on the element itself
      if ((element as any).__draftEditor) {
        return (element as any).__draftEditor;
      }

      // Look for React instance with Draft.js
      if (
        (window as any).React &&
        (window as any).React.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED
      ) {
        // Attempt to find React component with Draft.js
        // This is a last resort and not very reliable
      }

      return null;
    } catch (error) {
      console.error("[LoadFast] Error getting Draft.js editor:", error);
      return null;
    }
  }

  private processParagraphsForDraftJs(text: string): string {
    // Check if this is HTML with paragraphs
    if (text.includes("<p>")) {
      console.log("[LoadFast] Processing HTML with paragraph tags for TikTok");

      // Extract paragraphs from HTML
      const paragraphs = this.extractParagraphsFromHtml(text);
      console.log("[LoadFast] Extracted paragraphs:", paragraphs);

      // Join paragraphs with line breaks for Draft.js
      return paragraphs.join("\n");
    }

    return text;
  }

  private extractParagraphsFromHtml(html: string): string[] {
    console.log("[LoadFast] Extracting paragraphs from HTML:", html);

    // Check if this HTML has proper paragraph structure
    const hasParagraphTags = /<p>.*?<\/p>/.test(html);
    console.log("[LoadFast] Is paragraph structure:", hasParagraphTags);

    if (hasParagraphTags) {
      console.log("[LoadFast] Processing HTML with paragraph tags");

      // Create a temporary div to parse the HTML
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = html;

      // Extract text from each paragraph
      const paragraphElements = tempDiv.querySelectorAll("p");
      console.log(
        "[LoadFast] Found",
        paragraphElements.length,
        "paragraph elements"
      );

      const paragraphs: string[] = [];
      paragraphElements.forEach((p, index) => {
        console.log(`[LoadFast] Paragraph ${index + 1}:`, p.textContent);
        // Get text content and trim whitespace
        const text = p.textContent?.trim() || "";
        paragraphs.push(text);
      });

      return paragraphs;
    } else {
      // For non-paragraph HTML, just extract text
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = html;
      return [tempDiv.textContent || ""];
    }
  }

  public cleanup(): void {
    // Remove event listeners
    if (this.handleKeyDown) {
      document.removeEventListener("keydown", this.handleKeyDown);
      this.handleKeyDown = null;
    }

    if (this.handleInput) {
      document.removeEventListener("input", this.handleInput);
      this.handleInput = null;
    }

    // Remove editor-specific handlers from any elements that might have them
    const editorElements = document.querySelectorAll(
      ".public-DraftEditor-content"
    );
    editorElements.forEach((el) => {
      (el as HTMLElement).removeEventListener(
        "keydown",
        this.handleEditorKeyDown
      );
    });

    // Reset state
    this.triggerBuffer = "";
    this.isProcessing = false;
    this._isInitialized = false;

    // Remove data-handler attribute if it's set to tiktok
    if (document.documentElement.getAttribute("data-handler") === "tiktok") {
      document.documentElement.removeAttribute("data-handler");
    }

    // Call parent cleanup
    super.cleanup();
  }

  public isHandlerInitialized(): boolean {
    return this._isInitialized;
  }

  /**
   * Set up specific key handlers for an editor instance
   * This ensures proper keyboard functionality after insertion
   */
  private setupEditorSpecificKeyHandlers(editorEl: HTMLElement): void {
    // Remove existing handlers first if any
    editorEl.removeEventListener("keydown", this.handleEditorKeyDown);

    // Add keydown handler with capture to handle key events before TikTok does
    editorEl.addEventListener("keydown", this.handleEditorKeyDown, {
      capture: true,
    });

    console.log("[LoadFast] Added editor-specific key handlers");
  }
}
