import {
  FormatType,
  FormattingHandler,
  FormatOptions,
  FormattedContent,
} from "../types/FormattingTypes";
import { LexicalFormatHandler } from "../handlers/LexicalFormatHandler";
import { HTMLFormatHandler } from "../handlers/HTMLFormatHandler";
import { MarkdownFormatHandler } from "../handlers/MarkdownFormatHandler";

export class RichTextFormatter {
  private handlers: Map<FormatType, FormattingHandler>;

  constructor() {
    this.handlers = new Map();
    this.initializeHandlers();
  }

  private initializeHandlers(): void {
    this.handlers.set("lexical", new LexicalFormatHandler());
    this.handlers.set("html", new HTMLFormatHandler());
    this.handlers.set("markdown", new MarkdownFormatHandler());
  }

  public async format(
    content: string,
    options: FormatOptions = {}
  ): Promise<FormattedContent> {
    const sourceFormat = this.detectFormat(content);
    const targetFormat = options.targetFormat || sourceFormat;

    try {
      // Special handling for Google Docs
      if (window.location.hostname === "docs.google.com") {
        // Preserve existing plain text behavior
        if (targetFormat === "plainText") {
          return {
            content: this.toPlainText(content),
            format: "plainText",
            metadata: {
              originalFormat: sourceFormat,
              formatVersion: "1.0",
              timestamp: Date.now(),
            },
          };
        }

        // For HTML in Google Docs, use native HTML
        if (targetFormat === "html") {
          return {
            content: content, // Keep original HTML
            format: "html",
            metadata: {
              originalFormat: sourceFormat,
              formatVersion: "1.0",
              timestamp: Date.now(),
            },
          };
        }
      }

      // Regular formatting for other cases
      const richTextContent = this.convertHTMLToRichText(content);
      const handler = this.handlers.get(targetFormat);

      if (!handler) {
        throw new Error(`No handler found for format: ${targetFormat}`);
      }

      const formattedContent = await handler.format(richTextContent);

      return {
        content: formattedContent,
        format: targetFormat,
        metadata: {
          originalFormat: sourceFormat,
          formatVersion: "1.0",
          timestamp: Date.now(),
        },
      };
    } catch (error) {
      // Always fallback to plain text for Google Docs on error
      if (
        window.location.hostname === "docs.google.com" ||
        options.fallbackToPlainText
      ) {
        return {
          content: this.toPlainText(content),
          format: "plainText",
          metadata: {
            originalFormat: sourceFormat,
            formatVersion: "1.0",
            timestamp: Date.now(),
          },
        };
      }
      throw error;
    }
  }

  private detectFormat(content: string): FormatType {
    // Check if content is HTML by looking for HTML tags
    if (/<[a-z][\s\S]*>/i.test(content)) {
      return "html";
    }

    // Check if content is Markdown
    if (/[*_#\[\]`]/.test(content)) {
      return "markdown";
    }

    return "plainText";
  }

  private toPlainText(content: string): string {
    // Remove HTML tags but preserve line breaks
    return content
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>|<\/div>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\n\s*\n/g, "\n")
      .trim();
  }

  private convertHTMLToRichText(content: string): string {
    // If content is already HTML and we're in Google Docs, preserve it
    if (
      window.location.hostname === "docs.google.com" &&
      this.detectFormat(content) === "html"
    ) {
      return content;
    }

    // Otherwise, convert to rich text format
    return content
      .replace(/\n/g, "<br>")
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>")
      .replace(/__(.*?)__/g, "<u>$1</u>");
  }

  // Helper method for real-time formatting
  public applyFormatting(element: HTMLElement, format: string): void {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;

    const range = selection.getRangeAt(0);
    const selectedText = range.toString();

    if (!selectedText) return;

    let formattedText = selectedText;
    switch (format) {
      case "bold":
        formattedText = `**${selectedText}**`;
        break;
      case "italic":
        formattedText = `*${selectedText}*`;
        break;
      case "underline":
        formattedText = `__${selectedText}__`;
        break;
    }

    // Replace the selected text with the formatted version
    range.deleteContents();
    range.insertNode(document.createTextNode(formattedText));
  }
}
