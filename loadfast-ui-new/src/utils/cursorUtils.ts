/**
 * Utilities for handling cursor positioning markers in snippets
 *
 * The cursor marker functionality allows users to specify where the cursor should be positioned
 * after a snippet is inserted. Users can add a {cursor} marker in their snippets which will
 * be removed during insertion, and the cursor will be positioned at that location.
 *
 * Example usage:
 * ```
 * // In a snippet:
 * const data = {
 *   id: 1,
 *   name: "{cursor}",  // Cursor will be positioned here after insertion
 *   description: "Some description"
 * };
 * ```
 *
 * For rich text/HTML content:
 * ```
 * <p>This is a paragraph with a <strong>cursor {cursor} position</strong> in it.</p>
 * ```
 */

// The marker string that users will add to their snippets
export const CURSOR_MARKER = "{cursor}";

/**
 * Processes content with cursor marker and returns the content without the marker
 * and the position where the marker was found.
 *
 * @param content The content to process
 * @returns Object containing the processed content and cursor position info
 */
export function processCursorMarker(content: string): {
  processedContent: string;
  hasCursorMarker: boolean;
  cursorPosition: number;
  originalContent: string;
} {
  // Store the original content for reference
  const originalContent = content;
  const cursorPosition = content.indexOf(CURSOR_MARKER);
  const hasCursorMarker = cursorPosition !== -1;

  // If marker exists, handle its replacement based on context
  if (hasCursorMarker) {
    // Check the characters before and after the marker
    const charBefore = cursorPosition > 0 ? content[cursorPosition - 1] : null;
    const charAfter =
      cursorPosition + CURSOR_MARKER.length < content.length
        ? content[cursorPosition + CURSOR_MARKER.length]
        : null;

    // Check if there are spaces on both sides
    const hasSpacesBothSides = charBefore === " " && charAfter === " ";

    // Check if there's a space before the cursor marker
    const hasSpaceBefore = charBefore === " ";

    // Check if there's a space after the cursor marker
    const hasSpaceAfter = charAfter === " ";

    // Check if this is likely HTML content
    const isHtmlContent = /<[a-z][\s\S]*>/i.test(content);

    // For HTML content specifically, we need to be careful with space preservation
    const isSpaceBeforeClosingTag =
      isHtmlContent &&
      cursorPosition > 0 &&
      content.substring(0, cursorPosition).trim().endsWith(" ") &&
      charAfter === "<";

    // Check for special character pairs where no extra space should be added
    const isSpecialCharacterPair =
      (charBefore === '"' && charAfter === '"') ||
      (charBefore === "'" && charAfter === "'") ||
      (charBefore === "(" && charAfter === ")") ||
      (charBefore === "[" && charAfter === "]") ||
      (charBefore === "{" && charAfter === "}") ||
      (charBefore === "<" && charAfter === ">") ||
      // Additional punctuation pairs
      (charBefore === '"' &&
        (charAfter === "," ||
          charAfter === "." ||
          charAfter === ";" ||
          charAfter === ":")) ||
      (charBefore === "'" &&
        (charAfter === "," ||
          charAfter === "." ||
          charAfter === ";" ||
          charAfter === ":")) ||
      ((charBefore === "(" || charBefore === "[" || charBefore === "{") &&
        (charAfter === "," ||
          charAfter === "." ||
          charAfter === ";" ||
          charAfter === ":"));

    // Also check if we're between alphanumeric chars and punctuation where no space is needed
    const isPunctuationPair =
      (/[a-zA-Z0-9]/.test(charBefore || "") &&
        /[.,;:!?)]/.test(charAfter || "")) ||
      (/[(]/.test(charBefore || "") && /[a-zA-Z0-9]/.test(charAfter || ""));

    // Check if we need to add a space (no spaces on either side and not between special characters)
    const needsSpace =
      charBefore &&
      charAfter &&
      charBefore !== " " &&
      charAfter !== " " &&
      charBefore !== "\n" &&
      charAfter !== "\n" &&
      !isSpecialCharacterPair &&
      !isPunctuationPair;

    let processedContent;

    // Special handling for HTML content with space before closing tag
    if (isSpaceBeforeClosingTag) {
      // For HTML content where cursor is between a space and a tag, preserve the space
      processedContent = content.replace(CURSOR_MARKER, "");
      console.log("[LoadFast] Preserving space before HTML tag");
    } else if (hasSpacesBothSides) {
      // If spaces on both sides, preserve only one space
      // This replaces "{cursor}" surrounded by spaces with a single space
      processedContent =
        content.substring(0, cursorPosition) +
        content.substring(cursorPosition + CURSOR_MARKER.length);
    } else if (needsSpace) {
      // If no spaces and not between special characters, add one
      processedContent = content.replace(CURSOR_MARKER, " ");
    } else {
      // We need to be careful here to handle the case where there's a space before the cursor
      // but no space after, especially in HTML content like "check {cursor}</p>"
      if (
        hasSpaceBefore &&
        isHtmlContent &&
        content.substring(cursorPosition).startsWith(CURSOR_MARKER + "<")
      ) {
        // In this case, we want to preserve the space that exists before the cursor
        processedContent = content.replace(CURSOR_MARKER, "");
        console.log("[LoadFast] Preserved space before cursor in HTML content");
      } else {
        // Otherwise just remove the marker without adding space
        processedContent = content.replace(CURSOR_MARKER, "");
      }
    }

    console.log("[LoadFast] Process cursor marker:", {
      cursorPosition,
      charBefore,
      charAfter,
      hasSpacesBothSides,
      hasSpaceBefore,
      hasSpaceAfter,
      isHtmlContent,
      isSpaceBeforeClosingTag,
      isSpecialCharacterPair,
      isPunctuationPair,
      needsSpace,
      originalContent: content,
      processedContent,
    });

    return {
      processedContent,
      hasCursorMarker,
      cursorPosition,
      originalContent,
    };
  }

  return {
    processedContent: content,
    hasCursorMarker: false,
    cursorPosition: -1,
    originalContent,
  };
}

/**
 * Gets cursor position in plain text after HTML processing
 * Useful when cursor marker is in HTML content but we need to insert in plain text
 *
 * @param htmlContent Original HTML content with cursor marker
 * @param plainText Resulting plain text after HTML conversion
 * @returns Adjusted cursor position in the plain text
 */
export function getCursorPositionInPlainText(
  htmlContent: string,
  plainText: string
): number {
  // First directly check if the plainText still has the cursor marker
  // (it should if we're using our improved conversion function)
  const directMarkerPosition = plainText.indexOf(CURSOR_MARKER);

  if (directMarkerPosition !== -1) {
    console.log(
      "[LoadFast] Direct cursor marker found in plain text at position:",
      directMarkerPosition
    );
    return directMarkerPosition;
  }

  // If we couldn't find the cursor marker directly, fall back to the original approach
  console.log(
    "[LoadFast] Direct cursor marker not found in plain text, using fallback approach"
  );

  // Create a temp div to process the HTML properly
  const tempDiv = document.createElement("div");

  // Split the HTML at the cursor marker to get content before marker
  const markerIndex = htmlContent.indexOf(CURSOR_MARKER);
  if (markerIndex === -1) return -1;

  // Check if cursor is surrounded by spaces
  const charBefore = markerIndex > 0 ? htmlContent[markerIndex - 1] : null;
  const charAfter =
    markerIndex + CURSOR_MARKER.length < htmlContent.length
      ? htmlContent[markerIndex + CURSOR_MARKER.length]
      : null;

  // Check if there are spaces on both sides
  const hasSpacesBothSides = charBefore === " " && charAfter === " ";

  // Check for special character pairs where no extra space should be added
  const isSpecialCharacterPair =
    (charBefore === '"' && charAfter === '"') ||
    (charBefore === "'" && charAfter === "'") ||
    (charBefore === "(" && charAfter === ")") ||
    (charBefore === "[" && charAfter === "]") ||
    (charBefore === "{" && charAfter === "}") ||
    (charBefore === "<" && charAfter === ">") ||
    // Additional punctuation pairs
    (charBefore === '"' &&
      (charAfter === "," ||
        charAfter === "." ||
        charAfter === ";" ||
        charAfter === ":")) ||
    (charBefore === "'" &&
      (charAfter === "," ||
        charAfter === "." ||
        charAfter === ";" ||
        charAfter === ":")) ||
    ((charBefore === "(" || charBefore === "[" || charBefore === "{") &&
      (charAfter === "," ||
        charAfter === "." ||
        charAfter === ";" ||
        charAfter === ":"));

  // Also check if we're between alphanumeric chars and punctuation where no space is needed
  const isPunctuationPair =
    (/[a-zA-Z0-9]/.test(charBefore || "") &&
      /[.,;:!?)]/.test(charAfter || "")) ||
    (/[(]/.test(charBefore || "") && /[a-zA-Z0-9]/.test(charAfter || ""));

  const needsSpace =
    charBefore &&
    charAfter &&
    charBefore !== " " &&
    charAfter !== " " &&
    charBefore !== "\n" &&
    charAfter !== "\n" &&
    !isSpecialCharacterPair &&
    !isPunctuationPair;

  // Get HTML content before the marker
  const htmlBeforeMarker = htmlContent.substring(0, markerIndex);

  // Check if cursor is at the end of a paragraph
  const isParagraphEnd =
    /<p>.*?<\/p>\s*$/.test(htmlBeforeMarker) ||
    htmlBeforeMarker.endsWith("</p>");

  // Check if cursor is immediately after a paragraph tag but before the next paragraph
  const isBetweenParagraphs = /<\/p>\s*<p>/.test(
    htmlBeforeMarker.substr(-10) + htmlContent.substr(markerIndex, 10)
  );

  // Get plain text representation of HTML before marker
  tempDiv.innerHTML = htmlBeforeMarker;
  const rawTextBeforeMarker = tempDiv.textContent || "";

  // Get plain text with proper line breaks, preserving trailing spaces
  const plainTextBeforeMarker = convertHtmlToPlainTextWithProperLineBreaks(
    htmlBeforeMarker,
    true
  );

  // Default position
  let adjustedPosition = plainTextBeforeMarker.length;

  // Handle special cases for paragraph formatting
  if (isParagraphEnd && !plainTextBeforeMarker.endsWith("\n")) {
    // If cursor is at paragraph end but there's no newline, prepare to position cursor before newline
    const paragraphMatch = htmlContent.match(/<p>(.*?){cursor}.*?<\/p>/);
    if (paragraphMatch) {
      // Position at the end of the paragraph's content
      adjustedPosition = plainTextBeforeMarker.length;
    }
  }

  // Check if the cursor is right after a paragraph tag but before the next paragraph's content
  const cursorAtParagraphBreak = /<\/p>\s*{cursor}\s*<p>/.test(htmlContent);
  if (cursorAtParagraphBreak) {
    // Find the position of the newline
    const newlinePos = plainTextBeforeMarker.lastIndexOf("\n");
    if (newlinePos !== -1) {
      // Position cursor at the line break between paragraphs
      adjustedPosition = newlinePos + 1; // Position after the newline
    }
  }

  console.log("[LoadFast] Plain text conversion:", {
    htmlBeforeMarker,
    plainTextBeforeMarker,
    isParagraphEnd,
    isBetweenParagraphs,
    cursorAtParagraphBreak,
    hasSpacesBothSides,
    isSpecialCharacterPair,
    isPunctuationPair,
    needsSpace,
    originalMarkerIndex: markerIndex,
    plainTextLength: plainTextBeforeMarker.length,
    cursorPositionInPlainText: adjustedPosition,
    resultHtmlContent:
      plainText.slice(0, adjustedPosition) +
      "|CURSOR|" +
      plainText.slice(adjustedPosition),
  });

  return adjustedPosition;
}

/**
 * Converts HTML to plain text while properly preserving paragraph breaks and formatting
 * This is important for cursor positioning to work correctly
 *
 * @param html HTML content to convert
 * @param preserveTrailingSpaces Whether to preserve trailing spaces (important for cursor positioning)
 * @returns Plain text with proper paragraph breaks
 */
export function convertHtmlToPlainTextWithProperLineBreaks(
  html: string,
  preserveTrailingSpaces: boolean = false
): string {
  // Special handling for cursor marker
  const hasCursorMarker = html.includes(CURSOR_MARKER);

  // Use a unique placeholder that won't be affected by HTML processing
  const CURSOR_PLACEHOLDER = "__CURSOR_POSITION_MARKER__";

  // Temporarily replace the cursor marker with a placeholder that's less likely to be affected
  if (hasCursorMarker) {
    html = html.replace(CURSOR_MARKER, CURSOR_PLACEHOLDER);
  }

  // Check for any special content that needs careful handling
  const hasSpecialContent = html.includes("&nbsp;") || /<\s+>/.test(html);

  // Create a temporary div to hold the HTML
  const tempDiv = document.createElement("div");
  // Preserve spaces specifically
  html = html.replace(/\s+/g, (match) => {
    if (match.length > 1) {
      // Replace multiple spaces with non-breaking spaces to prevent HTML collapsing them
      return "&nbsp;".repeat(match.length);
    }
    return match;
  });

  tempDiv.innerHTML = html;

  // Special logic to handle paragraph markers with cursor placement
  // First, check if we're dealing with distinct paragraphs
  const hasParagraphTags = /<p>.*?<\/p>/.test(html);

  let result = "";

  if (hasParagraphTags) {
    // For HTML with distinct paragraph tags, extract structured content
    const paragraphs: string[] = [];
    const paragraphElements = tempDiv.querySelectorAll("p");

    paragraphElements.forEach((p) => {
      // Get the text content of this paragraph
      const textContent = p.textContent || "";
      paragraphs.push(textContent);
    });

    // Join paragraphs with newlines
    result = paragraphs.join("\n");

    if (!preserveTrailingSpaces) {
      result = result.trim();
    }

    // Fix any collapsed spaces by converting non-breaking spaces back to regular spaces
    result = result.replace(/\u00A0/g, " ");
  } else {
    // For other HTML without clear paragraph structure, use the node walker
    // Create a document fragment to build the text content

    // Process block elements to ensure proper line breaks
    const processNode = (node: Node): void => {
      if (node.nodeType === Node.TEXT_NODE) {
        result += node.textContent || "";
        return;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const element = node as HTMLElement;
        const tagName = element.tagName.toLowerCase();

        // Handle block elements with exactly one line break
        if (
          ["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li"].includes(
            tagName
          )
        ) {
          // Add a single line break before new block if not at start and not already at a line break
          if (result.length > 0 && !result.endsWith("\n")) {
            result += "\n";
          }
        }

        // Process all child nodes
        for (let i = 0; i < node.childNodes.length; i++) {
          processNode(node.childNodes[i]);
        }

        // Add appropriate breaks after block elements - only if there isn't already one
        if (
          ["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li"].includes(
            tagName
          )
        ) {
          if (!result.endsWith("\n")) {
            result += "\n";
          }
        } else if (tagName === "br") {
          if (!result.endsWith("\n")) {
            result += "\n";
          }
        }
      }
    };

    // Process the entire HTML content
    Array.from(tempDiv.childNodes).forEach(processNode);

    // Clean up excess whitespace while preserving necessary line breaks
    let processed = result.replace(/\n\n+/g, "\n"); // Replace multiple line breaks with single line break

    if (!preserveTrailingSpaces) {
      processed = processed.trim();
    }

    // Fix any collapsed spaces by converting non-breaking spaces back to regular spaces
    processed = processed.replace(/\u00A0/g, " ");

    result = processed;
  }

  // Restore the original cursor marker from our placeholder
  if (hasCursorMarker) {
    result = result.replace(CURSOR_PLACEHOLDER, CURSOR_MARKER);

    // Log the status of cursor marker preservation
    console.log("[LoadFast] Cursor marker preservation:", {
      originalHTML: html,
      resultWithCursorMarker: result,
      cursorMarkerIndex: result.indexOf(CURSOR_MARKER),
    });
  }

  return result;
}

/**
 * Positions cursor in HTML element (contenteditable) at the location where the marker was
 *
 * @param element The element to position cursor in
 * @param markerPosition Position where the marker was in the original content
 */
export function positionCursorInElement(
  element: HTMLElement,
  markerPosition: number
): void {
  try {
    // Check if this is a ProseMirror editor
    const isProseMirror =
      element.classList.contains("ProseMirror") ||
      !!element.closest(".ProseMirror");

    console.log("[LoadFast] Positioning cursor in element:", {
      isProseMirror,
      element: element.tagName,
      className: element.className,
      markerPosition,
    });

    // Use a slight delay to ensure content is fully rendered
    setTimeout(() => {
      // *** Use element's context for document and window ***
      const ownerDocument = element.ownerDocument;
      const ownerWindow = ownerDocument.defaultView || window; // Fallback to global window
      const selection = ownerWindow.getSelection();
      // *** End context change ***

      if (!selection) return;

      // Clear any existing selection
      selection.removeAllRanges();

      if (isProseMirror) {
        // Special handling for ProseMirror editors
        try {
          // First try to find the paragraph containing the cursor position
          // We'll count characters across paragraphs until we find the right one
          const paragraphs = element.querySelectorAll("p");
          let currentPos = 0;
          let targetParagraph: HTMLElement | null = null;
          let targetOffset = 0;

          console.log(
            "[LoadFast] ProseMirror has",
            paragraphs.length,
            "paragraphs"
          );

          // Try to find the right paragraph based on character counts
          for (let i = 0; i < paragraphs.length; i++) {
            const para = paragraphs[i] as HTMLElement;
            const paraText = para.textContent || "";
            const paraLength = paraText.length;

            // If cursor position is within this paragraph
            if (
              currentPos <= markerPosition &&
              markerPosition <= currentPos + paraLength
            ) {
              targetParagraph = para;
              targetOffset = markerPosition - currentPos;

              console.log("[LoadFast] Found target paragraph:", {
                index: i,
                text: paraText,
                currentPos,
                targetOffset,
                totalLength: paraLength,
              });

              break;
            }

            // Add paragraph length plus 1 for paragraph separator
            currentPos += paraLength + 1;
          }

          if (targetParagraph) {
            // Now find the right text node within the paragraph
            let textNodes: Node[] = [];
            let textPos = 0;
            let targetNode: Node | null = null;
            let nodeOffset = 0;

            // Find all text nodes using the correct document context
            // *** Use element's context for TreeWalker ***
            const walker = ownerDocument.createTreeWalker(
              targetParagraph,
              NodeFilter.SHOW_TEXT,
              null
            );
            // *** End context change ***

            let node: Node | null;
            while ((node = walker.nextNode())) {
              textNodes.push(node);
              const nodeLength = node.textContent?.length || 0;

              // If this node contains our target position
              if (
                textPos <= targetOffset &&
                targetOffset <= textPos + nodeLength
              ) {
                targetNode = node;
                nodeOffset = targetOffset - textPos;
                break;
              }

              textPos += nodeLength;
            }

            // If no text nodes found, try to use first child or the paragraph itself
            if (textNodes.length === 0) {
              targetNode = targetParagraph.firstChild || targetParagraph;
              nodeOffset = 0;
            }

            // Set cursor at the right position
            if (targetNode) {
              console.log("[LoadFast] Setting cursor in text node:", {
                nodeContent: targetNode.textContent,
                nodeOffset,
              });

              try {
                // *** Use element's context for Range ***
                const range = ownerDocument.createRange();
                // *** End context change ***
                range.setStart(targetNode, nodeOffset);
                range.setEnd(targetNode, nodeOffset);
                selection.addRange(range);
                element.focus();
              } catch (rangeError) {
                console.error("[LoadFast] Error setting range:", rangeError);

                // Fallback: position at end of paragraph
                try {
                  // *** Use element's context for Range ***
                  const range = ownerDocument.createRange();
                  // *** End context change ***
                  range.selectNodeContents(targetParagraph);
                  range.collapse(false);
                  selection.addRange(range);
                  element.focus();
                } catch (fallbackError) {
                  console.error(
                    "[LoadFast] Fallback positioning failed:",
                    fallbackError
                  );
                }
              }

              // Force ProseMirror to update its own cursor state with multiple events
              element.dispatchEvent(new Event("focus", { bubbles: true }));
              // *** Use element's context for document event ***
              ownerDocument.dispatchEvent(
                new MouseEvent("mouseup", { bubbles: true })
              );
              // *** End context change ***

              // Simulate slight cursor movement to trigger cursor visibility
              setTimeout(() => {
                element.dispatchEvent(
                  new KeyboardEvent("keydown", {
                    bubbles: true,
                    cancelable: true,
                    key: "ArrowRight",
                    keyCode: 39,
                    which: 39,
                  })
                );
                element.dispatchEvent(
                  new KeyboardEvent("keyup", {
                    bubbles: true,
                    cancelable: true,
                    key: "ArrowRight",
                    keyCode: 39,
                    which: 39,
                  })
                );
                element.dispatchEvent(
                  new KeyboardEvent("keydown", {
                    bubbles: true,
                    cancelable: true,
                    key: "ArrowLeft",
                    keyCode: 37,
                    which: 37,
                  })
                );
                element.dispatchEvent(
                  new KeyboardEvent("keyup", {
                    bubbles: true,
                    cancelable: true,
                    key: "ArrowLeft",
                    keyCode: 37,
                    which: 37,
                  })
                );
              }, 10);

              return;
            }
          }

          // If we get here, try an alternative approach for ProseMirror
          console.log(
            "[LoadFast] Using alternative ProseMirror cursor positioning"
          );

          // Try the second paragraph if exists, otherwise first paragraph
          const targetIndex = paragraphs.length >= 2 ? 1 : 0;
          if (paragraphs.length > targetIndex) {
            const middleParagraph = paragraphs[targetIndex];

            // Find a usable text node within the paragraph
            let textNode: Node | null = null;

            // Try to find a non-empty text node first
            for (let i = 0; i < middleParagraph.childNodes.length; i++) {
              const node = middleParagraph.childNodes[i];
              if (
                node.nodeType === Node.TEXT_NODE &&
                node.textContent &&
                node.textContent.trim().length > 0
              ) {
                textNode = node;
                break;
              }
            }

            // If no suitable text node found, use any text node or the paragraph itself
            if (!textNode) {
              textNode =
                middleParagraph.firstChild?.nodeType === Node.TEXT_NODE
                  ? middleParagraph.firstChild
                  : middleParagraph;
            }

            if (textNode) {
              // Get text length for cursor positioning, default to 0 if unavailable
              const textLength = textNode.textContent?.length || 0;

              try {
                // Create range at end of text
                // *** Use element's context for Range ***
                const range = ownerDocument.createRange();
                // *** End context change ***
                range.setStart(textNode, textLength);
                range.setEnd(textNode, textLength);

                console.log(
                  "[LoadFast] Alternative positioning at end of paragraph:",
                  {
                    paragraph: textNode.textContent,
                    length: textLength,
                    nodeType: textNode.nodeType,
                  }
                );

                selection.addRange(range);
                element.focus();
              } catch (rangeError) {
                console.error("[LoadFast] Range setting error:", rangeError);

                // Fallback to selecting the whole node
                try {
                  // *** Use element's context for Range ***
                  const range = ownerDocument.createRange();
                  // *** End context change ***
                  range.selectNodeContents(middleParagraph);
                  range.collapse(false);
                  selection.addRange(range);
                  element.focus();
                } catch (fallbackError) {
                  console.error("[LoadFast] Fallback failed:", fallbackError);
                }
              }

              // Dispatch multiple events to ensure cursor visibility
              element.dispatchEvent(new Event("focus", { bubbles: true }));
              // *** Use element's context for document event ***
              ownerDocument.dispatchEvent(
                new MouseEvent("mouseup", { bubbles: true })
              );
              // *** End context change ***
              element.dispatchEvent(new MouseEvent("click", { bubbles: true }));

              // Wait a bit and apply more events to ensure cursor is visible
              setTimeout(() => {
                element.dispatchEvent(
                  new KeyboardEvent("keydown", {
                    bubbles: true,
                    cancelable: true,
                    key: "ArrowRight",
                    keyCode: 39,
                    which: 39,
                  })
                );
                element.dispatchEvent(
                  new KeyboardEvent("keyup", {
                    bubbles: true,
                    cancelable: true,
                    key: "ArrowRight",
                    keyCode: 39,
                    which: 39,
                  })
                );
              }, 10);

              return;
            }
          }
        } catch (proseMirrorError) {
          console.error(
            "[LoadFast] ProseMirror cursor positioning error:",
            proseMirrorError
          );
          // Fall back to standard method
        }
      }

      // Standard method for non-ProseMirror editors or as fallback
      try {
        // Get all text nodes in the element to find the right position
        const textNodes: Node[] = [];
        let textLength = 0;
        let targetNode: Node | null = null;
        let targetOffset = 0;

        // Walk through text nodes to find the right position
        // *** Use element's context for TreeWalker ***
        const walker = ownerDocument.createTreeWalker(
          element,
          NodeFilter.SHOW_TEXT,
          null
        );
        // *** End context change ***

        let node: Node | null;
        while ((node = walker.nextNode())) {
          textNodes.push(node);
          const nodeLength = node.textContent?.length || 0;

          // If this node contains our target position
          if (
            textLength <= markerPosition &&
            markerPosition <= textLength + nodeLength // Use <= for positioning at end
          ) {
            targetNode = node;
            targetOffset = markerPosition - textLength;
            break;
          }

          textLength += nodeLength;
        }

        // If we found a valid position, set the cursor there
        if (targetNode) {
          // *** Use element's context for Range ***
          const range = ownerDocument.createRange();
          // *** End context change ***
          range.setStart(targetNode, targetOffset);
          range.setEnd(targetNode, targetOffset);
          selection.addRange(range);
          element.focus();
        } else {
          // Fallback: position at end if markerPosition exceeds total length
          // *** Use element's context for Range ***
          const range = ownerDocument.createRange();
          // *** End context change ***
          range.selectNodeContents(element);
          range.collapse(false); // Collapse to the end
          selection.addRange(range);
          element.focus();
        }
      } catch (standardError) {
        console.error(
          "[LoadFast] Standard cursor positioning failed:",
          standardError
        );

        // Ultimate fallback - just focus the element
        element.focus();
      }
    }, 30); // Increased delay for better reliability
  } catch (error) {
    console.error("[LoadFast] Error positioning cursor:", error);
  }
}
