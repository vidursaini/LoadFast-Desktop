import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertionResult } from "../types/insertionResult";
import { CURSOR_MARKER } from "../../utils/cursorUtils";
import { InsertOptions, FormatType } from "../formatting/types/FormattingTypes";

export class GmailHandler extends BaseHandler {
  private static instance: GmailHandler | null = null;
  private observer: MutationObserver | null = null;
  private buffer: string = "";
  private isProcessing: boolean = false;
  private boundHandleKeydown: (event: KeyboardEvent) => void;
  private boundHandleInput: (event: Event) => void;

  constructor() {
    const gmailCapabilities: Partial<EditorCapabilities> = {
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: false,
      requiresFocus: true,
      requiresDelay: false,
      customEvents: ["input"],
      preventDefaultEvents: [],
      hasCustomPaste: false,
    };
    super(gmailCapabilities as EditorCapabilities);

    this.boundHandleKeydown = this.handleKeyDown.bind(this);
    this.boundHandleInput = this.handleInput.bind(this);

    // Set data-handler attribute to ensure this handler takes precedence
    // This will prevent the UniversalHandler from activating on Gmail
    if (window.location.hostname.includes("mail.google.com")) {
      // Remove any existing handler flag first
      if (document.documentElement.getAttribute("data-handler")) {
        console.log("[LoadFast] Replacing existing handler with GmailHandler");
        document.documentElement.removeAttribute("data-handler");
      }

      // Set our handler flag
      document.documentElement.setAttribute("data-handler", "gmail");
      console.log("[LoadFast] Set handler to gmail");
    }
  }

  public static getInstance(): GmailHandler {
    if (!GmailHandler.instance) {
      GmailHandler.instance = new GmailHandler();
    }
    return GmailHandler.instance;
  }

  private waitForIframeLoad(iframe: HTMLIFrameElement): Promise<Document> {
    return new Promise((resolve) => {
      if (iframe.contentDocument?.readyState === "complete") {
        resolve(iframe.contentDocument);
        return;
      }

      iframe.addEventListener(
        "load",
        () => {
          resolve(iframe.contentDocument as Document);
        },
        { once: true }
      );
    });
  }

  private async attachIframeListeners(iframe: HTMLIFrameElement) {
    try {
      const iframeDoc = await this.waitForIframeLoad(iframe);

      if (!iframeDoc) {
        console.error("[LoadFast] Could not access iframe document");
        return;
      }

      console.log("[LoadFast] Attaching listeners to iframe:", {
        className: iframe.className,
        readyState: iframeDoc.readyState,
      });

      // Create a wrapper for the keydown handler that works with Event
      const keydownWrapper = (e: Event) => {
        if (e instanceof KeyboardEvent) {
          e.stopPropagation();
          this.boundHandleKeydown(e);
        }
      };

      // Add capture phase listeners to both document and window of the iframe
      iframeDoc.addEventListener("keydown", keydownWrapper, {
        capture: true,
        passive: false,
      });
      iframeDoc.defaultView?.addEventListener("keydown", keydownWrapper, {
        capture: true,
        passive: false,
      });

      // Add input listeners
      iframeDoc.addEventListener("input", this.boundHandleInput, {
        capture: true,
        passive: false,
      });
      iframeDoc.defaultView?.addEventListener("input", this.boundHandleInput, {
        capture: true,
        passive: false,
      });
    } catch (error) {
      console.error("[LoadFast] Error attaching iframe listeners:", error);
    }
  }

  public initialize(): boolean {
    try {
      console.log("[LoadFast] Initializing GmailHandler...");

      // Add global event listeners with capture
      document.addEventListener("keydown", this.boundHandleKeydown, {
        capture: true,
        passive: false,
      });
      document.addEventListener("input", this.boundHandleInput, {
        capture: true,
        passive: false,
      });

      // Add observer for dynamic editor detection
      this.observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (mutation.type === "childList") {
            mutation.addedNodes.forEach((node) => {
              if (node instanceof HTMLElement) {
                // Check the element itself
                if (this.isValidEditor(node)) {
                  console.log("[LoadFast] Found editor in mutation:", node);
                }

                // Also check child elements for contenteditable elements
                // This is particularly important for reply/forward editors which may be nested
                const editableElements = node.querySelectorAll(
                  '[contenteditable="true"]'
                );
                editableElements.forEach((el) => {
                  if (el instanceof HTMLElement && this.isValidEditor(el)) {
                    console.log(
                      "[LoadFast] Found nested editor in mutation:",
                      el
                    );
                  }
                });

                // Check for specific reply/forward containers
                const replyContainers = node.querySelectorAll(
                  '[role="textbox"], [aria-label*="Message Body"], [aria-label*="Reply"], [aria-label*="Forward"]'
                );
                replyContainers.forEach((el) => {
                  if (el instanceof HTMLElement && this.isValidEditor(el)) {
                    console.log(
                      "[LoadFast] Found reply/forward editor container:",
                      el
                    );
                  }
                });
              }
            });
          } else if (mutation.type === "attributes") {
            // Check attribute changes that might indicate an editor becoming active
            if (
              mutation.attributeName === "contenteditable" ||
              mutation.attributeName === "role" ||
              mutation.attributeName === "aria-label"
            ) {
              const element = mutation.target as HTMLElement;
              if (this.isValidEditor(element)) {
                console.log(
                  "[LoadFast] Editor detected after attribute change:",
                  element
                );
              }
            }
          }
        });
      });

      // Observe body for editor elements
      this.observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["contenteditable", "class", "role", "aria-label"],
      });

      // Try to find existing editors that might already be in the DOM
      this.findExistingEditors();

      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing GmailHandler:", error);
      return false;
    }
  }

  private findExistingEditors(): void {
    // Find all potential editor elements that already exist
    const selectors = [
      '[contenteditable="true"]',
      '[role="textbox"]',
      '[aria-label*="Message Body"]',
      '[aria-label*="Compose email"]',
      '[aria-label*="Reply"]',
      '[aria-label*="Forward"]',
    ];

    selectors.forEach((selector) => {
      document.querySelectorAll(selector).forEach((element) => {
        if (element instanceof HTMLElement && this.isValidEditor(element)) {
          console.log("[LoadFast] Found existing editor:", element);
        }
      });
    });
  }

  private isValidEditor(element: HTMLElement): boolean {
    // Skip checking iframes directly
    if (element instanceof HTMLIFrameElement) {
      return false;
    }

    // Ensure we're on Gmail
    if (!window.location.hostname.includes("mail.google.com")) {
      return false;
    }

    // Check for Gmail compose or reply editor
    if (element.isContentEditable) {
      // Get role and aria attributes
      const role = element.getAttribute("role");
      const ariaLabel = element.getAttribute("aria-label");

      // Log detailed information about potential editor elements
      console.log("[LoadFast] Potential Gmail editor detected:", {
        tag: element.tagName,
        role: role,
        ariaLabel: ariaLabel,
        classes: element.className,
        isContentEditable: element.isContentEditable,
        parent: element.parentElement?.className,
      });

      // Specific checks for Gmail editors (both compose and reply/forward)
      const isComposeEditor =
        role === "textbox" ||
        (ariaLabel &&
          (ariaLabel.includes("Message Body") ||
            ariaLabel.includes("Compose email")));

      const isReplyEditor =
        role === "textbox" ||
        (ariaLabel &&
          (ariaLabel.includes("Message Body") ||
            ariaLabel.includes("Reply") ||
            ariaLabel.includes("Forward")));

      if (isComposeEditor || isReplyEditor) {
        console.log("[LoadFast] Gmail editor confirmed:", {
          isComposeEditor,
          isReplyEditor,
        });
        return true;
      }

      // Fallback for any contenteditable in Gmail
      if (
        element.hasAttribute("contenteditable") &&
        element.getAttribute("contenteditable") === "true"
      ) {
        console.log("[LoadFast] Gmail editor detected via contenteditable");
        return true;
      }
    }

    return false;
  }

  private handleKeyDown(event: KeyboardEvent): void {
    let target = event.target as HTMLElement;

    // Log more details about the event target and path
    console.log("[LoadFast] Keydown event:", {
      key: event.key,
      target: target.tagName,
      className: target.className,
      role: target.getAttribute("role"),
      contenteditable: target.isContentEditable,
      path: event.composedPath().map((el) => ({
        tagName: (el as HTMLElement)?.tagName,
        className: (el as HTMLElement)?.className,
        role: (el as HTMLElement)?.getAttribute?.("role"),
      })),
    });

    if (!this.isValidEditor(target)) {
      console.log("[LoadFast] Not a valid editor, skipping keydown");
      return;
    }

    if (event.defaultPrevented) {
      console.log("[LoadFast] Event was already handled, skipping");
      return;
    }

    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      this.buffer += event.key;
      console.log("[LoadFast] Buffer updated:", this.buffer);
      void this.checkTriggers(target);
    } else if (event.key === "Backspace") {
      this.buffer = this.buffer.slice(0, -1);
      console.log("[LoadFast] Buffer after backspace:", this.buffer);
    } else if (
      event.key === " " ||
      event.key === "Enter" ||
      this.buffer.length > 30
    ) {
      console.log("[LoadFast] Resetting buffer due to:", event.key);
      this.buffer = "";
    }
  }

  private handleInput(event: Event): void {
    const target = event.target as HTMLElement;
    console.log("[LoadFast] Input event:", {
      target: target.tagName,
      className: target.className,
    });

    if (!this.isValidEditor(target)) {
      return;
    }

    if (event instanceof InputEvent && event.data) {
      console.log("[LoadFast] Input in editor:", event.data);
    }
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    if (this.isProcessing) {
      console.log("[LoadFast] Already checking triggers, skipping");
      return;
    }

    try {
      this.isProcessing = true;
      console.log("[LoadFast] Checking triggers with buffer:", this.buffer);

      const snippets = await this.getSnippets();

      console.log("[LoadFast] Retrieved snippets:", snippets);

      for (const snippet of snippets) {
        if (this.buffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] Trigger matched:", {
            trigger: snippet.trigger,
            content: snippet.content,
          });

          // Determine if there's a space before this trigger
          const hasSpaceBeforeTrigger =
            this.buffer.length > snippet.trigger.length &&
            this.buffer[this.buffer.length - snippet.trigger.length - 1] ===
              " ";

          console.log("[LoadFast] Space analysis:", {
            buffer: this.buffer,
            hasSpaceBeforeTrigger,
            charBeforeTrigger:
              this.buffer.length > snippet.trigger.length
                ? this.buffer[this.buffer.length - snippet.trigger.length - 1]
                : "none",
          });

          // Delete the trigger first
          const deleteSuccess = await this.deleteTriggerWord(
            element,
            snippet.trigger,
            hasSpaceBeforeTrigger
          );

          console.log("[LoadFast] Trigger deletion result:", deleteSuccess);

          if (deleteSuccess) {
            const hasHTMLTags = /<[a-z][\s\S]*>/i.test(snippet.content);
            const hasCursorMarker = snippet.content.includes(CURSOR_MARKER);

            // Determine final content to insert with correct spacing
            let contentToInsert = snippet.content;

            // Handle space preservation based on content type and original space presence
            if (hasSpaceBeforeTrigger) {
              if (hasHTMLTags) {
                // For HTML content, handle space via special parameter
                // The insertText method will add the space in the right place
                console.log("[LoadFast] Will preserve space for HTML content");
              } else {
                // For plain text, just add the space directly
                contentToInsert = " " + contentToInsert;
                console.log("[LoadFast] Adding space directly to plain text");
              }
            }

            // Insert the content with appropriate options
            const insertResult = await this.insertText(
              element,
              contentToInsert,
              {
                format: hasHTMLTags ? "html" : ("plainText" as FormatType),
                preserveFormatting: true,
                preserveSpace: hasSpaceBeforeTrigger && hasHTMLTags,
                hasCursorMarker: hasCursorMarker,
              }
            );

            console.log("[LoadFast] Insertion result:", insertResult);
          }

          this.buffer = "";
          break;
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error in checkTriggers:", error);
    } finally {
      this.isProcessing = false;
    }
  }

  protected async deleteTriggerWord(
    element: HTMLElement,
    trigger: string,
    hasSpaceBefore: boolean = false
  ): Promise<boolean> {
    try {
      // For Gmail: Use range-based deletion
      const selection = element.ownerDocument?.getSelection();
      if (!selection?.rangeCount) return false;

      const range = selection.getRangeAt(0);
      const deleteRange = range.cloneRange();

      // Log information about the current selection
      console.log("[LoadFast] Deleting trigger - selection info:", {
        trigger,
        triggerLength: trigger.length,
        startContainer: range.startContainer.nodeName,
        startOffset: range.startOffset,
        hasSpaceBefore,
      });

      // Check if we're in a text node
      if (range.startContainer.nodeType === Node.TEXT_NODE) {
        const textContent = range.startContainer.textContent || "";
        const startPos = range.startOffset;

        // Get text before cursor
        const textBeforeCursor = textContent.substring(0, startPos);
        console.log("[LoadFast] Text before cursor:", {
          text: textBeforeCursor,
          endsWithTrigger: textBeforeCursor.endsWith(trigger),
        });

        // Find the trigger position - prefer exact match at the end
        let triggerPos = -1;

        // Check for exact match at end first
        if (textBeforeCursor.endsWith(trigger)) {
          triggerPos = startPos - trigger.length;
        } else {
          // If not at end, find the last occurrence
          triggerPos = textBeforeCursor.lastIndexOf(trigger);

          // Make sure this is the right occurrence (nothing but spaces after it)
          if (triggerPos >= 0) {
            const textAfterTrigger = textBeforeCursor.substring(
              triggerPos + trigger.length
            );
            if (textAfterTrigger.trim() !== "") {
              // There's non-space content after this, not the trigger we want
              triggerPos = -1;
            }
          }
        }

        if (triggerPos >= 0) {
          // Delete ONLY the trigger text itself
          deleteRange.setStart(range.startContainer, triggerPos);
          deleteRange.setEnd(range.startContainer, triggerPos + trigger.length);

          console.log("[LoadFast] Deleting exact trigger at position:", {
            position: triggerPos,
            textToDelete: textContent.substring(
              triggerPos,
              triggerPos + trigger.length
            ),
          });
        } else {
          // Fallback - just delete the expected length from cursor position
          console.log("[LoadFast] Using fallback deletion approach");
          deleteRange.setStart(
            range.startContainer,
            Math.max(0, startPos - trigger.length)
          );
          deleteRange.setEnd(range.startContainer, startPos);
        }
      } else {
        // Not in a text node, use simple offset calculation
        deleteRange.setStart(
          range.startContainer,
          Math.max(0, range.startOffset - trigger.length)
        );
        deleteRange.setEnd(range.startContainer, range.startOffset);
      }

      // Log exactly what we're about to delete
      const deleteContents = deleteRange.toString();
      console.log("[LoadFast] About to delete:", {
        content: deleteContents,
        length: deleteContents.length,
        expectedLength: trigger.length,
      });

      // Delete the trigger text
      deleteRange.deleteContents();

      return true;
    } catch (error) {
      console.error("[LoadFast] Error deleting trigger:", error);
      return false;
    }
  }

  public async insertText(
    element: HTMLElement,
    text: string,
    options?: InsertOptions & {
      preserveSpace?: boolean;
      hasCursorMarker?: boolean;
    }
  ): Promise<InsertionResult> {
    try {
      // Process cursor marker if present
      let cursorPosition = -1;
      let processedText = text;
      let hasCursorMarker = options?.hasCursorMarker || false;

      if (hasCursorMarker) {
        // Special handling for cursor markers wrapped in spans (for Gmail)
        // Look for pattern like <span class="cursor-marker"...>{cursor}</span>
        const spanCursorRegex =
          /<span[^>]*class="cursor-marker"[^>]*>.*?\{cursor\}.*?<\/span>/i;

        if (spanCursorRegex.test(text)) {
          console.log("[LoadFast] Detected cursor marker in a span element");

          // Simpler approach: just remove the entire span
          processedText = text.replace(spanCursorRegex, "");

          // Create a temporary element to determine cursor position
          const tempDiv = document.createElement("div");

          // We'll insert a special marker at the position where the span was removed
          // First get the original HTML
          tempDiv.innerHTML = text;
          const cursorSpan = tempDiv.querySelector("span.cursor-marker");

          if (cursorSpan) {
            // Replace the span with a marker character
            const marker = document.createTextNode("\uFEFF"); // Zero-width non-breaking space
            cursorSpan.parentNode?.replaceChild(marker, cursorSpan);

            // Get the text content up to our marker to determine cursor position
            const textContent = tempDiv.textContent || "";
            const markerPos = textContent.indexOf("\uFEFF");

            if (markerPos !== -1) {
              cursorPosition = markerPos;
              hasCursorMarker = true;

              console.log("[LoadFast] Simplified cursor handling:", {
                cursorPosition,
                originalHTML: text,
                processedHTML: processedText,
              });
            } else {
              // Fall back to standard processing if marker not found
              const cursorInfo = this.processCursorInContent(
                element,
                text,
                options
              );
              processedText = cursorInfo.processedText;
              hasCursorMarker = cursorInfo.hasCursorMarker;
              cursorPosition = cursorInfo.cursorPosition;
            }
          } else {
            // If we can't find the span for some reason, use standard processing
            const cursorInfo = this.processCursorInContent(
              element,
              text,
              options
            );
            processedText = cursorInfo.processedText;
            hasCursorMarker = cursorInfo.hasCursorMarker;
            cursorPosition = cursorInfo.cursorPosition;
          }
        } else {
          // Use the BaseHandler's cursor processing method for normal cursor markers
          const cursorInfo = this.processCursorInContent(
            element,
            text,
            options
          );
          processedText = cursorInfo.processedText;
          hasCursorMarker = cursorInfo.hasCursorMarker;
          cursorPosition = cursorInfo.cursorPosition;

          console.log("[LoadFast] Processed cursor marker:", {
            hasCursorMarker,
            cursorPosition,
            originalText: text,
            processedText,
          });
        }
      }

      // For Gmail: Focus the element first to ensure it receives input
      element.focus();

      const doc = element.ownerDocument;
      if (!doc) {
        throw new Error("Cannot access document");
      }

      // Get current selection
      const selection = doc.getSelection();
      if (!selection?.rangeCount) {
        throw new Error("No selection found");
      }

      // Debug current selection
      console.log("[LoadFast] Selection before insertion:", {
        focusNode: selection.focusNode?.nodeName,
        focusOffset: selection.focusOffset,
      });

      if (options?.format === "html") {
        // Handle HTML insertion with or without space
        let contentToInsert = processedText;

        if (options.preserveSpace) {
          // Add a space before HTML content
          // Gmail's contenteditable behaves differently with HTML
          if (processedText.startsWith("<")) {
            // Insert a non-breaking space as separate text node before HTML
            const range = selection.getRangeAt(0);
            const spaceNode = doc.createTextNode(" ");
            range.insertNode(spaceNode);

            // Now insert HTML at the new cursor position
            doc.execCommand("insertHTML", false, processedText);
          } else {
            // Already has text before HTML tags, just add space
            contentToInsert = " " + processedText;
            doc.execCommand("insertHTML", false, contentToInsert);
          }
        } else {
          // No space needed, regular insertion
          doc.execCommand("insertHTML", false, processedText);
        }
      } else {
        // Plain text insertion - execCommand respects spaces
        if (!doc.execCommand("insertText", false, processedText)) {
          // Fallback method if execCommand fails
          console.log("[LoadFast] execCommand failed, using DOM insertion");

          const range = selection.getRangeAt(0);
          const textNode = doc.createTextNode(processedText);
          range.insertNode(textNode);

          // Move cursor to end of inserted text
          range.setStartAfter(textNode);
          range.setEndAfter(textNode);

          selection.removeAllRanges();
          selection.addRange(range);
        }

        // Position cursor correctly using requestAnimationFrame (more reliable)
        window.requestAnimationFrame(() => {
          try {
            // Find our inserted text
            const textNodes = [];
            const walk = doc.createTreeWalker(
              element,
              NodeFilter.SHOW_TEXT,
              null
            );

            let node;
            while ((node = walk.nextNode())) {
              if (
                node.textContent &&
                node.textContent.includes(processedText)
              ) {
                textNodes.push(node);
              }
            }

            if (textNodes.length > 0 && !hasCursorMarker) {
              // Use the last matching node (most likely our insertion)
              const lastNode = textNodes[textNodes.length - 1];

              // Position cursor at the end of this text
              const newRange = doc.createRange();
              newRange.setStart(lastNode, (lastNode as Text).length);
              newRange.setEnd(lastNode, (lastNode as Text).length);

              selection.removeAllRanges();
              selection.addRange(newRange);

              console.log("[LoadFast] Cursor positioned at end of text:", {
                textContent: lastNode.textContent,
              });
            }
          } catch (e) {
            console.error("[LoadFast] Error positioning cursor:", e);
          }
        });
      }

      // If a cursor marker was processed, position the cursor accordingly
      if (hasCursorMarker && cursorPosition >= 0) {
        // Use BaseHandler's cursor positioning method
        // Slight delay to ensure content is properly inserted first
        setTimeout(() => {
          this.positionCursorAfterInsertion(
            element,
            cursorPosition,
            element.isContentEditable
          );
          console.log(
            "[LoadFast] Positioned cursor at marker position:",
            cursorPosition
          );
        }, 50);
      }

      // Trigger input event so Gmail knows content changed
      element.dispatchEvent(new InputEvent("input", { bubbles: true }));

      return {
        success: true,
        method: options?.format === "html" ? "html" : "execCommand",
      };
    } catch (error) {
      console.error("[LoadFast] Error inserting text:", error);
      return {
        success: false,
        method: "contenteditable",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  public cleanup(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    // Remove listeners from main document
    document.removeEventListener("keydown", this.boundHandleKeydown, true);
    document.removeEventListener("input", this.boundHandleInput, true);

    // Remove listeners from iframes
    document.querySelectorAll("iframe").forEach((iframe) => {
      try {
        const iframeDoc =
          iframe.contentDocument || iframe.contentWindow?.document;
        if (iframeDoc) {
          iframeDoc.removeEventListener(
            "keydown",
            this.boundHandleKeydown,
            true
          );
          iframeDoc.removeEventListener("input", this.boundHandleInput, true);
        }
      } catch (error) {
        console.error("[LoadFast] Error cleaning up iframe listeners:", error);
      }
    });

    this.buffer = "";
    this.isProcessing = false;
    super.cleanup();
  }
}
