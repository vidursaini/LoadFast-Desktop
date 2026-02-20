import { FormatOptions, InsertOptions } from "../types/FormattingTypes";
import { RichTextFormatter } from "../types/RichTextFormatter";

export abstract class BaseHandler {
  protected element: HTMLElement | null = null;
  protected formatter: RichTextFormatter;

  constructor() {
    this.formatter = new RichTextFormatter();
    this.initialize();
  }

  protected abstract initialize(): void;

  public abstract insertContent(
    content: string,
    options: InsertOptions
  ): Promise<void>;

  protected async formatContent(
    content: string,
    options: InsertOptions
  ): Promise<string> {
    return this.formatter.format(content, options);
  }

  public setElement(element: HTMLElement): void {
    this.element = element;
  }

  public cleanup(): void {
    // Override in specific handlers if needed
  }
}
