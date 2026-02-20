import { BaseHandler } from "./baseHandler";
import { EditorCapabilities } from "../detection/capabilities";
import { InsertionResult } from "../types/insertionResult";

export class LinkedinHandler extends BaseHandler {
  private static instance: LinkedinHandler | null = null;
  private observer: MutationObserver | null = null;
  private buffer: string = "";
  private isProcessing: boolean = false;
  private boundHandleKeydown: (event: KeyboardEvent) => void;
  private boundHandleInput: (event: Event) => void;
  private _isInitialized: boolean = false;
  private lastTriggerDeletionTime: number | null = null;

  constructor() {
    const linkedinCapabilities: Partial<EditorCapabilities> = {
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
    super(linkedinCapabilities as EditorCapabilities);

    // Set data-handler attribute if not already set
    if (!document.documentElement.getAttribute("data-handler")) {
      document.documentElement.setAttribute("data-handler", "linkedin");
      console.log("[LoadFast] Set handler to linkedin");
    }

    this.boundHandleKeydown = this.handleKeyDown.bind(this);
    this.boundHandleInput = this.handleInput.bind(this);
  }

  public static getInstance(): LinkedinHandler {
    if (!LinkedinHandler.instance) {
      LinkedinHandler.instance = new LinkedinHandler();
    }
    return LinkedinHandler.instance;
  }

  public initialize(): boolean {
    if (this._isInitialized) {
      console.log("[LoadFast] LinkedinHandler already initialized");
      return true;
    }

    try {
      console.log("[LoadFast] Initializing LinkedinHandler...");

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
            console.log("[LoadFast] Detected focus on LinkedIn editor element");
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
                }

                // Check for nested elements that might be editors
                const nestedEditors = node.querySelectorAll(
                  '.ql-editor[contenteditable="true"], [data-test-ql-editor-contenteditable="true"]'
                );
                nestedEditors.forEach((editor) => {
                  if (
                    editor instanceof HTMLElement &&
                    this.isValidEditor(editor)
                  ) {
                    console.log("[LoadFast] Found nested editor:", editor);
                  }
                });
              }
            });
          }
        });
      });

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
          "data-test-ql-editor-contenteditable",
        ],
      });

      this._isInitialized = true;
      console.log("[LoadFast] LinkedinHandler initialized successfully");
      return true;
    } catch (error) {
      console.error("[LoadFast] Error initializing LinkedinHandler:", error);
      this._isInitialized = false;
      return false;
    }
  }

  private isValidEditor(element: HTMLElement): boolean {
    // Check if we're on LinkedIn
    const hostname = window.location.hostname;
    const isLinkedin = hostname.includes("linkedin.com");

    if (!isLinkedin) return false;

    // LinkedIn-specific checks for editor elements
    const isEditable =
      element.matches('.ql-editor[contenteditable="true"]') ||
      element.matches('[data-test-ql-editor-contenteditable="true"]') ||
      element.matches('[role="textbox"][aria-multiline="true"]') ||
      element.matches('.msg-form__contenteditable[contenteditable="true"]') ||
      element.classList.contains("ql-editor") ||
      element.classList.contains("msg-form__contenteditable");

    if (isEditable) {
      console.log(
        "[LoadFast] Found LinkedIn editor element:",
        element.outerHTML.substring(0, 100)
      );
    }

    return isEditable;
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;

    if (this.isValidEditor(target)) {
      console.log("[LoadFast] LinkedIn keydown event:", {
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
      console.log("[LoadFast] LinkedIn buffer updated:", this.buffer);
      void this.checkTriggers(target);
    } else if (event.key === "Backspace") {
      this.buffer = this.buffer.slice(0, -1);
      console.log("[LoadFast] LinkedIn buffer after backspace:", this.buffer);
    } else if (
      event.key === " " ||
      event.key === "Enter" ||
      this.buffer.length > 30
    ) {
      console.log("[LoadFast] LinkedIn buffer reset due to:", event.key);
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
      console.log("[LoadFast] LinkedIn already checking triggers, skipping");
      return;
    }

    try {
      this.isProcessing = true;
      console.log(
        "[LoadFast] LinkedIn checking triggers with buffer:",
        this.buffer
      );

      const snippets = await this.getSnippets();
      console.log("[LoadFast] Retrieved snippets for LinkedIn:", snippets);

      for (const snippet of snippets) {
        console.log(
          "[LoadFast] LinkedIn checking trigger:",
          snippet.trigger,
          "against buffer:",
          this.buffer
        );

        if (this.buffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] LinkedIn trigger matched:", {
            trigger: snippet.trigger,
            content:
              snippet.content.substring(0, 50) +
              (snippet.content.length > 50 ? "..." : ""),
            contentLength: snippet.content.length,
            hasHTML: /<[a-z][\s\S]*>/i.test(snippet.content),
          });

          console.log(
            "[LoadFast] LinkedIn deleting trigger word:",
            snippet.trigger
          );
          const deleteSuccess = await this.deleteTriggerWord(
            element,
            snippet.trigger
          );
          console.log(
            "[LoadFast] LinkedIn trigger deletion result:",
            deleteSuccess
          );

          if (deleteSuccess) {
            const hasHTMLTags = /<[a-z][\s\S]*>/i.test(snippet.content);
            console.log(
              "[LoadFast] LinkedIn inserting content, format:",
              hasHTMLTags ? "html" : "plainText",
              "editor state:",
              element.innerHTML.substring(0, 100)
            );

            // Add a small delay between deletion and insertion
            await new Promise((resolve) => setTimeout(resolve, 50));

            const insertResult = await this.insertText(
              element,
              snippet.content,
              {
                format: hasHTMLTags ? "html" : "plainText",
              }
            );

            console.log(
              "[LoadFast] LinkedIn insertion result:",
              insertResult,
              "editor after insertion:",
              element.innerHTML.substring(0, 100)
            );
          }

          this.buffer = "";
          break;
        }
      }
    } catch (error) {
      console.error("[LoadFast] LinkedIn error in checkTriggers:", error);
    } finally {
      this.isProcessing = false;
    }
  }

  private async deleteTriggerWord(
    element: HTMLElement,
    trigger: string
  ): Promise<boolean> {
    try {
      // Check if this is a LinkedIn messaging window
      const isMessagingEditor =
        element.classList.contains("msg-form__contenteditable") ||
        element.closest(".msg-form__contenteditable") !== null;

      // Check if this is a Quill editor
      const isQuillEditor =
        element.classList.contains("ql-editor") ||
        element.closest(".ql-editor") ||
        element.parentElement?.classList.contains("ql-container");

      console.log(
        "[LoadFast] Delete trigger - editor type:",
        isMessagingEditor
          ? "LinkedIn Messaging"
          : isQuillEditor
          ? "Quill"
          : "Standard"
      );

      // Special handling for LinkedIn messaging window
      if (isMessagingEditor) {
        // For messaging window, we need a specialized approach
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount) {
          console.log("[LoadFast] No selection found in messaging window");
          return false;
        }

        // First check if the element contains placeholder text
        const hasPlaceholder =
          element.textContent?.trim() === "Write a message…";
        if (hasPlaceholder) {
          // If it's just a placeholder, clear it completely
          console.log(
            "[LoadFast] Clearing placeholder text during trigger deletion"
          );
          element.innerHTML = "<p><br></p>";

          // Notify LinkedIn that the placeholder was removed
          element.dispatchEvent(
            new InputEvent("input", {
              inputType: "insertText",
              bubbles: true,
              cancelable: true,
              composed: true,
            })
          );

          return true;
        }

        // Log the current state
        console.log(
          "[LoadFast] Current content before trigger deletion:",
          element.innerHTML
        );

        // Capture current text content
        const currentContent = element.textContent || "";

        // Handle visible text content
        if (currentContent.endsWith(trigger)) {
          // Check if there's actual content or just the trigger
          if (currentContent === trigger) {
            // If only trigger word exists, clear completely
            console.log("[LoadFast] Only trigger word exists, clearing editor");
            element.innerHTML = "<p><br></p>";
          } else {
            // Calculate the text without the trigger
            const newContent = currentContent.substring(
              0,
              currentContent.length - trigger.length
            );
            console.log(
              "[LoadFast] Content after trigger removal:",
              newContent
            );

            // Look for paragraph structure
            const lastParagraph = element.querySelector("p:last-child");

            if (lastParagraph) {
              // Get content of last paragraph
              const paragraphContent = lastParagraph.textContent || "";
              console.log(
                "[LoadFast] Last paragraph content:",
                paragraphContent
              );

              if (paragraphContent === trigger) {
                // If paragraph only contains the trigger, either remove it or clear it
                if (element.childNodes.length > 1) {
                  console.log(
                    "[LoadFast] Removing last paragraph with trigger"
                  );
                  lastParagraph.remove();
                } else {
                  console.log(
                    "[LoadFast] Clearing last paragraph with trigger"
                  );
                  lastParagraph.innerHTML = "<br>";
                }
              } else if (paragraphContent.endsWith(trigger)) {
                // If paragraph ends with trigger, remove it from the end
                console.log(
                  "[LoadFast] Removing trigger from end of paragraph"
                );
                lastParagraph.textContent = paragraphContent.substring(
                  0,
                  paragraphContent.length - trigger.length
                );
              } else {
                // For complex cases, we need to preserve existing paragraphs
                console.log("[LoadFast] Complex case, preserving structure");

                // Split current content into paragraphs
                const existingParagraphs = Array.from(
                  element.querySelectorAll("p")
                );
                const paragraphCount = existingParagraphs.length;

                if (paragraphCount > 0) {
                  // Find which paragraph contains the trigger
                  let triggerParagraphIndex = -1;

                  for (let i = paragraphCount - 1; i >= 0; i--) {
                    if (existingParagraphs[i].textContent?.endsWith(trigger)) {
                      triggerParagraphIndex = i;
                      break;
                    }
                  }

                  if (triggerParagraphIndex !== -1) {
                    // Only modify the paragraph with the trigger
                    const paragraphToModify =
                      existingParagraphs[triggerParagraphIndex];
                    const originalContent = paragraphToModify.textContent || "";
                    paragraphToModify.textContent = originalContent.substring(
                      0,
                      originalContent.length - trigger.length
                    );
                  } else {
                    // Fallback to modifying the whole content
                    element.innerHTML = `<p>${newContent}</p>`;
                  }
                } else {
                  // Fallback: just update the whole element's content
                  element.innerHTML = `<p>${newContent}</p>`;
                }
              }
            } else {
              // No paragraphs - create a proper structure
              element.innerHTML = `<p>${newContent}</p>`;
            }
          }

          // Dispatch events to ensure LinkedIn recognizes the change
          element.dispatchEvent(
            new InputEvent("beforeinput", {
              inputType: "deleteContentBackward",
              bubbles: true,
              cancelable: true,
              composed: true,
            })
          );

          element.dispatchEvent(
            new InputEvent("input", {
              inputType: "deleteContentBackward",
              bubbles: true,
              cancelable: true,
              composed: true,
            })
          );

          element.dispatchEvent(
            new Event("change", {
              bubbles: true,
              composed: true,
            })
          );

          // Log the final state
          console.log(
            "[LoadFast] Content after trigger deletion:",
            element.innerHTML
          );

          // Set the deletion timestamp to help the insertion logic
          this.lastTriggerDeletionTime = Date.now();
          console.log(
            "[LoadFast] Recorded trigger deletion time:",
            this.lastTriggerDeletionTime
          );

          // Set cursor at the end
          setTimeout(() => {
            this.setFocusToEndOfContent(element);
          }, 10);

          return true;
        }
      }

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

      // Dispatch events for input tracking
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

      // Ensure the editor recognizes the deletion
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

  public async insertText(
    element: HTMLElement,
    text: string,
    options?: { format?: string }
  ): Promise<InsertionResult> {
    try {
      // Force focus on the element
      element.focus();

      // Check if this is a LinkedIn messaging window
      const isMessagingEditor =
        element.classList.contains("msg-form__contenteditable") ||
        element.closest(".msg-form__contenteditable") !== null;

      // Detect if this is a Quill editor
      const isQuillEditor =
        element.classList.contains("ql-editor") ||
        element.closest(".ql-editor") ||
        element.parentElement?.classList.contains("ql-container");

      console.log(
        "[LoadFast] Detected editor type:",
        isMessagingEditor
          ? "LinkedIn Messaging"
          : isQuillEditor
          ? "Quill"
          : "Standard"
      );

      // Extract text content from HTML if needed
      const hasHTMLTags = /<[a-z][\s\S]*>/i.test(text);
      let plainTextContent = text;

      if (hasHTMLTags) {
        // Extract text from HTML
        const paragraphs = text
          .split(/<\/p>\s*<p[^>]*>/)
          .map((p) => p.replace(/<p[^>]*>|<\/p>/g, ""))
          .map((p) => p.replace(/<[^>]*>/g, ""))
          .filter((p) => p.trim());

        // Join paragraphs with single newlines
        plainTextContent = paragraphs.join("\n");
      }

      // Special handling for LinkedIn messaging window
      if (isMessagingEditor) {
        console.log("[LoadFast] Using LinkedIn messaging insertion method");

        // Before doing anything, check if this is the first time the user is typing
        // (LinkedIn keeps the placeholder visible until actual content is added)
        const isEmptyOrPlaceholder =
          !element.textContent?.trim() ||
          element.querySelector("p:only-child > br:only-child") !== null ||
          element.textContent?.trim() === "Write a message…";

        console.log(
          "[LoadFast] Message box state:",
          isEmptyOrPlaceholder ? "empty/placeholder" : "has content",
          "Current HTML:",
          element.innerHTML
        );

        // First, completely clear the editor to get rid of placeholder
        if (isEmptyOrPlaceholder) {
          console.log("[LoadFast] Clearing placeholder content");

          // Need to completely clear element to remove placeholder behavior
          element.innerHTML = "";

          // Force LinkedIn to recognize the field as active
          element.dispatchEvent(
            new FocusEvent("focus", {
              bubbles: true,
              composed: true,
            })
          );

          element.dispatchEvent(
            new InputEvent("beforeinput", {
              inputType: "insertText",
              data: " ", // Single space to activate the editor
              bubbles: true,
              cancelable: true,
              composed: true,
            })
          );

          // A small delay to ensure LinkedIn updates internal state
          await new Promise((resolve) => setTimeout(resolve, 10));
        }

        // Now insert the actual content
        if (hasHTMLTags) {
          // For HTML content, we need to create proper paragraphs
          const paragraphs = text
            .split(/<\/p>\s*<p[^>]*>/)
            .map((p) => p.replace(/<p[^>]*>|<\/p>/g, ""))
            .map((p) => p.replace(/<[^>]*>/g, ""))
            .filter((p) => p.trim());

          // Create paragraphs with proper LinkedIn structure
          let html = "";
          paragraphs.forEach((paragraph) => {
            if (paragraph.trim()) {
              html += `<p>${paragraph}</p>`;
            }
          });

          // If no valid paragraphs, add empty paragraph
          if (!html) {
            html = "<p><br></p>";
          }

          // If there's existing content, check how to append the new content
          if (!isEmptyOrPlaceholder) {
            // Check if this is immediately after deleting a trigger word
            const now = Date.now();
            const recentlyDeletedTrigger =
              this.lastTriggerDeletionTime &&
              now - this.lastTriggerDeletionTime < 500;

            // Preserve existing content
            const existingContent = element.innerHTML;
            const lastParagraph = element.querySelector("p:last-child");
            const lastParagraphContent = lastParagraph?.textContent || "";

            console.log(
              "[LoadFast] Handling HTML content:",
              "Existing HTML:",
              existingContent,
              "Last paragraph content:",
              lastParagraphContent,
              "Recently deleted trigger:",
              recentlyDeletedTrigger,
              "New HTML:",
              html
            );

            if (
              paragraphs.length === 1 &&
              (recentlyDeletedTrigger || lastParagraphContent.endsWith(" "))
            ) {
              // For single paragraph HTML content after trigger deletion or space,
              // append to the last paragraph instead of creating a new one
              if (lastParagraph) {
                console.log(
                  "[LoadFast] Appending HTML content to last paragraph"
                );
                lastParagraph.textContent += paragraphs[0];
              } else {
                console.log(
                  "[LoadFast] No existing paragraph, adding content as new paragraph"
                );
                element.innerHTML += html;
              }
            } else {
              // For multi-paragraph content or normal insertion, append complete HTML
              console.log("[LoadFast] Appending complete HTML content");
              element.innerHTML = existingContent + html;
            }
          } else {
            // Set the HTML content directly if it was empty
            console.log("[LoadFast] Setting HTML as new content");
            element.innerHTML = html;
          }
        } else {
          // For plain text, create a proper paragraph structure
          if (plainTextContent.trim()) {
            if (!isEmptyOrPlaceholder) {
              // If there's existing content, we need to append to it
              const lastParagraph = element.querySelector("p:last-child");

              if (lastParagraph) {
                // Check if this is immediately after deleting a trigger word
                // Look for deletion timestamp within the last 500ms
                const now = Date.now();
                const recentlyDeletedTrigger =
                  this.lastTriggerDeletionTime &&
                  now - this.lastTriggerDeletionTime < 500;

                // Get the previous text content of the paragraph
                const previousContent = lastParagraph.textContent || "";

                console.log(
                  "[LoadFast] Appending to existing paragraph:",
                  "Previous content:",
                  previousContent,
                  "New content:",
                  plainTextContent,
                  "Recently deleted trigger:",
                  recentlyDeletedTrigger
                );

                // If we've just deleted a trigger word, or the paragraph ends with a space,
                // we should append to the current paragraph rather than creating a new one
                if (recentlyDeletedTrigger || previousContent.endsWith(" ")) {
                  // Append to the existing text instead of creating a new paragraph
                  lastParagraph.textContent =
                    previousContent + plainTextContent;
                  console.log(
                    "[LoadFast] Appended to existing paragraph:",
                    lastParagraph.textContent
                  );
                } else {
                  // Create a new paragraph only if needed (not immediately after trigger)
                  const newParagraph = document.createElement("p");
                  newParagraph.textContent = plainTextContent;
                  element.appendChild(newParagraph);
                  console.log("[LoadFast] Created new paragraph for content");
                }
              } else {
                // No paragraph structure, append with proper structure
                element.innerHTML += `<p>${plainTextContent}</p>`;
                console.log(
                  "[LoadFast] Added new paragraph with HTML:",
                  element.innerHTML
                );
              }
            } else {
              // Wrap text in paragraph for proper rendering if starting fresh
              element.innerHTML = `<p>${plainTextContent}</p>`;
              console.log(
                "[LoadFast] Set initial paragraph content:",
                element.innerHTML
              );
            }
          } else {
            // Empty placeholder only if element is empty
            if (isEmptyOrPlaceholder) {
              element.innerHTML = "<p><br></p>";
              console.log("[LoadFast] Set empty placeholder paragraph");
            }
          }
        }

        // Ensure cursor is at the end and focus is maintained
        setTimeout(() => {
          // Place cursor at the end
          this.setFocusToEndOfContent(element);

          // Reset the trigger deletion timestamp after we've used it
          setTimeout(() => {
            if (this.lastTriggerDeletionTime) {
              console.log("[LoadFast] Resetting trigger deletion timestamp");
              this.lastTriggerDeletionTime = null;
            }
          }, 800);

          // Additional events specifically for LinkedIn messaging
          element.dispatchEvent(
            new InputEvent("input", {
              inputType: "insertText",
              data: plainTextContent,
              bubbles: true,
              cancelable: true,
              composed: true,
            })
          );

          // Simulate user typing by dispatching keyboard events
          const lastChar = plainTextContent[plainTextContent.length - 1] || " ";
          element.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: lastChar,
              bubbles: true,
              cancelable: true,
              composed: true,
            })
          );

          element.dispatchEvent(
            new KeyboardEvent("keyup", {
              key: lastChar,
              bubbles: true,
              cancelable: true,
              composed: true,
            })
          );

          // Add a final click to ensure focus
          setTimeout(() => {
            element.dispatchEvent(
              new MouseEvent("click", {
                bubbles: true,
                cancelable: true,
                composed: true,
                clientX: 50,
                clientY: 50,
              })
            );
          }, 50);

          // Log the final state of the editor
          console.log(
            "[LoadFast] LinkedIn insertion result:",
            {
              success: true,
              method: hasHTMLTags
                ? "linkedin-messaging-html"
                : "linkedin-messaging-text",
            },
            "editor after insertion:",
            element.innerHTML
          );
        }, 100);

        return {
          success: true,
          method: hasHTMLTags
            ? "linkedin-messaging-html"
            : "linkedin-messaging-text",
        };
      }

      if (isQuillEditor) {
        // First try: Use direct Quill API if available
        const quill = this.findQuillInstance(element);

        if (quill) {
          console.log("[LoadFast] Using Quill API for text insertion");

          try {
            if (hasHTMLTags) {
              // Extract text from HTML
              const paragraphs = text
                .split(/<\/p>\s*<p[^>]*>/)
                .map((p) => p.replace(/<p[^>]*>|<\/p>/g, ""))
                .map((p) => p.replace(/<[^>]*>/g, ""))
                .filter((p) => p.trim());

              console.log(
                "[LoadFast] Processing paragraphs for Quill editor:",
                paragraphs
              );

              // Insert paragraphs with Quill API
              paragraphs.forEach((paragraph, index) => {
                if (paragraph.trim()) {
                  // Insert text at current position
                  quill.insertText(quill.getLength(), paragraph);

                  // Add single line break between paragraphs
                  if (index < paragraphs.length - 1) {
                    quill.insertText(quill.getLength(), "\n");
                  }
                }
              });
            } else {
              // Insert plain text with preserved line breaks
              const lines = text.split(/\r?\n/);

              // Insert lines with proper line breaks
              lines.forEach((line, index) => {
                if (line.trim()) {
                  quill.insertText(quill.getLength(), line);

                  // Add single line breaks between lines
                  if (index < lines.length - 1) {
                    quill.insertText(quill.getLength(), "\n");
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
            }, 10);

            return {
              success: true,
              method: hasHTMLTags
                ? "linkedin-quill-html"
                : "linkedin-quill-text",
            };
          } catch (error) {
            console.error("[LoadFast] Error using Quill API:", error);
            // Continue to next approach
          }
        }

        // Try execCommand as a direct insertion method for HTML content
        if (hasHTMLTags) {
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

            console.log(
              "[LoadFast] Trying enhanced HTML insertion for LinkedIn"
            );

            // Extract paragraphs but preserve their structure
            const paragraphs = text
              .split(/<\/p>\s*<p[^>]*>/)
              .map((p) => p.replace(/<p[^>]*>|<\/p>/g, ""))
              .filter((p) => p.trim());

            // Create properly structured HTML
            let formattedHtml = "";
            paragraphs.forEach((paragraph) => {
              formattedHtml += `<p>${paragraph}</p>`;
            });

            console.log("[LoadFast] Inserting formatted HTML:", formattedHtml);

            // Insert as HTML
            document.execCommand("insertHTML", false, formattedHtml);

            // Need to explicitly restore focus and set cursor after rich text insertion
            setTimeout(() => {
              this.setFocusToEndOfContent(element);
            }, 100);

            return {
              success: true,
              method: "linkedin-html-exec",
            };
          } catch (error) {
            console.error("[LoadFast] Error with HTML insertion:", error);
            // Continue to alternative approach
          }
        }

        // Try plain text execCommand as a fallback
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

          console.log("[LoadFast] Trying execCommand for plain text insertion");

          if (hasHTMLTags) {
            // For HTML content, try paragraph by paragraph insertion
            const paragraphs = text
              .split(/<\/p>\s*<p[^>]*>/)
              .map((p) => p.replace(/<p[^>]*>|<\/p>/g, ""))
              .map((p) => p.replace(/<[^>]*>/g, ""))
              .filter((p) => p.trim());

            // Insert first paragraph
            document.execCommand("insertText", false, paragraphs[0]);

            // Insert remaining paragraphs with proper breaks
            for (let i = 1; i < paragraphs.length; i++) {
              // Create a break between paragraphs by simulating Enter key
              document.execCommand("insertParagraph", false);
              document.execCommand("insertText", false, paragraphs[i]);
            }

            // Set cursor at the end and ensure focus is maintained
            setTimeout(() => {
              this.setFocusToEndOfContent(element);
            }, 100);
          } else {
            // Simple plain text insertion
            document.execCommand("insertText", false, plainTextContent);

            // For plain text, a simple event dispatch is sufficient
            setTimeout(() => {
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
            }, 50);
          }

          return {
            success: true,
            method: hasHTMLTags ? "linkedin-html-text" : "linkedin-execcommand",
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
        const paragraphs = text
          .split(/<\/p>\s*<p[^>]*>/)
          .map((p) => p.replace(/<p[^>]*>|<\/p>/g, ""))
          .map((p) => p.replace(/<[^>]*>/g, ""))
          .filter((p) => p.trim());

        console.log(
          "[LoadFast] Processing paragraphs for LinkedIn editor:",
          paragraphs
        );

        // Create proper HTML structure for LinkedIn
        const tempDiv = document.createElement("div");
        paragraphs.forEach((para) => {
          const p = document.createElement("p");
          p.textContent = para;
          tempDiv.appendChild(p);
        });

        // Insert as innerHTML
        try {
          document.execCommand("insertHTML", false, tempDiv.innerHTML);

          // Set cursor position after the HTML insertion
          setTimeout(() => {
            this.setFocusToEndOfContent(element);
          }, 100);

          return {
            success: true,
            method: "linkedin-dom-html",
          };
        } catch (error) {
          console.error(
            "[LoadFast] Failed insertHTML, trying DOM fragments",
            error
          );

          // Use the clone/insert/replace approach if execCommand fails
          const fragment = document.createDocumentFragment();

          // Build the complete content in a fragment
          paragraphs.forEach((paragraph, index) => {
            if (paragraph.trim()) {
              const paragraphEl = document.createElement("p");
              paragraphEl.textContent = paragraph;
              fragment.appendChild(paragraphEl);
            }
          });

          // Insert the complete fragment at once
          range.insertNode(fragment);
          range.collapse(false);

          // Set cursor position after the fragment insertion
          setTimeout(() => {
            this.setFocusToEndOfContent(element);
          }, 100);
        }
      } else {
        // Plain text insertion with preserved line breaks
        const lines = text.split(/\r?\n/);
        const fragment = document.createDocumentFragment();

        if (lines.length === 1) {
          // Simple case - just insert the text
          const textNode = document.createTextNode(lines[0]);
          fragment.appendChild(textNode);
        } else {
          // Multiple lines - create proper structure
          lines.forEach((line, index) => {
            if (line.trim()) {
              if (index > 0) {
                // Add paragraph breaks between lines
                const paragraphEl = document.createElement("p");
                paragraphEl.textContent = line;
                fragment.appendChild(paragraphEl);
              } else {
                // For first line, just add text
                const textNode = document.createTextNode(line);
                fragment.appendChild(textNode);
              }
            }
          });
        }

        // Insert the complete fragment at once
        range.insertNode(fragment);
        range.collapse(false);
      }

      // Set cursor at the end
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);

      // Dispatch events - with a slight delay to allow the editor to process
      setTimeout(() => {
        // Dispatch events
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
      }, 50);

      return {
        success: true,
        method: format === "html" ? "linkedin-html" : "linkedin-text",
      };
    } catch (error) {
      console.error("[LoadFast] Error inserting text:", error);
      return {
        success: false,
        method: "linkedin",
        error: error instanceof Error ? error : new Error("Unknown error"),
      };
    }
  }

  public cleanup(): void {
    console.log("[LoadFast] Cleaning up LinkedinHandler");

    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    // Remove event listeners
    document.removeEventListener("keydown", this.boundHandleKeydown, true);
    document.removeEventListener("input", this.boundHandleInput, true);

    // Reset state
    this.buffer = "";
    this.isProcessing = false;
    this._isInitialized = false;
    this.lastTriggerDeletionTime = null;

    // Remove data-handler attribute if it's set to linkedin
    if (document.documentElement.getAttribute("data-handler") === "linkedin") {
      document.documentElement.removeAttribute("data-handler");
    }

    super.cleanup();
    console.log("[LoadFast] LinkedinHandler cleaned up");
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

    // Method 3: Look for common Quill accessor patterns in LinkedIn
    if ((window as any).linkedinQuill) {
      quill = (window as any).linkedinQuill;
      console.log("[LoadFast] Found LinkedIn's global Quill instance");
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

  private setFocusToEndOfContent(element: HTMLElement): void {
    try {
      // Ensure element has focus
      element.focus();

      // Check if this is a LinkedIn messaging window
      const isMessagingEditor =
        element.classList.contains("msg-form__contenteditable") ||
        element.closest(".msg-form__contenteditable") !== null;

      if (isMessagingEditor) {
        // For LinkedIn messaging, we need special handling
        console.log(
          "[LoadFast] Using specialized cursor placement for LinkedIn messaging",
          "Current HTML:",
          element.innerHTML
        );

        // Check if element has actual content or just placeholder
        const hasActualContent =
          element.textContent?.trim() !== "" &&
          element.textContent?.trim() !== "Write a message…";

        // Make sure we have content
        if (!hasActualContent) {
          // If empty or just placeholder, add a proper paragraph
          console.log("[LoadFast] No actual content, adding empty paragraph");
          element.innerHTML = "<p><br></p>";
        } else {
          console.log("[LoadFast] Has actual content, preserving structure");
        }

        // Create a selection at the end of the element
        const selection = window.getSelection();
        if (selection) {
          try {
            // Get the last paragraph, or create one if needed
            let lastParagraph = element.querySelector("p:last-child");

            // If no paragraphs exist, create one but preserve existing content
            if (!lastParagraph) {
              console.log("[LoadFast] No paragraphs found, preserving content");

              if (element.textContent?.trim()) {
                // Create a new paragraph instead of replacing all content
                lastParagraph = document.createElement("p");

                // Move existing text into the paragraph instead of clearing it
                const currentContent = element.textContent.trim();
                lastParagraph.textContent = currentContent;

                // Avoid clearing existing content completely
                const tempContainer = document.createElement("div");
                tempContainer.appendChild(lastParagraph);

                // Add the paragraph while preserving existing paragraphs
                element.innerHTML += tempContainer.innerHTML;
              } else {
                // Add an empty paragraph with break only if truly empty
                lastParagraph = document.createElement("p");
                lastParagraph.innerHTML = "<br>";
                element.appendChild(lastParagraph);
              }
            } else {
              console.log(
                "[LoadFast] Found last paragraph:",
                lastParagraph.textContent
              );
            }

            // Create a range at the end of the last paragraph
            const range = document.createRange();
            range.selectNodeContents(lastParagraph);
            range.collapse(false);

            // Apply the selection
            selection.removeAllRanges();
            selection.addRange(range);

            console.log(
              "[LoadFast] Positioned cursor at end of LinkedIn message",
              "Final HTML:",
              element.innerHTML
            );
          } catch (e) {
            console.error("[LoadFast] Error positioning cursor in message:", e);

            // Fallback to standard cursor placement
            const range = document.createRange();
            range.selectNodeContents(element);
            range.collapse(false);

            selection.removeAllRanges();
            selection.addRange(range);
          }
        }

        // Force editor into edit mode by dispatching multiple events
        // LinkedIn needs these events to fully activate the editor
        element.dispatchEvent(
          new FocusEvent("focus", {
            bubbles: true,
            composed: true,
          })
        );

        element.dispatchEvent(
          new InputEvent("input", {
            inputType: "insertText",
            bubbles: true,
            composed: true,
          })
        );

        // Also trigger synthetic click to ensure focus is recognized
        element.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            composed: true,
            clientX: 50, // Add mouse coordinates to make it more realistic
            clientY: 50,
          })
        );

        // Synthetic cursor movement helps activate the editor state
        element.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "ArrowRight",
            code: "ArrowRight",
            keyCode: 39,
            which: 39,
            bubbles: true,
            composed: true,
          })
        );

        return;
      }

      // Standard cursor positioning logic for non-messaging editors
      // Create a selection at the end of the content
      const selection = window.getSelection();
      if (selection) {
        // Find the last text node in the editor
        let lastTextNode = null;
        let lastNode = null;

        // Get all nodes in the editor
        const walker = document.createTreeWalker(
          element,
          NodeFilter.SHOW_TEXT,
          null
        );

        // Find the last text node
        while (walker.nextNode()) {
          lastTextNode = walker.currentNode;
        }

        // If no text node found, try to get the last child element
        if (!lastTextNode) {
          lastNode = element.lastElementChild;
          if (lastNode && lastNode.lastChild) {
            lastTextNode = lastNode.lastChild;
          }
        }

        if (lastTextNode) {
          // Create a range at the end of the last text node
          const range = document.createRange();
          range.setStart(lastTextNode, lastTextNode.textContent?.length || 0);
          range.setEnd(lastTextNode, lastTextNode.textContent?.length || 0);
          range.collapse(false);

          // Set the selection to this range
          selection.removeAllRanges();
          selection.addRange(range);

          console.log("[LoadFast] Restored cursor at the end of content");
        } else if (lastNode) {
          // If we couldn't find a text node but found an element
          const range = document.createRange();
          range.selectNodeContents(lastNode);
          range.collapse(false);

          selection.removeAllRanges();
          selection.addRange(range);

          console.log("[LoadFast] Restored cursor at the end of last element");
        } else {
          // Last resort - just try to set cursor at the end of the editor
          const range = document.createRange();
          range.selectNodeContents(element);
          range.collapse(false);

          selection.removeAllRanges();
          selection.addRange(range);

          console.log("[LoadFast] Set cursor at the end of editor");
        }
      }

      // Dispatch events to ensure LinkedIn's editor recognizes the cursor position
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

      // Dispatch a click event to ensure focus
      element.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          composed: true,
        })
      );

      // Trigger keyboard events to make sure the cursor is visible
      element.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          code: "ArrowRight",
          keyCode: 39,
          which: 39,
          bubbles: true,
          cancelable: true,
          composed: true,
        })
      );
    } catch (error) {
      console.error("[LoadFast] Error setting cursor position:", error);
    }
  }
}
