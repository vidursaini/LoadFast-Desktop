import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertionResult } from "../types/insertionResult";
import { InsertOptions } from "../formatting/types/FormattingTypes";

export class GeminiHandler extends BaseHandler {
  private static instance: GeminiHandler | null = null;
  private observer: MutationObserver | null = null;
  private buffer: string = "";
  private isProcessing: boolean = false;
  private boundHandleKeydown: (event: KeyboardEvent) => void;
  private boundHandleInput: (event: Event) => void;
  private _isInitialized: boolean = false;

  constructor() {
    const geminiCapabilities: Partial<EditorCapabilities> = {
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
    };
    super(geminiCapabilities as EditorCapabilities);

    // Set data-handler attribute more aggressively to ensure exclusivity
    document.documentElement.setAttribute("data-handler", "gemini");
    document.documentElement.setAttribute("data-exclusive-handler", "true");
    console.log("[LoadFast] Set handler to gemini (exclusive mode)");

    this.boundHandleKeydown = this.handleKeyDown.bind(this);
    this.boundHandleInput = this.handleInput.bind(this);

    // Add listener for the cleanup event to prevent other handlers from initializing
    document.addEventListener(
      "loadfast:cleanup-other-handlers",
      (event: Event) => {
        const customEvent = event as CustomEvent;
        if (
          customEvent.detail &&
          customEvent.detail.exclusiveHandler !== "gemini"
        ) {
          console.log(
            "[LoadFast] Another handler is trying to take over, but Gemini handler is exclusive"
          );
          // Re-establish our ownership
          document.documentElement.setAttribute("data-handler", "gemini");
          document.documentElement.setAttribute(
            "data-exclusive-handler",
            "true"
          );
        }
      }
    );
  }

  public static getInstance(): GeminiHandler {
    if (!GeminiHandler.instance) {
      GeminiHandler.instance = new GeminiHandler();
    }
    return GeminiHandler.instance;
  }

  public initialize(): boolean {
    // If already initialized, just return true immediately
    if (this._isInitialized) {
      console.log("[LoadFast] GeminiHandler already initialized");

      // Re-establish ownership to ensure we remain the active handler
      document.documentElement.setAttribute("data-handler", "gemini");
      document.documentElement.setAttribute("data-exclusive-handler", "true");

      return true;
    }

    // Prevent multiple initializations
    const alreadyInitializing = document.documentElement.hasAttribute(
      "data-gemini-initializing"
    );
    if (alreadyInitializing) {
      console.log(
        "[LoadFast] GeminiHandler is already in the process of initializing"
      );
      return true;
    }

    document.documentElement.setAttribute("data-gemini-initializing", "true");

    try {
      console.log("[LoadFast] Initializing GeminiHandler...");

      // Disable any other handlers that might be active
      this.disableOtherHandlers();

      // Add global event listeners with capture
      document.addEventListener("keydown", this.boundHandleKeydown, {
        capture: true,
        passive: false,
      });
      document.addEventListener("input", this.boundHandleInput, {
        capture: true,
        passive: false,
      });

      // Listen for focus events to detect when editor gains focus
      document.addEventListener(
        "focus",
        (event) => {
          if (
            event.target instanceof HTMLElement &&
            this.isValidEditor(event.target)
          ) {
            console.log("[LoadFast] Detected focus on Gemini editor element");
            // Re-establish ownership when the editor gains focus
            document.documentElement.setAttribute("data-handler", "gemini");
            document.documentElement.setAttribute(
              "data-exclusive-handler",
              "true"
            );
          }
        },
        true
      );

      // Add observer for dynamic editor detection
      this.observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (mutation.type === "childList") {
            mutation.addedNodes.forEach((node) => {
              if (node instanceof HTMLElement) {
                // Check the element itself
                if (this.isValidEditor(node)) {
                  console.log("[LoadFast] Found editor in mutation:", node);
                  // Re-establish ownership when new editors are detected
                  document.documentElement.setAttribute(
                    "data-handler",
                    "gemini"
                  );
                  document.documentElement.setAttribute(
                    "data-exclusive-handler",
                    "true"
                  );
                }

                // Also check for contenteditable elements inside shadow roots
                if (node.shadowRoot) {
                  const shadowElements = node.shadowRoot.querySelectorAll(
                    '[contenteditable="true"], [role="textbox"]'
                  );
                  shadowElements.forEach((shadowEl) => {
                    if (
                      shadowEl instanceof HTMLElement &&
                      this.isValidEditor(shadowEl)
                    ) {
                      console.log(
                        "[LoadFast] Found editor in shadow DOM:",
                        shadowEl
                      );
                      // Re-establish ownership for shadow DOM editors
                      document.documentElement.setAttribute(
                        "data-handler",
                        "gemini"
                      );
                      document.documentElement.setAttribute(
                        "data-exclusive-handler",
                        "true"
                      );
                    }
                  });
                }

                // Check for nested elements that might be editors
                const nestedEditors = node.querySelectorAll(
                  '[contenteditable="true"], [role="textbox"]'
                );
                nestedEditors.forEach((editor) => {
                  if (
                    editor instanceof HTMLElement &&
                    this.isValidEditor(editor)
                  ) {
                    console.log("[LoadFast] Found nested editor:", editor);
                    // Re-establish ownership for nested editors
                    document.documentElement.setAttribute(
                      "data-handler",
                      "gemini"
                    );
                    document.documentElement.setAttribute(
                      "data-exclusive-handler",
                      "true"
                    );
                  }
                });
              }
            });
          }
        });
      });

      // Set up persistent watcher for ownership - GeminiHandler should always own the page
      const intervalId = setInterval(() => {
        const currentHandler =
          document.documentElement.getAttribute("data-handler");
        if (
          currentHandler !== "gemini" ||
          !document.documentElement.hasAttribute("data-exclusive-handler")
        ) {
          console.log("[LoadFast] Gemini handler lost ownership, reclaiming");
          document.documentElement.setAttribute("data-handler", "gemini");
          document.documentElement.setAttribute(
            "data-exclusive-handler",
            "true"
          );
        }
      }, 1000);

      // Store interval ID for cleanup
      (this as any).ownershipInterval = intervalId;

      // Observe body for editor elements with deeper monitoring
      this.observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          "contenteditable",
          "class",
          "role",
          "aria-label",
          "data-cid",
        ],
      });

      this._isInitialized = true;
      this.isInitialized = true; // Also set the base class property
      console.log("[LoadFast] GeminiHandler initialized successfully");
      document.documentElement.removeAttribute("data-gemini-initializing");
      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing GeminiHandler:", error);
      this._isInitialized = false;
      this.isInitialized = false;
      document.documentElement.removeAttribute("data-gemini-initializing");
      return false;
    }
  }

  private isValidEditor(element: HTMLElement): boolean {
    // Check if we're on a Gemini platform
    const hostname = window.location.hostname;
    const isGemini =
      hostname.includes("gemini.google.com") ||
      hostname.includes("bard.google.com");

    if (!isGemini) return false;

    // Expanded checks for Gemini editor elements
    const isEditable =
      element.hasAttribute("contenteditable") ||
      element.getAttribute("role") === "textbox" ||
      element.matches('[contenteditable="true"]') ||
      element.matches('[role="textbox"]') ||
      element.matches('[data-cid="gemini-editor"]') ||
      element.matches(".gemini-editor-input") ||
      element.matches(".gemini-text-entry") ||
      element.matches('[aria-label*="Gemini"]');

    if (isEditable) {
      console.log(
        "[LoadFast] Found Gemini editor element:",
        element.outerHTML.substring(0, 100)
      );
    }

    return isEditable;
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;

    // More detailed logging for debugging
    if (this.isValidEditor(target)) {
      console.log("[LoadFast] Gemini keydown event:", {
        key: event.key,
        target: target.tagName,
        contentEditable: target.isContentEditable,
        role: target.getAttribute("role"),
      });
    } else {
      return;
    }

    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      this.buffer += event.key;
      console.log("[LoadFast] Gemini buffer updated:", this.buffer);
      void this.checkTriggers(target);
    } else if (event.key === "Backspace") {
      this.buffer = this.buffer.slice(0, -1);
      console.log("[LoadFast] Gemini buffer after backspace:", this.buffer);
    } else if (
      event.key === " " ||
      event.key === "Enter" ||
      this.buffer.length > 30
    ) {
      console.log("[LoadFast] Gemini buffer reset due to:", event.key);
      this.buffer = "";
    }
  }

  private handleInput(event: Event): void {
    const target = event.target as HTMLElement;
    if (!this.isValidEditor(target)) {
      return;
    }
  }

  private async checkTriggers(element: HTMLElement): Promise<void> {
    if (this.isProcessing) {
      console.log("[LoadFast] Already processing a trigger, skipping");
      return;
    }

    try {
      this.isProcessing = true;
      console.log(
        "[LoadFast] Gemini checking triggers with buffer:",
        this.buffer
      );

      const snippets = await this.getSnippets();
      console.log("[LoadFast] Gemini loaded snippets:", snippets.length);

      for (const snippet of snippets) {
        console.log(
          "[LoadFast] Gemini checking trigger:",
          snippet.trigger,
          "against buffer:",
          this.buffer
        );

        if (this.buffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] Gemini trigger matched:", {
            trigger: snippet.trigger,
            content:
              snippet.content.substring(0, 50) +
              (snippet.content.length > 50 ? "..." : ""),
            contentLength: snippet.content.length,
            hasHTML: /<[a-z][\s\S]*>/i.test(snippet.content),
          });

          console.log(
            "[LoadFast] Gemini deleting trigger word:",
            snippet.trigger
          );
          const deleteSuccess = await this.deleteTriggerWord(
            element,
            snippet.trigger
          );
          console.log(
            "[LoadFast] Gemini trigger deletion result:",
            deleteSuccess
          );

          if (deleteSuccess) {
            const hasHTMLTags = /<[a-z][\s\S]*>/i.test(snippet.content);
            console.log(
              "[LoadFast] Gemini inserting content, format:",
              hasHTMLTags ? "html" : "plainText",
              "editor state:",
              element.innerHTML.substring(0, 100)
            );

            // Add a small delay between deletion and insertion for Gemini
            await new Promise((resolve) => setTimeout(resolve, 50));

            const insertResult = await this.insertText(
              element,
              snippet.content,
              {
                format: hasHTMLTags ? "html" : "plainText",
              }
            );

            console.log(
              "[LoadFast] Gemini insertion result:",
              insertResult,
              "editor after insertion:",
              element.innerHTML.substring(0, 100)
            );

            // Verify if content was actually inserted
            const contentInserted =
              element.textContent && element.textContent.trim().length > 0;
            console.log(
              "[LoadFast] Content verification - Was content inserted?",
              contentInserted
            );

            if (!contentInserted) {
              console.log(
                "[LoadFast] Content insertion appears to have failed, trying one more time with execCommand"
              );
              try {
                // Extract plain text
                const plainText = hasHTMLTags
                  ? snippet.content
                      .replace(/<\/p>\s*<p[^>]*>/g, "\n")
                      .replace(/<[^>]*>/g, "")
                  : snippet.content;

                // Try a final direct insertion with execCommand
                element.focus();
                document.execCommand("insertText", false, plainText);

                console.log(
                  "[LoadFast] Final insertion attempt complete, editor state:",
                  element.innerHTML.substring(0, 100)
                );
              } catch (error) {
                console.error(
                  "[LoadFast] Final insertion attempt failed:",
                  error
                );
              }
            }
          }

          this.buffer = "";
          break;
        }
      }
    } catch (error) {
      console.error("[LoadFast] Gemini error in checkTriggers:", error);
    } finally {
      this.isProcessing = false;
    }
  }

  private async deleteTriggerWord(
    element: HTMLElement,
    trigger: string
  ): Promise<boolean> {
    try {
      // Check if this is a Quill editor
      const isQuillEditor =
        element.classList.contains("ql-editor") ||
        element.closest(".ql-editor") ||
        element.parentElement?.classList.contains("ql-container");

      console.log(
        "[LoadFast] Delete trigger - editor type:",
        isQuillEditor ? "Quill" : "Standard"
      );

      if (isQuillEditor) {
        // Try to find Quill instance
        const quill = this.findQuillInstance(element);

        if (quill) {
          // Get current selection
          const selection = quill.getSelection();

          if (selection) {
            console.log("[LoadFast] Quill selection:", selection);

            // Calculate the position to delete from
            const currentPosition = selection.index || 0;
            const startPosition = Math.max(0, currentPosition - trigger.length);

            console.log(
              "[LoadFast] Deleting from",
              startPosition,
              "to",
              currentPosition
            );

            // Delete the text
            quill.deleteText(startPosition, trigger.length);

            // Return true if we've successfully deleted
            return true;
          } else {
            console.log("[LoadFast] No Quill selection found");
          }
        }
      }

      // Fallback to standard DOM deletion
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) {
        console.log("[LoadFast] No selection found");
        return false;
      }

      const range = selection.getRangeAt(0);
      const deleteRange = document.createRange();
      deleteRange.setStart(
        range.startContainer,
        Math.max(0, range.startOffset - trigger.length)
      );
      deleteRange.setEnd(range.startContainer, range.startOffset);

      // For Gemini, first dispatch composed events
      element.dispatchEvent(
        new InputEvent("beforeinput", {
          inputType: "deleteContentBackward",
          bubbles: true,
          cancelable: true,
          composed: true,
        })
      );

      // Delete the content
      deleteRange.deleteContents();

      // Dispatch input event with composed flag for shadow DOM traversal
      element.dispatchEvent(
        new InputEvent("input", {
          inputType: "deleteContentBackward",
          bubbles: true,
          cancelable: true,
          composed: true,
        })
      );

      // Ensure Gemini recognizes the deletion
      element.dispatchEvent(
        new Event("change", {
          bubbles: true,
          composed: true,
        })
      );

      return true;
    } catch (error) {
      console.error("[LoadFast] Error deleting trigger:", error);
      return false;
    }
  }

  /**
   * Process cursor markers in content before insertion
   * Override from BaseHandler to provide Gemini-specific cursor handling
   */
  protected processCursorInContent(
    element: HTMLElement,
    content: string,
    options?: InsertOptions
  ): {
    processedText: string;
    hasCursorMarker: boolean;
    cursorPosition: number;
    originalContent?: string;
    paragraphWithCursor?: number;
  } {
    // Check if we have a cursor marker in the content
    const cursorMarker = "{cursor}";
    const hasCursorMarker = content.includes(cursorMarker);

    if (!hasCursorMarker) {
      return {
        processedText: content,
        hasCursorMarker: false,
        cursorPosition: -1,
      };
    }

    console.log("[LoadFast] Gemini: Found cursor marker in content");

    // Process cursor marker based on content format
    let processedText = content;
    let cursorPosition = -1;

    // For HTML content, we need to calculate the cursor position differently
    if (options?.format === "html") {
      // For HTML, we need to account for tags when calculating cursor position
      // Create a temporary element to parse the HTML
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = content;

      // Get text content to find the cursor position in plaintext
      const textContent = tempDiv.textContent || "";
      cursorPosition = textContent.indexOf(cursorMarker);

      // Remove the cursor marker from the HTML
      processedText = content.replace(cursorMarker, "");
    } else {
      // For plaintext, just calculate the cursor position directly
      cursorPosition = content.indexOf(cursorMarker);
      processedText = content.replace(cursorMarker, "");
    }

    console.log(
      "[LoadFast] Gemini: Cursor position calculated at:",
      cursorPosition
    );

    // Keep original content for reference
    const originalContent = content;

    return {
      processedText,
      hasCursorMarker: true,
      cursorPosition,
      originalContent,
    };
  }

  public async insertText(
    element: HTMLElement,
    text: string,
    options?: { format?: string }
  ): Promise<InsertionResult> {
    try {
      // Re-establish ownership before insertion
      document.documentElement.setAttribute("data-handler", "gemini");
      document.documentElement.setAttribute("data-exclusive-handler", "true");

      // Process cursor markers before inserting text
      const cursorInfo = this.processCursorInContent(
        element,
        text,
        options
          ? {
              ...options,
              format: options.format as
                | "html"
                | "plainText"
                | "lexical"
                | "markdown",
            }
          : undefined
      );

      // Use the processed text (with cursor marker removed) for insertion
      const contentToInsert = cursorInfo.processedText;
      const hasCursorMarker = cursorInfo.hasCursorMarker;
      const cursorPosition = cursorInfo.cursorPosition;

      // Force focus on the element
      element.focus();

      // Detect if this is a Quill editor
      const isQuillEditor =
        element.classList.contains("ql-editor") ||
        element.closest(".ql-editor") ||
        element.parentElement?.classList.contains("ql-container");

      console.log(
        "[LoadFast] Detected editor type:",
        isQuillEditor ? "Quill" : "Standard",
        "Has cursor marker:",
        hasCursorMarker,
        "Cursor position:",
        cursorPosition
      );

      // Extract text content from HTML if needed
      const hasHTMLTags = /<[a-z][\s\S]*>/i.test(contentToInsert);

      // Process HTML paragraphs into separate lines with proper breaks
      let formattedContent = contentToInsert;
      let plainTextContent = contentToInsert;

      if (hasHTMLTags) {
        // Extract paragraphs from HTML
        const paragraphs = this.extractParagraphsFromHtml(contentToInsert);
        console.log("[LoadFast] Extracted paragraphs:", paragraphs);

        // For execCommand style insertion, wrap each paragraph in <p> tags
        formattedContent = paragraphs.map((p) => `<p>${p}</p>`).join("");

        // For plain text insertion, join with double newlines
        plainTextContent = paragraphs.join("\n\n");
      } else {
        // For plain text, preserve line breaks
        plainTextContent = contentToInsert.replace(/\n/g, "\n\n");
      }

      if (isQuillEditor) {
        // First try: Use direct Quill API if available
        const quill = this.findQuillInstance(element);

        if (quill) {
          console.log("[LoadFast] Using Quill API for text insertion");

          try {
            // Clear current content (already deleted the trigger)
            quill.setContents([]);

            if (hasHTMLTags) {
              // Extract text from HTML
              const paragraphs =
                this.extractParagraphsFromHtml(contentToInsert);

              console.log(
                "[LoadFast] Processing paragraphs for Quill editor:",
                paragraphs
              );

              // Insert paragraphs with Quill API
              paragraphs.forEach((paragraph, index) => {
                if (paragraph.trim()) {
                  // Insert text at current position
                  quill.insertText(quill.getLength(), paragraph);

                  // Add double line break between paragraphs
                  if (index < paragraphs.length - 1) {
                    quill.insertText(quill.getLength(), "\n\n");
                  }
                }
              });
            } else {
              // Insert plain text with preserved line breaks
              const lines = contentToInsert.split(/\r?\n/);

              // Insert lines with proper line breaks
              lines.forEach((line, index) => {
                if (line.trim()) {
                  quill.insertText(quill.getLength(), line);

                  // Add double line breaks between lines
                  if (index < lines.length - 1) {
                    quill.insertText(quill.getLength(), "\n\n");
                  }
                }
              });
            }

            // Force editor update via events
            setTimeout(() => {
              // Set focus back on editor
              element.focus();

              // Try to dispatch events that Quill listens for
              element.dispatchEvent(
                new InputEvent("input", {
                  bubbles: true,
                  composed: true,
                })
              );
              element.dispatchEvent(
                new Event("change", {
                  bubbles: true,
                  composed: true,
                })
              );

              // Position cursor if marker was present
              if (hasCursorMarker) {
                // For Quill editors, we might need to use the Quill API to position the cursor
                if (cursorPosition >= 0) {
                  try {
                    quill.setSelection(cursorPosition, 0);
                    console.log(
                      "[LoadFast] Positioned cursor in Quill editor at:",
                      cursorPosition
                    );
                  } catch (err) {
                    console.error(
                      "[LoadFast] Error positioning cursor in Quill:",
                      err
                    );
                  }
                }
              } else {
                // Dispatch a keyboard event to make sure Gemini knows text was entered
                element.dispatchEvent(
                  new KeyboardEvent("keydown", {
                    key: " ",
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                  })
                );
              }
            }, 10);

            return {
              success: true,
              method: hasHTMLTags ? "gemini-quill-html" : "gemini-quill-text",
            };
          } catch (error) {
            console.error("[LoadFast] Error using Quill API:", error);
            // Continue to next approach
          }
        }

        // Second try: Use force insertion method for Gemini
        try {
          const forcedResult = this.forceGeminiTextInsertion(plainTextContent);
          if (forcedResult) {
            console.log("[LoadFast] Successfully used force insertion method");

            // Position cursor after insertion if marker was present
            if (hasCursorMarker && cursorPosition >= 0) {
              setTimeout(() => {
                this.positionCursorAfterInsertion(
                  element,
                  cursorPosition,
                  element.isContentEditable
                );
              }, 50);
            }

            return {
              success: true,
              method: "gemini-force-insert",
            };
          }
        } catch (error) {
          console.error("[LoadFast] Error with force insertion:", error);
          // Continue to fallback approach
        }

        // Third try: Use execCommand as a direct insertion method
        try {
          // Make sure the element has focus
          element.focus();

          // Create a selection range if needed
          if (!window.getSelection()?.rangeCount) {
            const range = document.createRange();
            range.selectNodeContents(element);
            range.collapse(false);
            const selection = window.getSelection();
            if (selection) {
              selection.removeAllRanges();
              selection.addRange(range);
            }
          }

          console.log("[LoadFast] Trying execCommand for insertion");

          if (hasHTMLTags) {
            // Use the HTML format with each paragraph wrapped in <p> tags
            document.execCommand("insertHTML", false, formattedContent);
          } else {
            // For plain text, replace line breaks with paragraph tags
            const formattedPlainText = plainTextContent
              .split("\n")
              .map((line: string) =>
                line.trim() ? `<p>${line}</p>` : "<p><br></p>"
              )
              .join("");
            document.execCommand("insertHTML", false, formattedPlainText);
          }

          // Position cursor if marker was present
          if (hasCursorMarker && cursorPosition >= 0) {
            setTimeout(() => {
              this.positionCursorAfterInsertion(
                element,
                cursorPosition,
                element.isContentEditable
              );
            }, 10);
          }

          // Dispatch necessary events
          setTimeout(() => {
            element.dispatchEvent(
              new Event("input", { bubbles: true, composed: true })
            );
            element.dispatchEvent(
              new Event("change", { bubbles: true, composed: true })
            );
          }, 10);

          return {
            success: true,
            method: "gemini-execcommand",
          };
        } catch (error) {
          console.error("[LoadFast] Error with execCommand insertion:", error);
          // Continue to final fallback
        }
      }

      // Final fallback: Use standard DOM insertion as a last resort
      console.log("[LoadFast] Falling back to standard DOM insertion");

      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) {
        // Create a new range at the end of the element
        const range = document.createRange();
        range.selectNodeContents(element);
        range.collapse(false);

        selection?.removeAllRanges();
        selection?.addRange(range);

        if (!selection || !selection.rangeCount) {
          throw new Error("Could not create selection for insertion");
        }
      }

      const range = selection.getRangeAt(0);

      // Ensure we're deleting only what we need to
      range.deleteContents();

      const format = options?.format || (hasHTMLTags ? "html" : "plainText");

      // Handle different formatting
      if (format === "html") {
        // Split text into paragraphs, preserving original structure
        const paragraphs = contentToInsert
          .split(/<\/p>\s*<p[^>]*>/)
          .map((p) => p.replace(/<p[^>]*>|<\/p>/g, ""))
          .map((p) => p.replace(/<[^>]*>/g, ""))
          .filter((p) => p.trim());

        console.log(
          "[LoadFast] Processing paragraphs for Gemini editor:",
          paragraphs
        );

        // Use the clone/insert/replace approach which is less likely to trigger editor resets
        const fragment = document.createDocumentFragment();

        // Build the complete content in a fragment
        paragraphs.forEach((paragraph, index) => {
          if (paragraph.trim()) {
            const paragraphEl = document.createElement("p");
            paragraphEl.textContent = paragraph;
            fragment.appendChild(paragraphEl);

            // Add spacing between paragraphs (single br instead of multiple)
            if (index < paragraphs.length - 1) {
              fragment.appendChild(document.createElement("br"));
            }
          }
        });

        // Insert the complete fragment at once
        range.insertNode(fragment);
        range.collapse(false);
      } else {
        // Plain text insertion with preserved line breaks
        const lines = contentToInsert.split(/\r?\n/);

        // Use a fragment for better insertion
        const fragment = document.createDocumentFragment();

        lines.forEach((line, index) => {
          if (line.trim()) {
            const lineEl = document.createElement("p");
            lineEl.textContent = line;
            fragment.appendChild(lineEl);

            // Add spacing between lines (single br)
            if (index < lines.length - 1) {
              fragment.appendChild(document.createElement("br"));
            }
          }
        });

        // Insert the complete fragment at once
        range.insertNode(fragment);
        range.collapse(false);
      }

      // Position cursor after insertion if marker was present
      if (hasCursorMarker && cursorPosition >= 0) {
        setTimeout(() => {
          this.positionCursorAfterInsertion(
            element,
            cursorPosition,
            element.isContentEditable
          );
        }, 10);
      } else {
        // Set cursor at the end
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
      }

      // Dispatch events - with a slight delay to allow the editor to process
      setTimeout(() => {
        // Dispatch events - important for Gemini to recognize the input
        element.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            composed: true,
            cancelable: true,
          })
        );
        element.dispatchEvent(
          new Event("change", {
            bubbles: true,
            composed: true,
          })
        );

        // Dispatch a keydown event to trigger Gemini's internal handlers
        element.dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            composed: true,
            key: " ",
            keyCode: 32,
          })
        );
      }, 10);

      return {
        success: true,
        method: format === "html" ? "gemini-html" : "gemini-text",
      };
    } catch (error) {
      console.error("[LoadFast] Error inserting text:", error);
      return {
        success: false,
        method: "gemini",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  public cleanup(): void {
    console.log("[LoadFast] Cleaning up GeminiHandler");

    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    // Remove event listeners
    document.removeEventListener("keydown", this.boundHandleKeydown, true);
    document.removeEventListener("input", this.boundHandleInput, true);

    // Remove focus listener
    document.addEventListener(
      "focus",
      (event) => {
        // Do nothing, effectively neutralizing our previous listener
      },
      true
    );

    // Reset state
    this.buffer = "";
    this.isProcessing = false;
    this._isInitialized = false;

    // Remove data-handler attributes if they're set to gemini
    if (document.documentElement.getAttribute("data-handler") === "gemini") {
      document.documentElement.removeAttribute("data-handler");
      document.documentElement.removeAttribute("data-exclusive-handler");
    }

    super.cleanup();
    console.log("[LoadFast] GeminiHandler cleaned up");
  }

  public isHandlerInitialized(): boolean {
    return this._isInitialized;
  }

  /**
   * Helper method to find Quill instance by various methods
   */
  private findQuillInstance(element: HTMLElement): any {
    let quill: any = null;

    // Method 1: Look for __quill property on DOM elements
    const quillContainer = element.closest(".ql-container");
    const quillEditor = element.closest(".ql-editor");

    if (quillContainer && (quillContainer as any)["__quill"]) {
      quill = (quillContainer as any)["__quill"];
      console.log("[LoadFast] Found Quill instance via container");
      return quill;
    }

    if (quillEditor && (quillEditor as any)["__quill"]) {
      quill = (quillEditor as any)["__quill"];
      console.log("[LoadFast] Found Quill instance via editor");
      return quill;
    }

    if ((element as any)["__quill"]) {
      quill = (element as any)["__quill"];
      console.log("[LoadFast] Found Quill instance directly");
      return quill;
    }

    // Method 2: Try to find the editor instance through DOM data
    if (element.id) {
      const possibleInstanceName = `quill_${element.id}`;
      if ((window as any)[possibleInstanceName]) {
        quill = (window as any)[possibleInstanceName];
        console.log("[LoadFast] Found Quill instance via window object");
        return quill;
      }
    }

    // Method 3: Look for common Quill accessor patterns in Gemini
    if ((window as any).geminiQuill) {
      quill = (window as any).geminiQuill;
      console.log("[LoadFast] Found Gemini's global Quill instance");
      return quill;
    }

    // Method 4: Try to find Quill instance by walking up the DOM tree
    let currentElement: HTMLElement | null = element;
    while (currentElement && !quill) {
      if (
        (currentElement as any)["quill"] ||
        (currentElement as any)["__quill"]
      ) {
        quill =
          (currentElement as any)["quill"] ||
          (currentElement as any)["__quill"];
        console.log("[LoadFast] Found Quill instance by DOM traversal");
        return quill;
      }
      currentElement = currentElement.parentElement;
    }

    console.log("[LoadFast] Could not find Quill instance");
    return null;
  }

  /**
   * Method to force Gemini to insert text using the console APIs
   * This is a last resort method that tries to use debugging tools to access Gemini's editor
   */
  private forceGeminiTextInsertion(text: string): boolean {
    try {
      console.log(
        "[LoadFast] Attempting to force text insertion via console APIs"
      );

      // Try to access Angular's debugging APIs
      const angularDebug = (window as any).ng;
      if (angularDebug) {
        console.log("[LoadFast] Found Angular debugging APIs");

        // Try to get components and find the chat component
        const components = angularDebug.getComponents?.();
        if (components && components.length) {
          console.log(
            "[LoadFast] Found Angular components:",
            components.length
          );

          // Look for the Gemini editor component
          const editorComponent = components.find(
            (c: any) =>
              c.constructor.name.includes("Editor") ||
              c.constructor.name.includes("Chat") ||
              c.constructor.name.includes("Prompt")
          );

          if (editorComponent) {
            console.log(
              "[LoadFast] Found potential editor component:",
              editorComponent.constructor.name
            );

            // Try to access the instance
            const instance = editorComponent.instance;
            if (instance) {
              // Look for methods related to text input
              const possibleMethods = [
                "insertText",
                "setText",
                "updateText",
                "setPromptText",
                "onTextChange",
                "handleTextInput",
              ];

              for (const method of possibleMethods) {
                if (typeof instance[method] === "function") {
                  console.log(
                    "[LoadFast] Found potential text insertion method:",
                    method
                  );
                  instance[method](text);
                  return true;
                }
              }

              // Try to find a Quill property
              const possibleProperties = [
                "editor",
                "quill",
                "quillEditor",
                "textEditor",
                "promptEditor",
              ];

              for (const prop of possibleProperties) {
                if (
                  instance[prop] &&
                  typeof instance[prop].insertText === "function"
                ) {
                  console.log(
                    "[LoadFast] Found editor instance through component property:",
                    prop
                  );
                  instance[prop].insertText(0, text);
                  return true;
                }
              }
            }
          }
        }
      }

      // Try console.debug technique as a last resort
      console.debug("geminiQuillEditor", text);

      return false;
    } catch (error) {
      console.error("[LoadFast] Error in force insertion:", error);
      return false;
    }
  }

  protected positionCursorAfterInsertion(
    element: HTMLElement,
    position: number,
    isContentEditable: boolean
  ): void {
    try {
      console.log(
        "[LoadFast] Gemini: Positioning cursor at position",
        position
      );

      // For Quill-based editors (like Gemini uses)
      const quill = this.findQuillInstance(element);
      if (quill) {
        console.log("[LoadFast] Gemini: Using Quill API to position cursor");
        quill.setSelection(position, 0);
        return;
      }

      // Fallback for standard contenteditable
      if (isContentEditable) {
        const selection = window.getSelection();
        if (!selection) return;

        const textNodes = this.getAllTextNodes(element);
        let currentPos = 0;

        for (const node of textNodes) {
          const nodeLength = node.textContent?.length || 0;

          if (currentPos + nodeLength >= position) {
            // The cursor position is within this text node
            const range = document.createRange();
            range.setStart(node, position - currentPos);
            range.setEnd(node, position - currentPos);

            selection.removeAllRanges();
            selection.addRange(range);
            break;
          }

          currentPos += nodeLength;
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error positioning cursor:", error);
    }
  }

  private getAllTextNodes(element: HTMLElement): Text[] {
    const textNodes: Text[] = [];
    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
      null
    );

    let node: Node | null;
    while ((node = walker.nextNode())) {
      textNodes.push(node as Text);
    }

    return textNodes;
  }

  /**
   * Disables any other handlers that might be active on the page
   */
  private disableOtherHandlers(): void {
    console.log("[LoadFast] Disabling other handlers to ensure exclusivity");

    // Clear any other data-handler attributes that might exist
    const elementsWithHandlers = document.querySelectorAll(
      "[data-handler]:not([data-handler='gemini'])"
    );
    elementsWithHandlers.forEach((element) => {
      console.log(
        `[LoadFast] Removing competing handler: ${element.getAttribute(
          "data-handler"
        )}`
      );
      element.removeAttribute("data-handler");
    });

    // Set our handler as exclusive
    document.documentElement.setAttribute("data-handler", "gemini");
    document.documentElement.setAttribute("data-exclusive-handler", "true");

    // Attempt to clean up any handler observers through a custom event
    const cleanupEvent = new CustomEvent("loadfast:cleanup-other-handlers", {
      detail: { exclusiveHandler: "gemini" },
      bubbles: true,
      composed: true,
    });
    document.documentElement.dispatchEvent(cleanupEvent);
  }

  /**
   * Helper method to extract paragraphs from HTML content
   */
  private extractParagraphsFromHtml(html: string): string[] {
    // Create a temporary element to parse HTML
    const temp = document.createElement("div");
    temp.innerHTML = html;

    // Get all paragraph elements
    const paragraphElements = temp.querySelectorAll("p");

    if (paragraphElements.length > 0) {
      // If there are actual <p> tags, extract text from each
      return Array.from(paragraphElements).map((p) => p.textContent || "");
    } else {
      // If no paragraph tags, split by <br> or handle as a single paragraph
      const content = temp.textContent || "";
      if (
        html.includes("<br>") ||
        html.includes("<br/>") ||
        html.includes("<br />")
      ) {
        return content.split(/\r?\n/);
      }
      return [content];
    }
  }
}
