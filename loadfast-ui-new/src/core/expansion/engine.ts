import { TextBuffer } from "./textBuffer";
import { FallbackChain } from "./fallbacks/chain";
import { BaseHandler } from "../handlers/baseHandler";
import { TextProcessor } from "../../worker/processor/textProcessor";
import { FormatHandler } from "../../worker/processor/formatHandler";

export interface ExpansionOptions {
  triggerTimeout?: number;
  maxBufferSize?: number;
  preserveFormatting?: boolean;
  preserveLineBreaks?: boolean;
  sanitize?: boolean;
}

export interface ExpansionResult {
  success: boolean;
  text?: string;
  error?: Error;
  method?: string;
}

export class ExpansionEngine {
  private buffer: TextBuffer;
  private fallbackChain: FallbackChain;
  private textProcessor: TextProcessor;
  private formatHandler: FormatHandler;
  private options: Required<ExpansionOptions>;

  constructor(options: ExpansionOptions = {}) {
    this.options = {
      triggerTimeout: 1000,
      maxBufferSize: 50,
      preserveFormatting: true,
      preserveLineBreaks: true,
      sanitize: true,
      ...options,
    };

    this.buffer = new TextBuffer();
    this.fallbackChain = new FallbackChain();
    this.textProcessor = new TextProcessor({
      preserveFormatting: this.options.preserveFormatting,
      preserveLineBreaks: this.options.preserveLineBreaks,
      sanitize: this.options.sanitize,
    });
    this.formatHandler = new FormatHandler();
  }

  async expand(
    element: HTMLElement,
    text: string,
    handler: BaseHandler
  ): Promise<ExpansionResult> {
    try {
      // Process text
      const processedText = this.textProcessor.process(text);

      // Try using the specific handler first
      const handlerResult = await handler.insertText(element, processedText);
      if (handlerResult.success) {
        return {
          success: true,
          text: processedText,
          method: handlerResult.method,
        };
      }

      // If handler fails, try fallback chain
      const fallbackResult = await this.fallbackChain.execute(
        element,
        processedText
      );

      return {
        success: fallbackResult.success,
        text: processedText,
        error: fallbackResult.error,
        method: fallbackResult.method,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error : new Error("Unknown error"),
        method: "expansion-engine",
      };
    }
  }

  async expandWithFormat(
    element: HTMLElement,
    text: string,
    html: string,
    handler: BaseHandler
  ): Promise<ExpansionResult> {
    try {
      // Process text and HTML
      const processedText = this.textProcessor.process(text);
      const formattedHtml = this.formatHandler.format(html);

      // Try using the specific handler first
      const handlerResult = await handler.insertText(element, processedText);
      if (handlerResult.success) {
        return {
          success: true,
          text: processedText,
          method: handlerResult.method,
        };
      }

      // If handler fails, try fallback chain with HTML content
      const fallbackResult = await this.fallbackChain.execute(
        element,
        processedText
      );

      return {
        success: fallbackResult.success,
        text: processedText,
        error: fallbackResult.error,
        method: fallbackResult.method,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error : new Error("Unknown error"),
        method: "expansion-engine",
      };
    }
  }

  setOption<K extends keyof ExpansionOptions>(
    option: K,
    value: ExpansionOptions[K]
  ): void {
    this.options[option] = value as any;

    // Update processor options
    if (
      option === "preserveFormatting" ||
      option === "preserveLineBreaks" ||
      option === "sanitize"
    ) {
      this.textProcessor.setOption(option, value as any);
    }
  }

  getOption<K extends keyof ExpansionOptions>(option: K): ExpansionOptions[K] {
    return this.options[option];
  }

  reset(): void {
    this.buffer.clear();
    this.textProcessor.reset();
    this.formatHandler.reset();
  }

  cleanup(): void {
    this.reset();
    this.fallbackChain.cleanup();
  }
}
